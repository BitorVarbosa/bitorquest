# Opens the live check (run-live.ps1) in a PowerShell window of its own, where your Venice key is asked
# for with the typing hidden. For starting it from the app's Terminal panel, which cannot wait for typing.
#
#   & '.\tests\live\start-live.ps1' -Part all -Out 'C:\path\to\report.json' -Log 'C:\path\to\progress.log'
param(
  [ValidateSet('floor', 'narrators', 'builders', 'all')] [string] $Part = 'all',
  [string] $Out = '',
  [string] $Log = '',
  [string] $Cap = '0.60'
)
$script = Join-Path $PSScriptRoot 'run-live.ps1'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$list = @('-NoExit', '-File', "`"$script`"", '-Part', $Part, '-Cap', $Cap)
if ($Out) { $list += @('-Out', "`"$Out`"") }
if ($Log) { $list += @('-Log', "`"$Log`"") }
Start-Process -FilePath 'powershell.exe' -ArgumentList $list -WorkingDirectory $root
Write-Host 'A PowerShell window has opened: type your Venice key there and press Enter.'
