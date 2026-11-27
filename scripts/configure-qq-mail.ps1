param([string]$OutputPath = (Join-Path $PSScriptRoot '..\tmp\auth-mail\qq-mail.xml'), [string]$SenderAddress = '')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=New-Object System.Windows.Forms.Form
$form.Text='海斗数据 · QQ 发件邮箱配置'
$form.Size=New-Object System.Drawing.Size(550,390)
$form.StartPosition='CenterScreen'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.TopMost=$true
$font=New-Object System.Drawing.Font('Microsoft YaHei UI',10)
$form.Font=$font
function Add-Label([string]$text,[int]$y,[int]$height=24){$label=New-Object System.Windows.Forms.Label;$label.Text=$text;$label.Location=New-Object System.Drawing.Point(24,$y);$label.Size=New-Object System.Drawing.Size(490,$height);$form.Controls.Add($label)}
Add-Label '用于发送本站的邮箱绑定与密码找回验证码。' 20
Add-Label 'QQ 发件邮箱地址' 56
$email=New-Object System.Windows.Forms.TextBox;$email.Location=New-Object System.Drawing.Point(24,84);$email.Width=480;$email.Text=$SenderAddress;$form.Controls.Add($email)
Add-Label 'SMTP 授权码（不是 QQ 登录密码）' 125
$password=New-Object System.Windows.Forms.TextBox;$password.Location=New-Object System.Drawing.Point(24,153);$password.Width=480;$password.UseSystemPasswordChar=$true;$form.Controls.Add($password)
Add-Label '在 QQ 邮箱设置中开启 SMTP 并生成授权码。保存后会加密暂存于本机，随后配置到你的云服务器，不写入聊天或 GitHub。' 199 64
$status=New-Object System.Windows.Forms.Label;$status.Location=New-Object System.Drawing.Point(24,269);$status.Size=New-Object System.Drawing.Size(320,50);$status.ForeColor=[System.Drawing.Color]::DarkRed;$form.Controls.Add($status)
$save=New-Object System.Windows.Forms.Button;$save.Text='保存配置';$save.Location=New-Object System.Drawing.Point(375,280);$save.Size=New-Object System.Drawing.Size(130,38);$form.Controls.Add($save)
$save.Add_Click({
 try{
  $address=$email.Text.Trim().ToLowerInvariant()
  if($address -notmatch '^[A-Za-z0-9._+-]+@(qq|foxmail)\.com$'){$status.Text='请填写完整 QQ / Foxmail 邮箱地址。';return}
  $value=$password.Text.Trim()
  if($value -notmatch '^[A-Za-z0-9]{12,128}$'){$status.Text='请粘贴邮箱生成的 SMTP 授权码。';return}
  $full=[System.IO.Path]::GetFullPath($OutputPath)
  $dir=[System.IO.Path]::GetDirectoryName($full)
  [System.IO.Directory]::CreateDirectory($dir)|Out-Null
  $secure=ConvertTo-SecureString $value -AsPlainText -Force
  $credential=New-Object System.Management.Automation.PSCredential($address,$secure)
  $credential | Export-Clixml -LiteralPath $full
  $password.Clear();$value=$null;$credential=$null;$form.DialogResult=[System.Windows.Forms.DialogResult]::OK;$form.Close()
 }catch{$status.Text='配置保存失败，请检查本机目录权限。'}
})
[void]$form.ShowDialog()
$password.Clear();$form.Dispose();$font.Dispose()
