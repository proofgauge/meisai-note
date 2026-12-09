// ヘッドレス Chrome を DevTools プロトコルで直接動かす小さな道具（依存なし。Node 22 以上の WebSocket を使う）
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs'; import path from 'node:path';

export async function launch({ chrome = process.env.CHROME || 'google-chrome', profile, width = 1280, height = 900 } = {}) {
  let lastErr = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const port = 9400 + Math.floor(Math.random() * 500);
    const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--lang=ja-JP', '--window-size=' + width + ',' + height, '--remote-debugging-port=' + port, '--user-data-dir=' + profile + '-' + attempt, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
    let exited = null, spawnErr = null; proc.on('exit', (c) => { exited = c; }); proc.on('error', (e) => { spawnErr = e; }); proc.stderr.on('data', () => {});
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline && exited === null && !spawnErr) {
      try { const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); const page = list.find((t) => t.type === 'page'); if (page) return connect(proc, page.webSocketDebuggerUrl); } catch (e) { lastErr = e.message; }
      await sleep(250);
    }
    lastErr = spawnErr ? spawnErr.message : exited !== null ? 'Chrome が終了しました（' + exited + '）' : 'デバッグ用ポートが応答しません';
    try { process.kill(-proc.pid, 'SIGKILL'); } catch {}
  }
  throw new Error('Chrome を起動できませんでした: ' + lastErr);
}

async function connect(proc, url) {
  const ws = new WebSocket(url); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('WebSocket に接続できません')); });
  let id = 0; const wait = new Map(); const listeners = [];
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && wait.has(msg.id)) { const { res, rej } = wait.get(msg.id); wait.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); } else if (msg.method) for (const l of listeners) l(msg); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; wait.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const b = {
    send, on: (fn) => listeners.push(fn),
    async eval(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('画面内のエラー: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; },
    async waitFor(expr, ms = 10000) { const d = Date.now() + ms; while (Date.now() < d) { try { if (await b.eval(expr)) return true; } catch {} await sleep(100); } throw new Error('待ちきれませんでした: ' + expr); },
    async goto(url) { await send('Page.navigate', { url }); await sleep(300); await b.waitFor('document.readyState === "complete"'); },
    async click(sel) { const ok = await b.eval('(()=>{const e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return false;e.scrollIntoView({block:"center"});e.click();return true})()'); if (!ok) throw new Error('見つかりません: ' + sel); await sleep(150); },
    async clickText(sel, text) { const ok = await b.eval('(()=>{const e=[...document.querySelectorAll(' + JSON.stringify(sel) + ')].find(x=>x.textContent.includes(' + JSON.stringify(text) + '));if(!e)return false;e.scrollIntoView({block:"center"});e.click();return true})()'); if (!ok) throw new Error('見つかりません: ' + sel + ' 「' + text + '」'); await sleep(150); },
    async setValue(sel, v) { const ok = await b.eval('(()=>{const e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return false;e.value=' + JSON.stringify(v) + ';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return true})()'); if (!ok) throw new Error('見つかりません: ' + sel); await sleep(100); },
    async setFiles(sel, files) { const doc = await send('DOM.getDocument', { depth: 1 }); const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel }); if (!q.nodeId) throw new Error('見つかりません: ' + sel); await send('DOM.setFileInputFiles', { nodeId: q.nodeId, files }); await sleep(400); },
    async shot(file, { full = false } = {}) { const p = {}; if (full) { const m = await send('Page.getLayoutMetrics'); p.clip = { x: 0, y: 0, width: Math.ceil(m.cssContentSize.width), height: Math.min(Math.ceil(m.cssContentSize.height), 4000), scale: 1 }; p.captureBeyondViewport = true; } const r = await send('Page.captureScreenshot', { format: 'png', ...p }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async close() { try { ws.close(); } catch {} try { process.kill(-proc.pid, 'SIGKILL'); } catch {} }
  };
  return b;
}
