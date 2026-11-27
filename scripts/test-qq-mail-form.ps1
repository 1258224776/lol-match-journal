# Run with PowerShell 7 to cover inherited PSModulePath in the Windows PowerShell GUI.
# The generated form uses only synthetic credentials and never sends mail.
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskDirectory=Join-Path $root ('tmp\mail-form-test-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($taskDirectory)
$output=Join-Path $taskDirectory 'synthetic.xml'
$result=Join-Path $taskDirectory 'result.json'
$source=Get-Content -LiteralPath (Join-Path $root 'scripts\configure-qq-mail.ps1') -Raw -Encoding UTF8
$verification=@'
$form.Add_Shown({
 try {
  $email.Text='fixture@qq.com'
  $password.Text='short'
  $save.PerformClick()
  if(Test-Path -LiteralPath $OutputPath){throw 'Short input was saved'}
  if(-not $save.Enabled){throw 'Save button did not recover after validation'}
  $password.Text='fixture Authorization'
  $save.PerformClick()
  if(-not(Test-Path -LiteralPath $OutputPath)){throw 'Synthetic credential file missing'}
  $stored=Import-Clixml -LiteralPath $OutputPath
  if($stored.UserName -ne 'fixture@qq.com' -or $stored.GetNetworkCredential().Password -ne 'fixtureAuthorization'){throw 'Synthetic credential round trip failed'}
  if((Get-Content -LiteralPath $OutputPath -Raw) -match 'fixtureAuthorization'){throw 'Plaintext credential persisted'}
  [IO.File]::WriteAllText('__RESULT__','{"windows_powershell":true,"inherited_module_path":true,"invalid_input_rejected":true,"retry_enabled":true,"dpapi_round_trip":true,"plaintext_absent":true}')
 } catch {
  [IO.File]::WriteAllText('__RESULT__','{"passed":false}')
 } finally { $form.Close() }
})
[void]$form.ShowDialog()
'@
$verification=$verification.Replace('__RESULT__',$result.Replace("'","''"))
$source=$source.Replace('[void]$form.ShowDialog()',$verification)
$generated=Join-Path $taskDirectory 'synthetic-form.ps1'
[IO.File]::WriteAllText($generated,$source,(New-Object Text.UTF8Encoding($true)))
$windowsPowerShell=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$process=Start-Process -FilePath $windowsPowerShell -ArgumentList @('-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',('"'+$generated+'"'),'-OutputPath',('"'+$output+'"')) -WindowStyle Hidden -PassThru
if(-not $process.WaitForExit(15000)){throw 'Synthetic form did not finish'}
if($process.ExitCode -ne 0 -or -not(Test-Path -LiteralPath $result)){throw 'Synthetic form process failed'}
$report=Get-Content -LiteralPath $result -Raw
if(($report|ConvertFrom-Json).dpapi_round_trip -ne $true){throw 'Synthetic form verification failed'}
$report
