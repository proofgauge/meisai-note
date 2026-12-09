// 人物ごとの試し（ヘッドレス Chrome）。画面に見えている文字だけを頼りに、その人が自然にたどる順で操作し、
// つまずいた所（見つからない・エラー・最初の画面に見えない・小さい・専門用語だけ）を記録する。
// 使い方: npm run release && node scripts/persona/run.mjs [回の名前（例: run1）]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL, fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { launch } from '../cdp.mjs';
const require = createRequire(import.meta.url);
const { unzip } = require('../zip.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ver = require('../../package.json').version;
const runName = process.argv[2] || 'run';
const outDir = path.join(root, 'docs', 'ux_trial'); fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'meisai-persona-'));
const base = path.join(work, 'ユーザーの フォルダ'); fs.mkdirSync(base);
for (const [name, data] of Object.entries(unzip(fs.readFileSync(path.join(root, 'release', 'meisai-note-v' + ver + '.zip'))))) { const p = path.join(base, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); }
const dir = path.join(base, 'meisai-note-v' + ver); const ex = (n) => path.join(dir, 'examples', n);
const url = pathToFileURL(path.join(dir, '明細ノート.html')).href;
const JARGON = ['勘定科目', '家事按分', '借方', '貸方', '仕訳', '事業主貸', '事業主借', '摘要', '振替', '按分', 'インポート', 'JSON', 'CSV'];

async function persona(def) {
  const log = [], stuck = []; let clicks = 0, typing = 0;
  const b = await launch({ profile: path.join(work, 'p-' + def.id), width: def.w, height: def.h });
  const errors = [];
  b.on((m) => { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); if (m.method === 'Page.javascriptDialogOpening') b.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
  await b.send('Runtime.enable'); await b.send('Page.enable');
  const dl = path.join(work, 'dl-' + def.id); fs.mkdirSync(dl);
  try { await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); } catch { await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }); }
  await b.send('Emulation.setDeviceMetricsOverride', { width: def.w, height: def.h, deviceScaleFactor: 1, mobile: false });
  const J = JSON.stringify;
  // 見えている要素を文字でさがす（ボタン・タブ・ラベル・メニュー）
  const findJs = (text, scope) => '(()=>{const vis=(e)=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=="hidden"};const els=[...document.querySelectorAll(' + J((scope || '') + ' button,' + (scope || '') + ' [role=button],' + (scope || '') + ' label,' + (scope || '') + ' [data-tab]') + ')].filter(e=>vis(e)&&!e.disabled&&e.innerText.replace(/\\s+/g,"").includes(' + J(text.replace(/\s+/g, '')) + '));const m=document.querySelector("#modal");const top=!m.hidden?els.filter(e=>m.contains(e)):(!document.querySelector("#cmenu").hidden?els.filter(e=>e.closest("#cmenu")):els);return top.sort((a,b)=>(a.tagName==="LABEL")-(b.tagName==="LABEL"))})()';
  async function see(text, scope) { return b.eval(findJs(text, scope) + '.length>0'); }
  async function tap(text, why, scope) {
    const info = await b.eval('(()=>{const e=' + findJs(text, scope) + '[0];if(!e)return null;const r=e.getBoundingClientRect();const fold=r.bottom<=innerHeight&&r.top>=0;e.scrollIntoView({block:"center"});const r2=e.getBoundingClientRect();e.click();return {h:Math.round(r2.height),w:Math.round(r2.width),fold,fs:parseFloat(getComputedStyle(e).fontSize)}})()');
    clicks++;
    if (!info) { const mo = await b.eval('!document.querySelector("#modal").hidden'); stuck.push({ step: why, problem: '「' + text + '」が見つからない' + (mo ? '（小窓が開いたまま: ' + (await b.eval('document.querySelector("#modal-body").innerText.slice(0,40)')).replace(/\n/g, ' ') + '）' : '') }); log.push('✗ ' + why + ' — 「' + text + '」が見つからない'); if (mo) await b.eval('App.close()'); await b.eval('App.closeMenu()'); return false; }
    if (info.h < 44 && !/menuitem/.test(text)) stuck.push({ step: why, problem: '「' + text + '」の押す場所が小さい（高さ ' + info.h + 'px）' });
    if (def.checkFold && !info.fold) stuck.push({ step: why, problem: '「' + text + '」が最初の画面に見えず、下へ動かさないと見つからない' });
    log.push('・' + why + ' →「' + text + '」' + (info.fold ? '' : '（下へ動かして）'));
    await sleep(250); return true;
  }
  async function type(sel, v, why) { typing++; const okk = await b.eval('(()=>{const e=document.querySelector(' + J(sel) + ');if(!e||!e.offsetParent)return false;e.value=' + J(v) + ';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return true})()'); if (!okk) stuck.push({ step: why, problem: '入れる欄が見つからない' }); log.push('・' + why + '（入力）'); await sleep(120); return okk; }
  async function choose(sel, v, why) { return type(sel, v, why); }
  async function file(p, why) { clicks++; await b.eval('0'); const doc = await b.send('DOM.getDocument', { depth: 1 }); const q = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#f-any' }); await b.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [p] }); log.push('・' + why + '（ファイルを選ぶ: ' + path.basename(p) + '）'); await sleep(500); }
  const toast = () => b.eval('document.querySelector("#toast").classList.contains("on")?document.querySelector("#toast").innerText:""');
  async function expectNoError(why) { const t = await toast(); if (/入れてください|できません|見つかりません|違います|エラー/.test(t)) { stuck.push({ step: why, problem: 'エラーの知らせ: ' + t }); log.push('  ⚠ ' + t); return false; } return true; }
  async function jargon(where) {
    const found = await b.eval('(()=>{const w=document.createTreeWalker(document.querySelector("#main"),NodeFilter.SHOW_TEXT);const J=' + J(JARGON) + ';const out=new Set();let n;while(n=w.nextNode()){const p=n.parentElement;if(!p||!p.offsetParent||p.closest(".term,small,.muted,.small,option")||p.querySelector(".term"))continue;for(const j of J)if(n.textContent.includes(j))out.add(j)}return [...out]})()');
    const bad = found.filter((j) => !(def.okJargon || []).includes(j));
    if (bad.length) stuck.push({ step: where, problem: '説明なしの専門用語が大きく出ている: ' + bad.join('・') });
  }
  async function shot(name) { await b.eval('document.querySelector("#toast").classList.remove("on")'); await sleep(200); await b.shot(path.join(outDir, 'shots', runName + '_' + def.id + '_' + name + '.png')); }
  const ctx = { b, tap, see, type, choose, file, toast, expectNoError, jargon, shot, stuck, log, J, sleep };
  try { await b.goto(url); await b.waitFor('typeof App==="object"'); await def.steps(ctx); }
  catch (err) { stuck.push({ step: '途中', problem: '止まった: ' + err.message }); }
  finally {
    const fs2 = await b.eval('parseFloat(getComputedStyle(document.body).fontSize)').catch(() => 0);
    await b.close();
    return { id: def.id, name: def.name, view: def.w + '×' + def.h, clicks, typing, stuck, log, errors, font: fs2 };
  }
}

const personas = [
  { id: 'A', name: '70代で家計簿をつけたい人', w: 1024, h: 768, checkFold: true, okJargon: ['CSV'], async steps(c) {
    // 文字が小さいと感じて、大きくするボタンを探す
    await c.tap('文字を大きく', '文字が小さいので大きくしたい');
    await c.tap('家計だけ', 'はじめの質問に答える');
    await c.shot('1_入れる');
    await c.file(ex('みどり銀行_入出金明細（三菱UFJ形式・Shift_JIS）.csv'), '銀行のサイトで保存した明細を選ぶ');
    // 呼び名はそのままで、まず大きいボタンを押す（自然な動き）
    await c.tap('行を入れる', '確認の画面で、そのまま入れるボタンを押す');
    if (!(await c.expectNoError('そのまま入れる'))) { await c.type('#pv-acct-name', 'みどり銀行', '言われたので呼び名を入れる'); await c.tap('行を入れる', 'もう一度入れる'); }
    await c.tap('ホーム', 'ホームに戻って次にやることを見る');
    await c.shot('2_ホーム');
    await c.tap('確かめる', '「次にやること」の大きいボタンを押す', '#main');
    await c.jargon('確かめる画面');
    // v0.3: 画面の意味が分からないので「この画面の読み方」を押す（手引き）
    await c.tap('この画面の読み方', '何をする画面か分からないので、右上の「この画面の読み方」を押す');
    if (!(await c.see('簡潔版', '#main')) || !(await c.see('詳しい版', '#main'))) c.stuck.push({ step: '手引き', problem: '「簡潔版」「詳しい版」の切り替えが見つからない' });
    if (!(await c.b.eval('/確かめる/.test((document.querySelector(".gstep.hl")||{}).innerText||"")'))) c.stuck.push({ step: '手引き', problem: '「確かめる」の画面で押したのに、確かめる方法の説明が最初に出ない' });
    await c.shot('3_手引き（簡潔版）');
    await c.tap('詳しい版', '説明が足りないので「詳しい版」を押す', '.top');
    if (!(await c.b.eval('/よくある間違い/.test(document.querySelector("#main").innerText)'))) c.stuck.push({ step: '手引き', problem: '詳しい版にしても「よくある間違い」が出ない' });
    await c.shot('4_手引き（詳しい版）');
    await c.tap('簡潔版', '長いので「簡潔版」に戻す', '.top');
    await c.tap('元の画面', '読み終わったので、元の画面にもどる', '.top');
    if (!(await c.b.eval('App.tab==="txns"'))) c.stuck.push({ step: '手引き', problem: '「元の画面にもどる」で確かめる画面に戻らない' });
    // 1件の費目を直す（操作ボタンから。右クリックは使わない）
    const firstIn = await c.b.eval('!!document.querySelector("#main tbody tr[data-id]")?.classList.contains("in")');
    await c.tap('操作', '1行目の操作ボタンを押す', '#main tbody');
    await c.tap('費目を直す', 'メニューから費目を直す');
    await c.tap(firstIn ? 'その他の収入' : '食費', firstIn ? '入金なので「その他の収入」を選ぶ' : '食費を選ぶ');
    if (await c.see('合っている', '#main')) await c.tap('合っている', '残りはまとめて確認済みにする', '#main'); else await c.tap('全部の明細を見る', '「全部済みました」の下のボタンで全部を見る', '#main');
    // うっかり消して戻す
    await c.tap('操作', 'もう一度操作ボタン', '#main tbody'); await c.tap('削除', 'うっかり削除を押す');
    await c.tap('戻る', '慌てて「戻る」を押す', '.top');
    const t = await c.toast(); if (!/戻しました/.test(t)) c.stuck.push({ step: '戻る', problem: '戻したことが分からない: ' + t });
    await c.tap('家計簿', '家計簿を見る'); await c.jargon('家計簿'); await c.shot('3_家計簿');
    await c.tap('印刷する', '家計簿を印刷する');
    // v0.3: 「振替」の意味が分からないので、手引きで探す
    await c.tap('手引き', '「振替」の意味を知りたい', '.tabs');
    await c.type('#g-q', 'ふりかえ', '「ふりかえ」と入れる');
    if (!(await c.b.eval('/お金の置き場所を変えただけ/.test(document.querySelector("#g-body").innerText)'))) c.stuck.push({ step: '手引き', problem: '「ふりかえ」で探しても、振替の意味が出ない' });
    await c.shot('5_手引きで言葉を探す');
    await c.tap('ホーム', 'ホームへ');
    await c.tap('控えをダウンロード', 'ノートの控えを取る', '#main');
    if (await c.b.eval('!document.querySelector("[data-tab=journal]").hidden')) c.stuck.push({ step: 'タブ', problem: '家計だけなのに「仕事の帳簿」のタブが出ている' });
    if (await c.b.eval('/仕事の分/.test(document.querySelector("#main").innerText)')) c.stuck.push({ step: 'ホーム', problem: '家計だけなのに仕事の言葉が出ている' });
  } },
  { id: 'B', name: '初めての個人事業主', w: 1280, h: 800, checkFold: true, okJargon: ['CSV', '仕訳', '借方', '貸方'], async steps(c) {
    await c.tap('個人事業もある', 'はじめの質問に答える');
    await c.file(ex('あおば銀行_事業用（楽天銀行形式）.csv'), '仕事用の銀行の明細を入れる');
    await c.type('#pv-acct-name', 'あおば銀行', '呼び名を入れる');
    if (!(await c.see('仕事用', '#modal'))) c.stuck.push({ step: '口座', problem: '仕事用の口座だと伝える欄が見つからない' });
    await c.choose('#pv-acct-use', 'business', '「仕事用ですか？」に「はい」');
    await c.tap('行を入れる', '入れる'); await c.expectNoError('入れる');
    await c.tap('入れる', 'もう1つ入れる（カード）', '.tabs');
    await c.file(ex('みどりカード_明細（楽天カード形式）.csv'), '家のカードの明細を入れる');
    await c.type('#pv-acct-name', 'みどりカード', '呼び名を入れる');
    await c.tap('行を入れる', '入れる'); await c.expectNoError('入れる');
    await c.jargon('確かめる画面'); await c.shot('1_確かめる');
    // ネット回線の一部を仕事の分に
    await c.type('#t-q', '光回線', '光回線を探す'); await c.sleep(200);
    await c.tap('操作', '操作ボタン', '#main tbody'); await c.tap('仕事の割合を変える', '仕事の割合');
    await c.tap('30%', '30% を選ぶ');
    await c.tap('仕事の帳簿', '仕事の帳簿を見る'); await c.jargon('仕事の帳簿'); await c.shot('2_仕事の帳簿');
    // v0.3: 仕訳の意味が分からない → 手引き。家事按分は、ひらがなで探す
    await c.tap('この画面の読み方', '「使い道」「出どころ」って何？ と思って、読み方を開く');
    if (!(await c.b.eval('(document.querySelector(".gstep.hl")||{id:""}).id==="gs-boki-read"'))) c.stuck.push({ step: '手引き', problem: '仕事の帳簿の画面で押したのに、仕事の帳簿の読み方が最初に出ない' });
    await c.tap('詳しい版', '詳しく知りたい', '.top');
    await c.shot('3_手引き（仕事の帳簿の読み方）');
    await c.type('#g-q', 'かじあんぶん', 'ひらがなで「かじあんぶん」と探す');
    if (!(await c.see('考え方と、根拠の残し方', '#main'))) c.stuck.push({ step: '手引き', problem: '「かじあんぶん」で、家事按分の手順が出ない' });
    await c.tap('考え方と、根拠の残し方', '見つかった「家事按分の考え方」を開く', '#main');
    if (!(await c.b.eval('/一行/.test((document.querySelector(".gstep.hl")||{}).innerText||"")'))) c.stuck.push({ step: '手引き', problem: '家事按分の手順が開かない' });
    await c.shot('4_手引き（家事按分）');
    await c.tap('手引き', '白色と青色のどちらにするか知りたいので、手引きの一覧へ', '.tabs');
    await c.tap('白色と青色の違い', '「白色と青色の違い・保存期間」を開く', '#main');
    if (!(await c.see('保存期間', '#main'))) c.stuck.push({ step: '手引き', problem: '保存期間が見つからない' });
    await c.tap('簡潔版', '要点だけにする', '.top');
    await c.tap('書き出す', '書き出す', '.tabs');
    await c.tap('この画面の読み方', '申告ノートへの渡し方を確かめる');
    if (!(await c.b.eval('(document.querySelector(".gstep.hl")||{id:""}).id==="gs-handoff-what"'))) c.stuck.push({ step: '手引き', problem: '書き出す画面で押したのに、申告ノートへの渡し方が出ない' });
    await c.tap('元の画面', '元の画面にもどる', '.top');
    await c.tap('申告ノートへ渡すファイルを作る', '申告ノートへ渡す');
    await c.tap('弥生', '弥生会計用に書き出す');
    await c.jargon('書き出す画面');
  } },
  { id: 'C', name: '家計と事業が混ざったフリーランス', w: 1280, h: 800, checkFold: false, okJargon: ['CSV', '仕訳', '借方', '貸方', '振替', '摘要', '事業主貸', '事業主借', '勘定科目', '家事按分', '按分'], async steps(c) {
    await c.tap('個人事業もある', 'はじめの質問に答える');
    await c.file(ex('みどりカード_明細（楽天カード形式）.csv'), '家と仕事で使うカードの明細を入れる');
    await c.type('#pv-acct-name', 'みどりカード', '呼び名'); await c.tap('行を入れる', '入れる');
    await c.file(ex('ことりカード_仕事用（三井住友カード形式・見出しなし・Shift_JIS）.csv'), '仕事用カード');
    await c.type('#pv-acct-name', 'ことりカード', '呼び名'); await c.choose('#pv-acct-use', 'business', '仕事用'); await c.tap('行を入れる', '入れる');
    // 家のカードで払った仕事の物を、右クリックで「仕事の分」に
    await c.tap('確かめる', 'タブ', '.tabs');
    await c.b.eval('App.filter.only=false;App.filter.q="Ａｍａｚｏｎ";App.render()');
    const id = await c.b.eval('(document.querySelector("#main tr[data-id]")||{}).dataset?.id||""');
    if (id) { await c.b.eval('(()=>{const r=document.querySelector("#main tr[data-id]");const q=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:q.left+300,clientY:q.top+10}))})()'); await c.sleep(150); await c.tap('仕事の分にする', '右クリック → 仕事の分にする'); }
    else c.log.push('（Amazon の明細なし）');
    // スーパーの支払いを分ける
    await c.b.eval('App.filter.q="";App.render()');
    await c.tap('操作', '1件目の操作', '#main tbody'); await c.tap('分ける', '分ける');
    await c.type('#s-amt', String(Math.floor((await c.b.eval('App.state.txns.find(t=>t.id===document.querySelector("#modal [data-act=dosplit]").dataset.id).amount'))/2)), '分ける金額（半分）'); await c.tap('分ける', '分けるボタン', '#modal');
    // 割合の設定
    await c.tap('設定', '設定', '.tabs');
    await c.choose('[data-alloc="通信費"]', '30', '通信費の仕事の割合 30%');
    await c.tap('割合を保存', '保存');
    // 済んだ月を締める
    await c.choose('#lock-period', App_month(), '締める月を選ぶ'); await c.tap('締めて鍵をかける', '締める');
    await c.tap('戻る', '間違えたので戻る', '.top');
    await c.tap('書き出す', '書き出す', '.tabs'); await c.tap('申告ノートへ渡すファイルを作る', '申告ノートへ渡す');
    await c.shot('1_書き出す');
  } }
];
function App_month() { return '2026-03'; }

const res = [];
for (const p of personas) res.push(await persona(p));
const md = res.map((r) => '## ' + r.id + '. ' + r.name + '（画面 ' + r.view + '）\n\n- 押した回数: ' + r.clicks + ' / 文字を入れた回数: ' + r.typing + ' / 最後の文字の大きさ: ' + r.font + 'px\n- つまずき: ' + (r.stuck.length ? r.stuck.length + '件' : 'なし') + '\n' + r.stuck.map((s) => '  - **' + s.step + '**: ' + s.problem).join('\n') + (r.errors.length ? '\n- 画面のエラー: ' + r.errors.join(' / ') : '') + '\n\n<details><summary>たどった順</summary>\n\n' + r.log.join('\n') + '\n\n</details>\n').join('\n');
fs.writeFileSync(path.join(outDir, runName + '.md'), '# 人物ごとの試し（' + runName + '・v' + ver + '）\n\n画面に見えている文字だけを頼りに、その人が自然にたどる順でヘッドレス Chrome を操作した記録（scripts/persona/run.mjs）。\n\n' + md);
fs.writeFileSync(path.join(outDir, runName + '.json'), JSON.stringify(res, null, 1));
console.log(md);
const total = res.reduce((a, r) => a + r.stuck.length + r.errors.length, 0);
console.log('\nつまずき 合計 ' + total + '件');
process.exit(process.env.PERSONA_STRICT && total ? 1 : 0);
