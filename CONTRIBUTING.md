# 贡献指南

感谢愿意一起把 Quilldove 做得更好。这个项目不大，目标是**本地优先、安静、可长期维护**，所以比起功能数量，我们更看重克制与可靠。

## 开发环境

- Android 部分：Java 8 源码级别、Android SDK 35（minSdk 26 / targetSdk 34），不依赖 Gradle。
  构建脚本：`scripts/build-apk.sh`（需要 JDK 17、Bash、Python 3、Android SDK 35）。
- Web 部分：位于 `app/src/main/assets/www`，由 `index.html`、`css/*.css`、`js/*.js` 直接组成；
  没有构建步骤，改完源文件后重新构建 APK 即可。
- 测试：Node.js 18+，Playwright + 系统 Chrome / Edge（见 `tests/package.json`）。

```bash
# Web UI 测试（29 项原有检查 + 8 组双语检查 + 12 组本地资料检查，共 49 项）
cd tests
npm ci
npm test

# 无签名 APK 自检
bash scripts/build-apk.sh
```

具体环境变量和签名构建方式见 [从源码构建](README.zh.md#从源码构建)；模块与桥接协议见 [架构说明](docs/ARCHITECTURE.md)。

## 提交改动

1. 先开 Issue 说明问题或想法，尤其是会改变交互流程、保存语义或更新逻辑的改动。
2. Fork 本仓库，从 `main` 切出分支，例如 `fix/mermaid-dark-theme`。
3. 小步提交，提交信息用清楚的动词开头（如 `fix: keep checkbox state on save` / `docs: clarify update signing`）。
4. 提交 PR 时写清“改了什么、为什么、如何验证”，UI 改动请附截图。PR 模板里的检查项请逐条确认。

## 代码约定

- **不要引入新的运行时联网**：阅读、编辑、本地图片、字体、脚本全部打包离线；唯一允许的联网是 GitHub Releases 更新检查与下载。
- 不引入账号、分析 / 崩溃上报、广告、云同步或远程资源 CDN。
- Web UI 保持无构建、直接可运行；如确需引入第三方前端库，请把构建后的离线产物与许可证一并提交，并在 `THIRD_PARTY_NOTICES.md` 登记。
- 新增界面文案以简体中文为源、保持简短平静直白（中文用户可见字符串用全角标点），并在对应模块的英文词典中补齐英文；原生界面文案同步补入 `AppText` / `DocumentExportText`，同时补测试覆盖。
- Java 代码不新增第三方依赖；网络、文件、签名相关逻辑继续使用 Android / JDK 标准库，便于审计。
- 修改 `AppStore` / `MainActivity` 的行为时，留意 `window.Android` 与 `window.__bridge.receive` 的桥接协议，
  以及 `js/app.js`、`js/editor.js`、`js/updater.js` 中的对应分支；长图导出还涉及 `export.js`、`export-ui.js`、
  `ExportManager`、`PngStreamEncoder` 与 `PngValidator`，改排版规则时请让 `js/render-core.js` 继续作为阅读页与导出页的单一来源。
- 修改长图导出时，务必保留“最终像素重新排版、等字体 / 图片 / 图表完成、独立校验、拒绝残缺输出”的约束，
  并同步检查 `export.css` 高度上限（30000 px）、`export.js` 的安全分页（单次最多 20 张，换算与 8 px 安全垫需与真机
  WebView 字形范围相符）、`ExportManager` 的 MediaStore 相册保存 / Android 8–9 回退分支，以及手机 / 平板对话框的可滚动性。
- 修改更新逻辑（下载、包名 / versionCode / 证书校验）时，请特别说明安全影响，并在真实安装环境中验证升级会保留文档与授权。
- 修改 Windows 桌面端（`desktop/`）时，保持 `build.ps1`、`test.ps1` 与 `installer/Quilldove.iss` 同步；发布前用
  `desktop/test.ps1` 重跑 Web 与桌面构建检查，并在真实 WebView2 窗口验证阅读、编辑、导出、资料与更新面板。

## 隐私与密钥

- **绝不要**提交 keystore、`.jks`、`.p12`、密码、`keystore-pass.txt` 或带登录态的个人配置。
- 不要提交未脱敏的日志、截图、个人文稿；测试文档与示例请使用虚构内容。
- 发布签名密钥由维护者离线持有；PR 中不得请求或使用生产密钥。

## 行为准则

讨论对事不对人。请尊重不同设备、系统和输入习惯的用户：一个在平板上顺手的交互，不应以手机端难以操作为代价。
