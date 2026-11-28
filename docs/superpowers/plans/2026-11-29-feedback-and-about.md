# 系统介绍与问题反馈实施计划

**Goal:** 网站纠错与优化建议可靠送达站长邮箱，程序问题进入公开 GitHub，新增符合现有视觉规范的系统介绍。

**Architecture:** PostgreSQL content_reports 保存反馈及邮件队列；Go worker 复用 SMTP 通道；原生 JS 独立支持中心模块接入导航及后台。

**Tech Stack:** Go / PostgreSQL / SMTP / 原生 JS CSS / Playwright。

- [ ] `feedback_test.go` 先定义验证/HTTP/邮件消息测试，运行确认缺少实现。
- [ ] `013_content_reports.sql`、`feedback.go` 实现提交幂等、私有列表、管理员列表/处理、邮件领取和重试。
- [ ] `mail.go` 提取通用 SMTP 发送并新增固定收件人反馈发送；`cmd/server/main.go` 读取 FEEDBACK_EMAIL_TO 启动轻量 worker；`http_feedback.go` 注册反馈接口。
- [ ] `site-support.js/css` 实现介绍、反馈分流、纠错表单、提交记录和站长处理；`app.js`、`index.html`、个人中心/后台加入入口。
- [ ] 添加 GitHub 故障模板和 README 入口说明；检查 Git 历史，授权公开现有仓库并启用 Issues。
- [ ] 运行 Go / SMTP / HTTP / PostgreSQL 隔离测试，以及支持中心和现有账号页面的浏览器回归；检查桌面和手机截图。
- [ ] 本地构建后部署 0.18；备份并确认用户、绑定、战绩数量；真实邮件测试标注为测试通知；推送代码并验证公开仓库。
