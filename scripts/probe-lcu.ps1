param(
    [string]$Lockfile = '',
    [ValidateRange(1,20)][int]$Pages = 5,
    [ValidateRange(0,20)][int]$Details = 5
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'dist/collector-windows-amd64.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw 'Build first: ./scripts/build.ps1' }
$out = Join-Path $root 'samples/private'
if ($Lockfile -and (Test-Path -LiteralPath $Lockfile) -and (Get-Item -LiteralPath $Lockfile).Length -gt 0) {
    & $exe -lockfile $Lockfile -out $out -pages $Pages -details $Details
    if ($LASTEXITCODE -ne 0) { throw 'LCU probe failed; inspect the local report if one was saved.' }
    return
}
$clients = @(Get-CimInstance Win32_Process -Filter "Name='LeagueClientUx.exe'")
if ($clients.Count -ne 1) { throw 'Expected one running LeagueClientUx.exe. Log in to one League client and retry.' }
$client = $clients[0]
if ($client.ExecutablePath) {
    $candidate = Join-Path (Split-Path -Parent $client.ExecutablePath) 'lockfile'
    if ((Test-Path -LiteralPath $candidate) -and (Get-Item -LiteralPath $candidate).Length -gt 0) {
        & $exe -lockfile $candidate -out $out -pages $Pages -details $Details
        if ($LASTEXITCODE -ne 0) { throw 'LCU probe failed; inspect the local report if one was saved.' }
        return
    }
}
# Do not print CommandLine: it contains the LCU password.
$command = $client.CommandLine
if (-not $command) {
    throw 'LCU lockfile is empty and process arguments are inaccessible. If the game client runs as administrator, run this script in an administrator PowerShell, or restart the client without elevation. Do not share client credentials.'
}
$portMatch = [regex]::Match($command, '--app-port="?(\d+)"?(?:\s|$)')
$secretMatch = [regex]::Match($command, '--remoting-auth-token=(?:"([^"\r\n]+)"|([^\s"]+))')
if (-not $portMatch.Success -or -not $secretMatch.Success) { throw 'LCU connection arguments not found; no requests were made.' }
$secret = $secretMatch.Groups[1].Value
if (-not $secret) { $secret = $secretMatch.Groups[2].Value }
if ($secret.Contains(':')) { throw 'Unexpected LCU credential format.' }
$port = $portMatch.Groups[1].Value
$clientPid = $client.ProcessId
try {
    # Pipe credentials directly into the child; no temporary credential file or argv secret.
    "LeagueClient:${clientPid}:${port}:${secret}:https" | & $exe -auth-stdin -out $out -pages $Pages -details $Details
    if ($LASTEXITCODE -ne 0) { throw 'LCU probe failed; inspect the local report if one was saved.' }
} finally {
    $secret = $null; $command = $null; $client = $null; $clients = $null; $secretMatch = $null
}
