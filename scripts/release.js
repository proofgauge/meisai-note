#!/usr/bin/env node
/* 配布用の zip: release/meisai-note-v<version>.zip
 * 中身: 明細ノート.html（1ファイル・ダブルクリックで動く）、使い方.txt、読み取り係（ソースとWindows用の作り方）、Grok Bot 用スキル、練習用の明細、LICENSE、NOTICE.md */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const { zip } = require('./zip.js');
const ver = require('../package.json').version;
cp.execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'inherit' });
cp.execFileSync(process.execPath, [path.join(__dirname, 'make-examples.js')], { stdio: 'inherit' });
const rd = (p) => fs.readFileSync(path.join(root, p));
const crlf = (s) => '\uFEFF' + s.replace(/\r?\n/g, '\r\n');
const dir = 'meisai-note-v' + ver + '/';
const files = [
  { name: dir + '明細ノート.html', data: rd('site/meisai-note.html') },
  { name: dir + '使い方.txt', data: crlf(rd('docs/使い方.txt').toString('utf8')) },
  { name: dir + 'LICENSE', data: rd('LICENSE') },
  { name: dir + 'NOTICE.md', data: rd('NOTICE.md') },
  { name: dir + 'grok/SKILL.md', data: rd('grok/SKILL.md') },
  { name: dir + 'grok/meisai-import.schema.json', data: rd('grok/meisai-import.schema.json') },
  { name: dir + '読み取り係/meisai_ocr.py', data: rd('helper/meisai_ocr.py') },
  { name: dir + '読み取り係/requirements.txt', data: rd('helper/requirements.txt') },
  { name: dir + '読み取り係/build_windows.bat', data: Buffer.from(rd('helper/build_windows.bat').toString('utf8').replace(/\r?\n/g, '\r\n')) },
  { name: dir + '読み取り係/はじめにお読みください.txt', data: crlf(rd('helper/README_ja.txt').toString('utf8')) }
];
for (const n of fs.readdirSync(path.join(root, 'examples')).sort()) files.push({ name: dir + 'examples/' + n, data: rd('examples/' + n) });
const exe = path.join(root, 'helper', 'dist', 'meisai-ocr');
if (fs.existsSync(exe)) console.log('（helper/dist の実行ファイルは zip に入れません。Windows 版は GitHub Actions で作ります）');
fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const out = path.join(root, 'release', 'meisai-note-v' + ver + '.zip');
fs.writeFileSync(out, zip(files));
console.log('書き出しました: release/meisai-note-v' + ver + '.zip（' + Math.round(fs.statSync(out).size / 1024) + 'KB）');
