#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""明細ノート 読み取り係（meisai-ocr）

レシート・領収書・明細の画像や PDF を、このパソコンの中だけで文字にして、
明細ノート（明細ノート.html）で開ける「読み取り結果」ファイル（JSON）を作る。

- 通信しない: 起動直後にネットワーク接続を禁止する（モデルは同梱。ダウンロードもしない）。
- 文字認識: PP-OCRv6 small（PaddleOCR のモデル、Apache-2.0）を RapidOCR（Apache-2.0）と ONNX Runtime（MIT）で動かす。
- 番号を伏せる: マイナンバー・暗証番号など・カード番号を、明細ノートで選んだ伏せ方（引数か「読み取り係の設定.json」）で伏せてから結果に書く。
  既定はマイナンバー・暗証番号は全部、カード番号は下4桁を残す。インボイスの登録番号（T＋13桁）は残す。

使い方:
  ダブルクリック          → 横の「ここに画像を入れる」フォルダの中身をまとめて読む
  ファイルをドラッグ＆ドロップ → そのファイルを読む
  meisai-ocr 画像やフォルダ … [--out 出力フォルダ] [--no-wait] [--no-open] [--json-stdout]
             [--mask-mynumber none|all|last2|last4] [--mask-secret …] [--mask-card …]
"""
import argparse
import base64
import datetime as _dt
import io
import json
import os
import re
import socket
import sys
import time

VERSION = '0.2.0'
IMAGE_EXT = {'.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tif', '.tiff'}
PDF_EXT = {'.pdf'}
INBOX = 'ここに画像を入れる'
OUTBOX = '読み取り結果'


# ---------------------------------------------------------------- 通信の禁止
class NetworkBlocked(OSError):
    pass


def block_network():
    """このプロセスからの通信をすべて止める（ライブラリが勝手にダウンロードしようとしても失敗させる）。"""
    def refuse(*_a, **_k):
        raise NetworkBlocked('明細ノート 読み取り係は通信しません（ネットワーク接続は無効にしています）')
    socket.socket.connect = refuse
    socket.socket.connect_ex = refuse
    socket.create_connection = refuse
    socket.getaddrinfo = refuse


# ---------------------------------------------------------------- 番号を伏せる
MODES = ('none', 'all', 'last2', 'last4')
MASK_DEFAULTS = {'mynumber': 'all', 'secret': 'all', 'card': 'last4'}
MASK = dict(MASK_DEFAULTS)
SETTINGS_FILE = '読み取り係の設定.json'
_SEP = r'[\s　]*[:：=＝は]?[\s　]*'
_DIGITS = r'[0-9０-９](?:[\s\-－ー]?[0-9０-９])*'
_RE_SECRET = re.compile(r'(暗証番号|暗証|パスワード|ﾊﾟｽﾜｰﾄﾞ|password|passcode|PIN|ＰＩＮ|CVV|CVC|セキュリティコード|ｾｷｭﾘﾃｨｺｰﾄﾞ)(' + _SEP + r')([0-9A-Za-z０-９Ａ-Ｚａ-ｚ!#$%&*+\-_.@]{3,})', re.I)
_RE_MYKEY = re.compile(r'(マイナンバー|ﾏｲﾅﾝﾊﾞｰ|個人番号)(' + _SEP + r')(' + _DIGITS + ')')
_RE_RUN = re.compile(r'(?<![0-9０-９])[0-9０-９](?:[ \-－][0-9０-９]|[0-9０-９])*(?![0-9０-９])')
_Z2H = str.maketrans('０１２３４５６７８９', '0123456789')


def my_number_ok(d):
    """マイナンバーの検査用数字（平成26年総務省令第85号 第5条の算式）。"""
    if not re.fullmatch(r'\d{12}', d):
        return False
    s = 0
    for n in range(1, 12):
        p = int(d[11 - n])
        q = n + 1 if n <= 6 else n - 5
        s += p * q
    r = s % 11
    return (0 if r <= 1 else 11 - r) == int(d[11])


def luhn_ok(d):
    if not re.fullmatch(r'\d{14,16}', d):
        return False
    s = 0
    for i, ch in enumerate(reversed(d)):
        x = int(ch)
        if i % 2:
            x *= 2
            if x > 9:
                x -= 9
        s += x
    return s % 10 == 0


def mask_value(v, mode):
    if mode == 'none':
        return v
    keep = {'last2': 2, 'last4': 4}.get(mode, 0)
    chars = [c for c in v if re.match(r'[0-9０-９A-Za-zＡ-Ｚａ-ｚ]', c)]
    return '＊＊＊＊' + (''.join(chars[-keep:]) if keep else '')


def mask_numbers(text, opts=None):
    """種類ごとの伏せ方で伏せる: マイナンバー（言葉の後の数字・検査用数字が合う12桁）、
    暗証番号・パスワード・PIN・CVV（言葉の後の値）、カード番号（Luhn が合う14〜16桁）。
    インボイスの登録番号（T＋13桁）・JAN・取引番号などはそのまま残す。"""
    o = opts or MASK
    t = _RE_SECRET.sub(lambda m: m.group(1) + m.group(2) + mask_value(m.group(3), o['secret']), text)
    t = _RE_MYKEY.sub(lambda m: m.group(1) + m.group(2) + mask_value(m.group(3), o['mynumber']), t)

    def run(m):
        d = re.sub(r'[ \-－]', '', m.group(0).translate(_Z2H))
        if luhn_ok(d):
            return mask_value(m.group(0), o['card'])
        if my_number_ok(d):
            return mask_value(m.group(0), o['mynumber'])
        return m.group(0)
    return _RE_RUN.sub(run, t)


def load_mask_settings(here, args):
    """伏せ方: exe の横の「読み取り係の設定.json」（明細ノートの設定画面で作れる）→ 引数の順に決める。"""
    m = dict(MASK_DEFAULTS)
    p = os.path.join(here, SETTINGS_FILE)
    if os.path.isfile(p):
        try:
            with open(p, encoding='utf-8-sig') as f:
                cfg = json.load(f)
            for k in m:
                if (cfg.get('mask') or {}).get(k) in MODES:
                    m[k] = cfg['mask'][k]
        except Exception:
            pass
    for k, a in (('mynumber', args.mask_mynumber), ('secret', args.mask_secret), ('card', args.mask_card)):
        if a:
            m[k] = a
    MASK.update(m)
    return m


# ---------------------------------------------------------------- 行のまとめ直し
def _quad_to_rect(q):
    xs = [p[0] for p in q]; ys = [p[1] for p in q]
    return [min(xs), min(ys), max(xs), max(ys)]


def _skew_angle(quads):
    """文字の枠の上辺の傾きの中央値（ラジアン）。撮影した紙の傾きの目安。"""
    angs = []
    for q in quads:
        (x0, y0), (x1, y1) = q[0], q[1]
        w = x1 - x0
        if w > 40:
            angs.append(__import__('math').atan2(y1 - y0, w))
    if not angs:
        return 0.0
    angs.sort()
    return angs[len(angs) // 2]


def group_lines(items):
    """OCR の小さな枠（items: {quad, text, score}）を、紙の上の1行ずつにまとめる。
    傾きを打ち消してから、縦方向に重なる枠を同じ行とみなし、左から並べる。"""
    import math
    if not items:
        return []
    a = _skew_angle([it['quad'] for it in items])
    ca, sa = math.cos(-a), math.sin(-a)
    boxes = []
    for it in items:
        pts = [(x * ca - y * sa, x * sa + y * ca) for x, y in it['quad']]
        r = _quad_to_rect(pts)
        boxes.append(dict(it, r=r, cy=(r[1] + r[3]) / 2, h=max(1.0, r[3] - r[1])))
    boxes.sort(key=lambda b: b['cy'])
    rows = []
    for b in boxes:
        best = None
        for row in rows[-4:]:
            top = row['top']; bot = row['bot']
            ov = min(bot, b['r'][3]) - max(top, b['r'][1])
            if ov >= 0.45 * min(b['h'], bot - top) and (best is None or ov > best[1]):
                best = (row, ov)
        if best:
            row = best[0]; row['items'].append(b)
            row['top'] = (row['top'] * (len(row['items']) - 1) + b['r'][1]) / len(row['items'])
            row['bot'] = (row['bot'] * (len(row['items']) - 1) + b['r'][3]) / len(row['items'])
        else:
            rows.append({'items': [b], 'top': b['r'][1], 'bot': b['r'][3]})
    out = []
    for row in rows:
        its = sorted(row['items'], key=lambda b: b['r'][0])
        text = ''
        prev = None
        for b in its:
            if prev is not None:
                gap = b['r'][0] - prev['r'][2]
                text += ' ' if gap > 0.5 * min(b['h'], prev['h']) else ''
            text += b['text']; prev = b
        rect = _quad_to_rect([p for b in its for p in b['quad']])
        out.append({
            'text': mask_numbers(text),
            'box': [int(round(v)) for v in rect],
            'score': round(min(b['score'] for b in its), 3),
            'parts': [[mask_numbers(b['text']), int(round(b['r'][0])), int(round(b['r'][2]))] for b in its],
        })
    out.sort(key=lambda l: (l['box'][1] + l['box'][3]) / 2)
    return out


# ---------------------------------------------------------------- 画像の準備
def load_image(path):
    from PIL import Image, ImageOps
    img = Image.open(path)
    img = ImageOps.exif_transpose(img)
    if img.mode not in ('RGB', 'L'):
        bg = Image.new('RGB', img.size, (255, 255, 255))
        if img.mode in ('RGBA', 'LA', 'P'):
            img = img.convert('RGBA'); bg.paste(img, mask=img.split()[-1]); img = bg
        else:
            img = img.convert('RGB')
    return img.convert('RGB')


def thumb_data_uri(img, long_side=900):
    from PIL import Image
    t = img.copy()
    t.thumbnail((long_side, long_side), Image.LANCZOS)
    buf = io.BytesIO(); t.save(buf, 'JPEG', quality=62, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


# ---------------------------------------------------------------- 文字認識エンジン
def _pkg_version(name):
    try:
        from importlib.metadata import version
        return 'rapidocr ' + version(name)
    except Exception:
        return ''


class PPOCR:
    name = 'PP-OCRv6 small (RapidOCR / ONNX Runtime)'

    def __init__(self):
        from rapidocr import RapidOCR
        import rapidocr as _r
        base = os.path.join(os.path.dirname(_r.__file__), 'models')
        det = os.path.join(base, 'PP-OCRv6_det_small.onnx')
        rec = os.path.join(base, 'PP-OCRv6_rec_small.onnx')
        cls = os.path.join(base, 'ch_ppocr_mobile_v2.0_cls_mobile.onnx')
        for p in (det, rec, cls):
            if not os.path.exists(p):
                raise SystemExit('文字認識のモデルが見つかりません: ' + p + '\n配布の zip を展開し直してください。')
        self.version = getattr(_r, '__version__', '') or _pkg_version('rapidocr')
        self.engine = RapidOCR(params={
            'Global.log_level': 'error',
            'Global.max_side_len': 2400,
            'Det.model_path': det, 'Rec.model_path': rec, 'Cls.model_path': cls,
        })

    def read(self, img):
        import numpy as np
        arr = np.array(img)[:, :, ::-1].copy()  # RGB → BGR
        res = self.engine(arr)
        items = []
        if res is None or res.boxes is None:
            return items
        for quad, txt, sc in zip(res.boxes, res.txts, res.scores):
            items.append({'quad': [[float(x), float(y)] for x, y in quad], 'text': str(txt), 'score': float(sc)})
        return items


def make_engine(name):
    if name == 'ppocr':
        return PPOCR()
    raise SystemExit('知らない読み取り方式です: ' + name)


# ---------------------------------------------------------------- PDF
def pdf_pages(path, engine):
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(path)
    pages = []
    try:
        for i in range(len(doc)):
            page = doc[i]
            tp = page.get_textpage()
            text = tp.get_text_bounded() or ''
            w, h = page.get_size()
            bitmap = page.render(scale=200 / 72)
            img = bitmap.to_pil().convert('RGB')
            if len(re.sub(r'\s', '', text)) >= 20:
                lines = [{'text': mask_numbers(l.strip()), 'box': None, 'score': 1.0, 'parts': None}
                         for l in text.replace('\r', '').split('\n') if l.strip()]
                pages.append({'source': 'pdf-text', 'width': img.width, 'height': img.height, 'thumb': thumb_data_uri(img), 'lines': lines})
            else:
                pages.append({'source': 'ocr', 'width': img.width, 'height': img.height, 'thumb': thumb_data_uri(img), 'lines': group_lines(engine.read(img))})
    finally:
        doc.close()
    return pages


# ---------------------------------------------------------------- 本体
def collect(paths):
    files = []
    for p in paths:
        if os.path.isdir(p):
            for root, _d, names in os.walk(p):
                for n in sorted(names):
                    if os.path.splitext(n)[1].lower() in IMAGE_EXT | PDF_EXT:
                        files.append(os.path.join(root, n))
        elif os.path.isfile(p):
            files.append(p)
    return files


def run(paths, engine_name='ppocr', log=print):
    files = collect(paths)
    result = {'format': 'meisai-ocr', 'version': 1, 'generator': 'meisai-ocr ' + VERSION,
              'created': _dt.datetime.now().astimezone().isoformat(timespec='seconds'), 'engine': None, 'files': []}
    if not files:
        return result
    engine = make_engine(engine_name)
    result['engine'] = {'name': engine.name, 'version': engine.version}
    result['mask'] = dict(MASK)
    for n, path in enumerate(files, 1):
        base = os.path.basename(path)
        ext = os.path.splitext(base)[1].lower()
        t0 = time.time()
        entry = {'name': base, 'type': 'pdf' if ext in PDF_EXT else 'image', 'pages': []}
        try:
            if ext in PDF_EXT:
                entry['pages'] = pdf_pages(path, engine)
            elif ext in IMAGE_EXT:
                img = load_image(path)
                entry['pages'] = [{'source': 'ocr', 'width': img.width, 'height': img.height, 'thumb': thumb_data_uri(img), 'lines': group_lines(engine.read(img))}]
            else:
                entry['error'] = 'この種類のファイルは読めません（画像か PDF にしてください）'
        except NetworkBlocked as e:
            entry['error'] = str(e)
        except Exception as e:  # 1枚が読めなくても、ほかは続ける
            entry['error'] = '読めませんでした: ' + type(e).__name__ + ': ' + str(e)[:200]
        nlines = sum(len(p['lines']) for p in entry['pages'])
        log('  [{}/{}] {} … {}'.format(n, len(files), base, entry.get('error') or '{}行（{:.1f}秒）'.format(nlines, time.time() - t0)))
        result['files'].append(entry)
    return result


def app_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.abspath(__file__))


def open_folder(path):
    try:
        if os.name == 'nt':
            os.startfile(path)  # noqa
    except Exception:
        pass


def main(argv=None):
    block_network()
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(errors='replace')
        except Exception:
            pass
    ap = argparse.ArgumentParser(prog='meisai-ocr', description='明細ノート 読み取り係: 画像・PDF をこのパソコンの中だけで文字にする')
    ap.add_argument('paths', nargs='*', help='画像・PDF・フォルダ（省略すると「' + INBOX + '」フォルダ）')
    ap.add_argument('--out', help='結果を置くフォルダ（省略すると「' + OUTBOX + '」）')
    ap.add_argument('--engine', default='ppocr', choices=['ppocr'])
    ap.add_argument('--no-wait', action='store_true', help='終わったあと Enter を待たない')
    ap.add_argument('--no-open', action='store_true', help='終わったあと結果のフォルダを開かない')
    ap.add_argument('--json-stdout', action='store_true', help='結果の JSON を標準出力に出す（ファイルは作らない）')
    ap.add_argument('--mask-mynumber', choices=MODES, help='マイナンバーの伏せ方（既定 all）')
    ap.add_argument('--mask-secret', choices=MODES, help='暗証番号・パスワード・PIN・CVV の伏せ方（既定 all）')
    ap.add_argument('--mask-card', choices=MODES, help='カード番号の伏せ方（既定 last4）')
    ap.add_argument('--version', action='version', version='meisai-ocr ' + VERSION)
    a = ap.parse_args(argv)
    here = app_dir()
    load_mask_settings(here, a)
    double_clicked = not a.paths
    paths = a.paths or [os.path.join(here, INBOX)]
    if double_clicked and not os.path.isdir(paths[0]):
        os.makedirs(paths[0], exist_ok=True)
    log = (lambda *x: print(*x, file=sys.stderr)) if a.json_stdout else print
    log('明細ノート 読み取り係 ' + VERSION + '（通信しません）')
    files = collect(paths)
    if not files:
        log('読む画像がありません。')
        if double_clicked:
            log('「' + INBOX + '」フォルダに、レシートや明細の写真（jpg / png）や PDF を入れてから、もう一度ダブルクリックしてください。')
            if not a.no_open:
                open_folder(paths[0])
        if not a.no_wait and double_clicked:
            input('Enter キーで閉じます…')
        return 3
    log('{}件のファイルを読みます。'.format(len(files)))
    res = run(paths, a.engine, log)
    data = json.dumps(res, ensure_ascii=False, indent=1)
    if a.json_stdout:
        sys.stdout.buffer.write(data.encode('utf-8')); sys.stdout.flush()
        return 0
    outdir = a.out or os.path.join(here, OUTBOX)
    os.makedirs(outdir, exist_ok=True)
    name = '読み取り結果_' + _dt.datetime.now().strftime('%Y%m%d-%H%M%S') + '.json'
    out = os.path.join(outdir, name)
    with open(out, 'w', encoding='utf-8') as fp:
        fp.write(data)
    errors = sum(1 for f in res['files'] if f.get('error'))
    log('')
    log('できました: ' + out)
    log('明細ノートの「取り込む」→「読み取り結果を開く」で、このファイルを選んでください。')
    if errors:
        log('読めなかったファイルが {} 件あります（上の一覧を見てください）。'.format(errors))
    if not a.no_open:
        open_folder(outdir)
    if not a.no_wait and double_clicked:
        input('Enter キーで閉じます…')
    return 0 if not errors else 2


if __name__ == '__main__':
    sys.exit(main())
