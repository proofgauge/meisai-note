/* 画面（3）: ボタンの動き・1つの入口でのファイルの見分け・明細の操作（右クリックのメニューと同じ物）・確認の小窓 */
(function () {
  'use strict';
  const App = window.App, U = MN.util, C = MN.categories, G = MN.guard, $ = App.$, $$ = App.$$;
  const e = U.esc;
  const readFile = (file) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(new Uint8Array(r.result)); r.onerror = () => ng(r.error); r.readAsArrayBuffer(file); });
  const find = (id) => App.state.txns.find((x) => x.id === id);
  const short = (t) => U.kanaToFull(t.desc).slice(0, 16);
  const undoAction = { label: '↶ 戻る', fn: () => App.undo() };
  // ---- 確認の小窓（まとめて消すときだけ使う）
  App.confirm = function (title, body, okLabel, fn, danger) {
    App._confirmFn = fn;
    App.modal('<h2>' + e(title) + '</h2><p>' + body + '</p><p class="row"><button class="btn' + (danger ? ' danger' : '') + '" data-act="confirmok">' + e(okLabel) + '</button><button class="btn ghost" data-act="close" autofocus>やめる</button></p>', { label: title });
  };
  // ---- 明細の操作（どれも「戻る」で戻せる）
  App.editField = function (id, f, v, remember) {
    let r = null; const t0 = find(id); if (!t0) return;
    const ok = App.mutate('「' + short(t0) + '」の' + (f === 'kakei' ? '費目' : f === 'biz' ? '仕事の割合' : '仕事の分類') + 'の変更', (st) => {
      const t = st.txns.find((x) => x.id === id); MN.model.assertEditable(st, t);
      if (f === 'kakei') { t.kakei = v; if (v === 'transfer') { t.kamoku = null; t.biz = 0; } if (v === 'business') { t.biz = 100; if (!t.kamoku) t.kamoku = '雑費'; } if (v === 'bizincome') { t.biz = 100; t.kamoku = t.kamoku || '売上高'; } if (v === 'medical' && !t.medical) t.medical = { kind: /薬|ドラッグ/.test(t.desc) ? 'drug' : 'treat' }; }
      if (f === 'biz') { t.biz = Math.max(0, Math.min(100, Math.round(+v || 0))); if (t.biz > 0 && !t.kamoku) t.kamoku = t.dir === 'in' ? '売上高' : '雑費'; }
      if (f === 'kamoku') { t.kamoku = v || null; if (v && !(t.biz > 0)) t.biz = 100; }
      r = MN.classify.learn(st, t, remember ? null : { noRule: true });
      return true;
    });
    if (ok && r) App.toast(r.rule ? '「' + r.rule.key + '」を覚えました' + (r.updated ? '。同じ店の ' + r.updated + ' 件にも当てました' : '') : '直しました', 0, undoAction);
  };
  App.learnStore = function (id) {
    const t0 = find(id); let r = null;
    App.mutate('「' + short(t0) + '」を覚える操作', (st) => { const t = st.txns.find((x) => x.id === id); MN.model.assertEditable(st, t); r = MN.classify.learn(st, t); return true; });
    if (r) App.toast('この店はいつも「' + C.kakeiName(find(id).kakei) + '」にします' + (r.updated ? '（同じ店の ' + r.updated + ' 件にも当てました）' : ''), 0, undoAction);
  };
  App.toggleSend = function (id) {
    const t0 = find(id); const on = !t0.medical;
    App.mutate('「' + short(t0) + '」の申告ノートへ送る印', (st) => { const t = st.txns.find((x) => x.id === id); MN.model.assertEditable(st, t); t.medical = on ? { kind: /薬|ドラッグ|薬局/.test(t.desc) ? 'drug' : 'treat' } : undefined; return true; });
    App.toast(on ? '申告ノートへ送る印をつけました（医療費）' : '申告ノートへ送る印を外しました', 0, undoAction);
  };
  App.deleteTxn = function (id) {
    const t0 = find(id); if (!t0) return;
    const ok = App.mutate('「' + short(t0) + '」の削除', (st) => MN.model.removeTxns(st, [id], '削除'));
    if (ok) { App.close(); App.toast('「' + short(t0) + '」をゴミ箱に入れました', 0, undoAction); }
  };
  App.maskIn = function (id, run, mode) {
    if (mode === 'none') { App.toast('番号はそのままにしました'); return; }
    const t0 = find(id); const rep = G.maskValue(run, mode);
    const ok = App.mutate('「' + short(t0) + '」の番号を伏せる操作', (st) => {
      const t = st.txns.find((x) => x.id === id); MN.model.assertEditable(st, t);
      const sub = (s) => (typeof s === 'string' ? s.split(run).join(rep) : s);
      const before = t.desc + (t.memo || ''); t.desc = sub(t.desc); t.memo = sub(t.memo); if (t.receiptDesc) t.receiptDesc = sub(t.receiptDesc);
      if (t.receipt && t.receipt.items) t.receipt.items = t.receipt.items.map((x) => Object.assign({}, x, { name: sub(x.name) }));
      if (before === t.desc + (t.memo || '')) throw new Error('その番号は明細の中に見つかりませんでした');
      return true;
    });
    if (ok) { App.close(); App.toast('番号を「' + rep + '」にしました', 0, undoAction); }
  };
  // 選んだ文字（または内容）の中の数字のまとまり
  function digitRuns(s) { return Array.from(new Set((String(s || '').match(/[0-9０-９A-Za-z](?:[0-9０-９A-Za-z \-－]*[0-9０-９])?/g) || []).map((x) => x.trim()).filter((x) => (x.match(/[0-9０-９]/g) || []).length >= 3))); }
  // ---- 小窓: 費目を直す・仕事の分・分ける・番号を伏せる
  App.kakeiModal = function (id) {
    const t = find(id); if (!t) return;
    App.modal('<h2>費目を直す</h2><p>' + e(t.date.slice(5).replace('-', '/') + '　' + U.kanaToFull(t.desc) + '　' + U.fmtYen(t.amount)) + '</p><p>' + (t.dir === 'in' ? '何の入金ですか？' : '何に使いましたか？') + '</p><div class="kgrid">' +
      App.kakeiList(t.dir).map((k) => '<button class="btn ' + (k.id === t.kakei ? '' : 'sec') + '" data-act="setkakei" data-id="' + e(id) + '" data-k="' + k.id + '"' + (k.id === t.kakei ? ' aria-pressed="true"' : '') + '>' + e(k.name) + '</button>').join('') + '</div>' +
      '<p><label class="chk"><input type="checkbox" id="k-remember" checked> この店はいつもこれにする</label></p><p><button class="btn ghost" data-act="close">やめる</button></p>', { label: '費目を直す' });
  };
  App.bizModal = function (id) {
    const t = find(id); if (!t) return;
    App.modal('<h2>仕事の分・割合</h2><p>' + e(U.kanaToFull(t.desc) + '　' + U.fmtYen(t.amount)) + '</p><p>このうち、仕事に使った割合は？</p><div class="kgrid">' + [0, 10, 30, 50, 70, 100].map((p) => '<button class="btn ' + ((t.biz || 0) === p ? '' : 'sec') + '" data-act="setbiz" data-id="' + e(id) + '" data-p="' + p + '">' + (p ? p + '%' : '仕事ではない') + '</button>').join('') + '</div>' +
      '<p><label>ほかの割合 <input type="number" id="b-pct" min="0" max="100" step="5" value="' + (t.biz || 0) + '" style="width:90px">%</label> <button class="btn small" data-act="setbiz" data-id="' + e(id) + '" data-p="input">この割合にする</button></p>' +
      '<p><label class="chk"><input type="checkbox" id="k-remember" checked> この店はいつもこれにする</label></p><p class="muted small">割合は、使った時間や広さなど、説明できる根拠でご自身が決めます（家事按分）。</p><p><button class="btn ghost" data-act="close">やめる</button></p>', { label: '仕事の分・割合' });
  };
  App.splitModal = function (id) {
    const t = find(id); if (!t) return;
    App.modal('<h2>分ける</h2><p>' + e(U.kanaToFull(t.desc) + '　' + U.fmtYen(t.amount)) + ' を2つに分けます（例: スーパーの支払いの一部が日用品）。</p><div class="f"><label>分ける金額（1〜' + U.fmtNum(t.amount - 1) + '円）<input type="number" id="s-amt" min="1" max="' + (t.amount - 1) + '" autofocus></label><label>分けた分の費目<select id="s-kakei">' + App.kakeiOptions(t.kakei, t.dir) + '</select></label></div><p class="row"><button class="btn" data-act="dosplit" data-id="' + e(id) + '">分ける</button><button class="btn ghost" data-act="close">やめる</button></p>', { label: '分ける' });
  };
  App.maskModal = function (id, sel) {
    const t = find(id); if (!t) return;
    const runs = sel ? digitRuns(sel) : digitRuns(t.desc + ' ' + (t.memo || '') + ' ' + (t.receipt && t.receipt.items ? t.receipt.items.map((x) => x.name).join(' ') : ''));
    App.modal('<h2>この番号を伏せる</h2><p class="muted">伏せた番号は元に戻せません（「戻る」なら戻せます）。</p>' + (runs.length ? runs.map((r, i) => '<div class="card"><div><b>' + e(r) + '</b></div><div class="row">' + ['all', 'last2', 'last4', 'none'].map((m) => '<button class="btn small ' + (m === 'all' ? '' : 'sec') + '" data-act="domask" data-id="' + e(id) + '" data-i="' + i + '" data-m="' + m + '">' + e(m === 'all' ? '全部伏せる' : m === 'last2' ? '下2桁を残す' : m === 'last4' ? '下4桁を残す' : '伏せない') + '</button>').join('') + '</div></div>').join('') : '<p>この明細には、伏せる番号が見つかりませんでした。</p>') + '<p><button class="btn ghost" data-act="close">閉じる</button></p>', { label: '番号を伏せる' });
    App._maskRuns = runs;
  };
  // ---- 右クリック・長押し・Shift+F10・「操作」ボタンのメニュー
  App.rowMenu = function (row, x, y, sel) {
    const id = row.dataset.id, t = find(id); if (!t) return;
    const L = App.locked(t), biz = App.useBiz(), items = [];
    const runs = sel && row.contains(window.getSelection().anchorNode) ? digitRuns(sel) : [];
    if (runs.length && !L) {
      items.push({ head: 'この番号を伏せる: ' + runs[0] });
      [['all', '全部伏せる'], ['last2', '下2桁を残す'], ['last4', '下4桁を残す'], ['none', '伏せない']].forEach(([m, lab]) => items.push({ label: lab, fn: () => App.maskIn(id, runs[0], m) }));
      items.push({ sep: true });
    }
    const hint = L ? '締め済み' : '';
    items.push({ label: '費目を直す…', hint: C.kakeiName(t.kakei), disabled: L, fn: () => App.kakeiModal(id) });
    items.push({ label: 'この店はいつもこれにする', disabled: L, fn: () => App.learnStore(id) });
    if (biz) {
      if (!(t.biz > 0)) items.push({ label: '仕事の分にする（100%）', disabled: L, fn: () => App.editField(id, 'biz', 100, true) });
      items.push({ label: '仕事の割合を変える…', hint: t.biz ? t.biz + '%' : '', disabled: L, fn: () => App.bizModal(id) });
    }
    items.push({ label: t.medical ? '申告ノートへ送る印を外す' : '申告ノートへ送る印をつける', hint: '医療費', disabled: L, fn: () => App.toggleSend(id) });
    items.push({ label: '分ける…', disabled: L || t.amount < 2, fn: () => App.splitModal(id) });
    if (!runs.length) items.push({ label: '番号を伏せる…', disabled: L, fn: () => App.maskModal(id) });
    items.push({ label: 'くわしく・メモ', fn: () => App.detail(id) });
    items.push({ sep: true });
    items.push({ label: '削除（ゴミ箱へ）', hint: hint || '戻せます', danger: true, disabled: L, fn: () => App.deleteTxn(id) });
    App.openMenu(items, x, y, row);
  };
  // ---- 1つの入口: ファイルの種類を中身で見分ける
  App.queue = [];
  let reading = null;
  App.handleFiles = function (files) {
    if (App.wiping) return;
    App.queue = App.queue.concat(Array.from(files || []));
    App.nextQueued();
  };
  App.nextQueued = async function () {
    if (App.wiping || reading === App.readVersion) return;
    if (!$('#modal').hidden || App.tab === 'review' && App.review) return; // 今の確認が終わってから
    const f = App.queue.shift(); if (!f) return;
    const version = App.readVersion;
    reading = version;
    try {
      await processFile(f, version);
    } catch (err) {
      if (version !== App.readVersion) return;
      App.toast(f.name + ': ' + (err.message || err), 7000);
    } finally {
      if (reading === version) reading = null;
    }
    if (version === App.readVersion && App.queue.length) App.nextQueued();
  };
  async function processFile(f, version) {
    const ext = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1] ? f.name.match(/\.([a-z0-9]+)$/i)[1].toLowerCase() : '';
    if (/^(jpe?g|png|webp|heic|heif|gif|bmp|tiff?|pdf)$/.test(ext) || /^image\//.test(f.type)) {
      App.modal('<h2>写真・PDF はこのノートでは直接読めません</h2><p>「' + e(f.name) + '」は写真か PDF です。次のどちらかで文字にしてから、もう一度入れてください。</p><ol class="steps"><li><b>読み取り係（このパソコンの中で読む）</b>: 配布の zip の「読み取り係」フォルダの「ここに画像を入れる」に入れて、meisai-ocr.exe をダブルクリック。できた「読み取り結果_日時.json」をここに入れます。</li><li><b>Grok で読む</b>: grok/SKILL.md を Grok Bot に読ませてから写真を送り、返ってきた文字を「貼り付ける」欄に貼ります。</li></ol><p><button class="btn" data-act="close">わかりました</button></p>', { label: '写真・PDF' });
      return;
    }
    const bytes = await readFile(f);
    if (version !== App.readVersion) return;
    const d = MN.sjis.decode(bytes);
    if (/^\s*[{\[]/.test(d.text)) return handleJson(d.text, f.name);
    let parsed = MN.statement.parseCSVText(d.text, App.state.year);
    if (!parsed.items.length) { const p2 = MN.statement.parsePaste(d.text, App.state.year); if (p2.items.length) parsed = p2; }
    previewStatement(parsed, f.name, d.encoding);
  }
  function handleJson(text, name) {
    let obj; try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (err) { throw new Error('ファイルの中身が読めませんでした（JSON の形が崩れています）'); }
    const fmt = obj && obj.format;
    if (fmt === 'meisai-note') return noteImport(text, name);
    if (fmt === 'meisai-import') return importGrok(text);
    if (fmt === 'meisai-ocr') { MN.receipt.checkOcrFile(obj); const r = ocrToCandidates(obj); if (!r.out.length) throw new Error('読み取れた件がありませんでした' + (r.errs.length ? ': ' + r.errs[0] : '')); return App.openReview(r.out, '写真・PDF の読み取り結果（' + obj.files.length + 'ファイル）', r.errs.length ? ' 読めなかったファイル: ' + r.errs.join(' / ') : '', 'ocr'); }
    if (fmt === 'meisai-note-rules') return importRules(obj);
    if (fmt === 'meisai-ocr-settings') throw new Error('これは読み取り係用の設定ファイルです。meisai-ocr.exe の横に置いてください');
    if (/shinkoku/.test(String(fmt || '')) || obj.medical) throw new Error('これは申告ノート用のファイルです。申告ノートの「写真やファイルから入れる」などで開いてください');
    throw new Error('明細ノートで使うファイルではないようです');
  }
  // CSV・貼り付けの確認（同じ期間の明細があれば「足す / 入れ替える」を聞く）
  function guessName(label, parsed) {
    let n = String(label || '').replace(/\.[a-z0-9]+$/i, '').split(/[_（(]/)[0].replace(/(入出金)?明細$/, '').trim();
    if (!n || /^\d|貼り付け/.test(n)) n = parsed && parsed.profile && parsed.profile.bank ? parsed.profile.bank : '';
    return n.slice(0, 30);
  }
  function accountPicker(id, guessKind, remembered, nameGuess) {
    const st = App.state;
    // 前にこの形の明細を入れた口座 → 呼び名が同じ口座 → （呼び名の見当がつけば）新しい口座 → 同じ種類の口座
    let pre = (remembered && st.accounts.find((a) => a.id === remembered)) || (nameGuess && st.accounts.find((a) => a.name === nameGuess));
    const isNew = !pre && (!!nameGuess || !st.accounts.some((a) => a.kind === guessKind && a.id !== 'a-cash'));
    if (!pre) pre = st.accounts.find((a) => a.kind === guessKind && a.id !== 'a-cash') || st.accounts.find((a) => a.kind === guessKind) || st.accounts[0];
    return '<div class="f"><label>どの口座・カードの明細ですか？ <select id="' + id + '">' + App.accountOptions(isNew ? '__new' : pre && pre.id, true).replace(isNew ? 'value="__new"' : '\u0000', 'value="__new" selected') + '</select></label><div id="' + id + '-new" hidden class="f"><label>新しい口座・カードの呼び名<input id="' + id + '-name" placeholder="例: みどり銀行 普通" maxlength="30" value="' + e(nameGuess || '') + '"></label><label>種類<select id="' + id + '-kind">' + Object.entries(MN.model.KINDS).map(([k, v]) => '<option value="' + k + '"' + (k === guessKind ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' + (App.useBiz() ? '<label>仕事用の口座ですか？<select id="' + id + '-use"><option value="household">いいえ（家計）</option><option value="business">はい（仕事用）</option></select></label>' : '') + '</div></div>';
  }
  function wirePicker(id, cb) { const s = $('#' + id); if (!s) return; const f = () => { $('#' + id + '-new').hidden = s.value !== '__new'; if (cb) cb(s.value); }; s.onchange = f; f(); }
  function resolvePicker(st, id) {
    const v = $('#' + id).value; if (v !== '__new') return v;
    const name = $('#' + id + '-name').value.trim(); if (!name) throw new Error('新しい口座・カードの呼び名を入れてください（例: みどり銀行 普通）');
    return MN.model.addAccount(st, name, $('#' + id + '-kind').value, $('#' + id + '-use') ? $('#' + id + '-use').value : 'household').id;
  }
  function overlap(acct, items) {
    if (!acct || acct === '__new' || !items.length) return [];
    const ds = items.map((x) => x.date).sort(), lo = ds[0], hi = ds[ds.length - 1];
    return App.state.txns.filter((t) => t.accountId === acct && t.date >= lo && t.date <= hi && !App.locked(t));
  }
  function previewStatement(parsed, label, encoding) {
    const items = parsed.items, pkey = parsed.profile ? parsed.profile.id : 'lines';
    if (!items.length) { App.toast('明細の行が見つかりませんでした' + (parsed.reason ? '（' + parsed.reason + '）' : '') + '。銀行やカードのサイトで「CSV」を選んで保存したファイルか確かめてください', 8000); App.nextQueued(); return; }
    App.pending = { items, label, pkey };
    const kind = parsed.profile && /card/.test(parsed.profile.id) || parsed.map && parsed.map.noHeader ? 'card' : 'bank';
    const other = items.filter((x) => +x.date.slice(0, 4) !== App.state.year).length, ds = items.map((x) => x.date).sort();
    App.modal('<h2>この明細を入れますか？</h2><p class="muted">' + e(label) + ' · ' + items.length + '行 · ' + e(ds[0].replace(/-/g, '/')) + '〜' + e(ds[ds.length - 1].replace(/-/g, '/')) + (parsed.profile ? ' · ' + e(parsed.profile.label) : '') + (encoding ? ' · ' + e(encoding) : '') + (parsed.skipped ? '（日付・金額の無い ' + parsed.skipped + '行は飛ばしました）' : '') + '</p>' +
      (other ? '<p class="warn">' + App.state.year + '年以外の行が ' + other + '行あります。このノートには ' + App.state.year + '年の分だけ入れます。</p>' : '') + accountPicker('pv-acct', kind, (App.state.settings.lastAcct || {})[pkey], guessName(label, parsed)) +
      '<div id="pv-over"></div>' +
      '<p class="row"><button class="btn" data-act="commitstmt">' + items.length + '行を入れる</button><button class="btn ghost" data-act="cancelstmt">やめる</button><span class="muted small">中身は下の表で見られます</span></p>' +
      '<div class="tbl" style="max-height:40vh;margin-top:10px"><table><thead><tr><th>日付</th><th>内容</th><th class="num">金額</th><th>何に使った（自動）</th></tr></thead><tbody>' + items.slice(0, 40).map((x) => { const c = MN.classify.classify(App.state, Object.assign({ accountId: '' }, x)); return '<tr class="' + (x.dir === 'in' ? 'in' : '') + '"><td>' + e(x.date) + '</td><td>' + e(x.desc) + '</td><td class="num amt">' + (x.dir === 'in' ? '+' : '') + U.fmtNum(x.amount) + '</td><td>' + e(C.kakeiName(c.kakei)) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (items.length > 40 ? '<p class="muted small">ほか ' + (items.length - 40) + '行</p>' : '') +
      '<p class="row"><button class="btn" data-act="commitstmt">' + items.length + '行を入れる</button><button class="btn ghost" data-act="cancelstmt">やめる</button></p>', { label: '明細の確認' });
    wirePicker('pv-acct', (v) => { const o = overlap(v, items); const ds2 = items.map((x) => x.date).sort(); $('#pv-over').innerHTML = o.length ? '<fieldset class="ask"><legend>この口座には、同じ期間（' + e(ds2[0].slice(5).replace('-', '/')) + '〜' + e(ds2[ds2.length - 1].slice(5).replace('-', '/')) + '）の明細がすでに ' + o.length + '件あります</legend><label class="chk"><input type="radio" name="pv-how" value="add" checked> 足す（同じ明細は自動で除きます）</label><label class="chk"><input type="radio" name="pv-how" value="replace"> 入れ替える（今ある ' + o.length + '件はゴミ箱に移します）</label></fieldset>' : ''; });
  }
  App.commitStatement = function () {
    const p = App.pending; const how = ($('input[name="pv-how"]:checked') || {}).value || 'add'; let r = null;
    App.snapshot('「' + p.label.slice(0, 20) + '」を入れる前');
    const ok = App.mutate('「' + p.label.slice(0, 20) + '」の取り込み', (st) => {
      const acct = resolvePicker(st, 'pv-acct');
      st.settings.lastAcct = Object.assign({}, st.settings.lastAcct, { [p.pkey]: acct });
      if (how === 'replace') { const o = overlap(acct, p.items); MN.model.removeTxns(st, o.map((t) => t.id), '入れ替え'); }
      r = MN.model.addCandidates(st, p.items.map((x) => Object.assign({}, x, { accountId: acct })), { source: 'csv', label: p.label, accountId: acct });
      return true;
    }, { render: false, noSnap: true });
    if (!ok) return;
    App.close();
    App.toast(r.added + '件を入れました' + (r.dup ? '（前に入れた明細と同じ ' + r.dup + '件は除きました）' : '') + (r.merged ? '（レシートと ' + r.merged + '件をまとめました）' : '') + (r.outOfYear ? '（' + App.state.year + '年以外の ' + r.outOfYear + '件は入れませんでした）' : '') + (r.masked ? '（番号を ' + r.masked + '件伏せました）' : ''), 0, undoAction);
    const s = MN.model.stats(App.state); App.filter = { month: '', account: '', only: s.weak > 0, q: '', page: 0 }; App.go('txns');
    App.nextQueued();
  };
  // 保存したノートを入れる: 足すか入れ替えるかを聞く
  function noteImport(text, name) {
    const other = MN.model.load(text);
    if (!App.state.txns.length) { App.snapshot('ノートを開く前'); App.mutate('「' + name + '」を開く操作', () => { App.state = other; App.state.settings.started = true; return true; }, { noSnap: true }); App.toast(other.year + '年のノートを開きました（明細 ' + other.txns.length + '件）'); App.go('home'); return; }
    App._other = other; App._otherName = name;
    const same = other.year === App.state.year;
    App.modal('<h2>保存したノートを開きます</h2><p>「' + e(name) + '」（' + other.year + '年・明細 ' + other.txns.length + '件）。今のノート（' + App.state.year + '年・明細 ' + App.state.txns.length + '件）はどうしますか？</p>' +
      '<div class="choice"><button class="bigbtn" data-act="notemerge"' + (same ? '' : ' disabled') + '><b>今のノートに足す</b><span>' + (same ? 'まだ入っていない明細・口座・覚えた店だけを足します' : '年が違うので足せません') + '</span></button><button class="bigbtn" data-act="notereplace"><b>入れ替える</b><span>今のノートは「前の状態に戻す」に控えを残して、このノートに切り替えます</span></button></div><p><button class="btn ghost" data-act="close">やめる</button></p>', { label: 'ノートを開く' });
  }
  function importRules(obj) {
    if (!Array.isArray(obj.rules)) throw new Error('覚えた店のファイルではありません');
    let n = 0; const m = G.maskDeep(obj.rules, App.state.settings.mask).value;
    App.mutate('覚えた店の読み込み', (st) => { for (const r of m) { if (typeof r.key !== 'string' || st.rules.some((x) => x.key === r.key && x.dir === r.dir)) continue; st.rules.push(Object.assign({}, r, { id: U.uid('r') })); n++; } MN.classify.reclassifyAll(st); return true; });
    App.toast(n + '件の店を覚えました', 0, undoAction); App.nextQueued();
  }
  function importGrok(text) {
    const r = MN.grok.check(text, App.state.year);
    if (!r.ok) { App.modal('<h2>この内容は入れられません</h2><p class="bad">' + r.errors.slice(0, 12).map(e).join('<br>') + '</p><p class="muted">Grok に grok/SKILL.md を読ませてから、もう一度読ませてください。</p><p><button class="btn" data-act="close">閉じる</button></p>'); return; }
    const cands = MN.grok.toCandidates(r.data).map((c) => Object.assign(c, { warnings: [], checks: [] }));
    App.openReview(cands, 'Grok が読んだ結果（' + cands.length + '件）', r.warnings.length ? ' ' + r.warnings.join(' / ') : '', 'grok');
  }
  function ocrToCandidates(obj) {
    const year = App.state.year, out = [], errs = [];
    for (const f of obj.files) {
      if (f.error) { errs.push(f.name + ': ' + f.error); continue; }
      (f.pages || []).forEach((p, pi) => {
        const r = MN.receipt.parsePage(G.maskDeep(p, App.state.settings.mask).value, year);
        if (r.kind === 'statement') r.rows.forEach((row) => out.push({ kind: 'statement_row', date: row.date, desc: row.desc, amount: row.amount, dir: row.dir, method: 'bank', fileName: f.name + (f.pages.length > 1 ? '（' + (pi + 1) + 'ページ）' : ''), thumb: null, warnings: [] }));
        else out.push({ kind: 'receipt', date: r.date, desc: r.payee || '', amount: r.total, dir: 'out', method: r.method, thumb: p.thumb, fileName: f.name, checks: r.checks, warnings: r.warnings, medical: r.medicalKind || (r.medicineTotal ? 'drug' : null),
          receipt: { items: r.items, invoice: r.invoice, invoiceNo: r.invoiceNo || undefined, reduced8: r.reduced8, std10: r.std10, medicineTotal: r.medicineTotal } });
      });
    }
    return { out, errs };
  }
  App.commitReview = function () {
    const R = App.review, use = R.cands.filter((c) => c.use);
    for (const c of use) { if (!U.validYMD(+String(c.date).slice(0, 4), +String(c.date).slice(5, 7), +String(c.date).slice(8, 10))) { App.toast('日付の入っていない件があります: ' + (c.desc || ''), 5000); return; } if (!(c.amount > 0)) { App.toast('金額の入っていない件があります: ' + (c.desc || ''), 5000); return; } }
    let r = null;
    const ok = App.mutate('「' + R.title.slice(0, 18) + '」の取り込み', (st) => { r = MN.model.addCandidates(st, use.map((c) => ({ date: c.date, desc: c.desc, amount: c.amount, dir: c.dir, accountId: c.accountId || App.guessAccount(c.method), receipt: c.receipt, method: c.method, medical: c.medical, hint: c.hint })), { source: R.source || 'ocr', label: R.title }); return true; }, { render: false });
    if (!ok) return;
    App.review = null; App.toast(r.added + '件を入れました' + (r.merged ? '。カード明細と同じ支払い ' + r.merged + '件はまとめました' : '') + (r.dup ? '。前に入れた ' + r.dup + '件は除きました' : '') + (r.masked ? '。番号を ' + r.masked + '件伏せました' : ''), 0, undoAction);
    const s = MN.model.stats(App.state); App.filter = { month: '', account: '', only: s.weak > 0, q: '', page: 0 }; App.go('txns'); App.nextQueued();
  };
  function manualForm() {
    const today = U.localStamp().slice(0, 10), def = +today.slice(0, 4) === App.state.year ? today : App.state.year + '-01-01';
    App.modal('<h2>1件だけ手で入れる</h2><div class="f"><label>日付<input type="date" id="m-date" value="' + def + '"></label><label>内容（店の名前など）<input id="m-desc" maxlength="80" autofocus></label><label>金額（円）<input type="number" id="m-amt" min="1" inputmode="numeric"></label><label>入金か支払いか<select id="m-dir"><option value="out">支払い</option><option value="in">入金</option></select></label><label>口座・財布<select id="m-acct">' + App.accountOptions('a-cash') + '</select></label></div><p class="row"><button class="btn" data-act="savemanual">入れる</button><button class="btn ghost" data-act="close">やめる</button></p>', { label: '1件だけ手で入れる' });
  }
  function saveManual() {
    const c = { date: $('#m-date').value, desc: $('#m-desc').value.trim(), amount: Math.round(+$('#m-amt').value), dir: $('#m-dir').value, accountId: $('#m-acct').value };
    if (!c.desc || !(c.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return App.toast('日付・内容・金額を入れてください');
    if (+c.date.slice(0, 4) !== App.state.year) return App.toast(App.state.year + '年の日付にしてください');
    let r = null;
    App.mutate('「' + c.desc.slice(0, 12) + '」の手入力', (st) => { r = MN.model.addCandidates(st, [c], { source: 'manual', label: '手入力', accountId: c.accountId }); return true; });
    if (r) { App.close(); App.toast(r.locked ? 'その月は締めて鍵がかかっているので入れられませんでした' : r.added ? '入れました' + (r.masked ? '（番号を伏せました）' : '') : '同じ明細がすでにあります', 0, r.added ? undoAction : null); }
  }
  App.exportKind = function (kind) {
    const st = App.state; let o;
    if (kind === 'freee8') o = MN.exports.freee(st, 'utf8'); else if (kind === 'mf8') o = MN.exports.mf(st, 'utf8'); else o = MN.exports[kind](st);
    App.download(o.name, o.bytes, o.mime);
    App.setUi('exported', { year: st.year, count: st.txns.length });
    App.toast('「ダウンロード」フォルダに保存しました: ' + o.name + (o.unknown && o.unknown.length ? '（表せない字「' + o.unknown.slice(0, 5).join('') + '」は ? にしました）' : '') + (o.check && o.check.length ? '。ドラッグストアの ' + o.check.length + '件は、薬以外が混ざっていないか確かめてください' : ''), 7000);
    App.header();
  };
  // ---- ボタン
  App.bind = function () {
    document.addEventListener('click', async (ev) => {
      const t = ev.target.closest('[data-act],[data-go],[data-tab],[data-page]'); if (!t || t.disabled) return;
      if (t.closest('#cmenu')) return;
      if (t.dataset.tab) return App.go(t.dataset.tab);
      if (t.dataset.go) { App.close(); return App.go(t.dataset.go); }
      if (t.dataset.page) { App.filter.page = +t.dataset.page; return App.render(); }
      const act = t.dataset.act, id = t.dataset.id;
      try {
        switch (act) {
          case 'start': { const y = +($('#h-year') || {}).value || new Date().getFullYear(); const mode = t.dataset.mode; App.mutate('はじめの設定', () => { const prev = App.state; App.state = MN.model.create(y, { mode }); App.state.settings.started = true; if (prev && prev.settings && prev.settings.mask) App.state.settings.mask = prev.settings.mask; return true; }, { render: false }); App.go('intake'); App.toast(mode === 'household' ? '家計簿のノートを作りました。まず明細を入れましょう' : '家計と仕事のノートを作りました。まず明細を入れましょう', 5000); break; }
          case 'demo': App.mutate('練習用の家族を入れる操作', () => { App.state = MN.demo.build(2026); App.state.settings.started = true; return true; }, { render: false }); App.go('home'); App.toast('練習用の家族（架空）の1年分を入れました。自由にさわってみてください', 5000); break;
          case 'showweak': App.filter = { month: '', account: '', only: true, q: '', page: 0 }; App.go('txns'); break;
          case 'showall': App.filter = { month: '', account: '', only: false, q: '', page: 0 }; App.go('txns'); break;
          case 'open': case 'pickany': $('#f-any').click(); break;
          case 'close': App.close(); App.nextQueued(); break;
          case 'confirmok': { const fn = App._confirmFn; App._confirmFn = null; App.close(); if (fn) fn(); break; }
          case 'paste': { const txt = $('#paste').value; if (!txt.trim()) return App.toast('貼り付ける欄が空です'); if (/^\s*[{\[]/.test(txt)) handleJson(txt, '貼り付け'); else previewStatement(MN.statement.parsePaste(txt, App.state.year), '貼り付けた明細', ''); break; }
          case 'commitstmt': App.commitStatement(); break;
          case 'cancelstmt': App.close(); App.nextQueued(); break;
          case 'commitreview': App.commitReview(); break;
          case 'cancelreview': App.review = null; App.go('intake'); App.nextQueued(); break;
          case 'notemerge': { let r = null; App.snapshot('ノートを足す前'); App.mutate('「' + App._otherName + '」を足す操作', (st) => { r = MN.model.merge(st, App._other); return true; }, { noSnap: true }); App.close(); App.toast('明細 ' + r.txns + '件・口座 ' + r.accounts + '件・覚えた店 ' + r.rules + '件を足しました' + (r.dup ? '（同じ明細 ' + r.dup + '件は除きました）' : ''), 0, undoAction); App.nextQueued(); break; }
          case 'notereplace': {
            const saved = App.snapshot('ノートを入れ替える前');
            App.mutate('「' + App._otherName + '」への入れ替え', () => {
              App.state = App._other; App.state.settings.started = true; return true;
            }, { noSnap: true, render: false });
            App.close(); App.go('home');
            const notice = saved ? '前のノートは「設定 → 前の状態に戻す」に控えがあります' :
              '前の状態を保存できませんでした。元の内容が必要な場合は閉じる前に「戻る」を押してください';
            App.toast(App.state.year + '年のノートに入れ替えました。' + notice, saved ? 0 : 9000, undoAction);
            break;
          }
          case 'rowmenu': { const row = t.closest('[data-menu]'); const r = t.getBoundingClientRect(); App.rowMenu(row, r.left - 160, r.bottom + 2, ''); break; }
          case 'detail': App.detail(id || t.closest('tr').dataset.id); break;
          case 'detailsave': { const memo = $('#d-memo').value.trim(), pat = $('#d-pat').value.trim(), mk = $('#d-med').value, amt = +$('#d-medamt').value || undefined, to = $('#d-to') ? $('#d-to').value : null, tax = $('#d-tax') ? $('#d-tax').value : null;
            const ok = App.mutate('「' + short(find(id)) + '」のくわしい内容の変更', (st) => { const x = st.txns.find((y) => y.id === id); MN.model.assertEditable(st, x); x.memo = G.mask(memo) || undefined; if (to !== null) x.toAccountId = to || undefined; x.medical = mk ? { kind: mk, amount: amt, patient: G.mask(pat) || undefined } : undefined; if (tax !== null) x.taxRate = tax === '' ? undefined : +tax; return true; });
            if (ok) App.close(); break; }
          case 'm-kakei': App.kakeiModal(id); break;
          case 'm-biz': App.bizModal(id); break;
          case 'm-send': App.close(); App.toggleSend(id); break;
          case 'm-split': App.splitModal(id); break;
          case 'm-mask': App.maskModal(id); break;
          case 'm-del': App.deleteTxn(id); break;
          case 'setkakei': { const rem = $('#k-remember') && $('#k-remember').checked; App.close(); App.editField(id, 'kakei', t.dataset.k, rem); break; }
          case 'setbiz': { const rem = $('#k-remember') && $('#k-remember').checked; const p = t.dataset.p === 'input' ? +$('#b-pct').value : +t.dataset.p; App.close(); App.editField(id, 'biz', p, rem); break; }
          case 'dosplit': { const amt = +$('#s-amt').value, k = $('#s-kakei').value; const ok = App.mutate('「' + short(find(id)) + '」を分ける操作', (st) => { MN.model.split(st, id, amt, { kakei: k }); return true; }); if (ok) { App.close(); App.toast(U.fmtYen(amt) + ' を「' + C.kakeiName(k) + '」に分けました', 0, undoAction); } break; }
          case 'domask': App.maskIn(id, App._maskRuns[+t.dataset.i], t.dataset.m); break;
          case 'confirmview': { const ids = new Set($$('#main tr[data-id]').map((r) => r.dataset.id)); let n = 0; App.mutate('表示中の ' + ids.size + '件の確認', (st) => { for (const x of st.txns) if (ids.has(x.id) && !x.confirmed && !MN.model.isLocked(st, x.date)) { x.confirmed = true; n++; } return n > 0; }); App.toast(n ? n + '件を確認済みにしました' : 'もう全部確認済みです', 0, n ? undoAction : null); break; }
          case 'addmanual': manualForm(); break;
          case 'savemanual': saveManual(); break;
          case 'undobatch': { const b = App.state.batches.find((x) => x.id === t.dataset.bid); App.confirm('この取り込みを取り消しますか？', '「' + e(b.label || b.source) + '」で入れた明細 ' + b.count + '件をゴミ箱に移します。ゴミ箱から戻せます。', '取り消す', () => { let n = 0; App.mutate('「' + (b.label || '').slice(0, 16) + '」の取り込みの取り消し', (st) => { n = MN.model.undoBatch(st, b.id); return true; }); App.toast(n + '件をゴミ箱に移しました', 0, undoAction); }); break; }
          case 'exp': App.exportKind(t.dataset.kind); break;
          case 'print': window.print(); break;
          case 'printkakei': App.go('kakei'); setTimeout(() => window.print(), 300); break;
          case 'backup': App.backup(); break;
          case 'choosefile': App.chooseFile(); break;
          case 'resumefile': App.resumeFile(); break;
          case 'big': App.setUi('big', !App.ui.big); App.render(); break;
          case 'trash': App.trashModal(); break;
          case 'restore': { App.mutate('ゴミ箱から戻す操作', (st) => MN.model.restoreTrash(st, [id]) > 0); App.trashModal(); App.toast('明細を元に戻しました', 0, undoAction); break; }
          case 'restoreall': { const n = App.state.trash.length; App.mutate('ゴミ箱から全部戻す操作', (st) => MN.model.restoreTrash(st, st.trash.map((x) => x.txn.id)) > 0); App.close(); App.toast(n + '件を元に戻しました', 0, undoAction); break; }
          case 'emptytrash': { const n = App.state.trash.length; App.confirm('ゴミ箱を空にしますか？', 'ゴミ箱の ' + n + '件を消します。空にしたあとも、しばらくは「戻る」か「前の状態に戻す」で戻せます。', '空にする', () => { App.mutate('ゴミ箱を空にする操作', (st) => { MN.model.emptyTrash(st); return true; }); App.toast('ゴミ箱を空にしました', 0, undoAction); }, true); break; }
          case 'snaps': App.snapsModal(); break;
          case 'restoresnap': App.close(); App.restoreSnapshot(t.dataset.at); break;
          case 'lock': { const p = $('#lock-period').value; App.mutate((p.length === 4 ? p + '年' : (+p.slice(5)) + '月') + 'の締め', (st) => { MN.model.lock(st, p); return true; }); App.toast((p.length === 4 ? p + '年' : (+p.slice(5)) + '月') + 'を締めて鍵をかけました。変えるときは鍵を外してください', 0, undoAction); break; }
          case 'unlock': { const p = t.dataset.p; App.mutate((p.length === 4 ? p + '年' : (+p.slice(5)) + '月') + 'の鍵外し', (st) => { MN.model.unlock(st, p); return true; }); App.toast('鍵を外しました', 0, undoAction); break; }
          case 'helpersettings': App.download('読み取り係の設定.json', new TextEncoder().encode(JSON.stringify({ format: 'meisai-ocr-settings', version: 1, mask: G.normalize(App.state.settings.mask), args: G.helperFlags(App.state.settings.mask) }, null, 1)), 'application/json'); App.toast('「読み取り係の設定.json」を保存しました。meisai-ocr.exe と同じフォルダに置いてください', 7000); break;
          case 'addacct': App.modal('<h2>口座・カードを足す</h2>' + accountPicker('na', 'bank') + '<p class="row"><button class="btn" data-act="saveacct">足す</button><button class="btn ghost" data-act="close">やめる</button></p>', { label: '口座・カードを足す' }); $('#na').value = '__new'; wirePicker('na'); break;
          case 'saveacct': { const ok = App.mutate('口座・カードの追加', (st) => { resolvePicker(st, 'na'); return true; }); if (ok) App.close(); break; }
          case 'delacct': { const aid = t.closest('tr').dataset.aid; App.mutate('「' + App.acctName(aid) + '」の削除', (st) => { st.accounts = st.accounts.filter((a) => a.id !== aid); return true; }); App.toast('口座を消しました', 0, undoAction); break; }
          case 'delrule': { const rid = t.closest('tr').dataset.rid; const r0 = App.state.rules.find((r) => r.id === rid); App.mutate('「' + r0.key + '」を忘れる操作', (st) => { st.rules = st.rules.filter((r) => r.id !== rid); return true; }); App.toast('「' + r0.key + '」を忘れました', 0, undoAction); break; }
          case 'savealloc': { const a = {}; $$('[data-alloc]').forEach((el) => { if (el.value !== '') a[el.dataset.alloc] = Math.max(0, Math.min(100, Math.round(+el.value))); }); let n = 0; App.mutate('仕事の割合の設定', (st) => { st.settings.allocation = a; n = MN.classify.reclassifyAll(st); return true; }); App.toast('割合を保存しました（まだ確かめていない ' + n + '件に当てました）', 0, undoAction); break; }
          case 'exprules': App.download('明細ノート_覚えた店.json', new TextEncoder().encode(JSON.stringify({ format: 'meisai-note-rules', version: 1, rules: App.state.rules, allocation: App.state.settings.allocation }, null, 1)), 'application/json'); break;
          case 'nextyear': { const y = App.state.year + 1; App.confirm(y + '年のノートに切り替えますか？', '今の ' + App.state.year + '年のノートの控えを「ダウンロード」フォルダに保存してから、口座・覚えた店・割合を引き継いだ ' + y + '年のノートに切り替えます。', '切り替える', () => { App.backup(); App.snapshot(App.state.year + '年の最後'); App.mutate(y + '年への切り替え', () => { App.state = MN.model.nextYear(App.state); App.state.settings.started = true; return true; }, { render: false }); App.go('home'); App.toast(y + '年のノートにしました', 0, undoAction); }); break; }
          case 'reset': App.confirm('記録を全部消しますか？', 'ブラウザの中の明細ノートを、はじめの状態に戻します。ファイルに保存した控えは消えません。', '全部消す', () => { App.snapshot('記録を全部消す前'); App.mutate('全部消す操作', () => { App.state = MN.model.create(new Date().getFullYear()); return true; }, { render: false, noSnap: true }); App.go('home'); App.toast('消しました', 0, undoAction); }, true); break;
          case 'wipe': App.modal('<h2>控えも含めて完全に消す</h2><p>このブラウザに保存されている、明細ノートの<b>ノート・ゴミ箱・自動の控え（前の状態に戻す）</b>と、<b>ファイルへの自動保存の覚え</b>を全部消します。</p>' +
            '<p class="bad"><b>消したあとは、どんな方法でも戻せません。</b>「戻る」「進む」の記録も消えます。とっておきたい物があれば、先に「控えをダウンロード」してください。</p>' +
            '<p class="muted small">ダウンロードした控えや、自動保存で選んだファイルそのものは消しません（そのファイルはこのパソコンに残ります）。</p>' +
            '<p><label for="wipe-in">消してよければ、<b>消す</b> と入力してください</label><br><input id="wipe-in" autocomplete="off" maxlength="10" style="width:160px"></p>' +
            '<p class="row"><button class="btn danger" data-act="wipego" disabled>完全に消す</button><button class="btn ghost" data-act="close" autofocus>やめる</button></p>' +
            '<p class="row"><button class="btn sec small" data-act="backup">控えをダウンロード</button></p>', { label: '控えも含めて完全に消す' });
            { const wi = $('#wipe-in'); wi.addEventListener('input', () => { $('#modal-body [data-act="wipego"]').disabled = !/^消す$/.test(wi.value.normalize('NFKC').trim()); }); }
            break;
          case 'wipego': { const wi = $('#wipe-in'); if (!wi || !/^消す$/.test(wi.value.normalize('NFKC').trim())) { App.toast('「消す」と入力してください'); break; } await App.wipeAll(); break; }
          default: break;
        }
      } catch (err) { App.toast(err.message || String(err), 7000); }
    });
    // 行で Enter → くわしく
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches && ev.target.matches('tr[data-menu]')) { ev.preventDefault(); App.detail(ev.target.dataset.id); } });
    $('#f-any').onchange = (ev) => { const fs = Array.from(ev.target.files); ev.target.value = ''; App.handleFiles(fs); };
    // どこにドロップしても入れる（ブラウザがファイルを開いてノートが閉じるのを防ぐ）
    document.addEventListener('dragover', (ev) => { if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) ev.preventDefault(); });
    document.addEventListener('drop', (ev) => { if (!ev.dataTransfer || !ev.dataTransfer.files.length) return; ev.preventDefault(); App.handleFiles(ev.dataTransfer.files); });
  };
})();
