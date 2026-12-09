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

test('番号の遮断: 書く欄では拒否する', () => {
  for (const s of ['暗証番号 1234', 'パスワード abc', 'マイナンバー', '個人番号', 'カード番号を控える', '口座番号', 'PIN 0000', 'ｾｷｭﾘﾃｨｺｰﾄﾞ', '1234 5678 9012 3456', '123456789012'])
    assert.equal(G.checkText(s).ok, false, s);
  for (const s of ['スーパーみどり', '2026-11-03', '¥1,234,567', '電話 03-1234-5678', '整理番号 12345678901'])
    assert.equal(G.checkText(s).ok, true, s);
});

test('番号の遮断: 取り込む文字は伏せる（登録番号は T(登録番号) に）', () => {
  assert.equal(G.mask('登録番号 T1234567890123'), '登録番号 T(登録番号)');
  assert.equal(G.mask('ｶｰﾄﾞ 4980-1234-5678-9012 ﾘﾖｳ'), 'ｶｰﾄﾞ ＊＊＊＊ ﾘﾖｳ');
  assert.equal(G.mask('ふつう 0012345 ATM'), 'ふつう 0012345 ATM');
  assert.equal(G.mask('暗証番号を変更'), '（伏せました）');
});

test('番号の遮断: 読み込むノートの中を調べる（キーの名前も）', () => {
  assert.equal(G.scan({ a: 'ok', b: ['スーパー'] }).length, 0);
  assert.ok(G.scan({ a: { memo: 'マイナンバー 1234' } }).length > 0);
  assert.ok(G.scan({ password: 'x' }).length > 0);
  assert.ok(G.scan({ n: [{ t: '1111222233334444' }] }).length > 0);
});
