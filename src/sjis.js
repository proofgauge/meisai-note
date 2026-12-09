/* 文字コード: 読むときは UTF-8 → だめなら Shift_JIS。書くときの Shift_JIS（CP932）は、
 * ブラウザの TextDecoder('shift_jis') で全部の2バイト文字を一度だけ読んで、逆引きの表を作る（外部の表は使わない） */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  function decode(u8) {
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'UTF-8' };
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'UTF-8' }; } catch (e) { /* Shift_JIS を試す */ }
    try { return { text: new TextDecoder('shift_jis').decode(u8), encoding: 'Shift_JIS' }; } catch (e) { throw new Error('文字コードが読めません（UTF-8 か Shift_JIS のファイルにしてください）'); }
  }
  let table = null;
  function build() {
    table = new Map();
    const dec = new TextDecoder('shift_jis');
    const buf = new Uint8Array(2);
    const lead = [];
    for (let b = 0x81; b <= 0x9F; b++) lead.push(b);
    for (let b = 0xE0; b <= 0xFC; b++) lead.push(b);
    for (const b1 of lead) for (let b2 = 0x40; b2 <= 0xFC; b2++) {
      if (b2 === 0x7F) continue;
      buf[0] = b1; buf[1] = b2;
      const ch = dec.decode(buf);
      if (ch.length === 1 && ch !== '\uFFFD' && !table.has(ch)) table.set(ch, (b1 << 8) | b2);
    }
    for (let b = 0xA1; b <= 0xDF; b++) { buf[0] = b; const ch = dec.decode(buf.subarray(0, 1)); if (ch.length === 1 && !table.has(ch)) table.set(ch, b); }
    // よく使うのに CP932 に無い字の置き換え
    for (const [a, b] of [['\u2212', '\uFF0D'], ['\u301C', '\uFF5E'], ['\u2016', '\u2225'], ['\u00A2', '\uFFE0'], ['\u00A3', '\uFFE1'], ['\u00AC', '\uFFE2']]) if (!table.has(a) && table.has(b)) table.set(a, table.get(b));
  }
  // Shift_JIS（CP932）に変換。表せない字は「?」にして、その字を unknown に集める
  function encodeSJIS(str) {
    if (!table) build();
    const out = []; const unknown = new Set();
    for (const ch of String(str)) {
      const c = ch.codePointAt(0);
      if (c < 0x80) { out.push(c); continue; }
      if (ch === '¥') { out.push(0x5C); continue; }
      const v = table.get(ch);
      if (v == null) { out.push(0x3F); unknown.add(ch); continue; }
      if (v > 0xFF) out.push(v >> 8, v & 0xFF); else out.push(v);
    }
    return { bytes: Uint8Array.from(out), unknown: Array.from(unknown) };
  }
  function encodeUTF8BOM(str) { const b = new TextEncoder().encode(String(str)); const o = new Uint8Array(b.length + 3); o.set([0xEF, 0xBB, 0xBF]); o.set(b, 3); return o; }
  MN.sjis = { decode, encodeSJIS, encodeUTF8BOM };
})(typeof globalThis !== 'undefined' ? globalThis : this);
