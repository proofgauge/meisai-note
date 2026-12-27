'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const KEY = 'meisai-note:v1';
const tick = () => new Promise(resolve => setImmediate(resolve));
const note = id => ({ id, format: 'meisai-note', settings: {}, year: 2000, txns: id ? [{}] : [] });
const file = id => ({ name: 'test.json', bytes: new TextEncoder().encode(JSON.stringify(note(id))) });

function session() {
  const nodes = new Map(), records = new Map(), reads = [], events = {}, downloads = [];
  function el(key) {
    if (!nodes.has(key)) nodes.set(key, {
      hidden: true, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, click() {},
      style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, focus() {}
    });
    return nodes.get(key);
  }
  const win = {
    MN: {
      util: { esc: String, localStamp: () => '2000-01-01 01:00' },
      history: { createHistory: () => ({}), record() {}, canUndo: () => false, canRedo: () => false,
        addSnapshot: (items, current) => [...items, current] },
      model: { create: () => note(null), serialize: JSON.stringify, load: JSON.parse, stats: s => ({ count: s.txns.length }) },
      guard: { setOptions() {} }, sjis: { decode: bytes => ({ text: new TextDecoder().decode(bytes) }) }
    },
    Blob, TextEncoder, URL: { createObjectURL(blob) { downloads.push(blob); return 'blob:test'; } },
    document: {
      querySelector: el, querySelectorAll: () => [], body: el('body'), documentElement: el('root'),
      addEventListener() {}, createElement: el
    },
    localStorage: { getItem: k => records.get(k) ?? null, setItem: (k, v) => records.set(k, v),
      removeItem: k => records.delete(k) },
    MutationObserver: class { observe() {} },
    FileReader: class {
      readAsArrayBuffer(source) {
        reads.push({
          finish: () => { this.result = source.bytes; this.onload(); },
          fail: () => { this.error = new Error('read'); this.onerror(); }
        });
      }
    },
    setTimeout() {}, clearTimeout() {}, scrollTo() {}, addEventListener(type, fn) { events[type] = fn; }
  };
  win.window = win;
  for (const name of ['core.js', 'screens2.js', 'actions.js']) {
    runInNewContext(readFileSync(require.resolve('../app/' + name), 'utf8'), win);
  }
  const A = win.App;
  A.screens.home = A.fileRow = () => '';
  A.bind = () => {};
  events.DOMContentLoaded();
  return { A, win, reads, records, events, downloads, el };
}

test('消去後に届いたファイルを破棄し、次のファイルは同じ画面で開ける', async () => {
  const { A, reads, records } = session();
  A.state = note('old'); A.saveNow();
  A.handleFiles([file('delayed'), file('queued')]);
  await A.wipeAll();
  reads.shift().finish(); await tick();
  assert.equal(records.size, 0);
  assert.equal(A.state.id, null);
  assert.equal(reads.length, 0);
  assert.equal(A.queue.length, 0);
  A.handleFiles([file('fresh')]);
  reads.shift().finish(); await tick();
  assert.equal(JSON.parse(records.get(KEY)).id, 'fresh');
});

test('保存先の登録の削除を待つ間も読込結果を書き戻さない', async () => {
  const { A, win, reads, records } = session();
  const deletion = {};
  win.indexedDB = { deleteDatabase: () => deletion };
  A.saveNow();
  A.handleFiles([file('old')]);
  const clearing = A.wipeAll();
  reads.shift().finish(); await tick();
  A.handleFiles([file('during')]);
  assert.equal(reads.length, 0);
  assert.equal(records.size, 0);
  deletion.onsuccess(); await clearing;
  assert.equal(records.size, 0);
});

test('切り替え前のファイルが届いても、新しく選んだ読込を妨げない', async () => {
  const { A, reads, records } = session();
  A.handleFiles([file('old')]);
  A.mutate('switch', () => { A.state = note(null); return true; });
  A.handleFiles([file('recent')]);
  assert.equal(reads.length, 2);
  reads[0].finish(); await tick();
  assert.equal(A.state.id, null);
  reads[1].finish(); await tick();
  assert.equal(JSON.parse(records.get(KEY)).id, 'recent');
});

test('失敗した読み込みの後は同じノートの次のファイルを処理する', async () => {
  const { A, reads, records } = session();
  A.handleFiles([file('bad'), file('good')]);
  reads.shift().fail(); await tick();
  assert.equal(reads.length, 1);
  reads.shift().finish(); await tick();
  assert.equal(JSON.parse(records.get(KEY)).id, 'good');
});

test('ダウンロードの開始とファイルへの書き込み完了を分ける', async () => {
  const { A, downloads, el, records } = session();
  A.state = note('pending'); A.dirty = true;
  A.backup();
  assert.equal(JSON.parse(records.get(KEY)).id, 'pending');
  assert.equal(JSON.parse(await downloads[0].text()).id, 'pending');
  assert.equal(A.lastFileSave, null);
  assert.match(el('#filestate').innerHTML, /ダウンロード開始/);
  A.fileHandle = {}; A.fileStatus = 'on'; A.dirty = true;
  A.backup();
  assert.equal(A.lastFileSave, null);
  assert.equal(A.dirty, true);
});

test('容量不足のとき控えのダウンロードだけで未保存の警告を解除しない', () => {
  const { A, win, events, el } = session();
  win.localStorage.setItem = () => { throw new Error('quota'); };
  A.state = note('unsaved'); A.dirty = true;
  assert.equal(A.snapshot('manual'), false);
  A.backup();
  assert.equal(A.dirty, true);
  assert.match(el('#filestate').innerHTML, /未保存/);
  let warned = false;
  events.beforeunload({ preventDefault() { warned = true; } });
  assert.equal(warned, true);
});

test('最後の行を消してすぐ閉じるときにも端末に反映する', () => {
  const { A, records, events } = session();
  A.state = note('first'); A.saveNow();
  A.mutate('remove', st => { st.txns = []; return true; });
  events.beforeunload({ preventDefault() {} });
  assert.deepEqual(JSON.parse(records.get(KEY)).txns, []);
});

for (const attachment of [
  { name: '見本.PDF', type: '' },
  { name: '拡張子なし', type: 'application/pdf' },
  { name: '仮の明細.csv', type: 'image/png' }
]) {
  test('添付ファイルを読み込む前に本体だけで使える手段を表示する ' + attachment.name, async () => {
    const { A, reads, records, el } = session();
    const before = [...records];
    A.handleFiles([attachment]);
    await tick();
    assert.equal(reads.length, 0);
    assert.deepEqual([...records], before);
    assert.equal(el('#modal').hidden, false);
    const html = el('#modal-body').innerHTML;
    assert.ok(html.includes(attachment.name));
    assert.match(html, /コピーして貼り付ける/);
    assert.match(html, /外部サービスに送らない/);
    assert.match(html, /実行せず/);
    assert.doesNotMatch(html, /SKILL[.]md|Grok Bot|ダブルクリック/);
  });
}
