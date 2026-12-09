#!/usr/bin/env node
/* 練習用の明細（examples/）を作る: 4種類の CSV（本物と同じ見出し・並び・文字コード）、Grok の取り込み用JSONの例、貼り付けの例 */
'use strict';
const fs = require('fs'), path = require('path');
const MN = require('../src/index.js');
const root = path.join(__dirname, '..'); const dir = path.join(root, 'examples'); fs.mkdirSync(dir, { recursive: true });
for (const [name, f] of Object.entries(MN.demo.csv(2026))) {
  const bytes = f.sjis ? MN.sjis.encodeSJIS(f.text).bytes : Buffer.from(f.text, 'utf8');
  fs.writeFileSync(path.join(dir, name), bytes);
}
const grok = { format: 'meisai-import', version: 1, year: 2026, generator: 'grok', note: '架空のレシート3枚と、決済アプリの履歴1行', entries: [
  { kind: 'receipt', date: '2026-11-03', payee: 'スーパーみどり 青葉台店', amount: 1900, direction: 'out', method: 'cash', items: [{ name: '国産たまご10個', amount: 268, reduced: true }, { name: '牛乳 1000ml', amount: 238, reduced: true }, { name: '食パン6枚切', amount: 158, reduced: true }, { name: 'バナナ', amount: 198, reduced: true }, { name: '台所用洗剤', amount: 328 }, { name: '鶏むね肉', amount: 412, reduced: true }, { name: 'ゴミ袋45L', amount: 298 }], reduced8: 1274, std10: 626, invoice: true, category_hint: 'food' },
  { kind: 'receipt', date: '2026-10-21', payee: 'ひかりドラッグ 本町店', amount: 3516, direction: 'out', method: 'card', items: [{ name: 'かぜ薬 錠剤 24錠', amount: 1680, medicine: true }, { name: '胃腸薬 顆粒', amount: 1280, medicine: true }, { name: 'ティッシュ 5箱', amount: 398 }, { name: 'ヨーグルト', amount: 158, reduced: true }], medical_hint: 'drug' },
  { kind: 'receipt', date: '2026-11-18', payee: '和食 こもれび', amount: 5500, direction: 'out', method: 'cash', invoice: true, category_hint: 'eatout', note: '但し 飲食代として', unsure: ['payee'] },
  { kind: 'statement_row', date: '2026-11-10', payee: 'ことり文具店', amount: 1280, direction: 'out', method: 'emoney' }
] };
fs.writeFileSync(path.join(dir, 'Grokの取り込み用JSONの例.json'), JSON.stringify(grok, null, 1) + '\n');
fs.writeFileSync(path.join(dir, '貼り付けの例.txt'), ['2026/11/03\tスーパーみどり 青葉台店\t3,468', '2026/11/05\tことりマート 駅前店\t498', '11/9 アマゾン マーケットプレイス 2,980', '11/25 給与 +285,000', '11/27 ひかり電力 ▲8,915'].join('\r\n') + '\r\n');
fs.copyFileSync(path.join(root, 'tests', 'fixtures', 'ocr-example-with-images.json'), path.join(dir, '読み取り結果の例.json'));
console.log('examples/ を作りました');
