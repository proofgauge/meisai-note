'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const MN = require('../src/index.js'); const S = MN.statement;

test('Shift_JIS と UTF-8 を見分けて読む・書く', () => {
  const text = '日付,摘要,金額\r\n2026/11/03,ｺｰﾌﾟﾐﾄﾞﾘ ①髙﨑～－¥,1234\r\n';
  const sj = MN.sjis.encodeSJIS(text);
  assert.deepEqual(sj.unknown, []);
  assert.equal(MN.sjis.decode(sj.bytes).text, text.replace('¥', '\\'));
  assert.equal(MN.sjis.decode(MN.sjis.encodeUTF8BOM(text)).text, text);
  assert.equal(MN.sjis.decode(new TextEncoder().encode(text)).text, text);
  assert.equal(MN.sjis.decode(sj.bytes).encoding, 'Shift_JIS');
  const bad = MN.sjis.encodeSJIS('絵文字😀');
  assert.ok(bad.unknown.includes('😀'));
});

test('CSV: 引用符・改行入りのセル', () => {
  const rows = S.parseCSV('a,"b,1","c""d"\r\n"e\nf",g,h\n');
  assert.deepEqual(rows, [['a', 'b,1', 'c"d'], ['e\nf', 'g', 'h']]);
});

test('三菱UFJ形式（支払い金額・預かり金額の2列、Shift_JIS）', () => {
  const csv = '日付,摘要,摘要内容,支払い金額,預かり金額,差引残高,メモ,未資金化区分,入払区分\r\n2026/1/5,振込,ﾌﾘｺﾐ ｾｲｶﾂﾋ,100000,,350000,,,支払い\r\n2026/1/25,給料,ﾎｼﾉ ｶﾞｸｴﾝ,,312000,662000,,,預かり\r\n';
  const bytes = MN.sjis.encodeSJIS(csv).bytes; const r = S.parseCSVText(MN.sjis.decode(bytes).text, 2026);
  assert.equal(r.profile.id, 'mufg');
  assert.deepEqual(r.items.map((x) => [x.date, x.amount, x.dir]), [['2026-01-05', 100000, 'out'], ['2026-01-25', 312000, 'in']]);
  assert.match(r.items[0].desc, /振込 ﾌﾘｺﾐ ｾｲｶﾂﾋ/);
});

test('楽天銀行形式（入出金(円) が符号付きの1列）', () => {
  const r = S.parseCSVText('取引日,入出金(円),取引後残高(円),入出金内容\n20260105,-2980,97020,ﾃﾞﾋﾞｯﾄ ADOBE\n20260131,330000,427020,ﾌﾘｺﾐ ｶ)ｱｵﾊﾞﾃﾞｻﾞｲﾝ\n', 2026);
  assert.equal(r.profile.id, 'rakuten-bank');
  assert.deepEqual(r.items.map((x) => [x.amount, x.dir]), [[2980, 'out'], [330000, 'in']]);
});

test('楽天カード形式（利用金額はプラスが支払い・返品はマイナス）', () => {
  const r = S.parseCSVText('"利用日","利用店名・商品名","利用者","支払方法","利用金額","支払手数料","支払総額","12月支払金額","1月繰越残高","新規サイン"\n"2026/11/03","コープミドリ","本人","1回払い","5230","0","5230","5230","0","*"\n"2026/11/05","ことり書店 返品","本人","1回払い","-880","0","-880","-880","0",""\n', 2026);
  assert.equal(r.profile.id, 'rakuten-card');
  assert.deepEqual(r.items.map((x) => [x.desc, x.amount, x.dir]), [['コープミドリ', 5230, 'out'], ['ことり書店 返品', 880, 'in']]);
});

test('ゆうちょ形式', () => {
  const r = S.parseCSVText('取引日,受入金額（円）,払出金額（円）,詳細１,詳細２,現在（貸付）高\n20260210,,5000,ATM,ｹﾞﾝｷﾝ ﾋｷﾀﾞｼ,100000\n', 2026);
  assert.equal(r.profile.id, 'yucho');
  assert.deepEqual(r.items.map((x) => [x.amount, x.dir]), [[5000, 'out']]);
});

test('見出しの無いカード明細は中身から列を推測し、カード番号らしき並びは伏せる', () => {
  const r = S.parseCSVText('ホシノ　ミサキ　様,4980-****-****-1234,ことりカード\n2026/11/02,ことり文具店,2890,１,１,2890,\n2026/11/09,ADOBE SYSTEMS 4111111111111111,7780,１,１,7780,\n', 2026);
  assert.equal(r.profile.id, 'no-header');
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.items.map((x) => [x.amount, x.dir]), [[2890, 'out'], [7780, 'out']]);
  assert.equal(r.items[1].desc, 'ADOBE SYSTEMS ＊＊＊＊1111');
});

test('練習用 CSV（examples と同じ4種類）がすべて読める', () => {
  for (const [name, f] of Object.entries(MN.demo.csv(2026))) {
    const bytes = f.sjis ? MN.sjis.encodeSJIS(f.text).bytes : MN.sjis.encodeUTF8BOM(f.text);
    const r = S.parseCSVText(MN.sjis.decode(bytes).text, 2026);
    assert.ok(r.items.length > 10, name); assert.equal(r.skipped <= 2, true, name + ' skipped ' + r.skipped);
  }
});

test('貼り付け: 表と1行ずつのメモ', () => {
  const tab = S.parsePaste('2026/11/03\tスーパーみどり\t3,468\n2026/11/05\tことりマート\t498\n', 2026);
  assert.deepEqual(tab.items.map((x) => x.amount), [3468, 498]);
  const lines = S.parsePaste('11/9 アマゾン 2,980\n11/25 給与 +285,000\n11/27 ひかり電力 ▲8,915\nメモだけの行', 2026);
  assert.deepEqual(lines.items.map((x) => [x.date, x.desc, x.amount, x.dir]), [['2026-11-09', 'アマゾン', 2980, 'out'], ['2026-11-25', '給与', 285000, 'in'], ['2026-11-27', 'ひかり電力', 8915, 'out']]);
  assert.equal(lines.skipped, 1);
});

test('公式ヘルプの見出しどおりの楽天銀行・ゆうちょ（入出金先内容・残高(円)・入出金明細ＩＤ）と、三菱UFJの点区切りの日付', () => {
  const r = S.parseCSVText('取引日,入出金(円),残高(円),入出金先内容\n20260105,-2980,97020,デビット ADOBE\n20260131,330000,427020,振込 アオバデザイン\n', 2026);
  assert.equal(r.profile.id, 'rakuten-bank'); assert.deepEqual(r.items.map((x) => [x.desc, x.amount, x.dir]), [['デビット ADOBE', 2980, 'out'], ['振込 アオバデザイン', 330000, 'in']]);
  const y = S.parseCSVText('取引日,入出金明細ＩＤ,受入金額（円）,払出金額（円）,詳細１,詳細２,現在（貸付）高\n20260210,1,,5000,ATM,ゲンキン,100000\n', 2026);
  assert.equal(y.profile.id, 'yucho'); assert.deepEqual(y.items.map((x) => [x.desc, x.amount, x.dir]), [['ATM ゲンキン', 5000, 'out']]);
  const m = S.parseCSVText('日付,摘要,摘要内容,支払い金額,預かり金額,差引残高\n2026.01.05,振込,ｱｵﾊﾞ,"1,200",,"98,800"\n', 2026);
  assert.equal(m.profile.id, 'mufg'); assert.deepEqual(m.items.map((x) => [x.date, x.amount, x.dir]), [['2026-01-05', 1200, 'out']]);
});
