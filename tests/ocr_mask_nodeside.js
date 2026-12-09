
const fs = require('fs'), MN = require(process.argv[2] + '/src/index.js');
let pass = 0, fail = 0;
const ok = (n, c, d) => { console.log((c ? '✓ ' : '✗ ') + n + (c || !d ? '' : ' — ' + d)); c ? pass++ : fail++; };
const flat = (s) => s.replace(/[ \-－]/g, '');
const SECRETS = ['4111111111111111', '5555555555554444', '123456789018', '987654321042'];
for (const p of process.argv.slice(3)) {
  const obj = JSON.parse(fs.readFileSync(p, 'utf8'));
  const label = p.split('/').pop().replace('.json', '');
  const st = MN.model.create(2026);
  const cands = [];
  for (const f of obj.files) for (const pg of f.pages || []) {
    const r = MN.receipt.parsePage(MN.guard.maskDeep(pg, st.settings.mask).value, 2026);
    if (r.kind === 'statement') r.rows.forEach((x) => cands.push({ date: x.date, desc: x.desc, amount: x.amount, dir: x.dir }));
    else cands.push({ date: r.date || '2026-11-20', desc: r.payee || 'x', amount: r.total || 100, dir: 'out', receipt: { items: r.items, invoiceNo: r.invoiceNo || undefined } });
  }
  MN.model.addCandidates(st, cands, { source: 'ocr', label });
  const all = flat(MN.model.serialize(st));
  const bad = SECRETS.filter((n) => all.includes(n));
  ok('ノートに入れた結果（' + label + '）: カード番号・マイナンバーが残っていない（明細 ' + st.txns.length + '件）', st.txns.length >= 4 && bad.length === 0, bad.join(','));
  if (label === '既定') ok('ノートに入れた結果（既定）: インボイスの登録番号 T1234567890123 は残る', /T1234567890123/.test(all));
}
console.log('ノート側: ' + pass + ' 件 OK / ' + fail + ' 件 NG');
process.exit(fail ? 1 : 0);
