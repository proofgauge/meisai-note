/* Node から使うとき（テスト・書き出しの確認）: ブラウザと同じファイルを同じ順に読む */
'use strict';
const ORDER = ['util', 'guard', 'sjis', 'statement', 'receipt', 'schema', 'categories', 'classify', 'ledger', 'exports', 'model', 'grok', 'history', 'guide', 'demo'];
const path = require('path');
for (const n of ORDER) require(path.join(__dirname, n + '.js'));
globalThis.MN.importSchema = require('../grok/meisai-import.schema.json');
module.exports = globalThis.MN;
module.exports.ORDER = ORDER;
