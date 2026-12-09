/* 書き出し: 家計簿（月別）、仕訳帳、弥生・freee・マネーフォワードの取り込み用 CSV、申告ノートへの引き渡し、事業の科目別合計。
 * 各社の形式は公式ヘルプの記述どおり（SOURCES.md）。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util, L = () => MN.ledger;
  const CRLF = '\r\n';
  const slash = (d) => d.replace(/-/g, '/');
  const line = (cells) => cells.map(U().csvCell).join(',');
  function out(name, text, enc) {
    if (enc === 'sjis') { const r = MN.sjis.encodeSJIS(text); return { name, bytes: r.bytes, mime: 'text/csv', unknown: r.unknown, encoding: 'Shift_JIS' }; }
    return { name, bytes: MN.sjis.encodeUTF8BOM(text), mime: enc === 'json' ? 'application/json' : 'text/csv', unknown: [], encoding: 'UTF-8' };
  }
  // 半角で n 桁（全角は2桁）に切る（弥生の摘要は半角64桁まで）
  function cutWidth(s, n) { let w = 0, o = ''; for (const ch of String(s || '')) { const cw = ch.charCodeAt(0) < 0x80 || /[\uFF61-\uFF9F]/.test(ch) ? 1 : 2; if (w + cw > n) break; w += cw; o += ch; } return o; }
  const TAX = {
    yayoi: { exp: { 10: '課対仕入込10%', 8: '課対仕入込軽減8%' }, inc: { 10: '課税売上込10%', 8: '課税売上込軽減8%' }, none: '対象外' },
    freee: { exp: { 10: '課対仕入10%', 8: '課対仕入8%（軽）' }, inc: { 10: '課税売上10%', 8: '課税売上8%（軽）' }, none: '対象外' },
    mf: { exp: { 10: '課税仕入 10%', 8: '課税仕入 (軽)8%' }, inc: { 10: '課税売上 10%', 8: '課税売上 (軽)8%' }, none: '対象外' }
  };
  function taxPair(sys, j, taxable, exemptBlank) {
    const T = TAX[sys];
    if (!taxable) return exemptBlank ? ['', ''] : [T.none, T.none];
    const dr = j.kind === 'expense' && j.taxRate ? T.exp[j.taxRate] : T.none;
    const cr = j.kind === 'income' && j.taxRate ? T.inc[j.taxRate] : T.none;
    return [dr, cr];
  }
  const taxable = (st) => st.settings && st.settings.taxMode === 'taxable';
  // 弥生会計・やよいの青色申告: 弥生インポート形式（25項目・見出しなし・Shift_JIS）
  function yayoi(state) {
    const J = L().allJournal(state); const rows = [];
    for (const j of J) {
      const [dt, ct] = taxPair('yayoi', j, taxable(state), false);
      rows.push(line(['2000', '', '', slash(j.date), j.dr, j.drSub, '', dt, j.amount, '', j.cr, j.crSub, '', ct, j.amount, '', cutWidth(j.memo, 64), '', '', '0', '', cutWidth(j.partial ? '家事按分 ' : '', 180), '0', '0', 'no']));
    }
    return out('弥生インポート_' + state.year + '.csv', rows.join(CRLF) + CRLF, 'sjis');
  }
  // freee会計: 仕訳のインポート（[表題行]・[明細行]）
  function freee(state, enc) {
    const J = L().allJournal(state);
    const head = ['[表題行]', '日付', '伝票番号', '決算整理仕訳', '借方勘定科目', '借方補助科目', '借方税区分', '借方金額', '借方税額', '貸方勘定科目', '貸方補助科目', '貸方税区分', '貸方金額', '貸方税額', '摘要'];
    const rows = [line(head)];
    for (const j of J) { const [dt, ct] = taxPair('freee', j, taxable(state), true); rows.push(line(['[明細行]', slash(j.date), j.no, '', j.dr, j.drSub, dt, j.amount, '', j.cr, j.crSub, ct, j.amount, '', j.memo])); }
    return out('freee仕訳インポート_' + state.year + (enc === 'utf8' ? '_UTF-8' : '') + '.csv', rows.join(CRLF) + CRLF, enc === 'utf8' ? 'utf8' : 'sjis');
  }
  // マネーフォワード クラウド会計・確定申告: 仕訳帳のインポート（サンプルフォーマットの列）
  function mf(state, enc) {
    const J = L().allJournal(state);
    const head = ['取引No', '取引日', '借方勘定科目', '借方補助科目', '借方部門', '借方取引先', '借方税区分', '借方インボイス', '借方金額(円)', '借方税額', '貸方勘定科目', '貸方補助科目', '貸方部門', '貸方取引先', '貸方税区分', '貸方インボイス', '貸方金額(円)', '貸方税額', '摘要', '仕訳メモ', 'タグ', 'MF仕訳タイプ', '決算整理仕訳', '作成日時', '作成者', '最終更新日時', '最終更新者'];
    const rows = [line(head)];
    for (const j of J) { const [dt, ct] = taxPair('mf', j, taxable(state), true); rows.push(line([j.no, slash(j.date), j.dr, j.drSub, '', '', dt, '', j.amount, '', j.cr, j.crSub, '', '', ct, '', j.amount, '', String(j.memo).slice(0, 200), '明細ノート', '', j.partial ? '家事按分' : '', '', '', '', '', ''])); }
    return out('マネーフォワード仕訳帳_' + state.year + (enc === 'utf8' ? '_UTF-8' : '') + '.csv', rows.join(CRLF) + CRLF, enc === 'utf8' ? 'utf8' : 'sjis');
  }
  function journalCsv(state) {
    const J = L().allJournal(state);
    const rows = [line(['No', '日付', '借方科目', '借方補助', '貸方科目', '貸方補助', '金額', '摘要', '家事按分', '税率', 'インボイスの登録番号'])];
    for (const j of J) rows.push(line([j.no, j.date, j.dr, j.drSub, j.cr, j.crSub, j.amount, j.memo, j.partial ? 'あり' : '', taxable(state) ? (j.taxRate ? j.taxRate + '%' : '対象外') : '', j.invoiceNo || '']));
    return out('仕訳帳_' + state.year + '.csv', rows.join(CRLF) + CRLF, 'utf8');
  }
  function kakeiCsv(state) {
    const S = L().kakeiSummary(state); const K = MN.categories.KAKEI;
    const rows = [line(['費目', '家計調査の分類', ...[...Array(12).keys()].map((i) => (i + 1) + '月'), '合計'])];
    const add = (name, group, arr) => rows.push(line([name, group, ...arr.slice(1), arr[0]]));
    for (const k of K) if (k.id !== 'transfer' && S.grid[k.id][0]) add(k.name, k.group, S.grid[k.id]);
    if (S.grid.unclassified[0]) add('未分類', '', S.grid.unclassified);
    add('【収入の合計】', '', S.totals.income); add('【家計の支出（消費支出）】', '', S.totals.consume); add('【税金・社会保険料】', '', S.totals.nonConsume); add('【事業用（家計の外）】', '', S.totals.business);
    return out('家計簿_' + state.year + '.csv', rows.join(CRLF) + CRLF, 'utf8');
  }
  function businessCsv(state) {
    const B = L().businessTotals(state);
    const rows = [line(['科目', '決算書の欄', '金額'])];
    for (const r of B.rows) if (r.amount || r.kind === 'income') rows.push(line([r.name, r.line, r.amount]));
    rows.push(line(['収入の合計', '', B.income])); rows.push(line(['経費の合計', '', B.expense])); rows.push(line(['差引（青色申告特別控除の前）', '', B.profit]));
    return out('事業の科目別合計_' + state.year + '.csv', rows.join(CRLF) + CRLF, 'utf8');
  }
  // 申告ノートへ渡す事業の合計: { year, income:[{account, amount}], expenses:[{account, amount}], allocation_note? }
  function businessBlock(state) {
    if (state.settings && state.settings.mode === 'household') return null;
    const B = L().businessTotals(state);
    const income = B.rows.filter((r) => r.kind === 'income' && r.amount > 0).map((r) => ({ account: r.name, amount: Math.round(r.amount) }));
    const expenses = B.rows.filter((r) => r.kind === 'expense' && r.amount > 0).map((r) => ({ account: r.name, amount: Math.round(r.amount) }));
    if (!income.length && !expenses.length) return null;
    const out = { year: state.year, income, expenses };
    const alloc = Object.entries((state.settings && state.settings.allocation) || {}).filter(([, v]) => v > 0 && v < 100);
    const partial = (state.txns || []).filter((t) => t.biz > 0 && t.biz < 100).length;
    if (alloc.length || partial) out.allocation_note = ('家計と共用の支払いは仕事に使った割合だけを経費にしました（家事按分）' + (alloc.length ? '。割合: ' + alloc.map(([k, v]) => k + ' ' + v + '%').join('・') : '') + (partial ? '。対象の明細 ' + partial + '件' : '')).slice(0, 200);
    return out;
  }
  // 申告ノート（proofgauge/shinkoku-note）の取り込み用JSON v1 へ: 医療費の明細
  function shinkokuHandoff(state) {
    const med = []; const notes = [];
    for (const t of state.txns || []) {
      if (!t.medical || t.dir !== 'out' || t.kakei === 'transfer') continue;
      const kind = t.medical.kind || 'other';
      const paid = t.medical.amount || (t.receipt && t.receipt.medicineTotal && kind === 'drug' ? t.receipt.medicineTotal : t.amount);
      if (!(paid > 0)) continue;
      const item = { payee: String(t.desc).slice(0, 60), category: ['treat', 'drug', 'care', 'other'].includes(kind) ? kind : 'other', paid, date: t.date };
      if (t.medical.patient) item.patient = String(t.medical.patient).slice(0, 30);
      if (kind === 'drug' && !(t.medical.amount || (t.receipt && t.receipt.medicineTotal))) { item.note = '医薬品以外が含まれていないか確認'; notes.push(t.desc); }
      med.push(item);
    }
    const obj = { format: 'shinkoku-note-import', version: 1, year: state.year, generator: 'meisai-note', note: '明細ノートから書き出した医療費（' + med.length + '件）', medical: med };
    const biz = businessBlock(state); if (biz) { obj.business = biz; obj.note = '明細ノートから書き出した医療費（' + med.length + '件）と事業の収入・経費の合計'; }
    return Object.assign(out('申告ノートへ渡す_' + state.year + '.json', JSON.stringify(obj, null, 1), 'json'), { count: med.length, check: notes, business: obj.business || null });
  }
  MN.exports = { businessBlock, yayoi, freee, mf, journalCsv, kakeiCsv, businessCsv, shinkokuHandoff, cutWidth, TAX };
})(typeof globalThis !== 'undefined' ? globalThis : this);
