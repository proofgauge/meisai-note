/* 画面（2）: 取り込み（CSV・貼り付け・写真の読み取り結果・Grok の JSON）、確かめてから入れる画面、書き出し、ボタンの動き */
(function () {
  'use strict';
  const App = window.App, U = MN.util, C = MN.categories;
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const e = U.esc, yen = U.fmtYen;
  const readFile = (file) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = () => ng(r.error); r.readAsArrayBuffer(file); });
  // ---- 取り込む
  App.screens.intake = function () {
    const st = App.state;
    const batches = st.batches.slice(-8).reverse().map((b) => '<tr><td>' + e(b.at.replace('T', ' ')) + '</td><td>' + e(b.label || b.source) + '</td><td class="num">' + b.count + '件</td><td><button class="btn small danger" data-act="undo" data-bid="' + e(b.id) + '">取り消す</button></td></tr>').join('');
    return '<div class="grid">' +
      '<div class="card"><h2>銀行・カードの明細（CSV）</h2><p>ネットバンキングやカード会社のサイトから「CSV」で保存したファイルを選びます。銀行ごとに違う列の並び・文字コード（Shift_JIS・UTF-8）は自動で見分けます。</p><button class="btn" data-act="pickcsv">CSV ファイルを選ぶ</button><p class="muted small">例: 三菱UFJ（支払い金額・預かり金額）、楽天銀行（入出金が1列）、ゆうちょ、楽天カード、見出しの無いカード明細</p></div>' +
      '<div class="card"><h2>明細を貼り付ける</h2><p>サイトの明細の表をコピーして貼り付けるか、「11/3 スーパーみどり 1,234」のように1行ずつ書きます。入金は「+285,000」。</p><textarea id="paste" placeholder="2026/11/03\tスーパーみどり\t3,468&#10;11/5 ことりマート 498&#10;11/25 給与 +285,000"></textarea><p><button class="btn" data-act="paste">読み取る</button></p></div>' +
      '<div class="card"><h2>レシート・明細の写真やPDF（パソコンの中で読む）</h2><ol class="steps"><li>配布の zip の <b>読み取り係</b> フォルダにある <b>meisai-ocr.exe</b> の横の「ここに画像を入れる」に、写真（jpg・png）や PDF を入れます。</li><li>meisai-ocr.exe をダブルクリック。このパソコンの中だけで文字にして、「読み取り結果_日時.json」を作ります（通信しません）。</li><li>下のボタンでそのファイルを開き、1枚ずつ確かめてから入れます。</li></ol><button class="btn" data-act="pickocr">読み取り結果を開く（.json）</button></div>' +
      '<div class="card"><h2>Grok で読む（選べます）</h2><p>写真を Grok Bot に渡して読ませる方法です。配布の zip の <b>grok/SKILL.md</b> を Grok Bot に読ませてから、レシートや明細の写真を送ると、取り込み用の JSON が返ってきます。<b>写真は Grok に渡ります</b>（このノート自体は通信しません）。</p><textarea id="grokjson" placeholder="Grok が返した JSON をここに貼り付け"></textarea><p class="row"><button class="btn" data-act="grokpaste">貼り付けた JSON を確かめる</button><button class="btn ghost" data-act="pickgrok">JSON ファイルを開く</button></p></div>' +
      '</div>' + (batches ? '<div class="card"><h2>最近の取り込み</h2><table><tbody>' + batches + '</tbody></table></div>' : '');
  };
  function accountPicker(id, guessKind, remembered) {
    const st = App.state; const pre = (remembered && st.accounts.find((a) => a.id === remembered)) || st.accounts.find((a) => a.kind === guessKind && a.id !== 'a-cash') || st.accounts.find((a) => a.kind === guessKind) || st.accounts[0];
    return '<div class="row"><label>どの口座・カードの明細ですか <select id="' + id + '">' + App.accountOptions(pre && pre.id, true) + '</select></label><span id="' + id + '-new" hidden class="row"><input id="' + id + '-name" placeholder="呼び名（例: みどり銀行 普通）" maxlength="30"><select id="' + id + '-kind">' + Object.entries(MN.model.KINDS).map(([k, v]) => '<option value="' + k + '"' + (k === guessKind ? ' selected' : '') + '>' + v + '</option>').join('') + '</select><select id="' + id + '-use"><option value="household">家計</option>' + (App.useBiz() ? '<option value="business">事業用</option>' : '') + '</select></span></div>';
  }
  function wirePicker(id) { const s = $('#' + id); if (!s) return; const f = () => { $('#' + id + '-new').hidden = s.value !== '__new'; }; s.onchange = f; f(); }
  function resolvePicker(id) {
    const v = $('#' + id).value; if (v !== '__new') return v;
    const name = $('#' + id + '-name').value.trim(); if (!name) throw new Error('新しい口座・カードの呼び名を入れてください');
    return MN.model.addAccount(App.state, name, $('#' + id + '-kind').value, $('#' + id + '-use').value).id;
  }
  // CSV・貼り付けの確認
  function previewStatement(parsed, label, encoding) {
    const items = parsed.items; const pkey = parsed.profile ? parsed.profile.id : 'lines'; App.pending = { items, label, kind: 'statement', pkey };
    if (!items.length) { App.toast('明細の行が見つかりませんでした' + (parsed.reason ? '（' + parsed.reason + '）' : ''), 5000); return; }
    const kind = parsed.profile && /card/.test(parsed.profile.id) || parsed.map && parsed.map.noHeader ? 'card' : 'bank';
    const other = items.filter((x) => +x.date.slice(0, 4) !== App.state.year).length;
    App.modal('<h2>' + e(label) + '</h2><p class="muted">形式: ' + e(parsed.profile ? parsed.profile.label : '—') + (encoding ? ' · 文字コード: ' + e(encoding) : '') + ' · 明細 ' + items.length + '行' + (parsed.skipped ? '（日付・金額の無い ' + parsed.skipped + '行は飛ばしました）' : '') + '</p>' +
      (other ? '<p class="warn">' + App.state.year + '年以外の行が ' + other + '行あります。このノートには ' + App.state.year + '年の分だけ入れます。</p>' : '') + accountPicker('pv-acct', kind, ((App.state.settings.lastAcct || {})[pkey])) +
      '<div class="tbl" style="max-height:45vh;margin-top:10px"><table><thead><tr><th>日付</th><th>内容</th><th class="num">金額</th><th>自動の費目</th></tr></thead><tbody>' + items.slice(0, 60).map((x) => { const c = MN.classify.classify(App.state, Object.assign({ accountId: '' }, x)); return '<tr class="' + (x.dir === 'in' ? 'in' : '') + '"><td>' + e(x.date) + '</td><td>' + e(x.desc) + '</td><td class="num amt">' + (x.dir === 'in' ? '+' : '') + U.fmtNum(x.amount) + '</td><td>' + e(C.kakeiName(c.kakei)) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (items.length > 60 ? '<p class="muted small">ほか ' + (items.length - 60) + '行</p>' : '') +
      '<p class="row"><button class="btn" data-act="commitstmt">' + items.length + '行を明細に入れる</button><button class="btn ghost" data-act="close">やめる</button></p>');
    wirePicker('pv-acct');
  }
  App.commitStatement = function () {
    let acct; try { acct = resolvePicker('pv-acct'); } catch (err) { App.toast(err.message, 5000); return; }
    const p = App.pending; App.state.settings.lastAcct = Object.assign({}, App.state.settings.lastAcct, { [p.pkey]: acct }); const r = MN.model.addCandidates(App.state, p.items.map((x) => Object.assign({}, x, { accountId: acct })), { source: 'csv', label: p.label, accountId: acct });
    App.close(); App.toast(r.added + '件を入れました' + (r.dup ? '（前に入れた明細と同じ ' + r.dup + '件は入れませんでした）' : '') + (r.merged ? '（レシートと ' + r.merged + '件をまとめました）' : '') + (r.outOfYear ? '（' + App.state.year + '年以外の ' + r.outOfYear + '件は入れませんでした）' : ''), 5000);
    App.filter = { month: '', account: '', only: false, q: '', page: 0 }; App.go('txns'); App.save();
  };
  // ---- 写真・Grok の確認画面（1枚ずつ）
  function guessAccount(method) {
    const st = App.state; if (method === 'cash' || !method) return 'a-cash';
    const kind = method === 'card' ? 'card' : method === 'emoney' ? 'emoney' : method === 'bank' ? 'bank' : 'cash';
    const a = st.accounts.find((x) => x.kind === kind); return a ? a.id : 'a-cash';
  }
  App.openReview = function (cands, title, note) {
    App.review = { cands: cands.map((c, i) => Object.assign({ i, use: true }, c)), title };
    App.reviewNote = note || '';
    App.go('review');
  };
  App.screens.review = function () {
    const R = App.review; if (!R) return App.screens.intake();
    const cards = R.cands.map((c) => { const cl = MN.classify.classify(App.state, Object.assign({ accountId: c.accountId || guessAccount(c.method) }, c));
      return '<div class="rc" data-i="' + c.i + '">' + (c.thumb ? '<img alt="読み取った画像" src="' + c.thumb + '">' : '<div class="muted small">' + e(c.fileName || '') + '</div>') + '<div><div class="row"><label><input type="checkbox" data-r="use"' + (c.use ? ' checked' : '') + '> 入れる</label><span class="tag">' + (c.kind === 'statement_row' ? '明細の行' : 'レシート') + '</span>' + (c.fileName ? '<span class="muted small">' + e(c.fileName) + '</span>' : '') + (c.receipt && c.receipt.invoice ? '<span class="tag">登録番号あり</span>' : '') + '</div>' +
        '<div class="f"><label>日付<input type="date" data-r="date" value="' + e(c.date || '') + '"></label><label>支払先・内容<input data-r="desc" value="' + e(c.desc || '') + '" maxlength="80"></label><label>金額（円）<input type="number" data-r="amount" min="1" value="' + (c.amount || '') + '"></label><label>入出金<select data-r="dir"><option value="out"' + (c.dir !== 'in' ? ' selected' : '') + '>支払い</option><option value="in"' + (c.dir === 'in' ? ' selected' : '') + '>入金</option></select></label><label>払った口座・財布<select data-r="accountId">' + App.accountOptions(c.accountId || guessAccount(c.method)) + '</select></label><label>家計簿の費目（自動）<input disabled value="' + e(C.kakeiName(c.hint || cl.kakei)) + '"></label></div>' +
        ((c.checks || []).length ? '<p class="okbox small">✓ ' + c.checks.map(e).join(' / ') + '</p>' : '') + ((c.warnings || []).length ? '<p class="warn small">' + c.warnings.map(e).join('<br>') + '</p>' : '') + (c.receipt && c.receipt.items && c.receipt.items.length ? '<details><summary>品目 ' + c.receipt.items.length + '行</summary><table><tbody>' + c.receipt.items.map((x) => '<tr><td>' + e(x.name) + (x.reduced ? ' <span class="tag">軽減8%</span>' : '') + (x.medicine ? ' <span class="tag">医薬品</span>' : '') + '</td><td class="num">' + U.fmtNum(x.amount) + '</td></tr>').join('') + '</tbody></table></details>' : '') + '</div></div>'; }).join('');
    const n = R.cands.filter((c) => c.use).length;
    return '<div class="card"><h2>' + e(R.title) + '</h2><p>読み取った内容を確かめて、違うところを直してから入れてください。読み取りは間違えることがあります（特に金額と日付）。' + e(App.reviewNote) + '</p><p class="row"><button class="btn" data-act="commitreview">チェックした ' + n + ' 件を明細に入れる</button><button class="btn ghost" data-act="cancelreview">やめる</button></p></div>' + cards +
      '<div class="card"><button class="btn" data-act="commitreview">チェックした ' + n + ' 件を明細に入れる</button></div>';
  };
  App.after.review = function () {
    $$('#main .rc [data-r]').forEach((el) => { el.onchange = () => { const c = App.review.cands[+el.closest('.rc').dataset.i]; const k = el.dataset.r; c[k] = k === 'use' ? el.checked : k === 'amount' ? Math.round(+el.value) : el.value; if (k === 'use') App.render(); }; });
  };
  App.commitReview = function () {
    const R = App.review; const use = R.cands.filter((c) => c.use);
    for (const c of use) { if (!U.validYMD(+String(c.date).slice(0, 4), +String(c.date).slice(5, 7), +String(c.date).slice(8, 10))) { App.toast('日付の入っていない件があります: ' + (c.desc || ''), 5000); return; } if (!(c.amount > 0)) { App.toast('金額の入っていない件があります: ' + (c.desc || ''), 5000); return; } const g = MN.guard.checkText(c.desc); if (!g.ok) { App.toast(g.reason, 5000); return; } }
    const r = MN.model.addCandidates(App.state, use.map((c) => ({ date: c.date, desc: c.desc, amount: c.amount, dir: c.dir, accountId: c.accountId || guessAccount(c.method), receipt: c.receipt, method: c.method, medical: c.medical, hint: c.hint })), { source: R.source || 'ocr', label: R.title });
    App.review = null; App.toast(r.added + '件を入れました' + (r.merged ? '。カード明細と同じ支払い ' + r.merged + '件はまとめました' : '') + (r.dup ? '。前に入れた ' + r.dup + '件は入れませんでした' : ''), 5000);
    App.filter = { month: '', account: '', only: false, q: '', page: 0 }; App.go('txns'); App.save();
  };
  function ocrToCandidates(obj) {
    const year = App.state.year; const out = []; const errs = [];
    for (const f of obj.files) {
      if (f.error) { errs.push(f.name + ': ' + f.error); continue; }
      (f.pages || []).forEach((p, pi) => {
        const r = MN.receipt.parsePage(p, year);
        if (r.kind === 'statement') r.rows.forEach((row) => out.push({ kind: 'statement_row', date: row.date, desc: row.desc, amount: row.amount, dir: row.dir, method: 'bank', fileName: f.name + (f.pages.length > 1 ? '（' + (pi + 1) + 'ページ）' : ''), thumb: null, warnings: [] }));
        else out.push({ kind: 'receipt', date: r.date, desc: r.payee || '', amount: r.total, dir: 'out', method: r.method, thumb: p.thumb, fileName: f.name, checks: r.checks, warnings: r.warnings, medical: r.medicalKind || (r.medicineTotal ? 'drug' : null),
          receipt: { items: r.items, invoice: r.invoice, reduced8: r.reduced8, std10: r.std10, medicineTotal: r.medicineTotal } });
      });
    }
    return { out, errs };
  }
  // ---- 書き出し
  App.screens.export = function () {
    const st = App.state, biz = App.useBiz(), J = biz ? MN.ledger.allJournal(st) : [], med = st.txns.filter((t) => t.medical && t.dir === 'out').length;
    const item = (kind, title, desc, extra) => '<div class="card"><h2>' + title + '</h2><p>' + desc + '</p><p class="row"><button class="btn" data-act="exp" data-kind="' + kind + '">書き出す</button>' + (extra || '') + '</p></div>';
    return '<div class="card"><h2>書き出し</h2><p class="muted">ファイルは、このパソコンの「ダウンロード」フォルダに保存されます。どこにも送信しません。</p>' + (biz ? '<div class="row"><b>消費税:</b><label><input type="radio" name="x-tax" value="exempt"' + (st.settings.taxMode !== 'taxable' ? ' checked' : '') + '> 免税事業者（税区分は「対象外」・空欄）</label><label><input type="radio" name="x-tax" value="taxable"' + (st.settings.taxMode === 'taxable' ? ' checked' : '') + '> 課税事業者（税込経理・10% / 軽減8%）</label></div>' : '') + '</div>' +
      '<div class="grid">' + item('kakeiCsv', '家計簿（月別・CSV）', '費目×月の表。Excel で開けます（UTF-8）。') +
      (biz ? item('journalCsv', '仕訳帳（CSV）', '日付・借方・貸方・金額・摘要の一覧（' + J.length + '件）。') +
        item('yayoi', '弥生会計・やよいの青色申告', '弥生の「仕訳日記帳」→インポートで読み込める形式（弥生インポート形式・25項目・Shift_JIS）。科目名が違うときは弥生側で対応付けます。') +
        item('freee', 'freee会計', 'freee の「仕訳のインポート」用（[表題行]・[明細行] の形式・Shift_JIS）。', '<button class="btn ghost" data-act="exp" data-kind="freee8">UTF-8 で書き出す（Mac・スプレッドシート）</button>') +
        item('mf', 'マネーフォワード クラウド会計・確定申告', '「仕訳帳」→インポートのサンプルフォーマットと同じ列。', '<button class="btn ghost" data-act="exp" data-kind="mf8">UTF-8 で書き出す</button>') +
        item('businessCsv', '事業の科目別の合計', '青色申告決算書・収支内訳書の経費の欄に写す数字の下書き。') : '') +
      item('shinkokuHandoff', '申告ノートへ（医療費）', '医療費の明細 ' + med + '件を、申告ノートの「医療費 → ファイルから」で読み込める JSON にします。') + '</div>';
  };
  App.after.export = function () { $$('input[name="x-tax"]').forEach((el) => { el.onchange = () => { App.state.settings.taxMode = el.value; App.changed(); }; }); };
  App.exportKind = function (kind) {
    const st = App.state; let o;
    if (kind === 'freee8') o = MN.exports.freee(st, 'utf8'); else if (kind === 'mf8') o = MN.exports.mf(st, 'utf8'); else o = MN.exports[kind](st);
    App.download(o.name, o.bytes, o.mime);
    App.toast('書き出しました: ' + o.name + (o.unknown && o.unknown.length ? '（Shift_JIS で表せない字「' + o.unknown.slice(0, 5).join('') + '」は ? にしました）' : '') + (o.check && o.check.length ? '。ドラッグストアの ' + o.check.length + '件は医薬品以外が混ざっていないか確かめてください' : ''), 6000);
  };
  // ---- ボタン
  App.bind = function () {
    document.addEventListener('click', async (ev) => {
      const t = ev.target.closest('[data-act],[data-go],[data-tab],[data-page]'); if (!t) return;
      if (t.dataset.tab) return App.go(t.dataset.tab);
      if (t.dataset.go) return App.go(t.dataset.go);
      if (t.dataset.page) { App.filter.page = +t.dataset.page; return App.render(); }
      const st = App.state; const act = t.dataset.act;
      try {
        if (act === 'start') { const y = +$('#h-year').value; const mode = ($('input[name="h-mode"]:checked') || {}).value || 'both'; App.state = MN.model.create(y >= 2000 && y <= 2100 ? y : new Date().getFullYear(), { mode }); App.state.started = true; App.changed(false); App.go('intake'); }
        else if (act === 'demo') { App.state = MN.demo.build(2026); App.changed(false); App.go('home'); App.toast('練習用の家族（架空）の1年分を入れました。明細・家計簿・仕訳帳を見てみてください'); }
        else if (act === 'showweak') { App.filter = { month: '', account: '', only: true, q: '', page: 0 }; App.go('txns'); }
        else if (act === 'savejson') { App.download('明細ノート_' + st.year + '.json', new TextEncoder().encode(MN.model.serialize(st)), 'application/json'); App.toast('保存しました（ダウンロードのフォルダ）'); }
        else if (act === 'open') $('#f-json').click();
        else if (act === 'pickcsv') $('#f-csv').click();
        else if (act === 'pickocr') $('#f-ocr').click();
        else if (act === 'pickgrok') $('#f-grok').click();
        else if (act === 'imprules') $('#f-rules').click();
        else if (act === 'close') App.close();
        else if (act === 'paste') { const txt = $('#paste').value; if (!txt.trim()) return App.toast('貼り付ける欄が空です'); previewStatement(MN.statement.parsePaste(txt, st.year), '貼り付けた明細', ''); }
        else if (act === 'commitstmt') App.commitStatement();
        else if (act === 'commitreview') App.commitReview();
        else if (act === 'cancelreview') { App.review = null; App.go('intake'); }
        else if (act === 'grokpaste') importGrok($('#grokjson').value);
        else if (act === 'detail') App.detail(t.closest('tr').dataset.id);
        else if (act === 'detailsave') App.detailSave(t.dataset.id);
        else if (act === 'deltxn') { st.txns = st.txns.filter((x) => x.id !== t.dataset.id); App.close(); App.changed(); }
        else if (act === 'confirmview') { const ids = new Set(Array.from(document.querySelectorAll('#main tr[data-id]')).map((r) => r.dataset.id)); let n = 0; for (const x of st.txns) if (ids.has(x.id) && !x.confirmed) { x.confirmed = true; n++; } App.toast(n + '件を確認済みにしました'); App.changed(); }
        else if (act === 'addmanual') manualForm();
        else if (act === 'savemanual') saveManual();
        else if (act === 'undo') { const n = MN.model.undoBatch(st, t.dataset.bid); App.toast(n + '件を取り消しました'); App.changed(); }
        else if (act === 'exp') App.exportKind(t.dataset.kind);
        else if (act === 'print') window.print();
        else if (act === 'addacct') { App.modal('<h2>口座・カードを足す</h2>' + accountPicker('na', 'bank') + '<p class="row"><button class="btn" data-act="saveacct">足す</button><button class="btn ghost" data-act="close">やめる</button></p>'); $('#na').value = '__new'; wirePicker('na'); }
        else if (act === 'saveacct') { resolvePicker('na'); App.close(); App.changed(); }
        else if (act === 'delacct') { const id = t.closest('tr').dataset.aid; st.accounts = st.accounts.filter((a) => a.id !== id); App.changed(); }
        else if (act === 'delrule') { const id = t.closest('tr').dataset.rid; st.rules = st.rules.filter((r) => r.id !== id); App.changed(); }
        else if (act === 'savealloc') { const a = {}; $$('[data-alloc]').forEach((el) => { if (el.value !== '') a[el.dataset.alloc] = Math.max(0, Math.min(100, Math.round(+el.value))); }); st.settings.allocation = a; const n = MN.classify.reclassifyAll(st); App.toast('割合を保存しました（まだ確かめていない ' + n + '件に当てました）'); App.changed(); }
        else if (act === 'exprules') App.download('明細ノート_覚えたルール.json', new TextEncoder().encode(JSON.stringify({ format: 'meisai-note-rules', version: 1, rules: st.rules, allocation: st.settings.allocation }, null, 1)), 'application/json');
        else if (act === 'nextyear') { const n = MN.model.nextYear(st); App.download('明細ノート_' + n.year + '.json', new TextEncoder().encode(MN.model.serialize(n)), 'application/json'); App.toast(n.year + '年のノートを書き出しました。今年の分も「ファイルに保存」で取っておいてください', 6000); }
        else if (act === 'reset') { if (confirm('このパソコンのブラウザに保存した明細ノートの記録を消します。ファイルに保存した物は消えません。よろしいですか？')) { localStorage.removeItem('meisai-note:v1'); App.state = MN.model.create(new Date().getFullYear()); App.go('home'); } }
      } catch (err) { App.toast(err.message || String(err), 6000); }
    });
    $('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') App.close(); });
    $('#f-json').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const d = MN.sjis.decode(await readFile(f)); App.state = MN.model.load(d.text); App.changed(false); App.go('home'); App.toast(App.state.year + '年のノートを開きました'); } catch (err) { App.toast(err.message, 7000); } };
    $('#f-csv').onchange = async (ev) => { const files = Array.from(ev.target.files); ev.target.value = ''; for (const f of files.slice(0, 1)) { try { const d = MN.sjis.decode(await readFile(f)); previewStatement(MN.statement.parseCSVText(d.text, App.state.year), f.name, d.encoding); } catch (err) { App.toast(err.message, 6000); } } if (files.length > 1) App.toast('1つずつ取り込みます。残りのファイルは、このあともう一度選んでください', 5000); };
    $('#f-ocr').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const d = MN.sjis.decode(await readFile(f)); const obj = JSON.parse(d.text); if (obj && obj.format === 'meisai-import') return importGrok(d.text); MN.receipt.checkOcrFile(obj); const r = ocrToCandidates(obj); if (!r.out.length) return App.toast('読み取れた件がありませんでした' + (r.errs.length ? ': ' + r.errs[0] : ''), 6000); App.openReview(r.out, '写真・PDF の読み取り結果（' + obj.files.length + 'ファイル）', r.errs.length ? ' 読めなかったファイル: ' + r.errs.join(' / ') : ''); App.review.source = 'ocr'; } catch (err) { App.toast(err.message, 7000); } };
    $('#f-grok').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { importGrok(MN.sjis.decode(await readFile(f)).text); } catch (err) { App.toast(err.message, 7000); } };
    $('#f-rules').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const obj = JSON.parse(MN.sjis.decode(await readFile(f)).text); if (!obj || obj.format !== 'meisai-note-rules' || !Array.isArray(obj.rules)) throw new Error('ルールのファイルではありません'); const bad = MN.guard.scan(obj); if (bad.length) throw new Error(bad[0].reason); let n = 0; for (const r of obj.rules) { if (typeof r.key !== 'string' || App.state.rules.some((x) => x.key === r.key && x.dir === r.dir)) continue; App.state.rules.push(Object.assign({}, r, { id: U.uid('r') })); n++; } MN.classify.reclassifyAll(App.state); App.toast(n + '件のルールを足しました'); App.changed(); } catch (err) { App.toast(err.message, 6000); } };
  };
  function importGrok(text) {
    const r = MN.grok.check(text, App.state.year);
    if (!r.ok) { App.modal('<h2>この JSON は取り込めません</h2><p class="bad">' + r.errors.slice(0, 12).map(e).join('<br>') + '</p><p class="muted">Grok に grok/SKILL.md を読ませてから、もう一度読ませてください。</p><p><button class="btn" data-act="close">閉じる</button></p>'); return; }
    const cands = MN.grok.toCandidates(r.data).map((c) => Object.assign(c, { warnings: [], checks: [] }));
    App.openReview(cands, 'Grok が読んだ結果（' + cands.length + '件）', r.warnings.length ? ' 注意: ' + r.warnings.join(' / ') : '');
    App.review.source = 'grok';
  }
  function manualForm() {
    App.modal('<h2>1件手で入れる</h2><div class="rc" style="grid-template-columns:1fr"><div class="f"><label>日付<input type="date" id="m-date" value="' + App.state.year + '-01-01"></label><label>内容<input id="m-desc" maxlength="80"></label><label>金額（円）<input type="number" id="m-amt" min="1"></label><label>入出金<select id="m-dir"><option value="out">支払い</option><option value="in">入金</option></select></label><label>口座・財布<select id="m-acct">' + App.accountOptions('a-cash') + '</select></label></div></div><p class="row"><button class="btn" data-act="savemanual">入れる</button><button class="btn ghost" data-act="close">やめる</button></p>');
  }
  function saveManual() {
    const c = { date: $('#m-date').value, desc: $('#m-desc').value.trim(), amount: Math.round(+$('#m-amt').value), dir: $('#m-dir').value, accountId: $('#m-acct').value };
    const g = MN.guard.checkText(c.desc); if (!g.ok) return App.toast(g.reason, 5000);
    if (!c.desc || !(c.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return App.toast('日付・内容・金額を入れてください');
    const r = MN.model.addCandidates(App.state, [c], { source: 'manual', label: '手入力', accountId: c.accountId, allowOtherYears: false });
    App.close(); App.toast(r.added ? '入れました' : App.state.year + '年の日付にしてください'); App.changed();
  }
})();
