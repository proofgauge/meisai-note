/* 画面（4）: 手引き（ガイド）。簡潔版／詳しい版の切り替え・検索・印刷・「この画面の読み方」。中身は src/guide.js。通信はしません。 */
(function () {
  'use strict';
  const App = window.App, U = MN.util, G = MN.guide, $ = App.$, $$ = App.$$;
  const e = U.esc;
  const fmt = (s) => e(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/【要確認】/g, '<span class="tag auto">要確認</span>');
  const mode = () => (App.ui.guideMode === 'long' ? 'long' : 'short');
  const MODE_NAME = { short: '簡潔版', long: '詳しい版' };
  App.guideView = { g: null, step: null, q: '', from: 'home', showBiz: false };
  const biz = () => App.useBiz() || App.guideView.showBiz;
  const version = () => { const m = ($('.foot') || { textContent: '' }).textContent.match(/v[\d.]+/); return m ? m[0] : ''; };

  App.openGuide = function (g, step, from) {
    const v = App.guideView;
    v.g = g || null; v.step = step && step !== 'all' ? step : null; v.q = '';
    if (from) v.from = from; else if (App.tab !== 'guide') v.from = App.tab;
    if (g && G.find(g) && G.find(g).g.biz) v.showBiz = true;
    App.go('guide');
  };

  // 手引きを開いているあいだ、ページの一番上（いつも見える所）に「簡潔版／詳しい版」と「元の画面にもどる」を出す
  App.guideBar = function () {
    const on = App.tab === 'guide', hs = $('#hseg'), bk = $('#gbackbtn'); if (!hs || !bk) return;
    hs.hidden = !on; bk.hidden = !(on && App.guideView.from && App.guideView.from !== 'guide');
    bk.textContent = '← 元の画面へ'; bk.title = '「' + (G.SCREEN_NAMES[App.guideView.from] || '') + '」の画面にもどります'; document.body.classList.toggle('inguide', on);
    $$('#hseg button').forEach((x) => { const p = x.dataset.m === mode(); x.classList.toggle('on', p); x.setAttribute('aria-pressed', String(p)); });
  };
  // ---- 部品
  function seg() {
    const m = mode();
    return '<div class="seg" role="group" aria-label="手引きの詳しさ">' +
      '<button data-act="gmode" data-m="short" aria-pressed="' + (m === 'short') + '"' + (m === 'short' ? ' class="on"' : '') + '><b>簡潔版</b><small>要点だけ</small></button>' +
      '<button data-act="gmode" data-m="long" aria-pressed="' + (m === 'long') + '"' + (m === 'long' ? ' class="on"' : '') + '><b>詳しい版</b><small>順を追って</small></button></div>';
  }
  function table(tb) {
    return '<div class="gtable"><p class="gtt"><b>' + e(tb.title || '') + '</b></p><div class="tbl scroll"><table><thead><tr>' + tb.head.map((h) => '<th>' + e(h) + '</th>').join('') + '</tr></thead><tbody>' +
      tb.rows.map((r) => '<tr>' + r.map((c, i) => (i === 0 ? '<th scope="row">' : '<td>') + fmt(c) + (i === 0 ? '</th>' : '</td>')).join('') + '</tr>').join('') + '</tbody></table></div></div>';
  }
  function accounts(m) {
    return G.ACCOUNT_GROUPS.map((gr) => {
      const rows = G.ACCOUNTS.filter((a) => a.g === gr.g);
      return '<div class="gtable"><p class="gtt"><b>' + e(gr.t) + '</b></p><div class="tbl scroll"><table><thead><tr><th>科目</th><th>どんなお金か</th>' + (m === 'long' ? '<th>例</th><th>気をつけること</th>' : '') + '</tr></thead><tbody>' +
        rows.map((a) => '<tr><th scope="row">' + e(a.n) + '</th><td>' + e(a.p) + '</td>' + (m === 'long' ? '<td>' + e(a.ex) + '</td><td>' + e(a.note || '―') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div></div>';
    }).join('');
  }
  function examples(list) {
    return '<div class="gtable"><p class="gtt"><b>例で見てみましょう（左＝使い道・借方／右＝出どころ・貸方）</b></p><div class="tbl scroll"><table><thead><tr><th>出来事</th><th>左（使い道）</th><th>右（出どころ）</th></tr></thead><tbody>' +
      list.map((x) => '<tr><th scope="row">' + e(x.t) + '</th><td>' + e(x.l) + '</td><td>' + e(x.r) + '</td></tr>').join('') + '</tbody></table></div></div>';
  }
  function stepHtml(g, s, i) {
    const m = mode(), L = s.long;
    let h = '<section class="gstep card" id="gs-' + g.id + '-' + s.id + '" data-step="' + s.id + '" tabindex="-1" aria-labelledby="gh-' + g.id + '-' + s.id + '">' +
      '<h3 id="gh-' + g.id + '-' + s.id + '"><span class="gnum" aria-hidden="true">' + (i + 1) + '</span>' + e(s.title) + '</h3>';
    if (m === 'short') {
      h += '<ul class="gshort">' + s.short.map((x) => '<li>' + fmt(x) + '</li>').join('') + '</ul>';
      (s.tables || []).forEach((tb) => { h += table(tb); });
      if (s.accounts) h += accounts('short');
      h += '<p class="noprint gmore"><button class="btn sec" data-act="gmode" data-m="long" data-s="' + s.id + '">くわしく読む（詳しい版へ）</button></p>';
    } else {
      h += '<div class="gsum"><p class="gl">ひとことで</p><ul>' + s.short.map((x) => '<li>' + fmt(x) + '</li>').join('') + '</ul></div>';
      h += '<div class="glong">' + L.body.map((p) => '<p>' + fmt(p) + '</p>').join('') + '</div>';
      if (L.examples) h += examples(L.examples);
      (s.tables || []).forEach((tb) => { h += table(tb); });
      if (s.accounts) h += accounts('long');
      if (L.terms && L.terms.length) h += '<div class="gbox gterms"><p class="gl">言葉の意味</p><dl>' + L.terms.map((t) => '<dt>' + e(t[0]) + '</dt><dd>' + e(t[1]) + '</dd>').join('') + '</dl></div>';
      if (L.mistakes && L.mistakes.length) h += '<div class="gbox gmis"><p class="gl">よくある間違い</p><ul>' + L.mistakes.map((x) => '<li>' + fmt(x) + '</li>').join('') + '</ul></div>';
      if (L.iff && L.iff.length) h += '<div class="gbox giff"><p class="gl">こんなときは</p>' + L.iff.map((q) => '<p><b>' + fmt(q[0]) + '</b><br>' + fmt(q[1]) + '</p>').join('') + '</div>';
      h += '<p class="noprint gmore"><button class="btn sec" data-act="gmode" data-m="short" data-s="' + s.id + '">要点だけにする（簡潔版へ）</button></p>';
    }
    (s.to || []).forEach((t) => { h += '<p class="noprint gto"><button class="btn" data-act="gopen" data-g="' + t[0] + '" data-s="' + t[1] + '">' + e(t[2]) + ' →</button></p>'; });
    return h + '</section>';
  }
  function sources(gid) {
    const list = G.sourcesOf(gid);
    if (!list.length) return '';
    return '<div class="card gsrc"><h3>もとにした資料（国や各社の公式の案内）</h3><ul>' + list.map((s) => '<li>' + e(s.t) + '<br><span class="url">' + e(s.u) + '</span></li>').join('') + '</ul><p class="muted small">このノートは通信しないので、リンクにはしていません。アドレスは、ブラウザに写して開いてください。</p></div>';
  }
  const disc = () => '<p class="gdisc muted small">' + e(G.DISCLAIMER) + '</p>';
  function glossary() {
    const m = mode();
    const list = G.GLOSSARY.slice().sort((a, b) => a.y.localeCompare(b.y, 'ja'));
    return '<div class="card"><h2>用語集（' + list.length + '語）</h2><p class="muted">' + (m === 'short' ? '言葉ごとに、1行の説明です。' : '1行の説明と、もう少し詳しい説明です。') + '　あいうえお順です。</p><dl class="gloss">' +
      list.map((x) => '<dt id="gt-' + e(x.t) + '">' + e(x.t) + '<span class="yomi">（' + e(x.y) + '）</span></dt><dd>' + fmt(x.d) + (m === 'long' ? '<br><span class="more">' + fmt(x.m) + '</span>' : '') + '</dd>').join('') + '</dl></div>' + disc();
  }
  function guideView(g) {
    const m = mode();
    let h = '<div class="card ghead"><h2>' + e(g.title) + '</h2><p class="lead">' + e(g.lead) + '</p>' +
      '<nav class="gtoc noprint" aria-label="この手引きの目次"><p class="gl">目次（押すとそこへ進みます）</p><ol>' + g.steps.map((s) => '<li><button class="linkbtn" data-act="gjump" data-s="' + s.id + '">' + e(s.title) + '</button></li>').join('') + '</ol></nav></div>';
    h += g.steps.map((s, i) => stepHtml(g, s, i)).join('') + sources(g.id) + disc();
    return h;
  }
  function results(q) {
    const r = G.search(q), all = r.steps.length + r.terms.length + r.accounts.length;
    let h = '<div class="card"><h2>「' + e(q) + '」の探した結果（' + all + '件）</h2>';
    if (!all) return h + '<p>見つかりませんでした。ひらがなや、短い言葉（例: 家事按分、保存、白色）でも探してみてください。</p><p class="muted">言葉の意味は<button class="linkbtn" data-act="gopen" data-g="glossary">用語集</button>で、一覧で見られます。</p></div>';
    if (r.terms.length) h += '<h3>用語集</h3><dl class="gloss">' + r.terms.slice(0, 8).map((x) => '<dt>' + e(x.t) + '<span class="yomi">（' + e(x.y) + '）</span></dt><dd>' + fmt(x.d) + (mode() === 'long' ? '<br><span class="more">' + fmt(x.m) + '</span>' : '') + '</dd>').join('') + '</dl>';
    if (r.accounts.length) h += '<h3>勘定科目（' + r.accounts.length + '件）</h3><ul class="gres">' + r.accounts.slice(0, 8).map((a) => '<li><b>' + e(a.n) + '</b>　' + e(a.p) + '　<span class="muted">例: ' + e(a.ex) + '</span></li>').join('') + '</ul><p class="muted small">科目の表は、<button class="linkbtn" data-act="gopen" data-g="boki" data-s="kamoku">帳簿の基本 → 勘定科目の選び方</button>にあります。</p>';
    if (r.steps.length) h += '<h3>手引きの中</h3><ul class="gres">' + r.steps.slice(0, 10).map((x) => '<li><button class="linkbtn" data-act="gopen" data-g="' + x.g.id + '" data-s="' + x.s.id + '"><b>' + e(x.g.title) + ' → ' + e(x.s.title) + '</b></button><br><span class="muted">' + e(x.snip) + '</span></li>').join('') + '</ul>';
    return h + '</div>';
  }
  function list() {
    const m = mode(), showBiz = biz();
    let h = '<div class="glist">' + G.GUIDES.filter((g) => showBiz || !g.biz).map((g) =>
      '<button class="gcardbtn" data-act="gopen" data-g="' + g.id + '"><span class="gnum" aria-hidden="true">' + g.icon + '</span><span><b>' + e(g.title) + '</b><span>' + e(g.lead) + ' <small>（' + g.steps.length + ' ステップ）</small></span></span></button>').join('') +
      '<button class="gcardbtn" data-act="gopen" data-g="glossary"><span class="gnum" aria-hidden="true">6</span><span><b>用語集（言葉の意味）</b><span>分からない言葉を、1行で説明します。 <small>（' + G.GLOSSARY.length + ' 語）</small></span></span></button></div>';
    if (!showBiz) h += '<div class="card"><p class="muted">いまは「家計だけ」で使っているので、個人事業の手引き（帳簿の基本・白色と青色・会計ソフト）は隠してあります。</p><p><button class="btn sec" data-act="gbiz">個人事業の手引きも見る</button></p></div>';
    return h + disc();
  }
  function body() {
    const v = App.guideView;
    if (v.q.trim()) return results(v.q);
    if (v.g === 'glossary') return glossary();
    const f = v.g && G.find(v.g);
    if (f) return guideView(f.g);
    return list();
  }

  App.screens.guide = function () {
    const v = App.guideView, f = v.g && G.find(v.g);
    const title = v.g === 'glossary' ? '用語集' : f ? f.g.title : '';
    return '<div class="card gtools noprint"><div class="row gtop"><h2 class="gh">手引き</h2>' + (v.g ? '<button class="btn sec" data-act="gall">手引きの一覧</button><button class="btn sec" data-act="gprint">印刷する（' + MODE_NAME[mode()] + '）</button>' : '') + '</div>' +
      (v.g ? '<p class="muted small">「簡潔版」と「詳しい版」の切り替えは、画面の右上にあります（選んだほうは次回も覚えています）。</p>' : seg()) +
      '<div class="gsearch"><label for="g-q"><b>言葉で探す</b></label><div class="row"><input id="g-q" type="search" autocomplete="off" placeholder="例: 家事按分　かじあんぶん　保存期間" value="' + e(v.q) + '"><button class="btn sec" data-act="gclear">消す</button></div></div>' +
      '</div>' +
      '<p class="printonly">明細ノート ' + e(version()) + ' ／ 手引き' + (title ? '「' + e(title) + '」' : '') + '（' + MODE_NAME[mode()] + '）</p>' +
      '<div id="g-body" class="gbody" aria-live="polite">' + body() + '</div>';
  };
  function focusStep() {
    const v = App.guideView;
    if (!v.step || !v.g) return;
    const el = document.getElementById('gs-' + v.g + '-' + v.step);
    if (!el) return;
    $$('.gstep.hl').forEach((x) => x.classList.remove('hl'));
    el.classList.add('hl');
    setTimeout(() => { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); }, 0);
  }
  App.after.guide = function () {
    const q = $('#g-q');
    if (q) q.addEventListener('input', () => { App.guideView.q = q.value; const b = $('#g-body'); if (b) b.innerHTML = body(); });
    focusStep();
  };

  // 「この画面の読み方」は、画面の名前の手引きへ。
  App.screenHelp = function () {
    const tab = App.tab, to = G.SCREEN_HELP[tab] || G.SCREEN_HELP.home;
    App.openGuide(to[0], to[1], tab === 'guide' ? App.guideView.from : tab);
  };
  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest && ev.target.closest('[data-tab="guide"]');
    if (tab) { const v = App.guideView; v.g = null; v.step = null; v.q = ''; v.from = App.tab !== 'guide' ? App.tab : v.from; }
  }, true);
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest && ev.target.closest('[data-act]'); if (!t || t.disabled) return;
    const v = App.guideView, act = t.dataset.act;
    switch (act) {
      case 'screenhelp': App.screenHelp(); break;
      case 'gopen': App.openGuide(t.dataset.g, t.dataset.s); break;
      case 'gmode': { App.setUi('guideMode', t.dataset.m === 'long' ? 'long' : 'short'); if (t.dataset.s) v.step = t.dataset.s; App.render(); App.toast(MODE_NAME[mode()] + 'にしました（次回も覚えています）', 2500); break; }
      case 'gjump': { v.step = t.dataset.s; focusStep(); break; }
      case 'gback': App.go(v.from && v.from !== 'guide' ? v.from : 'home'); break;
      case 'gall': v.g = null; v.step = null; v.q = ''; App.render(); window.scrollTo(0, 0); break;
      case 'gclear': v.q = ''; App.render(); { const q = $('#g-q'); if (q) q.focus(); } break;
      case 'gbiz': v.showBiz = true; App.render(); break;
      case 'gprint': window.print(); break;
      default: break;
    }
  });
})();
