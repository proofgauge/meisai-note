# 明細ノート 読み取り係（meisai-ocr.exe）の Windows での動作確認
# - コードページ 932（日本語 Windows の既定）のコンソールで動かす
# - 日本語と空白を含むフォルダに置いて、ダブルクリックと同じ「引数なし」で動かす（ここに画像を入れる → 読み取り結果）
# - できた JSON の形と、架空の20枚の日付・合計・支払先・明細の行が合うかを確かめる
# 使い方（リポジトリの一番上で）: powershell -ExecutionPolicy Bypass -File packaging\smoke_windows.ps1
$ErrorActionPreference = 'Stop'
chcp 932 | Out-Null
[Console]::OutputEncoding = [System.Text.Encoding]::GetEncoding(932)
$NL = [string][char]10
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'helper\dist\meisai-ocr'
if (-not (Test-Path (Join-Path $dist 'meisai-ocr.exe'))) { throw "先に helper\build_windows.bat で meisai-ocr.exe を作ってください" }

$tmp = $env:RUNNER_TEMP; if (-not $tmp) { $tmp = $env:TEMP }
$work = Join-Path $tmp ('明細 ノート 確認 ' + (Get-Date -Format 'HHmmss'))
New-Item -ItemType Directory -Force -Path $work | Out-Null
Copy-Item -Recurse $dist (Join-Path $work 'meisai-ocr')
$app = Join-Path $work 'meisai-ocr'
$inbox = Join-Path $app 'ここに画像を入れる'
New-Item -ItemType Directory -Force -Path $inbox | Out-Null
Get-ChildItem (Join-Path $root 'tests\ocr-bench\samples') | Where-Object { $_.Extension -in '.png', '.jpg' } | Copy-Item -Destination $inbox
Write-Host "置いた場所: $app"

& (Join-Path $app 'meisai-ocr.exe') --version
if ($LASTEXITCODE -ne 0) { throw "--version が失敗しました（$LASTEXITCODE）" }

$sw = [Diagnostics.Stopwatch]::StartNew()
Push-Location $app
& .\meisai-ocr.exe --no-wait --no-open
$code = $LASTEXITCODE
Pop-Location
$sw.Stop()
if ($code -ne 0) { throw "読み取りが失敗しました（終了コード $code）" }
Write-Host ("20枚の読み取り: {0:N1} 秒" -f $sw.Elapsed.TotalSeconds)

$out = Get-ChildItem (Join-Path $app '読み取り結果') -Filter '読み取り結果_*.json' | Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $out) { throw "読み取り結果_*.json ができていません" }
$json = Get-Content -Raw -Encoding UTF8 $out.FullName | ConvertFrom-Json
if ($json.format -ne 'meisai-ocr' -or $json.version -ne 1) { throw "結果の形が違います" }
if ($json.files.Count -ne 20) { throw ("20枚のはずが " + $json.files.Count + " 枚") }
$bad = @($json.files | Where-Object { $_.error })
if ($bad.Count) { throw ("読めなかったファイル: " + ($bad.name -join ', ')) }
$text = ($json.files | ForEach-Object { $_.pages } | ForEach-Object { $_.lines } | ForEach-Object { $_.text }) -join $NL
if ($text -notmatch 'スーパーみどり') { throw "日本語の読み取り結果がおかしい（スーパーみどり が見つからない）" }
if ($json.mask.mynumber -ne 'all' -or $json.mask.secret -ne 'all' -or $json.mask.card -ne 'last4') { throw "既定の伏せ方が結果に書かれていません" }
# 伏せ方を引数で変えられること（カード番号を全部伏せる）
$one = Get-ChildItem (Join-Path $app 'ここに画像を入れる') | Select-Object -First 1
# --json-stdout は UTF-8 のバイト列を出す。コードページ 932 のまま受けると日本語の途中で JSON が壊れるので、受ける間だけ UTF-8 にする
function Get-OcrJson($extra) {
    $old = [Console]::OutputEncoding
    $oldEap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'   # 標準エラー（進み具合の表示）で止まらないように
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    try { return ((& (Join-Path $app 'meisai-ocr.exe') $one.FullName --json-stdout --no-wait --no-open @extra 2>$null) -join $NL | ConvertFrom-Json) }
    finally { [Console]::OutputEncoding = $old; $ErrorActionPreference = $oldEap }
}
$j2 = Get-OcrJson @('--mask-card','all')
if ($j2.mask.card -ne 'all') { throw "--mask-card が効いていません" }
# exe の横の「読み取り係の設定.json」でも変えられること
$cfg = Join-Path $app '読み取り係の設定.json'
'{"format":"meisai-ocr-settings","version":1,"mask":{"mynumber":"last4","secret":"all","card":"none"}}' | Out-File -Encoding utf8 $cfg
$j3 = Get-OcrJson @()
Remove-Item $cfg
if ($j3.mask.mynumber -ne 'last4' -or $j3.mask.card -ne 'none') { throw "読み取り係の設定.json が効いていません" }

$old = [Console]::OutputEncoding; [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)   # node は UTF-8 で出す
try { $acc = node (Join-Path $root 'tests\ocr-bench\field_accuracy.js') $out.FullName } finally { [Console]::OutputEncoding = $old }
Write-Host ($acc -join $NL)
$m = [regex]::Match(($acc -join $NL), '合計 ([\d.]+)%')
if (-not $m.Success -or [double]$m.Groups[1].Value -lt 90) { throw "合計金額の読み取りが 90% 未満です" }
New-Item -ItemType Directory -Force (Join-Path $root 'smoke-logs') | Out-Null
Copy-Item $out.FullName (Join-Path $root 'smoke-logs')
Write-Host "OK: Windows（コードページ 932・日本語と空白を含むフォルダ）で読み取り係が動きました"
