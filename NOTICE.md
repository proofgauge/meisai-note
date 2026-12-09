# NOTICE

明細ノート（meisai-note）は proofgauge が書いたオリジナルのコードです（MIT License、LICENSE）。
ほかのプロジェクトのソースコードは含みません。会計ソフトの取り込み形式・銀行の CSV の列は、各社の公開ヘルプに書かれた仕様に合わせています（SOURCES.md）。

## 明細ノート.html（ブラウザで動く本体）
外部のライブラリ・フォント・画像は使っていません。

## 読み取り係（meisai-ocr、写真・PDF の文字認識）
読み取り係の Windows 版（meisai-ocr.exe、PyInstaller で作るフォルダ）には、次のソフトとモデルが入ります。どれも商用で使えるライセンスです。

| 名前 | 用途 | ライセンス |
|---|---|---|
| RapidOCR 3.10.1 | 文字認識の実行（PaddleOCR のモデルを ONNX Runtime で動かす） | Apache License 2.0 |
| PP-OCRv6 small（検出・認識）、ch_ppocr_mobile_v2.0_cls（向き） | 文字認識のモデル（PaddleOCR、RapidOCR に同梱の ONNX 版） | Apache License 2.0 |
| ONNX Runtime | モデルの実行 | MIT License |
| OpenCV（opencv-python-headless） | 画像処理 | Apache License 2.0 |
| NumPy | 数値計算 | BSD 3-Clause |
| Pillow | 画像の読み込み・縮小 | MIT-CMU（HPND） |
| pypdfium2 / PDFium | PDF の文字と画像 | Apache License 2.0 または BSD 3-Clause / BSD 3-Clause |
| Shapely, pyclipper, OmegaConf, PyYAML, colorlog, tqdm, requests, six | RapidOCR が使う部品 | BSD 3-Clause / MIT / BSD 3-Clause / MIT / MIT / MIT・MPL 2.0 / Apache 2.0 / MIT |
| Python | 実行環境 | PSF License |
| PyInstaller のブートローダー | exe の起動部分 | GPL 2.0（ブートローダー例外付き。作った exe の配布は自由） |

各ライセンスの全文は、それぞれの配布物（Windows 版のフォルダ内の `_internal` の `*.dist-info`）に入っています。

RapidOCR: https://github.com/RapidAI/RapidOCR
PaddleOCR: https://github.com/PaddlePaddle/PaddleOCR
ONNX Runtime: https://github.com/microsoft/onnxruntime

## テスト用の画像だけに使ったもの（配布物には入りません）
tests/ocr-bench/make_samples.py が架空のレシート画像を作るときに、Noto Sans CJK JP・BIZ UDPMincho・DotGothic16（いずれも SIL Open Font License 1.1）を使います。フォント自体はリポジトリにも配布物にも含みません。

比較のために NDLOCR-Lite（国立国会図書館）も試しましたが、採用していません（tests/ocr-bench/results.md）。
