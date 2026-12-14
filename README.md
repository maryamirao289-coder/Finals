# Finals

Windows 11 x64 单机备考助手。[下载 v1.0 Windows x64 发布包](https://github.com/maryamirao289-coder/Finals/releases/download/v1.0/Finals-win-x64.zip)，解压后双击 `release/Finals.exe`。另见[使用说明](使用说明.md)、[验收记录](验收记录.md)和[原始任务书](Finals-Codex.md)。

## 构建与验证

在项目根目录用 PowerShell 7 运行。日常使用只需打开 EXE。

~~~powershell
npm ci --omit=optional --ignore-scripts
./build.ps1
npm test
./test.ps1
./test.ps1 -Office
./tests/start.ps1 -Times 2
~~~

- build.ps1 使用本机 .NET Framework 4.x 编译器生成 x64 WinExe，输出到 release。WebView2 SDK 首次从 NuGet 下载并核对 SHA-256。前端依赖锁定于 package-lock.json，Node 仅用于开发。发布目录包含离线资源和第三方许可。
- npm test 单独执行规则测试。test.ps1 另行构建 test-bin，在独立临时目录启动测试窗口，使用本地固定模型响应和 HTTP 处理器。窗口测试会短暂显示框选遮罩。-Office 还会用本机 Word 和 PowerPoint 创建四个输入文件，建议先关闭 Office。测试生成的 PDF 与报告分别为 test-bin/check.pdf 和 test-bin/report.txt。
- start.ps1 仅用于正式数据为空时测首屏，启动并关闭发布版，用 Windows 自动化接口等待「添加课程」按钮。执行前关闭 Finals。
- 已使用 Node 24.16.0、.NET Framework 4.8.1、WebView2 SDK 1.0.3537.50。KaTeX 0.19.1、PDF.js 4.10.38、JSZip 3.10.2、Lucide 1.91.0 随应用分发。旧版文档转换依赖本机 Office。

## 代码与数据

| 文件 | 职责 |
|---|---|
| host/Main.cs | 单实例、窗口、WebView2 消息白名单、文件对话框、Office 转换、打印 |
| host/Storage.cs | 系统 winsqlite3、DPAPI、哈希附件、备份校验与恢复 |
| host/Api.cs | HTTPS、认证、取消、流式响应、限流退避 |
| host/Snip.cs | 快捷键、物理屏幕坐标、遮罩与选区 |
| ui/app.js | 五页界面、教学会话、交卷、复习与导出 |
| ui/docs.js | 原文索引、页图、段落、考点与证据合并 |
| ui/rules.js | 可复算掌握度、安排、命令、检索及评分约束 |
| ui/bridge.js | 主机调用、模型消息与结构化返回校验 |
| tests、host/Checks.cs | 规则与桌面测试。测试专用主机代码仅在 TEST 构建编译 |

数据库采用 SQLite user_version 1，workspace 单行 JSON 快照保存课程、考点、来源索引、会话、题库、作答、模考和计划。保存以一次 SQLite 写事务提交，附件按 SHA-256 相对文件名引用。首次建表执行 0 → 1 初始化，非空旧库在迁移前保留 .v0 副本，高于支持范围的版本拒绝打开。每次保存会序列化整个工作区，超大题库需要另行压测。

备份归档含 study.db、被引用附件和 v1.json 校验清单。恢复先验证内容与路径，再在相同卷切换数据目录。若切换途中中断，启动会尝试找回 data.previous。密钥文件独立于 data，使用用户范围 DPAPI 并与接口地址绑定。自动备份在 %LocalAppData%\Finals 下，以 before- 开头。移除资料取消索引，可能保留尚未清理的管理副本。卸载或更新软件请保留用户数据目录。

