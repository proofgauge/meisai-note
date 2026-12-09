/* 仕訳と集計。
 * 1件の明細から、複式の仕訳（借方・貸方）を作る。家事按分は明細ごとに、事業の部分だけを経費にする（国税庁「帳簿の記帳のしかた」の原則）。
 * 事業用の口座から私用に払った分は事業主貸、私用の口座・カードから事業の経費を払った分は事業主借。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const ACCT_KAMOKU = { bank: '普通預金', card: '未払金', cash: '現金', emoney: '現金' };
  const NO_TAX = new Set(['租税公課', '損害保険料', '給料賃金', '利子割引料', '減価償却費', '貸倒金', '事業主貸', '事業主借', '現金', '普通預金', '未払金']);
  function acctById(state, id) { return (state.accounts || []).find((a) => a.id === id) || { id: '', name: '不明の口座', kind: 'cash', use: 'household' }; }
  function bizPart(t) { const b = Math.max(0, Math.min(100, +t.biz || 0)); return Math.round(t.amount * b / 100); }
  function taxRateOf(t, kamoku) {
    if (NO_TAX.has(kamoku)) return 0;
    if (t.taxRate === 0 || t.taxRate === 8 || t.taxRate === 10) return t.taxRate;
    if (t.receipt && t.receipt.reduced8 && !t.receipt.std10 && t.receipt.reduced8 === t.amount) return 8;
    return 10;
  }
  function journal(state, t) {
    const a = acctById(state, t.accountId); const ak = ACCT_KAMOKU[a.kind] || '現金';
    const isBiz = a.use === 'business'; const memo = String(t.desc || '').slice(0, 60);
    const bp = bizPart(t), pp = t.amount - bp; const E = [];
    const e = (dr, drSub, cr, crSub, amount, kind) => { if (amount > 0) E.push({ date: t.date, dr, drSub: drSub || '', cr, crSub: crSub || '', amount, memo, kind, txn: t.id, taxRate: kind === 'expense' ? taxRateOf(t, dr) : kind === 'income' ? taxRateOf(t, cr) : 0, partial: t.biz > 0 && t.biz < 100, invoiceNo: (t.receipt && t.receipt.invoiceNo) || null }); };
    if (t.kakei === 'transfer') {
      const to = t.toAccountId ? acctById(state, t.toAccountId) : null; const tk = to ? ACCT_KAMOKU[to.kind] || '現金' : null;
      if (isBiz) {
        if (t.dir === 'out') { if (to && to.use === 'business') e(tk, to.name, ak, a.name, t.amount, 'transfer'); else e('事業主貸', '', ak, a.name, t.amount, 'owner'); }
        else if (!(to && to.use === 'business')) e(ak, a.name, '事業主借', '', t.amount, 'owner');
      } else if (t.dir === 'out' && to && to.use === 'business' && to.kind === 'card') e('未払金', to.name, '事業主借', '', t.amount, 'owner');
      return E;
    }
    if (t.dir === 'out') {
      const k = t.kamoku || '雑費';
      if (isBiz) { e(k, '', ak, a.name, bp, 'expense'); e('事業主貸', '', ak, a.name, pp, 'owner'); }
      else if (bp > 0) e(k, '', '事業主借', '', bp, 'expense');
    } else {
      const k = t.kamoku && MN.categories.KAMOKU.some((x) => x.name === t.kamoku && x.kind === 'income') ? t.kamoku : '売上高';
      if (isBiz) { e(ak, a.name, k, '', bp, 'income'); e(ak, a.name, '事業主借', '', pp, 'owner'); }
      else if (bp > 0) e('事業主貸', '', k, '', bp, 'income');
    }
    return E;
  }
  function allJournal(state) {
    const out = [];
    const txns = (state.txns || []).slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    for (const t of txns) for (const j of journal(state, t)) out.push(j);
    out.forEach((j, i) => { j.no = i + 1; });
    return out;
  }
  // 事業の科目別の合計（決算書・収支内訳書の経費の欄に写す数字）
  function businessTotals(state) {
    const J = allJournal(state); const by = {};
    for (const j of J) { if (j.kind === 'expense') by[j.dr] = (by[j.dr] || 0) + j.amount; if (j.kind === 'income') by[j.cr] = (by[j.cr] || 0) + j.amount; }
    const rows = MN.categories.KAMOKU.filter((k) => k.kind === 'income' || k.kind === 'expense').map((k) => ({ name: k.name, kind: k.kind, line: k.line, amount: by[k.name] || 0 }));
    const income = rows.filter((r) => r.kind === 'income').reduce((a, b) => a + b.amount, 0);
    const expense = rows.filter((r) => r.kind === 'expense').reduce((a, b) => a + b.amount, 0);
    const big = (state.txns || []).filter((t) => t.dir === 'out' && bizPart(t) >= 100000 && t.kakei !== 'transfer').map((t) => ({ date: t.date, desc: t.desc, amount: bizPart(t) }));
    return { rows, income, expense, profit: income - expense, big };
  }
  // 家計簿: 費目×月。事業の部分は「事業用」に分けて、家計の支出には入れない。振替は数えない
  function kakeiSummary(state) {
    const K = MN.categories.KAKEI; const grid = {}; K.forEach((k) => { grid[k.id] = Array(13).fill(0); });
    grid.unclassified = Array(13).fill(0);
    for (const t of state.txns || []) {
      const m = +t.date.slice(5, 7); if (!m) continue;
      if (t.kakei === 'transfer') continue;
      const bp = bizPart(t); const priv = t.amount - bp;
      const cat = grid[t.kakei] ? t.kakei : 'unclassified';
      if (t.dir === 'out') {
        if (bp > 0) grid.business[m] += bp;
        if (priv > 0) { const c = cat === 'business' ? 'misc' : cat; grid[c][m] += priv; }
      } else {
        const c = t.kakei === 'bizincome' || bp > 0 ? 'bizincome' : cat; grid[c][m] += t.amount;
      }
    }
    for (const k of Object.keys(grid)) grid[k][0] = grid[k].slice(1).reduce((a, b) => a + b, 0);
    const sum = (ids, m) => ids.reduce((a, id) => a + (grid[id] ? grid[id][m] : 0), 0);
    const consume = K.filter((k) => k.dir === 'out' && !['tax', 'social_ins', 'insurance', 'business'].includes(k.id)).map((k) => k.id);
    const income = K.filter((k) => k.dir === 'in').map((k) => k.id);
    const months = [...Array(13).keys()];
    return { grid, totals: { income: months.map((m) => sum(income, m)), consume: months.map((m) => sum(consume, m) + grid.unclassified[m]), nonConsume: months.map((m) => sum(['tax', 'social_ins'], m)), insurance: months.map((m) => sum(['insurance'], m)), business: months.map((m) => grid.business[m]) } };
  }
  function check(J) { for (const j of J) if (!(j.amount > 0) || !j.dr || !j.cr) return false; return true; }
  MN.ledger = { journal, allJournal, businessTotals, kakeiSummary, bizPart, taxRateOf, check, ACCT_KAMOKU };
})(typeof globalThis !== 'undefined' ? globalThis : this);
