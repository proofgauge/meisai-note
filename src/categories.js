/* 費目の表と、最初から入っている分類ルール。
 * 家計簿の費目: 総務省統計局「家計調査 収支項目分類（2025年1月改定）」の大分類（10大費目・非消費支出・実収入）に寄せた、ふだん使いの名前。
 * 勘定科目: 国税庁「青色申告決算書（一般用）」の経費の科目と、「帳簿の記帳のしかた」の事業主貸・事業主借。
 * 出典は SOURCES.md。ここに無い店は、ユーザーが一度直すと次から覚える（classify.js）。 */
(function (G) {
  'use strict';
  const MN = G.MN = G.MN || {};
  // id, 表示名, 家計調査の大分類, 入出金
  const KAKEI = [
    ['food', '食費', '食料', 'out'], ['eatout', '外食', '食料', 'out'], ['housing', '住まい', '住居', 'out'],
    ['utility', '電気・ガス・水道', '光熱・水道', 'out'], ['daily', '日用品・家具', '家具・家事用品', 'out'], ['clothes', '衣服・靴', '被服及び履物', 'out'],
    ['medical', '医療・薬', '保健医療', 'out'], ['transport', '交通', '交通・通信', 'out'], ['car', '自動車', '交通・通信', 'out'], ['phone', '通信', '交通・通信', 'out'],
    ['education', '教育', '教育', 'out'], ['hobby', '趣味・娯楽', '教養娯楽', 'out'], ['social', '交際費', 'その他の消費支出', 'out'], ['misc', 'その他の支出', 'その他の消費支出', 'out'],
    ['tax', '税金', '非消費支出（直接税）', 'out'], ['social_ins', '社会保険料', '非消費支出（社会保険料）', 'out'], ['insurance', '保険（生命・損害）', '実支出以外の支払', 'out'],
    ['business', '事業用', '（事業の支出・家計の外）', 'out'],
    ['salary', '給与', '実収入（勤め先収入）', 'in'], ['bizincome', '事業の収入', '実収入（事業・内職収入）', 'in'], ['pension', '年金', '実収入（公的年金給付）', 'in'], ['other_in', 'その他の収入', '実収入（その他）', 'in'],
    ['transfer', '振替（口座間・カード払い）', '（集計しない）', 'both']
  ].map(([id, name, group, dir]) => ({ id, name, group, dir }));
  // 勘定科目（決算書の並び）。kind: income / expense / asset / liability / owner
  const KAMOKU = [
    ['売上高', 'income', '売上（収入）金額'], ['雑収入', 'income', '雑収入'], ['仕入高', 'expense', '仕入金額'],
    ['租税公課', 'expense', '⑧'], ['荷造運賃', 'expense', '⑨'], ['水道光熱費', 'expense', '⑩'], ['旅費交通費', 'expense', '⑪'], ['通信費', 'expense', '⑫'],
    ['広告宣伝費', 'expense', '⑬'], ['接待交際費', 'expense', '⑭'], ['損害保険料', 'expense', '⑮'], ['修繕費', 'expense', '⑯'], ['消耗品費', 'expense', '⑰'],
    ['減価償却費', 'expense', '⑱'], ['福利厚生費', 'expense', '⑲'], ['給料賃金', 'expense', '⑳'], ['外注工賃', 'expense', '㉑'], ['利子割引料', 'expense', '㉒'],
    ['地代家賃', 'expense', '㉓'], ['貸倒金', 'expense', '㉔'],
    ['新聞図書費', 'expense', '空欄の科目'], ['支払手数料', 'expense', '空欄の科目'], ['会議費', 'expense', '空欄の科目'], ['車両費', 'expense', '空欄の科目'], ['研修費', 'expense', '空欄の科目'],
    ['雑費', 'expense', '㉛'],
    ['現金', 'asset', ''], ['普通預金', 'asset', ''], ['未払金', 'liability', ''], ['事業主貸', 'owner', ''], ['事業主借', 'owner', '']
  ].map(([name, kind, line]) => ({ name, kind, line }));
  const EXPENSE = KAMOKU.filter((k) => k.kind === 'expense').map((k) => k.name);
  // 最初から入っている分類ルール（上から順に見る）。p: 内容に対する正規表現（半角にそろえた文字に当てる）
  const RULES = [
    { p: '(カード|ｶ-ﾄﾞ|ｶｰﾄﾞ|ｶ-ﾄ|カ-ド)(ご?利用代金|支払|引落|代金)?|クレジット|ATM|ｴ-ﾃｲｴﾑ|引出|ﾋｷﾀﾞｼ|口座振替\\(カード|振替$|ﾌﾘｶｴ$', kakei: 'transfer', kamoku: null, dir: 'out', name: 'カードの支払い・引出し' },
    { p: '(給与|給料|賞与|ｷﾕｳﾖ|ｷｭｳﾖ|ｼﾖｳﾖ|ｼｮｳﾖ)', kakei: 'salary', kamoku: null, dir: 'in', name: '給与' },
    { p: '(年金|ﾈﾝｷﾝ|ｺｳﾈﾝ|ｺｸﾐﾝﾈﾝｷﾝ)', kakei: 'pension', kamoku: null, dir: 'in', name: '年金' },
    { p: '(利息|ﾘｿｸ|ﾘｿｯｸ)', kakei: 'other_in', kamoku: null, dir: 'in', name: '利息' },
    { p: '(国民健康保険|国保|ｺｸﾎ|介護保険|後期高齢|国民年金|ｺｸﾐﾝﾈﾝｷﾝ|健康保険料)', kakei: 'social_ins', kamoku: null, dir: 'out', name: '社会保険料（経費ではなく、社会保険料控除）' },
    { p: '(住民税|市県民税|市民税|所得税|ｼﾞﾕｳﾐﾝｾﾞｲ|ｼｾｲﾐﾝｾﾞｲ)', kakei: 'tax', kamoku: null, dir: 'out', name: '所得税・住民税（経費になりません）' },
    { p: '(固定資産税|自動車税|事業税|印紙|収入印紙)', kakei: 'tax', kamoku: '租税公課', dir: 'out', name: '税金（事業分は租税公課）' },
    { p: '(生命保険|生命|共済|ｾｲﾒｲ)', kakei: 'insurance', kamoku: null, dir: 'out', name: '生命保険（経費ではなく、生命保険料控除）' },
    { p: '(損害保険|火災保険|自動車保険|損保|ｿﾝﾎﾟ)', kakei: 'insurance', kamoku: '損害保険料', dir: 'out', name: '損害保険' },
    { p: '(病院|医院|クリニック|ｸﾘﾆﾂｸ|ｸﾘﾆｯｸ|歯科|内科|外科|眼科|皮膚科|耳鼻|小児科|整形|診療所|整骨|接骨|鍼灸|医療センター)', kakei: 'medical', kamoku: null, dir: 'out', name: '病院・医院', medical: 'treat' },
    { p: '(薬局|調剤|ドラッグ|ﾄﾞﾗﾂｸﾞ|ﾄﾞﾗｯｸﾞ|薬品|マツモトキヨシ|ｳｴﾙｼｱ|ウエルシア|スギ薬局|ツルハ|サンドラッグ|ココカラ)', kakei: 'medical', kamoku: null, dir: 'out', name: '薬局・ドラッグストア', medical: 'drug' },
    { p: '(介護|デイサービス|ﾃﾞｲｻ-ﾋﾞｽ|訪問看護|ヘルパー)', kakei: 'medical', kamoku: null, dir: 'out', name: '介護サービス', medical: 'care' },
    { p: '(電力|電気|でんき|ﾃﾞﾝｷ|ﾃﾞﾝﾘｮｸ|ﾃﾞﾝﾘﾖｸ|ガス|ｶﾞｽ|水道|ｽｲﾄﾞｳ|下水)', kakei: 'utility', kamoku: '水道光熱費', dir: 'out', name: '電気・ガス・水道' },
    { p: '(光回線|プロバイダ|ドコモ|ﾄﾞｺﾓ|docomo|au |KDDI|ソフトバンク|ｿﾌﾄﾊﾞﾝｸ|SoftBank|楽天モバイル|ワイモバイル|UQ|NTT|ｴﾇﾃｲﾃｲ|携帯|ｹｲﾀｲ|通信|インターネット|Wi-?Fi|サーバー|ドメイン)', kakei: 'phone', kamoku: '通信費', dir: 'out', name: '電話・ネット' },
    { p: '(郵便|切手|ゆうパック|ヤマト運輸|宅急便|佐川|ﾔﾏﾄ|ｻｶﾞﾜ|レターパック|宅配)', kakei: 'misc', kamoku: '荷造運賃', dir: 'out', name: '郵便・宅配' },
    { p: '(ENEOS|ｴﾈｵｽ|出光|apollostation|コスモ石油|ｺｽﾓ|シェル|ガソリン|SS$|給油|洗車|オートバックス|イエローハット|車検)', kakei: 'car', kamoku: '車両費', dir: 'out', name: 'ガソリン・車' },
    { p: '(駐車場|ﾁﾕｳｼﾔ|パーキング|ﾊﾟ-ｷﾝｸﾞ|ETC|高速道路|NEXCO|首都高)', kakei: 'car', kamoku: '旅費交通費', dir: 'out', name: '駐車場・高速' },
    { p: '(JR|ＪＲ|鉄道|電鉄|メトロ|地下鉄|バス|ﾊﾞｽ|タクシー|ﾀｸｼ-|交通|Suica|PASMO|ICOCA|モバイルSuica|新幹線|航空|ANA|JAL|エアライン|ﾃﾂﾄﾞｳ|ﾃﾂﾄﾞｳ)', kakei: 'transport', kamoku: '旅費交通費', dir: 'out', name: '電車・バス・タクシー' },
    { p: '(ホテル|旅館|宿泊|じゃらん|楽天トラベル)', kakei: 'hobby', kamoku: '旅費交通費', dir: 'out', name: '宿泊' },
    { p: '(家賃|ﾔﾁﾝ|管理費|地代)', kakei: 'housing', kamoku: '地代家賃', dir: 'out', name: '家賃' },
    { p: '(書店|書房|ブックス|BOOK|本屋|紀伊國屋|新聞|Kindle|ｼﾝﾌﾞﾝ)', kakei: 'hobby', kamoku: '新聞図書費', dir: 'out', name: '本・新聞' },
    { p: '(文具|文房具|事務用品|アスクル|コピー|印刷|ﾌﾞﾝｸﾞ)', kakei: 'daily', kamoku: '消耗品費', dir: 'out', name: '文具・事務用品' },
    { p: '(家電|ヨドバシ|ビックカメラ|ヤマダ電機|ケーズ|エディオン|パソコン|PC)', kakei: 'daily', kamoku: '消耗品費', dir: 'out', name: '家電・パソコン（10万円以上は減価償却）' },
    { p: '(アマゾン|ｱﾏｿﾞﾝ|AMAZON|楽天市場|ﾗｸﾃﾝｲﾁﾊﾞ|Yahoo!?ショッピング|メルカリ|ﾒﾙｶﾘ)', kakei: 'daily', kamoku: '消耗品費', dir: 'out', name: 'ネット通販', weak: true },
    { p: '(手数料|ﾃｽｳﾘﾖｳ|ﾃｽｳﾘｮｳ)', kakei: 'misc', kamoku: '支払手数料', dir: 'out', name: '手数料' },
    { p: '(居酒屋|酒場|レストラン|食堂|和食|洋食|中華|寿司|鮨|焼肉|ラーメン|カフェ|珈琲|コーヒー|ｺ-ﾋ-|喫茶|ダイニング|バル|ビストロ|マクドナルド|スターバックス|ｽﾀ-ﾊﾞﾂｸｽ|ドトール|すき家|吉野家|松屋|ガスト|サイゼリヤ|ﾚｽﾄﾗﾝ)', kakei: 'eatout', kamoku: '会議費', dir: 'out', name: '外食・カフェ', weak: true },
    { p: '(スーパー|ｽ-ﾊﾟ-|マート|ﾏ-ﾄ|イオン|ｲｵﾝ|西友|ｾｲﾕｳ|ライフ|イトーヨーカドー|ヨークベニマル|業務スーパー|まいばすけっと|生協|コープ|COOP|ｺ-ﾌﾟ|精肉|鮮魚|青果|ベーカリー|パン)', kakei: 'food', kamoku: null, dir: 'out', name: 'スーパー' },
    { p: '(セブン|ｾﾌﾞﾝ|ローソン|ﾛ-ｿﾝ|ファミリーマート|ﾌｱﾐﾘ-ﾏ-ﾄ|ﾌｧﾐﾘｰﾏｰﾄ|ミニストップ|デイリーヤマザキ|コンビニ)', kakei: 'food', kamoku: null, dir: 'out', name: 'コンビニ', weak: true },
    { p: '(ユニクロ|ｳﾆｸﾛ|GU|しまむら|洋服|靴|ABCマート|ワークマン)', kakei: 'clothes', kamoku: null, dir: 'out', name: '衣服・靴' },
    { p: '(ニトリ|ｶｲﾝｽﾞ|カインズ|コーナン|ホームセンター|無印良品|ダイソー|ｾﾘｱ|セリア|100円|キャンドゥ|ロフト|東急ハンズ|ハンズ)', kakei: 'daily', kamoku: '消耗品費', dir: 'out', name: '日用品・ホームセンター', weak: true },
    { p: '(学習塾|塾|学校|授業料|教材|ｶﾞｯｺｳ)', kakei: 'education', kamoku: null, dir: 'out', name: '教育' },
    { p: '(Netflix|NETFLIX|Spotify|SPOTIFY|Apple\\.com|APPLE COM|Google Play|GOOGLE|映画|シネマ|カラオケ|ゲーム|U-NEXT|Disney|YouTube)', kakei: 'hobby', kamoku: null, dir: 'out', name: '動画・音楽・娯楽' },
    { p: '(Adobe|ADOBE|Microsoft|MICROSOFT|Zoom|ZOOM|Dropbox|Canva|ChatGPT|OPENAI|GitHub|Notion|freee|マネーフォワード|弥生)', kakei: 'business', kamoku: '通信費', dir: 'out', name: '仕事用のソフト・クラウド', biz: true }
  ];
  MN.categories = { KAKEI, KAMOKU, EXPENSE, RULES, kakeiName: (id) => (KAKEI.find((k) => k.id === id) || {}).name || '未分類', kakeiById: (id) => KAKEI.find((k) => k.id === id) || null };
})(typeof globalThis !== 'undefined' ? globalThis : this);
