# 正式域名与 HTTPS

在线请求直接访问主服务器；副本、备份与离线任务节点不参与访客流量。已有数据卷、容器内存和数据库配置保持当前部署值。

## 准备与签发

先将主域名及 `www` 解析到主服务器公网地址，确认没有指向其他机器的 AAAA 记录，放行 TCP 80、443。此流程适用于仓库中的私有测试 Nginx 起步配置；已启用 HTTPS 的站点不要重复初始化。

将本目录上传到应用目录的 `https/`。在主机安装 Certbot 和 Python YAML，然后执行（替换示例域名）：

```sh
sudo apt-get update
sudo apt-get install -y certbot python3-yaml
sudo python3 /opt/lol/https/configure.py prepare --domain example.com
sudo certbot certonly --webroot -w /opt/lol/web \
  -d example.com -d www.example.com --cert-name example.com \
  --agree-tos --register-unsafely-without-email --non-interactive
sudo python3 /opt/lol/https/configure.py activate --domain example.com
```

`prepare` 备份当前 Compose/Nginx 并仅开放 ACME 验证目录。`activate` 先检验证书与 Nginx，再重建后端和入口容器，启用 Secure 登录 Cookie。数据库和 Redis 容器不重建。HTTP 与 `www` 跳转到主域名 HTTPS；账号 API 不缓存。原有本机诊断端口只绑定回环地址。

证书私钥仅保存在服务器：签发目录由 root 管理，Nginx 读取的副本为 root:101、0640；挂载整个只读证书目录，以便续期时原子替换文件。禁止上传证书私钥到 Git。

## 自动续期与回滚

激活脚本安装 `/etc/letsencrypt/renewal-hooks/deploy/haidou-nginx`，并启用 `certbot.timer`。续期成功后校验证书和密钥是否匹配、复制证书、检验配置并热重载 Nginx。重载失败时恢复原证书副本。HTTP 验证目录必须持续可访问。

```sh
sudo certbot renew --dry-run --run-deploy-hooks
systemctl list-timers certbot.timer
sudo certbot certificates
```

确认流程失败时，可恢复迁移前的入口及 Cookie 配置；不会回滚业务数据：

```sh
sudo python3 /opt/lol/https/configure.py rollback --domain example.com
```

回滚到测试入口后应停用对应的 Certbot 部署钩子，核对本机诊断入口与同步器地址，再决定是否重新上线。部署状态在 `/var/lib/haidou-https/state.json`，其中保存了配置备份位置。

## 同步器地址与验收

Windows 构建时写入固定可信站点，不能从自定义协议 URL 接收任意服务器地址：

```powershell
./scripts/build-syncer.ps1 -SiteUrl 'https://example.com' -Version '0.10.1'
# 或完整构建：
./scripts/build.ps1 -SiteUrl 'https://example.com' -SyncerVersion '0.10.1'
```

上传产物到 `web/downloads/haidou-setup.exe`，更新已安装的同步器。HTTPS 域名是新的浏览器站点，首次切换需重新登录一次；原账号、密码、绑定关系和战绩不变。验证主域名证书、HTTP/www 跳转、登录 Cookie、记住登录、账号 API 与同步票据兑换，再停用本机测试隧道。同步器断点按站点隔离，新站点首次扫描仍由服务器已入库记录去重。

只把程序和公开证书检查结果纳入发布记录；不要记录登录 Cookie、同步票据或游戏客户端凭据。
