/* 取り込み用JSON（meisai-import v1）: Grok Bot に写真・明細を読ませた結果を、形と中身を確かめてから明細にする。
 * 形は grok/meisai-import.schema.json（ビルドでこのファイルに埋め込む）。番号は guard でユーザーの選んだ伏せ方で伏せる（拒否しない）。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  function check(obj, year) {
    if (typeof obj === 'string') { try { obj = JSON.parse(obj.replace(/^\uFEFF/, '').replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); } catch (e) { return { ok: false, errors: ['JSON として読めません: ' + e.message] }; } }
    const errors = MN.schema.validate(MN.importSchema, obj);
    if (errors.length) return { ok: false, errors };
    const mk = MN.guard.maskDeep(obj); obj = mk.value;
    const warnings = [];
    const ft = MN.guard.foundText(mk.found); if (ft) warnings.push('番号を伏せました（' + ft + '）');
    if (obj.year && year && obj.year !== year) warnings.push('このファイルは ' + obj.year + ' 年の分です（ノートは ' + year + ' 年）');
    obj.entries.forEach((e, i) => {
      if (!MN.util.validYMD(+e.date.slice(0, 4), +e.date.slice(5, 7), +e.date.slice(8, 10))) errors.push('$.entries[' + i + '].date にない日付です: ' + e.date);
      if (e.items && e.items.length) { const s = e.items.reduce((a, b) => a + b.amount, 0); if (s !== e.amount) warnings.push((i + 1) + '件目（' + e.payee + '）: 品目の合計 ' + s + ' 円と金額 ' + e.amount + ' 円が合いません'); }
      if (e.reduced8 != null && e.std10 != null && e.reduced8 + e.std10 !== e.amount) warnings.push((i + 1) + '件目: 8%対象＋10%対象が金額と合いません');
      if (e.unsure && e.unsure.length) warnings.push((i + 1) + '件目（' + e.payee + '）: 読み取りに自信がない所 → ' + e.unsure.join('・'));
    });
    if (errors.length) return { ok: false, errors };
    return { ok: true, data: obj, warnings };
  }
  // 明細ノートの「取り込む前の候補」に変換
  function toCandidates(obj) {
    return obj.entries.map((e) => ({
      date: e.date, desc: MN.guard.mask(e.payee), amount: e.amount, dir: e.direction, method: e.method || 'unknown', kind: e.kind,
      receipt: e.kind === 'receipt' ? { items: (e.items || []).map((x) => ({ name: x.name, amount: x.amount, reduced: !!x.reduced, medicine: !!x.medicine })), invoice: !!e.invoice || !!e.invoice_no, invoiceNo: e.invoice_no || null, reduced8: e.reduced8, std10: e.std10, medicineTotal: (e.items || []).filter((x) => x.medicine).reduce((a, b) => a + b.amount, 0) || undefined } : null,
      hint: e.category_hint || null, medical: e.medical_hint || null, note: e.note || '', unsure: e.unsure || []
    }));
  }
  MN.grok = { check, toCandidates };
})(typeof globalThis !== 'undefined' ? globalThis : this);
