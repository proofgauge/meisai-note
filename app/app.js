/* 画面（1）: 状態・保存・はじめに・明細・家計簿・仕訳帳・口座とルール */
(function () {
  'use strict';
  const U = MN.util, C = MN.categories, KEY = 'meisai-note:v1';
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const e = U.esc, yen = U.fmtYen;
  const App = window.App = { state: null, tab: 'home', filter: { month: '', account: '', only: false, q: '', page: 0 }, review: null };
  // ---- 保存（このパソコンのブラウザの中だけ）
  let saveTimer = null;
  App.save = function () {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, MN.model.serialize(App.state)); $('#savestate').textContent = '自動保存 ' + new Date().toTimeString().slice(0, 5); } catch (err) { $('#savestate').textContent = '自動保存できませんでした（ファイルに保存してください）'; } }, 250);
  };
  App.toast = function (msg, ms) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms || 3200); };
  App.download = function (name, bytes, mime) {
    const blob = new Blob([bytes], { type: (mime || 'application/octet-stream') + (mime && /csv|json|text/.test(mime) ? '' : '') });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  App.modal = function (html) { $('#modal-body').innerHTML = html; $('#modal').hidden = false; };
  App.close = function () { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; };
  App.go = function (tab) { App.tab = tab; render(); window.scrollTo(0, 0); };
  App.changed = function (rerender) { App.save(); if (rerender !== false) render(); };
  App.acctName = (id) => { const a = App.state.accounts.find((x) => x.id === id); return a ? a.name : '（不明）'; };
  App.useBiz = () => App.state.settings.mode !== 'household';
  App.kakeiOptions = function (sel, dir) { return C.KAKEI.filter((k) => !dir || k.dir === dir || k.dir === 'both').map((k) => '<option value="' + k.id + '"' + (k.id === sel ? ' selected' : '') + '>' + e(k.name) + '</option>').join(''); };
  App.kamokuOptions = function (sel, dir) { const ks = C.KAMOKU.filter((k) => dir === 'in' ? k.kind === 'income' : k.kind === 'expense'); return '<option value="">—</option>' + ks.map((k) => '<option' + (k.name === sel ? ' selected' : '') + '>' + e(k.name) + '</option>').join(''); };
  App.accountOptions = function (sel, withNew) { return App.state.accounts.map((a) => '<option value="' + e(a.id) + '"' + (a.id === sel ? ' selected' : '') + '>' + e(a.name) + (a.use === 'business' ? '（事業）' : '') + '</option>').join('') + (withNew ? '<option value="__new">＋ 新しい口座・カード…</option>' : ''); };
  function header() {
    const st = App.state, s = MN.model.stats(st);
    $('#who').innerHTML = e(st.year) + '年のノート' + (st.demo ? ' <span class="tag auto">練習用（架空）</span>' : '') + ' · 明細 ' + s.count + '件';
    $$('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === App.tab); if (b.dataset.tab === 'txns') b.innerHTML = '明細' + (s.weak ? '<span class="badge" title="自動の分類に自信がない明細">' + s.weak + '</span>' : ''); });
    $('#tabs [data-tab="journal"]').style.display = App.useBiz() ? '' : 'none';
  }
  function render() { header(); const fn = App.screens[App.tab] || App.screens.home; $('#main').innerHTML = fn(); if (App.after[App.tab]) App.after[App.tab](); }
  App.render = render;
  App.screens = {}; App.after = {};
  // ---- はじめに
  App.screens.home = function () {
    const st = App.state, s = MN.model.stats(st);
    if (!s.count) return '<div class="card"><h2>明細ノートへようこそ</h2><p>銀行・カードの明細やレシートを入れるだけで、<b>家計簿</b>と、事業をしている人は<b>仕訳帳</b>まで自動でできます。手で打ち込む必要はありません。</p>' +
      '<ol class="steps"><li><b>取り込む</b>: 銀行・カードの CSV、明細の貼り付け、レシートや明細の写真（このパソコンの中で文字にします）。</li><li><b>確かめる</b>: 自動で分けた費目を見て、違うところだけ直します。直した店は覚えて、次から自動です。</li><li><b>使う</b>: 家計簿（月ごと）、仕訳帳、弥生・freee・マネーフォワードへの取り込み用ファイル、申告ノートへの医療費の引き渡し。</li></ol>' +
      '<h3>このノートの使い方を選んでください</h3><div class="row"><label>年 <input type="number" id="h-year" value="' + st.year + '" min="2000" max="2100" style="width:90px"></label>' +
      '<label><input type="radio" name="h-mode" value="household"' + (st.settings.mode === 'household' ? ' checked' : '') + '> 家計簿だけ</label><label><input type="radio" name="h-mode" value="both"' + (st.settings.mode !== 'household' ? ' checked' : '') + '> 家計簿と事業（個人事業・副業）</label></div>' +
      '<p class="row" style="margin-top:14px"><button class="btn" data-act="start">この内容で始める</button><button class="btn sec" data-act="demo">練習用の家族（架空）で見てみる</button><button class="btn ghost" data-act="open">保存したファイルを開く</button></p>' +
      '<p class="muted">データはこのパソコンのブラウザの中にだけ保存します。インターネットには何も送りません。マイナンバー・暗証番号・パスワード・カード番号・口座番号は、このノートには入れられません。</p></div>';
    const K = MN.ledger.kakeiSummary(st), T = K.totals;
    const B = App.useBiz() ? MN.ledger.businessTotals(st) : null;
    return '<div class="grid"><div class="card"><div class="muted">収入（' + st.year + '年）</div><div class="kpi">' + yen(T.income[0]) + '</div></div><div class="card"><div class="muted">家計の支出</div><div class="kpi">' + yen(T.consume[0]) + '</div><div class="muted small">税金・社会保険料 ' + yen(T.nonConsume[0]) + ' は別</div></div>' +
      (B ? '<div class="card"><div class="muted">事業の差引（収入−経費）</div><div class="kpi">' + yen(B.profit) + '</div><div class="muted small">収入 ' + yen(B.income) + ' / 経費 ' + yen(B.expense) + '</div></div>' : '') +
      '<div class="card"><div class="muted">確かめてほしい明細</div><div class="kpi">' + s.weak + '<small> 件</small></div><button class="btn small" data-act="showweak">見る</button></div></div>' +
      '<div class="card"><h2>次にやること</h2><ol class="steps">' + '<li>新しい明細を<button class="btn small sec" data-go="intake">取り込む</button>（CSV・貼り付け・写真）</li><li>' + (s.weak ? '自信のない分類 <b>' + s.weak + '件</b> を確かめる' : '分類はひととおり確かめ済みです') + '</li><li>月末・年末に<button class="btn small sec" data-go="export">書き出す</button>（家計簿・仕訳帳・会計ソフト・申告ノート）</li><li>ときどき「ファイルに保存」でバックアップ</li></ol>' +
      '<p class="muted">覚えた店のルール: ' + s.rules + '件（来年のノートにも引き継げます）</p></div>';
  };
  // ---- 明細
  function filtered() {
    const f = App.filter; const q = f.q.trim();
    return App.state.txns.filter((t) => (!f.month || +t.date.slice(5, 7) === +f.month) && (!f.account || t.accountId === f.account) && (!f.only || (!t.confirmed && t.auto && (t.auto.weak || t.auto.by === 'none'))) && (!q || t.desc.includes(q) || U.toHalf(t.desc).toUpperCase().includes(U.toHalf(q).toUpperCase())))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  function statusTag(t) {
    if (t.confirmed) return '<span class="tag ok">確認済み</span>';
    if (!t.auto || t.auto.by === 'none') return '<span class="tag auto">要確認</span>';
    if (t.auto.by === 'user') return '<span class="tag user">覚えた店</span>';
    return t.auto.weak ? '<span class="tag auto">自動（自信低）</span>' : '<span class="tag">自動</span>';
  }
  App.screens.txns = function () {
    const f = App.filter, rows = filtered(), per = 200, pages = Math.max(1, Math.ceil(rows.length / per)); if (f.page >= pages) f.page = 0;
    const view = rows.slice(f.page * per, f.page * per + per); const biz = App.useBiz();
    const tr = view.map((t) => '<tr data-id="' + e(t.id) + '" class="' + (t.dir === 'in' ? 'in ' : '') + (!t.confirmed ? 'unconf' : '') + '"><td>' + e(t.date.slice(5).replace('-', '/')) + '</td><td>' + e(U.kanaToFull(t.desc)) + (t.receipt ? ' <span class="tag" title="レシートの内容あり">レシート</span>' : '') + (t.medical ? ' <span class="tag" title="医療費（申告ノートへ渡せます）">医療費</span>' : '') + '</td><td class="small">' + e(App.acctName(t.accountId)) + '</td><td class="num amt">' + (t.dir === 'in' ? '+' : '') + U.fmtNum(t.amount) + '</td>' +
      '<td><select data-f="kakei">' + App.kakeiOptions(t.kakei, t.dir) + '</select></td>' + (biz ? '<td><input type="number" data-f="biz" min="0" max="100" step="5" value="' + (t.biz || 0) + '" title="事業の割合（%）。家事按分"></td><td><select data-f="kamoku"' + (t.kakei === 'transfer' ? ' disabled' : '') + '>' + App.kamokuOptions(t.biz > 0 ? t.kamoku : '', t.dir) + '</select></td>' : '') +
      '<td>' + statusTag(t) + '</td><td><button class="btn small ghost" data-act="detail" title="くわしく">…</button></td></tr>').join('');
    const months = '<option value="">全部の月</option>' + [...Array(12).keys()].map((i) => '<option value="' + (i + 1) + '"' + (+f.month === i + 1 ? ' selected' : '') + '>' + (i + 1) + '月</option>').join('');
    return '<div class="card"><div class="row"><select id="t-month">' + months + '</select><select id="t-acct"><option value="">全部の口座</option>' + App.accountOptions(f.account) + '</select><label><input type="checkbox" id="t-only"' + (f.only ? ' checked' : '') + '> 確かめてほしい明細だけ</label><input id="t-q" placeholder="店の名前でさがす" value="' + e(f.q) + '"><span class="muted">' + rows.length + '件</span></div>' +
      '<p class="muted small">費目を直すと、その店を覚えて、まだ確かめていない同じ店の明細にも当てます。' + (biz ? '「事業%」は家事按分の割合で、事業の部分だけが経費になります（割合はご自身で決めます）。' : '') + '</p>' +
      '<div class="row"><button class="btn small sec" data-act="confirmview">表示中の明細をまとめて「確認済み」にする</button><button class="btn small ghost" data-act="addmanual">＋ 1件手で入れる</button></div></div>' +
      '<div class="tbl"><table><thead><tr><th>日付</th><th>内容</th><th>口座</th><th class="num">金額</th><th>家計簿</th>' + (biz ? '<th>事業%</th><th>勘定科目</th>' : '') + '<th>状態</th><th></th></tr></thead><tbody>' + (tr || '<tr><td colspan="9" class="muted">明細がありません。「取り込む」から入れてください。</td></tr>') + '</tbody></table></div>' +
      (pages > 1 ? '<p class="row">' + [...Array(pages).keys()].map((p) => '<button class="btn small ' + (p === f.page ? '' : 'ghost') + '" data-page="' + p + '">' + (p + 1) + '</button>').join('') + '</p>' : '');
  };
  App.after.txns = function () {
    $('#t-month').onchange = (ev) => { App.filter.month = ev.target.value; App.filter.page = 0; render(); };
    $('#t-acct').onchange = (ev) => { App.filter.account = ev.target.value; App.filter.page = 0; render(); };
    $('#t-only').onchange = (ev) => { App.filter.only = ev.target.checked; App.filter.page = 0; render(); };
    $('#t-q').onchange = (ev) => { App.filter.q = ev.target.value; App.filter.page = 0; render(); };
    $$('#main tr[data-id] [data-f]').forEach((el) => { el.onchange = () => editField(el.closest('tr').dataset.id, el.dataset.f, el.value); });
  };
  function editField(id, f, v) {
    const st = App.state, t = st.txns.find((x) => x.id === id); if (!t) return;
    if (f === 'kakei') { t.kakei = v; if (v === 'transfer') { t.kamoku = null; t.biz = 0; } if (v === 'business') { t.biz = 100; if (!t.kamoku) t.kamoku = '雑費'; } if (v === 'bizincome') { t.biz = 100; t.kamoku = t.kamoku || '売上高'; } if (v === 'medical' && !t.medical) t.medical = { kind: /薬|ドラッグ/.test(t.desc) ? 'drug' : 'treat' }; }
    if (f === 'biz') { t.biz = Math.max(0, Math.min(100, Math.round(+v || 0))); if (t.biz > 0 && !t.kamoku) t.kamoku = t.dir === 'in' ? '売上高' : '雑費'; }
    if (f === 'kamoku') { t.kamoku = v || null; if (v && !(t.biz > 0)) t.biz = 100; }
    const r = MN.classify.learn(st, t);
    App.toast('「' + (r.rule ? r.rule.key : t.desc) + '」を覚えました' + (r.updated ? '。同じ店の ' + r.updated + ' 件にも当てました' : ''));
    App.changed();
  }
  App.detail = function (id) {
    const st = App.state, t = st.txns.find((x) => x.id === id); if (!t) return;
    const items = t.receipt && t.receipt.items && t.receipt.items.length ? '<h3>レシートの品目</h3><table><tbody>' + t.receipt.items.map((x) => '<tr><td>' + e(x.name) + (x.reduced ? ' <span class="tag">軽減8%</span>' : '') + (x.medicine ? ' <span class="tag">医薬品</span>' : '') + '</td><td class="num">' + U.fmtNum(x.amount) + '</td></tr>').join('') + '</tbody></table>' : '';
    const tax = st.settings.taxMode === 'taxable' ? '<label>消費税率 <select id="d-tax"><option value="">自動</option><option value="10"' + (t.taxRate === 10 ? ' selected' : '') + '>10%</option><option value="8"' + (t.taxRate === 8 ? ' selected' : '') + '>8%（軽減）</option><option value="0"' + (t.taxRate === 0 ? ' selected' : '') + '>対象外・非課税</option></select></label>' : '';
    App.modal('<h2>' + e(t.date) + ' ' + e(t.desc) + ' ' + yen(t.amount) + '</h2><p class="muted">' + e(App.acctName(t.accountId)) + ' · ' + (t.dir === 'in' ? '入金' : '支払い') + (t.receipt && t.receipt.invoice ? ' · インボイスの登録番号あり' : '') + (t.receiptDesc ? ' · レシート: ' + e(t.receiptDesc) : '') + '</p>' +
      '<div class="rc" style="grid-template-columns:1fr"><div class="f"><label>メモ<input id="d-memo" value="' + e(t.memo || '') + '" maxlength="100"></label>' +
      (t.kakei === 'transfer' ? '<label>振替の相手<select id="d-to"><option value="">（わからない）</option>' + App.accountOptions(t.toAccountId) + '</select></label>' : '') +
      '<label>医療費<select id="d-med"><option value="">医療費ではない</option><option value="treat"' + (t.medical && t.medical.kind === 'treat' ? ' selected' : '') + '>診療・治療</option><option value="drug"' + (t.medical && t.medical.kind === 'drug' ? ' selected' : '') + '>医薬品</option><option value="care"' + (t.medical && t.medical.kind === 'care' ? ' selected' : '') + '>介護保険サービス</option><option value="other"' + (t.medical && t.medical.kind === 'other' ? ' selected' : '') + '>その他（通院の交通費など）</option></select></label>' +
      '<label>医療費の額（医薬品だけの額など）<input id="d-medamt" type="number" min="0" value="' + (t.medical && t.medical.amount || '') + '" placeholder="' + t.amount + '"></label><label>医療を受けた人（呼び名）<input id="d-pat" maxlength="30" value="' + e(t.medical && t.medical.patient || '') + '" placeholder="例: 母"></label>' + tax + '</div></div>' + items +
      '<p class="row"><button class="btn" data-act="detailsave" data-id="' + e(t.id) + '">保存</button><button class="btn danger" data-act="deltxn" data-id="' + e(t.id) + '">この明細を消す</button><button class="btn ghost" data-act="close">閉じる</button></p>');
  };
  App.detailSave = function (id) {
    const t = App.state.txns.find((x) => x.id === id); if (!t) return;
    const memo = $('#d-memo').value.trim(), pat = $('#d-pat').value.trim();
    for (const v of [memo, pat]) { const c = MN.guard.checkText(v); if (!c.ok) { App.toast(c.reason, 5000); return; } }
    t.memo = memo || undefined;
    if ($('#d-to')) t.toAccountId = $('#d-to').value || undefined;
    const mk = $('#d-med').value; t.medical = mk ? { kind: mk, amount: +$('#d-medamt').value || undefined, patient: pat || undefined } : undefined;
    if ($('#d-tax')) t.taxRate = $('#d-tax').value === '' ? undefined : +$('#d-tax').value;
    App.close(); App.changed();
  };
  // ---- 家計簿
  App.screens.kakei = function () {
    const st = App.state, S = MN.ledger.kakeiSummary(st), m = [...Array(12).keys()].map((i) => i + 1);
    const row = (name, arr, cls, group) => '<tr class="' + (cls || '') + '"><td>' + e(name) + (group ? '<div class="muted small">' + e(group) + '</div>' : '') + '</td>' + m.map((i) => '<td class="num">' + (arr[i] ? U.fmtNum(arr[i]) : '') + '</td>').join('') + '<td class="num"><b>' + U.fmtNum(arr[0]) + '</b></td></tr>';
    const K = C.KAKEI.filter((k) => k.id !== 'transfer');
    const inc = K.filter((k) => k.dir === 'in' && S.grid[k.id][0]).map((k) => row(k.name, S.grid[k.id], '', k.group)).join('');
    const out = K.filter((k) => k.dir === 'out' && !['tax', 'social_ins', 'insurance', 'business'].includes(k.id) && S.grid[k.id][0]).map((k) => row(k.name, S.grid[k.id], '', k.group)).join('') + (S.grid.unclassified[0] ? row('未分類', S.grid.unclassified) : '');
    const non = ['tax', 'social_ins', 'insurance'].filter((id) => S.grid[id][0]).map((id) => { const k = C.kakeiById(id); return row(k.name, S.grid[id], '', k.group); }).join('');
    const max = Math.max(1, ...m.map((i) => S.totals.consume[i]));
    const bars = '<table class="bars"><tbody>' + m.map((i) => '<tr><td style="width:46px">' + i + '月</td><td><div class="bar" style="width:' + (100 * S.totals.consume[i] / max).toFixed(1) + '%"></div></td><td class="num" style="width:110px">' + yen(S.totals.consume[i]) + '</td></tr>').join('') + '</tbody></table>';
    const bal = m.map((i) => S.totals.income[i] - S.totals.consume[i] - S.totals.nonConsume[i] - S.totals.insurance[i] - S.totals.business[i]); bal.unshift(bal.reduce((a, b) => a + b, 0));
    return '<div class="card"><h2>' + st.year + '年の家計簿</h2><p class="muted">費目は総務省「家計調査」の分類に合わせています。口座間の移動とカードの支払い（振替）は数えません。事業の分は「事業用」として家計の外に分けます。</p>' +
      '<div class="tbl"><table><thead><tr><th>費目</th>' + m.map((i) => '<th class="num">' + i + '月</th>').join('') + '<th class="num">合計</th></tr></thead><tbody>' +
      '<tr><th colspan="14">収入</th></tr>' + inc + row('収入の合計', S.totals.income, 'tot') + '<tr><th colspan="14">家計の支出</th></tr>' + out + row('家計の支出の合計', S.totals.consume, 'tot') +
      (non ? '<tr><th colspan="14">税金・社会保険料・保険</th></tr>' + non : '') + (S.totals.business[0] ? row('事業用（家計の外）', S.totals.business, '', '仕訳帳で経費として扱う分') : '') + row('差し引き（収入 − 支出の全部）', bal, 'tot') + '</tbody></table></div>' +
      '<p class="row" style="margin-top:10px"><button class="btn sec small" data-act="exp" data-kind="kakeiCsv">CSV に書き出す</button><button class="btn ghost small" data-act="print">印刷する</button></p></div>' +
      '<div class="card"><h2>月ごとの家計の支出</h2>' + bars + '</div>';
  };
  // ---- 仕訳帳
  App.screens.journal = function () {
    const st = App.state, J = MN.ledger.allJournal(st), B = MN.ledger.businessTotals(st); const f = App.filter;
    const view = J.filter((j) => !f.month || +j.date.slice(5, 7) === +f.month);
    const sum = view.reduce((a, j) => a + j.amount, 0);
    const months = '<option value="">全部の月</option>' + [...Array(12).keys()].map((i) => '<option value="' + (i + 1) + '"' + (+f.month === i + 1 ? ' selected' : '') + '>' + (i + 1) + '月</option>').join('');
    const rows = view.slice(0, 600).map((j) => '<tr><td>' + j.no + '</td><td>' + e(j.date) + '</td><td>' + e(j.dr) + (j.drSub ? '<div class="muted small">' + e(j.drSub) + '</div>' : '') + '</td><td class="num">' + U.fmtNum(j.amount) + '</td><td>' + e(j.cr) + (j.crSub ? '<div class="muted small">' + e(j.crSub) + '</div>' : '') + '</td><td class="num">' + U.fmtNum(j.amount) + '</td><td>' + e(j.memo) + (j.partial ? ' <span class="tag">家事按分</span>' : '') + '</td></tr>').join('');
    const brow = B.rows.filter((r) => r.amount).map((r) => '<tr><td>' + e(r.name) + '</td><td class="muted small">' + e(r.line) + '</td><td class="num">' + U.fmtNum(r.amount) + '</td></tr>').join('');
    return '<div class="card"><h2>事業の科目別の合計（' + st.year + '年）</h2><p class="muted">青色申告決算書・収支内訳書の経費の欄に写す数字の下書きです。</p><table><thead><tr><th>科目</th><th>決算書の欄</th><th class="num">金額</th></tr></thead><tbody>' + (brow || '<tr><td colspan="3" class="muted">事業の明細はまだありません</td></tr>') +
      '<tr><th>収入の合計</th><th></th><th class="num">' + U.fmtNum(B.income) + '</th></tr><tr><th>経費の合計</th><th></th><th class="num">' + U.fmtNum(B.expense) + '</th></tr><tr><th>差引</th><th></th><th class="num">' + U.fmtNum(B.profit) + '</th></tr></tbody></table>' +
      (B.big.length ? '<p class="warn">10万円以上の事業の支出が ' + B.big.length + ' 件あります（' + B.big.map((b) => e(b.date + ' ' + b.desc)).join('、') + '）。取得価額が10万円以上の物は、減価償却資産として固定資産台帳で扱うことがあります（国税庁 タックスアンサー No.2100「減価償却のあらまし」）。</p>' : '') + '</div>' +
      '<div class="card"><div class="row"><h2 style="margin:0">仕訳帳</h2><select id="j-month">' + months + '</select><span class="muted">' + view.length + '件 · 借方合計 ' + U.fmtNum(sum) + ' ＝ 貸方合計 ' + U.fmtNum(sum) + '</span></div>' +
      '<p class="muted small">1件の明細から、借方・貸方の仕訳を自動で作っています。家計の口座・カードで払った事業の経費は「事業主借」、事業用の口座から私用に使った分は「事業主貸」です。</p>' +
      '<div class="tbl"><table><thead><tr><th>No</th><th>日付</th><th>借方</th><th class="num">金額</th><th>貸方</th><th class="num">金額</th><th>摘要</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="muted">仕訳はまだありません</td></tr>') + '</tbody></table></div>' +
      '<p class="row" style="margin-top:10px"><button class="btn sec small" data-act="exp" data-kind="journalCsv">仕訳帳を CSV に</button><button class="btn sec small" data-go="export">会計ソフト用に書き出す</button></p></div>';
  };
  App.after.journal = function () { $('#j-month').onchange = (ev) => { App.filter.month = ev.target.value; render(); }; };
  // ---- 口座・ルール
  App.screens.settings = function () {
    const st = App.state, used = new Set(st.txns.map((t) => t.accountId));
    const accts = st.accounts.map((a) => '<tr data-aid="' + e(a.id) + '"><td><input data-a="name" value="' + e(a.name) + '" maxlength="30"></td><td><select data-a="kind">' + Object.entries(MN.model.KINDS).map(([k, v]) => '<option value="' + k + '"' + (a.kind === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></td><td><select data-a="use"><option value="household"' + (a.use !== 'business' ? ' selected' : '') + '>家計</option><option value="business"' + (a.use === 'business' ? ' selected' : '') + '>事業用</option></select></td><td class="num">' + st.txns.filter((t) => t.accountId === a.id).length + '件</td><td>' + (used.has(a.id) ? '' : '<button class="btn small danger" data-act="delacct">消す</button>') + '</td></tr>').join('');
    const alloc = st.settings.allocation || {};
    const allocRows = ['地代家賃', '水道光熱費', '通信費', '車両費', '旅費交通費', '租税公課', '損害保険料', '消耗品費'].map((k) => '<label class="pill">' + e(k) + ' <input type="number" min="0" max="100" step="5" data-alloc="' + e(k) + '" value="' + (alloc[k] != null ? alloc[k] : '') + '" placeholder="—" style="width:70px">%</label>').join(' ');
    const rules = (st.rules || []).slice().sort((a, b) => (b.hits || 0) - (a.hits || 0)).map((r) => '<tr data-rid="' + e(r.id) + '"><td>' + e(r.key) + '<div class="muted small">' + e(r.label || '') + '</div></td><td>' + (r.dir === 'in' ? '入金' : '支払い') + '</td><td>' + e(C.kakeiName(r.kakei)) + '</td><td>' + (r.biz ? r.biz + '%' : '') + '</td><td>' + e(r.biz ? r.kamoku || '' : '') + '</td><td class="num">' + (r.hits || 0) + '</td><td><button class="btn small danger" data-act="delrule">消す</button></td></tr>').join('');
    return '<div class="card"><h2>口座・カード・財布</h2><p class="muted">口座番号・カード番号は入れません。呼び名だけで区別します（例: みどり銀行 普通、仕事用カード）。「事業用」にした口座の明細は、事業の取引として仕訳します。</p><div class="tbl"><table><thead><tr><th>呼び名</th><th>種類</th><th>使い道</th><th class="num">明細</th><th></th></tr></thead><tbody>' + accts + '</tbody></table></div><p class="row" style="margin-top:8px"><button class="btn small sec" data-act="addacct">＋ 口座・カードを足す</button></p></div>' +
      '<div class="card"><h2>このノートの使い方</h2><div class="row"><label><input type="radio" name="s-mode" value="household"' + (st.settings.mode === 'household' ? ' checked' : '') + '> 家計簿だけ</label><label><input type="radio" name="s-mode" value="both"' + (st.settings.mode !== 'household' ? ' checked' : '') + '> 家計簿と事業</label></div></div>' +
      (App.useBiz() ? '<div class="card"><h2>家事按分の割合（家計の口座・カードで払ったとき）</h2><p class="muted">自宅と仕事の両方に使う費用は、仕事に使った分だけが経費になります。割合に決まった数字はなく、床面積・使用時間・走行距離など、説明できる根拠でご自身が決めます（国税庁 タックスアンサー No.2210・所得税基本通達45-2）。空欄なら按分しません。</p><div class="row">' + allocRows + '</div><p><button class="btn small" data-act="savealloc">割合を保存して、まだ確かめていない明細に当てる</button></p></div>' : '') +
      '<div class="card"><h2>覚えた店のルール（' + (st.rules || []).length + '件）</h2><p class="muted">明細で費目を直すと、ここに増えます。来年のノートにも引き継ぎます。</p><div class="tbl" style="max-height:40vh"><table><thead><tr><th>店（そろえた名前）</th><th>向き</th><th>家計簿</th><th>事業%</th><th>科目</th><th class="num">回数</th><th></th></tr></thead><tbody>' + (rules || '<tr><td colspan="7" class="muted">まだありません</td></tr>') + '</tbody></table></div>' +
      '<p class="row" style="margin-top:8px"><button class="btn small sec" data-act="exprules">ルールだけ書き出す</button><button class="btn small ghost" data-act="imprules">ルールを読み込む</button></p></div>' +
      '<div class="card"><h2>年が変わったら</h2><p>口座・覚えたルール・按分の割合を引き継いだ、<b>' + (st.year + 1) + '年のノート</b>を作ります。今年のノートはファイルに保存して取っておいてください。</p><p class="row"><button class="btn" data-act="nextyear">' + (st.year + 1) + '年のノートを作る</button><button class="btn danger" data-act="reset">このパソコンの記録を消す</button></p></div>';
  };
  App.after.settings = function () {
    $$('#main tr[data-aid] [data-a]').forEach((el) => { el.onchange = () => { const a = App.state.accounts.find((x) => x.id === el.closest('tr').dataset.aid); const v = el.value; if (el.dataset.a === 'name') { const c = MN.guard.checkText(v); if (!c.ok) { App.toast(c.reason, 5000); el.value = a.name; return; } a.name = v.slice(0, 30) || a.name; } else a[el.dataset.a] = v; if (el.dataset.a === 'use') MN.classify.reclassifyAll(App.state); App.changed(); }; });
    $$('input[name="s-mode"]').forEach((el) => { el.onchange = () => { App.state.settings.mode = el.value; MN.classify.reclassifyAll(App.state); App.changed(); }; });
  };
  window.addEventListener('DOMContentLoaded', () => {
    let st = null;
    try { const raw = localStorage.getItem(KEY); if (raw) st = MN.model.load(raw); } catch (err) { st = null; }
    App.state = st || MN.model.create(new Date().getFullYear());
    App.bind(); render();
  });
})();
