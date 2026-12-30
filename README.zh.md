<div align="center">

# Quilldove

[English](README.md) · 简体中文

**本地优先的 Android / Windows Markdown 读写工具**

把字写下来，让心静下来。

[![Platform](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](#下载与安装)
[![Platform](https://img.shields.io/badge/Windows-10%2022H2%2B%20x64-0078D4?logo=windows11&logoColor=white)](#下载与安装)
[![Version](https://img.shields.io/badge/version-2.4.0-C4513A)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-2F6D5A)](LICENSE)
[![No account](https://img.shields.io/badge/account-not%20required-777777)](#隐私与权限)

[下载最新版](https://github.com/Oscolligraph/quilldove/releases/latest) ·
[用户指南](docs/USER_GUIDE.md) ·
[架构说明](docs/ARCHITECTURE.md) ·
[隐私说明](docs/PRIVACY.md)

</div>

![Quilldove 手机端书架与文档列表](docs/screenshots/android-drawer.png)

## 这是什么

Quilldove 是一个运行在 Android 手机、平板与 Windows 电脑上的 Markdown 工具：
既能像阅读器一样安静地读，也能像轻量 Typora 一样直接写。没有账号、没有云同步、没有统计埋点；
阅读、编辑、保存、本地图片与文件夹授权都只发生在设备上。

它从 1.0 的纯阅读器“墨笺”演进而来。2.0 更换了全新的名字与签名，并加入了所见即所得编辑、源码模式、
本地写回和应用内检查更新；2.1 新增把整篇 Markdown 排成清晰 PNG 长图、在应用内直接导出保存的能力；
2.2 进一步让长行内代码在版心内自动换行，把超过单张高度上限的长图按安全边界自动分成多张，并默认保存到系统相册；
2.3 加入可编辑的 Word（`.docx`）与可搜索的 PDF 文档导出（均为 A4 纵向），并修复“跟随系统”外观不随系统深浅变化的问题；
2.3.1 新增中英双语界面，默认简体中文，可在设置中即时切换为 English；
2.4.0 新增 Windows 桌面版（与 Android 共用界面和渲染核心）、本地昵称与头像，加固两端更新系统，Windows 端图标也按 Android 共享矢量源重绘并与移动端统一。

## 特性

- **两种编辑模式**：所见即所得富文本与 Markdown 源码模式，一键切换；支持标题、粗体、斜体、删除线、
  行内代码、链接、引用、无序 / 有序 / 任务列表、表格、分割线、撤销 / 重做。
- **完整的渲染链路**：GitHub 风格表格、任务列表、脚注、链接、代码高亮、KaTeX 数学公式、Mermaid 图表（含全屏与缩放）。
- **本地优先的文件体验**：通过系统文件选择器打开单个文件或授权整个文件夹；新建草稿、另存为、写回本地文档。
  文件夹模式下自动列出子目录中的 Markdown 文档，并按相对路径加载本地图片。
- **阅读工具**：目录大纲、正文内搜索与命中跳转、图片灯箱、阅读进度、快速回到顶部。
- **PNG 长图导出**：阅读页更多菜单（`…`）→「导出文档」→「长图 PNG」。按最终 1080 px 宽度重新排版（正文 38 px、代码 32 px），
  可选「纸白高清」或沿用当前深浅外观，图表、公式、表格、代码、脚注与本地图片一并保留。
  超长行内代码自动换行且保持字色、底色、圆角、字体和字号；单张上限 1080 × 30000 px，超过时在完整文字行之间或表格行、公式、图表、
  图片等不可分割内容之外自动拆成多张（单次最多 20 张），不会切开文字或缩小字号。Android 10+ 默认直接存入系统相册的 `Pictures/Quilldove`；
  Android 8/9 单张仍通过系统保存选择器另存。整篇离线生成、不修改原稿，排版溢出或无法安全分页会明确提示。
- **Word / PDF 文档导出**：阅读页 `…` →「导出文档」，可选「长图 PNG」「Word」或「PDF」。Word 与 PDF 都是 A4 纵向（210 × 297 mm），
  上下 2.54 cm、左右 3.18 cm 页边距，正文五号 10.5 pt 宋体（西文 Times New Roman）、1.5 倍行距，标题黑体加粗；
  始终白底黑字、采用常规文档配色，不受应用当前深浅主题影响。Word 可直接编辑（标题带大纲级别，表格、图片、Mermaid、
  任务清单与链接一并保留，常见数学公式转为可编辑的 Word 公式，暂不支持的保留 TeX 文本）；PDF 由 Chromium 在本地打印生成，
  文字可选可搜，保留外部链接与脚注跳转（中文以 Type3 字形子集嵌入）。Android 10+ 保存到 `Download/Quilldove`，重名自动编号；
  Android 8/9 走系统保存对话框。整篇本地生成、不修改原稿。
- **克制的个性**：浅色 / 深色 / 跟随系统（跟随系统会随系统深浅变化即时切换，手动选择浅色或深色时不受系统影响）；六套预设主题色，还可通过色相、饱和度、明度或 HEX 自定义主题色；
  正文字号 14–24 px；宋体 / 黑体两种正文风格。设置立即生效并自动保存。
- **中英双语界面**：在阅读设置 →「界面语言」中选择简体中文（默认）或 English，界面立即切换并记住选择。
  首页、阅读、编辑、设置、导出与更新等应用自有界面文案及提示随语言切换；你的文档标题、正文、输入内容、文件名和文件夹名不会被翻译。
  系统文件选择器等平台界面文案仍由 Android 系统决定。
- **没有网络也能用**：除“检查更新”外，应用不会发起网络请求；WebView 层禁止加载外部脚本、样式、图片和字体。
- **本地昵称与头像**：点击侧栏 / 抽屉底部资料卡，可设置仅保存在本机的昵称（最多 24 个字符）和本地头像（方形裁切），可恢复默认；不联网、不关联账号。
- **应用内更新**：手动或启动时检查 GitHub Releases，展示更新说明、下载安装包。Android 校验应用归属、版本号、签名与摘要；Windows 读取同一 Release 的 `Quilldove-Update.json`：当前 schema 2 清单指向安装套件 ZIP，校验外层 ZIP 与内层 Setup 入口的大小和 SHA-256，并继续兼容旧 schema 1 清单，确认后启动安装器，不静默提权。
- **为平板和手机都做了适配**：横屏、平板宽屏自动切换为侧边栏布局，手机使用抽屉与底部弹层。
- **Windows 桌面版**：WinForms + WebView2 外壳，复用 Android 的整套 Web 界面、渲染、编辑、双语、长图 PNG、Word 与 PDF 导出逻辑；提供常驻侧栏、窗口缩放、原生文件 / 文件夹选择器、默认导出目录与重名自动编号。桌面主程序、安装器与独立卸载器都使用从 Android 自适应图标重绘的赤陶色打开书本图标，保留双页深浅差、书脊与右页书签镂空。支持 Windows 10 22H2 / Windows 11 x64，提供安装套件 ZIP、便携版与独立卸载程序（当前未签名）。

## 界面预览

| 阅读（浅色） | 阅读（深色） |
| --- | --- |
| ![浅色阅读视图](docs/screenshots/reader-light-top.png) | ![深色 Mermaid 图表](docs/screenshots/reader-dark-diagram.png) |

| 所见即所得编辑 | 源码模式 |
| --- | --- |
| ![桌面所见即所得编辑器](docs/screenshots/editor-rich-light.png) | ![桌面 Markdown 源码模式](docs/screenshots/editor-source-light.png) |

| 手机原生阅读 | 手机原生编辑器 | 更新弹窗 |
| --- | --- | --- |
| ![Android 原生阅读](docs/screenshots/android-reader.png) | ![Android 原生编辑器](docs/screenshots/editor-mobile.png) | ![更新面板](docs/screenshots/update-available.png) |

> 说明：`update-available.png` 使用测试桥接展示更新流程的 UI，图中版本不一定对应当前可下载版本；截至 2026-12-31 本地更新 2.4.0 Windows 发行资产包时，
> 远端现已公开 v2.4.0 Release，但其 Windows 附件仍是旧构建且缺少独立更新清单；本地重建的 schema 2 资产正在等待上传替换。是否可更新取决于已发布 Release 及其清单。截图中的书目、文本均为演示内容。

## 下载与安装

正式版安装包通过 **GitHub Releases** 分发：<https://github.com/Oscolligraph/quilldove/releases/latest>。
仓库不提交 APK 与 Windows 二进制安装包；下载后可用发布目录中的 `SHA256SUMS.txt` 核对 SHA-256。GitHub Release `v2.4.0` 已公开，但线上 Windows 附件仍是旧构建，且没有独立的 `Quilldove-Update.json`。按新的发行格式，本地更新版是 `release/windows/Quilldove-windows-v2.4.0/` 下的两个 ZIP 与单独放置的 `release/windows/Quilldove-Update.json`（schema 2），大小与哈希已更新，等待上传替换同名 ZIP 并补传清单；APK 未重建。
本地交付清单见 [`release/windows/README.md`](release/windows/README.md)、仓库内被忽略的本地暂存目录 `release/` 与 `release/windows/`，旧版 Android 包见仓库外的 `Quilldove-历史版本归档/`。

安装步骤：

1. 把 APK 传到 Android 手机或平板（数据线、网盘、局域网传输均可），在文件管理器里点开并允许“安装未知应用”。
2. 需要 **Android 8.0（API 26）或更高版本**。应用无原生依赖，手机与平板共用同一个包。
3. **从墨笺 1.x 升级**：1.x 的签名文件已在早期清理中丢失，2.0 使用了一把全新的发布密钥，无法覆盖安装旧签名包。
   请先备份微信 / 文件管理器中的文稿，卸载“墨笺”后再安装 Quilldove；重新授权一次文件夹即可。
4. **从 Quilldove 2.0.0 起**：后续版本只要继续使用同一把发布密钥，就可以在应用内直接升级并保留本地文档、文件夹授权和设置。

更细的安装、文件授权和常见问题见 [用户指南](docs/USER_GUIDE.md)。

### Windows 桌面版

- **要求**：Windows 10 22H2（build 19045）或 Windows 11，x64；需要 Microsoft Edge WebView2 Runtime（Win10/11 通常已自带，也可从微软官网安装 Evergreen Runtime）。
- **安装套件**：下载 `Quilldove-windows-v2.4.0/Quilldove-windows-setup-v2.4.0.zip`，解压后进入 `Quilldove-windows-setup-v2.4.0` 文件夹运行 `Quilldove-Setup-2.4.0-win-x64.exe`，按向导安装，可选桌面快捷方式；默认安装到 `%LOCALAPPDATA%\Programs\Quilldove`。该 ZIP 内还包含独立卸载程序 `Quilldove-Uninstaller-2.4.0-win-x64.exe` 与随套件内嵌的 schema 1 清单。
- **便携版**：下载 `Quilldove-windows-v2.4.0/Quilldove-2.4.0-win-x64-portable.zip`，解压后进入 `Quilldove-2.4.0-win-x64-portable` 文件夹运行 `Quilldove.exe`，数据写在程序旁 `data\` 目录，可整目录移动。
- **卸载**：安装版保留开始菜单与 Windows“已安装的应用”中的卸载入口；安装套件内的独立卸载程序 `Quilldove-Uninstaller-2.4.0-win-x64.exe` 可双击定位并确认卸载已安装版本（版本号保持 2.4.0）。卸载不会删除个人资料、昵称头像、设置、最近阅读与文档。便携版直接删除解压目录即可。
- **更新清单**：`Quilldove-Update.json`（schema 2）必须作为单独附件，与 Android APK、安装套件 ZIP、便携 ZIP 一起上传到同一个 GitHub Release；GitHub 附件名是平铺的，`Quilldove-windows-v2.4.0/` 只是本地整理目录。
- **校验**：参考 [`release/windows/SHA256SUMS.txt`](release/windows/SHA256SUMS.txt) 与 [`release/windows/README.md`](release/windows/README.md)；安装包未做商业代码签名，首次运行可能出现 SmartScreen 提示。
- **图标**：Windows 图标沿用 Android 自适应图标的造型，同一份 16–256 px 多尺寸 ICO 同时嵌入桌面主程序、安装器与独立卸载程序，窗口标题栏与任务栏直接加载内嵌图标。
- 桌面端的构建、数据目录、桥接协议与已知边界详见 [`desktop/README.md`](desktop/README.md)。

## 快速上手

1. **直接读**：首页 →「打开文件」选择一个 `.md / .markdown / .mdown / .mkd` 文件。
2. **读得更好**：在文件夹模式下打开文档，文中的相对路径图片会自动显示；右上角可打开目录、搜索、切换外观。
3. **新建 / 编辑**：首页「新建 Markdown 文档」→ 直接输入 → 右上角「保存」→ 选择保存位置与文件名。
   打开已授权文件夹中的文档后，编辑并保存会直接写回原文件。
4. **换主题**：右上角 `Aa` → 外观（浅色 / 深色 / 跟随系统）、主题色、字号、字体，所有更改实时生效并保存。
5. **切换界面语言**：右上角 `Aa` →「界面语言」选择「简体中文」或「English」。切换立即生效并自动保存，下次启动继续沿用。
6. **检查更新**：侧边栏 / 抽屉底部「检查更新」。
7. **导出文档**：阅读页右上角 `…` →「导出文档」，选择长图 PNG、Word 或 PDF。长图可选纸白或当前外观，Android 10+ 直接保存到系统相册 `Pictures/Quilldove`，超长文档自动分成按序号命名的多张；Word / PDF 固定 A4 白底黑字，Android 10+ 保存到 `Download/Quilldove`，重名自动编号。Android 8/9 走系统保存选择器。
    Windows 版默认分别保存到 `图片\Quilldove` 与 `文档\Quilldove`，也可在导出面板选择“另存为”；单文件打开时同样能读取同目录相对路径图片。
8. **本地资料（2.4.0）**：点击侧栏 / 抽屉底部资料卡，设置昵称与本地头像；仅保存在本机，可恢复默认。

想先看看效果，可以把 [`examples/welcome`](examples/welcome) 整个文件夹复制到手机，然后在 Quilldove 中「打开文件夹」，
里面是一篇可读、可编辑、带封面图、公式、任务列表和 Mermaid 图表的欢迎文档。

## 隐私与权限

| 权限 | 用途 |
| --- | --- |
| `INTERNET`、`ACCESS_NETWORK_STATE` | **仅**用于检查 GitHub Releases 与下载新版 APK；不加载远程资源，不上传内容 |
| `REQUEST_INSTALL_PACKAGES` | 下载完成后交给 Android 系统安装器安装新版；首次会跳转系统授权页 |

- **不申请存储权限**。文件与文件夹通过 Android Storage Access Framework（SAF）授权，应用只读取你选择的文件或目录。
- **长图导出全程在设备上完成**：临时 PNG 只写入应用私有缓存；Android 10+ 通过系统 MediaStore 写入相册 `Pictures/Quilldove`，不新增存储权限；Android 8/9 由你通过系统保存选择器指定位置。不会上传文档或图片。
- **Word / PDF 导出全程在设备上完成**：使用隔离的本地页面重新排版，临时文件只写入应用私有缓存；Android 10+ 通过系统 MediaStore 写入 `Download/Quilldove`，不新增存储权限。不会上传文档或图片。
- 设置、最近打开记录与文件夹授权都保存在本机；文稿本体保留在你选择的位置，不做云端同步或遥测。
- 自动检查更新默认开启，可在更新面板中关闭；关闭后只在你手动点击“检查更新”时访问 GitHub。
- 安装包只接受来自 `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest` 的官方 Release 资产，
  校验包名、versionCode 与签名证书后才会调起安装器。详见 [隐私说明](docs/PRIVACY.md)。

## 项目结构

```text
Quilldove开源发布包/
├── README.md                     # 英文 README
├── README.zh.md                  # 中文 README（你正在读的文件）
├── LICENSE                       # MIT
├── CHANGELOG.md                  # 版本变更记录
├── VERSION                       # 当前版本号（2.4.0）
├── app/src/main/
│   ├── AndroidManifest.xml
│   ├── assets/www/               # 原生 HTML/CSS/JS 界面与打包好的离线依赖、字体
│   │   ├── index.html
│   │   ├── export.html           # 长图导出专用离线排版页
│   │   ├── doc-export.html       # Word / PDF 导出专用离线排版与打印页
│   │   ├── css/{app,markdown,editor,kaTeX,export,doc-export}.css
│   │   ├── js/{app,editor,updater,profile,render-core,export,export-ui,doc-export,docx-writer,math-omml}.js
│   │   ├── js/i18n.js 与 i18n-*.js   # 中英界面文案运行时与各模块英语词典
│   │   ├── js/{vendor,mermaid.min}.js
│   │   └── fonts/, css/fonts/
│   ├── java/io/github/oscolligraph/quilldove/
│   │   ├── MainActivity.java     # WebView 宿主、SAF 选择器、返回键与系统栏
│   │   ├── AppStore.java         # 设置、最近记录、目录扫描、读写与文本解码
│   │   ├── AppText.java          # 原生界面文案中英词典与格式化
│   │   ├── DocumentExportText.java # Word / PDF 导出页面占位文案词典
│   │   ├── UpdateManager.java    # GitHub Releases 检查、下载与签名/版本校验
│   │   ├── ExportManager.java    # 独立导出 WebView、分页与切片取像素、相册保存（旧系统回退 SAF）与生命周期
│   │   ├── DocumentExportManager.java # 独立文档导出 WebView、DOCX 构建、PDF 打印与保存
│   │   ├── PngStreamEncoder.java # 不持有整张长图的分块 RGB PNG 流式编码器
│   │   ├── PngValidator.java     # 导出 PNG 的独立结构与尺寸校验
│   │   └── UpdateFileProvider.java
│   ├── java/android/print/
│   │   └── DocExportPrintCallbacks.java # Android 打印回调的兼容封装
│   └── res/                      # 图标、主题、字符串
├── scripts/
│   ├── build-apk.sh              # 不依赖 Gradle 的可复现 APK 构建脚本
│   └── add_dex.py
├── desktop/                      # Windows 桌面外壳（.NET 10 WinForms + WebView2）、Inno 安装脚本与构建脚本
├── tests/                        # Playwright 冒烟测试（模拟原生桥接）与资料套件
├── examples/welcome/             # 可直接打开 / 编辑的示例文档
├── docs/                         # 用户指南、架构说明、隐私说明、界面截图
├── release/                      # 版本校验值与说明；release/windows/ 为 Windows 发布文档、清单与本地产物
└── .github/                      # CI 工作流、Issue / PR 模板
```

更详细的模块、桥接协议与安全边界见 [架构说明](docs/ARCHITECTURE.md)。

## 从源码构建

项目**不使用 Gradle**，而是直接调用 Android SDK 的 `aapt2`、`javac`、`d8`、`zipalign`、`apksigner` 完成构建，
因此不需要 Android Studio，也不需要下载庞大的 Gradle 依赖。既可在本地复现官方包，也可用于 CI。

需要：

- JDK 17
- Android SDK：`platforms;android-35` 与 `build-tools;35.0.0`
- Python 3（仅用标准库）
- Bash（Linux / macOS；Windows 使用 Git Bash 或 WSL）

```bash
# 无签名构建（输出 release/Quilldove-v2.4.0-unsigned.apk，仅供检查）
export ANDROID_HOME="$HOME/Android/Sdk"
export JAVA_HOME=/path/to/jdk-17
bash scripts/build-apk.sh

# 用发布密钥签名（输出 release/Quilldove-v2.4.0.apk）
export QUILLDOVE_KEYSTORE=/secure/path/quilldove-release.p12
export QUILLDOVE_KS_PASS_FILE=/secure/path/keystore-pass.txt   # 只有密码的文本文件
export QUILLDOVE_KEY_ALIAS=quilldove                           # 默认值，可省略
bash scripts/build-apk.sh
```

Windows 上如果仓库路径包含中文，请额外把 `BUILD_DIR` 指向一个英文短路径（例如 `C:/Temp/quilldove-build`），
并在 Git Bash 中执行。`scripts/build-apk.sh` 支持通过 `VERSION` / `VERSION_CODE` 覆盖版本号；默认从根目录的
[`VERSION`](VERSION) 读取。

在本地构建时请妥善保管签名密钥，不要把它或密码提交到仓库。不想在本地配置环境，也可以把仓库推到 GitHub 后在 Actions 页面下载 CI 构建产物（CI 产物使用一次性测试密钥签名，
**不能**用于覆盖用户已安装的正式版）。

Windows 桌面版另需 .NET 10 SDK；运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File desktop\build.ps1 -Portable` 可发布自包含 `win-x64` 程序；
安装 Inno Setup 6 后同一脚本还会生成独立卸载器、安装套件 ZIP（含内嵌 schema 1 清单）、单独的 `Quilldove-Update.json`（schema 2）与便携 ZIP。图标可用 `desktop\tools\build-icon.ps1` 从共享的 Android 矢量源重新生成。更细的步骤、发行目录结构与已知边界见 [`desktop/README.md`](desktop/README.md)。

## 测试

```bash
cd tests
npm ci
npm test
```

`tests/smoke.mjs` 会启动一个本地静态服务器与无头系统浏览器（自动寻找 Edge / Chrome；也可用 `BROWSER_PATH` 指定），
通过模拟的 Android 桥接跑完 29 项桌面 + 手机视口检查：阅读渲染、任务 / 公式 / Mermaid 往返、搜索、目录、主题、
更新面板状态机、未保存提示、另存为、失败重试、移动端无横向溢出，以及长图导出的固定宽度、短文档高度、预检提示、
溢出拒绝、长行内代码换行、按安全边界自动分页、超限 / 超页数拒绝与相册保存结果等。截图输出到 `tests/artifacts/`。

`tests/i18n-smoke.mjs` 另外覆盖 8 组中英双语流程：默认中文、设置即时切换与持久化、重载后继承、切换时保留搜索 / 目录 / 滚动位置、
用户内容不译、编辑器与导出面板英文文案、导出页及文档导出页的语言快照和回退。
`tests/profile-smoke.mjs` 提供 12 组昵称 / 头像检查，`npm test` 会依次运行全部 49 项浏览器检查。

Windows 2.4.0 另在真实 WebView2 桌面窗口完成首页、阅读、本地图片、编辑保存重开、长图 PNG（1080 × 3437 成图检查）、
Word（DOCX 结构）与 PDF（A4 两页）导出、资料面板、更新面板等验收；安装版与便携版分别验证了启动与数据目录。
图标重绘后的新包再次验证：真实窗口标题栏以及从已安装主程序、安装器、独立卸载器提取的图标均与新图标一致。按新发行格式与 schema 2 更新器改动重新构建后，安装套件 ZIP 解压后可静默安装到临时目录、启动，并由该临时副本自带的 Inno 卸载器清理；独立卸载器在多份安装并存时返回退出码 4，未误删另一份已有安装；便携 ZIP 解压后可启动并创建本地 `data\` 目录。本地回环 Release 夹具验证了 schema 2 的下载、外层 ZIP 与内层 Setup 哈希校验以及假安装器标记执行；`desktop/test.ps1` 的 49 项检查全部通过。
Android 2.4.0 签名包在 Android 15 x86_64 模拟器实测了首页、个人资料保存即时生效及更新面板的真实 GitHub 检查。

2.3 的 Word / PDF 导出与系统主题联动另由仓库外的验收脚本覆盖：浏览器内检查 DOCX 结构、OMML 公式、样式与
PDF 的 A4 页面、分页、文字搜索和链接；Microsoft Word 16.0 打开原生导出的 DOCX 无修复提示；PyMuPDF 渲染检查
PDF 页数、A4 页面与内容；Android 15 手机模拟器（1080 × 2400）完成 Word / PDF 端到端导出、重名自动编号、
取消 / 切后台 / 旋转清理，以及跟随系统在启动、前后台切换、系统深浅切换下的更新。

原生层在 Android 15 手机（1080×2400）与平板（2560×1600）模拟器上做过手工验证，包括：SAF 打开 / 保存文件、
本地图片与 Mermaid 渲染、深浅主题、自定义 HEX 主题色、应用强制停止后设置与文件夹授权保留、旋转屏、
系统返回键链路、分享文本 Intent、原生新建 → 保存 → 再次编辑写回、更新面板访问 GitHub API。
2.1 的导出在 Android 15 手机模拟器上验证了纸白 / 深色长图、预检确认、取消 / 切后台清理与近上限单张长图；
2.2 又在同一模拟器上验证了长行内代码换行、43 节文档自动生成 1080 × 16151 / 1080 × 15950 两张图并直接进入相册
`Pictures/Quilldove`、短文档单张、深色外观，以及分页 / 切后台 / 旋转取消和临时文件清理。
2.3 在同一 Android 15 模拟器上验证了 Word / PDF 文档导出、重名自动编号、取消 / 切后台 / 旋转清理，
以及“跟随系统”在冷启动、系统深浅切换与后台恢复时的联动；小米 / MIUI 真机尚未逐一验证。
这里没有声称经过所有厂商真机的测试；不同系统对 SAF、状态栏和安装授权的具体表现可能略有差异。

## 技术栈与致谢

- Android 原生：Java、WebView、Storage Access Framework、原生 HTTPS 下载实现（`HttpURLConnection`）
- Windows 原生：C# / .NET 10、WinForms、Microsoft WebView2（共享 Web UI 与导出页）
- Web 界面：原生 HTML / CSS / JavaScript；自研轻量 `contenteditable` 富文本内核与 Markdown 双向转换；
  渲染基于 markdown-it、highlight.js、KaTeX、Mermaid、DOMPurify；Word 导出使用自研 DOCX 写入器与 MathML→OMML 转换，
  PDF 导出使用 WebView 的 Chromium 打印
- 字体：随包附带的开源中文字体与等宽字体（见 THIRD_PARTY_NOTICES.md）
- 完整第三方组件与许可证说明：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## 贡献与安全

欢迎提交 Issue 和 Pull Request，请先阅读 [贡献指南](CONTRIBUTING.md)。安全相关问题请按 [安全策略](SECURITY.md) 私下报告。

## 许可证

[MIT License](LICENSE) © 2026 Oscolligraph
