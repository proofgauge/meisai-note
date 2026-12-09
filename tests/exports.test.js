'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'); const path = require('path');
const MN = require('../src/index.js'); const X = MN.exports;
const st = MN.demo.build(2026); const J = MN.ledger.allJournal(st);
const dec = (o) => MN.sjis.decode(o.bytes).text;
const rows = (text) => MN.statement.parseCSV(text);

test('弥生インポート形式: 25項目・見出しなし・Shift_JIS・CRLF・識別フラグ2000', () => {
  for (const mode of ['exempt', 'taxable']) {
    st.settings.taxMode = mode; const o = X.yayoi(st); assert.equal(o.encoding, 'Shift_JIS'); assert.deepEqual(o.unknown, []);
    const text = dec(o); assert.ok(text.endsWith('\r\n')); assert.ok(!/[^\r]\n/.test(text));
    const r = rows(text); assert.equal(r.length, J.length);
    for (const x of r) { assert.equal(x.length, 25); assert.equal(x[0], '2000'); assert.match(x[3], /^2026\/\d{2}\/\d{2}$/); assert.equal(x[8], x[14]); assert.ok(MN.util.toHalf(x[16]).length <= 64); }
    const taxes = new Set(r.flatMap((x) => [x[7], x[13]]));
    if (mode === 'exempt') assert.deepEqual([...taxes], ['対象外']);
    else { assert.ok(taxes.has('課対仕入込10%')); assert.ok(taxes.has('課税売上込10%')); for (const t of taxes) assert.ok(['対象外', '課対仕入込10%', '課対仕入込軽減8%', '課税売上込10%', '課税売上込軽減8%'].includes(t), t); }
  }
  st.settings.taxMode = 'exempt';
});

test('freee: [表題行]・[明細行]、日付は YYYY/MM/DD、免税なら税区分は空欄', () => {
  for (const enc of ['sjis', 'utf8']) {
    const o = X.freee(st, enc); const r = rows(dec(o));
    assert.equal(r[0][0], '[表題行]'); assert.deepEqual(r[0].slice(1, 5), ['日付', '伝票番号', '決算整理仕訳', '借方勘定科目']);
    assert.equal(r.length, J.length + 1); for (const x of r.slice(1)) { assert.equal(x[0], '[明細行]'); assert.equal(x.length, r[0].length); assert.equal(x[6], ''); }
  }
  st.settings.taxMode = 'taxable'; const r = rows(dec(X.freee(st))); assert.ok(r.some((x) => x[6] === '課対仕入10%')); st.settings.taxMode = 'exempt';
});

test('マネーフォワード: サンプルフォーマットの列', () => {
  const r = rows(dec(X.mf(st)));
  assert.deepEqual(r[0].slice(0, 3), ['取引No', '取引日', '借方勘定科目']); assert.ok(r[0].includes('貸方金額(円)')); assert.ok(r[0].includes('MF仕訳タイプ'));
  for (const x of r.slice(1)) assert.equal(x.length, r[0].length);
  assert.ok(r.some((x) => x[r[0].indexOf('MF仕訳タイプ')] === '家事按分'));
});

test('家計簿・仕訳帳・事業の合計の CSV（UTF-8・BOM付き）', () => {
  for (const f of [X.kakeiCsv, X.journalCsv, X.businessCsv]) { const o = f(st); assert.equal(o.encoding, 'UTF-8'); assert.deepEqual([...o.bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]); assert.ok(rows(dec(o)).length > 3); }
});

test('摘要を半角の桁で切る', () => { assert.equal(X.cutWidth('あいうabc', 7), 'あいうa'); assert.equal(X.cutWidth('ｱｲｳ', 2), 'ｱｲ'); });

test('申告ノートへ渡す: 医療費と事業の合計（business ブロック）を1ファイルに', () => {
  const o = X.shinkokuHandoff(st); const obj = JSON.parse(dec(o));
  assert.equal(obj.format, 'shinkoku-note-import'); assert.ok(obj.medical.length >= 5);
  for (const m of obj.medical) { assert.ok(['treat', 'drug', 'care', 'other'].includes(m.category)); assert.ok(m.paid > 0); }
  const b = obj.business; assert.ok(b); assert.equal(b.year, 2026);
  assert.deepEqual(Object.keys(b).sort(), ['allocation_note', 'expenses', 'income', 'year']);
  for (const x of b.income.concat(b.expenses)) { assert.deepEqual(Object.keys(x).sort(), ['account', 'amount']); assert.ok(Number.isInteger(x.amount)); }
  const B = MN.ledger.businessTotals(st);
  assert.equal(b.income.reduce((a, x) => a + x.amount, 0), B.income); assert.equal(b.expenses.reduce((a, x) => a + x.amount, 0), B.expense);
  assert.match(b.allocation_note, /通信費 40%/);
  const errs = MN.schema.validate(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'shinkoku-import-business.schema.json'), 'utf8')), obj); assert.deepEqual(errs, []);
  const sp = (process.env.SHINKOKU_SCHEMA || '');
  if (fs.existsSync(sp)) { const noBiz = Object.assign({}, obj); delete noBiz.business; assert.deepEqual(MN.schema.validate(JSON.parse(fs.readFileSync(sp, 'utf8')), noBiz), [], '医療費の部分は今の申告ノートの形にも合う'); }
  const hh = MN.model.load(MN.model.serialize(st)); hh.settings.mode = 'household'; assert.equal(JSON.parse(dec(X.shinkokuHandoff(hh))).business, undefined, '家計だけのときは渡さない');
});

test('仕訳帳の CSV にインボイスの登録番号を残す', () => {
  const s2 = MN.model.load(MN.model.serialize(st)); const t = s2.txns.find((x) => x.kakei === 'business' && x.dir === 'out'); t.receipt = { items: [], invoice: true, invoiceNo: 'T1234567890123' };
  const r = rows(dec(X.journalCsv(s2))); const ci = r[0].indexOf('インボイスの登録番号'); assert.ok(ci > 0); assert.ok(r.some((x) => x[ci] === 'T1234567890123'));
});
