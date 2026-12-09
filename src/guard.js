/* 番号の遮断: マイナンバー・暗証番号・パスワード・カード番号・口座番号は、このノートに入れない。
 * - 手で書く欄・読み込むノート・Grok の取り込み用JSON: 当てはまれば保存しない（拒否）
 * - 銀行・カードの CSV、貼り付け、画像の読み取り結果: 12桁以上の数字の並びは伏せてから取り込む */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const WORDS = [
    [/暗証|パスワード|ﾊﾟｽﾜｰﾄﾞ|password|passcode|\bPIN\b|ＰＩＮ|セキュリティコード|CVV|CVC/i, '暗証番号・パスワード・セキュリティコードは、このノートには書けません。'],
    [/マイナンバー|個人番号/, '「マイナンバー」「個人番号」は、このノートには書けません。番号は国の画面（マイナポータル・e-Tax）にだけ入力してください。'],
    [/口座番号|カード番号|証券番号|被保険者番号|基礎年金番号/, 'この種類の番号（口座・カード・保険・年金の番号）は、このノートには記録しません。']
  ];
  function digitRuns(s) {
    const t = MN.util.toHalf(s).replace(/\d{4}[\-\/.年]\d{1,2}[\-\/.月]\d{1,2}日?/g, ' ');
    return (t.match(/\d(?:[\d\s\-]*\d)?/g) || []).map((r) => r.replace(/[\s\-]/g, ''));
  }
  function checkText(s) {
    if (s == null || s === '') return { ok: true };
    const str = String(s), half = MN.util.toHalf(str), full = MN.util.kanaToFull(half);
    for (const [re, msg] of WORDS) if (re.test(half) || re.test(str) || re.test(full)) return { ok: false, reason: msg };
    if (digitRuns(str).some((d) => d.length >= 12)) return { ok: false, reason: '12桁以上の数字は保存できません（マイナンバーやカード番号の可能性があるため）。' };
    return { ok: true };
  }
  // 取り込む文字を伏せる。インボイスの登録番号（T＋13桁）は「T(登録番号)」、ほかの12桁以上は「＊＊＊＊」
  function mask(s) {
    if (s == null) return s;
    let t = String(s);
    t = t.replace(/([TＴ])\s*[-－]?\s*([0-9０-９](?:[\s\-－]?[0-9０-９]){12})(?![0-9０-９])/g, '$1(登録番号)');
    t = t.replace(/[0-9０-９](?:[\s\-－]?[0-9０-９]){11,}/g, '＊＊＊＊');
    for (const [re] of WORDS) if (re.test(MN.util.toHalf(t)) || re.test(MN.util.kanaToFull(MN.util.toHalf(t)))) return '（伏せました）';
    return t;
  }
  const BAD_KEYS = /mynumber|my_number|pin|password|passcode|cardnumber|card_number|accountnumber|account_number|cvv|cvc/i;
  // オブジェクトの文字列を全部しらべる（読み込むファイルに使う）
  function scan(obj, path, out) {
    out = out || []; path = path || '';
    if (typeof obj === 'string') {
      const last = path.split('.').pop();
      if (/^(id|accountId|ruleId|batch|source|thumb|toAccountId|pair)$/.test(last) && /^[a-zA-Z0-9:_\-]{0,60}$/.test(obj)) return out;
      if (last === 'thumb' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/.test(obj)) return out;
      const r = checkText(obj); if (!r.ok) out.push({ path, reason: r.reason });
    } else if (Array.isArray(obj)) obj.forEach((x, i) => scan(x, path + '[' + i + ']', out));
    else if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) {
      if (BAD_KEYS.test(k)) out.push({ path: path + '.' + k, reason: 'この項目名（' + k + '）はこのノートでは扱いません' });
      scan(obj[k], path + '.' + k, out);
    }
    return out;
  }
  MN.guard = { checkText, mask, scan, digitRuns };
})(typeof globalThis !== 'undefined' ? globalThis : this);
