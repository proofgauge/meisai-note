/* 画面（2）: 入れる（1つの入口）・読み取りの確認・書き出す・設定（番号を伏せる・データを守る） */
(function () {
  'use strict';
  const App = window.App, U = MN.util, C = MN.categories, G = MN.guard, $ = App.$, $$ = App.$$;
  const e = U.esc, yen = U.fmtYen, term = (a, b) => App.term(a, b);
  // ---- 入れる
  App.screens.intake = function () {
    const st = App.state;
    const batches = st.batches.slice(-6).reverse().map((b) => '<tr><td>' + e(b.at.replace('T', ' ')) + '</td><td>' + e(b.label || b.source) + '</td><td class="num">' + b.count + '件</td><td><button class="btn small ghost" data-act="undobatch" data-bid="' + e(b.id) + '">この取り込みを取り消す</button></td></tr>').join('');
    return '<div class="card"><h2>明細を入れる</h2>' +
      '<div class="drop" id="drop" tabindex="0" role="button" aria-label="ファイルを選ぶ。ここにドラッグしても入れられます" data-act="pickany"><div class="dropicon" aria-hidden="true">📄</div><b>ここにファイルをドラッグするか、<br>下のボタンを押して選んでください</b>' +
      '<span class="muted">銀行・カードの明細（CSV）、レシートの読み取り結果、保存したノート、どれでも同じ場所で大丈夫です。種類は自動で見分けます。</span>' +
      '<span class="btn bigish">ファイルを選ぶ</span></div></div>' +
      '<div class="card"><h2>コピーして貼り付ける</h2><p class="muted">ネットバンキングの明細の表をコピーして貼り付けるか、「11/3 スーパーみどり 1,234」のように1行ずつ書きます。入金は「+285,000」。Grok が返した文字（{ で始まる）もここに貼れます。</p><textarea id="paste" aria-label="貼り付ける欄" placeholder="11/3 スーパーみどり 1,234&#10;11/25 給与 +285,000"></textarea><p class="row"><button class="btn" data-act="paste">貼り付けた内容を読む</button><button class="btn ghost" data-act="addmanual">＋ 1件だけ手で入れる</button></p></div>' +
      '<div class="card"><h2>レシートや明細の写真・PDF は</h2><p>写真や PDF は、このノートでは直接読めません。次のどちらかで文字にしてから、上の場所に入れます。</p><ol class="steps"><li><b>読み取り係（このパソコンの中で読む）</b>: 配布の zip の「読み取り係」フォルダの「ここに画像を入れる」に写真を入れ、<b>meisai-ocr.exe</b> をダブルクリック。できた「読み取り結果_日時.json」を上に入れます。通信しません。</li><li><b>Grok で読む</b>: grok/SKILL.md を Grok Bot に読ませてから写真を送り、返ってきた文字を上の「貼り付ける」欄に貼ります。写真は Grok に渡ります。</li></ol>' +
      '<p class="muted small">読み取り係も、「設定 → 番号を伏せる」と同じ伏せ方を使えます（設定の画面で「読み取り係用の設定ファイル」を保存して、meisai-ocr.exe の横に置きます）。</p></div>' +
      (batches ? '<div class="card"><h2>最近入れた明細</h2><table><tbody>' + batches + '</tbody></table><p class="muted small">取り消した明細はゴミ箱に入り、あとから戻せます。</p></div>' : '');
  };
  App.after.intake = function () {
    const d = $('#drop'); if (!d) return;
    d.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('#f-any').click(); } });
    ['dragenter', 'dragover'].forEach((n) => d.addEventListener(n, () => d.classList.add('over')));
    ['dragleave', 'drop'].forEach((n) => d.addEventListener(n, () => d.classList.remove('over')));
  };
  // ---- 読み取り結果の確認（1枚ずつ）
  App.guessAccount = function (method) {
    const st = App.state; if (method === 'cash' || !method) return 'a-cash';
    const kind = method === 'card' ? 'card' : method === 'emoney' ? 'emoney' : method === 'bank' ? 'bank' : 'cash';
    const a = st.accounts.find((x) => x.kind === kind); return a ? a.id : 'a-cash';
  };
  App.openReview = function (cands, title, note, source) { App.review = { cands: cands.map((c, i) => Object.assign({ i, use: true }, c)), title, source }; App.reviewNote = note || ''; App.go('review'); };
  App.screens.review = function () {
    const R = App.review; if (!R) return App.screens.intake();
    const cards = R.cands.map((c) => { const cl = MN.classify.classify(App.state, Object.assign({ accountId: c.accountId || App.guessAccount(c.method) }, c));
      return '<div class="card rc" data-i="' + c.i + '">' + (c.thumb ? '<img alt="読み取った画像" src="' + c.thumb + '">' : '<div class="muted small">' + e(c.fileName || '') + '</div>') + '<div><div class="row"><label class="chk"><input type="checkbox" data-r="use"' + (c.use ? ' checked' : '') + '> 入れる</label><span class="tag">' + (c.kind === 'statement_row' ? '明細の行' : 'レシート') + '</span>' + (c.fileName ? '<span class="muted small">' + e(c.fileName) + '</span>' : '') + (c.receipt && c.receipt.invoiceNo ? '<span class="tag">登録番号 ' + e(c.receipt.invoiceNo) + '</span>' : c.receipt && c.receipt.invoice ? '<span class="tag">登録番号あり</span>' : '') + '</div>' +
        '<div class="f"><label>日付<input type="date" data-r="date" value="' + e(c.date || '') + '"></label><label>支払先・内容<input data-r="desc" value="' + e(c.desc || '') + '" maxlength="80"></label><label>金額（円）<input type="number" data-r="amount" min="1" value="' + (c.amount || '') + '"></label><label>入金か支払いか<select data-r="dir"><option value="out"' + (c.dir !== 'in' ? ' selected' : '') + '>支払い</option><option value="in"' + (c.dir === 'in' ? ' selected' : '') + '>入金</option></select></label><label>払った口座・財布<select data-r="accountId">' + App.accountOptions(c.accountId || App.guessAccount(c.method)) + '</select></label><label>何に使った（自動）<input disabled value="' + e(C.kakeiName(c.hint || cl.kakei)) + '"></label></div>' +
        ((c.checks || []).length ? '<p class="okbox small">✓ ' + c.checks.map(e).join(' / ') + '</p>' : '') + ((c.warnings || []).length ? '<p class="warn small">' + c.warnings.map(e).join('<br>') + '</p>' : '') + (c.receipt && c.receipt.items && c.receipt.items.length ? '<details><summary>品目 ' + c.receipt.items.length + '行</summary><table><tbody>' + c.receipt.items.map((x) => '<tr><td>' + e(x.name) + (x.reduced ? ' <span class="tag">軽減8%</span>' : '') + (x.medicine ? ' <span class="tag">医薬品</span>' : '') + '</td><td class="num">' + U.fmtNum(x.amount) + '</td></tr>').join('') + '</tbody></table></details>' : '') + '</div></div>'; }).join('');
    const n = R.cands.filter((c) => c.use).length;
    return '<div class="card"><h2>' + e(R.title) + '</h2><p>読み取った内容を見て、違うところを直してから入れてください。読み取りは間違えることがあります（特に金額と日付）。' + e(App.reviewNote) + '</p><p class="row"><button class="btn" data-act="commitreview">チェックした ' + n + ' 件を入れる</button><button class="btn ghost" data-act="cancelreview">やめる</button></p></div>' + cards +
      '<div class="card"><button class="btn" data-act="commitreview">チェックした ' + n + ' 件を入れる</button></div>';
  };
  App.after.review = function () {
    $$('#main .rc [data-r]').forEach((el) => { el.onchange = () => { const c = App.review.cands[+el.closest('.rc').dataset.i]; const k = el.dataset.r; c[k] = k === 'use' ? el.checked : k === 'amount' ? Math.round(+el.value) : el.value; if (k === 'use') App.render(); }; });
  };
  // ---- 書き出す
  App.screens.export = function () {
    const st = App.state, biz = App.useBiz(), med = st.txns.filter((t) => t.medical && t.dir === 'out').length, B = biz ? MN.ledger.businessTotals(st) : null;
    return '<div class="card next"><h2>申告ノートへ渡す</h2>' +
      '<button class="nextbtn" data-act="exp" data-kind="shinkokuHandoff"><b>申告ノートへ渡すファイルを作る</b><span>中身: 医療費 ' + med + '件' + (biz ? '・仕事の収入 ' + yen(B.income) + '・経費 ' + yen(B.expense) + '（分類ごとの合計）' : '') + '。申告ノートの「医療費」の「写真やファイルから入れる」（仕事の分は「売上・経費」の「明細ノートなどの書き出しを読み込む」）で読み込みます</span></button>' +
      '<p class="muted small">医療費にしたい明細は、「確かめる」の「操作 → 申告ノートへ送る印」で選びます。ファイルは「ダウンロード」フォルダに保存します。</p></div>' +
      '<div class="grid">' +
      '<div class="card"><h2>家計簿</h2><p class="row"><button class="btn" data-act="printkakei">家計簿を印刷する</button><button class="btn sec" data-act="exp" data-kind="kakeiCsv">表計算ソフト用（CSV）</button></p></div>' +
      (biz ? '<div class="card"><h2>会計ソフトへ</h2><p class="row"><button class="btn sec" data-act="exp" data-kind="yayoi">弥生</button><button class="btn sec" data-act="exp" data-kind="freee">freee</button><button class="btn sec" data-act="exp" data-kind="mf">マネーフォワード</button></p>' +
        '<fieldset><legend>消費税</legend><label class="chk"><input type="radio" name="x-tax" value="exempt"' + (st.settings.taxMode !== 'taxable' ? ' checked' : '') + '> 納めていない（ふつうはこちら・免税事業者）</label><label class="chk"><input type="radio" name="x-tax" value="taxable"' + (st.settings.taxMode === 'taxable' ? ' checked' : '') + '> 納めている（課税事業者・税込で記帳）</label></fieldset>' +
        '<details><summary>そのほかの形</summary><p class="row"><button class="btn small ghost" data-act="exp" data-kind="freee8">freee（UTF-8）</button><button class="btn small ghost" data-act="exp" data-kind="mf8">マネーフォワード（UTF-8）</button><button class="btn small ghost" data-act="exp" data-kind="journalCsv">' + term('仕事の帳簿', '仕訳帳') + '（CSV）</button><button class="btn small ghost" data-act="exp" data-kind="businessCsv">分類ごとの合計（決算書の下書き）</button></p></details></div>' : '') +
      '<div class="card"><h2>ノートの控え</h2><p class="row"><button class="btn" data-act="backup">控えをダウンロード</button>' + (App.fileApi() ? '<button class="btn sec" data-act="choosefile">ファイルに自動で保存する</button>' : '') + '</p><p class="muted small">別のパソコンで開いたり、元に戻したりするときに使います。</p></div></div>';
  };
  App.after.export = function () { $$('input[name="x-tax"]').forEach((el) => { el.onchange = () => App.mutate('消費税の設定の変更', (st) => { st.settings.taxMode = el.value; }); }); };
  // ---- 設定
  function maskSection() {
    const o = App.state.settings.mask || G.DEFAULTS;
    return '<div class="card" id="masksec"><h2>番号を伏せる</h2><p class="muted">明細やレシートに大事な番号が写っていたら、入れるときに自動で「＊＊＊＊」にします。種類ごとに伏せ方を選べます。</p>' +
      '<table class="masktbl"><tbody>' + G.TYPES.map((t) => '<tr><th scope="row"><label for="mask-' + t.id + '">' + e(t.label) + '</label><div class="muted small">' + e(t.help) + '</div></th><td><select id="mask-' + t.id + '" data-mask="' + t.id + '">' + G.MODES.map((m) => '<option value="' + m + '"' + (o[t.id] === m ? ' selected' : '') + '>' + e(G.MODE_LABEL[m]) + '</option>').join('') + '</select></td></tr>').join('') + '</tbody></table>' +
      '<p class="muted small">インボイスの登録番号（T＋13桁）・商品のバーコード番号・取引番号は伏せません。伏せた番号は元に戻せません。マイナンバーや暗証番号そのものは、国の申請のサイト（e-Tax・マイナポータル）でだけ使ってください。</p>' +
      '<p class="row"><button class="btn small ghost" data-act="helpersettings">読み取り係用の設定ファイルを保存</button><span class="muted small">保存した「読み取り係の設定.json」を meisai-ocr.exe の横に置くと、写真の読み取りでも同じ伏せ方になります。</span></p></div>';
  }
  App.fileRow = function () {
    return App.fileApi() ? (App.fileHandle && App.fileStatus === 'on' ? '<p class="okbox">● 「' + e(App.fileHandle.name || 'ファイル') + '」に自動で保存しています' + (App.lastFileSave ? '（最後 ' + e(App.lastFileSave.slice(11, 16)) + '）' : '') + '。 <button class="btn small ghost" data-act="choosefile">別のファイルにする</button></p>' : '<p class="row"><button class="btn" data-act="choosefile">ファイルに自動で保存する</button><span class="muted small">保存先を一度選ぶと、変えるたびにそのファイルへ自動で保存します。</span></p>') : '<p class="muted">このブラウザはファイルへの自動保存に対応していません（Chrome・Edge なら使えます）。ときどき「控えをダウンロード」で保存してください。</p>';
  };
  function protectSection() {
    const st = App.state, s = MN.model.stats(st), snaps = App.snapshots().length, L = st.settings.locks || [];
    return '<div class="card" id="protect"><h2>データを守る</h2><div id="file-row">' + App.fileRow() + '</div>' +
      (App.fileApi() ? '<p class="muted small">ノートを入れ替えたり、来年のノートを作ったり、控えに戻したりすると自動保存は止まります。新しい保存先を選んでください。</p>' : '') +
      '<p class="row"><button class="btn sec" data-act="backup">控えをダウンロード</button><button class="btn sec" data-act="snaps">前の状態に戻す（' + snaps + '）</button><button class="btn sec" data-act="trash">ゴミ箱（' + s.trash + '件）</button></p>' +
      '<p class="muted small">「戻る」「進む」は画面の上にいつもあります（Ctrl+Z / Ctrl+Y でも）。消した明細はゴミ箱に入ります。数分ごとと毎日、自動で控えを取っています。</p>' +
      '<h3>締めて鍵をかける</h3><p class="muted small">済んだ月や年に鍵をかけると、うっかり変えることがなくなります。鍵はいつでも外せます。</p>' +
      '<div class="row"><label>期間 <select id="lock-period"><option value="' + st.year + '">' + st.year + '年まるごと</option>' + [...Array(12).keys()].map((i) => { const p = st.year + '-' + String(i + 1).padStart(2, '0'); return '<option value="' + p + '">' + (i + 1) + '月</option>'; }).join('') + '</select></label><button class="btn sec" data-act="lock">締めて鍵をかける</button></div>' +
      (L.length ? '<ul class="locks">' + L.map((p) => '<li>🔒 ' + e(p.length === 4 ? p + '年' : (+p.slice(5)) + '月') + ' <button class="btn small ghost" data-act="unlock" data-p="' + e(p) + '">鍵を外す</button></li>').join('') + '</ul>' : '') +
      '<h3>このパソコンの記録を消す</h3><ul class="delopts">' +
      '<li><button class="btn ghost" data-act="reset">記録を全部消す（戻せる）</button><span class="muted small">明細・口座・覚えた店を消します。消したあとでも「戻る」や「前の状態に戻す」で戻せます。</span></li>' +
      '<li><button class="btn danger" data-act="wipe">控えも含めて完全に消す</button><span class="muted small">ノート・ゴミ箱・自動の控え（前の状態に戻す）と、ファイルへの自動保存の覚えを、このブラウザから全部消します。<b>これは戻せません。</b></span></li></ul></div>';
  }
  App.screens.settings = function () {
    const st = App.state, used = new Set(st.txns.map((t) => t.accountId)), biz = App.useBiz();
    const accts = st.accounts.map((a) => '<tr data-aid="' + e(a.id) + '"><td><input data-a="name" value="' + e(a.name) + '" maxlength="30" aria-label="呼び名"></td><td><select data-a="kind" aria-label="種類">' + Object.entries(MN.model.KINDS).map(([k, v]) => '<option value="' + k + '"' + (a.kind === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></td>' + (biz ? '<td><select data-a="use" aria-label="使い道"><option value="household"' + (a.use !== 'business' ? ' selected' : '') + '>家計</option><option value="business"' + (a.use === 'business' ? ' selected' : '') + '>仕事用</option></select></td>' : '') + '<td class="num">' + st.txns.filter((t) => t.accountId === a.id).length + '件</td><td>' + (used.has(a.id) ? '' : '<button class="btn small ghost" data-act="delacct">消す</button>') + '</td></tr>').join('');
    const alloc = st.settings.allocation || {};
    const allocRows = ['地代家賃', '水道光熱費', '通信費', '車両費', '旅費交通費', '租税公課', '損害保険料', '消耗品費'].map((k) => '<label class="pill">' + e(k) + ' <select data-alloc="' + e(k) + '"><option value="">決めない</option>' + [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((p) => '<option value="' + p + '"' + (alloc[k] === p ? ' selected' : '') + '>' + p + '%</option>').join('') + (alloc[k] != null && alloc[k] % 10 ? '<option selected value="' + alloc[k] + '">' + alloc[k] + '%</option>' : '') + '</select></label>').join(' ');
    const rules = (st.rules || []).slice().sort((a, b) => (b.hits || 0) - (a.hits || 0)).map((r) => '<tr data-rid="' + e(r.id) + '"><td>' + e(r.key) + '<div class="muted small">' + e(r.label || '') + '</div></td><td>' + (r.dir === 'in' ? '入金' : '支払い') + '</td><td>' + e(C.kakeiName(r.kakei)) + '</td>' + (biz ? '<td>' + (r.biz ? r.biz + '% ' + e(r.kamoku || '') : '') + '</td>' : '') + '<td class="num">' + (r.hits || 0) + '</td><td><button class="btn small ghost" data-act="delrule">忘れる</button></td></tr>').join('');
    return '<div class="card"><h2>見やすさ</h2><p class="row"><button class="btn sec" data-act="big">' + (App.ui.big ? '文字をふつうの大きさに戻す' : '文字を大きくする') + '</button><span class="muted small">画面の右上のボタンでも切り替えられます。</span></p></div>' +
      '<div class="card"><h2>このノートの使い方</h2><div class="row"><label class="chk"><input type="radio" name="s-mode" value="household"' + (!biz ? ' checked' : '') + '> 家計だけ</label><label class="chk"><input type="radio" name="s-mode" value="both"' + (biz ? ' checked' : '') + '> 個人事業もある（家計と仕事の帳簿）</label></div></div>' +
      maskSection() + protectSection() +
      '<div class="card"><h2>口座・カード・財布</h2><p class="muted">口座番号・カード番号は入れません。呼び名だけで区別します（例: みどり銀行 普通）。' + (biz ? '「仕事用」にした口座の明細は、仕事の取引として帳簿につけます。' : '') + '</p><div class="tbl"><table><thead><tr><th>呼び名</th><th>種類</th>' + (biz ? '<th>使い道</th>' : '') + '<th class="num">明細</th><th></th></tr></thead><tbody>' + accts + '</tbody></table></div><p class="row" style="margin-top:8px"><button class="btn small sec" data-act="addacct">＋ 口座・カードを足す</button></p></div>' +
      (biz ? '<div class="card"><h2>' + term('家と仕事の両方に使う費用の、仕事の割合', '家事按分') + '</h2><p class="muted">家賃・電気代・スマホ代などのうち、仕事に使った分だけが経費になります。割合は、床面積・使った時間・走った距離など、説明できる根拠でご自身が決めます（国税庁 タックスアンサー No.2210・所得税基本通達45-2）。</p><div class="row">' + allocRows + '</div><p><button class="btn small" data-act="savealloc">割合を保存して、まだ確かめていない明細に当てる</button></p></div>' : '') +
      '<div class="card"><h2>覚えた店（' + (st.rules || []).length + '件）</h2><p class="muted">費目を直すと、ここに増えます。来年のノートにも引き継ぎます。</p><div class="tbl" style="max-height:40vh"><table><thead><tr><th>店</th><th>向き</th><th>何に使った</th>' + (biz ? '<th>仕事の分</th>' : '') + '<th class="num">回数</th><th></th></tr></thead><tbody>' + (rules || '<tr><td colspan="6" class="muted">まだありません</td></tr>') + '</tbody></table></div>' +
      '<p class="row" style="margin-top:8px"><button class="btn small sec" data-act="exprules">覚えた店だけ保存</button></p></div>' +
      '<div class="card"><h2>年が変わったら</h2><p>口座・覚えた店・割合を引き継いだ <b>' + (st.year + 1) + '年のノート</b>を作ります。今年のノートは「控えをダウンロード」で取っておいてください。</p><p class="row"><button class="btn" data-act="nextyear">' + (st.year + 1) + '年のノートを作る</button><button class="btn ghost danger" data-act="reset">このパソコンの記録を全部消す</button></p></div>';
  };
  App.after.settings = function () {
    $$('#main tr[data-aid] [data-a]').forEach((el) => { el.onchange = () => { const id = el.closest('tr').dataset.aid, k = el.dataset.a, v = el.value; App.mutate('口座の変更', (st) => { const a = st.accounts.find((x) => x.id === id); if (k === 'name') { if (!v.trim()) throw new Error('呼び名を入れてください'); a.name = G.mask(v).slice(0, 30); } else a[k] = v; if (k === 'use') MN.classify.reclassifyAll(st); }); }; });
    $$('input[name="s-mode"]').forEach((el) => { el.onchange = () => App.mutate('使い方の変更', (st) => { st.settings.mode = el.value; MN.classify.reclassifyAll(st); }); });
    $$('#main [data-mask]').forEach((el) => { el.onchange = () => App.setMask(el.dataset.mask, el.value); });
  };
  App.setMask = function (type, mode) {
    let found = null;
    App.mutate('番号の伏せ方の変更', (st) => {
      st.settings.mask = G.normalize(Object.assign({}, st.settings.mask, { [type]: mode }));
      const m = G.maskDeep({ txns: st.txns, accounts: st.accounts, rules: st.rules, trash: st.trash }, st.settings.mask);
      st.txns = m.value.txns; st.accounts = m.value.accounts; st.rules = m.value.rules; st.trash = m.value.trash; found = m.found;
    });
    const t = found && G.foundText(found);
    App.toast('伏せ方を「' + G.MODE_LABEL[mode] + '」にしました' + (t ? '。入っている明細の ' + t + 'も伏せました（「戻る」で戻せます）' : ''), 6000);
  };
  // ---- ゴミ箱・前の状態・取り込みの確認（小窓）
  App.trashModal = function () {
    const T = (App.state.trash || []).slice().reverse();
    App.modal('<h2>ゴミ箱（' + T.length + '件）</h2><p class="muted">消した明細はここに入ります。「戻す」で元の場所に戻ります。</p>' +
      (T.length ? '<div class="tbl" style="max-height:50vh"><table><thead><tr><th>消した日時</th><th>明細</th><th class="num">金額</th><th></th></tr></thead><tbody>' + T.map((x) => '<tr><td class="small">' + e(x.at.slice(5, 16)) + '<div class="muted small">' + e(x.why) + '</div></td><td>' + e(x.txn.date.slice(5).replace('-', '/') + ' ' + U.kanaToFull(x.txn.desc)) + '</td><td class="num">' + U.fmtNum(x.txn.amount) + '</td><td><button class="btn small" data-act="restore" data-id="' + e(x.txn.id) + '">戻す</button></td></tr>').join('') + '</tbody></table></div>' +
        '<p class="row"><button class="btn sec" data-act="restoreall">全部戻す</button><button class="btn ghost danger" data-act="emptytrash">ゴミ箱を空にする</button><button class="btn ghost" data-act="close">閉じる</button></p>' : '<p>ゴミ箱は空です。</p><p><button class="btn ghost" data-act="close">閉じる</button></p>'), { label: 'ゴミ箱' });
  };
  App.snapsModal = function () {
    const S = App.snapshots().slice().reverse();
    App.modal('<h2>前の状態に戻す</h2><p class="muted">自動で取っている控えの一覧です（数分ごとに直近20個と、毎日1個を14日分）。戻したあとでも「戻る」でここに帰ってこられます。</p>' +
      (S.length ? '<div class="tbl" style="max-height:50vh"><table><thead><tr><th>日時</th><th>どんなとき</th><th class="num">明細</th><th></th></tr></thead><tbody>' + S.map((s) => '<tr><td>' + e(s.at.slice(0, 16).replace(/-/g, '/')) + '</td><td>' + e(s.label) + '</td><td class="num">' + s.count + '件</td><td><button class="btn small" data-act="restoresnap" data-at="' + e(s.at) + '">この状態に戻す</button></td></tr>').join('') + '</tbody></table></div>' : '<p>まだ控えはありません。</p>') +
      '<p><button class="btn ghost" data-act="close">閉じる</button></p>', { label: '前の状態に戻す' });
  };
})();
