param([ValidateRange(1,500)][int]$MaxPages = 200)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = 'C:\Python314\python.exe'
if (-not (Test-Path -LiteralPath $python)) { $python = (Get-Command python -ErrorAction Stop).Source }
$clients = @(Get-CimInstance Win32_Process -Filter "Name='LeagueClientUx.exe'")
if ($clients.Count -ne 1) { throw 'Log in to exactly one League client first.' }
$command = $clients[0].CommandLine
if (-not $command) { throw 'Cannot read LCU process arguments. Run this script in administrator PowerShell if the client is elevated. Do not share credentials.' }
$portMatch = [regex]::Match($command, '--app-port="?(\d+)"?(?:\s|$)')
$secretMatch = [regex]::Match($command, '--remoting-auth-token=(?:"([^"\r\n]+)"|([^\s"]+))')
if (-not $portMatch.Success -or -not $secretMatch.Success) { throw 'LCU connection parameters not found.' }
$secret = $secretMatch.Groups[1].Value
if (-not $secret) { $secret = $secretMatch.Groups[2].Value }
if ($secret.Contains(':')) { throw 'Unexpected credential format.' }
$port = $portMatch.Groups[1].Value
$clientPid = $clients[0].ProcessId
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$out = Join-Path $root ('samples/private/depth-' + $stamp + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
try {
    "LeagueClient:${clientPid}:${port}:${secret}:https" | & $python -I -B (Join-Path $root 'tools/history_depth.py') --out $out --max-pages $MaxPages
    if ($LASTEXITCODE -ne 0) { throw 'History depth probe stopped. Share only the error summary, never credentials.' }
} finally {
    $secret = $null; $command = $null; $clients = $null; $secretMatch = $null
}
