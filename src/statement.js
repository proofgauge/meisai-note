/* 銀行・カードの明細（CSV・貼り付けた表・1行メモ）を、日付・内容・金額・入出金の行にする。
 * 見出しの名前から列を決める（楽天銀行の符号付き1列、三菱UFJの支払/預かりの別列、カード会社の「利用金額」など）。
 * 見出しが無いファイル（カード会社の一部）は、中身から日付・金額・内容の列を推測する。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util;
  // CSV を読む（"..." の中のカンマ・改行・"" に対応）。タブ区切りも
  function parseCSV(text, delim) {
    const s = String(text).replace(/^\uFEFF/, '');
    if (!delim) {
      const head = s.split(/\r?\n/).slice(0, 20);
      const tabs = head.filter((l) => l.includes('\t')).length, commas = head.filter((l) => l.includes(',')).length;
      delim = tabs > commas ? '\t' : ',';
    }
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
      if (c === '"' && cur.trim() === '') { q = true; cur = ''; continue; }
      if (c === delim) { row.push(cur.trim()); cur = ''; continue; }
      if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur.trim()); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; continue; }
      cur += c;
    }
    row.push(cur.trim()); if (row.some((x) => x !== '')) rows.push(row);
    return rows;
  }
  const H = {
    date: [/^(ご?利用日|ご?利用年月日|取引日|お取引日|取引年月日|日付|年月日|勘定日|お取扱日|取扱日|入出金日|日時|発生日)$/, /(利用日|取引日|日付|年月日)/],
    desc: [/^(ご?利用店名|ご?利用先|利用店名・商品名|ご利用店名・商品名|摘要|お取引内容|取引内容|入出金内容|入出金先内容|内容|加盟店名|取引先|ご利用内容|明細|詳細1)$/, /(店名|利用先|摘要|内容|加盟店|商品名|取引先)/],
    desc2: [/^(摘要内容|詳細|詳細2|メモ|備考)$/],
    signed: [/^(入出金|入出金額|入出金\(円\)|入出金（円）|取引金額)$/, /入出金/],
    out: [/^(ご?利用金額|利用金額\(円\)|お支払金額|お支払い金額|支払金額|支払い金額|出金|出金額|出金金額|お引出|お引出し|引出|払出|払出金額|お支払|支払額|払戻|ご請求額)$/, /(利用金額|支払い?金額|出金|引出|払出|支払額)/],
    in: [/^(入金|入金額|入金金額|お預入|お預入れ|預入|預入金額|お預り金額|預かり金額|受取金額|受入金額|お受取|受取|受入)$/, /(入金|預入|預かり|お預り|受取|受入)/]
  };
  const SKIP = /(残高|区分|方法|回数|手数料|総額|繰越|新規|サイン|月支払|今回|年率|番号)/;
  function findCol(header, key, used) {
    for (const re of H[key]) {
      const i = header.findIndex((h, k) => !used.has(k) && re.test(U().toHalf(h).replace(/\s/g, '')) && !((key === 'out' || key === 'in') && /入出金/.test(h)) && !(key !== 'desc' && key !== 'desc2' && SKIP.test(h) && !/^(利用金額|ご利用金額)$/.test(h)));
      if (i >= 0) return i;
    }
    return -1;
  }
  function mapHeader(row) {
    const used = new Set(); const m = {};
    for (const k of ['date', 'desc', 'signed', 'out', 'in', 'desc2']) { const i = findCol(row, k, used); if (i >= 0) { m[k] = i; used.add(i); } }
    if (m.date == null || (m.out == null && m.in == null && m.signed == null)) return null;
    if (m.signed != null && (m.out != null || m.in != null)) delete m.signed;
    return m;
  }
  // 見出しが無いとき: 日付が多い列、金額が多い列、文字が長い列
  function guessColumns(rows, defYear) {
    const n = Math.max(...rows.map((r) => r.length));
    const ratio = (i, fn) => rows.filter((r) => r[i] != null && r[i] !== '' && fn(r[i])).length / rows.length;
    const cols = [...Array(n).keys()];
    const date = cols.find((i) => ratio(i, (x) => U().parseDate(x, defYear) && U().parseYen(x) == null) >= 0.6);
    if (date == null) return null;
    const money = cols.filter((i) => i !== date && ratio(i, (x) => U().parseYen(x) != null && !/^\d{1,2}$/.test(U().toHalf(x).trim())) >= 0.6);
    if (!money.length) return null;
    const text = cols.filter((i) => i !== date && !money.includes(i)).sort((a, b) => ratio(b, (x) => /[^\d\s,.\-]/.test(x) && x.length > 1) - ratio(a, (x) => /[^\d\s,.\-]/.test(x) && x.length > 1));
    return { date, desc: text[0], signed: money[0], noHeader: true };
  }
  const PROFILES = [
    { id: 'rakuten-bank', label: '楽天銀行（入出金が符号付きの1列）', test: (h) => h.some((x) => /入出金\(円\)|入出金（円）/.test(x)) },
    { id: 'mufg', label: '三菱UFJ銀行（支払い金額・預かり金額が別の列）', test: (h) => h.includes('摘要内容') && h.some((x) => /支払い金額/.test(x)) },
    { id: 'yucho', label: 'ゆうちょ銀行（受入金額・払出金額）', test: (h) => h.some((x) => /受入金額/.test(x)) && h.some((x) => /払出金額/.test(x)) },
    { id: 'rakuten-card', label: '楽天カード（利用日・利用店名・商品名・利用金額）', test: (h) => h.some((x) => /利用店名・商品名/.test(x)) },
    { id: 'card', label: 'クレジットカードの明細', test: (h) => h.some((x) => /利用金額/.test(x)) },
    { id: 'bank', label: '銀行の入出金明細', test: (h) => h.some((x) => /(お預り|預入|入金|お支払|出金|引出)/.test(x)) }
  ];
  // 表（行の配列）を明細の行にする
  function rowsToItems(rows, defYear) {
    let headerAt = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 20); i++) { const m = mapHeader(rows[i]); if (m) { headerAt = i; map = m; break; } }
    let body = rows, profile = null;
    if (map) { body = rows.slice(headerAt + 1); const h = rows[headerAt].map((x) => U().toHalf(x).replace(/\s/g, '')); profile = PROFILES.find((p) => p.test(h)) || null; }
    else {
      const dated = rows.filter((r) => r.some((x) => U().parseDate(x, defYear)));
      map = guessColumns(dated.length ? dated : rows, defYear);
      if (!map) return { items: [], skipped: rows.length, profile: null, map: null, reason: '日付と金額の列が見つかりませんでした' };
      profile = { id: 'no-header', label: '見出しの無い明細（中身から列を推測）' };
    }
    const items = []; let skipped = 0;
    for (const r of body) {
      const date = U().parseDate(r[map.date], defYear);
      if (!date) { skipped++; continue; }
      let amt = null, dir = 'out';
      if (map.signed != null) {
        const v = U().parseYen(r[map.signed]); if (v == null || v === 0) { skipped++; continue; }
        // 見出しの無いカード明細・「利用金額」系はプラスが支払い。楽天銀行の符号付きはマイナスが支払い
        const plusIsOut = map.noHeader || (profile && /card/.test(profile.id));
        if (plusIsOut) { dir = v > 0 ? 'out' : 'in'; } else { dir = v < 0 ? 'out' : 'in'; }
        amt = Math.abs(v);
      } else {
        const o = map.out != null ? U().parseYen(r[map.out]) : null, n = map.in != null ? U().parseYen(r[map.in]) : null;
        if (o) { amt = Math.abs(o); dir = o > 0 ? 'out' : 'in'; } else if (n) { amt = Math.abs(n); dir = n > 0 ? 'in' : 'out'; } else { skipped++; continue; }
      }
      const desc = [r[map.desc], map.desc2 != null ? r[map.desc2] : ''].filter((x) => x && String(x).trim()).join(' ').trim();
      items.push({ date, desc: MN.guard.mask(desc || '（内容なし）').slice(0, 80), amount: amt, dir });
    }
    return { items, skipped, profile, map, headerAt };
  }
  function parseCSVText(text, defYear) { return rowsToItems(parseCSV(text), defYear); }
  // 貼り付け: 表（タブ・カンマ）なら表として、そうでなければ1行ずつ「日付 内容 金額」
  function parsePaste(text, defYear) {
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
    if (!lines.length) return { items: [], skipped: 0 };
    const tabbed = lines.filter((l) => l.includes('\t')).length >= lines.length / 2;
    const csvish = lines.filter((l) => (l.replace(/"[^"]*"/g, '').match(/,/g) || []).length >= 2).length >= lines.length / 2;
    if (tabbed || csvish) { const r = rowsToItems(parseCSV(lines.join('\n'), tabbed ? '\t' : ','), defYear); if (r.items.length) return r; }
    const items = []; let skipped = 0;
    for (const l of lines) { const it = parseLine(l, defYear); if (it) items.push(it); else skipped++; }
    return { items, skipped, profile: { id: 'lines', label: '1行ずつのメモ' } };
  }
  // 「11/3 スーパーみどり 1,234」「2026年11月3日 給料 +285,000」「12/1 ことり電力 ▲8,915」
  function parseLine(line, defYear) {
    const s = U().toHalf(line).trim();
    const dm = s.match(/(令和|R)?\s*\d{1,4}\s*[\/\-.年]\s*\d{1,2}(\s*[\/\-.月]\s*\d{1,2}\s*日?)?/);
    if (!dm) return null;
    const date = U().parseDate(dm[0], defYear); if (!date) return null;
    const rest = (s.slice(0, dm.index) + ' ' + s.slice(dm.index + dm[0].length)).trim();
    const am = rest.match(/([+\-▲△]?\s*[¥\\]?\s*\d[\d,]*)\s*円?\s*(入金|収入|出金|支出)?\s*$/);
    if (!am) return null;
    let v = U().parseYen(am[1].replace(/\s/g, '')); if (!v) return null;
    let dir = /^\+/.test(am[1].trim()) || am[2] === '入金' || am[2] === '収入' ? 'in' : 'out';
    if (v < 0) { dir = 'out'; v = -v; }
    const desc = rest.slice(0, am.index).replace(/[\s:：\-]+$/, '').trim();
    if (!desc) return null;
    return { date, desc: MN.guard.mask(desc).slice(0, 80), amount: v, dir };
  }
  MN.statement = { parseCSV, parseCSVText, rowsToItems, parsePaste, parseLine, mapHeader, PROFILES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
