/* 共通の小さな道具: 全角→半角、金額・日付の読み取り、店名のそろえ方 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  // 全角の英数字・記号を半角に（カタカナはそのまま。半角カナは全角に）
  const HANKANA = 'ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ';
  const ZENKANA = 'ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン';
  function toHalf(s) {
    return String(s == null ? '' : s).replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ').replace(/[￥]/g, '¥').replace(/[－−‐―]/g, '-');
  }
  // 半角カナ（濁点つき）を全角カナに
  function kanaToFull(s) {
    let out = '';
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) {
      const c = str[i]; const k = HANKANA.indexOf(c);
      if (k < 0) { out += c === 'ﾞ' ? '゛' : c === 'ﾟ' ? '゜' : c; continue; }
      let z = ZENKANA[k]; const nx = str[i + 1];
      if (nx === 'ﾞ' && 'カキクケコサシスセソタチツテトハヒフヘホウ'.includes(z)) { z = z === 'ウ' ? 'ヴ' : String.fromCharCode(z.charCodeAt(0) + 1); i++; }
      else if (nx === 'ﾟ' && 'ハヒフヘホ'.includes(z)) { z = String.fromCharCode(z.charCodeAt(0) + 2); i++; }
      out += z;
    }
    return out;
  }
  // 文字認識で混ざりやすい中国語の字体を、日本の字体に直す（レシートでよく出る字だけ）
  const CJK = { '对': '対', '减': '減', '剂': '剤', '查': '査', '费': '費', '计': '計', '额': '額', '东': '東', '车': '車', '电': '電', '话': '話', '现': '現', '时': '時', '间': '間', '发': '発', '书': '書', '买': '買', '卖': '売', '单': '単', '价': '価', '应': '応', '证': '証', '务': '務', '药': '薬', '乐': '楽', '记': '記', '录': '録', '图': '図', '馆': '館', '饮': '飲', '饭': '飯', '鸡': '鶏', '鱼': '魚', '汤': '湯', '净': '浄', '洁': '潔', '纸': '紙', '织': '織', '线': '線', '网': '網', '经': '経', '营': '営', '业': '業', '处': '処', '实': '実', '际': '際', '总': '総', '个': '個', '转': '転', '运': '運', '输': '輸', '邮': '郵', '优': '優', '储': '貯', '预': '預', '还': '還', '贷': '貸', '项': '項', '团': '団', '兴': '興', '带': '帯', '烧': '焼', '酱': '醤', '园': '園', '笔': '筆', '页': '頁', '扫': '掃', '换': '換', '设': '設', '领': '領', '细': '細', '给': '給', '险': '険', '诊': '診', '疗': '療', '检': '検', '剂': '剤', '惠': '恵', '洗': '洗' };
  function cjkFix(s) { return String(s || '').replace(/[\u4E00-\u9FFF]/g, (c) => CJK[c] || c); }
  // 金額: "1,234" "¥1,234" "1,234円" "-1,234" "▲1,234" "(1,234)" → 整数。読めなければ null
  function parseYen(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
    let s = toHalf(v).trim();
    if (!s) return null;
    let neg = false;
    if (/^[▲△]/.test(s)) { neg = true; s = s.slice(1); }
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/^[¥\\]\s*/, '').replace(/\s*円$/, '').replace(/[-‐]$/, '').trim();
    if (/^-/.test(s)) { neg = true; s = s.slice(1).replace(/^[¥\\]\s*/, ''); }
    if (/^\+/.test(s)) s = s.slice(1);
    if (!/^\d{1,3}(,\d{3})*$|^\d+$/.test(s)) return null;
    const n = parseInt(s.replace(/,/g, ''), 10);
    if (!Number.isFinite(n) || n > 9999999999) return null;
    return neg ? -n : n;
  }
  const pad = (n) => String(n).padStart(2, '0');
  function validYMD(y, m, d) {
    if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  const ERA = { '令和': 2018, 'R': 2018, '平成': 1988, 'H': 1988 };
  // 日付: 2026/11/03, 2026-11-3, 2026年11月3日, 令和8年9月16日, R8.9.16, 20261103, 11/3（年は defYear）
  function parseDate(v, defYear) {
    const s = toHalf(v).trim();
    if (!s) return null;
    let m = s.match(/(令和|平成|R|H)\s*(\d{1,2}|元)\s*[年.\/\-]\s*(\d{1,2})\s*[月.\/\-]\s*(\d{1,2})/i);
    if (m) { const base = ERA[m[1].toUpperCase()] || ERA[m[1]]; return validYMD(base + (m[2] === '元' ? 1 : +m[2]), +m[3], +m[4]); }
    m = s.match(/(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/);
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    m = s.match(/(?:^|[^\d])(\d{1,2})\s*[\/月]\s*(\d{1,2})(?:\s*日)?(?![\d\/])/) || s.match(/^(\d{1,2})\s*[\/月]\s*(\d{1,2})/);
    if (m && defYear) return validYMD(+defYear, +m[1], +m[2]);
    return null;
  }
  function fmtYen(n) { return n == null || n === '' ? '' : (n < 0 ? '-' : '') + '¥' + Math.abs(Math.round(n)).toLocaleString('ja-JP'); }
  function fmtNum(n) { return n == null ? '' : Math.round(n).toLocaleString('ja-JP'); }
  let seq = 0;
  function uid(prefix) { seq = (seq + 1) % 1e6; return (prefix || 'x') + Date.now().toString(36) + seq.toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  // 店名をそろえる（学習の手がかり）: 半角カナ→全角、英字は大文字、日付・数字・記号・店舗名の後ろを落とす
  function merchantKey(desc) {
    let s = kanaToFull(cjkFix(toHalf(desc))).replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).toUpperCase();
    s = s.replace(/[（(][^）)]*[）)]/g, ' ')
      .replace(/\d{1,4}[\/\-.年]\d{1,2}([\/\-.月]\d{1,2}日?)?/g, ' ')
      .replace(/(株式会社|有限会社|\(株\)|\(有\)|カ\)|ユ\)|ド\)|ｶ\)|ｶﾌﾞｼｷｶﾞｲｼﾔ)/g, ' ')
      .replace(/^(VISA|JCB|MASTER|AMEX|IC|QUICPAY|ID|ﾃﾞﾋﾞｯﾄ|デビット|デビツト|カード|PAYPAY|楽天ペイ|D払い)\s*/g, '')
      .replace(/[0-9０-９]+/g, ' ').trim()
      .replace(/\s+(本店|支店|[^\s]{1,8}店|[^\s]{1,8}SS|[^\s]{1,8}営業所)$/g, '')
      .replace(/[\s・\-_\/\\.,，、。:：*＊#＃'"!?！？&＆+＋]+/g, ' ').trim();
    const words = s.split(' ').filter(Boolean);
    return words.slice(0, 3).join(' ');
  }
  // この端末の時刻で「YYYY-MM-DD HH:MM」（ISO の UTC ではなく）
  function localStamp(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function monthOf(date) { return date ? +date.slice(5, 7) : null; }
  function csvCell(v) { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  MN.util = { toHalf, kanaToFull, cjkFix, parseYen, parseDate, validYMD, fmtYen, fmtNum, uid, merchantKey, monthOf, csvCell, esc, pad, localStamp };
})(typeof globalThis !== 'undefined' ? globalThis : this);
