/* 画面（1）: はじめの質問・ホーム（次にやること）・確かめる（明細の一覧）・くわしく・家計簿・仕事の帳簿 */
(function () {
  'use strict';
  const App = window.App, U = MN.util, C = MN.categories, $ = App.$, $$ = App.$$;
  const e = U.esc, yen = U.fmtYen;
  // 分かりやすい言葉＋小さく正式な言葉
  const term = App.term = (plain, official) => e(plain) + (official ? '<small class="term">（' + e(official) + '）</small>' : '');
  App.kakeiList = (dir) => C.KAKEI.filter((k) => (!dir || k.dir === dir || k.dir === 'both') && (App.useBiz() || (k.id !== 'business' && k.id !== 'bizincome')));
  App.kakeiOptions = (sel, dir) => App.kakeiList(dir).map((k) => '<option value="' + k.id + '"' + (k.id === sel ? ' selected' : '') + '>' + e(k.name) + '</option>').join('') + (sel && !App.kakeiList(dir).some((k) => k.id === sel) ? '<option value="' + e(sel) + '" selected>' + e(C.kakeiName(sel)) + '</option>' : '');
  App.kamokuOptions = (sel, dir) => { const ks = C.KAMOKU.filter((k) => (dir === 'in' ? k.kind === 'income' : k.kind === 'expense')); return '<option value="">—</option>' + ks.map((k) => '<option' + (k.name === sel ? ' selected' : '') + '>' + e(k.name) + '</option>').join(''); };
  App.accountOptions = (sel, withNew) => App.state.accounts.map((a) => '<option value="' + e(a.id) + '"' + (a.id === sel ? ' selected' : '') + '>' + e(a.name) + (a.use === 'business' && App.useBiz() ? '（仕事用）' : '') + '</option>').join('') + (withNew ? '<option value="__new">＋ 新しい口座・カード…</option>' : '');
  App.pctOptions = (sel) => { const v = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]; if (!v.includes(sel)) v.push(sel); return v.sort((a, b) => a - b).map((p) => '<option value="' + p + '"' + (p === sel ? ' selected' : '') + '>' + (p ? p + '%' : 'なし') + '</option>').join(''); };
  App.locked = (t) => MN.model.isLocked(App.state, t.date);
  // ---- はじめの質問
  function onboarding() {
    const st = App.state;
    return '<section class="card hero" aria-labelledby="ob-h"><h1 id="ob-h">明細ノートへようこそ</h1>' +
      '<p class="lead">銀行やカードの明細を入れるだけで、家計簿が自動でできます。手で打ち込む必要はありません。</p>' +
      '<h2>どちらに近いですか？</h2><div class="choice">' +
      '<button class="bigbtn" data-act="start" data-mode="household"><b>家計だけ</b><span>家計簿をつけたい</span></button>' +
      '<button class="bigbtn" data-act="start" data-mode="both"><b>個人事業もある</b><span>家計簿と、仕事の帳簿もつけたい（副業を含む）</span></button></div>' +
      '<p class="muted">あとから「設定」で変えられます。 · <label>何年の分？ <select id="h-year">' + [st.year - 1, st.year, st.year + 1].map((y) => '<option' + (y === st.year ? ' selected' : '') + '>' + y + '</option>').join('') + '</select> 年</label></p>' +
      '<p class="row"><button class="btn sec" data-act="demo">練習用の家族（架空）で試す</button><button class="btn ghost" data-act="open">前に保存したノートを開く</button></p>' +
      '<p class="muted small">文字が小さいときは、右上の「文字を大きく」を押してください。データはこのパソコンの中だけに置きます。インターネットには送りません。</p></section>';
  }
  App.nextStep = function () {
    const st = App.state, s = MN.model.stats(st), ex = App.ui.exported || {};
    if (!s.count) return { label: '明細を入れる', sub: '銀行・カードの明細のファイルや、レシートの読み取り結果を入れます', go: 'intake' };
    if (s.weak) return { label: '確かめる（' + s.weak + '件）', sub: '自動で分けた費目が合っているか見て、違うところだけ直します', act: 'showweak' };
    if (!(ex.year === st.year && ex.count === s.count)) return { label: '書き出す', sub: '家計簿の印刷・申告ノートへの引き渡し・会計ソフト用のファイル', go: 'export' };
    return { label: '新しい明細を入れる', sub: 'ひととおり済んでいます。次の月の明細を入れましょう', go: 'intake' };
  };
  function saveBanner() {
    const s = MN.model.stats(App.state);
    if (!s.count || (App.fileHandle && App.fileStatus === 'on')) return '';
    return '<div class="card notice" role="status"><div><b>ノートをファイルにも保存しておくと安心です。</b> <span class="muted">' + (App.lastDownload ? '最後の控えのダウンロード開始 ' + e(App.lastDownload.slice(5, 16).replace('-', '月').replace(' ', '日 ')) : 'まだファイルに保存していません') + '</span></div><div class="row">' +
      (App.fileApi() ? '<button class="btn" data-act="choosefile">ファイルに自動で保存する</button>' : '') + '<button class="btn sec" data-act="backup">控えをダウンロード</button></div></div>';
  }
  App.screens.home = function () {
    const st = App.state, s = MN.model.stats(st);
    if (!st.settings.started && !s.count) return onboarding();
    const n = App.nextStep(), K = MN.ledger.kakeiSummary(st), T = K.totals, B = App.useBiz() ? MN.ledger.businessTotals(st) : null;
    return '<section class="card next" aria-labelledby="nx-h"><h2 id="nx-h">次にやること</h2>' +
      '<button class="nextbtn" ' + (n.go ? 'data-go="' + n.go + '"' : 'data-act="' + n.act + '"') + ' id="nextbtn"><b>' + e(n.label) + '</b><span>' + e(n.sub) + '</span></button>' +
      '<p class="row others"><span class="muted">ほかに:</span><button class="btn small ghost" data-go="intake">明細を入れる</button><button class="btn small ghost" data-act="showall">明細を見る・直す</button><button class="btn small ghost" data-go="kakei">家計簿を見る</button><button class="btn small ghost" data-go="export">書き出す</button></p></section>' +
      saveBanner() +
      '<div class="grid"><div class="card"><div class="muted">' + st.year + '年の収入</div><div class="kpi">' + yen(T.income[0]) + '</div></div><div class="card"><div class="muted">家計の支出</div><div class="kpi">' + yen(T.consume[0]) + '</div><div class="muted small">税金・社会保険料 ' + yen(T.nonConsume[0]) + ' は別</div></div>' +
      (B ? '<div class="card"><div class="muted">仕事のもうけ（収入 − 経費）</div><div class="kpi">' + yen(B.profit) + '</div><div class="muted small">収入 ' + yen(B.income) + ' / 経費 ' + yen(B.expense) + '</div></div>' : '') +
      '<div class="card"><div class="muted">入っている明細</div><div class="kpi">' + s.count + '<small> 件</small></div><div class="muted small">確かめてほしい ' + s.weak + '件 · 覚えた店 ' + s.rules + '件</div></div></div>';
  };
  // ---- 確かめる（明細の一覧）
  function filtered() {
    const f = App.filter, q = f.q.trim();
    return App.state.txns.filter((t) => (!f.month || +t.date.slice(5, 7) === +f.month) && (!f.account || t.accountId === f.account) && (!f.only || q || (!t.confirmed && t.auto && (t.auto.weak || t.auto.by === 'none'))) && (!q || t.desc.includes(q) || U.toHalf(t.desc).toUpperCase().includes(U.toHalf(q).toUpperCase())))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  App.statusTag = function (t) {
    if (App.locked(t)) return '<span class="tag lock" title="締めて鍵がかかっています">🔒 締め済み</span>';
    if (t.confirmed) return '<span class="tag ok">確認済み</span>';
    if (!t.auto || t.auto.by === 'none' || t.auto.weak) return '<span class="tag auto">確かめてください</span>';
    if (t.auto.by === 'user') return '<span class="tag user">覚えた店</span>';
    return '<span class="tag">自動</span>';
  };
  App.screens.txns = function () {
    const f = App.filter, q = f.q.trim(), rows = filtered(), per = 200, pages = Math.max(1, Math.ceil(rows.length / per)); if (f.page >= pages) f.page = 0;
    const view = rows.slice(f.page * per, f.page * per + per), biz = App.useBiz();
    const tr = view.map((t) => { const L = App.locked(t), dis = L ? ' disabled' : '';
      return '<tr data-id="' + e(t.id) + '" data-menu tabindex="0" class="' + (t.dir === 'in' ? 'in ' : '') + (!t.confirmed ? 'unconf ' : '') + (L ? 'locked' : '') + '" aria-label="' + e(t.date + ' ' + t.desc + ' ' + t.amount + '円') + '"><td>' + e(t.date.slice(5).replace('-', '/')) + '</td><td class="desc">' + e(U.kanaToFull(t.desc)) + (t.receipt ? ' <span class="tag">レシート</span>' : '') + (t.medical ? ' <span class="tag send" title="申告ノートへ送る（医療費）">申告ノートへ</span>' : '') + (t.splitFrom || (t.splitTo && t.splitTo.length) ? ' <span class="tag">分けた</span>' : '') + '</td><td class="small">' + e(App.acctName(t.accountId)) + '</td><td class="num amt">' + (t.dir === 'in' ? '+' : '') + U.fmtNum(t.amount) + '</td>' +
        '<td><select data-f="kakei" aria-label="何に使ったか（費目）"' + dis + '>' + App.kakeiOptions(t.kakei, t.dir) + '</select></td>' +
        (biz ? '<td><select data-f="biz" aria-label="仕事の分の割合"' + dis + '>' + App.pctOptions(t.biz || 0) + '</select></td><td><select data-f="kamoku" aria-label="仕事の分類（勘定科目）"' + (t.kakei === 'transfer' || L ? ' disabled' : '') + '>' + App.kamokuOptions(t.biz > 0 ? t.kamoku : '', t.dir) + '</select></td>' : '') +
        '<td>' + App.statusTag(t) + '</td><td class="ops"><button class="btn small sec" data-act="rowmenu" aria-haspopup="menu" title="この明細の操作（右クリック・長押しでも出ます）">操作 ▾</button></td></tr>'; }).join('');
    const months = '<option value="">全部の月</option>' + [...Array(12).keys()].map((i) => '<option value="' + (i + 1) + '"' + (+f.month === i + 1 ? ' selected' : '') + '>' + (i + 1) + '月</option>').join('');
    return '<div class="card"><h2>明細を確かめる</h2><p class="muted">「何に使った」が違うときは、その欄を選び直してください。直した店は覚えて、次から自動で分けます。' + (biz ? '仕事に使った分は「仕事の分」で割合を選びます。' : '') + '</p>' +
      '<div class="row"><label>月 <select id="t-month">' + months + '</select></label><label>口座 <select id="t-acct"><option value="">全部</option>' + App.accountOptions(f.account) + '</select></label><label class="chk"><input type="checkbox" id="t-only"' + (f.only ? ' checked' : '') + '> 確かめてほしい明細だけ</label><label>店でさがす <input id="t-q" value="' + e(f.q) + '" size="10"></label><span class="muted">' + rows.length + '件' + (f.only && q ? '（さがすときは全部の明細から）' : '') + '</span></div>' +
      '<div class="row"><button class="btn" data-act="confirmview"' + (rows.length ? '' : ' disabled') + '>表示中の ' + rows.length + '件は合っている（確認済みにする）</button><button class="btn sec" data-act="addmanual">＋ 1件だけ手で入れる</button></div></div>' +
      '<div class="tbl"><table><thead><tr><th>日付</th><th>内容</th><th>口座</th><th class="num">金額</th><th>' + term('何に使った', '費目') + '</th>' + (biz ? '<th>' + term('仕事の分', '家事按分') + '</th><th>' + term('仕事の分類', '勘定科目') + '</th>' : '') + '<th>状態</th><th>操作</th></tr></thead><tbody>' + (tr || '<tr><td colspan="9" class="muted">' + (App.state.txns.length ? 'この条件の明細はありません。' + (f.only ? '確かめてほしい明細は全部済みました。 <button class="btn sec" data-act="showall">全部の明細を見る</button>' : '') : '明細はまだありません。「入れる」から入れてください。') + '</td></tr>') + '</tbody></table></div>' +
      (pages > 1 ? '<p class="row">' + [...Array(pages).keys()].map((p) => '<button class="btn small ' + (p === f.page ? '' : 'ghost') + '" data-page="' + p + '">' + (p + 1) + '</button>').join('') + '</p>' : '') +
      '<p class="muted small">ヒント: 行を右クリック（スマホ・タブレットは長押し、キーボードは Shift+F10）しても操作が出ます。</p>';
  };
  App.after.txns = function () {
    $('#t-month').onchange = (ev) => { App.filter.month = ev.target.value; App.filter.page = 0; App.render(); };
    $('#t-acct').onchange = (ev) => { App.filter.account = ev.target.value; App.filter.page = 0; App.render(); };
    $('#t-only').onchange = (ev) => { App.filter.only = ev.target.checked; App.filter.page = 0; App.render(); };
    $('#t-q').onchange = (ev) => { App.filter.q = ev.target.value; App.filter.page = 0; App.render(); };
    $$('#main tr[data-id] [data-f]').forEach((el) => { el.onchange = () => App.editField(el.closest('tr').dataset.id, el.dataset.f, el.value, true); });
  };
  // ---- くわしく（行の操作は全部ここにもボタンで並べる）
  App.detail = function (id) {
    const st = App.state, t = st.txns.find((x) => x.id === id); if (!t) return;
    const L = App.locked(t), dis = L ? ' disabled' : '', biz = App.useBiz();
    const items = t.receipt && t.receipt.items && t.receipt.items.length ? '<details><summary>レシートの品目 ' + t.receipt.items.length + '行</summary><table><tbody>' + t.receipt.items.map((x) => '<tr><td>' + e(x.name) + (x.reduced ? ' <span class="tag">軽減8%</span>' : '') + (x.medicine ? ' <span class="tag">医薬品</span>' : '') + '</td><td class="num">' + U.fmtNum(x.amount) + '</td></tr>').join('') + '</tbody></table></details>' : '';
    const inv = t.receipt && (t.receipt.invoiceNo || t.receipt.invoice) ? '<p>' + term('インボイスの登録番号', '適格請求書発行事業者') + ': <b>' + e(t.receipt.invoiceNo || 'あり（番号は読み取れませんでした）') + '</b></p>' : '';
    const tax = biz && st.settings.taxMode === 'taxable' ? '<label>消費税率 <select id="d-tax"' + dis + '><option value="">自動</option><option value="10"' + (t.taxRate === 10 ? ' selected' : '') + '>10%</option><option value="8"' + (t.taxRate === 8 ? ' selected' : '') + '>8%（軽減）</option><option value="0"' + (t.taxRate === 0 ? ' selected' : '') + '>対象外・非課税</option></select></label>' : '';
    const med = (k, v) => '<option value="' + k + '"' + (t.medical && t.medical.kind === k ? ' selected' : '') + '>' + v + '</option>';
    App.modal('<h2>' + e(t.date.replace(/-/g, '/')) + '　' + e(U.kanaToFull(t.desc)) + '　' + yen(t.amount) + '</h2><p class="muted">' + e(App.acctName(t.accountId)) + ' · ' + (t.dir === 'in' ? '入金' : '支払い') + ' · ' + e(C.kakeiName(t.kakei)) + (biz && t.biz ? ' · 仕事の分 ' + t.biz + '%' : '') + (t.receiptDesc ? ' · レシート: ' + e(t.receiptDesc) : '') + (L ? ' · <b>🔒 締め済み（変えられません）</b>' : '') + '</p>' + inv +
      '<div class="row acts" role="group" aria-label="この明細の操作"><button class="btn sec" data-act="m-kakei" data-id="' + e(t.id) + '"' + dis + '>費目を直す</button>' + (biz ? '<button class="btn sec" data-act="m-biz" data-id="' + e(t.id) + '"' + dis + '>仕事の分・割合</button>' : '') +
      '<button class="btn sec" data-act="m-send" data-id="' + e(t.id) + '"' + dis + '>' + (t.medical ? '申告ノートへ送る印を外す' : '申告ノートへ送る印をつける') + '</button><button class="btn sec" data-act="m-split" data-id="' + e(t.id) + '"' + dis + '>分ける</button><button class="btn sec" data-act="m-mask" data-id="' + e(t.id) + '"' + dis + '>番号を伏せる</button><button class="btn danger" data-act="m-del" data-id="' + e(t.id) + '"' + dis + '>削除（ゴミ箱へ）</button></div>' +
      '<div class="f"><label>メモ<input id="d-memo" value="' + e(t.memo || '') + '" maxlength="100"' + dis + '></label>' +
      (t.kakei === 'transfer' ? '<label>移した先の口座<select id="d-to"' + dis + '><option value="">（わからない）</option>' + App.accountOptions(t.toAccountId) + '</select></label>' : '') +
      '<label>医療費の種類<select id="d-med"' + dis + '><option value="">医療費ではない</option>' + med('treat', '診療・治療') + med('drug', '薬（医薬品）') + med('care', '介護保険サービス') + med('other', 'その他（通院の交通費など）') + '</select></label>' +
      '<label>医療費の額（薬だけの額など。空なら全額）<input id="d-medamt" type="number" min="0" value="' + (t.medical && t.medical.amount || '') + '" placeholder="' + t.amount + '"' + dis + '></label><label>医療を受けた人（呼び名）<input id="d-pat" maxlength="30" value="' + e(t.medical && t.medical.patient || '') + '" placeholder="例: 母"' + dis + '></label>' + tax + '</div>' + items +
      '<p class="row"><button class="btn" data-act="detailsave" data-id="' + e(t.id) + '"' + dis + '>保存して閉じる</button><button class="btn ghost" data-act="close">閉じる</button></p>', { label: 'この明細のくわしい内容' });
  };
  // ---- 家計簿
  App.screens.kakei = function () {
    const st = App.state, S = MN.ledger.kakeiSummary(st), m = [...Array(12).keys()].map((i) => i + 1);
    const row = (name, arr, cls, group) => '<tr class="' + (cls || '') + '"><td>' + e(name) + (group ? '<div class="muted small">' + e(group) + '</div>' : '') + '</td>' + m.map((i) => '<td class="num">' + (arr[i] ? U.fmtNum(arr[i]) : '') + '</td>').join('') + '<td class="num"><b>' + U.fmtNum(arr[0]) + '</b></td></tr>';
    const K = C.KAKEI.filter((k) => k.id !== 'transfer');
    const inc = K.filter((k) => k.dir === 'in' && S.grid[k.id][0]).map((k) => row(k.name, S.grid[k.id], '', k.group)).join('');
    const out = K.filter((k) => k.dir === 'out' && !['tax', 'social_ins', 'insurance', 'business'].includes(k.id) && S.grid[k.id][0]).map((k) => row(k.name, S.grid[k.id], '', k.group)).join('') + (S.grid.unclassified[0] ? row('まだ分けていない', S.grid.unclassified) : '');
    const non = ['tax', 'social_ins', 'insurance'].filter((id) => S.grid[id][0]).map((id) => { const k = C.kakeiById(id); return row(k.name, S.grid[id], '', k.group); }).join('');
    const max = Math.max(1, ...m.map((i) => S.totals.consume[i]));
    const bars = '<table class="bars"><tbody>' + m.map((i) => '<tr><td style="width:52px">' + i + '月</td><td><div class="bar" style="width:' + (100 * S.totals.consume[i] / max).toFixed(1) + '%"></div></td><td class="num" style="width:120px">' + yen(S.totals.consume[i]) + '</td></tr>').join('') + '</tbody></table>';
    const bal = m.map((i) => S.totals.income[i] - S.totals.consume[i] - S.totals.nonConsume[i] - S.totals.insurance[i] - S.totals.business[i]); bal.unshift(bal.reduce((a, b) => a + b, 0));
    return '<div class="card"><h2>' + st.year + '年の家計簿</h2><p class="muted">費目の分け方は、総務省「家計調査」の分類（国の統計）に合わせています。口座のあいだの移動とカードの引き落とし（振替）は数えません。</p>' +
      '<p class="row"><button class="btn sec" data-act="print">印刷する</button><button class="btn ghost" data-act="exp" data-kind="kakeiCsv">表計算ソフト用（CSV）に保存</button></p>' +
      '<div class="tbl"><table><thead><tr><th>費目</th>' + m.map((i) => '<th class="num">' + i + '月</th>').join('') + '<th class="num">合計</th></tr></thead><tbody>' +
      '<tr><th colspan="14">収入</th></tr>' + inc + row('収入の合計', S.totals.income, 'tot') + '<tr><th colspan="14">家計の支出</th></tr>' + out + row('家計の支出の合計', S.totals.consume, 'tot') +
      (non ? '<tr><th colspan="14">税金・社会保険料・保険</th></tr>' + non : '') + (S.totals.business[0] ? row('仕事の分（家計の外）', S.totals.business, '', '仕事の帳簿で経費として扱う分') : '') + row('差し引き（収入 − 支出の全部）', bal, 'tot') + '</tbody></table></div></div>' +
      '<div class="card"><h2>月ごとの家計の支出</h2>' + bars + '</div>';
  };
  // ---- 仕事の帳簿
  App.screens.journal = function () {
    const st = App.state, J = MN.ledger.allJournal(st), B = MN.ledger.businessTotals(st), f = App.filter;
    const view = J.filter((j) => !f.month || +j.date.slice(5, 7) === +f.month), sum = view.reduce((a, j) => a + j.amount, 0);
    const months = '<option value="">全部の月</option>' + [...Array(12).keys()].map((i) => '<option value="' + (i + 1) + '"' + (+f.month === i + 1 ? ' selected' : '') + '>' + (i + 1) + '月</option>').join('');
    const PLAIN = { '事業主貸': '仕事のお金を私用に', '事業主借': '家のお金で仕事の支払い' }; const ac = (n) => e(n) + (PLAIN[n] ? '<small class="term">（' + PLAIN[n] + '）</small>' : '');
    const rows = view.slice(0, 600).map((j) => '<tr><td>' + j.no + '</td><td>' + e(j.date) + '</td><td>' + ac(j.dr) + (j.drSub ? '<div class="muted small">' + e(j.drSub) + '</div>' : '') + '</td><td class="num">' + U.fmtNum(j.amount) + '</td><td>' + ac(j.cr) + (j.crSub ? '<div class="muted small">' + e(j.crSub) + '</div>' : '') + '</td><td class="num">' + U.fmtNum(j.amount) + '</td><td>' + e(j.memo) + (j.partial ? ' <span class="tag">一部が仕事</span>' : '') + (j.invoiceNo ? '<div class="muted small">' + e(j.invoiceNo) + '</div>' : '') + '</td></tr>').join('');
    const brow = B.rows.filter((r) => r.amount).map((r) => '<tr><td>' + e(r.name) + '</td><td class="muted small">' + e(r.line) + '</td><td class="num">' + U.fmtNum(r.amount) + '</td></tr>').join('');
    return '<div class="card"><h2>仕事の分類ごとの合計（' + st.year + '年）</h2><p class="muted">国税庁の様式「所得税青色申告決算書（一般用）」「収支内訳書（一般用）」の経費の欄に写す数字の下書きです。右の「決算書の欄」は、国の様式にある欄の名前です。</p><table><thead><tr><th>' + term('仕事の分類', '勘定科目') + '</th><th>決算書の欄（国税庁の様式）</th><th class="num">金額</th></tr></thead><tbody>' + (brow || '<tr><td colspan="3" class="muted">仕事の明細はまだありません</td></tr>') +
      '<tr><th>収入の合計</th><th></th><th class="num">' + U.fmtNum(B.income) + '</th></tr><tr><th>経費の合計</th><th></th><th class="num">' + U.fmtNum(B.expense) + '</th></tr><tr><th>もうけ（収入 − 経費）</th><th></th><th class="num">' + U.fmtNum(B.profit) + '</th></tr></tbody></table>' +
      (B.big.length ? '<p class="warn">10万円以上の仕事の支出が ' + B.big.length + ' 件あります（' + B.big.map((b) => e(b.date + ' ' + b.desc)).join('、') + '）。10万円以上の物は、何年かに分けて経費にする（減価償却）ことがあります（国税庁 タックスアンサー No.2100）。</p>' : '') + '</div>' +
      '<div class="card"><div class="row"><h2 style="margin:0">' + term('仕事の帳簿', '仕訳帳') + '</h2><label>月 <select id="j-month">' + months + '</select></label><span class="muted">' + view.length + '件 · 左右の合計 ' + U.fmtNum(sum) + '</span></div>' +
      '<p class="muted small">明細1件ごとに、自動で帳簿の1行（仕訳）を作っています。左（借方）はお金の使い道や増えた物、右（貸方）はお金の出どころです。家計の口座で払った仕事の経費は「事業主借」、仕事用の口座から私用に使った分は「事業主貸」になります。</p>' +
      '<div class="tbl"><table><thead><tr><th>No</th><th>日付</th><th>' + term('使い道', '借方') + '</th><th class="num">金額</th><th>' + term('出どころ', '貸方') + '</th><th class="num">金額</th><th>' + term('内容', '摘要') + '</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="muted">仕訳はまだありません</td></tr>') + '</tbody></table></div>' +
      '<p class="row" style="margin-top:10px"><button class="btn sec small" data-act="exp" data-kind="journalCsv">帳簿を CSV に保存</button><button class="btn sec small" data-go="export">会計ソフト用に書き出す</button></p></div>';
  };
  App.after.journal = function () { $('#j-month').onchange = (ev) => { App.filter.month = ev.target.value; App.render(); }; };
})();
