'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'); const path = require('path');
const MN = require('../src/index.js'); const R = MN.receipt;

test('レシート: 合計・日付・支払先・品目・軽減税率・インボイス', () => {
  const lines = ['スーパーみどり', '青葉台店', 'TEL 045-000-0000', '登録番号 T1234567890123', '2026年11月3日(火) 18:42', '※国産たまご10個 268', '※牛乳 1000ml 238', '台所用洗剤 328', '小計 ¥834', '(8%対象 ¥506)', '(10%対象 ¥328)', '合計 ¥834', 'お預り ¥1,000', 'お釣り ¥166'];
  const r = R.parseReceipt(lines.map((l) => MN.guard.mask(l)), 2026);
  assert.equal(r.date, '2026-11-03'); assert.equal(r.total, 834); assert.equal(r.payee, 'スーパーみどり'); assert.equal(r.method, 'cash');
  assert.equal(r.invoice, true); assert.equal(r.invoiceNo, 'T1234567890123', '登録番号は番号ごと残す'); assert.equal(r.items.length, 3); assert.equal(r.items.filter((x) => x.reduced).length, 2);
  assert.equal(r.reduced8, 506); assert.equal(r.std10, 328); assert.ok(r.checks.some((c) => c.includes('品目の合計')));
});

test('レシート: 医薬品（★）とクリニックの領収書', () => {
  const d = R.parseReceipt(['ひかりドラッグ 本町店', '2026/10/21 11:05', '★かぜ薬 錠剤 1,680', 'ティッシュ 398', '合計 ¥2,078', 'クレジット ¥2,078'], 2026);
  assert.equal(d.medicineTotal, 1680); assert.equal(d.method, 'card');
  const c = R.parseReceipt(['さくら内科クリニック', '領収書', '令和8年9月12日', '保険点数 412点', '領収金額 1,240円'], 2026);
  assert.equal(c.medicalKind, 'treat'); assert.equal(c.total, 1240); assert.equal(c.date, '2026-09-12');
});

test('読み取り係の結果（架空の20枚）: 日付・合計・支払先・明細の行', () => {
  const ocr = R.checkOcrFile(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'ocr-result.json'), 'utf8')));
  const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'ocr-bench', 'truth.json'), 'utf8'));
  let ok = 0, n = 0;
  for (const f of ocr.files) {
    const t = truth[f.name]; if (!t) continue;
    const p = R.parsePage(f.pages[0], 2026);
    if (t.kind === 'receipt') { for (const k of ['date', 'total']) { n++; if (p[k] === t[k]) ok++; } }
    else for (const row of t.rows) { n++; if ((p.rows || []).some((g) => g.date === row.date && g.amount === row.amount && (!row.dir || g.dir === row.dir))) ok++; }
  }
  assert.ok(n >= 16, 'n=' + n); assert.ok(ok / n >= 0.95, ok + '/' + n);
});

test('読み取り結果の形が違う・画像の形が変ならはじく。カード番号は設定どおり伏せる', () => {
  assert.throws(() => R.checkOcrFile({ format: 'x' }));
  assert.throws(() => R.checkOcrFile({ format: 'meisai-ocr', version: 1, files: [{ name: 'a', pages: [{ lines: [], thumb: 'javascript:alert(1)' }] }] }));
  const o = R.checkOcrFile({ format: 'meisai-ocr', version: 1, files: [{ name: 'a', pages: [{ lines: [{ text: 'ｶｰﾄﾞ 4111111111111111' }] }] }] });
  assert.equal(o.files[0].pages[0].lines[0].text, 'ｶｰﾄﾞ ＊＊＊＊1111');
});

const ok = () => ({ format: 'meisai-import', version: 1, year: 2026, generator: 'grok', entries: [{ kind: 'receipt', date: '2026-11-03', payee: 'スーパーみどり', amount: 834, direction: 'out', method: 'cash', items: [{ name: '牛乳', amount: 506, reduced: true }, { name: '洗剤', amount: 328 }], reduced8: 506, std10: 328, invoice: true, category_hint: 'food' }] });

test('Grok の取り込み用JSON: 正しい形なら通る（前後の文章やコードブロックがあっても）', () => {
  const fence = String.fromCharCode(96).repeat(3);
  const r = MN.grok.check('こちらです\n' + fence + 'json\n' + JSON.stringify(ok()) + '\n' + fence + '\n以上です', 2026);
  assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.deepEqual(r.warnings, []);
  const c = MN.grok.toCandidates(r.data);
  assert.equal(c[0].desc, 'スーパーみどり'); assert.equal(c[0].receipt.items.length, 2); assert.equal(c[0].hint, 'food');
  const ex = fs.readFileSync(path.join(__dirname, '..', 'examples', 'Grokの取り込み用JSONの例.json'), 'utf8');
  assert.equal(MN.grok.check(ex, 2026).ok, true);
});

test('Grok の取り込み用JSON: 形の違い・番号・ない日付・合わない合計', () => {
  const bad = (f) => { const o = ok(); f(o); return MN.grok.check(o, 2026); };
  assert.equal(bad((o) => { o.entries[0].extra = 1; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].amount = -5; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].amount = 12.5; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].date = '2026/11/03'; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].date = '2026-02-30'; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].direction = 'sideways'; }).ok, false);
  assert.equal(bad((o) => { o.entries[0].category_hint = 'beer'; }).ok, false);
  assert.equal(bad((o) => { o.format = 'other'; }).ok, false);
  assert.equal(bad((o) => { o.entries = []; }).ok, false);
  const m1 = bad((o) => { o.entries[0].note = 'マイナンバー 123456789018'; o.entries[0].payee = 'ｶｰﾄﾞ 4111111111111111 店'; });
  assert.equal(m1.ok, true); assert.equal(m1.data.entries[0].note, 'マイナンバー ＊＊＊＊'); assert.equal(m1.data.entries[0].payee, 'ｶｰﾄﾞ ＊＊＊＊1111 店');
  assert.ok(m1.warnings.some((x) => /番号を伏せました/.test(x)));
  const m2 = bad((o) => { o.entries[0].note = '暗証番号は1234'; }); assert.equal(m2.data.entries[0].note, '暗証番号は＊＊＊＊');
  assert.equal(bad((o) => { o.entries[0].invoice_no = 'T1234567890123'; }).ok, true);
  assert.equal(bad((o) => { o.entries[0].invoice_no = 'T123'; }).ok, false);
  const inv = bad((o) => { o.entries[0].invoice_no = 'T1234567890123'; }); assert.equal(MN.grok.toCandidates(inv.data)[0].receipt.invoiceNo, 'T1234567890123');
  const w = bad((o) => { o.entries[0].items[0].amount = 500; });
  assert.equal(w.ok, true); assert.ok(w.warnings.some((x) => x.includes('品目の合計')));
  assert.equal(MN.grok.check('{ 壊れた', 2026).ok, false);
});
