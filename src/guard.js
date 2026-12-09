/* 番号を伏せる: マイナンバー・暗証番号など・カード番号を、種類ごとに決めた伏せ方で伏せる（止めずに伏せる）。
 * 伏せ方（種類ごとに選べる）: none 伏せない / all 全部伏せる / last2 下2桁を残す / last4 下4桁を残す
 * 見つけ方:
 *  - マイナンバー: 「マイナンバー」「個人番号」のすぐ後の数字。または、検査用数字が合う12桁の数字
 *    （検査用数字の算式: 平成26年総務省令第85号 第5条。https://laws.e-gov.go.jp/law/426M60000008085）
 *  - 暗証番号など: 「暗証番号」「パスワード」「PIN」「CVV」「セキュリティコード」のすぐ後の値
 *  - カード番号: 14〜16桁で、Luhn の検査が合う数字（区切りの空白・ハイフンも含む）
 *  インボイスの登録番号（T＋13桁）・JANコード・取引番号などは、上に当たらなければそのまま残す。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const MODES = ['none', 'all', 'last2', 'last4'];
  const MODE_LABEL = { none: '伏せない', all: '全部伏せる', last2: '下2桁を残して伏せる', last4: '下4桁を残して伏せる' };
  const TYPES = [
    { id: 'mynumber', label: 'マイナンバー', help: '「マイナンバー」「個人番号」の後の数字と、マイナンバーの形に合う12桁の数字です。' },
    { id: 'secret', label: '暗証番号・パスワード・PIN・CVV', help: '「暗証番号」「パスワード」などの言葉のすぐ後に書かれた値です。' },
    { id: 'card', label: 'カード番号', help: 'クレジットカードの形に合う14〜16桁の番号です。' }
  ];
  const DEFAULTS = { mynumber: 'all', secret: 'all', card: 'last4' };
  let current = Object.assign({}, DEFAULTS);
  function normalize(o) { const r = Object.assign({}, DEFAULTS); for (const t of TYPES) if (o && MODES.includes(o[t.id])) r[t.id] = o[t.id]; return r; }
  function setOptions(o) { current = normalize(o); return current; }
  function getOptions() { return Object.assign({}, current); }
  const half = (s) => String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  // マイナンバーの検査用数字（P1 は右から1桁目。Q = n+1（n≦6）, n−5（n≧7））
  function myNumberOk(d) {
    if (!/^\d{12}$/.test(d)) return false;
    const body = d.slice(0, 11); let sum = 0;
    for (let n = 1; n <= 11; n++) { const p = +body[11 - n]; const q = n <= 6 ? n + 1 : n - 5; sum += p * q; }
    const r = sum % 11; const check = r <= 1 ? 0 : 11 - r;
    return check === +d[11];
  }
  function luhnOk(d) {
    if (!/^\d{14,16}$/.test(d)) return false;
    let s = 0; for (let i = 0; i < d.length; i++) { let x = +d[d.length - 1 - i]; if (i % 2) { x *= 2; if (x > 9) x -= 9; } s += x; }
    return s % 10 === 0;
  }
  // 値を伏せる（数字・英字の部分だけ数えて、残す桁はそのまま）
  function maskValue(v, mode) {
    if (mode === 'none') return v;
    const chars = Array.from(v); const idx = chars.map((c, i) => (/[0-9０-９A-Za-zＡ-Ｚａ-ｚ]/.test(c) ? i : -1)).filter((i) => i >= 0);
    const keep = mode === 'last2' ? 2 : mode === 'last4' ? 4 : 0;
    const tail = keep ? idx.slice(-keep).map((i) => chars[i]).join('') : '';
    return '＊＊＊＊' + tail;
  }
  const SEP = '[\\s　]*[:：=＝は]?[\\s　]*';
  const DIGITS = '[0-9０-９](?:[\\s\\-－ー]?[0-9０-９])*';
  const RE_SECRET = new RegExp('(暗証番号|暗証|パスワード|ﾊﾟｽﾜｰﾄﾞ|password|passcode|PIN|ＰＩＮ|CVV|CVC|セキュリティコード|ｾｷｭﾘﾃｨｺｰﾄﾞ)(' + SEP + ')([0-9A-Za-z０-９Ａ-Ｚａ-ｚ!#$%&*+\\-_.@]{3,})', 'gi');
  const RE_MYKEY = new RegExp('(マイナンバー|ﾏｲﾅﾝﾊﾞｰ|個人番号)(' + SEP + ')(' + DIGITS + ')', 'g');
  const RE_RUN = /(?<![0-9０-９])[0-9０-９](?:[ \-－][0-9０-９]|[0-9０-９])*(?![0-9０-９])/g;
  // 文字を伏せる。戻り値: { text, found: { mynumber, secret, card } }
  function maskText(s, opts) {
    const o = opts ? normalize(opts) : current; const found = { mynumber: 0, secret: 0, card: 0 };
    if (s == null || s === '') return { text: s, found };
    let t = String(s);
    t = t.replace(RE_SECRET, (m, k, sep, v) => { found.secret++; return k + sep + maskValue(v, o.secret); });
    t = t.replace(RE_MYKEY, (m, k, sep, v) => { if (/^＊/.test(v)) return m; found.mynumber++; return k + sep + maskValue(v, o.mynumber); });
    t = t.replace(RE_RUN, (m) => {
      const d = half(m).replace(/[ \-－]/g, '');
      if (luhnOk(d)) { found.card++; return maskValue(m, o.card); }
      if (myNumberOk(d)) { found.mynumber++; return maskValue(m, o.mynumber); }
      return m;
    });
    return { text: t, found };
  }
  function mask(s, opts) { return maskText(s, opts).text; }
  // 読み込むノート・取り込み用JSON の中の文字をすべて伏せる（元の物は変えずに写しを返す）
  function maskDeep(obj, opts) {
    const found = { mynumber: 0, secret: 0, card: 0 };
    const walk = (v, key) => {
      if (typeof v === 'string') { if (/^data:image\//.test(v)) return v; const r = maskText(v, opts); for (const k in found) found[k] += r.found[k]; return r.text; }
      if (Array.isArray(v)) return v.map((x) => walk(x, key));
      if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = walk(v[k], k); return o; }
      return v;
    };
    return { value: walk(obj, ''), found };
  }
  function foundText(found) {
    const parts = TYPES.filter((t) => found[t.id]).map((t) => t.label + ' ' + found[t.id] + '件');
    return parts.length ? parts.join('・') : '';
  }
  // 読み取り係（meisai-ocr）に渡す引数
  function helperFlags(opts) { const o = opts ? normalize(opts) : current; return ['--mask-mynumber', o.mynumber, '--mask-secret', o.secret, '--mask-card', o.card]; }
  MN.guard = { MODES, MODE_LABEL, TYPES, DEFAULTS, normalize, setOptions, getOptions, myNumberOk, luhnOk, maskValue, maskText, mask, maskDeep, foundText, helperFlags };
})(typeof window !== 'undefined' ? window : globalThis);
