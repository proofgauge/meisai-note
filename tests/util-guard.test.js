'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const MN = require('../src/index.js'); const U = MN.util, G = MN.guard;

test('全角・半角カナ・金額・日付の読み方', () => {
  assert.equal(U.toHalf('ＡＢＣ１２３　'), 'ABC123 ');
  assert.equal(U.kanaToFull('ｺｰﾌﾟﾐﾄﾞﾘ ｶﾞｽ'), 'コープミドリ ガス');
  assert.equal(U.parseYen('¥1,234'), 1234);
  assert.equal(U.parseYen('▲8,915'), -8915);
  assert.equal(U.parseYen('-500円'), -500);
  assert.equal(U.parseDate('2026/11/3'), '2026-11-03');
  assert.equal(U.parseDate('20261103'), '2026-11-03');
  assert.equal(U.parseDate('令和8年11月3日'), '2026-11-03');
  assert.equal(U.parseDate('R8.11.3'), '2026-11-03');
  assert.equal(U.parseDate('11/3', 2026), '2026-11-03');
  assert.equal(U.parseDate('2026/2/30'), null);
  assert.equal(U.validYMD(2028, 2, 29), '2028-02-29');
});

test('店の名前のまとめ方（支店名・数字・法人の形を除く）', () => {
  const k = U.merchantKey('ｺｰﾌﾟﾐﾄﾞﾘ 青葉台店 1234');
  assert.equal(k, U.merchantKey('コープミドリ 本町店'));
  assert.equal(U.merchantKey('株式会社ことりネット'), U.merchantKey('ことりネット（株）'));
  assert.notEqual(U.merchantKey('ことりマート'), U.merchantKey('ひかりマート'));
});

test('CSV のセルと HTML の書き方', () => {
  assert.equal(U.csvCell('a,"b"'), '"a,""b"""');
  assert.equal(U.esc('<b>&"'), '&lt;b&gt;&amp;&quot;');
});

const MY = '123456789018'; // 検査用数字が合う架空の12桁（P1..P11 の算式、平成26年総務省令第85号 第5条）
const CARD = '4111 1111 1111 1111'; // Luhn が合うテスト用の番号

test('マイナンバーの検査用数字（総務省令の算式）と Luhn', () => {
  assert.equal(G.myNumberOk(MY), true);
  assert.equal(G.myNumberOk('123456789012'), false);
  assert.equal(G.myNumberOk('000000000000'), true);
  assert.equal(G.luhnOk('4111111111111111'), true);
  assert.equal(G.luhnOk('4111111111111112'), false);
  assert.equal(G.luhnOk('36000000000008'), true); // 14桁
  assert.equal(G.luhnOk('4111111111111'), false); // 13桁は対象外
});

const cases = { none: null, all: '＊＊＊＊', last2: '＊＊＊＊', last4: '＊＊＊＊' };
for (const mode of G.MODES) {
  test('マイナンバーの伏せ方: ' + G.MODE_LABEL[mode], () => {
    const o = { mynumber: mode, secret: 'all', card: 'last4' };
    const a = G.maskText('通知 ' + MY + ' 控え', o); const b = G.maskText('マイナンバー：1234 5678 9012', o);
    const want = { none: [MY, '1234 5678 9012'], all: ['＊＊＊＊', '＊＊＊＊'], last2: ['＊＊＊＊18', '＊＊＊＊12'], last4: ['＊＊＊＊9018', '＊＊＊＊9012'] }[mode];
    assert.equal(a.text, '通知 ' + want[0] + ' 控え'); assert.equal(b.text, 'マイナンバー：' + want[1]);
    assert.equal(a.found.mynumber, 1); assert.equal(b.found.mynumber, 1);
  });
  test('暗証番号・パスワードの伏せ方: ' + G.MODE_LABEL[mode], () => {
    const o = { mynumber: 'all', secret: mode, card: 'last4' };
    const want = { none: ['1234', 'abc987'], all: ['＊＊＊＊', '＊＊＊＊'], last2: ['＊＊＊＊34', '＊＊＊＊87'], last4: ['＊＊＊＊1234', '＊＊＊＊c987'] }[mode];
    assert.equal(G.mask('暗証番号 1234', o), '暗証番号 ' + want[0]);
    assert.equal(G.mask('パスワード=abc987', o), 'パスワード=' + want[1]);
    assert.equal(G.mask('ATMで暗証番号を変更', o), 'ATMで暗証番号を変更', '値の無い言葉だけはそのまま');
  });
  test('カード番号の伏せ方: ' + G.MODE_LABEL[mode], () => {
    const o = { mynumber: 'all', secret: 'all', card: mode };
    const want = { none: CARD, all: '＊＊＊＊', last2: '＊＊＊＊11', last4: '＊＊＊＊1111' }[mode];
    const r = G.maskText('ｶｰﾄﾞ ' + CARD + ' ﾘﾖｳ', o);
    assert.equal(r.text, 'ｶｰﾄﾞ ' + want + ' ﾘﾖｳ'); assert.equal(r.found.card, 1);
    assert.equal(G.mask('4111-1111-1111-1111', o), mode === 'none' ? '4111-1111-1111-1111' : want);
  });
}

test('既定の伏せ方: マイナンバー・暗証番号は全部、カード番号は下4桁を残す', () => {
  G.setOptions(null);
  assert.deepEqual(G.getOptions(), { mynumber: 'all', secret: 'all', card: 'last4' });
  assert.equal(G.mask('ｶｰﾄﾞ 4111111111111111'), 'ｶｰﾄﾞ ＊＊＊＊1111');
  assert.equal(G.mask('個人番号 ' + MY), '個人番号 ＊＊＊＊');
});

test('伏せない物: 登録番号（T＋13桁）・JANコード・取引番号・電話・日付・金額', () => {
  for (const s of ['登録番号 T1234567890123', 'JAN 4901234567894', '取引番号 123456789012', '整理番号 98765432101234', '電話 03-1234-5678', '2026-11-03 ¥1,234,567', 'ふつう 0012345 ATM'])
    assert.equal(G.mask(s), s, s);
});

test('ノートや JSON の中を、写しを作ってまとめて伏せる（画像はそのまま）', () => {
  const src = { a: 'ok', b: ['個人番号 ' + MY], c: { memo: 'ｶｰﾄﾞ ' + CARD }, img: 'data:image/png;base64,QUJD' };
  const r = G.maskDeep(src);
  assert.equal(r.value.b[0], '個人番号 ＊＊＊＊'); assert.equal(r.value.c.memo, 'ｶｰﾄﾞ ＊＊＊＊1111'); assert.equal(r.value.img, src.img);
  assert.equal(src.b[0], '個人番号 ' + MY, '元は変えない'); assert.deepEqual(r.found, { mynumber: 1, secret: 0, card: 1 });
  assert.match(G.foundText(r.found), /マイナンバー 1件/);
});

test('読み取り係へ渡す引数', () => {
  assert.deepEqual(G.helperFlags({ mynumber: 'none', secret: 'last2', card: 'all' }), ['--mask-mynumber', 'none', '--mask-secret', 'last2', '--mask-card', 'all']);
  assert.deepEqual(G.normalize({ card: 'bogus' }), G.DEFAULTS);
});
