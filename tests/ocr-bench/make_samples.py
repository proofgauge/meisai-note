#!/usr/bin/env python3
"""OCR の精度確認用に、架空のレシート・明細の画像を作る（店名・金額・番号はすべて架空）。
出力: tests/ocr-bench/samples/<id>.png|jpg と truth.json（正解: 行の文字・日付・合計・支払先）。
撮影したような崩し（傾き・台形・ぼけ・ノイズ・明るさむら・JPEG 圧縮）をかけた版も作る。"""
import json, math, os, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'samples')
NOTO = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
NOTOB = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
DOT = '/usr/share/fonts/truetype/sand-box/google/DotGothic16/DotGothic16-Regular.ttf'
MIN = '/usr/share/fonts/truetype/sand-box/google/BIZ UDPMincho/BIZUDPMincho-Regular.ttf'

def font(path, size, index=0):
    return ImageFont.truetype(path, size, index=index)

def yen(n):
    return '{:,}'.format(n)

class Sheet:
    """上から順に1行ずつ書く紙。lines に正解の文字を残す。"""
    def __init__(self, width, bg=(255, 255, 255), fg=(20, 20, 20), margin=28):
        self.w, self.bg, self.fg, self.m = width, bg, fg, margin
        self.ops, self.y, self.lines = [], margin, []
    def text(self, s, f, align='left', gap=8, right=None):
        """right があれば左に s、右に right を書く（品名と金額）。"""
        h = f.getbbox('国')[3] + gap
        self.ops.append((self.y, s, f, align, right))
        self.lines.append(s + (' ' + right if right else ''))
        self.y += h
    def space(self, n=10):
        self.y += n
    def rule(self):
        self.ops.append((self.y, None, None, 'rule', None)); self.y += 14
    def render(self):
        img = Image.new('RGB', (self.w, self.y + self.m), self.bg)
        d = ImageDraw.Draw(img)
        for y, s, f, align, right in self.ops:
            if align == 'rule':
                for x in range(self.m, self.w - self.m, 10): d.line((x, y + 6, x + 5, y + 6), fill=self.fg, width=2)
                continue
            tw = d.textlength(s, font=f)
            x = self.m if align == 'left' else (self.w - tw) / 2 if align == 'center' else self.w - self.m - tw
            d.text((x, y), s, font=f, fill=self.fg)
            if right:
                rw = d.textlength(right, font=f); d.text((self.w - self.m - rw, y), right, font=f, fill=self.fg)
        return img

def supermarket():
    f, fb, fs = font(DOT, 26), font(NOTOB, 38), font(DOT, 22)
    s = Sheet(560, bg=(250, 249, 245))
    s.text('スーパーみどり 青葉台店', fb, 'center'); s.text('横浜市青葉区みどり町1-2-3', fs, 'center'); s.text('TEL 045-000-1234', fs, 'center')
    s.text('登録番号 T1234567890123', fs, 'center'); s.space()
    s.text('2026年11月03日(火) 18:42', f); s.text('レジ0003 責No.112', fs); s.rule()
    items = [('※国産たまご10個', 268), ('※牛乳 1000ml', 238), ('※食パン6枚切', 158), ('※バナナ', 198), ('台所用洗剤', 328), ('※鶏むね肉', 412), ('ゴミ袋45L', 298)]
    for n, a in items: s.text(n, f, right='¥' + yen(a))
    s.rule(); s.text('小計', f, right='¥' + yen(sum(a for _, a in items)))
    red = sum(a for n, a in items if n.startswith('※')); std = sum(a for n, a in items if not n.startswith('※'))
    s.text('(8%対象', fs, right='¥' + yen(red) + ')'); s.text('(10%対象', fs, right='¥' + yen(std) + ')')
    tax = red * 8 // 108 + std * 10 // 110
    s.text('(内消費税等', fs, right='¥' + yen(tax) + ')')
    total = red + std
    s.text('合計', fb, right='¥' + yen(total)); s.text('お預り', f, right='¥2,000'); s.text('お釣り', f, right='¥' + yen(2000 - total))
    s.text('※印は軽減税率(8%)対象商品', fs)
    return s, {'kind': 'receipt', 'date': '2026-11-03', 'total': total, 'payee': 'スーパーみどり', 'reduced': red}

def conveni():
    f, fb = font(NOTO, 24), font(NOTOB, 34)
    s = Sheet(520)
    s.text('ことりマート 駅前店', fb, 'center'); s.text('電話:03-0000-5678', f, 'center'); s.text('登録番号:T9876543210987', f, 'center')
    s.text('2026/11/05(木) 07:58', f); s.rule()
    items = [('おにぎり 鮭 軽', 160), ('緑茶 500ml 軽', 140), ('ボールペン', 198)]
    for n, a in items: s.text(n, f, right='¥' + yen(a))
    total = sum(a for _, a in items)
    s.rule(); s.text('合計', fb, right='¥' + yen(total)); s.text('(税率8%対象', f, right='¥300)'); s.text('(税率10%対象', f, right='¥198)')
    s.text('電子マネー支払', f, right='¥' + yen(total)); s.text('「軽」は軽減税率対象', f)
    return s, {'kind': 'receipt', 'date': '2026-11-05', 'total': total, 'payee': 'ことりマート', 'reduced': 300}

def drugstore():
    f, fb = font(DOT, 25), font(NOTOB, 36)
    s = Sheet(560, bg=(252, 252, 248))
    s.text('ひかりドラッグ 本町店', fb, 'center'); s.text('TEL 06-0000-2468', f, 'center'); s.text('2026年10月21日 13:05', f); s.rule()
    items = [('★かぜ薬 錠剤 24錠', 1680), ('★胃腸薬 顆粒', 1280), ('ティッシュ 5箱', 398), ('※ヨーグルト', 158)]
    for n, a in items: s.text(n, f, right='¥' + yen(a))
    total = sum(a for _, a in items)
    s.rule(); s.text('合計', fb, right='¥' + yen(total)); s.text('クレジット', f, right='¥' + yen(total))
    s.text('★セルフメディケーション税制対象', f); s.text('対象商品合計 ¥2,960', f); s.text('※印は軽減税率対象', f)
    return s, {'kind': 'receipt', 'date': '2026-10-21', 'total': total, 'payee': 'ひかりドラッグ', 'reduced': 158}

def clinic():
    f, fb, fm = font(NOTO, 24), font(NOTOB, 40), font(MIN, 26)
    s = Sheet(760)
    s.text('領収書', fb, 'center'); s.text('さくら内科クリニック', fm, 'center'); s.space()
    s.text('患者氏名 緑川 花子 様', f); s.text('診療日 令和8年9月16日', f); s.rule()
    s.text('初・再診料', f, right='73点'); s.text('医学管理等', f, right='225点'); s.text('検査', f, right='160点'); s.text('合計点数', f, right='458点')
    s.rule(); s.text('負担割合 3割', f); s.text('領収金額', fb, right='1,370円'); s.space(); s.text('上記の金額を領収いたしました', fm)
    return s, {'kind': 'receipt', 'date': '2026-09-16', 'total': 1370, 'payee': 'さくら内科クリニック'}

def taxi():
    f, fb = font(DOT, 26), font(DOT, 36)
    s = Sheet(480, bg=(255, 253, 240))
    s.text('あおばタクシー', fb, 'center'); s.text('乗務員 No.0421', f); s.text('2026/11/12 22:47', f); s.rule()
    s.text('運賃', f, right='2,380円'); s.text('迎車', f, right='400円'); s.rule(); s.text('合計', fb, right='2,780円'); s.text('現金', f, right='2,780円')
    s.text('登録番号 T5555555555555', f)
    return s, {'kind': 'receipt', 'date': '2026-11-12', 'total': 2780, 'payee': 'あおばタクシー'}

def handwritten():
    f, fb = font(MIN, 30), font(MIN, 48)
    s = Sheet(820, bg=(255, 255, 255), fg=(30, 30, 60))
    s.text('領 収 書', fb, 'center'); s.space(10)
    s.text('株式会社ほしぞら企画 様', f); s.text('2026年11月18日', f, 'right'); s.space(10)
    s.text('金額 ¥5,500-', fb, 'center'); s.text('但し 飲食代として', f); s.text('上記正に領収いたしました', f); s.space(10)
    s.text('和食 こもれび', f, 'right'); s.text('登録番号 T2468013579246', f, 'right')
    return s, {'kind': 'receipt', 'date': '2026-11-18', 'total': 5500, 'payee': '和食こもれび'}

def card_statement():
    f, fb = font(NOTO, 22), font(NOTOB, 28)
    s = Sheet(900, bg=(255, 255, 255))
    s.text('ご利用明細 2026年12月お支払い分', fb); s.text('みどりカード ****-****-****-1234', f); s.space()
    s.text('ご利用日  ご利用先                       ご利用金額', f); s.rule()
    rows = [('2026/10/28', 'ENEOS みどり町SS', 5230), ('2026/11/01', 'ことりネット 光回線', 5280), ('2026/11/04', 'スーパーみどり', 3468), ('2026/11/09', 'アマゾン マーケットプレイス', 2980), ('2026/11/15', 'ひかり電力 11月分', 8915)]
    for d, n, a in rows: s.text(d + '  ' + n, f, right=yen(a))
    s.rule(); s.text('お支払い合計', fb, right=yen(sum(a for _, _, a in rows)))
    return s, {'kind': 'statement', 'rows': [{'date': d.replace('/', '-'), 'payee': n, 'amount': a} for d, n, a in rows]}

def pay_screen():
    f, fb, fh = font(NOTO, 30), font(NOTOB, 64), font(NOTOB, 36)
    s = Sheet(640, bg=(245, 247, 250))
    s.space(30); s.text('支払い完了', fh, 'center'); s.space(10); s.text('¥1,280', fb, 'center'); s.space(10)
    s.text('ことり文具店', fh, 'center'); s.text('2026年11月10日 14:22', f, 'center'); s.space(20)
    s.text('取引番号 0000-1111', f, 'center'); s.text('みどりPay残高', f, 'center')
    return s, {'kind': 'receipt', 'date': '2026-11-10', 'total': 1280, 'payee': 'ことり文具店'}

def passbook():
    f, fb = font(font_path_mono(), 24), font(NOTOB, 28)
    s = Sheet(900)
    s.text('入出金明細 みどり銀行 普通', fb); s.text('日付        お取引内容             お支払金額   お預り金額', f); s.rule()
    rows = [('2026/11/25', 'ｷﾕｳﾖ ﾎｼｿﾞﾗｷｶｸ', None, 285000), ('2026/11/27', 'ｶ-ﾄﾞ ﾐﾄﾞﾘｶ-ﾄﾞ', 25873, None), ('2026/11/27', 'ｽｲﾄﾞｳ ﾐﾄﾞﾘｼ', 4620, None), ('2026/11/30', 'ﾌﾘｺﾐ ﾔﾏﾅｼ ﾀﾛｳ', 3000, None)]
    out = []
    for d, n, o, i in rows:
        s.text(d + '  ' + n.ljust(14, ' ') + ('{:>10}'.format(yen(o)) if o else ' ' * 10), f, right=yen(i) if i else None)
        out.append({'date': d.replace('/', '-'), 'payee': n, 'amount': o or i, 'dir': 'out' if o else 'in'})
    return s, {'kind': 'statement', 'rows': out}

def font_path_mono():
    return NOTO

def bill():
    f, fb = font(NOTO, 24), font(NOTOB, 34)
    s = Sheet(760)
    s.text('電気ご使用量のお知らせ', fb, 'center'); s.text('ひかり電力', f, 'center'); s.space()
    s.text('ご使用期間 10月15日～11月13日', f); s.text('ご使用量 312kWh', f); s.text('請求予定金額', fb, right='8,915円'); s.text('うち消費税等相当額', f, right='810円')
    s.text('口座振替予定日 2026年11月27日', f)
    return s, {'kind': 'receipt', 'date': '2026-11-27', 'total': 8915, 'payee': 'ひかり電力'}

def photo(img, rnd):
    """撮影したような崩し"""
    img = ImageOps.expand(img, border=60, fill=(90, 85, 80))
    w, h = img.size
    # 台形（斜めから撮った感じ）
    dx = int(w * rnd.uniform(0.01, 0.04)); dy = int(h * rnd.uniform(0.0, 0.02))
    img = img.transform((w, h), Image.QUAD, (dx, dy, 0, h, w, h - dy, w - dx, 0), resample=Image.BICUBIC)
    img = img.rotate(rnd.uniform(-3.5, 3.5), resample=Image.BICUBIC, expand=True, fillcolor=(90, 85, 80))
    # 明るさむら
    w, h = img.size
    grad = Image.linear_gradient('L').resize((w, h)).rotate(rnd.choice([0, 90, 180, 270]), expand=False).point(lambda v: 185 + v * 70 // 255)
    img = Image.composite(img, Image.new('RGB', (w, h), (0, 0, 0)), grad)
    img = img.filter(ImageFilter.GaussianBlur(rnd.uniform(0.6, 1.1)))
    # ノイズ
    px = img.load()
    for _ in range(w * h // 40):
        x, y = rnd.randrange(w), rnd.randrange(h); v = rnd.randint(-40, 40)
        r, g, b = px[x, y]; px[x, y] = (max(0, min(255, r + v)), max(0, min(255, g + v)), max(0, min(255, b + v)))
    return img

def main():
    rnd = random.Random(20261209)
    os.makedirs(OUT, exist_ok=True)
    makers = [('01-supermarket', supermarket), ('02-conveni', conveni), ('03-drugstore', drugstore), ('04-clinic', clinic), ('05-taxi', taxi),
              ('06-handwritten-style', handwritten), ('07-card-statement', card_statement), ('08-pay-screen', pay_screen), ('09-passbook', passbook), ('10-bill', bill)]
    truth = {}
    for name, fn in makers:
        sheet, meta = fn()
        img = sheet.render()
        p1 = name + '-scan.png'; img.save(os.path.join(OUT, p1), optimize=True)
        p2 = name + '-photo.jpg'; photo(img, rnd).save(os.path.join(OUT, p2), quality=72)
        for p in (p1, p2): truth[p] = dict(meta, lines=sheet.lines)
    with open(os.path.join(HERE, 'truth.json'), 'w', encoding='utf-8') as fp:
        json.dump(truth, fp, ensure_ascii=False, indent=1)
    print('作りました:', len(truth), '枚 →', OUT)

if __name__ == '__main__':
    main()
