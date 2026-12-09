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
    const before = MN.model.serialize(App.state);
    let r;
    try { r = fn(App.state); } catch (err) { App.state = JSON.parse(before); App.toast(err.message || String(err), 6000); return undefined; }
    if (r === false) return r;
    MN.history.record(App.hist, before, label);
    App.changed(opts);
    return r;
  };
  App.undo = function () {
    const x = MN.history.undo(App.hist, MN.model.serialize(App.state)); if (!x) { App.toast('戻せる操作はありません'); return; }
    App.state = JSON.parse(x.snap); App.changed({ noSnap: true }); App.toast(x.label + 'を戻しました');
  };
  App.redo = function () {
    const x = MN.history.redo(App.hist, MN.model.serialize(App.state)); if (!x) { App.toast('進める操作はありません'); return; }
    App.state = JSON.parse(x.snap); App.changed({ noSnap: true }); App.toast(x.label + 'をやり直しました');
  };
  // ---- 保存: ブラウザの中（すぐ）・自動の控え（数分ごと）・ファイル（選んだときだけ）
  let saveTimer = null, fileTimer = null, lastSnapAt = 0, saveGen = 0;
  App.changed = function (opts) {
    opts = opts || {};
    const gen = saveGen;
    MN.guard.setOptions(App.state.settings.mask);
    App.dirty = true;
    clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (gen === saveGen) saveLocal(); }, 200);
    if (!opts.noSnap && Date.now() - lastSnapAt > 3 * 60 * 1000) { App.snapshot('自動'); }
    if (App.fileHandle && App.fileStatus === 'on') { const h = App.fileHandle; clearTimeout(fileTimer); fileTimer = setTimeout(() => { if (gen === saveGen) App.writeFile(h); }, 1200); }
    if (opts.render !== false) render();
    else header();
  };
  function saveLocal() { try { localStorage.setItem(KEY, MN.model.serialize(App.state)); } catch (err) { App.toast('ブラウザの中に保存できませんでした。「控えをダウンロード」で保存してください', 8000); } header(); }
  App.saveNow = saveLocal;
  // 控えも含めて完全に消す: ブラウザの中のノート・控え・自動保存の覚えを消し、戻る・進むの記録も消す（元に戻せない）
  App.wipeAll = async function () {
    saveGen++; clearTimeout(saveTimer); clearTimeout(fileTimer);
    App.fileHandle = null; App.fileStatus = 'none'; App.lastFileSave = null;
    try { localStorage.removeItem(KEY); localStorage.removeItem(SNAP_KEY); } catch (e) { /* 何もしない */ }
    try { await new Promise((ok) => { const r = indexedDB.deleteDatabase('meisai-note'); r.onsuccess = r.onerror = r.onblocked = () => ok(); }); } catch (e) { /* 何もしない */ }
    App.hist = MN.history.createHistory(80);
    App.state = MN.model.create(new Date().getFullYear());
    App.dirty = false; App.review = null; App.queue = []; App.tab = 'home';
    App.close(); App.render();
    App.toast('控えも含めて完全に消しました。はじめの画面に戻りました', 6000);
  };
  App.snapshots = function () { try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); } catch (e) { return []; } };
  App.snapshot = function (label) {
    if (!App.state || !App.state.txns) return;
    lastSnapAt = Date.now();
    let list = MN.history.addSnapshot(App.snapshots(), { at: now(), label: label || '自動', count: App.state.txns.length, year: App.state.year, data: MN.model.serialize(App.state) }, { recent: 20, daily: 14 });
    for (let i = 0; i < 40; i++) { try { localStorage.setItem(SNAP_KEY, JSON.stringify(list)); return; } catch (e) { if (list.length <= 1) return; list = list.slice(1); } }
  };
  App.restoreSnapshot = function (at) {
    const s = App.snapshots().find((x) => x.at === at); if (!s) return;
    App.mutate('前の状態（' + s.at.slice(5, 16) + '）に戻す操作', () => { App.state = MN.model.load(s.data); return true; }, { noSnap: true });
    App.toast(s.at.slice(5, 16).replace('-', '月').replace(' ', '日 ') + ' の状態に戻しました。「戻る」で元に戻せます', 6000);
  };
  // ファイルへの自動保存（File System Access API。Chrome・Edge では file:// でも使える）
  App.fileApi = () => typeof window.showSaveFilePicker === 'function' && window.isSecureContext !== false;
  function idb() { return new Promise((ok, ng) => { const r = indexedDB.open('meisai-note', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); }); }
  async function idbSet(k, v) { const db = await idb(); return new Promise((ok, ng) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = () => ng(tx.error); }); }
  async function idbGet(k) { const db = await idb(); return new Promise((ok, ng) => { const tx = db.transaction('kv', 'readonly'); const q = tx.objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); }); }
  App.chooseFile = async function () {
    if (!App.fileApi()) { App.toast('このブラウザはファイルへの自動保存に対応していません。「控えをダウンロード」を使ってください', 7000); return; }
    try {
      const h = await window.showSaveFilePicker({ suggestedName: '明細ノート_' + App.state.year + '.json', types: [{ description: '明細ノート', accept: { 'application/json': ['.json'] } }] });
      await App.useFileHandle(h, true);
    } catch (err) { if (err && err.name !== 'AbortError') App.toast('ファイルを選べませんでした: ' + err.message, 6000); }
  };
  App.useFileHandle = async function (h, remember) {
    App.fileHandle = h; App.fileStatus = 'on';
    if (remember) { try { await idbSet('fileHandle', h); } catch (e) { /* 覚えられなくても今回は使える */ } }
    await App.writeFile(); App.toast('「' + (h.name || 'ファイル') + '」に自動で保存します', 5000);
  };
  App.writeFile = async function (h) {
    h = h || App.fileHandle;
    if (!h || h !== App.fileHandle) return;
    const data = MN.model.serialize(App.state);
    try { const w = await h.createWritable(); await w.write(data); await w.close(); if (h !== App.fileHandle) return; App.lastFileSave = now(); App.dirty = false; App.fileStatus = 'on'; }
    catch (err) { App.fileStatus = 'paused'; App.toast('ファイルに保存できませんでした。「自動保存を再開」を押してください', 7000); }
    header();
  };
  App.resumeFile = async function () {
    if (!App.fileHandle) return App.chooseFile();
    try { const p = await App.fileHandle.requestPermission({ mode: 'readwrite' }); if (p === 'granted') { App.fileStatus = 'on'; await App.writeFile(); App.toast('ファイルへの自動保存を再開しました'); } } catch (err) { App.chooseFile(); }
    render();
  };
  async function restoreHandle() {
    if (!App.fileApi()) return;
    try { const h = await idbGet('fileHandle'); if (!h) return; App.fileHandle = h; const p = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'prompt'; App.fileStatus = p === 'granted' ? 'on' : 'paused'; header(); } catch (e) { /* 何もしない */ }
  }
  App.backup = function () {
    App.download('明細ノート_' + App.state.year + '_控え_' + U.localStamp().replace(/[-: ]/g, '').slice(0, 12) + '.json', new TextEncoder().encode(MN.model.serialize(App.state)), 'application/json');
    App.lastFileSave = now(); App.dirty = false; header(); App.toast('控えを「ダウンロード」フォルダに保存しました');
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
    const fs = $('#filestate');
    if (App.fileHandle && App.fileStatus === 'on') fs.innerHTML = '<span class="ok">● ファイルに自動保存中</span>' + (App.lastFileSave ? ' <span class="muted">' + App.lastFileSave.slice(11, 16) + '</span>' : '');
    else if (App.fileHandle && App.fileStatus === 'paused') fs.innerHTML = '<button class="btn small" data-act="resumefile">自動保存を再開</button>';
    else fs.innerHTML = '<span class="' + (App.dirty && s.count ? 'warnt' : 'muted') + '">' + (App.lastFileSave ? '最後の控え ' + App.lastFileSave.slice(5, 16).replace('-', '/') : (s.count ? 'まだファイルに保存していません' : '')) + '</span>' + (s.count ? ' <button class="btn small" data-act="backup" title="今のノートをファイルに保存します（ダウンロード）">控えを保存</button>' : '');
    $('#who').textContent = st.started || s.count ? st.year + '年' + (st.demo ? '（練習用）' : '') : '';
    const tabs = $$('#tabs [data-tab]');
    tabs.forEach((b) => { const on = b.dataset.tab === App.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const tx = $('#tabs [data-tab="txns"] .badge'); if (tx) { tx.textContent = s.weak || ''; tx.hidden = !s.weak; }
    $('#tabs [data-tab="journal"]').hidden = !App.useBiz();
    $('#tabs').hidden = !(st.started || s.count);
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
      if (App.dirty && !(App.fileHandle && App.fileStatus === 'on') && App.state && App.state.txns.length) { ev.preventDefault(); ev.returnValue = ''; return ''; }
    });
    $('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') App.close(); });
    $('#undo').onclick = () => App.undo(); $('#redo').onclick = () => App.redo();
    $('#bigtoggle').onclick = () => App.setUi('big', !App.ui.big);
    const setH = () => document.documentElement.style.setProperty('--hdr', $('.top').offsetHeight + 'px'); setH(); window.addEventListener('resize', setH); new MutationObserver(setH).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  window.addEventListener('DOMContentLoaded', () => {
    let st = null;
    try { const raw = localStorage.getItem(KEY); if (raw) st = MN.model.load(raw); } catch (err) { st = null; }
    App.state = st || MN.model.create(new Date().getFullYear());
    if (st) App.dirty = false;
    MN.guard.setOptions(App.state.settings.mask);
    applyUi(); boot(); App.bind(); restoreHandle(); render();
  });
})();
