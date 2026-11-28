# 系统介绍与问题反馈实施计划

**Goal:** 网站纠错与优化建议可靠送达站长邮箱，程序问题进入公开 GitHub，新增符合现有视觉规范的系统介绍。

**Architecture:** PostgreSQL content_reports 保存反馈及邮件队列；Go worker 复用 SMTP 通道；原生 JS 独立支持中心模块接入导航及后台。

**Tech Stack:** Go / PostgreSQL / SMTP / 原生 JS CSS / Playwright。

- [x] `feedback_test.go` 先定义验证/HTTP/邮件消息测试，运行确认缺少实现。
- [x] `013_content_reports.sql`、`feedback.go` 实现提交幂等、私有列表、管理员列表/处理、邮件领取和重试。
- [x] `mail.go` 提取通用 SMTP 发送并新增固定收件人反馈发送；`cmd/server/main.go` 读取 FEEDBACK_EMAIL_TO 启动轻量 worker；`http_feedback.go` 注册反馈接口。
- [x] `site-support.js/css` 实现介绍、反馈分流、纠错表单、提交记录和站长处理；`app.js`、`index.html`、个人中心/后台加入入口。
- [x] 添加 GitHub 故障模板和 README 入口说明；检查 Git 历史，授权公开现有仓库并启用 Issues。
- [x] 运行 Go / SMTP / HTTP / PostgreSQL 隔离测试，以及支持中心和现有账号页面的浏览器回归；检查桌面和手机截图。GitHub Actions 已通过。
- [x] 本地构建 Linux 0.18 及测试程序；推送代码并验证公开仓库。
- [x] 云端备份、148 项隔离复验通过后部署 0.18，核对用户、绑定与战绩数量。
- [x] 发送标注为测试通知的真实建议邮件，SMTP 已接受，后台已标记处理；临时测试会话已删除。
