/* 練習用のデータ（すべて架空）: 夫婦2人。妻はデザインの個人事業（屋号「ほしぞら企画」）、夫は会社員。
 * 口座4つ＋財布。1年分の明細を、本物の明細と同じ並びで作る（examples/ の CSV もここから作る）。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  const pad = (n) => String(n).padStart(2, '0');
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function rows(year) {
    const R = rng(20261209); const pick = (a) => a[Math.floor(R() * a.length)]; const between = (a, b) => Math.round((a + R() * (b - a)) / 10) * 10;
    const d = (m, day) => year + '-' + pad(m) + '-' + pad(Math.min(day, new Date(year, m, 0).getDate()));
    const home = [], biz = [], card = [], bcard = [], cash = [];
    for (let m = 1; m <= 12; m++) {
      home.push({ date: d(m, 25), desc: 'ｷﾕｳﾖ ｱｵﾊﾞｼﾖｳｼﾞ(ｶ', amount: 312000 + (m === 6 || m === 12 ? 450000 : 0), dir: 'in' });
      home.push({ date: d(m, 27), desc: 'ﾐﾄﾞﾘｶ-ﾄﾞ', amount: 0, dir: 'out', cardPay: true });
      home.push({ date: d(m, 26), desc: 'ｽｲﾄﾞｳ ﾐﾄﾞﾘｼ', amount: m % 2 ? 4620 + between(0, 600) : 0, dir: 'out' });
      home.push({ date: d(m, 27), desc: 'ﾃﾞﾝｷ ﾋｶﾘﾃﾞﾝﾘﾖｸ', amount: between(6800, 13800), dir: 'out' });
      home.push({ date: d(m, 28), desc: 'ｺｸﾐﾝﾈﾝｷﾝ', amount: 17510, dir: 'out' });
      if (m >= 6) home.push({ date: d(m, 30), desc: 'ｼｾｲﾐﾝｾﾞｲ', amount: 23400, dir: 'out' });
      home.push({ date: d(m, 5), desc: 'ﾌﾘｺﾐ ｾｲｶﾂﾋ ﾎｼﾉ', amount: 100000, dir: 'in', fromBiz: true });
      home.push({ date: d(m, 10), desc: 'ﾐﾄﾞﾘｷﾞﾝｺｳ ATM', amount: 30000, dir: 'out', atm: true });
      // 事業用の口座（楽天銀行の形: 符号付き）
      biz.push({ date: d(m, 20 + (m % 5)), desc: 'ﾌﾘｺﾐ ｶ)ｿﾗｲﾛｼﾔ', amount: between(180000, 320000), dir: 'in' });
      if (m % 3 === 0) biz.push({ date: d(m, 12), desc: 'ﾌﾘｺﾐ ﾕ)ﾓﾘﾉｵﾄ', amount: between(50000, 90000), dir: 'in' });
      biz.push({ date: d(m, 5), desc: 'ﾌﾘｺﾐ ｾｲｶﾂﾋ ﾎｼﾉ', amount: 100000, dir: 'out', toHome: true });
      biz.push({ date: d(m, 27), desc: 'ｺﾄﾘｶ-ﾄﾞ', amount: 0, dir: 'out', bcardPay: true });
      biz.push({ date: d(m, 25), desc: '振込手数料', amount: 145, dir: 'out' });
      // 家計のカード（楽天カードの形）
      for (let w = 0; w < 4; w++) card.push({ date: d(m, 3 + w * 7), desc: pick(['スーパーみどり 青葉台店', 'ＡＥＯＮ　あおば', 'まいばすけっと みどり町', 'コープみどり']), amount: between(2400, 7800), dir: 'out' });
      card.push({ date: d(m, 1), desc: 'ことりネット 光回線', amount: 5280, dir: 'out' });
      card.push({ date: d(m, 18), desc: 'ＥＮＥＯＳ みどり町ＳＳ', amount: between(3800, 6900), dir: 'out' });
      card.push({ date: d(m, 9), desc: pick(['アマゾン マーケットプレイス', 'ＡＭＡＺＯＮ．ＣＯ．ＪＰ']), amount: between(1200, 8800), dir: 'out' });
      card.push({ date: d(m, 14), desc: 'ユニクロ あおばモール店', amount: m % 3 === 1 ? between(2990, 7990) : 0, dir: 'out' });
      card.push({ date: d(m, 21), desc: 'ドコモご利用料金', amount: 3278, dir: 'out' });
      if (m % 2 === 0) card.push({ date: d(m, 16), desc: 'さくら内科クリニック', amount: pick([1370, 1520, 2210]), dir: 'out' });
      if (m % 3 === 2) card.push({ date: d(m, 17), desc: 'ひかりドラッグ 本町店', amount: between(1500, 4200), dir: 'out' });
      card.push({ date: d(m, 22), desc: pick(['カフェ こもれび', 'スターバックス あおば台', 'ドトール 駅前']), amount: between(480, 1800), dir: 'out' });
      card.push({ date: d(m, 24), desc: 'NETFLIX.COM', amount: 1590, dir: 'out' });
      // 事業用のカード（三井住友カードの形: 見出しなし）
      bcard.push({ date: d(m, 3), desc: 'ADOBE SYSTEMS', amount: 7780, dir: 'out' });
      bcard.push({ date: d(m, 11), desc: pick(['ことり文具店', 'アスクル']), amount: between(800, 4800), dir: 'out' });
      if (m % 2) bcard.push({ date: d(m, 19), desc: 'ＪＲ東日本 モバイルＳｕｉｃａ', amount: between(1000, 5000), dir: 'out' });
      if (m % 4 === 1) bcard.push({ date: d(m, 23), desc: '書店 あおば堂', amount: between(1500, 4500), dir: 'out' });
      if (m === 4) bcard.push({ date: d(m, 8), desc: 'ヨドバシカメラ', amount: 148000, dir: 'out' });
      // 財布（レシートの写真から）
      cash.push({ date: d(m, 6), desc: 'ことりマート 駅前店', amount: between(300, 900), dir: 'out' });
      cash.push({ date: d(m, 13), desc: 'あおばタクシー', amount: m % 4 === 0 ? 2780 : 0, dir: 'out' });
    }
    const sum = (arr, mm) => arr.filter((r) => +r.date.slice(5, 7) === mm && r.amount > 0).reduce((a, b) => a + b.amount, 0);
    for (const r of home) if (r.cardPay) { const mm = +r.date.slice(5, 7); r.amount = sum(card, mm === 1 ? 12 : mm - 1) || 30000; }
    for (const r of biz) if (r.bcardPay) { const mm = +r.date.slice(5, 7); r.amount = sum(bcard, mm === 1 ? 12 : mm - 1) || 9000; }
    const clean = (a) => a.filter((r) => r.amount > 0).sort((x, y) => (x.date < y.date ? -1 : 1));
    return { home: clean(home), biz: clean(biz), card: clean(card), bcard: clean(bcard), cash: clean(cash) };
  }
  // CSV（本物の明細と同じ見出し・並び）
  function csv(year) {
    const r = rows(year); const c = MN.util.csvCell; const yen = (n) => n.toLocaleString('ja-JP'); const sl = (dt) => dt.replace(/-/g, '/');
    let bal = 820000;
    const mufg = ['"日付","摘要","摘要内容","支払い金額","預かり金額","差引残高","メモ","未資金化区分","入払区分"'].concat(r.home.map((x) => { bal += x.dir === 'in' ? x.amount : -x.amount; return [sl(x.date), x.dir === 'in' ? '振込' : x.atm ? 'ＡＴＭ' : '口座振替', x.atm ? 'ﾐﾄﾞﾘｷﾞﾝｺｳ ATM' : x.desc, x.dir === 'out' ? yen(x.amount) : '', x.dir === 'in' ? yen(x.amount) : '', yen(bal), '', '', x.dir === 'in' ? '入金' : '支払い'].map(c).join(','); }));
    let bal2 = 450000;
    const rakutenBank = ['取引日,入出金(円),取引後残高(円),入出金内容'].concat(r.biz.map((x) => { bal2 += x.dir === 'in' ? x.amount : -x.amount; return [x.date.replace(/-/g, ''), (x.dir === 'in' ? '' : '-') + x.amount, bal2, x.desc].join(','); }));
    const rakutenCard = ['"利用日","利用店名・商品名","利用者","支払方法","利用金額","支払手数料","支払総額","' + 1 + '月支払金額","' + 2 + '月繰越残高","新規サイン"'].concat(r.card.map((x) => [sl(x.date), x.desc, '本人', '1回払い', x.amount, 0, x.amount, x.amount, 0, '*'].map((v) => '"' + v + '"').join(',')));
    const smbc = ['星野 そら 様,4980-00**-****-1234,三井住友カード（架空の例）'].concat(r.bcard.map((x) => [sl(x.date), x.desc, x.amount, '１', '１', x.amount, ''].join(',')));
    return { 'みどり銀行_入出金明細（三菱UFJ形式・Shift_JIS）.csv': { text: mufg.join('\r\n') + '\r\n', sjis: true, account: 'home' },
      'あおば銀行_事業用（楽天銀行形式）.csv': { text: rakutenBank.join('\r\n') + '\r\n', sjis: false, account: 'biz' },
      'みどりカード_明細（楽天カード形式）.csv': { text: rakutenCard.join('\r\n') + '\r\n', sjis: false, account: 'card' },
      'ことりカード_仕事用（三井住友カード形式・見出しなし・Shift_JIS）.csv': { text: smbc.join('\r\n') + '\r\n', sjis: true, account: 'bcard' } };
  }
  // 練習用のノートを作る（取り込み・自動の分類・直しての学習を、実際の手順どおりに通す）
  function build(year) {
    year = year || 2026;
    const st = MN.model.create(year);
    st.demo = true;
    const home = MN.model.addAccount(st, 'みどり銀行 普通（家計）', 'bank', 'household');
    const biz = MN.model.addAccount(st, 'あおば銀行（事業用）', 'bank', 'business');
    const card = MN.model.addAccount(st, 'みどりカード（家計）', 'card', 'household');
    const bcard = MN.model.addAccount(st, 'ことりカード（仕事用）', 'card', 'business');
    st.settings.allocation = { '通信費': 40, '車両費': 30 };
    const files = csv(year); const ids = { home: home.id, biz: biz.id, card: card.id, bcard: bcard.id };
    for (const [name, f] of Object.entries(files)) {
      const parsed = MN.statement.parseCSVText(f.text, year);
      MN.model.addCandidates(st, parsed.items.map((x) => Object.assign(x, { accountId: ids[f.account] })), { source: 'csv', label: name, accountId: ids[f.account] });
    }
    const r = rows(year);
    MN.model.addCandidates(st, r.cash.map((x) => Object.assign({}, x, { accountId: 'a-cash', method: 'cash', receipt: { items: [], invoice: true } })), { source: 'ocr', label: 'レシートの写真（練習用）', accountId: 'a-cash' });
    // 振替の相手の口座（カードの支払い・生活費の移動）
    for (const t of st.txns) {
      if (/ﾐﾄﾞﾘｶ-ﾄﾞ/.test(t.desc)) t.toAccountId = card.id;
      if (/ｺﾄﾘｶ-ﾄﾞ/.test(t.desc)) t.toAccountId = bcard.id;
      if (/ｾｲｶﾂﾋ/.test(t.desc)) { t.kakei = 'transfer'; t.kamoku = null; t.biz = 0; t.toAccountId = t.accountId === biz.id ? home.id : biz.id; t.confirmed = true; }
      if (/ATM/.test(t.desc)) t.toAccountId = 'a-cash';
    }
    // ユーザーが直したことにする（直すと覚えて、同じ店の明細にも当たる）
    const fix = (re, patch) => { const t = st.txns.find((x) => re.test(x.desc) && !x.confirmed); if (t) { Object.assign(t, patch); MN.classify.learn(st, t); } };
    fix(/カフェ こもれび/, { kakei: 'eatout', kamoku: null, biz: 0 });
    fix(/ｿﾗｲﾛｼﾔ/, { kakei: 'bizincome', kamoku: '売上高', biz: 100 });
    fix(/ﾓﾘﾉｵﾄ/, { kakei: 'bizincome', kamoku: '売上高', biz: 100 });
    fix(/ヨドバシ/, { kakei: 'business', kamoku: '消耗品費', biz: 100, memo: '仕事用のパソコン（10万円以上なので減価償却の対象か確認）' });
    for (const t of st.txns) if (/ADOBE|ことり文具|アスクル|Ｓｕｉｃａ|あおば堂/.test(t.desc) && !t.confirmed) { MN.classify.apply(st, t); }
    return st;
  }
  MN.demo = { rows, csv, build };
})(typeof globalThis !== 'undefined' ? globalThis : this);
