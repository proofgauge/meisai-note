// 配布 zip を展開し、file:// で 明細ノート.html をヘッドレス Chrome で実際に操作する確認（依存なし）。v0.2: 1つの入口・戻る/進む・ゴミ箱・控え・鍵・右クリックの操作・番号の伏せ方
// 使い方: npm run release && node scripts/e2e.mjs
//  - file:// が制限された環境では npm run e2e -- --loopback で配布HTMLを確認（file:// の検査は行わない）
//  - 日本語と空白を含む場所に展開して開く。外部への通信が1件も起きないこと（Network のログ＋CSP）
//  - CSV（Shift_JIS・UTF-8・見出しなし）、貼り付け、読み取り結果、Grok の JSON（だめな物ははじく）、直すと覚える、
//    書き出し（実際にダウンロードして中身を検査）、保存と読み込み、番号の伏せ方、データを守る仕組み
//  - 画面写真を docs/screenshots/ に保存する
import { createServer } from 'node:http';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL, fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { launch } from './cdp.mjs';
const require = createRequire(import.meta.url);
const MN = require('../src/index.js'); const { unzip } = require('./zip.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ver = require('../package.json').version;
const shots = path.join(root, 'docs', 'screenshots'); fs.mkdirSync(shots, { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'meisai-e2e-'));
const base = path.join(work, '明細ノート 検証 フォルダ'); fs.mkdirSync(base);
const zipPath = path.join(root, 'release', 'meisai-note-v' + ver + '.zip');
if (!fs.existsSync(zipPath)) { console.error('先に npm run release を実行してください'); process.exit(2); }
for (const [name, data] of Object.entries(unzip(fs.readFileSync(zipPath)))) { const p = path.join(base, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); }
const dir = path.join(base, 'meisai-note-v' + ver); const ex = (n) => path.join(dir, 'examples', n);
const html = path.join(dir, '明細ノート.html');
const loopback = process.argv.includes('--loopback');
let url = pathToFileURL(html).href;
const server = loopback ? createServer((req, res) => {
  if (req.url === '/favicon.ico') { res.writeHead(204).end(); return; }
  if (req.url !== '/note.html') { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(fs.readFileSync(html));
}) : null;
const dl = path.join(work, 'ダウンロード'); fs.mkdirSync(dl);

let pass = 0, fail = 0; const results = [];
const ok = (name, cond, detail) => { results.push((cond ? '✓ ' : '✗ ') + name + (cond || !detail ? '' : ' — ' + detail)); cond ? pass++ : fail++; };
const J = (x) => JSON.stringify(x);
const b = await launch({ profile: path.join(work, 'profile'), width: 1280, height: 900 });
if (server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  url = 'http://127.0.0.1:' + server.address().port + '/note.html';
  console.log('ローカルHTTPで確認します。file:// での動作は未確認です。');
}
// 管理端末の拡張機能が画面に追加するローカル画像は、外部通信と分けて集計する。
// 配布HTML自体から拡張機能を参照していないことも別途確認する。
let extensionImages = 0;
function extensionImage(event) {
  const req = event.request;
  return loopback && event.type === 'Image' && req.method === 'GET' && !req.postData &&
    /^chrome-extension:\/\/[a-p]{32}\/[a-zA-Z0-9_./-]+\.(?:png|svg|webp)$/.test(req.url);
}
const external = [], errors = [];
b.on((m) => {
  if (m.method === 'Network.requestWillBeSent' && extensionImage(m.params)) { extensionImages++; return; }
  if (m.method === 'Network.requestWillBeSent') { const u = m.params.request.url; if (!/^(file|data|blob|about):/.test(u) && !(loopback && (u === url || u === new URL('/favicon.ico', url).href))) external.push(u); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
  if (m.method === 'Page.javascriptDialogOpening') b.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
});
await b.send('Runtime.enable'); await b.send('Page.enable'); await b.send('Network.enable');
try { await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); } catch { await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); }
await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
const snap = async (f) => { await b.eval('(()=>{const t=document.querySelector("#toast");t.classList.remove("on")})()'); await sleep(250); await b.shot(f); };
const txCount = () => b.eval('App.state.txns.length');
const toast = () => b.eval('document.querySelector("#toast").textContent');
const modalOpen = () => b.eval('!document.querySelector("#modal").hidden');
const modalText = () => b.eval('document.querySelector("#modal").hidden ? "" : document.querySelector("#modal-body").innerText');
const menuText = () => b.eval('document.querySelector("#cmenu").hidden ? "" : document.querySelector("#cmenu").innerText');
async function download(sel, timeout = 8000) {
  const before = new Set(fs.readdirSync(dl));
  await b.click(sel);
  const d = Date.now() + timeout;
  while (Date.now() < d) { const f = fs.readdirSync(dl).filter((x) => !before.has(x) && !x.endsWith('.crdownload')); if (f.length) { await sleep(200); return { name: f[0], path: path.join(dl, f[0]), bytes: new Uint8Array(fs.readFileSync(path.join(dl, f[0]))) }; } await sleep(100); }
  throw new Error('ダウンロードされませんでした: ' + sel);
}
const exp = (kind) => download('[data-act="exp"][data-kind="' + kind + '"]');
async function intake(files) { await b.click('[data-tab="intake"]'); await b.setFiles('#f-any', files); }
let lastDef = '';
async function importCsv(file, newName, kind, use, how) {
  await intake([ex(file)]);
  await b.waitFor('!document.querySelector("#modal").hidden && !!document.querySelector("#pv-acct")');
  lastDef = await b.eval('document.querySelector("#pv-acct").value + "|" + document.querySelector("#pv-acct-name").value');
  if (newName) { await b.setValue('#pv-acct', '__new'); await b.setValue('#pv-acct-name', newName); await b.setValue('#pv-acct-kind', kind); if (use) await b.setValue('#pv-acct-use', use); }
  const info = await modalText();
  if (how) await b.click('input[name="pv-how"][value="' + how + '"]');
  await b.click('[data-act="commitstmt"]'); await sleep(250);
  return info;
}
const rowId = (q) => b.eval('(App.state.txns.find(t=>' + q + ')||{}).id');
async function openRowMenu(id, how) {
  await b.eval('App.closeMenu()'); await b.click('[data-tab="txns"]');
  await b.eval('App.filter={month:"",account:"",only:false,q:App.state.txns.find(t=>t.id===' + J(id) + ').desc,page:0};App.render()');
  const sel = 'tr[data-id="' + id + '"]';
  await b.waitFor('!!document.querySelector(' + J(sel) + ')');
  if (how === 'key') await b.eval('(()=>{const r=document.querySelector(' + J(sel) + ');r.scrollIntoView({block:"center"});r.focus();r.dispatchEvent(new KeyboardEvent("keydown",{key:"F10",shiftKey:true,bubbles:true,cancelable:true}))})()');
  else if (how === 'button') await b.click(sel + ' [data-act="rowmenu"]');
  else await b.eval('(()=>{const r=document.querySelector(' + J(sel) + ');r.scrollIntoView({block:"center"});const q=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:q.left+200,clientY:q.top+10}))})()');
  await sleep(150);
}
const menuClick = (label) => b.clickText('#cmenu button', label);

try {
  await b.goto(url);
  await b.waitFor('typeof App === "object" && !!document.querySelector("#main").textContent');
  ok(loopback ? 'ローカルHTTPで配布HTMLを開ける' : 'file:// で開ける（日本語と空白を含むフォルダ）', (await b.eval('document.title')).includes('明細ノート'));
  const csp = await b.eval('document.querySelector("meta[http-equiv=Content-Security-Policy]").content');
  ok('CSP で通信先を持たない（connect-src none）', /connect-src 'none'/.test(csp), csp);
  ok('はじめに「家計だけ / 個人事業もある」の2つだけを聞く', await b.eval('document.querySelectorAll("[data-act=start]").length===2 && /家計だけ/.test(document.querySelector("#main").innerText) && /個人事業もある/.test(document.querySelector("#main").innerText)'));
  ok('「戻る」「進む」が上にいつもあり、使えないときは灰色（押せない）', await b.eval('(()=>{const u=document.querySelector("#undo"),r=document.querySelector("#redo");return u.disabled&&r.disabled&&/戻る/.test(u.textContent)&&/進む/.test(r.textContent)&&!!u.querySelector(".ico")})()'));
  await snap(path.join(shots, '01-はじめの質問.png'));
  const fsa = await b.eval('({api: typeof window.showSaveFilePicker === "function", secure: window.isSecureContext, proto: location.protocol})');
  ok((loopback ? 'ローカルHTTP' : 'file://') + ' でもファイルへの自動保存の仕組み（File System Access API）が使える状態', fsa.api && fsa.secure && fsa.proto === (loopback ? 'http:' : 'file:'), J(fsa));

  await b.setValue('#h-year', '2026'); await b.click('[data-act="start"][data-mode="both"]'); await sleep(200);
  ok('「個人事業もある」で始めると、そのまま「入れる」画面になる', (await b.eval('App.state.year')) === 2026 && (await b.eval('App.state.settings.mode')) === 'both' && (await b.eval('App.tab')) === 'intake');
  ok('入れる画面は、ドロップする場所とボタンが1つだけ', await b.eval('document.querySelectorAll("#drop").length===1 && document.querySelectorAll("input[type=file]").length===1'));

  // 1つの入口: CSV（種類は中身で見分ける）
  const i1 = await importCsv('みどり銀行_入出金明細（三菱UFJ形式・Shift_JIS）.csv', 'みどり銀行 普通', 'bank', 'household');
  const n1 = await txCount();
  ok('1つの入口で三菱UFJ形式の CSV（Shift_JIS）を見分けて入れられる', /三菱UFJ/.test(i1) && /Shift_JIS/.test(i1) && n1 > 40, i1.slice(0, 120) + ' n=' + n1);
  await intake([ex('みどりカード_明細（楽天カード形式）.csv')]);
  await b.waitFor('!!document.querySelector("#pv-acct")');
  await b.setValue('#pv-acct', '__new'); await b.setValue('#pv-acct-name', 'みどりカード'); await b.setValue('#pv-acct-kind', 'card'); await b.setValue('#pv-acct-use', 'household');
  await snap(path.join(shots, '02-明細を入れる前の確認.png'));
  await b.click('[data-act="commitstmt"]'); await sleep(250);
  const n2 = await txCount(); ok('楽天カード形式の CSV（UTF-8）を入れられる', n2 > n1 + 50, 'n=' + n2);
  await importCsv('あおば銀行_事業用（楽天銀行形式）.csv', 'あおば銀行（事業用）', 'bank', 'business');
  const i4 = await importCsv('ことりカード_仕事用（三井住友カード形式・見出しなし・Shift_JIS）.csv', 'ことりカード（仕事用）', 'card', 'business');
  ok('別のカードの明細は、呼び名をファイル名から入れた「新しい口座」が初めから選ばれる（前のカードに混ざらない）', lastDef === '__new|ことりカード', lastDef);
  const n4 = await txCount(); ok('見出しの無いカード明細（Shift_JIS）も中身から列を推測して入れられる', /見出しの無い/.test(i4) && n4 > n2 + 30, i4.slice(0, 100));
  const i5 = await importCsv('あおば銀行_事業用（楽天銀行形式）.csv', null, null, null, 'add');
  ok('同じ期間の明細があると「足す / 入れ替える」を聞き、足すなら二重にならない', /すでに/.test(i5) && /入れ替える/.test(i5) && (await txCount()) === n4 && /除きました/.test(await toast()), i5.slice(0, 160) + ' / ' + (await toast()));
  const aobaN = await b.eval('App.state.txns.filter(t=>App.acctName(t.accountId)==="あおば銀行（事業用）").length'), tr0 = await b.eval('App.state.trash.length');
  await importCsv('あおば銀行_事業用（楽天銀行形式）.csv', null, null, null, 'replace');
  const snaps1 = await b.eval('App.snapshots().map(s=>s.label)');
  ok('「入れ替える」と今ある分はゴミ箱へ移り、入れる前の控えが残る', (await txCount()) === n4 && (await b.eval('App.state.trash.length')) === tr0 + aobaN && snaps1.some((l) => /を入れる前/.test(l)), 'trash ' + tr0 + '→' + (await b.eval('App.state.trash.length')) + ' ' + J(snaps1.slice(-3)));

  // 貼り付け
  await b.click('[data-tab="intake"]');
  const intakeHelp = await b.eval('document.querySelector("#main").innerText');
  ok('貼り付けの練習は架空の見本で行い、外部送信を案内しない',
    /架空の見本/.test(intakeHelp) && /外部サービスに送らない/.test(intakeHelp) && !/Grok Bot|SKILL[.]md/.test(intakeHelp));
  await b.setValue('#paste', fs.readFileSync(ex('貼り付けの例.txt'), 'utf8'));
  await b.click('[data-act="paste"]'); await b.waitFor('!!document.querySelector("#pv-acct")');
  await b.click('[data-act="commitstmt"]'); await sleep(250);
  ok('明細を貼り付けて入れられる', (await txCount()) >= n4 + 4, 'n=' + (await txCount()));

  // 読み取り結果（写真）も同じ入口
  const nBeforeOcr = await txCount();
  await intake([ex('読み取り結果の例.json')]);
  await b.waitFor('!!document.querySelector("#main .rc img")');
  const rv = await b.eval('[...document.querySelectorAll("#main .rc")].map(r=>({d:r.querySelector("[data-r=date]")?.value,p:r.querySelector("[data-r=desc]")?.value,a:+r.querySelector("[data-r=amount]")?.value}))');
  ok('同じ入口で読み取り結果を見分け、画像と日付・支払先・金額が並ぶ', rv.length >= 8 && rv.some((x) => x.p.includes('スーパーみどり') && x.a === 1900 && x.d === '2026-11-03'), J(rv.slice(0, 3)));
  await snap(path.join(shots, '03-写真の読み取り結果を確かめる.png'));
  await b.eval('(()=>{const r=[...document.querySelectorAll("#main .rc")].find(x=>x.querySelector("[data-r=desc]").value.includes("タクシー"));const i=r.querySelector("[data-r=desc]");i.value="あおばタクシー（打ち合わせ）";i.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await b.click('[data-act="commitreview"]'); await sleep(300);
  ok('確かめた読み取り結果を入れられる（直した支払先が入る）', (await txCount()) > nBeforeOcr && (await b.eval('App.state.txns.some(t=>t.desc==="あおばタクシー（打ち合わせ）")')), await toast());
  ok('レシートのインボイスの登録番号（T＋13桁）は伏せずに残る', await b.eval('App.state.txns.some(t=>t.receipt&&/^T\\d{13}$/.test(t.receipt.invoiceNo||""))'));

  // 写真をそのまま入れたら案内
  const img = path.join(work, 'レシートの写真.jpg'); fs.writeFileSync(img, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]));
  await intake([img]); await b.waitFor('!document.querySelector("#modal").hidden');
  const imageHelp = await modalText();
  ok('写真を選ぶと、本体だけで使える入力手順と別ソフトの注意を表示する',
    /直接読めません/.test(imageHelp) && /CSV/.test(imageHelp) && /含まれません/.test(imageHelp) &&
    /実行せず/.test(imageHelp) && /外部サービスに送らない/.test(imageHelp) && !/Grok Bot|SKILL[.]md/.test(imageHelp));
  await b.click('#modal-body [data-act="close"]');

  // Grok: 番号は伏せて入れる（はじかない）・形が違う物ははじく
  await b.click('[data-tab="intake"]');
  const g = JSON.parse(fs.readFileSync(ex('Grokの取り込み用JSONの例.json'), 'utf8')); g.entries[0].payee = 'カード 4111 1111 1111 1111';
  await b.setValue('#paste', JSON.stringify(g)); await b.click('[data-act="paste"]'); await b.waitFor('/Grok が読んだ結果/.test(document.querySelector("#main").innerText)');
  ok('Grok の結果にカード番号があれば、はじかずに設定どおり伏せる（下4桁を残す）', await b.eval('App.review.cands.some(c=>/＊＊＊＊1111/.test(c.desc)) && !App.review.cands.some(c=>/4111 1111/.test(c.desc))') && /伏せました/.test(await b.eval('App.reviewNote')), await b.eval('App.reviewNote'));
  await b.click('[data-act="cancelreview"]');
  await b.setValue('#paste', '{"format":"meisai-import","version":1,"entries":[{"kind":"receipt","date":"2026-11-03","payee":"x","amount":100,"direction":"out","secret":1}]}');
  await b.click('[data-act="paste"]'); await sleep(200);
  ok('Grok の結果の形が違えば入れない（決めた項目以外はだめ）', /入れられません/.test(await modalText()), (await modalText()).slice(0, 100));
  await b.click('#modal-body [data-act="close"]');
  const nG = await txCount();
  await intake([ex('Grokの取り込み用JSONの例.json')]); await b.waitFor('/Grok が読んだ結果/.test(document.querySelector("#main").innerText)');
  await b.click('[data-act="commitreview"]'); await sleep(300);
  ok('Grok の結果のファイルも同じ入口から入れられる', (await txCount()) > nG, 'n=' + (await txCount()));

  // 直すと覚える → 戻る・進む（覚えた店も戻る）
  await b.click('[data-tab="txns"]'); await b.setValue('#t-q', 'ＡＥＯＮ'); await sleep(250);
  const aeon = await b.eval('[...document.querySelectorAll("#main tr[data-id]")].map(r=>r.dataset.id)');
  const rules0 = await b.eval('App.state.rules.length'), kak0 = await b.eval('App.state.txns.filter(t=>/ＡＥＯＮ/.test(t.desc)).map(t=>t.kakei)');
  await b.setValue('#main tr[data-id="' + aeon[0] + '"] select[data-f="kakei"]', 'food'); await sleep(250);
  const t1 = await toast(), same = await b.eval('App.state.txns.filter(t=>/ＡＥＯＮ/.test(t.desc)).map(t=>t.kakei)');
  ok('費目を直すと店を覚え、同じ店の明細にも当てる', /覚えました/.test(t1) && same.every((k) => k === 'food') && (await b.eval('App.state.rules.length')) === rules0 + 1, t1 + ' ' + J(same));
  await b.click('#undo'); await sleep(200);
  ok('「戻る」で直す前に戻り、覚えた店も取り消され、何を戻したかを知らせる', (await b.eval('App.state.rules.length')) === rules0 && J(await b.eval('App.state.txns.filter(t=>/ＡＥＯＮ/.test(t.desc)).map(t=>t.kakei)')) === J(kak0) && /費目の変更を戻しました/.test(await toast()), await toast());
  await b.click('#redo'); await sleep(200);
  ok('「進む」でやり直せる', (await b.eval('App.state.rules.length')) === rules0 + 1 && /やり直しました/.test(await toast()), await toast());
  // 何段でも・Ctrl+Z / Ctrl+Y
  const s0 = await b.eval('MN.model.serialize(App.state)');
  for (const k of ['daily', 'social', 'food']) await b.eval('App.editField(' + J(aeon[0]) + ',"kakei",' + J(k) + ',true)');
  const s3 = await b.eval('MN.model.serialize(App.state)');
  for (let i = 0; i < 3; i++) await b.eval('document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"z",ctrlKey:true,bubbles:true,cancelable:true}))');
  const back3 = (await b.eval('MN.model.serialize(App.state)')) === s0;
  for (let i = 0; i < 3; i++) await b.eval('document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"y",ctrlKey:true,bubbles:true,cancelable:true}))');
  ok('何段でも戻せて進める（Ctrl+Z / Ctrl+Y）', back3 && (await b.eval('MN.model.serialize(App.state)')) === s3);
  await b.setValue('#t-q', ''); await sleep(150);

  // 仕事の割合
  const net = await rowId('/光回線/.test(t.desc)');
  await b.eval('App.filter={month:"",account:"",only:false,q:"光回線",page:0};App.render()'); await b.setValue('#main tr[data-id="' + net + '"] select[data-f="biz"]', '40'); await sleep(200);
  ok('「仕事の分」の割合を選ぶと、その分だけ経費の仕訳になる', await b.eval('MN.ledger.journal(App.state, App.state.txns.find(t=>t.id==="' + net + '")).some(j=>j.partial && j.cr==="事業主借")'));

  // 手で入れる: カード番号は伏せて入れる
  await b.click('[data-act="addmanual"]'); await b.waitFor('!!document.querySelector("#m-desc")');
  await b.setValue('#m-date', '2026-12-01'); await b.setValue('#m-desc', 'ネット購入 カード 4111 1111 1111 1111'); await b.setValue('#m-amt', '500');
  await b.click('[data-act="savemanual"]'); await sleep(200);
  ok('手で入れた内容のカード番号は、下4桁を残して伏せる（はじかない）', await b.eval('App.state.txns.some(t=>t.desc==="ネット購入 カード ＊＊＊＊1111")'), await toast());
  await b.click('[data-act="addmanual"]'); await b.waitFor('!!document.querySelector("#m-desc")');
  await b.setValue('#m-date', '2026-12-02'); await b.setValue('#m-desc', 'お振込 受付番号 9876543'); await b.setValue('#m-amt', '300');
  await b.click('[data-act="savemanual"]'); await sleep(200);

  // 右クリックの操作
  const fid = await rowId('t.desc==="お振込 受付番号 9876543"');
  await openRowMenu(fid, 'mouse');
  const mt = await menuText();
  ok('明細の行を右クリックすると操作のメニューが出る（費目・仕事の分・申告ノート・分ける・削除）', ['費目を直す', 'いつもこれにする', '仕事の分', '申告ノートへ送る', '分ける', '削除'].every((w) => mt.includes(w)), mt.replace(/\n/g, ' / '));
  await snap(path.join(shots, '04-右クリックの操作メニュー.png'));
  await menuClick('費目を直す'); await b.waitFor('!!document.querySelector("[data-act=setkakei]")');
  await b.click('[data-act="setkakei"][data-k="daily"]'); await sleep(200);
  ok('メニューの「費目を直す」で直せて、「この店はいつもこれにする」で覚える', (await b.eval('App.state.txns.find(t=>t.id===' + J(fid) + ').kakei')) === 'daily' && (await b.eval('App.state.rules.some(r=>r.kakei==="daily")')));
  // 選んだ番号を伏せる
  await openRowMenu(fid, 'mouse'); await b.eval('App.closeMenu()');
  await b.eval('(()=>{const td=document.querySelector(\'tr[data-id=' + J(fid).replace(/"/g, '\\"') + '] td.desc\');const n=td.firstChild;const i=n.textContent.indexOf("9876543");const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+7);const s=getSelection();s.removeAllRanges();s.addRange(r);const q=td.getBoundingClientRect();td.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:q.left+20,clientY:q.top+5}))})()');
  await sleep(150);
  const mm = await menuText();
  ok('番号を選んで右クリックすると「この番号を伏せる」（全部・下2桁・下4桁・伏せない）が出る', /この番号を伏せる/.test(mm) && /全部伏せる/.test(mm) && /下2桁を残す/.test(mm) && /下4桁を残す/.test(mm) && /伏せない/.test(mm), mm.replace(/\n/g, ' / '));
  await menuClick('下4桁を残す'); await sleep(150);
  ok('選んだ番号を「下4桁を残す」で伏せられる', (await b.eval('App.state.txns.find(t=>t.id===' + J(fid) + ').desc')) === 'お振込 受付番号 ＊＊＊＊6543');
  // キーボード（Shift+F10）
  await openRowMenu(fid, 'key');
  const kOpen = await b.eval('!document.querySelector("#cmenu").hidden && document.activeElement.closest("#cmenu")!==null');
  await b.eval('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true,cancelable:true}))');
  const moved = await b.eval('document.activeElement.textContent');
  await b.eval('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
  ok('キーボードの Shift+F10 でもメニューが開き、矢印で選べ、Esc で閉じる（行に戻る）', kOpen && /いつもこれにする/.test(moved) && (await b.eval('document.querySelector("#cmenu").hidden && document.activeElement.matches("tr[data-menu]")')), moved);
  // 長押し（タッチ）
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const pos = await b.eval('(()=>{const r=document.querySelector(\'tr[data-id=' + J(fid).replace(/"/g, '\\"') + '] td.desc\').getBoundingClientRect();return {x:r.left+10,y:r.top+8}})()');
  await b.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pos.x, y: pos.y }] }); await sleep(800);
  const lpOpen = await b.eval('!document.querySelector("#cmenu").hidden');
  await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await b.eval('App.closeMenu()');
  ok('タッチの長押しでもメニューが出る', lpOpen);
  // 「操作 ▾」ボタン（見えるボタンからも同じ操作）
  await openRowMenu(fid, 'button');
  ok('行の「操作 ▾」ボタンでも同じメニューが出る', /分ける/.test(await menuText()));
  await menuClick('申告ノートへ送る印をつける'); await sleep(150);
  ok('「申告ノートへ送る印」をつけられる', !!(await b.eval('App.state.txns.find(t=>t.id===' + J(fid) + ').medical')));
  await openRowMenu(fid, 'mouse'); await menuClick('分ける'); await b.waitFor('!!document.querySelector("#s-amt")');
  await b.setValue('#s-amt', '100'); await b.setValue('#s-kakei', 'food'); await b.click('[data-act="dosplit"]'); await sleep(150);
  const parts = await b.eval('App.state.txns.filter(t=>t.id===' + J(fid) + '||t.splitFrom===' + J(fid) + ').map(t=>t.amount+":"+t.kakei)');
  ok('「分ける」で1件を2件にできる（300円 → 200円＋100円）', J(parts) === J(['200:daily', '100:food']), J(parts));
  const nD = await txCount();
  await openRowMenu(fid, 'mouse'); await menuClick('削除'); await sleep(150);
  const delToast = await toast(), inTrash = await b.eval('App.state.trash.some(x=>x.txn.id===' + J(fid) + ')');
  await b.click('#toast button'); await sleep(150);
  ok('削除はゴミ箱へ（確認なし）。お知らせの「戻る」で元に戻る', (await txCount()) === nD && inTrash && /ゴミ箱/.test(delToast) && /削除を戻しました/.test(await toast()), delToast + ' / ' + (await toast()));
  await b.click('[data-act="detail"]').catch(() => {});
  await b.eval('App.detail(' + J(fid) + ')'); await sleep(100);
  ok('「くわしく」の画面にも同じ操作のボタンが全部ある', await b.eval('["m-kakei","m-biz","m-send","m-split","m-mask","m-del"].every(a=>!!document.querySelector("#modal-body [data-act="+a+"]"))'));
  await b.eval('document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))'); await sleep(100);
  ok('Esc で小窓が閉じる', !(await modalOpen()));

  // ゴミ箱・前の状態に戻す
  await b.eval('App.deleteTxn(' + J(fid) + ')');
  await b.click('[data-tab="settings"]'); await b.click('[data-act="trash"]'); await b.waitFor('/ゴミ箱/.test(document.querySelector("#modal-body").innerText)');
  await b.click('#modal-body [data-act="restore"][data-id="' + fid + '"]'); await sleep(150);
  ok('ゴミ箱から1件ずつ戻せる', await b.eval('App.state.txns.some(t=>t.id===' + J(fid) + ')'));
  const trN = await b.eval('App.state.trash.length');
  await b.click('#modal-body [data-act="emptytrash"]'); await sleep(100);
  const askEmpty = await modalText(); await b.click('#modal-body [data-act="confirmok"]'); await sleep(150);
  ok('ゴミ箱を空にするときだけ確認し、空にしても「戻る」で戻せる', /空にしますか/.test(askEmpty) && (await b.eval('App.state.trash.length')) === 0 && (await b.click('#undo'), await sleep(100), (await b.eval('App.state.trash.length')) === trN), askEmpty.slice(0, 60));
  await b.eval('App.snapshot("テスト")');
  await b.click('[data-tab="settings"]'); await b.click('[data-act="snaps"]'); await sleep(100);
  const snapList = await modalText(); const firstSnapAt = await b.eval('App.snapshots()[0].at'), firstSnapCount = await b.eval('App.snapshots()[0].count');
  await b.click('#modal-body [data-act="restoresnap"][data-at="' + firstSnapAt + '"]'); await sleep(200);
  const restored = await txCount(); await b.click('#undo'); await sleep(150);
  ok('「前の状態に戻す」に日時つきの控えが並び、戻せて、それも「戻る」で取り消せる', /\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(snapList) && restored === firstSnapCount && (await txCount()) !== restored, snapList.slice(0, 120) + ' restored=' + restored);
  await snap(path.join(shots, '08-設定（番号を伏せる・データを守る）.png'));

  // 締めて鍵をかける
  await b.click('[data-tab="settings"]'); await b.setValue('#lock-period', '2026-03'); await b.click('[data-act="lock"]'); await sleep(150);
  const mar = await rowId('t.date.startsWith("2026-03")');
  await b.eval('App.editField(' + J(mar) + ',"kakei","food",true)'); const lockToast = await toast();
  await openRowMenu(mar, 'mouse'); const lockMenu = await b.eval('[...document.querySelectorAll("#cmenu button")].filter(x=>x.disabled).length'); await b.eval('App.closeMenu()');
  const selDis = await b.eval('document.querySelector(\'tr[data-id=' + J(mar).replace(/"/g, '\\"') + '] select[data-f=kakei]\').disabled');
  ok('「締めて鍵をかける」と、その月の明細は変えられない（選ぶ欄もメニューも押せない）', /鍵がかかっています/.test(lockToast) && lockMenu >= 5 && selDis, lockToast);
  await b.click('[data-tab="settings"]'); await b.click('[data-act="unlock"][data-p="2026-03"]'); await sleep(100);
  ok('鍵を外すと、また変えられる', !(await b.eval('MN.model.isLocked(App.state,"2026-03-10")')));

  // 番号の伏せ方の設定
  await b.click('[data-tab="settings"]');
  ok('設定に「番号を伏せる」が3種類×4つの選び方で並び、1行の説明がある（既定: 全部・全部・下4桁）', await b.eval('(()=>{const s=[...document.querySelectorAll("[data-mask]")];return s.length===3&&s.every(x=>x.options.length===4)&&s.map(x=>x.value).join()==="all,all,last4"&&document.querySelectorAll("#masksec th .muted").length===3})()'));
  await b.setValue('#mask-card', 'last2'); await sleep(150);
  const hs = await download('[data-act="helpersettings"]'); const hso = JSON.parse(Buffer.from(hs.bytes).toString('utf8'));
  ok('伏せ方はノートに保存され、読み取り係用の設定ファイル（引数つき）も作れる', (await b.eval('App.state.settings.mask.card')) === 'last2' && hso.mask.card === 'last2' && hso.args.join(' ') === '--mask-mynumber all --mask-secret all --mask-card last2', J(hso));
  await b.click('#undo'); await sleep(100);

  // ファイルへの自動保存（本物の保存先の画面は人が選ぶので、同じ形の受け口でつなぐ）
  // テスト用の保存先。名前は IndexedDB に残り、書いた内容はこの画面で検査できる。
  const attach = (remember = false) => b.eval(`(() => {
    window.__w = [];
    class TestFile {
      name = "明細ノート_2026.json";
      async createWritable() {
        let data;
        return { write: async s => { data = s }, close: async () => __w.push(data) };
      }
    }
    return App.useFileHandle(new TestFile(), ${remember});
  })()`);
  await attach();
  await b.eval('App.editField(' + J(fid) + ',"kakei","food",true)'); await sleep(1800);
  const wr = await b.eval('(()=>{const s=window.__w[window.__w.length-1];return {n:window.__w.length, same:s===MN.model.serialize(App.state), head:document.querySelector("#filestate").innerText}})()');
  ok('ファイルへの自動保存: 変えるたびに選んだファイルへ書き、上に「自動保存中」と出る', wr.n >= 2 && wr.same && /自動保存中/.test(wr.head), J(wr));
  const order = await b.eval(`(async () => {
    let first, second, active = 0, max = 0;
    const amounts = [], file = { createWritable: async () => {
      max = Math.max(max, ++active);
      let amount;
      return {
        write: async s => { amount = JSON.parse(s).txns[0].amount },
        close: async () => { await new Promise(resolve => { if (!first) first = resolve; else second = resolve }); amounts.push(amount); active-- }
      };
    }};
    const wait = () => new Promise(resolve => setTimeout(resolve, 0));
    const old = App.state.txns[0].amount, initial = App.useFileHandle(file, false);
    await wait();
    App.mutate("金額の訂正", st => { st.txns[0].amount++ });
    const updated = App.writeFile();
    await wait(); first(); await initial; await wait();
    const pending = App.dirty;
    second(); await updated;
    const ok = max === 1 && pending && !App.dirty && amounts.join() === [old, old + 1].join();
    App.undo();
    return ok;
  })()`);
  ok('先の保存が遅れても次の訂正を未保存のまま区別し、順番に保存する', order);
  await attach();
  const asksBeforeClose = () => b.eval('(()=>{const e=new Event("beforeunload",{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented})()');
  const saved = !await asksBeforeClose();
  await b.eval('App.changed({noSnap:true})');
  ok('ファイルへの保存が終わるまで、閉じる前に確かめる', saved && await asksBeforeClose());
  await b.eval('App.useFileHandle({createWritable:async()=>{throw new Error("書き込み不可")}},false)');
  ok('最初の保存に失敗したとき、成功の知らせに変わらず再開できる', /保存できませんでした/.test(await toast()) && await b.eval('App.dirty && App.fileStatus==="paused" && !!document.querySelector("[data-act=resumefile]")'));
  await b.eval('App.fileHandle=null;App.fileStatus="none";App.header()');
  ok('ファイルを選ばず未保存のときも閉じる前に確かめる', await asksBeforeClose());
  await b.click('[data-tab="home"]');
  ok('自動保存を使わないときは、最後に保存した日時と「控えをダウンロード」をやさしく出す', await b.eval('/まだファイルに保存していません|最後に保存/.test(document.querySelector("#main").innerText) && !!document.querySelector("#main [data-act=backup]")'));
  const bk = await download('#main [data-act="backup"]'); const nS = await txCount();
  ok('控えはワンクリックでダウンロードでき、上の表示が「最後の控え」になる', JSON.parse(Buffer.from(bk.bytes).toString('utf8')).format === 'meisai-note' && /最後の控え/.test(await b.eval('document.querySelector("#filestate").innerText')));

  // 保存したノートを開く: 足す / 入れ替える
  await b.eval('App.deleteTxn(' + J(fid) + ')'); const nAfterDel = await txCount();
  await attach();
  await intake([bk.path]); await b.waitFor('!!document.querySelector("[data-act=notemerge]")');
  await b.click('[data-act="notemerge"]'); await sleep(250);
  ok('保存したノートを入れると「足す / 入れ替える」を聞き、足すと無い明細だけ足す', (await txCount()) === nAfterDel + 1, 'n=' + (await txCount()));
  ok('今のノートに足すときは同じ保存先を使う', await b.eval('App.fileStatus==="on"'));
  await b.eval('App.deleteTxn(' + J(fid) + ')');
  await intake([bk.path]); await b.waitFor('!!document.querySelector("[data-act=notereplace]")');
  await b.click('[data-act="notereplace"]'); await sleep(250);
  ok('入れ替えると保存したときの状態になり、入れ替える前の控えが残る', (await txCount()) === nS && (await b.eval('App.snapshots().some(s=>/入れ替える前/.test(s.label))')));
  ok('同じ年の別のノートに入れ替えたときも前のファイルへの保存は止まる', await b.eval('!App.fileHandle && !App.lastFileSave && App.fileStatus==="none"'));
  const tampered = JSON.parse(Buffer.from(bk.bytes).toString('utf8')); tampered.txns[0].memo = '暗証番号 1234'; const tp = path.join(work, '番号入りのノート.json'); fs.writeFileSync(tp, JSON.stringify(tampered));
  await intake([tp]); await b.waitFor('!!document.querySelector("[data-act=notereplace]")'); await b.click('[data-act="notereplace"]'); await sleep(250);
  ok('暗証番号の入ったノートを開くと、その番号を伏せて開く', (await b.eval('App.state.txns[0].memo')) === '暗証番号 ＊＊＊＊', await b.eval('App.state.txns[0].memo'));

  // 書き出し
  await b.click('[data-tab="export"]'); await snap(path.join(shots, '07-書き出す.png'));
  const jr = await b.eval('MN.ledger.allJournal(App.state)');
  ok('仕訳がすべて借方・貸方・金額のそろった形になる', jr.length > 30 && jr.every((j) => j.dr && j.cr && j.amount > 0 && j.dr !== j.cr), 'n=' + jr.length);
  const y = await exp('yayoi'); const yt = MN.sjis.decode(y.bytes); const yr = MN.statement.parseCSV(yt.text);
  ok('弥生インポート形式を書き出せる（Shift_JIS・25項目）', yt.encoding === 'Shift_JIS' && yr.length === jr.length && yr.every((r) => r.length === 25 && r[0] === '2000'), y.name + ' rows=' + yr.length);
  const f = await exp('freee'); const fr = MN.statement.parseCSV(MN.sjis.decode(f.bytes).text);
  ok('freee の仕訳インポート用を書き出せる', fr[0][0] === '[表題行]' && fr.slice(1).every((r) => r[0] === '[明細行]'), f.name);
  const m = await exp('mf8'); const mt2 = MN.sjis.decode(m.bytes); const mr = MN.statement.parseCSV(mt2.text);
  ok('マネーフォワードの仕訳帳インポート用を書き出せる（UTF-8 も）', mt2.encoding === 'UTF-8' && mr[0][0] === '取引No' && mr.slice(1).every((r) => r.length === mr[0].length), m.name);
  await b.eval('(()=>{const t=App.state.txns.find(x=>x.receipt&&x.receipt.invoiceNo);App.editField(t.id,"biz",100,false)})()'); await b.click('[data-tab="export"]');
  const jc = await exp('journalCsv'); const jcr = MN.statement.parseCSV(MN.sjis.decode(jc.bytes).text);
  ok('仕訳帳の CSV にインボイスの登録番号の列がある', jcr[0].includes('インボイスの登録番号') && jcr.some((r) => /^T\d{13}$/.test(r[jcr[0].indexOf('インボイスの登録番号')] || '')), J(jcr[0]));
  const k = await exp('kakeiCsv'); ok('家計簿（月別）の CSV を書き出せる', /家計簿/.test(k.name), k.name);
  const s = await download('[data-act="exp"][data-kind="shinkokuHandoff"]'); const so = JSON.parse(MN.sjis.decode(s.bytes).text);
  const fx = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'shinkoku-import-business.schema.json'), 'utf8'));
  const sp = (process.env.SHINKOKU_SCHEMA || ''); const medOnly = Object.assign({}, so); delete medOnly.business;
  const e1 = MN.schema.validate(fx, so), e2 = fs.existsSync(sp) ? MN.schema.validate(JSON.parse(fs.readFileSync(sp, 'utf8')), medOnly) : [];
  ok('「申告ノートへ渡す」1つのボタンで、医療費と仕事の合計（business）を申告ノートの形で渡せる', so.format === 'shinkoku-note-import' && so.medical.length >= 2 && so.business && so.business.year === 2026 && so.business.income.length > 0 && so.business.expenses.every((x) => Number.isInteger(x.amount) && typeof x.account === 'string') && e1.length === 0 && e2.length === 0, J(e1.concat(e2)).slice(0, 200));

  // 開き直し
  const nR = await txCount();
  await attach(true);
  ok('保存先の印はブラウザの写しだけにあり、ファイルには入らない', await b.eval('!!JSON.parse(localStorage.getItem("meisai-note:v1")).localFileId && !("localFileId" in JSON.parse(__w[0]))'));

  await b.goto(url); await b.waitFor('typeof App === "object" && App.state && App.state.txns.length > 0');
  ok('閉じて開き直しても続きから（ブラウザの中に自動保存）', (await txCount()) === nR);

  // TestFile のメソッドは保存されないため、開き直すと権限の確認待ちになる。
  await b.waitFor('App.fileStatus==="paused"');
  ok('同じノートを開き直したときは、覚えた保存先で再開できる', await b.eval('App.fileHandle?.name==="明細ノート_2026.json" && !!document.querySelector("[data-act=resumefile]")'));
  await b.eval('(()=>{const k="meisai-note:v1";const s=JSON.parse(localStorage.getItem(k));s.localFileId="another";localStorage.setItem(k,JSON.stringify(s))})()');
  await b.goto(url);
  ok('保存先の印が違うときは、明細を読み込んでも自動保存は再開しない',
    (await txCount()) === nR && await b.eval('!App.fileHandle && App.fileStatus==="none"'));

  // 見やすさ・キーボード
  await b.click('#bigtoggle'); await sleep(100);
  const big = await b.eval('({fs:getComputedStyle(document.body).fontSize, btn:Math.min(...[...document.querySelectorAll(".top button,.tabs button")].filter(x=>x.offsetParent).map(x=>x.getBoundingClientRect().height)), pressed:document.querySelector("#bigtoggle").getAttribute("aria-pressed")})');
  ok('「文字を大きく」で文字が大きくなり（21px）、押す場所は高さ44px以上', big.fs === '21px' && big.btn >= 44 && big.pressed === 'true', J(big));
  await b.click('#bigtoggle');
  const small = await b.eval('Math.min(...[...document.querySelectorAll("#main button, .top button, .tabs button")].filter(x=>x.offsetParent).map(x=>x.getBoundingClientRect().height))');
  ok('ふつうの大きさでも、ボタンの高さは44px以上', small >= 44, 'min=' + small);
  const contrast = await b.eval('(()=>{const L=(c)=>{const v=c.match(/\\d+/g).slice(0,3).map(x=>{x/=255;return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4)});return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2]};const r=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};const m=document.querySelector(".muted")||document.body;return r(getComputedStyle(m).color,"rgb(255,255,255)")})()');
  ok('薄い文字も白地との差（コントラスト比）が 7:1 以上', contrast >= 7, 'ratio=' + contrast.toFixed(2));

  // 控えも含めて完全に消す（入力して確かめる）
  const storageState = () => b.eval(`(async () => {
    const dbs = (await indexedDB.databases()).map(d => d.name);
    const handle = dbs.includes("meisai-note") && await new Promise((resolve, reject) => {
      const open = indexedDB.open("meisai-note");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const q = db.transaction("kv").objectStore("kv").get("fileHandle");
        q.onsuccess = () => resolve(!!q.result);
        q.onerror = () => reject(q.error);
        db.close();
      };
    });
    return {note:!!localStorage.getItem("meisai-note:v1"),snaps:JSON.parse(localStorage.getItem("meisai-note:snaps")||"[]").length,
      handle,dbs,txns:App.state.txns.length,trash:App.state.trash.length,undo:App.hist.undo.length};
  })()`);
  await b.eval('App.state=MN.demo.build(2026);App.state.settings.started=true');
  await attach(true);
  await b.eval('App.deleteTxn(App.state.txns[0].id);App.snapshot("テスト")'); await sleep(400);
  await b.click('[data-tab="settings"]');
  ok('設定に「記録を全部消す（戻せる）」と「控えも含めて完全に消す」が別々に並び、戻せないことが書いてある', await b.eval('!!document.querySelector("[data-act=reset]") && !!document.querySelector("[data-act=wipe]") && /これは戻せません/.test(document.querySelector(".delopts").innerText)'), await b.eval('(document.querySelector(".delopts")||{}).innerText'));
  // 今までの「全部消す」は戻せる
  const before = await storageState();
  await b.click('[data-act="reset"]'); await b.waitFor('!!document.querySelector("[data-act=confirmok]")'); await b.click('[data-act="confirmok"]'); await sleep(300);
  await sleep(1300);
  const afterReset = await storageState();
  ok('「記録を全部消す」の後、予約時刻を過ぎても選んだファイルに空のノートを書かない',
    before.handle && !afterReset.handle && await b.eval('!App.fileHandle && __w.length>0 && __w.every(s=>JSON.parse(s).txns.length>0)'));
  await b.click('#undo'); await sleep(300);
  ok('今までの「全部消す」はそのまま: ノートは消えるが控えは残り、「戻る」で戻せる', afterReset.txns === 0 && afterReset.snaps >= before.snaps && (await txCount()) === before.txns, J({ before, afterReset }));
  await attach();
  await b.click('#redo');
  ok('「進む」で再び初期化しても「戻る」の後に選んだファイルに書かない', await b.eval('!App.fileHandle && App.state.txns.length===0'));
  await b.click('#undo');

  // 年の切り替えと、書き込み中に別のノートに移る操作
  await b.click('[data-tab="settings"]');
  await b.eval(`window.__stream = [];
    window.__saving = App.useFileHandle({
      createWritable: async () => ({
        write: () => new Promise(resolve => { window.__finish = resolve }),
        abort: async () => __stream.push("abort"), close: async () => __stream.push("close")
      })
    }, false); undefined`);
  await b.waitFor('typeof __finish==="function"');
  await b.click('[data-act="nextyear"]'); await b.click('[data-act="confirmok"]');
  await b.eval('__finish(); __saving');
  ok('年の切り替えで書き込み途中の保存を取り消し、新しいノートの保存先を選べる',
    await b.eval('App.state.year===2027 && !App.fileHandle && !App.lastFileSave && __stream.join()==="abort" && !document.querySelector("#tabs").hidden'));
  await attach();
  await b.click('#undo');
  ok('年を戻しても翌年用のファイルには書かない', await b.eval('App.state.year===2026 && !App.fileHandle'));
  await attach(true);
  // 完全に消す
  await b.click('[data-tab="settings"]'); await b.click('[data-act="wipe"]'); await b.waitFor('!!document.querySelector("#wipe-in")');
  const wt = await modalText();
  const dis0 = await b.eval('document.querySelector("[data-act=wipego]").disabled');
  await b.setValue('#wipe-in', 'けす'); await sleep(100);
  const dis1 = await b.eval('document.querySelector("[data-act=wipego]").disabled');
  await b.eval('App.actions_wipego_try = 1; document.querySelector("[data-act=wipego]").click()'); await sleep(200);
  const stillThere = await storageState();
  ok('「控えも含めて完全に消す」は「消す」と入力するまで押せない（違う文字では消えない）', dis0 && dis1 && stillThere.txns > 0 && /どんな方法でも戻せません/.test(wt), J({ dis0, dis1 }) + ' ' + wt.slice(0, 80));
  await b.setValue('#wipe-in', '消す'); await sleep(100);
  const dis2 = await b.eval('document.querySelector("[data-act=wipego]").disabled');
  await b.click('[data-act="wipego"]'); await sleep(800);
  const wiped = await storageState();
  ok('「消す」と入力して押すと、ノート・ゴミ箱・自動の控え・自動保存の覚えが消え、「戻る」「進む」も使えない', !dis2 && wiped.txns === 0 && wiped.trash === 0 && wiped.snaps === 0 && !wiped.note && !wiped.handle && wiped.undo === 0 && (await b.eval('document.querySelector("#undo").disabled && document.querySelector("#redo").disabled')), J(wiped));
  await b.goto(url); await b.waitFor('typeof App === "object" && !!document.querySelector("#main").textContent'); await sleep(500);
  const reopened = await storageState();
  ok('開き直しても、消した物は戻らない（はじめの質問の画面）', reopened.txns === 0 && reopened.snaps === 0 && !reopened.note && !reopened.handle && (await b.eval('!!document.querySelector("[data-act=start]")')), J(reopened));

  // 外への通信
  const externalBefore = external.slice();
  const tries = await b.eval('(async()=>{const r={};try{await window["fe"+"tch"]("https://example.com/");r.f="sent"}catch(e){r.f="blocked"}try{await new Promise((res,rej)=>{const i=new Image();i.onload=res;i.onerror=rej;i.src="https://example.com/x.png"});r.img="sent"}catch(e){r.img="blocked"}return r})()');
  ok('外への送信（fetch・画像）はすべて失敗する', tries.f === 'blocked' && tries.img === 'blocked', J(tries));

  // 練習用の家族で画面写真
  await b.eval('localStorage.clear()'); await b.goto(url); await b.waitFor('!!document.querySelector("[data-act=demo]")');
  // v0.3: はじめの画面でも「この画面の読み方」が使える
  ok('はじめの画面にも「この画面の読み方」が出ている', await b.eval('(()=>{const h=document.querySelector("#helpbtn");return !!h&&!h.hidden&&h.offsetHeight>=44&&/この画面の読み方/.test(h.textContent)})()'));
  await b.click('#helpbtn'); await sleep(250);
  ok('はじめの画面で押すと、「家計簿の始め方」の最初の手順が開く', await b.eval('App.tab==="guide"&&!!document.querySelector("#gs-kakeibo-start.hl")&&/家計簿の始め方と続け方/.test(document.querySelector("#g-body").textContent)'));
  ok('手引きを開くと、ページの一番上に「元の画面にもどる」と「簡潔版／詳しい版」がいつも見える', await b.eval('(()=>{const k=document.querySelector("#gbackbtn"),h=document.querySelector("#hseg");return !k.hidden&&!h.hidden&&k.getBoundingClientRect().top<100&&k.offsetHeight>=44})()'));
  await b.click('#gbackbtn'); await sleep(150);
  ok('「元の画面にもどる」で、はじめの質問に戻る', await b.eval('!!document.querySelector("[data-act=demo]")'));
  await b.click('[data-act="demo"]'); await sleep(400);
  await b.click('[data-tab="home"]'); await sleep(150); await snap(path.join(shots, '00-ホーム（次にやること）.png'));
  await b.eval('App.filter={month:"",account:"",only:false,q:"",page:0}'); await b.click('[data-tab="txns"]'); await sleep(150); await snap(path.join(shots, '05-確かめる.png'));
  const did = await b.eval('App.state.txns.find(t=>/ドラッグ|薬局/.test(t.desc)).id');
  await b.eval('App.deleteTxn(' + J(did) + ')'); await b.click('#undo'); await sleep(150); await b.shot(path.join(shots, '10-戻るで元どおり.png'));
  await b.click('[data-tab="kakei"]'); await sleep(150); await snap(path.join(shots, '06-家計簿.png'));
  await b.click('[data-tab="journal"]'); await sleep(150); await snap(path.join(shots, '09-仕事の帳簿.png'));
  await b.click('[data-tab="intake"]'); await sleep(150); await snap(path.join(shots, '02-入れる（1つの入口）.png'));

  // ================= v0.3 手引き =================
  const GD = MN.guide;
  await b.eval('App.setUi("big",false);App.setUi("guideMode","short")');
  await b.click('[data-tab="guide"]'); await sleep(200);
  ok('「手引き」の画面が開き、手引き5つと用語集が並ぶ（個人事業もあるとき）', (await b.eval('document.querySelectorAll(".gcardbtn").length')) === GD.GUIDES.length + 1, String(await b.eval('document.querySelectorAll(".gcardbtn").length')));
  ok('手引きの画面では「この画面の読み方」ボタンを隠す（二重にならない）', await b.eval('document.querySelector("#helpbtn").hidden'));
  ok('初めは「簡潔版」で、切り替えの2ボタンが見える（押された側が分かる）', await b.eval('(()=>{const bs=[...document.querySelectorAll(".gtools .seg button")];const hs=[...document.querySelectorAll("#hseg button")];return hs.length===2&&hs.every(x=>x.offsetHeight>=44&&x.getBoundingClientRect().top<100)&&bs.length===2&&bs[0].getAttribute("aria-pressed")==="true"&&bs[1].getAttribute("aria-pressed")==="false"&&bs.every(x=>x.offsetHeight>=48)})()'));
  await snap(path.join(shots, '13-手引き（一覧）.png'));
  // 画面ごとの「この画面の読み方」
  const helpMap = [['home', 'kakeibo', 'start'], ['intake', 'kakeibo', 'intake'], ['txns', 'kakeibo', 'check'], ['kakei', 'kakeibo', 'monthly'], ['journal', 'boki', 'read'], ['export', 'handoff', 'what'], ['settings', 'kakeibo', 'protect']];
  const gbad = [];
  for (const [tab, g, st] of helpMap) {
    await b.click('[data-tab="' + tab + '"]'); await sleep(120);
    const h = await b.eval('(()=>{const h=document.querySelector("#helpbtn");return h&&!h.hidden?h.offsetHeight:0})()');
    if (h < 44) { gbad.push(tab + ':ボタンが無い/小さい'); continue; }
    await b.click('#helpbtn'); await sleep(250);
    const hit = await b.eval('(()=>{const e=document.querySelector(".gstep.hl");return e?e.id:""})()');
    const back = await b.eval('!document.querySelector("#gbackbtn").hidden');
    if (hit !== 'gs-' + g + '-' + st) gbad.push(tab + '→' + hit);
    if (!back) gbad.push(tab + ':戻るボタンなし');
    await b.click('#gbackbtn'); await sleep(120);
    if ((await b.eval('App.tab')) !== tab) gbad.push(tab + ':元の画面に戻らない');
  }
  ok('全ての画面で「この画面の読み方」が、その画面の手引きの該当の手順を開き、元の画面へ戻れる', gbad.length === 0, gbad.join(' / '));
  // 簡潔版と詳しい版
  const sizes = {};
  for (const g of GD.GUIDES) for (const m of ['short', 'long']) {
    const r = await b.eval('(()=>{App.setUi("guideMode",' + J(m) + ');App.openGuide(' + J(g.id) + ');const st=[...document.querySelectorAll(".gstep")];return {n:st.length,len:document.querySelector("#g-body").innerText.length,short:st.every(x=>x.querySelectorAll(".gshort li").length>=2),mis:st.every(x=>!!x.querySelector(".gmis")),iff:st.every(x=>!!x.querySelector(".giff")),terms:st.every(x=>!!x.querySelector(".gterms")),sum:st.every(x=>!!x.querySelector(".gsum"))}})()');
    sizes[g.id + m] = r;
  }
  const guideBad = [];
  for (const g of GD.GUIDES) {
    const S = sizes[g.id + 'short'], L = sizes[g.id + 'long'];
    if (S.n !== g.steps.length || L.n !== g.steps.length) guideBad.push(g.id + ':手順の数');
    if (!S.short || S.mis || S.iff) guideBad.push(g.id + ':簡潔版の作り');
    if (!L.mis || !L.iff || !L.terms || !L.sum) guideBad.push(g.id + ':詳しい版に「間違い・こんなとき・言葉」がない');
    if (L.len < S.len * 1.8) guideBad.push(g.id + ':詳しい版が短い ' + S.len + '/' + L.len);
  }
  ok('全ての手引きが「簡潔版」と「詳しい版」の両方で表示され、詳しい版には「よくある間違い・こんなときは・言葉の意味」が全手順にある', guideBad.length === 0, guideBad.join(' / '));
  // 切り替えを覚える
  await b.eval('App.setUi("guideMode","short");App.openGuide("aoshiro","keep")'); await sleep(200);
  await b.click('#hseg button[data-m="long"]'); await sleep(200);
  ok('「詳しい版」を押すと切り替わり、同じ手順の位置のまま（印の付いた手順）で表示される', await b.eval('(()=>{const e=document.querySelector(".gstep.hl");return !!e&&e.id==="gs-aoshiro-keep"&&!!e.querySelector(".gmis")&&document.querySelector("#hseg button.on").dataset.m==="long"})()'));
  await b.goto(url); await b.waitFor('!!document.querySelector("#tabs")'); await sleep(200);
  ok('選んだ「詳しい版」は、ページを開き直しても覚えている', (await b.eval('App.ui.guideMode')) === 'long');
  await b.click('[data-tab="guide"]'); await sleep(150);
  ok('開き直したあとも、「詳しい版」のボタンが押された状態', await b.eval('document.querySelector("#hseg button.on").dataset.m==="long"&&document.querySelector(".gtools .seg button.on").dataset.m==="long"'));
  await b.eval('App.setUi("guideMode","short")');
  // 検索
  await b.click('[data-tab="guide"]'); await sleep(150);
  await b.setValue('#g-q', 'かじあんぶん'); await sleep(150);
  ok('ひらがなで「かじあんぶん」と入れると、「家事按分」の手順と用語が見つかる', await b.eval('(()=>{const t=document.querySelector("#g-body").innerText;return /家事按分/.test(t)&&/考え方と、根拠の残し方/.test(t)})()'));
  await b.setValue('#g-q', 'ホゾン'); await sleep(150);
  ok('カタカナ「ホゾン」でも、保存期間の手順が見つかる', await b.eval('/保存期間/.test(document.querySelector("#g-body").innerText)'));
  await b.setValue('#g-q', '通信費'); await sleep(150);
  ok('「通信費」で、勘定科目の説明が出る', await b.eval('/通信費/.test(document.querySelector("#g-body").innerText)&&/勘定科目/.test(document.querySelector("#g-body").innerText)'));
  await b.setValue('#g-q', 'ぜんぜんない言葉zzz'); await sleep(150);
  ok('見つからないときは、やさしい案内が出る', await b.eval('/見つかりませんでした/.test(document.querySelector("#g-body").innerText)'));
  await b.click('[data-act="gclear"]'); await sleep(150);
  ok('「消す」で、手引きの一覧に戻る', await b.eval('document.querySelectorAll(".gcardbtn").length>=5&&document.querySelector("#g-q").value===""'));
  // 結果から手引きを開く
  await b.setValue('#g-q', '事業主貸'); await sleep(150);
  await b.eval('document.querySelector("#g-body [data-act=gopen][data-g=boki]").click()'); await sleep(300);
  ok('検索結果を押すと、その手順が開き、印が付く', await b.eval('(()=>{const e=document.querySelector(".gstep.hl");return !!e&&/gs-boki-/.test(e.id)})()'));
  // 印刷
  await b.eval('window.__pc=0;window.print=()=>{window.__pc++}');
  await b.click('[data-act="gprint"]');
  ok('「この手引きを印刷する」で、印刷の画面を呼び出す', (await b.eval('window.__pc')) === 1);
  const printCheck = async (m) => {
    await b.eval('App.setUi("guideMode",' + J(m) + ');App.openGuide("aoshiro","keep")'); await sleep(200);
    await b.send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(150);
    const r = await b.eval('(()=>{const d=(s)=>{const e=document.querySelector(s);return !e||getComputedStyle(e).display==="none"||e.getClientRects().length===0};return {seg:d(".seg"),tools:d(".gtools"),top:d(".top"),tabs:d("#tabs"),pr:getComputedStyle(document.querySelector(".printonly")).display!=="none"&&document.querySelector(".printonly").innerText.includes(' + J(m === 'long' ? '詳しい版' : '簡潔版') + '),step:!d("#gs-aoshiro-keep"),btn:[...document.querySelectorAll("#g-body button")].every(x=>getComputedStyle(x).display==="none")}})()');
    await b.send('Emulation.setEmulatedMedia', { media: '' });
    return r;
  };
  for (const m of ['short', 'long']) { const r = await printCheck(m); ok('印刷の見た目（' + (m === 'long' ? '詳しい版' : '簡潔版') + '）: 操作のボタンや目次は出ず、版の名前と本文だけが出る', Object.values(r).every(Boolean), J(r)); }
  await b.eval('App.setUi("guideMode","short")');
  // 大きい文字・小さい画面
  await b.eval('App.setUi("big",true);App.setUi("guideMode","long");App.openGuide("boki","kamoku")'); await sleep(250);
  const gbig = await b.eval('(()=>({fs:parseFloat(getComputedStyle(document.querySelector(".glong p")).fontSize),ov:document.documentElement.scrollWidth-document.documentElement.clientWidth}))()');
  ok('「文字を大きく」のとき、手引きの文字も大きくなる（21px以上）', gbig.fs >= 21, J(gbig));
  ok('大きい文字でも、横にはみ出さない', gbig.ov <= 1, J(gbig));
  await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true }); await sleep(250);
  const gsmall = await b.eval('(()=>{const gbad=[...document.querySelectorAll("#g-body .tbl")].filter(t=>t.scrollWidth>t.clientWidth+1&&getComputedStyle(t).overflowX==="visible").length;return {ov:document.documentElement.scrollWidth-document.documentElement.clientWidth,gbad}})()');
  ok('スマホの幅でも、ページ全体は横にはみ出さない（表は表の中でスクロール）', gsmall.ov <= 1 && gsmall.gbad === 0, J(gsmall));
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.eval('App.setUi("big",false);App.setUi("guideMode","short")');
  // 手引きの文章が「画面にある」と言っている言葉は、実際に画面にある
  let pageText = '';
  for (const tab of ['home', 'intake', 'txns', 'kakei', 'journal', 'export', 'settings']) { await b.click('[data-tab="' + tab + '"]'); await sleep(120); pageText += await b.eval('document.body.innerText+" "+[...document.querySelectorAll("[title],[aria-label]")].map(e=>(e.title||"")+" "+(e.getAttribute("aria-label")||"")).join(" ")'); }
  await b.click('[data-tab="txns"]'); await sleep(120);
  await b.eval('App.detail(App.state.txns.find(t=>t.dir==="out"&&!t.medical).id)'); await sleep(200); pageText += await modalText(); await b.eval('App.close()');
  const missing = GD.UI_REFS.filter((x) => !pageText.includes(x));
  ok('手引きが名前を出している画面の言葉（' + GD.UI_REFS.length + '個）が、実際の画面にある', missing.length === 0, missing.join(' / '));
  // 家計だけのとき
  await b.eval('App.state.settings.mode="household";App.guideView.showBiz=false;App.openGuide(null)'); await sleep(200);
  const hh = await b.eval('({n:document.querySelectorAll(".gcardbtn").length,btn:!!document.querySelector("[data-act=gbiz]")})');
  ok('「家計だけ」のときは、個人事業の手引きを隠して（3つ）、見る方法を案内する', hh.n === 3 && hh.btn, J(hh));
  await b.click('[data-act="gbiz"]'); await sleep(150);
  ok('「個人事業の手引きも見る」で、全て（6つ）出る', (await b.eval('document.querySelectorAll(".gcardbtn").length')) === GD.GUIDES.length + 1);
  await b.eval('App.state.settings.mode="both";App.guideView.showBiz=false');
  // 画面写真（簡潔版・詳しい版）
  await b.eval('App.setUi("guideMode","short");App.openGuide("boki","kaji","kakei")'); await sleep(350); await snap(path.join(shots, '11-手引き（簡潔版）.png'));
  await b.eval('App.setUi("guideMode","long");App.openGuide("boki","kaji","kakei")'); await sleep(350); await snap(path.join(shots, '12-手引き（詳しい版）.png'));
  await b.eval('App.setUi("guideMode","short");App.openGuide("boki","kamoku","kakei")'); await sleep(350); await snap(path.join(shots, '14-手引き（勘定科目の表）.png'));
  await b.eval('App.openGuide("glossary",null,"kakei")'); await sleep(250); await snap(path.join(shots, '15-手引き（用語集）.png'));
  await b.eval('App.setUi("guideMode","short");App.openGuide("boki",null,"journal");window.scrollTo(0,0)'); await sleep(300); await snap(path.join(shots, '16-手引き（上の部分と切り替え）.png'));
  await b.eval('App.setUi("guideMode","long");App.openGuide("aoshiro","diff","kakei");'); await sleep(350); await snap(path.join(shots, '18-手引き（白色と青色・詳しい版）.png'));
  await b.click('[data-tab="txns"]'); await sleep(250); await snap(path.join(shots, '17-この画面の読み方ボタン（確かめる）.png'));
  await b.eval('App.setUi("guideMode","short")');

  if (extensionImages) console.log('端末の拡張機能のローカル画像 ' + extensionImages + ' 件');
  ok('配布HTMLに拡張機能への参照なし', !/chrome-extension:/i.test(fs.readFileSync(html, 'utf8')));
    ok('操作のあいだ、外部への通信が1件も起きていない', externalBefore.length === 0 && external.filter((u) => !/example\.com/.test(u)).length === 0, external.slice(0, 5).join(' '));
  const guarded = await b.eval(`(async () => {
    const key = 'meisai-note:v1', snap = 'meisai-note:snaps';
    const newest = JSON.stringify({...App.state, year: 2031});
    const before = localStorage.getItem(snap);
    localStorage.setItem(key, newest);
    App.state.year = 2027;
    App.saveNow();
    App.snapshot('競合後');
    await App.wipeAll();
    return [localStorage.getItem(key) === newest, localStorage.getItem(snap) === before,
      App.state.year === 2027, document.querySelector('#filestate').textContent.includes('別のタブ')];
  })()`);
  ok('ほかのタブで更新された明細と控えは上書きせず、手元の変更も保持する', guarded.every(Boolean));
  ok('画面のエラーが出ていない', errors.length === 0, errors.slice(0, 3).join(' / '));
} catch (err) {
  ok('途中で止まらない', false, err.stack || err.message);
} finally { if (server) server.close(); await b.close(); }

const outDir = path.join(root, 'tests', 'e2e-out'); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'result.txt'), results.join('\n') + '\n');
console.log(results.join('\n'));
console.log('\n' + pass + ' 件 OK / ' + fail + ' 件 NG（画面写真: docs/screenshots/）');
process.exit(fail ? 1 : 0);
