#!/usr/bin/env node
/* app/template.html に CSS・JS・取り込み用JSONの形を埋め込み、1ファイルで動く site/meisai-note.html を作る（ネットワーク不要・依存なし） */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const ORDER = ['util', 'guard', 'sjis', 'statement', 'receipt', 'schema', 'categories', 'classify', 'ledger', 'exports', 'model', 'grok', 'history', 'guide', 'demo'];
const APP = ['app/core.js', 'app/screens.js', 'app/screens2.js', 'app/actions.js', 'app/guide.js'];
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const code = ORDER.map((n) => '/* ---- src/' + n + '.js ---- */\n' + read('src/' + n + '.js')).join('\n');
const data = '/* ---- grok/meisai-import.schema.json ---- */\nMN.importSchema = ' + JSON.stringify(JSON.parse(read('grok/meisai-import.schema.json'))) + ';';
const appCode = APP.map((p) => '/* ---- ' + p + ' ---- */\n' + read(p)).join('\n');
const js = safe(code + '\n' + data + '\n' + appCode);
const html = read('app/template.html').replace('/*STYLE*/', () => read('app/style.css')).replace('/*SCRIPTS*/', () => js);
// module 読み込み・fetch・XHR は使わない（file:// で開いても動くように。通信もしない）
if (/type=["']module["']/.test(html) || /\bfetch\s*\(|XMLHttpRequest|sendBeacon|importScripts|new\s+WebSocket|EventSource|navigator\.serviceWorker/.test(code + appCode)) { console.error('通信や file:// で動かなくなるおそれのある記述があります'); process.exit(1); }
if (/<(script|link|img|iframe|object|embed)[^>]+(src|href)=["']?https?:/i.test(html)) { console.error('外部リソースへの参照があります'); process.exit(1); }
const out = path.join(root, 'site', 'meisai-note.html');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (cur !== html) { console.error('site/meisai-note.html が古いです。npm run build を実行してください'); process.exit(1); }
  console.log('site/meisai-note.html は最新です'); process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('書き出しました: site/meisai-note.html（' + Math.round(html.length / 1024) + 'KB）');
