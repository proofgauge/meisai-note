/* ノートの中身（1年1ファイル）: 口座・明細・覚えたルール・設定。保存・読み込み・二重取り込みの防止・来年への引き継ぎ */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util;
  const KINDS = { bank: '銀行', card: 'カード', cash: '現金', emoney: '電子マネー・QR' };
  function create(year, opts) {
    opts = opts || {};
    return { format: 'meisai-note', version: 1, year: year || new Date().getFullYear(), created: U().localStamp().slice(0, 10),
      settings: { mode: opts.mode || 'both', taxMode: 'exempt', allocation: {} },
      accounts: [{ id: 'a-cash', name: '財布（現金）', kind: 'cash', use: 'household' }], txns: [], rules: [], batches: [] };
  }
  function addAccount(state, name, kind, use) {
    const a = { id: U().uid('a'), name: String(name).slice(0, 30), kind: KINDS[kind] ? kind : 'bank', use: use === 'business' ? 'business' : 'household' };
    const c = MN.guard.checkText(a.name); if (!c.ok) throw new Error(c.reason);
    state.accounts.push(a); return a;
  }
  const dkey = (t) => [t.date, t.amount, t.dir, U().merchantKey(t.desc), t.accountId].join('|');
  const days = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);
  function acct(state, id) { return state.accounts.find((a) => a.id === id); }
  // 候補（CSV の行・読み取ったレシート・Grok の JSON）を明細に入れる
  // - 同じ口座・同じ日・同じ金額・同じ店の行が前の取り込みにもあれば、二重に入れない（同じファイルの中の同じ行は別々に入れる）
  // - カード払いのレシートと、カード明細の同じ支払い（金額が同じで日付が3日以内）は1件にまとめる
  function addCandidates(state, cands, opts) {
    opts = opts || {};
    const batch = { id: U().uid('b'), at: U().localStamp().slice(0, 16), source: opts.source || 'manual', label: String(opts.label || '').slice(0, 60), count: 0 };
    const seen = {}; for (const t of state.txns) { const k = dkey(t); seen[k] = (seen[k] || 0) + 1; }
    const inFile = {}; const res = { added: 0, dup: 0, merged: 0, outOfYear: 0, batch: batch.id };
    for (const c of cands) {
      if (!c || !c.date || !(c.amount > 0)) continue;
      if (+c.date.slice(0, 4) !== state.year) { res.outOfYear++; if (!opts.allowOtherYears) continue; }
      const t = { id: U().uid('t'), date: c.date, desc: MN.guard.mask(String(c.desc || '（内容なし）')).slice(0, 80), amount: Math.round(c.amount), dir: c.dir === 'in' ? 'in' : 'out',
        accountId: c.accountId || opts.accountId || 'a-cash', source: opts.source || 'manual', batch: batch.id, confirmed: false };
      if (c.receipt) t.receipt = c.receipt;
      if (c.memo) t.memo = String(c.memo).slice(0, 100);
      if (c.toAccountId) t.toAccountId = c.toAccountId;
      const k = dkey(t); inFile[k] = (inFile[k] || 0) + 1;
      if (inFile[k] <= (seen[k] || 0)) { res.dup++; continue; }
      // レシートとカード明細の突き合わせ
      const a = acct(state, t.accountId) || {};
      if (t.receipt && t.dir === 'out' && (c.method === 'card' || c.method === 'emoney' || c.method === 'unknown')) {
        const hit = state.txns.find((o) => !o.receipt && o.dir === 'out' && o.amount === t.amount && days(o.date, t.date) <= 3 && (acct(state, o.accountId) || {}).kind !== 'cash');
        if (hit) { hit.receipt = t.receipt; hit.receiptDesc = t.desc; if (c.medical && !hit.medical) hit.medical = { kind: c.medical }; res.merged++; continue; }
      }
      if (!t.receipt && (a.kind === 'card' || a.kind === 'emoney' || a.kind === 'bank') && t.dir === 'out') {
        const hit = state.txns.find((o) => o.receipt && !o.mergedInto && o.dir === 'out' && o.amount === t.amount && days(o.date, t.date) <= 3 && o.receiptMethod && o.receiptMethod !== 'cash');
        if (hit) { t.receipt = hit.receipt; t.receiptDesc = hit.desc; if (hit.medical) t.medical = hit.medical; if (hit.confirmed) { t.kakei = hit.kakei; t.kamoku = hit.kamoku; t.biz = hit.biz; t.confirmed = true; } state.txns.splice(state.txns.indexOf(hit), 1); res.merged++; }
      }
      if (c.receipt) t.receiptMethod = c.method || null;
      if (c.medical) t.medical = { kind: c.medical };
      MN.classify.apply(state, t);
      if (c.hint && MN.categories.kakeiById(c.hint) && !t.confirmed && t.auto.by !== 'user') t.kakei = c.hint;
      if (t.receipt && t.receipt.medicineTotal && !t.medical) t.medical = { kind: 'drug' };
      if (t.medical && t.receipt && t.receipt.medicineTotal && t.medical.kind === 'drug') t.medical.amount = t.receipt.medicineTotal;
      state.txns.push(t); res.added++; batch.count++;
    }
    if (batch.count || res.merged) state.batches.push(batch);
    return res;
  }
  function undoBatch(state, id) { const n = state.txns.length; state.txns = state.txns.filter((t) => t.batch !== id); state.batches = state.batches.filter((b) => b.id !== id); return n - state.txns.length; }
  // 読み込んだノートを確かめる
  function load(obj) {
    if (typeof obj === 'string') obj = JSON.parse(obj.replace(/^\uFEFF/, ''));
    if (!obj || obj.format !== 'meisai-note' || obj.version !== 1) throw new Error('明細ノートの保存ファイルではありません（format: meisai-note, version: 1 が必要です）');
    const bad = MN.guard.scan(obj);
    if (bad.length) throw new Error('このファイルには、ノートに入れない番号や言葉が含まれているため読み込みません: ' + bad.slice(0, 3).map((b) => b.path + ' — ' + b.reason).join(' / '));
    if (!Number.isInteger(obj.year) || obj.year < 2000 || obj.year > 2100) throw new Error('年が正しくありません');
    const st = create(obj.year);
    st.created = obj.created || st.created;
    st.settings = Object.assign(st.settings, obj.settings || {});
    st.accounts = Array.isArray(obj.accounts) && obj.accounts.length ? obj.accounts.map((a) => ({ id: String(a.id), name: String(a.name).slice(0, 30), kind: KINDS[a.kind] ? a.kind : 'bank', use: a.use === 'business' ? 'business' : 'household' })) : st.accounts;
    st.txns = (Array.isArray(obj.txns) ? obj.txns : []).filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.amount > 0).map((t) => Object.assign({}, t, { amount: Math.round(t.amount), dir: t.dir === 'in' ? 'in' : 'out', biz: Math.max(0, Math.min(100, +t.biz || 0)) }));
    st.rules = Array.isArray(obj.rules) ? obj.rules.filter((r) => r && typeof r.key === 'string') : [];
    st.batches = Array.isArray(obj.batches) ? obj.batches : [];
    return st;
  }
  function serialize(state) { return JSON.stringify(state, null, 1); }
  // 来年のノート: 口座・覚えたルール・設定を引き継ぎ、明細は空にする
  function nextYear(state) {
    const n = create(state.year + 1);
    n.settings = JSON.parse(JSON.stringify(state.settings));
    n.accounts = JSON.parse(JSON.stringify(state.accounts));
    n.rules = JSON.parse(JSON.stringify(state.rules || []));
    n.carriedFrom = state.year;
    return n;
  }
  function stats(state) {
    const t = state.txns; const unconfirmed = t.filter((x) => !x.confirmed).length;
    return { count: t.length, unconfirmed, weak: t.filter((x) => !x.confirmed && x.auto && (x.auto.weak || x.auto.by === 'none')).length, rules: (state.rules || []).length };
  }
  MN.model = { create, addAccount, addCandidates, undoBatch, load, serialize, nextYear, stats, KINDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
