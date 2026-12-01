# Runs the live check on Venice (tests/live/venice-live.test.ts). Your Venice key is asked for here,
# with the typing hidden, and kept only in this PowerShell window while the check runs: it is never
# shown, written to a file or kept afterwards. What the check spends stops at -Cap dollars.
#
#   & '.\tests\live\run-live.ps1' -Part all -Out 'C:\path\to\report.json' -Log 'C:\path\to\progress.log'
param(
  [ValidateSet('floor', 'narrators', 'builders', 'all')] [string] $Part = 'all',
  [string] $Out = '',
  [string] $Log = '',
  [string] $Cap = '0.60'
)
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
do {
  $secure = Read-Host -Prompt 'Venice API key (paste it with a right-click or Ctrl+V, then press Enter; nothing shows as you type)' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim()
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  }
  if (-not $key) { Write-Host 'Nothing came through. Try again, or close this window to give up.' }
} while (-not $key)
Write-Host "A key of $($key.Length) characters came through. Starting the check."
$env:BQ_LIVE_KEY = $key
Remove-Variable key
$env:BQ_LIVE = '1'
$env:BQ_LIVE_PART = $Part
$env:BQ_LIVE_CAP = $Cap
if ($Out) { $env:BQ_LIVE_OUT = $Out }
try {
  if ($Log) {
    Set-Content -LiteralPath $Log -Value 'The live check has started.' -Encoding UTF8
    npx vitest run tests/live/venice-live.test.ts --silent=false 2>&1 | ForEach-Object {
      $line = "$_"
      Write-Host $line
      Add-Content -LiteralPath $Log -Value $line -Encoding UTF8
    }
  } else {
    npx vitest run tests/live/venice-live.test.ts --silent=false
  }
} finally {
  Remove-Item Env:BQ_LIVE_KEY, Env:BQ_LIVE, Env:BQ_LIVE_PART, Env:BQ_LIVE_CAP, Env:BQ_LIVE_OUT -ErrorAction SilentlyContinue
  if ($Log) { Add-Content -LiteralPath $Log -Value 'The live check has ended.' -Encoding UTF8 }
  Write-Host 'The key is cleared from this window. You can close it.'
}
