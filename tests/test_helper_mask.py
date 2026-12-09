# 読み取り係の伏せ方（明細ノートの src/guard.js と同じ結果になること）: python3 tests/test_helper_mask.py
import os, sys, json, subprocess
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'helper'))
import meisai_ocr as M

MY, CARD = '123456789018', '4111 1111 1111 1111'
cases = []
for mode, want in (('none', (MY, CARD, '1234')), ('all', ('＊＊＊＊',) * 3), ('last2', ('＊＊＊＊18', '＊＊＊＊11', '＊＊＊＊34')), ('last4', ('＊＊＊＊9018', '＊＊＊＊1111', '＊＊＊＊1234'))):
    o = {'mynumber': mode, 'secret': mode, 'card': mode}
    cases.append((M.mask_numbers('通知 ' + MY + ' 控え', o), '通知 ' + want[0] + ' 控え'))
    cases.append((M.mask_numbers('ｶｰﾄﾞ ' + CARD, o), 'ｶｰﾄﾞ ' + want[1]))
    cases.append((M.mask_numbers('暗証番号 1234', o), '暗証番号 ' + want[2]))
for s in ('登録番号 T1234567890123', 'JAN 4901234567894', '取引番号 123456789012', '電話 03-1234-5678'):
    cases.append((M.mask_numbers(s, M.MASK_DEFAULTS), s))
cases.append((M.mask_numbers('マイナンバー：1234 5678 9012', M.MASK_DEFAULTS), 'マイナンバー：＊＊＊＊'))
assert M.my_number_ok(MY) and not M.my_number_ok('123456789012')
bad = [(g, w) for g, w in cases if g != w]
for g, w in bad:
    print('NG', repr(g), '!=', repr(w))
# Node 側と同じ結果か
node = subprocess.run(['node', '-e', 'const MN=require("./src/index.js");const xs=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(JSON.stringify(xs.map(s=>MN.guard.mask(s))))'],
                      input=json.dumps([w for _, w in cases[:0]] + ['通知 ' + MY, 'ｶｰﾄﾞ ' + CARD, '暗証番号 1234', 'マイナンバー 1234-5678-9012', 'T1234567890123']), capture_output=True, text=True, cwd=os.path.join(os.path.dirname(__file__), '..'))
js = json.loads(node.stdout)
py = [M.mask_numbers(s, M.MASK_DEFAULTS) for s in ['通知 ' + MY, 'ｶｰﾄﾞ ' + CARD, '暗証番号 1234', 'マイナンバー 1234-5678-9012', 'T1234567890123']]
if js != py:
    bad.append((py, js)); print('NG node/python', py, js)
print('{} 件 OK / {} 件 NG'.format(len(cases) + 1 - len(bad), len(bad)))
sys.exit(1 if bad else 0)
