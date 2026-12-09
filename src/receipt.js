/* 読み取り係（パソコン内の文字認識）の結果を、レシート1枚＝1件、または明細の各行に組み立てる。
 * 文字認識の結果は間違いを含む前提で、合計・日付・支払先を拾い、品目の合計との一致などを「確かめ」として出す。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const U = () => MN.util;
  const norm = (s) => U().toHalf(U().cjkFix(s)).replace(/\\(?=\s*\d)/g, '¥');
  const AMT = /[¥]?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*円?\s*-?\)?\s*$/;
  function amountAtEnd(t) {
    const m = t.match(/(?:^|[^\d,.:\/])([¥]?\s*-?\d{1,3}(?:,\d{3})+|[¥]?\s*-?\d+)\s*円?\s*-?\)?\s*$/);
    if (!m) return null;
    const raw = m[1].replace(/\s/g, '');
    if (!/[¥,]/.test(raw) && !/円\s*-?\)?\s*$/.test(t) && raw.replace('-', '').length < 3) return null;
    const v = U().parseYen(raw.replace(/^¥-/, '-')); return v == null ? null : { value: v, index: m.index + (m[0].length - m[0].trimStart().length) };
  }
  const BIZ = /(店|薬局|ドラッグ|クリニック|医院|病院|歯科|内科|外科|眼科|整骨|タクシー|交通|電力|ガス|水道|マート|ストア|スーパー|商店|食堂|和食|洋食|寿司|鮨|カフェ|珈琲|コーヒー|書店|文具|株式会社|有限会社|\(株\)|ホテル|旅館|駐車場|郵便|運輸|堂|屋|館|SS)/;
  const NOT_PAYEE = /(領収書|領収証|レシート|ご利用明細|明細|お知らせ|支払い?完了|ありがとう|様$|様\s|TEL|電話|登録番号|〒|^\d|乗務員|レジ|責No|担当|No\.|取引番号|残高|^合計|^小計|期間|使用量)/i;
  const ADDR = /(都|道|府|県|市|区|町|村)\S*\d+-\d+/;
  function findDate(lines, year) {
    for (const l of lines) { if (/(有効期限|期限|ご使用期間)/.test(l)) continue; const m = l.match(/(令和|平成|R|H)\s*(\d{1,2}|元)\s*[年.]\s*\d{1,2}\s*[月.]\s*\d{1,2}|\d{4}\s*[\/\-.年]\s*\d{1,2}\s*[\/\-.月]\s*\d{1,2}/); if (m) { const d = U().parseDate(m[0]); if (d) return d; } }
    for (const l of lines) { if (/(有効期限|期限|期間|～|~)/.test(l)) continue; const m = l.match(/(?:^|\D)(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*日?/); if (m && year) { const d = U().validYMD(+year, +m[1], +m[2]); if (d) return d; } }
    return null;
  }
  function findTotal(lines) {
    const pri = [
      [/^(お?買上げ?)?合\s*計(?!点|数)/, /(小計|対象|点数|税)/],
      [/(領収金額|ご請求額|請求予定金額|請求金額|お支払い?合計|お支払い?金額|ご利用金額|お買上計|お会計)/, /(対象|税等|うち)/],
      [/^金\s*額/, /(対象|税)/],
      [/合\s*計/, /(小計|対象|点数|税|点)/]
    ];
    for (const [re, ex] of pri) for (let i = 0; i < lines.length; i++) { const l = lines[i]; if (re.test(l.replace(/^[\s(（]+/, '')) && !ex.test(l)) { const a = amountAtEnd(l) || (lines[i + 1] && amountAtEnd(lines[i + 1])); if (a && a.value > 0) return { value: a.value, line: i, how: l.trim().slice(0, 10) }; } }
    // 決済画面: 「¥1,280」だけの行
    for (let i = 0; i < lines.length; i++) { const m = lines[i].trim().match(/^[¥]\s*(\d{1,3}(?:,\d{3})+|\d+)$/); if (m) return { value: U().parseYen(m[1]), line: i, how: '金額だけの行' }; }
    let best = null;
    lines.forEach((l, i) => { if (/(預り|預かり|釣|おつり|お釣|ポイント|点)/.test(l)) return; const a = amountAtEnd(l); if (a && a.value > 0 && (!best || a.value > best.value)) best = { value: a.value, line: i, how: '一番大きい金額' }; });
    return best;
  }
  function findPayee(lines) {
    let best = null;
    lines.forEach((l, i) => {
      const t = l.trim(); if (t.length < 2 || t.length > 30) return;
      if (NOT_PAYEE.test(t) || ADDR.test(t) || amountAtEnd(t) || U().parseDate(t)) return;
      let sc = 0;
      if (BIZ.test(t)) sc += 3;
      if (i <= 2) sc += 2; else if (i <= 4) sc += 1;
      const next = lines[i + 1] || '';
      if (/登録番号/.test(next)) sc += 2;
      if (/^[\s\d¥,.\-()（）:]+$/.test(t)) sc -= 5;
      if (!best || sc > best.sc) best = { sc, t };
    });
    return best && best.sc >= 1 ? best.t.replace(/\s+/g, ' ') : null;
  }
  function method(all) {
    if (/(クレジット|VISA|JCB|Master|AMEX|カード払|カード支払)/i.test(all)) return 'card';
    if (/(電子マネー|Suica|PASMO|ICOCA|nanaco|WAON|iD|QUICPay|PayPay|Pay残高|ペイ|コード決済|残高払)/.test(all)) return 'emoney';
    if (/(現金|お預り|お預かり|釣)/.test(all)) return 'cash';
    return null;
  }
  function parseReceipt(rawLines, year) {
    const lines = rawLines.map(norm);
    const all = lines.join('\n');
    const total = findTotal(lines);
    const date = findDate(lines, year);
    const payee = findPayee(lines);
    const r = { kind: 'receipt', date, payee, total: total ? total.value : null, method: method(all), invoice: false, invoiceNo: null, items: [], checks: [], warnings: [] };
    // インボイスの登録番号（T＋13桁）は、仕入税額控除に使うので番号ごと残す
    { const m = U().toHalf(all).match(/T\s*[-]?\s*(\d(?:[\s-]?\d){12})(?!\d)/); if (m) { r.invoiceNo = 'T' + m[1].replace(/[\s-]/g, ''); r.invoice = true; } else if (/登録番号/.test(all)) r.invoice = true; }
    // 品目: 日付の行より下、小計・合計より上で、名前と金額がある行
    const stop = lines.findIndex((l) => /^(小\s*計|合\s*計|お?買上計)/.test(l.trim()));
    const startAt = Math.max(0, lines.findIndex((l) => U().parseDate(l, year)) + 1);
    if (stop > startAt) for (let i = startAt; i < stop; i++) {
      const l = lines[i]; const a = amountAtEnd(l); if (!a || a.value <= 0) continue;
      const name = l.slice(0, a.index).trim(); if (!name || /(点$|点数|レジ|No\.)/.test(name)) continue;
      r.items.push({ name: name.replace(/^[※★*＊]\s*/, '').replace(/\s*軽$/, ''), amount: a.value, reduced: /^[※*＊]|軽\s*$|\(軽\)/.test(name), medicine: /^★/.test(name) || /(医薬品|錠|顆粒|カプセル|目薬|湿布|かぜ薬|胃腸薬)/.test(name) });
    }
    const r8 = lines.map((l) => /8\s*%\s*対象/.test(l) ? amountAtEnd(l) : null).find(Boolean);
    const r10 = lines.map((l) => /10\s*%\s*対象/.test(l) ? amountAtEnd(l) : null).find(Boolean);
    if (r8) r.reduced8 = r8.value; if (r10) r.std10 = r10.value;
    if (r.items.length) {
      const sum = r.items.reduce((a, b) => a + b.amount, 0);
      if (r.total != null) { if (sum === r.total) r.checks.push('品目の合計が合計と一致'); else r.warnings.push('品目の合計（' + U().fmtYen(sum) + '）が合計（' + U().fmtYen(r.total) + '）と合いません。値引きか読み違いです。'); }
    }
    if (r.reduced8 != null && r.std10 != null && r.total != null) { if (r.reduced8 + r.std10 === r.total) r.checks.push('8%対象＋10%対象が合計と一致'); else r.warnings.push('税率ごとの対象額の合計が合計と合いません'); }
    const med = r.items.filter((x) => x.medicine).reduce((a, b) => a + b.amount, 0);
    if (med) r.medicineTotal = med;
    if (/(領収金額|診療|保険点数|点数)/.test(all) && /(クリニック|医院|病院|歯科|診療所)/.test(all)) r.medicalKind = 'treat';
    if (!r.total) r.warnings.push('合計金額が見つかりませんでした');
    if (!r.date) r.warnings.push('日付が見つかりませんでした');
    if (!r.payee) r.warnings.push('支払先が見つかりませんでした');
    return r;
  }
  // 明細の画面・通帳: 日付で始まり金額で終わる行が3行以上
  function looksLikeStatement(lines, year) {
    return lines.filter((l) => /^\s*(\d{4}[\/\-.年]|\d{1,2}[\/月])/.test(l) && U().parseDate(l.slice(0, 12), year) && amountAtEnd(l)).length >= 3;
  }
  function parseStatement(pageLines, year) {
    const lines = pageLines.map((l) => ({ text: norm(l.text), parts: l.parts }));
    const head = lines.find((l) => /(支払|出金|引出)/.test(l.text) && /(預り|預入|入金|受取)/.test(l.text));
    let outX = null, inX = null;
    if (head && head.parts) {
      for (const p of head.parts) { const t = norm(p[0]); const cx = (p[1] + p[2]) / 2;
        const io = t.search(/(支払|出金|引出)/), ii = t.search(/(預り|預入|入金|受取)/);
        if (io >= 0 && ii >= 0) { const w = p[2] - p[1]; outX = p[1] + w * (io + 2) / t.length; inX = p[1] + w * (ii + 2) / t.length; }
        else if (io >= 0) outX = cx; else if (ii >= 0) inX = cx; }
    }
    const rows = [];
    for (const l of lines) {
      if (/(合計|残高|繰越)/.test(l.text)) continue;
      const it = MN.statement.parseLine(l.text, year); if (!it) continue;
      if (outX != null && inX != null && l.parts && l.parts.length) { const last = l.parts[l.parts.length - 1]; const cx = (last[1] + last[2]) / 2; it.dir = Math.abs(cx - inX) < Math.abs(cx - outX) ? 'in' : 'out'; }
      it.desc = U().cjkFix(it.desc);
      rows.push(it);
    }
    return { kind: 'statement', rows, warnings: rows.length ? [] : ['明細の行が見つかりませんでした'] };
  }
  function parsePage(page, year) {
    const texts = page.lines.map((l) => l.text);
    if (page.source !== 'pdf-text' && looksLikeStatement(texts.map(norm), year)) return parseStatement(page.lines, year);
    if (page.source === 'pdf-text' && looksLikeStatement(texts.map(norm), year)) return parseStatement(page.lines.map((l) => ({ text: l.text, parts: null })), year);
    const r = parseReceipt(texts, year);
    const low = page.lines.filter((l) => l.score != null && l.score < 0.8).length;
    if (low) r.warnings.push('読み取りに自信のない行が ' + low + ' 行あります');
    return r;
  }
  // meisai-ocr の結果ファイルを確かめる（形だけ。中身の番号は guard で伏せる）
  function checkOcrFile(obj) {
    if (!obj || obj.format !== 'meisai-ocr' || obj.version !== 1 || !Array.isArray(obj.files)) throw new Error('「読み取り係」の結果ファイルではありません（format: meisai-ocr, version: 1 が必要です）');
    if (obj.files.length > 500) throw new Error('ファイルが多すぎます（500件まで）');
    for (const f of obj.files) {
      if (typeof f.name !== 'string' || !Array.isArray(f.pages || [])) throw new Error('結果ファイルの形が正しくありません');
      for (const p of f.pages || []) {
        if (!Array.isArray(p.lines)) throw new Error('結果ファイルの形が正しくありません（lines）');
        if (p.thumb != null && !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/.test(p.thumb)) throw new Error('結果ファイルの画像の形が正しくありません');
        for (const l of p.lines) { if (typeof l.text !== 'string') throw new Error('結果ファイルの形が正しくありません（text）'); l.text = MN.guard.mask(l.text); if (Array.isArray(l.parts)) l.parts.forEach((q) => { q[0] = MN.guard.mask(String(q[0])); }); }
      }
    }
    return obj;
  }
  MN.receipt = { parseReceipt, parseStatement, parsePage, checkOcrFile, amountAtEnd, findTotal, findDate, findPayee };
})(typeof globalThis !== 'undefined' ? globalThis : this);
