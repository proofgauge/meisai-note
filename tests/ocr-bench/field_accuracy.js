#!/usr/bin/env node
/* 読み取り結果（meisai-ocr JSON）を明細ノートと同じ組み立て（src/receipt.js）にかけ、
 * 日付・合計・支払先（レシート）と、明細の各行（日付・金額・入出金）が正解と合うかを数える。
 * 使い方: node tests/ocr-bench/field_accuracy.js <結果.json> [--json] */
'use strict';
const fs = require('fs'), path = require('path');
const MN = require('../../src/index.js');
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, 'truth.json'), 'utf8'));
const res = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const key = (s) => MN.util.merchantKey(s || '').replace(/\s/g, '');
let n = 0, ok = 0; const per = {}; const fails = [];
const tally = { date: [0, 0], total: [0, 0], payee: [0, 0], rows: [0, 0] };
for (const f of res.files) {
  const t = truth[f.name]; if (!t) continue;
  const r = MN.receipt.parsePage(f.pages[0], 2026);
  const fileRes = {};
  if (t.kind === 'receipt') {
    const c = { date: r.date === t.date, total: r.total === t.total, payee: !!r.payee && (key(r.payee).includes(key(t.payee)) || key(t.payee).includes(key(r.payee))) };
    for (const k of Object.keys(c)) { tally[k][1]++; if (c[k]) tally[k][0]++; else fails.push(f.name + ' ' + k + ': 正解=' + t[k] + ' 読み=' + r[k]); }
    fileRes.kind = r.kind; Object.assign(fileRes, c);
  } else {
    const got = r.rows || [];
    for (const row of t.rows) {
      tally.rows[1]++;
      const hit = got.find((g) => g.date === row.date && g.amount === row.amount && (!row.dir || g.dir === row.dir));
      if (hit) tally.rows[0]++; else fails.push(f.name + ' 行: ' + row.date + ' ' + row.amount + ' ' + (row.dir || ''));
    }
    fileRes.rows = got.length + '/' + t.rows.length;
  }
  per[f.name] = fileRes;
}
const pct = (a) => (a[1] ? (100 * a[0] / a[1]).toFixed(1) + '%（' + a[0] + '/' + a[1] + '）' : '-');
console.log('日付 ' + pct(tally.date) + ' / 合計 ' + pct(tally.total) + ' / 支払先 ' + pct(tally.payee) + ' / 明細の行 ' + pct(tally.rows));
if (fails.length) console.log('合わなかった所:\n  ' + fails.join('\n  '));
if (process.argv.includes('--json')) console.log(JSON.stringify({ tally, per }, null, 1));
