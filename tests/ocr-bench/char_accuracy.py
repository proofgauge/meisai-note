#!/usr/bin/env python3
"""読み取りの文字の正しさを測る: 1 - CER（正解の文字数に対する、編集距離の割合）。
使い方: python3 tests/ocr-bench/char_accuracy.py <meisai-ocr の結果.json> [--ndl <ndlocr-lite の出力フォルダ>]
空白は数えない。全角半角は NFKC でそろえる。番号は既定の伏せ方（マイナンバー・暗証番号は全部、カード番号は下4桁を残す）で両方とも伏せてから比べる。"""
import json, os, re, sys, unicodedata
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'helper'))
from meisai_ocr import mask_numbers  # noqa

def norm(s):
    s = unicodedata.normalize('NFKC', mask_numbers(s)).replace('\\', '¥').replace('￥', '¥')
    return re.sub(r'\s+', '', s)

def lev(a, b):
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

def score(truth, got):
    rows = []
    for name, t in sorted(truth.items()):
        ref = norm(''.join(t['lines'])); hyp = norm(''.join(got.get(name, [])))
        rows.append((name, len(ref), lev(ref, hyp)))
    return rows

def main():
    truth = json.load(open(os.path.join(HERE, 'truth.json'), encoding='utf-8'))
    res = json.load(open(sys.argv[1], encoding='utf-8'))
    pp = {f['name']: [l['text'] for p in f['pages'] for l in p['lines']] for f in res['files']}
    engines = [('PP-OCRv6 small', pp)]
    if '--ndl' in sys.argv:
        d = sys.argv[sys.argv.index('--ndl') + 1]; ndl = {}
        for name in truth:
            p = os.path.join(d, os.path.splitext(name)[0] + '.json')
            if os.path.exists(p):
                j = json.load(open(p, encoding='utf-8'))
                ndl[name] = [x['text'] for page in j['contents'] for x in page]
        engines.append(('NDLOCR-Lite v2', ndl))
    out = {}
    for label, got in engines:
        rows = score(truth, got)
        tot = sum(r[1] for r in rows); err = sum(r[2] for r in rows)
        scan = [r for r in rows if '-scan' in r[0]]; photo = [r for r in rows if '-photo' in r[0]]
        acc = lambda rs: 1 - sum(r[2] for r in rs) / max(1, sum(r[1] for r in rs))
        out[label] = {'all': round(acc(rows), 4), 'scan': round(acc(scan), 4), 'photo': round(acc(photo), 4), 'chars': tot, 'per_file': {r[0]: round(1 - r[2] / max(1, r[1]), 3) for r in rows}}
        print('{:16s} 全体 {:.3f}  スキャン/画面 {:.3f}  写真風 {:.3f}  （正解 {} 文字）'.format(label, acc(rows), acc(scan), acc(photo), tot))
    if '--json' in sys.argv:
        print(json.dumps(out, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
