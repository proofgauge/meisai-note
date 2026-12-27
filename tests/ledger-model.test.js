'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const MN = require('../src/index.js'); const M = MN.model, L = MN.ledger, C = MN.classify;

function book() {
  const st = M.create(2026);
  const home = M.addAccount(st, 'みどり銀行', 'bank', 'household');
  const biz = M.addAccount(st, '仕事用口座', 'bank', 'business');
  const bcard = M.addAccount(st, '仕事用カード', 'card', 'business');
  return { st, home, biz, bcard };
}
const add = (st, acc, rows, o) => M.addCandidates(st, rows.map((r) => Object.assign({ accountId: acc.id }, r)), Object.assign({ accountId: acc.id, source: 'csv' }, o || {}));
const balanced = (J) => J.every((j) => j.amount > 0 && j.dr && j.cr && j.dr !== j.cr);

test('自動分類: 決まった店・事業用口座・入金', () => {
  const { st, home, biz } = book();
  add(st, home, [{ date: '2026-01-05', desc: 'ｺｰﾌﾟﾐﾄﾞﾘ', amount: 5230, dir: 'out' }, { date: '2026-01-25', desc: 'ｷﾕｳﾖ ﾎｼﾉｶﾞｸｴﾝ', amount: 312000, dir: 'in' }, { date: '2026-01-27', desc: 'ひかり電力', amount: 8915, dir: 'out' }]);
  add(st, biz, [{ date: '2026-01-09', desc: 'ADOBE SYSTEMS', amount: 7780, dir: 'out' }, { date: '2026-01-31', desc: 'ﾌﾘｺﾐ ｶ)ｱｵﾊﾞﾃﾞｻﾞｲﾝ', amount: 330000, dir: 'in' }]);
  const by = (d) => st.txns.find((t) => t.desc.includes(d));
  assert.equal(by('ｺｰﾌﾟ').kakei, 'food'); assert.equal(by('ｺｰﾌﾟ').biz, 0);
  assert.equal(by('電力').kakei, 'utility');
  assert.equal(by('ADOBE').kakei, 'business'); assert.equal(by('ADOBE').biz, 100); assert.equal(by('ADOBE').kamoku, '通信費');
  assert.equal(by('ｱｵﾊﾞ').kakei, 'bizincome'); assert.equal(by('ｱｵﾊﾞ').kamoku, '売上高');
});

test('直すと覚える: 同じ店のまだ確かめていない明細にも当て、来年のノートへ引き継ぐ', () => {
  const { st, home } = book();
  add(st, home, [{ date: '2026-02-01', desc: 'カフェ こもれび 本町店', amount: 640, dir: 'out' }, { date: '2026-02-08', desc: 'ｶﾌｪ ｺﾓﾚﾋﾞ 駅前店', amount: 580, dir: 'out' }, { date: '2026-02-09', desc: 'カフェ こもれび', amount: 720, dir: 'out' }]);
  st.txns[2].confirmed = true; st.txns[2].kakei = 'social';
  const t = st.txns[0]; t.kakei = 'eatout'; const r = C.learn(st, t);
  assert.equal(r.updated, 1); assert.equal(st.txns[1].kakei, 'eatout'); assert.equal(st.txns[1].auto.by, 'user');
  assert.equal(st.txns[2].kakei, 'social', '確かめ済みの明細は変えない');
  add(st, home, [{ date: '2026-03-01', desc: 'カフェ こもれび', amount: 500, dir: 'out' }]);
  assert.equal(st.txns[3].kakei, 'eatout');
  const n = M.nextYear(st); assert.equal(n.year, 2027); assert.equal(n.txns.length, 0); assert.equal(n.rules.length, 1); assert.equal(n.accounts.length, st.accounts.length);
  add(n, n.accounts.find((a) => a.name === 'みどり銀行'), [{ date: '2027-01-04', desc: 'ｶﾌｪｺﾓﾚﾋﾞ', amount: 600, dir: 'out' }]);
  assert.equal(n.txns[0].kakei, 'eatout');
});

test('二重取り込みを防ぐ（同じファイルの中の同じ行は別々に入れる）・取り消し', () => {
  const { st, home } = book();
  const rows = [{ date: '2026-04-01', desc: 'ことりマート', amount: 450, dir: 'out' }, { date: '2026-04-01', desc: 'ことりマート', amount: 450, dir: 'out' }];
  const a = add(st, home, rows); assert.equal(a.added, 2);
  const b = add(st, home, rows.concat([{ date: '2026-04-02', desc: 'ことりマート', amount: 300, dir: 'out' }])); assert.equal(b.dup, 2); assert.equal(b.added, 1);
  const c = add(st, home, [{ date: '2025-12-31', desc: '去年', amount: 1, dir: 'out' }]); assert.equal(c.outOfYear, 1); assert.equal(c.added, 0);
  assert.equal(M.undoBatch(st, b.batch), 1); assert.equal(st.txns.length, 2);
});

test('カード払いのレシートとカード明細の同じ支払いは1件にまとめる', () => {
  const { st, bcard } = book();
  M.addCandidates(st, [{ date: '2026-05-10', desc: 'ことり文具店', amount: 2890, dir: 'out', method: 'card', accountId: 'a-cash', receipt: { items: [{ name: 'ノート', amount: 2890 }], invoice: true } }], { source: 'ocr' });
  const r = add(st, bcard, [{ date: '2026-05-12', desc: 'ｺﾄﾘﾌﾞﾝｸﾞﾃﾝ', amount: 2890, dir: 'out' }]);
  assert.equal(r.merged, 1); assert.equal(st.txns.length, 1); assert.equal(st.txns[0].accountId, bcard.id); assert.ok(st.txns[0].receipt.invoice);
});

test('仕訳: 事業用口座・家事按分・事業主貸／借・振替', () => {
  const { st, home, biz, bcard } = book();
  st.settings.allocation = { '通信費': 40 };
  add(st, biz, [{ date: '2026-06-01', desc: 'ADOBE SYSTEMS', amount: 7780, dir: 'out' }, { date: '2026-06-30', desc: 'ﾌﾘｺﾐ ｶ)ｿﾗｲﾛｼﾔ', amount: 110000, dir: 'in' }, { date: '2026-06-15', desc: 'ｺｰﾌﾟﾐﾄﾞﾘ', amount: 3000, dir: 'out' }]);
  add(st, home, [{ date: '2026-06-27', desc: 'ことりネット 光回線', amount: 5280, dir: 'out' }, { date: '2026-06-27', desc: 'ｺﾄﾘｶ-ﾄﾞ', amount: 12000, dir: 'out' }]);
  const J = (d) => L.journal(st, st.txns.find((t) => t.desc.includes(d)));
  assert.deepEqual(J('ADOBE').map((j) => [j.dr, j.cr, j.amount]), [['通信費', '普通預金', 7780]]);
  assert.deepEqual(J('ｿﾗｲﾛ').map((j) => [j.dr, j.cr, j.amount]), [['普通預金', '売上高', 110000]]);
  const coop = st.txns.find((t) => t.desc.includes('ｺｰﾌﾟ')); assert.equal(coop.biz, 0, '事業用口座でも食費は私用'); 
  assert.deepEqual(J('ｺｰﾌﾟ').map((j) => [j.dr, j.cr, j.amount]), [['事業主貸', '普通預金', 3000]]);
  const net = J('光回線'); assert.deepEqual(net.map((j) => [j.dr, j.cr, j.amount, j.partial]), [['通信費', '事業主借', 2112, true]]);
  const pay = st.txns.find((t) => t.desc === 'ｺﾄﾘｶ-ﾄﾞ'); pay.kakei = 'transfer'; pay.toAccountId = bcard.id;
  assert.deepEqual(J('ｺﾄﾘｶ-ﾄﾞ').map((j) => [j.dr, j.drSub, j.cr, j.amount]), [['未払金', '仕事用カード', '事業主借', 12000]]);
  const all = L.allJournal(st); assert.ok(balanced(all)); assert.ok(L.check(all)); assert.deepEqual(all.map((j) => j.no), all.map((_, i) => i + 1));
});

test('事業の合計・10万円以上の注意・家計簿の集計（事業分と振替を除く）', () => {
  const { st, home, biz } = book();
  add(st, biz, [{ date: '2026-07-01', desc: 'ヨドバシカメラ', amount: 198000, dir: 'out' }, { date: '2026-07-31', desc: 'ﾌﾘｺﾐ ﾓﾘﾉｵﾄ', amount: 220000, dir: 'in' }]);
  add(st, home, [{ date: '2026-07-03', desc: 'ｺｰﾌﾟﾐﾄﾞﾘ', amount: 4000, dir: 'out' }, { date: '2026-07-04', desc: 'ことりネット 光回線', amount: 5000, dir: 'out' }, { date: '2026-07-05', desc: 'ATM ﾋｷﾀﾞｼ', amount: 10000, dir: 'out' }]);
  st.txns.find((t) => t.desc.includes('光回線')).biz = 40;
  st.txns.find((t) => t.desc.includes('ATM')).kakei = 'transfer';
  const b = L.businessTotals(st);
  assert.equal(b.income, 220000); assert.equal(b.expense, 198000 + 2000); assert.equal(b.big.length, 1);
  const k = L.kakeiSummary(st);
  assert.equal(k.grid.food[7], 4000); assert.equal(k.grid.phone[7], 3000); assert.equal(k.grid.business[7], 200000);
  assert.equal(k.totals.consume[7], 7000);
});

test('家計簿だけのモードでは科目・事業%を付けない', () => {
  const st = M.create(2026, { mode: 'household' }); const a = M.addAccount(st, '銀行', 'bank', 'household');
  add(st, a, [{ date: '2026-01-09', desc: 'ADOBE SYSTEMS', amount: 7780, dir: 'out' }]);
  assert.equal(st.txns[0].kamoku, null); assert.equal(st.txns[0].biz, 0); assert.equal(L.allJournal(st).length, 0);
});

test('練習用の家族: 1年分が入り、仕訳が成り立つ', () => {
  const st = MN.demo.build(2026);
  assert.ok(st.txns.length >= 300); const J = L.allJournal(st); assert.ok(J.length > 100); assert.ok(balanced(J));
  const b = L.businessTotals(st); assert.ok(b.income > 0 && b.expense > 0); assert.ok(b.big.some((x) => /ヨドバシ/.test(x.desc)));
});

test('保存と読み込み: 形を確かめ、番号はノートに入っている伏せ方で伏せる', () => {
  const st = MN.demo.build(2026); const back = M.load(M.serialize(st));
  assert.equal(back.txns.length, st.txns.length); assert.equal(back.rules.length, st.rules.length);
  assert.deepEqual(back.settings.mask, MN.guard.DEFAULTS, '伏せ方の設定はノートに入る');
  assert.throws(() => M.load({ format: 'other' }));
  const bad = JSON.parse(M.serialize(st)); bad.txns[0].memo = 'カード 4111111111111111 / 個人番号 123456789018';
  assert.equal(M.load(bad).txns[0].memo, 'カード ＊＊＊＊1111 / 個人番号 ＊＊＊＊');
  bad.settings.mask = { mynumber: 'none', secret: 'none', card: 'none' };
  assert.equal(M.load(bad).txns[0].memo, 'カード 4111111111111111 / 個人番号 123456789018', '伏せないを選んだノートはそのまま');
  const bad2 = JSON.parse(M.serialize(st)); bad2.year = 1800; assert.throws(() => M.load(bad2));
  assert.equal(M.addAccount(st, 'カード 4111111111111111', 'card', 'household').name, 'カード ＊＊＊＊1111');
});

test('ゴミ箱: 消した明細は戻せる。分ける。鍵のかかった月は変えられない', () => {
  const { st, home } = book();
  add(st, home, [{ date: '2026-03-01', desc: 'コープみどり', amount: 3000, dir: 'out' }, { date: '2026-04-01', desc: 'ことりマート', amount: 500, dir: 'out' }]);
  const [a] = st.txns;
  assert.equal(M.removeTxns(st, [a.id], '削除'), 1); assert.equal(st.txns.length, 1); assert.equal(st.trash.length, 1);
  assert.equal(M.restoreTrash(st, [a.id]), 1); assert.equal(st.txns.length, 2); assert.equal(st.trash.length, 0);
  const n = M.split(st, a.id, 800, { kakei: 'daily' }); assert.equal(a.amount, 2200); assert.equal(n.amount, 800); assert.equal(n.kakei, 'daily');
  assert.throws(() => M.split(st, a.id, 2200));
  M.lock(st, '2026-03'); assert.equal(M.isLocked(st, '2026-03-15'), true); assert.equal(M.isLocked(st, '2026-04-01'), false);
  assert.throws(() => M.removeTxns(st, [a.id]), /鍵/); assert.throws(() => M.split(st, a.id, 100), /鍵/);
  const r = add(st, home, [{ date: '2026-03-20', desc: '鍵の月', amount: 10, dir: 'out' }]); assert.equal(r.locked, 1); assert.equal(r.added, 0);
  M.lock(st, '2026'); assert.equal(M.isLocked(st, '2026-12-31'), true); M.unlock(st, '2026'); M.unlock(st, '2026-03');
  assert.equal(M.removeTxns(st, [a.id]), 1);
  assert.equal(M.nextYear(st).settings.locks.length, 0);
});

test('まとめる: 読み込んだノートの、無い明細・口座・ルールだけを足す', () => {
  const st = MN.demo.build(2026); const other = M.load(M.serialize(st));
  other.txns.push({ id: 'tX', date: '2026-12-30', desc: '追加の明細', amount: 1234, dir: 'out', accountId: 'a-cash' });
  other.rules.push({ id: 'rX', key: 'ﾃｽﾄ', dir: 'out', kakei: 'food' });
  const r = M.merge(st, other); assert.equal(r.txns, 1); assert.equal(r.rules, 1); assert.equal(r.dup, st.txns.length - 1);
  assert.throws(() => M.merge(st, M.create(2025)));
});

test('同じ年のノートを入れ替えた場所は、戻る・進むを繰り返しても区別できる', () => {
  const H = MN.history, h = H.createHistory();
  H.record(h, '家計A', '入れ替え', true);
  H.record(h, '家計B', '費目の変更');
  assert.equal(H.undo(h, '家計Bを編集').switchesNote, false);
  assert.equal(H.undo(h, '家計B').switchesNote, true);
  assert.equal(H.redo(h, '家計A').switchesNote, true);
  assert.equal(H.redo(h, '家計B').switchesNote, false);
  assert.equal(H.undo(h, '家計Bを編集').snap, '家計B');
  assert.equal(H.undo(h, '家計B').switchesNote, true);
});

test('戻る・進む（何段でも）と自動の控え（直近20個＋日ごと）', () => {
  const H = MN.history; const h = H.createHistory(3);
  let cur = 'v0';
  for (const v of ['v1', 'v2', 'v3', 'v4']) { H.record(h, cur, v + 'にした'); cur = v; }
  assert.equal(h.undo.length, 3, '上限まで');
  let x = H.undo(h, cur); assert.equal(x.snap, 'v3'); assert.equal(x.label, 'v4にした'); cur = x.snap;
  x = H.undo(h, cur); cur = x.snap; assert.equal(cur, 'v2');
  x = H.redo(h, cur); cur = x.snap; assert.equal(cur, 'v3'); assert.ok(H.canRedo(h));
  H.record(h, cur, '別の変更'); assert.equal(H.canRedo(h), false, '新しく変えたら進むは消える');
  let list = [];
  for (let d = 1; d <= 30; d++) for (let k = 0; k < 3; k++) list = H.addSnapshot(list, { at: '2026-11-' + String(d).padStart(2, '0') + ' 1' + k + ':00', data: d + '-' + k }, { recent: 20, daily: 14 });
  const days = new Set(list.map((s) => s.at.slice(0, 10)));
  assert.ok(list.length <= 34 && list.length >= 20); assert.ok(days.size >= 14); assert.equal(list[list.length - 1].data, '30-2');
});
