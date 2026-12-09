# 出典（2026-12-09 に確認）

形式・分類・仕訳の決まりは、次の公開資料に書かれていることに合わせています。各社の画面や仕様は変わることがあります。

## 会計ソフトの取り込み形式
| 書き出し | 出典 | 合わせたこと |
|---|---|---|
| 弥生会計・やよいの青色申告 | 弥生「インポートデータの記述形式」 https://support.yayoi-kk.co.jp/subcontents.html?page_id=18545 | 弥生インポート形式の25項目の並び、識別フラグ 2000（1行の仕訳）、日付、借方・貸方の科目・補助・税区分・金額、摘要（半角64文字まで）、タイプ 0、調整 no。見出し行なし。Shift_JIS・CRLF |
| 同（税区分の書き方） | 弥生「課税方式別税区分・税計算区分一覧」 https://support.yayoi-kk.co.jp/faq_Subcontents.html?page_id=18111 | 課税事業者（税込経理）: 課対仕入込10% / 課対仕入込軽減8% / 課税売上込10% / 課税売上込軽減8%。免税事業者: 対象外 |
| 同（参考） | 弥生会計 オンライン「インポートデータの税区分」 https://support.yayoi-kk.co.jp/faq_Subcontents.html?page_id=27165 | インボイスの請求書区分（適格・区分80% など）は書かなければ弥生側で自動判定、と書かれている。この表では「課対仕入込 軽減8%」と空白入りで表示される |
| freee会計 | freee ヘルプ「仕訳のインポート」 https://support.freee.co.jp/hc/ja/articles/50792412666137 | [表題行]・[明細行] の形、日付（YYYY/MM/DD）、伝票番号でまとめる、借方・貸方の勘定科目・補助科目・税区分・金額、摘要。税区分名（課対仕入10% / 課対仕入8%（軽） / 課税売上10%）。テンプレートは Shift-JIS と UTF-8 |
| マネーフォワード クラウド会計・確定申告 | MF ヘルプ「仕訳帳のインポート」 https://biz.moneyforward.com/support/account/guide/import-books/ib01.html | サンプルフォーマットの列（取引No〜MF仕訳タイプ・決算整理仕訳・作成日時…）。税区分名（課税仕入 10% / 課税仕入 (軽)8%）。MF仕訳タイプ「家事按分」 |

## 家計簿の費目・事業の科目・仕訳
| 内容 | 出典 |
|---|---|
| 家計簿の費目（食料・住居・光熱・水道・家具・家事用品…、実収入・非消費支出） | 総務省統計局「家計調査 収支項目分類（2025年1月改定）」 https://www.stat.go.jp/data/kakei/koumoku/bunrui2025.html |
| 家事関連費（家事按分）: 業務に必要な部分を明らかに区分できる場合のその部分だけが必要経費 | 国税庁 タックスアンサー No.2210「必要経費の知識」 https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2210.htm |
| 勘定科目（青色申告決算書の経費の欄）・事業主貸／事業主借・家事関連費の記帳 | 国税庁「帳簿の記帳のしかた（事業所得者用）」 https://www.nta.go.jp/taxes/shiraberu/shinkoku/kojin_jigyo/kichou03.pdf |
| 取得価額10万円未満は全額をその年の必要経費（10万円以上は減価償却の対象か確かめる注意を出す） | 国税庁 タックスアンサー No.2100「減価償却のあらまし」 https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2100.htm |
| 決算書の欄（仕事の分類ごとの合計の並び・欄の名前） | 国税庁「所得税青色申告決算書（一般用）」 https://www.nta.go.jp/taxes/shiraberu/shinkoku/yoshiki/01/shinkokusho/pdf/r07/10.pdf 、「収支内訳書（一般用）」 https://www.nta.go.jp/taxes/shiraberu/shinkoku/yoshiki/01/shinkokusho/pdf/r07/05.pdf （令和7年分の様式） |
| 医療費の引き渡し先の形 | 申告ノートの取り込み用JSON（shinkoku-note-import v1、申告ノートの schema/import.schema.json） |

## 番号を伏せる
| 内容 | 出典 |
|---|---|
| マイナンバーの検査用数字（P1〜P11 と Qn の算式） | 平成26年総務省令第85号 第5条（検査用数字を算出する算式） https://laws.e-gov.go.jp/law/426M60000008085 |
| カード番号の検査（Luhn の算式） | ISO/IEC 7812-1 の検査数字の算式（公開の説明: https://en.wikipedia.org/wiki/Luhn_algorithm ） |
| インボイスの登録番号（T＋13桁）を残す理由: 仕入税額控除には登録番号の記載された請求書等の保存が要る | 国税庁 タックスアンサー No.6498「適格請求書等保存方式（インボイス制度）」 https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6498.htm 、「インボイス制度について」 https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/invoice_about.htm |
| File System Access API（ファイルへの自動保存） | WICG File System Access https://wicg.github.io/file-system-access/ 、MDN「showSaveFilePicker()」 https://developer.mozilla.org/docs/Web/API/Window/showSaveFilePicker |

## 銀行・カードの CSV
| 形 | 出典 | 確かめたこと |
|---|---|---|
| 楽天銀行 | 楽天銀行（法人）FAQ「入出金明細でダウンロードできるCSVファイルの仕様」 https://help-business.rakuten-bank.net/ （該当FAQ） | 列は［取引日］［入出金(円)］［残高(円)］［入出金先内容］。個人口座の列名は利用者の公開記事で「取引後残高(円)」「入出金内容」のものもあるため、どちらでも読めるようにした |
| ゆうちょ銀行 | ゆうちょ銀行 FAQ https://faq.jp-bank.japanpost.jp/faq_detail.html?id=132 | 入出金明細ID・詳細１・詳細２の意味（詳細１＝種別、詳細２＝相手名など）。受入金額・払出金額の列名は利用者の公開記事で確認 |
| 三菱UFJ銀行 | 三菱UFJ銀行 ヘルプ「入出金明細」 https://direct.bk.mufg.jp/fw/ib_help/meisai.html | CSV でダウンロードできること（PC のみ）。列名（日付・摘要・摘要内容・支払い金額・預かり金額・差引残高）と点区切りの日付は利用者の公開記事で確認 |
| 楽天カード | 楽天e-NAVI「CSV形式のダウンロードについて」 https://www.rakuten-card.co.jp/e-navi/p/rc/e-navi/statement/popup2.html | 「明細コピー用 Excel（CSV）」で保存できること。列名（利用日・利用店名・商品名・利用者・支払方法・利用金額…）は利用者の公開記事で確認 |
| 三井住友カード（Vpass） | 三井住友カード「ご利用明細の見方」 https://www.smbc-card.com/mem/oshiharai/meisai_about.jsp | CSV で保存できること。列の並びは公式に一覧がないため、見出しの無い明細として中身から列を推測する |

## 文字認識（読み取り係）
| 内容 | 出典 |
|---|---|
| RapidOCR（Apache-2.0）、PP-OCRv6 の ONNX モデル同梱 | https://github.com/RapidAI/RapidOCR 、rapidocr 3.10.1 の配布物の MODEL_LICENSES.md |
| PaddleOCR（モデルの元、Apache-2.0） | https://github.com/PaddlePaddle/PaddleOCR |
| 比較した NDLOCR-Lite | https://github.com/ndl-lab/ndlocr-lite |
