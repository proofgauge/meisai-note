#!/usr/bin/env python3
"""読み取り係の「番号を伏せる」を確かめるための、架空の画像を作る（店名・番号はすべて架空）。
  カード番号: 試験用として広く使われる番号（4111 1111 1111 1111 ほか、Luhn が合う物）
  マイナンバー: 検査用数字の算式（平成26年総務省令第85号 第5条）に合う架空の12桁
  暗証番号: 「暗証番号」「パスワード」「PIN」「CVV」のすぐ後の値
出力: tests/ocr-bench/mask_samples/ と mask_truth.json（画像ごとの、伏せる前の番号と、伏せたあとに残るはずの番号）
撮影したような崩しをかけた版も作る。"""
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_samples as M

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'mask_samples')


def card_receipt():
    f, fb, fs = M.font(M.NOTO, 24), M.font(M.NOTOB, 36), M.font(M.NOTO, 20)
    s = M.Sheet(600)
    s.text('ことり電器 駅前店', fb, 'center'); s.text('登録番号 T1234567890123', fs, 'center')
    s.text('2026年11月20日 15:10', f); s.rule()
    s.text('ヘッドホン', f, right='¥8,800'); s.rule()
    s.text('合計', fb, right='¥8,800')
    s.text('クレジット売上票', f); s.text('カード番号 4111 1111 1111 1111', f); s.text('有効期限 00/00', fs)
    return s, {'out': [
        {'kind': 'card', 'raw': '4111 1111 1111 1111'},
        {'kind': 'keep', 'raw': 'T1234567890123'}]}


def mynumber_notice():
    f, fb = M.font(M.MIN, 26), M.font(M.NOTOB, 38)
    s = M.Sheet(760)
    s.text('個人番号のお知らせ（架空）', fb, 'center'); s.space()
    s.text('緑川 花子 様', f); s.text('マイナンバー 1234 5678 9018', f); s.space()
    s.text('9876 5432 1042', f)
    return s, {'out': [
        {'kind': 'mynumber', 'raw': '1234 5678 9018'},
        {'kind': 'mynumber', 'raw': '9876 5432 1042', 'alone': True}]}


def login_memo():
    f, fb = M.font(M.NOTO, 26), M.font(M.NOTOB, 34)
    s = M.Sheet(640)
    s.text('お手続きの控え（架空）', fb, 'center'); s.space()
    s.text('暗証番号: 2468', f); s.text('パスワード aB3x9K', f); s.text('PIN 1357', f); s.text('CVV 321', f)
    s.text('取引番号 123456789012', f)
    return s, {'out': [
        {'kind': 'secret', 'raw': '2468'},
        {'kind': 'secret', 'raw': 'aB3x9K'},
        {'kind': 'secret', 'raw': '1357'},
        {'kind': 'secret', 'raw': '321'},
        {'kind': 'keep', 'raw': '取引番号 123456789012'}]}


def card_statement_full():
    f, fb = M.font(M.NOTO, 22), M.font(M.NOTOB, 28)
    s = M.Sheet(860)
    s.text('ご利用明細 2026年12月お支払い分', fb); s.text('みどりカード 5555 5555 5555 4444', f); s.rule()
    rows = [('2026/11/01', 'ことりネット 光回線', 5280), ('2026/11/04', 'スーパーみどり', 3468)]
    for d, n, a in rows: s.text(d + '  ' + n, f, right=M.yen(a))
    s.rule(); s.text('お支払い合計', fb, right=M.yen(sum(a for _, _, a in rows)))
    return s, {'out': [{'kind': 'card', 'raw': '5555 5555 5555 4444'}]}


def main():
    rnd = random.Random(20261210)
    os.makedirs(OUT, exist_ok=True)
    truth = {}
    for name, fn in [('m1-card-receipt', card_receipt), ('m2-mynumber-notice', mynumber_notice), ('m3-login-memo', login_memo), ('m4-card-statement', card_statement_full)]:
        sheet, meta = fn()
        img = sheet.render()
        p1 = name + '-scan.png'; img.save(os.path.join(OUT, p1), optimize=True)
        p2 = name + '-photo.jpg'; M.photo(img, rnd).save(os.path.join(OUT, p2), quality=72)
        for p in (p1, p2): truth[p] = meta
    with open(os.path.join(HERE, 'mask_truth.json'), 'w', encoding='utf-8') as fp:
        json.dump(truth, fp, ensure_ascii=False, indent=1)
    print('作りました:', len(truth), '枚 →', OUT)


if __name__ == '__main__':
    main()
