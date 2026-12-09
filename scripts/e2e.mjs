// 配布 zip を展開し、file:// で 明細ノート.html をヘッドレス Chrome で実際に操作する確認（依存なし）
// 使い方: npm run release && node scripts/e2e.mjs
//  - 日本語と空白を含む場所に展開して開く。外部への通信が1件も起きないこと（Network のログ＋CSP）
//  - CSV（Shift_JIS・UTF-8・見出しなし）、貼り付け、読み取り結果、Grok の JSON（だめな物ははじく）、直すと覚える、
//    書き出し（実際にダウンロードして中身を検査）、保存と読み込み、番号の遮断
//  - 画面写真を docs/screenshots/ に保存する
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
const url = pathToFileURL(path.join(dir, '明細ノート.html')).href;
const dl = path.join(work, 'ダウンロード'); fs.mkdirSync(dl);

let pass = 0, fail = 0; const results = [];
const ok = (name, cond, detail) => { results.push((cond ? '✓ ' : '✗ ') + name + (cond || !detail ? '' : ' — ' + detail)); cond ? pass++ : fail++; };
const J = (x) => JSON.stringify(x);

const b = await launch({ profile: path.join(work, 'profile'), width: 1280, height: 900 });
const external = [], errors = [];
b.on((m) => {
  if (m.method === 'Network.requestWillBeSent') { const u = m.params.request.url; if (!/^(file|data|blob|about):/.test(u)) external.push(u); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
});
await b.send('Runtime.enable'); await b.send('Page.enable'); await b.send('Network.enable');
try { await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); } catch { await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); }
await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

const snap = async (f) => { await b.eval('(()=>{const t=document.querySelector("#toast");if(t){t.hidden=true;t.style.display="none";setTimeout(()=>{t.style.display=""},0)}})()'); await sleep(50); await b.shot(f); };
const txCount = () => b.eval('App.state.txns.length');
const toast = () => b.eval('document.querySelector("#toast").textContent');
const modalText = () => b.eval('document.querySelector("#modal").hidden ? "" : document.querySelector("#modal-body").innerText');
async function download(act, kind, timeout = 8000) {
  const before = new Set(fs.readdirSync(dl));
  await b.click('[data-act="' + act + '"]' + (kind ? '[data-kind="' + kind + '"]' : ''));
  const d = Date.now() + timeout;
  while (Date.now() < d) { const f = fs.readdirSync(dl).filter((x) => !before.has(x) && !x.endsWith('.crdownload')); if (f.length) { await sleep(150); return { name: f[0], bytes: new Uint8Array(fs.readFileSync(path.join(dl, f[0]))) }; } await sleep(100); }
  throw new Error('ダウンロードされませんでした: ' + act + ' ' + (kind || ''));
}
async function importCsv(file, newName, kind, use) {
  await b.click('[data-tab="intake"]'); await b.setFiles('#f-csv', [ex(file)]);
  await b.waitFor('!document.querySelector("#modal").hidden && !!document.querySelector("#pv-acct")');
  if (newName) { await b.setValue('#pv-acct', '__new'); await b.setValue('#pv-acct-name', newName); await b.setValue('#pv-acct-kind', kind); await b.setValue('#pv-acct-use', use); }
  const info = await modalText();
  await b.click('[data-act="commitstmt"]'); await sleep(200);
  return info;
}

try {
  await b.goto(url);
  await b.waitFor('typeof App === "object" && !!document.querySelector("#main").textContent');
  ok('file:// で開ける（日本語と空白を含むフォルダ）', (await b.eval('document.title')).includes('明細ノート'));
  const csp = await b.eval('document.querySelector("meta[http-equiv=Content-Security-Policy]").content');
  ok('CSP で通信先を持たない（connect-src none）', /connect-src 'none'/.test(csp), csp);
  await snap(path.join(shots, '01-はじめに.png'));

  // 始める
  await b.setValue('#h-year', '2026'); await b.click('input[name="h-mode"][value="both"]').catch(() => {});
  await b.click('[data-act="start"]'); await sleep(200);
  ok('ノートを始められる（2026年・家計簿と事業）', (await b.eval('App.state.year')) === 2026 && (await b.eval('App.state.settings.mode')) === 'both');

  // CSV
  const i1 = await importCsv('みどり銀行_入出金明細（三菱UFJ形式・Shift_JIS）.csv', 'みどり銀行 普通', 'bank', 'household');
  const n1 = await txCount();
  ok('三菱UFJ形式の CSV（Shift_JIS）を見分けて入れられる', /三菱UFJ/.test(i1) && /Shift_JIS/.test(i1) && n1 > 40, i1.slice(0, 120) + ' n=' + n1);
  await b.click('[data-tab="intake"]'); await b.setFiles('#f-csv', [ex('みどりカード_明細（楽天カード形式）.csv')]);
  await b.waitFor('!document.querySelector("#modal").hidden && !!document.querySelector("#pv-acct")');
  await b.setValue('#pv-acct', '__new'); await b.setValue('#pv-acct-name', 'みどりカード'); await b.setValue('#pv-acct-kind', 'card'); await b.setValue('#pv-acct-use', 'household');
  await snap(path.join(shots, '02-CSVの取り込み.png'));
  await b.click('[data-act="commitstmt"]'); await sleep(200);
  const n2 = await txCount(); ok('楽天カード形式の CSV（UTF-8）を入れられる', n2 > n1 + 50, 'n=' + n2);
  await importCsv('あおば銀行_事業用（楽天銀行形式）.csv', 'あおば銀行（事業用）', 'bank', 'business');
  const i4 = await importCsv('ことりカード_仕事用（三井住友カード形式・見出しなし・Shift_JIS）.csv', 'ことりカード（仕事用）', 'card', 'business');
  const n4 = await txCount(); ok('見出しの無いカード明細（Shift_JIS）も中身から列を推測して入れられる', /見出しの無い/.test(i4) && n4 > n2 + 30, i4.slice(0, 100));
  await importCsv('あおば銀行_事業用（楽天銀行形式）.csv', null);
  ok('同じ CSV をもう一度入れても二重にならない', (await txCount()) === n4 && /入れませんでした/.test(await toast()), await toast());

  // 貼り付け
  await b.click('[data-tab="intake"]'); await b.setValue('#paste', fs.readFileSync(ex('貼り付けの例.txt'), 'utf8'));
  await b.click('[data-act="paste"]'); await b.waitFor('!!document.querySelector("#pv-acct")');
  await b.click('[data-act="commitstmt"]'); await sleep(200);
  ok('明細を貼り付けて入れられる（表・1行ずつのメモ）', (await txCount()) >= n4 + 4, 'n=' + (await txCount()));

  // 読み取り結果（写真）
  const nBeforeOcr = await txCount();
  await b.click('[data-tab="intake"]'); await b.setFiles('#f-ocr', [ex('読み取り結果の例.json')]);
  await b.waitFor('!!document.querySelector("#main .rc img")');
  const rv = await b.eval('[...document.querySelectorAll("#main .rc")].map(r=>({d:r.querySelector("[data-r=date]")?.value,p:r.querySelector("[data-r=desc]")?.value,a:+r.querySelector("[data-r=amount]")?.value}))');
  ok('読み取り結果を開くと、画像と読み取った日付・支払先・金額が並ぶ', rv.length >= 8 && rv.some((x) => x.p.includes('スーパーみどり') && x.a === 1900 && x.d === '2026-11-03'), J(rv.slice(0, 3)));
  await snap(path.join(shots, '03-写真の読み取り結果を確かめる.png'));
  await b.eval('(()=>{const r=[...document.querySelectorAll("#main .rc")].find(x=>x.querySelector("[data-r=desc]").value.includes("タクシー"));const i=r.querySelector("[data-r=desc]");i.value="あおばタクシー（打ち合わせ）";i.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await b.click('[data-act="commitreview"]'); await sleep(300);
  const afterOcr = await txCount();
  ok('確かめた読み取り結果を明細に入れられる（直した支払先が入る・カード明細と同じ支払いはまとめる）', afterOcr > nBeforeOcr && (await b.eval('App.state.txns.some(t=>t.desc==="あおばタクシー（打ち合わせ）")')), 'added=' + (afterOcr - nBeforeOcr) + ' ' + (await toast()));

  // Grok
  await b.click('[data-tab="intake"]');
  const badGrok = JSON.parse(fs.readFileSync(ex('Grokの取り込み用JSONの例.json'), 'utf8')); badGrok.entries[0].note = 'マイナンバー 1234 5678 9012';
  await b.setValue('#grokjson', JSON.stringify(badGrok)); await b.click('[data-act="grokpaste"]'); await sleep(200);
  ok('Grok の JSON に番号が入っていたら取り込まない', /取り込めません/.test(await modalText()) && /マイナンバー|12桁/.test(await modalText()), (await modalText()).slice(0, 120));
  await b.click('#modal [data-act="close"]');
  await b.setValue('#grokjson', '{"format":"meisai-import","version":1,"entries":[{"kind":"receipt","date":"2026-11-03","payee":"x","amount":100,"direction":"out","secret":1}]}');
  await b.click('[data-act="grokpaste"]'); await sleep(200);
  ok('Grok の JSON の形が違えば取り込まない（決めた項目以外はだめ）', /取り込めません/.test(await modalText()), (await modalText()).slice(0, 100));
  await b.click('#modal [data-act="close"]');
  const nG = await txCount();
  await b.setFiles('#f-grok', [ex('Grokの取り込み用JSONの例.json')]); await b.waitFor('/Grok が読んだ結果/.test(document.querySelector("#main").innerText)');
  await b.click('[data-act="commitreview"]'); await sleep(300);
  ok('Grok の JSON を確かめてから入れられる', (await txCount()) > nG, 'n=' + (await txCount()) + ' ' + (await toast()));

  // 直すと覚える
  await b.click('[data-tab="txns"]'); await b.setValue('#t-q', 'ＡＥＯＮ'); await sleep(300);
  const aeon = await b.eval('[...document.querySelectorAll("#main tr[data-id]")].map(r=>r.dataset.id)');
  if (aeon.length) {
    await b.setValue('#main tr[data-id="' + aeon[0] + '"] select[data-f="kakei"]', 'food'); await sleep(250);
    const t1 = await toast();
    const same = await b.eval('App.state.txns.filter(t=>/ＡＥＯＮ/.test(t.desc)).map(t=>t.kakei)');
    ok('費目を直すと店を覚え、同じ店の明細にも当てる', /覚えました/.test(t1) && same.every((k) => k === 'food') && (await b.eval('App.state.rules.length')) >= 1, t1 + ' ' + J(same));
  } else ok('費目を直すと店を覚え、同じ店の明細にも当てる', false, 'ＡＥＯＮ の明細が見つからない');
  await b.setValue('#t-q', ''); await sleep(200);
  // 家事按分
  const net = await b.eval('(App.state.txns.find(t=>/光回線/.test(t.desc))||{}).id');
  if (net) { await b.setValue('#main tr[data-id="' + net + '"] input[data-f="biz"]', '40'); await sleep(200); }
  ok('事業% を入れると家事按分の仕訳になる（事業の分だけ経費）', !!net && (await b.eval('MN.ledger.journal(App.state, App.state.txns.find(t=>t.id==="' + net + '")).some(j=>j.partial && j.cr==="事業主借")')));

  // 手で入れる欄の番号の遮断
  await b.click('[data-act="addmanual"]'); await b.waitFor('!!document.querySelector("#m-desc")');
  await b.setValue('#m-date', '2026-12-01'); await b.setValue('#m-desc', 'カード番号 4980 1234 5678 9012'); await b.setValue('#m-amt', '500');
  const nM = await txCount(); await b.click('[data-act="savemanual"]'); await sleep(200);
  ok('手で入れる欄にカード番号などを書くと保存しない', (await txCount()) === nM && /書けません|記録しません|保存できません/.test(await toast()), await toast());
  await b.eval('App.close && App.close()');

  // 画面
  for (const [tab, file] of [['kakei', '05-家計簿.png'], ['journal', '06-仕訳帳.png']]) { await b.click('[data-tab="' + tab + '"]'); await sleep(200); await snap(path.join(shots, file)); }
  const jr = await b.eval('MN.ledger.allJournal(App.state)');
  ok('仕訳がすべて借方・貸方・金額のそろった形になる', jr.length > 30 && jr.every((j) => j.dr && j.cr && j.amount > 0 && j.dr !== j.cr), 'n=' + jr.length);

  // 書き出し
  await b.click('[data-tab="export"]');
  const y = await download('exp', 'yayoi'); const yt = MN.sjis.decode(y.bytes); const yr = MN.statement.parseCSV(yt.text);
  ok('弥生インポート形式を書き出せる（Shift_JIS・25項目・見出しなし・2000）', yt.encoding === 'Shift_JIS' && yr.length === jr.length && yr.every((r) => r.length === 25 && r[0] === '2000'), y.name + ' ' + yt.encoding + ' rows=' + yr.length);
  const f = await download('exp', 'freee'); const fr = MN.statement.parseCSV(MN.sjis.decode(f.bytes).text);
  ok('freee の仕訳インポート用を書き出せる（[表題行]・[明細行]）', fr[0][0] === '[表題行]' && fr.slice(1).every((r) => r[0] === '[明細行]'), f.name);
  const m = await download('exp', 'mf8'); const mt = MN.sjis.decode(m.bytes); const mr = MN.statement.parseCSV(mt.text);
  ok('マネーフォワードの仕訳帳インポート用を書き出せる（UTF-8 も）', mt.encoding === 'UTF-8' && mr[0][0] === '取引No' && mr.slice(1).every((r) => r.length === mr[0].length), m.name);
  const k = await download('exp', 'kakeiCsv'); ok('家計簿（月別）の CSV を書き出せる', /家計簿/.test(k.name) && MN.statement.parseCSV(MN.sjis.decode(k.bytes).text).length > 10, k.name);
  const s = await download('exp', 'shinkokuHandoff'); const so = JSON.parse(MN.sjis.decode(s.bytes).text);
  const sp = (process.env.SHINKOKU_SCHEMA || ''); const serr = fs.existsSync(sp) ? MN.schema.validate(JSON.parse(fs.readFileSync(sp, 'utf8')), so) : [];
  ok('申告ノートへ医療費を渡すファイルが、申告ノートの取り込み用の形に合う', so.format === 'shinkoku-note-import' && so.medical.length >= 2 && serr.length === 0, J(serr).slice(0, 200));
  await snap(path.join(shots, '07-書き出し.png'));

  // 保存・読み込み・再読み込み
  const saved = await download('savejson'); const savedPath = path.join(dl, saved.name); const nS = await txCount();
  await b.goto(url); await b.waitFor('typeof App === "object" && App.state && App.state.txns.length > 0');
  ok('閉じて開き直しても続きから（ブラウザの中に自動保存）', (await txCount()) === nS);
  const tampered = JSON.parse(fs.readFileSync(savedPath, 'utf8')); tampered.txns[0].memo = '暗証番号 1234'; const tp = path.join(work, '細工したノート.json'); fs.writeFileSync(tp, JSON.stringify(tampered));
  await b.setFiles('#f-json', [tp]); await sleep(300);
  ok('暗証番号などが入ったノートのファイルは読み込まない', /読み込みません/.test(await toast()) && (await txCount()) === nS, await toast());
  await b.eval('App.state = MN.model.create(2026); App.render()'); await b.setFiles('#f-json', [savedPath]); await sleep(300);
  ok('保存したファイルを読み込むと元どおり', (await txCount()) === nS);

  // 外への通信
  const externalBefore = external.slice();
  const tries = await b.eval('(async()=>{const r={};try{await window["fe"+"tch"]("https://example.com/");r.f="sent"}catch(e){r.f="blocked"}try{await new Promise((res,rej)=>{const i=new Image();i.onload=res;i.onerror=rej;i.src="https://example.com/x.png"});r.img="sent"}catch(e){r.img="blocked"}return r})()');
  ok('外への送信（fetch・画像）はすべて失敗する', tries.f === 'blocked' && tries.img === 'blocked', J(tries));

  // 練習用の家族で画面写真
  await b.eval('localStorage.clear()'); await b.goto(url); await b.waitFor('!!document.querySelector("[data-act=demo]")');
  await b.click('[data-act="demo"]'); await sleep(500); await b.eval('document.querySelector("#toast").hidden = true; document.querySelector("#toast").style.display="none"');
  await b.click('[data-tab="home"]'); await sleep(200); await snap(path.join(shots, '00-練習用の家族_ホーム.png'));
  await b.click('[data-tab="txns"]'); await sleep(200); await snap(path.join(shots, '04-明細（費目・事業%・科目）.png'));
  await b.click('[data-tab="kakei"]'); await sleep(200); await snap(path.join(shots, '05-家計簿.png'));
  await b.click('[data-tab="journal"]'); await sleep(200); await snap(path.join(shots, '06-仕訳帳.png'));
  await b.click('[data-tab="settings"]'); await sleep(200); await snap(path.join(shots, '08-口座・ルール.png'));
  await b.click('[data-tab="intake"]'); await sleep(200); await snap(path.join(shots, '09-取り込む.png'));

  ok('操作のあいだ、外部への通信が1件も起きていない', externalBefore.length === 0 && external.filter((u) => !/example\.com/.test(u)).length === 0, external.slice(0, 5).join(' '));
  ok('画面のエラーが出ていない', errors.length === 0, errors.slice(0, 3).join(' / '));
} catch (err) {
  ok('途中で止まらない', false, err.stack || err.message);
} finally { await b.close(); }

const outDir = path.join(root, 'tests', 'e2e-out'); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'result.txt'), results.join('\n') + '\n');
console.log(results.join('\n'));
console.log('\n' + pass + ' 件 OK / ' + fail + ' 件 NG（画面写真: docs/screenshots/）');
process.exit(fail ? 1 : 0);
