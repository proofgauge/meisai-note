/* ノートの中身（1年1ファイル）: 口座・明細・覚えたルール・設定・ゴミ箱・鍵。保存・読み込み・まとめる/置き換える・二重取り込みの防止・来年への引き継ぎ */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util;
  const KINDS = { bank: '銀行', card: 'カード', cash: '現金', emoney: '電子マネー・QR' };
  function create(year, opts) {
    opts = opts || {};
    return { format: 'meisai-note', version: 1, year: year || new Date().getFullYear(), created: U().localStamp().slice(0, 10),
      settings: { mode: opts.mode || 'both', taxMode: 'exempt', allocation: {}, mask: Object.assign({}, MN.guard.DEFAULTS), locks: [] },
      accounts: [{ id: 'a-cash', name: '財布（現金）', kind: 'cash', use: 'household' }], txns: [], rules: [], batches: [], trash: [] };
  }
  function addAccount(state, name, kind, use) {
    const a = { id: U().uid('a'), name: MN.guard.mask(String(name)).slice(0, 30), kind: KINDS[kind] ? kind : 'bank', use: use === 'business' ? 'business' : 'household' };
    if (!a.name.trim()) throw new Error('呼び名を入れてください');
    state.accounts.push(a); return a;
  }
  const dkey = (t) => [t.date, t.amount, t.dir, U().merchantKey(t.desc), t.accountId].join('|');
  const days = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);
  function acct(state, id) { return state.accounts.find((a) => a.id === id); }
  // 鍵: '2026'（年）か '2026-03'（月）。鍵のかかった期間の明細は変えられない
  function isLocked(state, date) { const L = (state.settings && state.settings.locks) || []; return !!date && (L.includes(String(date).slice(0, 4)) || L.includes(String(date).slice(0, 7))); }
  function lock(state, period) { if (!/^\d{4}(-\d{2})?$/.test(period)) throw new Error('期間の形が違います'); state.settings.locks = Array.from(new Set([...(state.settings.locks || []), period])).sort(); }
  function unlock(state, period) { state.settings.locks = (state.settings.locks || []).filter((p) => p !== period); }
  function assertEditable(state, t) { if (isLocked(state, t.date)) throw new Error(t.date.slice(0, 7).replace('-', '年') + '月は締めて鍵がかかっています。変えるときは「設定 → データを守る」で鍵を外してください'); }
  function addCandidates(state, cands, opts) {
    opts = opts || {};
    const batch = { id: U().uid('b'), at: U().localStamp().slice(0, 16), source: opts.source || 'manual', label: String(opts.label || '').slice(0, 60), count: 0 };
    const seen = {}; for (const t of state.txns) { const k = dkey(t); seen[k] = (seen[k] || 0) + 1; }
    const inFile = {}; const res = { added: 0, dup: 0, merged: 0, outOfYear: 0, locked: 0, masked: { mynumber: 0, secret: 0, card: 0 }, batch: batch.id };
    for (const c of cands) {
      if (!c || !c.date || !(c.amount > 0)) continue;
      if (+c.date.slice(0, 4) !== state.year) { res.outOfYear++; if (!opts.allowOtherYears) continue; }
      if (isLocked(state, c.date)) { res.locked++; continue; }
      const mk = MN.guard.maskText(String(c.desc || '（内容なし）')); for (const k in res.masked) res.masked[k] += mk.found[k];
      const t = { id: U().uid('t'), date: c.date, desc: mk.text.slice(0, 80), amount: Math.round(c.amount), dir: c.dir === 'in' ? 'in' : 'out',
        accountId: c.accountId || opts.accountId || 'a-cash', source: opts.source || 'manual', batch: batch.id, confirmed: false };
      if (c.receipt) t.receipt = c.receipt;
      if (c.memo) t.memo = MN.guard.mask(String(c.memo)).slice(0, 100);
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
  function undoBatch(state, id) { const gone = state.txns.filter((t) => t.batch === id && !isLocked(state, t.date)); trashAdd(state, gone, '取り込みの取り消し'); state.txns = state.txns.filter((t) => !gone.includes(t)); state.batches = state.batches.filter((b) => b.id !== id); return gone.length; }
  // ゴミ箱: 消した明細はここに入り、元に戻せる
  function trashAdd(state, txns, why) { state.trash = state.trash || []; const at = U().localStamp(); for (const t of txns) state.trash.push({ at, why: why || '削除', txn: t }); if (state.trash.length > 2000) state.trash = state.trash.slice(-2000); }
  function removeTxns(state, ids, why) {
    const set = new Set(ids); const gone = state.txns.filter((t) => set.has(t.id));
    for (const t of gone) assertEditable(state, t);
    trashAdd(state, gone, why); state.txns = state.txns.filter((t) => !set.has(t.id)); return gone.length;
  }
  function restoreTrash(state, ids) {
    const set = new Set(ids); const back = (state.trash || []).filter((x) => set.has(x.txn.id));
    for (const x of back) if (!state.txns.some((t) => t.id === x.txn.id)) state.txns.push(x.txn);
    state.trash = (state.trash || []).filter((x) => !set.has(x.txn.id)); return back.length;
  }
  function emptyTrash(state) { const n = (state.trash || []).length; state.trash = []; return n; }
  // 分ける: 1件の明細を2件にする（例: スーパーの支払いの一部が日用品）
  function split(state, id, amount, patch) {
    const t = state.txns.find((x) => x.id === id); if (!t) throw new Error('明細が見つかりません');
    assertEditable(state, t); amount = Math.round(+amount);
    if (!(amount > 0 && amount < t.amount)) throw new Error('分ける金額は 1 円から ' + (t.amount - 1) + ' 円までです');
    const n = Object.assign({}, t, { id: U().uid('t'), amount, splitFrom: t.id, receipt: undefined, confirmed: true }, patch || {});
    t.amount -= amount; t.splitTo = (t.splitTo || []).concat(n.id);
    state.txns.splice(state.txns.indexOf(t) + 1, 0, n); return n;
  }
  function normalizeTxn(t) { return Object.assign({}, t, { amount: Math.round(t.amount), dir: t.dir === 'in' ? 'in' : 'out', biz: Math.max(0, Math.min(100, +t.biz || 0)) }); }
  const okTxn = (t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.amount > 0;
  // 読み込み: 形を確かめ、番号は今の伏せ方の設定で伏せる（ノートに入っている伏せ方の設定があればそれを使う）
  function load(obj, opts) {
    if (typeof obj === 'string') obj = JSON.parse(obj.replace(/^\uFEFF/, ''));
    if (!obj || obj.format !== 'meisai-note' || obj.version !== 1) throw new Error('明細ノートの保存ファイルではありません（format: meisai-note, version: 1 が必要です）');
    if (!Number.isInteger(obj.year) || obj.year < 2000 || obj.year > 2100) throw new Error('年が正しくありません');
    const maskOpts = MN.guard.normalize((obj.settings && obj.settings.mask) || (opts && opts.mask));
    const m = MN.guard.maskDeep(obj, maskOpts); obj = m.value;
    const st = create(obj.year);
    st.created = obj.created || st.created;
    st.settings = Object.assign(st.settings, obj.settings || {}); st.settings.mask = maskOpts; st.settings.locks = Array.isArray(st.settings.locks) ? st.settings.locks.filter((p) => /^\d{4}(-\d{2})?$/.test(p)) : [];
    st.accounts = Array.isArray(obj.accounts) && obj.accounts.length ? obj.accounts.map((a) => ({ id: String(a.id), name: String(a.name).slice(0, 30), kind: KINDS[a.kind] ? a.kind : 'bank', use: a.use === 'business' ? 'business' : 'household' })) : st.accounts;
    st.txns = (Array.isArray(obj.txns) ? obj.txns : []).filter(okTxn).map(normalizeTxn);
    st.rules = Array.isArray(obj.rules) ? obj.rules.filter((r) => r && typeof r.key === 'string') : [];
    st.batches = Array.isArray(obj.batches) ? obj.batches : [];
    st.trash = Array.isArray(obj.trash) ? obj.trash.filter((x) => x && okTxn(x.txn)) : [];
    if (obj.demo) st.demo = true;
    st.masked = m.found;
    return st;
  }
  // まとめる: 読み込んだノートの明細・口座・ルールのうち、今のノートに無い物だけを足す
  function merge(state, other) {
    if (other.year !== state.year) throw new Error(other.year + '年のノートは、' + state.year + '年のノートにはまとめられません');
    const res = { txns: 0, accounts: 0, rules: 0, dup: 0 };
    for (const a of other.accounts) if (!state.accounts.some((x) => x.id === a.id)) { state.accounts.push(a); res.accounts++; }
    const ids = new Set(state.txns.map((t) => t.id)); const keys = {}; for (const t of state.txns) keys[dkey(t)] = (keys[dkey(t)] || 0) + 1;
    for (const t of other.txns) { const k = dkey(t); if (ids.has(t.id) || keys[k] > 0) { res.dup++; if (keys[k] > 0) keys[k]--; continue; } if (isLocked(state, t.date)) continue; state.txns.push(t); res.txns++; }
    for (const r of other.rules) if (!state.rules.some((x) => x.key === r.key && x.dir === r.dir)) { state.rules.push(r); res.rules++; }
    return res;
  }
  function serialize(state) { const o = Object.assign({}, state); delete o.masked; return JSON.stringify(o, null, 1); }
  // 来年のノート: 口座・覚えたルール・設定を引き継ぎ、明細は空にする（鍵は引き継がない）
  function nextYear(state) {
    const n = create(state.year + 1);
    n.settings = JSON.parse(JSON.stringify(state.settings)); n.settings.locks = [];
    n.accounts = JSON.parse(JSON.stringify(state.accounts));
    n.rules = JSON.parse(JSON.stringify(state.rules || []));
    n.carriedFrom = state.year;
    return n;
  }
  function stats(state) {
    const t = state.txns; const unconfirmed = t.filter((x) => !x.confirmed).length;
    return { count: t.length, unconfirmed, weak: t.filter((x) => !x.confirmed && x.auto && (x.auto.weak || x.auto.by === 'none')).length, rules: (state.rules || []).length, trash: (state.trash || []).length };
  }
  MN.model = { create, addAccount, addCandidates, undoBatch, load, merge, serialize, nextYear, stats, KINDS, isLocked, lock, unlock, assertEditable, removeTxns, restoreTrash, emptyTrash, split, dkey };
})(typeof window !== 'undefined' ? window : globalThis);
