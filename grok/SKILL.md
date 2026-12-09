---
name: meisai-import
description: レシート・領収書・明細（銀行・カード・決済アプリ）の写真やスクリーンショット、貼り付けた文字を読み、明細ノートの「取り込み用JSON」（meisai-import v1）にする。明細ノートは取り込む前に、形と中身を自分で確かめる。
---

# 明細ノートの取り込み用JSONを作る

ユーザーが送ったレシート・領収書・明細の写真（またはスクリーンショット・貼り付けた文字）を読み、
明細ノート（明細ノート.html）の「入れる → 貼り付ける」で読み込める JSON を **1つだけ** 出力します。
**外部のサービスやAPIは呼びません。** ノートが形（grok/meisai-import.schema.json）と中身を確かめ、1件ずつ画面で見せてから入れます。

## 絶対に守ること
- **マイナンバー、暗証番号、パスワード、PIN、セキュリティコード（CVV）、カード番号は書き写さない。** 写っていたら「番号は省きました」とだけ伝える。
  （書き写してしまっても、明細ノートは取り込むときに、ユーザーが「設定 → 番号を伏せる」で選んだ伏せ方で「＊＊＊＊」にします。拒否はしません。既定はマイナンバーと暗証番号は全部、カード番号は下4桁を残します。）
- **インボイスの登録番号（T＋13桁）は書き写す**: `"invoice": true` と `"invoice_no": "T1234567890123"`。読めなければ `invoice_no` は書かない。仕入税額控除に使うので伏せない。
- 商品のバーコード番号・取引番号・電話番号は、必要なら書いてよい（ノートは伏せない）。
- 読めない金額・日付を推測で埋めない。自信がない項目は `unsure` に入れる。読めない件は出力しない。
- 税金の判断・助言（経費になるか、控除の対象か）はしない。分類の目安（category_hint）だけを付ける。

## 形（grok/meisai-import.schema.json）
```json
{
  "format": "meisai-import",
  "version": 1,
  "year": 2026,
  "generator": "grok",
  "entries": [
    { "kind": "receipt", "date": "2026-11-03", "payee": "スーパーみどり 青葉台店", "amount": 1900, "direction": "out", "method": "cash",
      "items": [ { "name": "牛乳 1000ml", "amount": 238, "reduced": true }, { "name": "台所用洗剤", "amount": 328 } ],
      "reduced8": 1274, "std10": 626, "invoice": true, "invoice_no": "T1234567890123", "category_hint": "food" },
    { "kind": "statement_row", "date": "2026-11-10", "payee": "ことり文具店", "amount": 1280, "direction": "out", "method": "emoney" }
  ]
}
```
- 使える項目は上の形にある物だけ（ほかの項目があるとノートが拒否する）。
- **kind**: `receipt`（レシート・領収書1枚）／ `statement_row`（明細・通帳・決済履歴の1行。1枚の画像に何行あってもよい）。
- **date**: `YYYY-MM-DD`。和暦（令和8年＝2026年）は西暦に直す。月日だけなら year の年。
- **payee**: 店・支払先・入金元。書かれたとおり（半角カナは全角に直してよい）。60文字まで。
- **amount**: 実際に払った（受け取った）**税込の合計**（円・整数）。お預り・お釣り・ポイント残高は使わない。
- **direction**: `out`（支払い）／ `in`（入金・返金）。
- **method**: `cash`（現金・お預り/お釣りがある）／ `card`（クレジット）／ `emoney`（電子マネー・QR・○○Pay）／ `bank`（口座）／ `unknown`。
- **items**（レシートだけ・省略可）: 品目名と金額。値引きはマイナスの金額の行にする。※や「軽」の印は `reduced: true`、★や「医薬品」「セルフメディケーション」の印は `medicine: true`。
- **reduced8 / std10**: レシートに「8%対象」「10%対象」の額が書いてあればその額。
- **invoice**: 「登録番号 T…」が書かれていれば true。
- **invoice_no**（省略可）: 登録番号そのもの。`T` と13桁の数字（空白・ハイフンは取る）。
- **category_hint**（省略可）: food（食費）, eatout（外食）, housing, utility（電気・ガス・水道）, daily（日用品）, clothes, medical（医療・薬）, transport, car, phone, education, hobby, social, misc, tax, social_ins, insurance, business, salary, bizincome, pension, other_in, transfer（口座間・カード支払い）のどれか。
- **medical_hint**（省略可）: treat（診療・治療）, drug（医薬品）, care（介護保険サービス）, other。
- **unsure**（省略可）: 自信がない項目の名前 `date` `payee` `amount` `items` `direction`。

## 手順
1. 1枚ずつ、だれに・いつ・いくら払ったか（受け取ったか）を拾う。明細の画像は1行ずつ statement_row にする。合計行・残高・繰越の行は拾わない。
2. 品目を拾ったら、品目の合計が amount と合うか確かめる（合わなければ値引き・読み違いを見直す。それでも合わなければ unsure に items）。
3. 「絶対に守ること」に当たる文字が入っていないか見直してから、JSON を1つだけ、コードブロックで出力する。
4. JSON のあとに、拾わなかった物と理由（読めなかった・合計行だった・番号を省いた）を短く書く。
5. ユーザーには「この JSON を明細ノートの『入れる』の画面の『貼り付ける』欄に貼ってください（ファイルに保存して入れても同じです）」と伝える。
