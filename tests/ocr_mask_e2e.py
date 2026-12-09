#!/usr/bin/env python3
"""読み取り係で、番号の入った架空の画像（tests/ocr-bench/mask_samples/）を実際に読み、番号が設定どおり伏せられるかを確かめる。
使い方: python3 tests/ocr_mask_e2e.py [読み取り係の実行ファイル]   （省略すると python3 helper/meisai_ocr.py）
伏せ方ごとに読み取り係を動かし、4種類の設定（既定・全部伏せない・全部伏せる・下2桁を残す）で確かめる。
出力の JSON は、明細ノートに入れて、ノート側でも番号が残っていないかを確かめる（node）。"""
import json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
SAMPLES = os.path.join(HERE, 'ocr-bench', 'mask_samples')
truth = json.load(open(os.path.join(HERE, 'ocr-bench', 'mask_truth.json'), encoding='utf-8'))
helper = sys.argv[1:] or [sys.executable, os.path.join(ROOT, 'helper', 'meisai_ocr.py')]
out = tempfile.mkdtemp(prefix='mask-e2e-')

SETTINGS = {
    '既定（全部・全部・下4桁）': ({}, {'mynumber': 'all', 'secret': 'all', 'card': 'last4'}),
    '全部伏せない': ({'mynumber': 'none', 'secret': 'none', 'card': 'none'}, None),
    '全部伏せる': ({'mynumber': 'all', 'secret': 'all', 'card': 'all'}, None),
    '下2桁を残す': ({'mynumber': 'last2', 'secret': 'last2', 'card': 'last2'}, None),
}
DIG = str.maketrans('０１２３４５６７８９', '0123456789')


def digits(s):
    return ''.join(c for c in s.translate(DIG) if c.isalnum())


def expected(kind, raw, mode):
    if mode == 'none':
        return None
    keep = {'last2': 2, 'last4': 4}.get(mode, 0)
    d = digits(raw)
    return '＊＊＊＊' + (d[-keep:] if keep else '')


pass_n = fail_n = 0
notes = []


def ok(name, cond, detail=''):
    global pass_n, fail_n
    print(('✓ ' if cond else '✗ ') + name + ('' if cond or not detail else ' — ' + detail))
    pass_n += cond
    fail_n += not cond


for label, (flags, _) in SETTINGS.items():
    args = list(helper) + [SAMPLES, '--json-stdout', '--no-wait', '--no-open']
    for k, v in flags.items():
        args += ['--mask-' + k, v]
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        ok(label + ': 読み取り係が動く', False, p.stderr[-300:]); continue
    res = json.loads(p.stdout)
    modes = res.get('mask') or {}
    want_modes = flags or {'mynumber': 'all', 'secret': 'all', 'card': 'last4'}
    ok(label + ': 結果に使った伏せ方が書いてある', modes == want_modes, json.dumps(modes, ensure_ascii=False))
    path = os.path.join(out, label.split('（')[0] + '.json')
    json.dump(res, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    read = {}
    for f in res['files']:
        read[f['name']] = '\n'.join(l['text'] for pg in f.get('pages', []) for l in pg.get('lines', []))
    for img, meta in sorted(truth.items()):
        text = read.get(img, '')
        flat = digits(text)
        for item in meta['out']:
            kind, raw = item['kind'], item['raw']
            rawd = digits(raw)
            if kind == 'keep':
                ok('{} / {}: インボイスの登録番号・取引番号はそのまま残る（{}）'.format(label, img, raw), rawd in flat, text.replace('\n', ' / '))
                continue
            exp = expected(kind, raw, want_modes[kind])
            if exp is None:
                ok('{} / {}: {}「{}」は読めたまま残る'.format(label, img, {'card': 'カード番号', 'mynumber': 'マイナンバー', 'secret': '暗証番号など'}[kind], raw), rawd in flat, text.replace('\n', ' / '))
            else:
                leaked = rawd in flat
                # 下2桁・下4桁を残す場合、残す桁までは含まれて当然
                masked_seen = exp in text.replace(' ', '')
                ok('{} / {}: {}「{}」→「{}」'.format(label, img, {'card': 'カード番号', 'mynumber': 'マイナンバー', 'secret': '暗証番号など'}[kind], raw, exp), (not leaked) and masked_seen, text.replace('\n', ' / '))
    notes.append(path)

# ノート側: 読み取り係の出力を、明細ノートの「入れる」と同じ手順で入れる（tests/ocr_mask_nodeside.js）。
#  - 伏せる設定では、読み取り係の結果にも明細にも番号が残らない
#  - 「伏せない」で読んだ結果でも、ノートの既定の伏せ方で入れるときに伏せる
q = subprocess.run(['node', os.path.join(HERE, 'ocr_mask_nodeside.js'), ROOT] + notes, capture_output=True, text=True)
print(q.stdout.strip(), q.stderr.strip()[-400:])
print('\n読み取り係: {} 件 OK / {} 件 NG'.format(pass_n, fail_n))
sys.exit(1 if fail_n or q.returncode else 0)
