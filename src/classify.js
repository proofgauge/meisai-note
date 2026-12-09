/* 自動の分類と、直したことの学習。
 * 1) ユーザーが直して覚えたルール（店ごと）→ 2) 最初から入っているルール → 3) 口座の使い道（事業用の口座なら事業）。
 * 直すと、その店のルールを作り（または更新し）、まだ確定していない同じ店の明細にも当てる。ルールは来年のノートに引き継ぐ。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util, C = () => MN.categories;
  let compiled = null;
  function builtins() {
    if (compiled) return compiled;
    compiled = C().RULES.map((r, i) => { const src = r.p + '|' + U().kanaToFull(r.p).replace(/\|\|+/g, '|'); return Object.assign({ id: 'b' + i, re: new RegExp(src, 'i') }, r); });
    return compiled;
  }
  function forms(desc) { const h = U().cjkFix(U().toHalf(desc)); return [h, U().kanaToFull(h)]; }
  function matchBuiltin(desc, dir) {
    const fs = forms(desc);
    for (const r of builtins()) { if (r.dir !== 'both' && r.dir && dir && r.dir !== dir && r.kakei !== 'transfer') continue; if (fs.some((f) => r.re.test(f))) return r; }
    return null;
  }
  function findUserRule(rules, desc, dir) {
    const k = U().merchantKey(desc); if (!k) return null;
    let hit = (rules || []).find((r) => r.key === k && (!r.dir || r.dir === dir));
    if (!hit) hit = (rules || []).find((r) => r.key.length >= 3 && (k.startsWith(r.key) || r.key.startsWith(k) && k.length >= 3) && (!r.dir || r.dir === dir));
    return hit || null;
  }
  function accountOf(state, id) { return (state.accounts || []).find((a) => a.id === id) || null; }
  // 1件を分類する（確定済みの明細は変えない）
  function classify(state, t) {
    const acct = accountOf(state, t.accountId) || {};
    const mode = (state.settings && state.settings.mode) || 'both';
    const biz = acct.use === 'business';
    const out = { kakei: null, kamoku: null, biz: 0, medical: null, by: 'none', rule: null, weak: false };
    const ur = findUserRule(state.rules, t.desc, t.dir);
    const br = matchBuiltin(t.desc, t.dir);
    if (ur) Object.assign(out, { kakei: ur.kakei, kamoku: ur.kamoku || null, biz: ur.biz == null ? (biz ? 100 : 0) : ur.biz, medical: ur.medical || null, by: 'user', rule: ur.id });
    else if (br) Object.assign(out, { kakei: br.kakei, kamoku: br.kamoku || null, medical: br.medical || null, by: 'builtin', rule: br.id, weak: !!br.weak, biz: biz ? 100 : (br.biz && mode !== 'household' ? 100 : 0) });
    if (!out.kakei) out.kakei = t.dir === 'in' ? (biz ? 'bizincome' : 'other_in') : (biz ? 'business' : 'misc');
    if (out.kakei === 'transfer') { out.kamoku = null; out.biz = 0; }
    else if (t.dir === 'in') {
      if (biz && !ur) { out.kakei = out.kakei === 'other_in' || out.kakei === 'misc' ? 'bizincome' : out.kakei; }
      if (out.kakei === 'bizincome') { out.kamoku = out.kamoku && C().KAMOKU.find((k) => k.name === out.kamoku && k.kind === 'income') ? out.kamoku : '売上高'; if (!ur) out.biz = 100; }
      else if (!ur) { out.kamoku = null; out.biz = 0; }
    } else {
      // 割合の設定（家事按分）: 事業用でない口座から払った科目に、設定した割合を当てる
      const alloc = state.settings && state.settings.allocation || {};
      if (!ur && !biz && out.kamoku && alloc[out.kamoku] != null) out.biz = alloc[out.kamoku];
      if (out.biz > 0 && !out.kamoku) out.kamoku = '雑費';
      // 事業用口座で払った私用の買い物（食費など科目の無い費目）は事業主貸にする
      if (biz && br && !ur && !br.kamoku && out.kakei !== 'business') { out.biz = 0; out.kamoku = null; }
      if (biz && out.kakei !== 'business' && out.biz === 100 && !ur) out.kakei = 'business';
      if (biz && !out.kamoku && out.biz > 0) out.kamoku = '雑費';
    }
    if (mode === 'household') { out.kamoku = null; out.biz = 0; if (out.kakei === 'business') out.kakei = 'misc'; if (out.kakei === 'bizincome') out.kakei = 'other_in'; }
    return out;
  }
  function apply(state, t) {
    if (t.confirmed) return t;
    const c = classify(state, t);
    t.kakei = c.kakei; t.kamoku = c.kamoku; t.biz = c.biz; if (c.medical && !t.medical) t.medical = { kind: c.medical };
    t.auto = { by: c.by, rule: c.rule, weak: c.weak };
    return t;
  }
  // ユーザーが直した → ルールを覚えて、同じ店のまだ確定していない明細にも当てる
  function learn(state, t, opts) {
    const key = U().merchantKey(t.desc);
    t.confirmed = true; t.auto = { by: 'manual', rule: null };
    if (!key || (opts && opts.noRule)) return { rule: null, updated: 0 };
    state.rules = state.rules || [];
    let r = state.rules.find((x) => x.key === key && (!x.dir || x.dir === t.dir));
    if (!r) { r = { id: U().uid('r'), key, dir: t.dir, hits: 0 }; state.rules.push(r); }
    Object.assign(r, { kakei: t.kakei, kamoku: t.kamoku || null, biz: t.biz == null ? null : t.biz, medical: t.medical ? t.medical.kind : null, label: String(t.desc).slice(0, 40), updated: U().localStamp().slice(0, 10) });
    r.hits = (r.hits || 0) + 1;
    let updated = 0;
    for (const o of state.txns) { if (o === t || o.confirmed || (MN.model && MN.model.isLocked(state, o.date))) continue; if (U().merchantKey(o.desc) === key && o.dir === t.dir) { apply(state, o); updated++; } }
    return { rule: r, updated };
  }
  function reclassifyAll(state) { let n = 0; for (const t of state.txns) if (!t.confirmed) { apply(state, t); n++; } return n; }
  MN.classify = { classify, apply, learn, reclassifyAll, matchBuiltin, findUserRule };
})(typeof globalThis !== 'undefined' ? globalThis : this);
