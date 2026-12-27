/* 画面の土台: 状態・戻る/進む・自動の控え・ファイルへの自動保存・保存の催促・文字を大きく・右クリックの操作メニュー・キーボード */
(function () {
  'use strict';
  const U = MN.util, KEY = 'meisai-note:v1', SNAP_KEY = 'meisai-note:snaps', UI_KEY = 'meisai-note:ui';
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const App = window.App = { state: null, tab: 'home', filter: { month: '', account: '', only: false, q: '', page: 0 }, review: null, screens: {}, after: {},
    hist: MN.history.createHistory(80), dirty: false, lastFileSave: null, fileHandle: null, fileStatus: 'none', ui: {} };
  App.$ = $; App.$$ = $$;
  const now = () => U.localStamp(new Date()) + ':' + String(new Date().getSeconds()).padStart(2, '0');
  // ---- 画面の設定（このパソコンに覚える。ノートには入れない）
  try { App.ui = JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (e) { App.ui = {}; }
  App.setUi = function (k, v) { App.ui[k] = v; try { localStorage.setItem(UI_KEY, JSON.stringify(App.ui)); } catch (e) {} applyUi(); };
  function applyUi() { document.body.classList.toggle('big', !!App.ui.big); const b = $('#bigtoggle'); if (b) { b.setAttribute('aria-pressed', App.ui.big ? 'true' : 'false'); b.textContent = App.ui.big ? '文字をふつうに' : '文字を大きく'; } }
  // ---- お知らせ（「戻る」ボタン付きにもできる）
  App.toast = function (msg, ms, action) {
    const t = $('#toast'); t.innerHTML = ''; const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
    if (action) { const b = document.createElement('button'); b.className = 'btn small sec'; b.textContent = action.label; b.onclick = () => { t.classList.remove('on'); action.fn(); }; t.appendChild(b); }
    t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms || (action ? 7000 : 3600));
  };
  App.download = function (name, bytes, mime) {
    const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  // ---- 小窓
  let lastFocus = null;
  App.modal = function (html, opts) {
    lastFocus = document.activeElement; $('#modal-body').innerHTML = html; $('#modal').hidden = false; $('#modal .modal-box').setAttribute('aria-label', (opts && opts.label) || '確認');
    const f = $('#modal-body [autofocus]') || $('#modal-body input:not([type=hidden]),#modal-body select,#modal-body button'); if (f) f.focus();
  };
  App.close = function () { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; if (lastFocus && document.contains(lastFocus)) lastFocus.focus(); };
  App.go = function (tab) { App.tab = tab; App.closeMenu(); render(); window.scrollTo(0, 0); const m = $('#main'); if (m) m.focus({ preventScroll: true }); };
  // ---- 変える（戻る・進むに積む）
  App.mutate = function (label, fn, opts) {
    const previous = App.state, before = MN.model.serialize(previous);
    let r;
    try { r = fn(App.state); } catch (err) { App.state = JSON.parse(before); App.toast(err.message || String(err), 6000); return undefined; }
    if (r === false) return r;
    // ふだんの編集は同じノートを変える。開く・年の切り替え・初期化・控えの復元は全体を置き換える。
    const switchesNote = previous !== App.state;
    MN.history.record(App.hist, before, label, switchesNote);
    App.changed(opts, switchesNote);
    return r;
  };
  App.undo = function () {
    const x = MN.history.undo(App.hist, MN.model.serialize(App.state)); if (!x) { App.toast('戻せる操作はありません'); return; }
    App.state = JSON.parse(x.snap); App.changed({ noSnap: true }, x.switchesNote); App.toast(x.label + 'を戻しました');
  };
  App.redo = function () {
    const x = MN.history.redo(App.hist, MN.model.serialize(App.state)); if (!x) { App.toast('進める操作はありません'); return; }
    App.state = JSON.parse(x.snap); App.changed({ noSnap: true }, x.switchesNote); App.toast(x.label + 'をやり直しました');
  };
  // ---- 保存: ブラウザの中（すぐ）・自動の控え（数分ごと）・ファイル（選んだときだけ）
  let saveTimer = null, fileTimer = null, lastSnapAt = 0, fileGeneration = 0, revision = 0, localFileId = null;
  let localVersion = null, conflict = false, localError = '';
  App.readVersion = 0;
  App.wiping = false;
  function cancelReads() {
    App.readVersion++;
    App.queue = [];
  }
  function canSave() {
    if (conflict || App.wiping) return false;
    try { if (localStorage.getItem(KEY) === localVersion) return true; }
    catch (e) { return true; } // ブラウザ保存が制限されていてもファイルの保存は許可する
    conflict = true;
    cancelReads();
    clearTimeout(saveTimer);
    // 他のタブが使っている保存先の登録は削除しない。
    localFileId = null;
    detachFile();
    localError = '別のタブで更新または削除されたため、自動保存を止めました。控えをダウンロードしてから再読み込みしてください。';
    header();
    return false;
  }
  window.addEventListener('storage', (event) => {
    if (event.key === KEY || event.key === null) canSave();
  });
  App.changed = function (opts, switchesNote) {
    opts = opts || {};
    if (switchesNote) {
      cancelReads();
      if (canSave()) detachFile();
    }
    revision++;
    const gen = fileGeneration;
    MN.guard.setOptions(App.state.settings.mask);
    App.dirty = true;
    clearTimeout(saveTimer);
    if (switchesNote) saveLocal();
    else saveTimer = setTimeout(saveLocal, 200);
    if (!opts.noSnap && Date.now() - lastSnapAt > 3 * 60 * 1000) { App.snapshot('自動'); }
    if (App.fileHandle && App.fileStatus === 'on') { const h = App.fileHandle; clearTimeout(fileTimer); fileTimer = setTimeout(() => { if (gen === fileGeneration) App.writeFile(h); }, 1200); }
    if (opts.render !== false) render();
    else header();
  };
  function saveLocal() {
    // 保存先の印はブラウザの写しだけに付ける。ノートのファイルや控え・履歴には持ち出さない。
    const copy = localFileId ? { ...App.state, localFileId } : App.state;
    const data = MN.model.serialize(copy);
    if (!canSave()) return false;
    try {
      if (localStorage.getItem(KEY) !== localVersion) { canSave(); return false; }
      localStorage.setItem(KEY, data);
      localVersion = data;
      localError = '';
    } catch (err) { localError = 'ブラウザに未保存です。控えをダウンロードしてください。'; App.toast('ブラウザの中に保存できませんでした。「控えをダウンロード」で保存してください', 8000); }
    header();
    return !localError;
  }
  App.saveNow = saveLocal;
  // 控えも含めて完全に消す: ブラウザの中のノート・控え・自動保存の覚えを消し、戻る・進むの記録も消す（元に戻せない）
  App.wipeAll = async function () {
    if (!canSave()) return;
    // IndexedDB の削除待ちにも、消去前のファイルは読み込ませない。
    App.wiping = true;
    cancelReads();
    clearTimeout(saveTimer);
    detachFile();
    try {
      localStorage.removeItem(SNAP_KEY);
      localStorage.removeItem(KEY);
      localVersion = null;
      localError = '';
    } catch (e) {
      App.wiping = false;
      localError = 'データの消去を完了できませんでした。ブラウザの保存設定を確認してください。';
      header();
      return;
    }
    let forgotten = false;
    try {
      forgotten = await new Promise((ok) => {
        const r = indexedDB.deleteDatabase('meisai-note');
        r.onsuccess = () => ok(true);
        r.onerror = r.onblocked = () => ok(false);
      });
    } catch (e) { /* 保存先の消去を確認できない場合は下で知らせる */ }
    App.hist = MN.history.createHistory(80);
    App.state = MN.model.create(new Date().getFullYear());
    App.dirty = false; App.review = null; App._other = null; App._otherName = null; App.tab = 'home';
    App.wiping = false;
    App.close(); App.render();
    App.toast(forgotten ? '控えも含めて完全に消しました。はじめの画面に戻りました' : 'ノートと控えを消しました。保存先の登録の消去は確認できませんでした。', 6000);
  };
  App.snapshots = function () { try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); } catch (e) { return []; } };
  App.snapshot = function (label) {
    if (!App.state || !App.state.txns || !canSave()) return false;
    let list = MN.history.addSnapshot(App.snapshots(), { at: now(), label: label || '自動', count: App.state.txns.length, year: App.state.year, data: MN.model.serialize(App.state) }, { recent: 20, daily: 14 });
    while (list.length) {
      try {
        localStorage.setItem(SNAP_KEY, JSON.stringify(list));
        lastSnapAt = Date.now();
        return true;
      } catch (e) { list = list.slice(1); }
    }
    return false;
  };
  App.restoreSnapshot = function (at) {
    const s = App.snapshots().find((x) => x.at === at); if (!s) return;
    if (!App.mutate('前の状態（' + s.at.slice(5, 16) + '）に戻す操作', () => { App.state = MN.model.load(s.data); return true; }, { noSnap: true })) return;
    App.toast(s.at.slice(5, 16).replace('-', '月').replace(' ', '日 ') + ' の状態に戻しました。「戻る」で元に戻せます', 6000);
  };
  // ファイルへの自動保存（File System Access API。Chrome・Edge では file:// でも使える）
  App.fileApi = () => typeof window.showSaveFilePicker === 'function' && window.isSecureContext !== false;
  function handleStore(mode, action) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('meisai-note', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('kv', mode);
          const request = action(tx.objectStore('kv'));
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (err) { reject(err); }
        finally { db.close(); }
      };
    });
  }
  function detachFile() {
    fileGeneration++; clearTimeout(fileTimer);
    App.fileHandle = null; App.fileStatus = 'none'; App.lastFileSave = null; App.lastDownload = null;
    if (localFileId) {
      localFileId = null;
      handleStore('readwrite', (store) => store.delete('fileHandle')).catch(() => {});
    }
  }
  function refreshFileStatus() {
    if (App.tab === 'home') render();
    else header();
  }
  App.chooseFile = async function () {
    if (!canSave()) return;
    if (!App.fileApi()) { App.toast('このブラウザはファイルへの自動保存に対応していません。「控えをダウンロード」を使ってください', 7000); return; }
    const gen = fileGeneration;
    try {
      const h = await window.showSaveFilePicker({ suggestedName: '明細ノート_' + App.state.year + '.json', types: [{ description: '明細ノート', accept: { 'application/json': ['.json'] } }] });
      if (gen === fileGeneration) await App.useFileHandle(h, true);
    } catch (err) { if (gen === fileGeneration && err.name !== 'AbortError') App.toast('ファイルを選べませんでした: ' + err.message, 6000); }
  };
  App.useFileHandle = async function (h, remember) {
    if (!canSave()) return;
    detachFile();
    const gen = fileGeneration;
    App.fileHandle = h; App.fileStatus = 'on'; App.dirty = true;
    saveLocal();
    if (!await App.writeFile(h) || gen !== fileGeneration) return;
    if (remember) {
      const id = U.uid('file');
      try {
        await handleStore('readwrite', (store) => store.put({ id, handle: h }, 'fileHandle'));
        if (gen !== fileGeneration) return;
        localFileId = id;
        saveLocal();
      } catch (err) { /* 覚えられなくても今回は使える */ }
    }
    if (gen !== fileGeneration) return;
    App.toast('「' + (h.name || 'ファイル') + '」に自動で保存します', 5000);
    refreshFileStatus();
  };
  // 先の書き込みが後の編集を上書きしないように、同時には書き込まない。
  let writes = Promise.resolve();
  App.writeFile = function (h = App.fileHandle) {
    const gen = fileGeneration;
    const current = () => gen === fileGeneration && h === App.fileHandle && App.fileStatus === 'on' && canSave();
    writes = writes.then(async () => {
      if (!h || !current()) return false;
      const rev = revision;
      let stream;
      try {
        const data = MN.model.serialize(App.state);
        stream = await h.createWritable();
        if (!current()) { await stream.abort(); return false; }
        await stream.write(data);
        if (!current()) { await stream.abort(); return false; }
        await stream.close();
        if (!current()) return false;
        App.lastFileSave = now();
        if (revision === rev) App.dirty = false;
        header();
        return true;
      } catch (err) {
        if (stream) { try { await stream.abort(); } catch (e) { /* すでに閉じている */ } }
        if (current()) {
          App.fileStatus = 'paused';
          App.toast('ファイルに保存できませんでした。「自動保存を再開」を押してください', 7000);
          refreshFileStatus();
        }
        return false;
      }
    });
    return writes;
  };
  App.resumeFile = async function () {
    if (!canSave()) return;
    const h = App.fileHandle, gen = fileGeneration;
    if (!h) return App.chooseFile();
    try {
      const p = await h.requestPermission({ mode: 'readwrite' });
      if (gen !== fileGeneration) return;
      if (p !== 'granted') {
        App.toast('自動保存は停止中です。保存先を選び直すか「控えをダウンロード」で保存してください', 7000);
        return;
      }
      App.fileStatus = 'on';
      if (await App.writeFile(h) && gen === fileGeneration) { App.toast('ファイルへの自動保存を再開しました'); refreshFileStatus(); }
    } catch (err) { if (gen === fileGeneration) App.chooseFile(); }
  };
  async function restoreHandle() {
    if (!App.fileApi() || !localFileId) return;
    const gen = fileGeneration;
    try {
      const saved = await handleStore('readonly', (store) => store.get('fileHandle'));
      // ブラウザに残った保存先だけでは、今のノート用か確かめられない。
      if (gen !== fileGeneration || !saved || saved.id !== localFileId) return;
      const h = saved.handle;
      const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'prompt';
      if (gen !== fileGeneration || !canSave()) return;
      App.fileHandle = h; App.fileStatus = p === 'granted' ? 'on' : 'paused';
      if (App.dirty && App.fileStatus === 'on') App.writeFile(h);
      refreshFileStatus();
    } catch (e) { /* 保存先は選び直せる */ }
  }
  App.backup = function () {
    if (App.wiping) return;
    const savedLocally = !App.fileHandle && saveLocal();
    App.download('明細ノート_' + App.state.year + '_控え_' + U.localStamp().replace(/[-: ]/g, '').slice(0, 12) + '.json', new TextEncoder().encode(MN.model.serialize(App.state)), 'application/json');
    App.lastDownload = now();
    if (savedLocally) App.dirty = false;
    refreshFileStatus(); App.toast('控えのダウンロードを始めました。保存先でファイルを確認してください');
  };
  // ---- 上の帯（戻る・進む・保存の状態・文字を大きく）とタブ
  App.useBiz = () => App.state.settings.mode !== 'household';
  App.acctName = (id) => { const a = App.state.accounts.find((x) => x.id === id); return a ? a.name : '（不明）'; };
  function header() {
    if (!App.state) return;
    const st = App.state, s = MN.model.stats(st);
    const u = $('#undo'), r = $('#redo');
    u.disabled = !MN.history.canUndo(App.hist); r.disabled = !MN.history.canRedo(App.hist);
    u.title = u.disabled ? '戻せる操作はありません' : '「' + App.hist.undo[App.hist.undo.length - 1].label + '」を戻す（Ctrl+Z）';
    r.title = r.disabled ? '進める操作はありません' : '「' + App.hist.redo[App.hist.redo.length - 1].label + '」をやり直す（Ctrl+Y）';
    const fileRow = $('#file-row'); if (fileRow) fileRow.innerHTML = App.fileRow();
    const fs = $('#filestate');
    if (App.fileHandle && App.fileStatus === 'on' && App.dirty) fs.innerHTML = '<span class="warnt">ファイルへの保存待ち</span>';
    else if (App.fileHandle && App.fileStatus === 'on') fs.innerHTML = '<span class="ok">● ファイルに自動保存中</span>' + (App.lastFileSave ? ' <span class="muted">' + App.lastFileSave.slice(11, 16) + '</span>' : '');
    else if (App.fileHandle && App.fileStatus === 'paused') fs.innerHTML = '<button class="btn small" data-act="resumefile">自動保存を再開</button>';
    else fs.innerHTML = '<span class="' + (App.dirty && s.count ? 'warnt' : 'muted') + '">' + (App.lastDownload ? '最後の控え（ダウンロード開始） ' + App.lastDownload.slice(5, 16).replace('-', '/') : (s.count ? 'まだファイルに保存していません' : '')) + '</span>' + (s.count ? ' <button class="btn small" data-act="backup" title="今のノートをファイルに保存します（ダウンロード）">控えを保存</button>' : '');
    if (localError) {
      if (conflict) fs.innerHTML = '';
      fs.innerHTML += '<span class="warnt" role="alert">' + localError + '</span> <button class="btn small" data-act="backup">控えをダウンロード</button>';
    }
    $('#who').textContent = st.settings.started || s.count ? st.year + '年' + (st.demo ? '（練習用）' : '') : '';
    const tabs = $$('#tabs [data-tab]');
    tabs.forEach((b) => { const on = b.dataset.tab === App.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const tx = $('#tabs [data-tab="txns"] .badge'); if (tx) { tx.textContent = s.weak || ''; tx.hidden = !s.weak; }
    $('#tabs [data-tab="journal"]').hidden = !App.useBiz();
    $('#tabs').hidden = !(st.settings.started || s.count);
    const hb = $('#helpbtn'); if (hb) hb.hidden = App.tab === 'guide'; if (App.guideBar) App.guideBar();
  }
  App.header = header;
  function render() {
    if (!App.state) return;
    header();
    const fn = App.screens[App.tab] || App.screens.home; $('#main').innerHTML = fn();
    if (App.after[App.tab]) App.after[App.tab]();
  }
  App.render = render;
  // ---- 操作メニュー（右クリック・長押し・Shift+F10・「操作」ボタン）
  let menuFor = null;
  App.openMenu = function (items, x, y, owner) {
    App.closeMenu(); const m = $('#cmenu'); menuFor = owner || null;
    m.innerHTML = items.map((it, i) => it.head ? '<div class="mhead" role="presentation">' + U.esc(it.head) + '</div>' : it.sep ? '<div class="msep" role="separator"></div>' : '<button role="menuitem" data-mi="' + i + '"' + (it.disabled ? ' disabled' : '') + (it.danger ? ' class="danger"' : '') + '>' + U.esc(it.label) + (it.hint ? '<small>' + U.esc(it.hint) + '</small>' : '') + '</button>').join('');
    m.hidden = false; m._items = items;
    const w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 8)) + 'px'; m.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 8)) + 'px';
    const f = $('#cmenu button:not([disabled])'); if (f) f.focus();
  };
  App.closeMenu = function () { const m = $('#cmenu'); if (!m || m.hidden) return; m.hidden = true; m.innerHTML = ''; if (menuFor && document.contains(menuFor)) menuFor.focus(); menuFor = null; };
  function menuKeys(ev) {
    const m = $('#cmenu'); if (m.hidden) return false;
    const btns = $$('#cmenu button:not([disabled])'); const i = btns.indexOf(document.activeElement);
    if (ev.key === 'Escape') { App.closeMenu(); return true; }
    if (ev.key === 'ArrowDown') { (btns[i + 1] || btns[0]).focus(); return true; }
    if (ev.key === 'ArrowUp') { (btns[i - 1] || btns[btns.length - 1]).focus(); return true; }
    if (ev.key === 'Home') { btns[0].focus(); return true; } if (ev.key === 'End') { btns[btns.length - 1].focus(); return true; }
    if (ev.key === 'Tab') { App.closeMenu(); return false; }
    return false;
  }
  function boot() {
    document.addEventListener('click', (ev) => {
      const mi = ev.target.closest('#cmenu [data-mi]');
      if (mi) { const it = $('#cmenu')._items[+mi.dataset.mi]; App.closeMenu(); if (it && it.fn) setTimeout(() => it.fn(), 0); return; }
      if (!ev.target.closest('#cmenu')) App.closeMenu();
    });
    document.addEventListener('contextmenu', (ev) => {
      const row = ev.target.closest('[data-menu]'); if (!row || !App.rowMenu) return;
      ev.preventDefault(); App.rowMenu(row, ev.clientX, ev.clientY, String(window.getSelection ? window.getSelection() : ''));
    });
    // 長押し（タッチ）
    let lp = null;
    document.addEventListener('touchstart', (ev) => { const row = ev.target.closest('[data-menu]'); if (!row) return; const t = ev.touches[0]; lp = setTimeout(() => { lp = null; App.rowMenu(row, t.clientX, t.clientY, String(window.getSelection())); }, 550); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach((n) => document.addEventListener(n, () => { if (lp) { clearTimeout(lp); lp = null; } }, { passive: true }));
    document.addEventListener('keydown', (ev) => {
      if (menuKeys(ev)) { ev.preventDefault(); return; }
      const inText = ev.target.closest && ev.target.closest('input[type=text],input:not([type]),input[type=number],input[type=date],textarea,[contenteditable]');
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !inText) {
        const k = ev.key.toLowerCase();
        if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); App.undo(); return; }
        if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); App.redo(); return; }
      }
      if (ev.key === 'Escape' && !$('#modal').hidden) { App.close(); return; }
      if ((ev.key === 'F10' && ev.shiftKey) || ev.key === 'ContextMenu') {
        const row = ev.target.closest && ev.target.closest('[data-menu]'); if (row && App.rowMenu) { ev.preventDefault(); const r = row.getBoundingClientRect(); App.rowMenu(row, r.left + 40, r.bottom, String(window.getSelection())); }
      }
    });
    window.addEventListener('beforeunload', (ev) => {
      if (App.dirty && App.state && !App.wiping && (!saveLocal() || App.fileHandle || App.state.txns.length)) {
        ev.preventDefault(); ev.returnValue = ''; return '';
      }
    });
    $('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') App.close(); });
    $('#undo').onclick = () => App.undo(); $('#redo').onclick = () => App.redo();
    $('#bigtoggle').onclick = () => App.setUi('big', !App.ui.big);
    const setH = () => document.documentElement.style.setProperty('--hdr', $('.top').offsetHeight + 'px'); setH(); window.addEventListener('resize', setH); new MutationObserver(setH).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('DOMContentLoaded', () => {
    let st = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const copy = JSON.parse(raw.replace(/^\uFEFF/, ''));
        st = MN.model.load(copy);
        localVersion = raw;
        if (typeof copy.localFileId === 'string') localFileId = copy.localFileId;
      }
    } catch (err) { st = null; }
    App.state = st || MN.model.create(new Date().getFullYear());
    if (st) App.dirty = false;
    MN.guard.setOptions(App.state.settings.mask);
    applyUi(); boot(); App.bind(); restoreHandle(); render();
  });
})();
