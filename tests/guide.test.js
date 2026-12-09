// 手引き（src/guide.js）の確認: 両方の版がそろっている・必要な項目がある・出典がある・検索できる・助言や番号の入力を求めていない
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const MN = require('../src/index.js'); const G = MN.guide; const C = MN.categories;
const sourcesMd = fs.readFileSync(path.join(__dirname, '..', 'SOURCES.md'), 'utf8');
const allSteps = G.GUIDES.flatMap((g) => g.steps.map((s) => ({ g, s })));

test('手引きは5つ（家計簿・帳簿の基本・白色と青色・会計ソフト・申告ノート）と用語集がある', () => {
  assert.deepEqual(G.GUIDES.map((g) => g.id), ['kakeibo', 'boki', 'aoshiro', 'software', 'handoff']);
  assert.ok(G.GLOSSARY.length >= 40);
  assert.equal(new Set(G.GUIDES.map((g) => g.id)).size, G.GUIDES.length);
});

test('どの手順にも「簡潔版」と「詳しい版」の両方がある', () => {
  for (const { g, s } of allSteps) {
    const at = g.id + '/' + s.id;
    assert.ok(s.title && s.id, at);
    assert.ok(Array.isArray(s.short) && s.short.length >= 2 && s.short.length <= 4, at + ' 簡潔版は2〜4行');
    s.short.forEach((x) => assert.ok(x.length <= 80, at + ' 簡潔版の1行が長い: ' + x));
    const L = s.long; assert.ok(L, at);
    assert.ok(L.body.length >= 2, at + ' 詳しい版の本文');
    assert.ok(L.mistakes && L.mistakes.length >= 1, at + ' よくある間違い');
    assert.ok(L.iff && L.iff.length >= 1 && L.iff.every((q) => q.length === 2 && q[0] && q[1]), at + ' こんなときは');
    assert.ok(L.terms && L.terms.length >= 1 && L.terms.every((t) => t.length === 2 && t[0] && t[1]), at + ' 言葉の意味');
    const sl = s.short.join('').length, ll = L.body.join('').length;
    assert.ok(ll > sl * 1.5, at + ' 詳しい版は簡潔版より十分に詳しい ' + sl + '/' + ll);
  }
});

test('手順のidは手引きの中で重ならない・「次は」の行き先が実在する', () => {
  for (const g of G.GUIDES) {
    assert.equal(new Set(g.steps.map((s) => s.id)).size, g.steps.length, g.id);
    for (const s of g.steps) for (const t of s.to || []) { assert.ok(t[0] === 'glossary' || G.find(t[0], t[1]), g.id + '/' + s.id + ' → ' + t[0] + '/' + t[1]); assert.ok(t[2]); }
  }
});

test('家計簿の手引きに、費目の決め方と月1回の見直しがある', () => {
  const k = G.find('kakeibo', 'categories'), m = G.find('kakeibo', 'monthly');
  assert.ok(k && m);
  assert.match(m.s.title, /月に1回/);
  assert.match(k.s.long.body.join(''), /振替/);
});

test('仕訳の説明は、借方・貸方を使わない言い方が先にあり、正式な言い方もある', () => {
  const s = G.find('boki', 'shiwake').s;
  assert.ok(!/借方|貸方/.test(s.short[0]) && !/借方|貸方/.test(s.long.body[0]), '最初の説明に借方・貸方を使わない');
  assert.match(s.long.body.join(''), /借方（かりかた）/); assert.match(s.long.body.join(''), /貸方（かしかた）/);
  assert.ok(s.long.examples.length >= 3);
  s.long.examples.forEach((x) => assert.ok(x.t && x.l && x.r));
  // 例の金額は左右同じ
  s.long.examples.forEach((x) => assert.equal((x.l.match(/[\d,]+円/) || [])[0], (x.r.match(/[\d,]+円/) || [])[0], x.t));
});

test('勘定科目の表は、アプリの科目と一致する（過不足なし）', () => {
  const names = C.KAMOKU.map((k) => k.name), mine = G.ACCOUNTS.map((a) => a.n);
  assert.deepEqual(mine.filter((n) => !names.includes(n)), [], '手引きにあって、アプリにない科目');
  assert.deepEqual(names.filter((n) => !mine.includes(n)), [], 'アプリにあって、手引きにない科目');
  G.ACCOUNTS.forEach((a) => { assert.ok(a.p && a.ex, a.n); assert.ok(G.ACCOUNT_YOMI[a.n], a.n + ' の読み'); assert.ok(['in', 'ex', 'mv'].includes(a.g)); });
  assert.ok(G.find('boki', 'kamoku').s.accounts === true);
});

test('事業主貸・事業主借と、家事按分（考え方・根拠の残し方）がある', () => {
  const o = G.find('boki', 'owner').s, k = G.find('boki', 'kaji').s;
  assert.match(o.short.join(''), /事業主貸/); assert.match(o.short.join(''), /事業主借/);
  assert.match(o.long.body.join(''), /経費ではなく/);
  const kt = k.long.body.join('');
  assert.match(kt, /決まった数字はありません/); assert.match(kt, /根拠の残し方/); assert.match(kt, /間取り図/); assert.match(kt, /走行メモ/);
});

test('白色と青色の違いと、保存期間（7年・5年）の表がある。国税庁の数字と合っている', () => {
  const d = G.find('aoshiro', 'diff').s, k = G.find('aoshiro', 'keep').s;
  assert.ok(d.tables[0].rows.length >= 4);
  const dt = JSON.stringify(d.tables) + d.long.body.join('');
  assert.match(dt, /65万円/); assert.match(dt, /55万円/); assert.match(dt, /10万円/);
  assert.equal(k.tables.length, 2);
  const white = JSON.stringify(k.tables[0].rows), blue = JSON.stringify(k.tables[1].rows);
  assert.match(white, /7年/); assert.match(white, /5年/); assert.match(blue, /7年/); assert.match(blue, /300万円以下/);
  assert.match(k.long.body.join(''), /翌年3月15日の翌日/);
  const a = G.find('aoshiro', 'apply').s.long.body.join('');
  assert.match(a, /3月15日/); assert.match(a, /1月16日以降/); assert.match(a, /2か月以内/);
});

test('会計ソフトの手順は、確かめていない部分に「要確認」を付けている（3社とも）', () => {
  ['yayoi', 'freee', 'mf'].forEach((id) => { const s = G.find('software', id).s; assert.match(JSON.stringify(s), /要確認/, id); assert.ok(s.short.some((x) => /要確認/.test(x)), id + ' の簡潔版にも'); });
  const b = G.find('software', 'before').s.long.body.join('');
  assert.match(b, /確かめてはいません/); assert.match(b, /二重/);
  assert.match(G.find('software', 'yayoi').s.long.body.join(''), /仕訳日記帳/);
  assert.match(G.find('software', 'mf').s.long.body.join(''), /仕訳帳/);
});

test('申告ノートへの渡し方は、手順（印・作る・読み込む・確かめ）がそろっている', () => {
  assert.deepEqual(G.GUIDES.find((g) => g.id === 'handoff').steps.map((s) => s.id), ['what', 'mark', 'send', 'import', 'check']);
  assert.match(G.find('handoff', 'import').s.short.join(''), /写真やファイルから入れる/);
});

test('用語集は、1行の説明・読み（ひらがな）・もう少し詳しい説明がそろっている', () => {
  const seen = new Set();
  for (const x of G.GLOSSARY) {
    assert.ok(!seen.has(x.t), '重複 ' + x.t); seen.add(x.t);
    assert.match(x.y, /^[ぁ-ゖー]+$/, x.t + ' の読み');
    assert.ok(x.d && x.d.length <= 60 && !/\n/.test(x.d), x.t + ' の説明は1行');
    assert.ok(x.m && x.m.length > 10, x.t);
  }
  ['家事按分', '事業主貸', '事業主借', '仕訳', '借方', '貸方', '勘定科目', '青色申告', '白色申告', '減価償却', 'インボイス'].forEach((t) => assert.ok(seen.has(t), t));
});

test('「この画面の読み方」の行き先が全て実在し、全ての画面がある', () => {
  ['home', 'intake', 'review', 'txns', 'kakei', 'journal', 'export', 'settings'].forEach((tab) => { const h = G.SCREEN_HELP[tab]; assert.ok(h, tab); assert.ok(G.find(h[0], h[1]), tab + ' → ' + h); assert.ok(G.SCREEN_NAMES[tab], tab); });
  assert.ok(G.UI_REFS.length >= 20 && G.UI_REFS.every((x) => x && x.length < 40));
});

test('出典: 手順が挙げた出典が実在し、どの手引きにも出典があり、SOURCES.md に書いてある', () => {
  const ids = new Set(G.SOURCES.map((s) => s.id));
  allSteps.forEach(({ g, s }) => (s.src || []).forEach((i) => assert.ok(ids.has(i), g.id + '/' + s.id + ' の出典 ' + i)));
  G.GUIDES.forEach((g) => assert.ok(G.sourcesOf(g.id).length >= 1, g.id + ' に出典'));
  for (const s of G.SOURCES) { assert.match(s.u, /^https:\/\/[^\s]+$/); assert.ok(sourcesMd.includes(s.u), 'SOURCES.md にない: ' + s.u); }
  // 国税庁: 記帳の手引き・青色申告・家事関連費
  ['kichou', '2070', '2072', '2210', 'a1-8'].forEach((i) => assert.ok(ids.has(i), i));
  assert.ok(G.sourcesOf('boki').some((s) => /nta\.go\.jp/.test(s.u)) && G.sourcesOf('aoshiro').some((s) => /nta\.go\.jp/.test(s.u)));
  assert.ok(G.find('boki', 'kaji').s.src.includes('2210'));
});

test('検索: ひらがな・カタカナ・漢字・全角の数字・複数の語（AND）', () => {
  const top = (q) => G.search(q).steps.map((x) => x.g.id + '/' + x.s.id);
  assert.equal(top('かじあんぶん')[0], 'boki/kaji'); assert.equal(top('カジアンブン')[0], 'boki/kaji'); assert.equal(top('家事按分')[0], 'boki/kaji');
  assert.ok(top('ほぞん 5ねん').includes('aoshiro/keep'));
  assert.ok(top('保存期間').includes('aoshiro/keep'));
  assert.ok(top('やよい インポート').includes('software/yayoi'));
  assert.ok(top('１０万円').length >= 1, '全角の数字');
  assert.ok(top('しろ あお').includes('aoshiro/diff'));
  assert.deepEqual(top(''), []); assert.deepEqual(top('   '), []); assert.deepEqual(top('ぜんぜんない言葉zzz'), []);
  assert.ok(G.search('じぎょうぬしかし').terms.some((t) => t.t === '事業主貸'));
  assert.ok(G.search('つうしんひ').accounts.some((a) => a.n === '通信費'));
  assert.ok(G.search('かしかた').terms.some((t) => t.t === '貸方'));
  assert.ok(G.search('かじあんぶん').terms.some((t) => t.t === '家事按分'));
  G.search('家事按分').steps.forEach((x) => assert.ok(x.snip && x.snip.length <= 75));
});

test('正規化: かな・全角・記号のゆれを吸収する', () => {
  assert.equal(G.norm('カジ'), G.norm('かじ')); assert.equal(G.norm('Ｔ１２３'), G.norm('t123')); assert.equal(G.norm('事業主・貸'), G.norm('事業主貸'));
});

test('個別の税の助言・番号の入力のお願いを書いていない。免責がある', () => {
  assert.match(G.DISCLAIMER, /個別の税務相談ではありません/); assert.match(G.DISCLAIMER, /税理士法第52条/);
  const text = JSON.stringify(G.GUIDES) + JSON.stringify(G.GLOSSARY) + JSON.stringify(G.ACCOUNTS);
  [/節税/, /おすすめ/, /得をする/, /申告すべき/, /にしてください。.*損/, /(マイナンバー|暗証番号)[^。]{0,20}(入力|入れて)ください/].forEach((re) => assert.ok(!re.test(text), String(re)));
  assert.match(text, /マイナンバー/); // 「入れない」と案内している
  assert.ok(/このノートには入れません/.test(text));
});

test('手引きの文章にリンクや通信の部品がない（出典は文字だけ）', () => {
  const text = JSON.stringify(G.GUIDES) + JSON.stringify(G.GLOSSARY) + JSON.stringify(G.ACCOUNTS);
  assert.ok(!/https?:\/\/|<a |href=|<script|fetch\(|XMLHttp/i.test(text));
});
