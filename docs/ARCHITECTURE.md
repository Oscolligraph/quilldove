# 架构说明

Quilldove 2.4.0 由 **Android 原生外壳**与 **Windows .NET 10 / WebView2 外壳**共用一套完全本地加载的 Web UI。它没有服务端，也没有运行时下载网页资源的逻辑；所有渲染库、字体、脚本都在安装包或共享的 `app/src/main/assets/www` 内。

```
app/src/main/
├── AndroidManifest.xml
├── java/io/github/oscolligraph/quilldove/
│   ├── MainActivity.java        Activity、WebView、JS Bridge、文件选择器、Intent、系统栏
│   ├── AppStore.java            SAF 访问、书架扫描、读写、设置与最近记录
│   ├── AppText.java             原生界面中英词典与格式化（Toast、通知、对话框、提示）
│   ├── DocumentExportText.java  Word / PDF 导出页中英占位说明、文件名与状态文案
│   ├── UpdateManager.java       GitHub Releases 检查、下载、校验、安装 Intent
│   ├── ExportManager.java       独立导出 WebView、安全分页、切片取像素、流式 PNG、相册保存（Android 8/9 回退 SAF）与生命周期
│   ├── DocumentExportManager.java  独立文档导出 WebView、Word 构建回传、PDF 打印、MediaStore 保存与生命周期
│   ├── PngStreamEncoder.java    不持有整张长图的分块 RGB PNG 流式编码器
│   ├── PngValidator.java        校验导出 PNG 的签名、尺寸、块 CRC 与结束块
│   ├── UpdateFileProvider.java  只读暴露已下载 APK 的 ContentProvider
│   └── java/android/print/DocExportPrintCallbacks.java  打印回调兼容封装（与 io.github 包同级的源根）
├── res/                         values + 各 API 级别的 adaptive icon
└── assets/www/
    ├── index.html               单页骨架、SVG 图标、阅读/更新面板
    ├── export.html              长图导出专用离线排版页
    ├── doc-export.html          Word / PDF 导出专用离线排版与打印页
    ├── css/app.css              设计 token、布局、阅读、外观面板、更新面板、导出面板
    ├── css/markdown.css         Markdown 正文排版、代码、表格、Mermaid、KaTeX
    ├── css/editor.css           全屏编辑器、工具栏、弹窗、更近面板
    ├── css/export.css           固定 1080 px 的纸白 / 当前外观导出排版与审计样式
    ├── css/doc-export.css       A4 文档版式（@page 边距、字体、表格、公式与打印分页）
    ├── css/katex.min.css + css/fonts/
    ├── fonts/                   Noto Serif SC 分片、JetBrains Mono 分片、fonts.css
    ├── js/vendor.js             markdown-it、插件、highlight.js、KaTeX、DOMPurify（打包产物）
    ├── js/mermaid.min.js        Mermaid
    ├── js/render-core.js        阅读页与导出页共用的 Markdown 清洗 / 渲染规则
    ├── js/docx-writer.js        OOXML DOCX 写入器（样式、编号、表格、图片、链接、OMML）
    ├── js/math-omml.js          KaTeX MathML → Word OMML 转换
    ├── js/doc-export.js         Word / PDF 导出页：快照排版、Word 构建分块回传、触发 PDF 打印
    ├── js/app.js                主应用：状态、路由/视图、渲染、阅读、搜索、目录、外观、桥接
    ├── js/editor.js             自研 contenteditable 富文本 ↔ Markdown 编辑器
    ├── js/updater.js            更新面板状态机
    ├── js/export.js             导出页：排版、等字体 / 图表、预检、缩放与切片取景
    ├── js/export-ui.js          阅读页导出面板：PNG / Word / PDF 格式选择、预检确认、进度与结果提示
    └── js/i18n.js、i18n-*.js    中英界面文案运行时与各模块英语词典（默认中文原文作键）
```

## 1. 原生层

### 1.1 `MainActivity`

- 一个全屏 `Activity`（`singleTask`，`portrait` 不锁定，支持旋转；`windowSoftInputMode="adjustResize"`）。`onCreate` 中创建根 `FrameLayout`、`WebView`，加载 `file:///android_asset/www/index.html`。
- WebView 配置：`javaScriptEnabled=true`、`domStorageEnabled=true`、`allowFileAccess=true`、`allowContentAccess=false`、`allowFileAccessFromFileURLs=false`、`allowUniversalAccessFromFileURLs=false`、`blockNetworkLoads=true`、`supportMultipleWindows=false`、`setTextZoom(100)`。
  - **页面自身不能发网络请求**；本地 `file://` 资源仍会加载。更新下载由原生 `HttpURLConnection` 完成。
  - `shouldInterceptRequest` / `shouldOverrideUrlLoading` 只放行 `file:///android_asset/`（以及由受控桥接注入的 `data:` 图片等）；对 http(s) 等一律拦截，作为第二道保险。
  - `onRenderProcessGone` 返回 true 并在主线程重建 Activity，避免渲染进程问题直接杀死整个应用。
- `addJavascriptInterface(new Bridge(), "Android")` 暴露白名单方法（见下）。
- 系统栏：`setSystemBars(mode, background)` 设置状态栏 / 导航栏图标明暗与根视图背景，并处理 edge-to-edge / 刘海 / 输入法 inset。
- 原生返回键 `onBackPressed` 调 WebView 的 `window.__bridge.handleBack()`，由 JS 依次处理灯箱 → 更新面板 → 外观 → 目录 → 编辑器弹窗/菜单/未保存确认 → 退出编辑 → 搜索 → 阅读器 → 文件夹 → 首页；当 JS 返回 `exit` 且在首页时才退出 Activity。
- 文件选择器（SAF，`ActivityResult` 回调）：
  - `pickFile`：`OPEN_DOCUMENT`，MIME 支持 text / markdown / json / octet-stream 等；解析文本并打开文档。
  - `pickFolder`：`OPEN_DOCUMENT_TREE`，申请读 / 写 / 长期 URI 授权；加入书架；若带 `matchName` 且文件夹里恰好有匹配名字的文档，则直接打开它。
  - `pickCreateFile`：`CREATE_DOCUMENT`（新建草稿首次保存）；系统保存对话框默认文件名 `未命名.md`，成功后创建并写入，再发 `editDocument`。
  - `saveDocumentAs`：同样走 `CREATE_DOCUMENT`；成功写完后发送 `saveResult(ok=true)`，并更新编辑器当前文档。
  - `saveDocument`：用当前文档已有的可写 URI 或已授权文件夹树新建 / 写回文档；失败时发 `saveResult(ok=false,message)`，不关闭编辑器。
  - `createInFolder`：在已授权、可写的树根节点写入新文档；重名时自动选取带序号的新名称，成功后发 `editDocument`。
- 长图导出：持有 `ExportManager`，由 `Bridge.startExport(payloadJson)` 接到主线程启动；Android 10+ 使用 MediaStore 直接写入
  `Pictures/Quilldove`。Android 8/9 只有单张，仍通过 `REQ_EXPORT_SAVE` 的 `ACTION_CREATE_DOCUMENT` 交回
  `ExportManager.onSavePickerResult(uri)`。`onPause`、按返回、旋转（`onConfigurationChanged`）或销毁时取消进行中的导出并清理
  临时文件；旧系统保存选择器打开期间单独处理，以免把正常的系统选择当成切后台。
- 文档导出：持有 `DocumentExportManager`，由 `Bridge.startDocumentExport(payloadJson)` 启动 Word / PDF 导出；
  `onActivityResult` 把 `REQ_DOC_EXPORT_SAVE`（1006）转给 `onSavePickerResult`；`onStop`、`onConfigurationChanged`、
  返回键与 `onDestroy` 分别调用 `onHostStop`、`onHostConfigurationChanged`、`handleBack`、`destroy`。导出期间切后台、
  旋转或取消都会终止会话并删除缓存临时文件。
- 跟随系统：`systemDarkFromConfig()` 只读 `Configuration.uiMode & UI_MODE_NIGHT_MASK`；在启动、`onResume`、
  `onConfigurationChanged` 与 `getSystemTheme` 桥接读取时更新，并通过 `{type:"systemTheme", dark:boolean}` 通知网页
  （`lastSystemTheme` 去重）。同时关闭 WebView 强制暗色（API 29–32 `setForceDark(FORCE_DARK_OFF)`，API 33+
  `setAlgorithmicDarkeningAllowed(false)`），启动窗口底色按已保存主题选取（浅色 `#F4F0E7` / 深色 `#121313`）。
- 对外 Intent：
  - `ACTION_VIEW`（`content://` Markdown 文本文件）→ `AppStore.openUri`，可作为只读文档打开；
  - `ACTION_SEND`（`text/plain`）→ 取 `EXTRA_TEXT` 作为 `分享的文本`，仅存在内存的最近列表，不自动写文件。
  - 通过 `onNewIntent` 处理应用已运行时的分享 / 打开。

### 1.2 `AppStore`

- 所有持久化数据在应用私有的 `SharedPreferences`（设置、最近阅读、已授权文件夹列表）；**文稿本身不复制进应用沙箱**，仍在用户选择的 SAF 位置。
- `Folder` 保存 `uri`（tree URI）、可读写标记、显示名、ID 等；`scanFolder()` 用 `DocumentsContract` 递归查询（限制见下），结果临时缓存；打开文件夹时返回 `DocumentEntry[]` 给 JS。
- 文档解码 `decodeText()`：处理 UTF-8 / UTF-8 BOM、UTF-16 LE/BE BOM、GB18030 回退；解析大小与 MIME 校验，超过 `MAX_DOC_BYTES` 拒绝。
- 文本与图片读取：`buildLibraryDocument()`、`readLibraryDocument()`、`loadTreeAssetData()`（返回 `data:image/...;base64,...` 给 WebView，避免 WebView 直接读任意 file URI）。
- 设置 `getSettings()/saveSettings()`：主题 `light|dark|system`、界面语言 `zh-CN|en`（兼容大小写与 `en-US` 等标签，缺失或未知值回落 `zh-CN`）、强调色十六进制（校验/规范化）、字号 14–24、字体族 `serif|sans`，并保存 `autoCheck`。
- 最近记录 `recordRecentLocked()`：同一 key 去重、置顶，最多 20 条，保存元数据（不是文书副本）。
- `bootstrap()` 返回版本、设置、自动检查开关、文件夹列表与最近记录；给 JS 的初始数据全部来自这里。

限制常量（与 `AppStore.java` 保持一致）：

| 常量 | 值 | 含义 |
| --- | ---: | --- |
| `MAX_DOC_BYTES` | 8,388,608 | 单个 Markdown 文件最大字节数 |
| `MAX_ASSET_BYTES` | 12,582,912 | 单张本地图片最大字节数 |
| `MAX_DOCS_PER_FOLDER` | 1,500 | 单个文件夹最多索引文档数 |
| `MAX_ENTRIES_PER_SCAN` | 20,000 | 单次扫描访问条目上限 |
| `MAX_DEPTH` | 24 | 递归扫描最大深度 |
| `MAX_RECENTS` | 20 | 最近阅读条数上限 |

### 1.3 `UpdateManager` 与 `UpdateFileProvider`

- `UpdateManager` 在后台 `Executor` 上执行检查和下载，主线程回调 `Listener.onUpdateEvent(JSONObject)`；`MainActivity` 把事件交给 JS。
- 检查：GET `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest`（`Accept` / `X-GitHub-Api-Version: 2022-11-28` / `User-Agent: Quilldove/<ver>`；连接 15s、读取 25s 超时；JSON 上限 1 MB）；取 `tag_name`（去 `v`）、`body`（超过 6000 字符截断并加省略号）、第一个文件名以 `.apk` 结尾且名称不含 `source` 的 `asset`。
- `compareVersions()` 逐段数值比较；只有远端版本 **高于** 当前 `versionName` 才进入 `available`，否则 `none`。
- 下载：仅允许 HTTPS；`MAX_APK_BYTES = 150 MB`；流式写入应用缓存中的临时文件并发送 `downloading` 进度事件；支持取消（中断连接和删除部分文件）。
- 校验：`PackageManager.getPackageArchiveInfo(...)` 解析下载 APK，必须：
  1. `packageName` 等于 `io.github.oscolligraph.quilldove`；
  2. 归档 `versionCode` 大于当前安装版本；
  3. 唯一签名证书的 SHA-256 等于当前应用签名证书。
  校验失败不进入安装态，并按当前界面语言给出错误原因。
- 安装：先检查 `canRequestPackageInstalls()`（Unknown sources）；没有权限时发 `installPermission` 并跳系统授权页，返回应用后自动继续。通过自定义只读 `UpdateFileProvider`（`content://io.github.oscolligraph.quilldove.updates/...`）授予临时读权限，用 `ACTION_VIEW` 交给系统安装器；不暴露任意路径，provider 只指向缓存中的那一个 APK 文件。
- 状态只在当前应用进程内有意义；下载完成但尚未安装时若进程被杀，下次检查会重新进行。

## 2. Web 层

### 2.1 `app.js`

没有前端框架或构建步骤；纯 IIFE，使用 `vendor.js` 及共享的 `js/render-core.js`：`window.QuilldoveRenderCore.createMarkdownEngine()`
统一 Markdown-it 配置、DOMPurify 清洗、highlight.js、KaTeX、任务列表与 Mermaid 预处理规则，避免阅读页与导出页的 HTML 清理要求分叉。主要职责：

- **状态**：`state = { view, bootstrap, settings, currentDoc, currentFolder, docEntries, recent, outline, search, ... }`；`theme` 的解析（浅/深/系统）、强调色变量注入、字号与字体应用；`window.__quilldove` 暴露 `state / version / getSettings / openDocument / receive / handleBack / readingUnits / toast / escapeHtml / resolveRelativePath / dirnameOf / formatBytes / displayTitle / stripExt / isMarkdownName / prepareForEditor / applySavedDocument / setAutoCheck` 供 `editor.js`、`updater.js` 和测试使用；`editor.js` 与 `updater.js` 分别注册 `window.QuilldoveEditor` 与 `window.QuilldoveUpdater`。
- **渲染**：`renderMarkdown(markdown)`（front matter、Markdown-It 配置/插件、HTML 清理、highlight.js、KaTeX、任务列表、Mermaid 预处理）；`renderReader()` 渲染标题区和正文并异步完成 Mermaid；阅读布局的标题、目录、搜索、进度条均在本地完成。
- **安全**：Markdown HTML 用 DOMPurify 清理；禁止在页面中加载远程图片（替换为离线占位卡片）、拦截非白名单链接；Mermaid 在本地渲染，原始代码块转义显示；`openRelativeDoc/Asset` 经过原生路径校验，不能越过已授权文件夹。
- **图片**：相对路径结合当前文档目录解析，通过 `Android.loadImageData(folderId, relativePath)` 取得 data URL；失败按原因显示占位；点击已显示图片打开灯箱。
- **搜索 / 目录**：DOM 文本节点包裹 `<mark class="md-search-hit">` 并滚动；目录从标题元素生成，滚动高亮当前条目。
- **桥接事件**：`window.__bridge.receive(json)` 处理 `document`、`error`、`folder`、`folderPicked`、`editDocument`、`saveResult`、`pickerCancelled`、`update`、`exportResult`；另兼容直接带 settings/folders/recents 的 bootstrap 对象。`exportResult` 转给 `window.QuilldoveExportUI.onNativeEvent()`。
- **页面启动**：`DOMContentLoaded → Android.onPageReady()`（触发冷启动 Intent / 启动时自动检查更新）。在普通浏览器中没有原生 `Android` 对象，页面不会连接原生能力；自动测试由 `tests/smoke.mjs` 在页面加载前注入一个模拟的 `window.Android` 桥接。
- **本地化**：`window.QI18n`（`i18n.js`）是无依赖的运行时，默认 `zh-CN`，英语词条由 `i18n-app.js`、`i18n-editor.js`、`i18n-updater.js`、`i18n-export-ui.js`、`i18n-export-render.js`、`i18n-doc-export.js` 以中文原文为键注册；缺词时回退原文。
  启动时用已保存语言 `QI18n.init()`，静态文案与无障碍属性用 `bindTree()` / `setLanguage()` 更新，动态文案在渲染时用 `QI18n.t()` / 格式化函数取当前语言。
  标记了 `data-i18n-skip`、可编辑区域、阅读正文、编辑器、导出正文的节点不参与翻译；中文原文不翻译文档标题、用户输入与文件名。
  阅读设置切换语言后只刷新界面文案，不重建当前阅读内容，因此搜索标记、目录高亮与滚动位置保留。原生侧 `AppStore.getLanguage()` 每次读取已规范化设置，`AppText` / `DocumentExportText` 按调用时语言返回 Toast、通知、对话框、进度与导出占位，不缓存旧语言。

### 2.2 `editor.js`

**不是 ProseMirror**，而是自研的 `contenteditable` 编辑器，约 1900 行，无第三方编辑器框架：

- 覆盖层 DOM 由 `app.js` 的 `EDITOR_OVERLAY_HTML` 插入（`#editorView` 等）；`editor.js` 负责状态机：`currentDoc`、`draftMarkdown`、`mode ('wysiwyg'|'source')`、`dirty`、`saving`、undo / redo 栈、弹窗（链接、表格、保存到文件夹、未保存确认、更多菜单）。
- **打开**：`openExisting(doc)` 取 `doc.markdown` → 源码 textarea；`newDraft()` 初始空 / 占位；`openFromNative(ev)` 处理 `editDocument`（新文档 / 保存到文件夹成功）。
- **富文本 ↔ Markdown**：
  - Markdown → 可编辑 DOM：`markdown-it` 解析 token，自定义规则把标题 / 粗体 / 删除线 / 引用块 / 列表 / 任务列表 / 表格 / 代码块 / 公式 / 图片 / 链接映射成 `contenteditable` 节点（含 `data-*` 原始信息）；
  - 可编辑 DOM → Markdown：`serializeEditable()` 遍历 DOM / `data-*` 重建 Markdown，任务项用 `data-task` 生成 `- [x] / - [ ]`，公式由 KaTeX 节点反推 `$...$` / `$$...$$`，Mermaid 代码块保留原源码；front matter 原样保留。
  - 不是完整 CommonMark 双向无损引擎：脚注、复杂 HTML、公式内部编辑等请用源码模式；见用户指南。
- **工具栏 / 快捷键**：标题段落样式、粗体、斜体、删除线、行内代码、链接（Ctrl/Cmd+K）、无序 / 有序列表、任务清单、表格插入、分割线、撤销 / 重做；`handleTab` 对源码 textarea、表格单元格、代码块有专门处理。
- **保存**：
  - `save()`：`needSaveAs = !currentDoc || !currentDoc.writable || !currentDoc.key` 或原生返回需要时走另存为；否则 `Android.saveDocument(markdown)`；
  - `saveAs()`：`Android.saveDocumentAs(markdown)`；
  - 保存到已有文件夹弹窗：`Android.createInFolder(folderId, name, markdown)`；
  - 原生 `saveResult`：`ok` 则更新当前文档并关闭编辑器 / 刷新阅读；失败则显示错误并保留内容；`cancelled` 表示用户取消系统对话框，不退出编辑器；
  - `editDocument` 事件（创建成功）会替换当前文档元数据并让编辑器继续（或由 app 关闭进入阅读，取决于流程）。
- **未保存更改**：关闭 / 返回时 `confirmDiscard()`；用户放弃才关闭；有未保存改动时工具栏 / 顶栏显示小圆点。

### 2.3 `updater.js`

纯状态机，负责 `#updateModal`（桌面居中模态 / 手机底部 sheet，同一 DOM）：

- 状态：`idle → checking → available | upToDate | error`；`available → downloading → downloaded(ready) → installPermission → installing`；任何阶段都可能 `error` 并可重试。`cancelDownload()` 调用原生取消。下载后端用 `UpdateManager` 事件推进并依据 `downloading` 的 `received/total` 更新进度条。
- 更新说明用 `window.markdownit` + `DOMPurify` 渲染，链接在离线 WebView 中通过受控复制 / 发布页打开逻辑处理。
- 自动检查：页面启动时若 `autoCheck=true` 且原生可用，仅静默一次；有新版本时首页入口显示小圆点并 toast，不自动强迫弹窗；用户主动点击入口才打开模态。`setAutoCheck` 保存并调用 `Android.setAutoCheck`；面板打开时发送 `checkForUpdates`。
- 全部文案 / 按钮由原生事件与当前状态决定；宿主没有真实更新时也可作为普通“检查更新失败/无更新”面板使用。

### 2.4 `MainActivity.Bridge` 对 JS 暴露的方法

| 方法 | 说明 |
| --- | --- |
| `getBootstrap(): String` | JSON：version、theme/settings（含 language）、autoCheck、repo、folders、recents |
| `onPageReady()` | 页面初始化完毕，原生开始处理冷启动 Intent / 自动检查 |
| `saveSettings(json)` | 保存主题、界面语言、自定义色、字号、字体（原生校验/规范化） |
| `setSystemBars(mode, bg)` | 更新状态栏/导航栏外观 |
| `pickFile()` / `pickFolder(matchName)` | 启动选择文档 / 文件夹；结果异步通过 `folder` / `folderPicked` / `document` / `error` 发送 |
| `pickCreateFile(markdown)` | 新建草稿首次保存：启动系统保存对话框，用户确认后写入并发送 `editDocument(isNew=true)` |
| `saveDocument(markdown)` | 写回当前绑定文件或文件夹；结果通过 `saveResult` 或错误事件 |
| `saveDocumentAs(markdown)` | 另存为：系统保存对话框，成功 / 取消通过 `saveResult` |
| `createInFolder(folderId, name, markdown)` | 保存到已授权文件夹；成功后 `editDocument` |
| `openFolder(folderId)` / `openRecent(key)` / `openLibraryDoc(folderId, relativePath)` | 打开文件夹清单 / 最近文档 / 指定文库文档，异步返回 `folder` 或 `document` |
| `openRelativeDoc(relativePath, fragment): String` | 同步读取当前文件夹内另一篇 Markdown；返回文档 JSON 或 `{error}` |
| `openRelativeAsset(relativePath, mime): boolean` | 同步校验并准备读取相对图片资源；由 WebView 拦截提供响应 |
| `loadImageData(folderId, relativePath): String` | 同步返回 `data:image/...;base64,...` 或空串（失败） |
| `copyText(text)` | 通过 Android ClipboardManager 写纯文本 |
| `removeFolder(folderId)` / `clearRecents()` | 只撤销书架记录 / 清空最近，不删除用户磁盘文件；完成后返回 bootstrap |
| `setAutoCheck(enabled)` / `checkForUpdates()` / `checkForUpdatesAuto()` / `downloadUpdate()` / `cancelUpdateDownload()` / `installUpdate()` | 更新管理器控制；结果通过 `update` 事件（`type:'update', stage, ...`）回到 JS |
| `startExport(payloadJson)` | 以当前文档快照启动一次长图导出；通过原生 `exportResult` 事件通知完成、取消或失败（详见 2.5） |
| `startDocumentExport(payloadJson)` | 以文档快照启动一次 Word / PDF 导出；通过原生 `exportResult` 事件通知完成、取消或失败（详见 2.6） |
| `getSystemTheme(): String` | 返回原生 `Configuration.uiMode` 当前值 `"dark"` / `"light"`，供「跟随系统」初始化与校正 |
| `getLanguage(): String` | 返回当前规范化的界面语言 `"zh-CN"` / `"en"`，供启动早期读取与原生文案同步 |

Web → 原生异步事件统一格式 `{type, ...}`；`document` 的 `DocumentData` 含 `title/name/markdown/folderId/folderName/relativePath/pathLabel/source/key/uriString/fragment/size/modified/writable`。

### 2.5 长图导出

导出不是截屏，而是为最终 PNG 重新排版。流程横跨 `export-ui.js`、`ExportManager.java`、`export.js` 与 `PngStreamEncoder.java`：

1. **面板与快照**：阅读页更多菜单 → `export-ui.js` 打开底部弹层（宽屏居中），默认「纸白高清」，也可「沿用当前外观」。
   点击生成时整理 `{title, markdown, style, effectiveTheme, tokens, settings, language, allowMermaidFallback}`；在线图片、读取失败的本地图片、
   失败的 Mermaid 先用预检清单警告，用户确认后才在快照中允许占位 / 源码回退。面板通过 `Android.startExport()` 交给原生，
   期间禁用重复提交，可取消；结果回到 `exportResult` 更新成功张数 / 宽高 / 合计大小或错误提示。Android 10+ 按钮为
   「生成并存入相册」，无需再选择保存位置；面板说明超长会自动分为多张。
2. **隔离排版**：`ExportManager` 在主界面根容器上叠加新的本地 `WebView`（同时隐藏原阅读页绘制、挡住其操作），用 `?lang=` 查询参数加载指定语言的
   `export.html`，只放行本地导出资产与受控的 data/blob/about 请求，导航全部拦截，不继承用户阅读 DOM。`export.html/css/export.js` 用共享 `render-core.js` 重新生成正文，
   等字体、本地图片、KaTeX/Mermaid 完成；`allowMermaidFallback=false` 时任何图表渲染失败都中止，确认后才显示源码。
   导出前用 `markLongInlineCode()` 把版心内放不下的行内代码节点包成普通换行的连续圆角底纹（保留色彩、圆角、字体与字号，不缩小），
   随后审计横向溢出、未完成图表与空文档；溢出或失败通过桥接报错，不产生图片。
3. **最终像素、安全分页与切片**：`export.css` 以 1080 设计 px 版心排版（正文 38 px、代码 32 px），导出页先量出未缩放的设计高度
   （1 设计 px = 最终 1 px）。高度 ≤ 30000 px 时只有一页；更高时 `planPages()` 计算最少页数（单次最多 20 页），用
   `collectForbiddenCuts()` 找出所有正文行、行内代码、公式、图表、图片、表格行等实际字形范围并加上 8 个设计 px 安全垫，
   再在允许的空白间隙中选择尽量均衡的分页点；每页 1–30000 px，相邻页首尾相接、不重不漏。找不到安全切线（单个不可分割块超过
   30000 px）或超过 20 页时明确报错而不裁切。分页计划随 `report` 交原生校验（起点连续、每页高度与总高一致、数量 ≤ 20）。
   页面切好后按 `zoom = 1 / devicePixelRatio` 缩放到 WebView 视口并复核宽度；原生逐页把视口高设为 2048 px 的切片
   （最后一块按剩余高度），以软件图层 `draw(Canvas)` 取当前滚动位置的 1080 × 2048 位图；末尾不足整块用滚动偏移与平移补齐，
   因此不依赖屏幕密度、屏幕实际宽度或整屏截图。
4. **流式 PNG 与校验**：每页每块位图在单个 IO 线程取出 RGB，交给 `PngStreamEncoder` 写进该页 PNG 的 zlib 流（不透明真彩色、
   filter None、IDAT 分块落盘，结束时写 IEND），内存只保留当前块与编码缓冲。`PngValidator` 再独立校验 PNG 签名、IHDR 尺寸、
   IDAT/IEND 结构、块 CRC 与标准 BitmapFactory 边界；每页一个私有缓存临时文件，全部校验成功后进入保存。
5. **相册保存与清理**：Android 10+ 销毁导出 WebView 后，通过 `ContentResolver` 插入 `MediaStore.Images`（`RELATIVE_PATH =
   Pictures/Quilldove`、`IS_PENDING=1`），流式复制每页并在完成后置 0；单张名为「文档名-长图.png」，多张按 `-01`、`-02`…
   编号。写入前检查会话有效性，任何取消异常或失败都会删除本次已插入的 URI 与临时文件；最后一页 finalize 后还会再检查一次
   会话，避免取消与成功回调竞争留下孤儿图片。取消、切后台、旋转、编码/保存异常都保留原 Markdown 并回到面板提示，不自动打开或分享。
   Android 8/9 仅允许单张，仍走 `ACTION_CREATE_DOCUMENT` 选择保存位置；多张文档会明确拒绝并提示升级系统。无新增存储权限，也不使用网络。

### 2.6 文档导出（Word / PDF）

文档导出复用隔离导出页模式，使用 `doc-export.html`、`doc-export.js`、`docx-writer.js`、`math-omml.js` 与 `DocumentExportManager.java`：

1. **面板与快照**：`export-ui.js` 在「导出文档」面板中提供「长图 PNG / Word / PDF」三选一（默认 PNG）；`buildPayload()`
   按格式生成 `{format:"word"|"pdf", title, markdown, folderId, relativePath, tokens, settings, language, allowMermaidFallback, …}`，
   通过 `Android.startDocumentExport()` 交给原生。图片占位、公式降级等会先进入预检提示。
2. **隔离排版**：`DocumentExportManager` 在主界面之上叠加隐藏的 `AndroidDocExport` 桥接 WebView（只放行
   `file:///android_asset/www/` 导出资产与受控 data 资源），加载带 `?lang=` 的 `doc-export.html` 并拉取 `getPayload()`。
   会话语言从导出载荷快照读取，后续原生进度 / 成功 / 失败提示与页面占位沿用该次快照；JS 使用共享
   `render-core` 渲染正文；Word 目标把 Mermaid 渲染为 PNG 图片，公式的 KaTeX MathML 交给
   `QuilldoveMathOmml.mathmlToOmmlString()` 转为 OMML（不支持/失败时保留 TeX 文本并计入预检）；PDF 目标直接使用
   打印页 CSS `@page` 定义的 A4 版式。
3. **Word 流式回传**：`QuilldoveDocx.build(article,{title})`（`docx-writer.js`）在浏览器内生成完整 OOXML ZIP
   （`[Content_Types].xml`、rels、styles、numbering、document.xml、media 等），返回 `{bytes, blocks, warnings, stats}`。
   `doc-export.js` 以 base64 分块调用 `AndroidDocExport.writeChunk()`；原生线程安全地追加写入私有缓存
   `doc-export-<token>.docx`，完成后调用 `ready(meta)`；`verifyAndSaveWord()` 校验 ZIP 必需条目与 XML 结构，
   Android 10+ 通过 MediaStore 写入 `Download/Quilldove`（`IS_PENDING`，重名系统自动编号），Android 8/9 用
   `ACTION_CREATE_DOCUMENT` 交回 `onSavePickerResult`。
4. **PDF 打印**：`ready(meta)` 后以 `WebView.createPrintDocumentAdapter()` 打印同一导出页：`PrintAttributes` 指定
   ISO A4、彩色、300 dpi、原生边距为零（页边距完全来自 CSS `@page`），`DocExportPrintCallbacks` 适配 Android 各版本
   的打印回调；写到私有缓存 PDF 后检查 `%PDF-` / `%%EOF`、用 `PdfRenderer` 读取页数（上限 300 页），再走同一个
   `saveValidated()` 保存。校验与复制在单线程 IO executor；`sessionToken`、`active`、`destroyed` 防止旧会话回调。
5. **生命周期与清理**：返回键/取消按钮、`onStop`（切后台）、`onConfigurationChanged`（旋转）都会取消当前会话、
   删除缓存临时文件并回 `exportResult` 的取消/失败提示；原 Markdown 不变。成功事件含 `format`、`fileName`、`bytes`、
   `savedToDownloads`、`pageCount` 等，面板据此显示结果并可重试。

规格：`doc-export.css` 固定 A4 纵向（`@page` 边距 25.4 mm / 31.8 mm）、正文 `Noto Serif SC` + `Times New Roman`
10.5 pt / 1.5 行距、标题 `Noto Sans CJK SC` 黑体加粗（H1–H6：18 / 16 / 14 / 12 / 11 / 10.5 pt）、代码 `JetBrains Mono`、
表格浅灰表头与灰边、链接蓝色；`docx-writer.js` 使用同一组规格（twips：A4 11906 × 16838、页边距 1440 / 1803、
版心 8300 等）。Word / PDF 输出不读取当前主题 token，浅色或深色外观下内容一致。PDF 由 Chromium 打印生成：
中文为 Type3 字形过程、拉丁与 KaTeX 为子集 TrueType，文字可提取（PyMuPDF 验证可搜索）；外部链接与脚注引用/回链
是链接注释。Word 保留可编辑 OMML（不支持的公式降级为 TeX 文本）；普通脚注以正文文本输出，不是 Word 原生脚注。

### 2.7 视图切换与返回栈

- 顶层视图：`home`（书架/欢迎 + 最近 + 文件夹）、`folder`（某个已授权文件夹的文档列表）、`reader`（阅读）、`editor`（全屏编辑覆盖层）。桌面宽屏（>980px）固定侧栏，手机窄屏用抽屉。
- 顺序：`reader` 返回 → 来源文件夹（若从文件夹打开）或首页；`home` 返回 → JS 返回 `exit`，Activity 退出。
- 打开文档时重置阅读 scrollTop；有 `fragment` 时解析标题锚点；灯箱 / 目录 / 搜索 / 外观 / 更新 / 导出面板等作为覆盖层，返回键优先关闭覆盖层；生成中的导出返回键先取消本次导出，编辑器打开时返回键优先处理内部弹窗，再触发未保存确认。

## 3. 构建与打包

- 不用 Gradle：`scripts/build-apk.sh` 直接调用 Android SDK 的 `aapt2`、`d8`、`zipalign`、`apksigner` 与 JDK `javac`；`scripts/add_dex.py` 把 `classes.dex` 写入 APK zip；更新包的签名证书校验逻辑见 `UpdateManager.java`。
- `AndroidManifest.xml`：`minSdkVersion 26`、`targetSdkVersion 34`、`versionCode` / `versionName` 由构建参数注入（脚本根据 `VERSION` 计算）；包名 `io.github.oscolligraph.quilldove`；权限为 `INTERNET`、`ACCESS_NETWORK_STATE`（仅更新检查/下载）与 `REQUEST_INSTALL_PACKAGES`（安装应用内更新）；`usesCleartextTraffic="false"`、`allowBackup="false"`；`UpdateFileProvider` 用 `android:exported="false"`、`grantUriPermissions="true"`；主 Activity `exported=true`、`launchMode="singleTask"`，带 `VIEW`（content markdown 等）和 `SEND`（text/plain）intent-filter。
- 资源：自适应图标 `mipmap-anydpi-v26` 与 `mipmap-anydpi-v33`（monochrome），manifest 中 `android:icon`/`roundIcon`；明暗主题资源仅用于启动窗口背景。
- 测试：`tests/smoke.mjs` 用 Node + Playwright-Core 驱动系统 Edge/Chrome，本地静态 HTTP 服务器加载仓库内 `app/src/main/assets/www`，注入模拟的 `window.Android` 与 `window.__bridge.receive`，共 **29 项**，覆盖首页 / 更新状态机 / 阅读 / 编辑 / 保存 / 主题 / 移动端布局，以及长图导出的短文档高度、预检、超限、长行内代码自动换行与样式保持、43 节文档安全自动分页、超页数拒绝和相册结果状态。
  `tests/i18n-smoke.mjs` 另有 **8 组**中英双语检查，覆盖默认中文、即时切换与设置持久化、重载继承、切换时保留搜索 / 目录 / 滚动位置、用户内容不译、编辑器与导出面板英文文案、隐藏导出页与文档导出页的语言快照。`tests/profile-smoke.mjs` 提供 **12 组**昵称 / 头像本地资料检查；`npm test` 会依次运行三者，共 49 项。
  2.3 的 Word / PDF 导出与主题联动由仓库外验收脚本覆盖：浏览器内 DOCX 结构 / OMML / 样式检查、PDF 的 A4 / 分页 / 搜索 / 链接检查、
  Microsoft Word 16.0 打开无修复提示、PyMuPDF 渲染、Android 15 手机模拟器端到端导出与生命周期测试（详见 CHANGELOG 与验收记录）。
  2.4 的 Windows 桌面端由 `desktop/test.ps1` 重跑 49 项 Web 检查并编译 Release；桌面真实窗口的阅读、编辑保存、PNG / Word / PDF 导出、资料与更新面板，以及 Android 15 模拟器上的 2.4.0 安装、资料保存与真实 GitHub 更新检查，记录在 CHANGELOG 与桌面 README。

## 4. 已知边界（2.4.0）

- 无云同步、无直接调用系统分享的入口。PNG 长图单张最高 1080 × 30000 px；Android 10+ 超长按安全内容边界自动分成最多
  20 张并存入相册 `Pictures/Quilldove`；单个不可分割块超过 30000 px 或超过 20 张会拒绝并说明原因。Android 8/9 只能通过保存位置
  选择器另存单张，多张文档会提示升级系统。网页版只作为本地预览 / 自动测试目标，不是发布用途的 Chrome 扩展。
- Word / PDF 文档导出固定 A4 纵向、白底黑字的常规文档配色，内容不受阅读主题影响；不提供页眉、页脚、页码或自动目录。
  PDF 由 Chromium 打印生成：页面实测 594.96 × 841.92 pt（约 209.89 × 297.01 mm，系统取整）；中文以 Type3 字形子集嵌入，
  数学仍为子集 TrueType；文字可搜索（PyMuPDF 验证），不含标签化 PDF 的无障碍语义；第三方 PDF 阅读器上的选字 / 搜索表现未逐一验证。
  Word 的普通脚注按正文文本输出，页内锚点与脚注引用为普通文本，仅 `http(s)` / `mailto` 为可点击超链接；公式转换覆盖常用语法，
  不支持的命令保留为 TeX 文本；仅用 Microsoft Word 16.0 验证，WPS / LibreOffice 未验证。Android 8/9 的保存与打印回退分支
  只做了源码与构建检查，未做旧系统真机运行验证。
- 跟随系统的修复以原生 `Configuration.uiMode` 为唯一来源，已在 Android 15 模拟器验证冷启动、系统深浅切换、后台恢复与手动模式隔离；
  未连接真实小米 / MIUI 手机，真机效果需确认。
- 界面语言只支持简体中文与英文，首次默认简体中文且不自动跟随系统语言；可在阅读设置手动切换。系统文件选择器、安装授权页、
  平台异常等 Android 提供的文字不由此功能翻译；用户文档标题、正文、输入、文件名与文件夹名刻意保持原文，导出内容不会翻译。
- 长图导出完全离线：在线图片显示占位；单个文件模式没有同目录授权，相对路径本地图片也会显示占位；读取失败的图片与失败的 Mermaid
  在用户确认后按阅读页的占位 / 源码导出。超宽图表或公式、溢出、找不到安全分页点会拒绝导出，不会偷偷缩字或裁切；动图只取静止一帧。
- 导出清晰度针对 Quilldove 自己排出的文字（默认 1080 px 宽、正文 38 px）；原始本地图片中已有的模糊、被压缩或巨大缩小图内文字，匿名 PNG 内嵌的
  外部图片不会因此凭空变清晰。不同设备对系统无衬线（黑体）字体的字宽可能有细微差异。
- 富文本编辑器是自研 `contenteditable` 方案，不是完整的块编辑引擎：公式编辑、脚注 / 复杂 HTML 需源码模式；不承诺所有 Markdown 往返逐字节无损。
- 应用内更新需要自己发布一个正式 GitHub Release 并附有同签名密钥构建的更高版本 APK；在不稳定网络或 GitHub 被限流时只会显示错误与重试。
- 真实设备未逐一验证；已通过 Android 15 x86_64 手机与平板模拟器上的安装、新建、保存、重开、编辑覆盖保存、主题、分享等原生冒烟验证。2.1 的长图导出在 Android 15 手机模拟器上验证了纸白 / 深色成图、预检确认、短文档、长文档、近上限、超限拒绝、生成中取消与切后台清理；2.2 在同一模拟器验证了长行内代码换行、43 节文档安全分成 1080 × 16151 / 1080 × 15950 两张并直接进入相册、短文档单张、深色外观、取消 / 切后台 / 旋转清理。2.3 在同一手机模拟器验证了 Word / PDF 导出、重名自动编号、取消 / 切后台 / 旋转清理、暗色与浅色导出结果一致，以及跟随系统在冷启动、系统深浅切换与后台恢复时联动。Android 8/9 的旧系统保存与多张拒绝分支仅通过源码与构建检查，未做真机运行验证；小米 / MIUI 真机未验证。
- 应用的 `targetSdk 34`；未来的 Android 版本可能要求更新 targetSdk 与 edge-to-edge 行为适配。

## 5. Windows 桌面版（2.4.0）

- `desktop/src/Quilldove.Desktop`：.NET 10 WinForms + Microsoft.Web.WebView2 1.0.4443.33，发布为自包含 `win-x64`，不要求目标机器另装 .NET Runtime。
  `Quilldove.Desktop.csproj` 将 `app/src/main/assets/www` 以 Content 链接复制到输出 `Web\`，再叠加 `desktop.css` 与 `desktop-adapter.js`，因此阅读、编辑、双语、导出页面与 Android 共用同一份实现。
- 数据目录：安装版为 `%APPDATA%\Quilldove`（`settings.json`、`library.json` 等），WebView2 用户数据在 `%LOCALAPPDATA%\Quilldove\WebView2`，更新缓存与日志位于 `%LOCALAPPDATA%\Quilldove\{updates,logs}`；
  便携版（存在 `portable.flag`）把 `data\` 放在程序旁，`settings.json`、`library.json`、`window.json`、`logs\`、`updates\` 与 `WebView2\` 都在其中。
- 原生桥：`NativeBridge` 是 `[ComVisible(true)]` 的同步宿主对象（`window.chrome.webview.hostObjects.sync.quilldoveBridge`），`DesktopAdapter.cs` 注入的 `window.Android` 将调用映射为同步返回；
  原生事件统一经 `window.__bridge.receive(event)` 投递到 `app.js`、`editor.js`、`updater.js`、`profile.js` 的处理器。桥接方法只做计算/文件操作并立即返回，不在同步方法中回调 JS。
- 页面只加载 `https://quilldove.local/`（`SetVirtualHostNameToFolderMapping` 映射到输出 `Web\`），不加载 `file://`；启动 URL 附带 `desktop=1`、随机 API 令牌与本机会话 ID。
  外部链接交给系统默认浏览器；危险协议与下载被拦截；导出子窗口复用独立 `export.html` / `doc-export.html`，只允许本地虚拟页及回传资源，完成后销毁并清理临时文件。
- 文件与导出：`AppState` 处理单文件打开、文件夹持久库、新建、写回与另存为；单文件通过父目录上下文支持同目录相对路径图片，文件夹模式支持子目录与深层相对路径。
  PNG 导出由隐藏 WebView2 在 1080 px 宽、分页高度 ≤ 30000 px 下按 2048 px 瓦片截取并流式写入 PNG，最多 20 页，超过 `100,000,000` 字节拒绝；Word 通过 `doc-export` 页与 `AndroidDocExport.writeChunk` 接收 48 KiB 分块并校验 OOXML ZIP；PDF 使用 `CoreWebView2.PrintToPdfAsync` 打印 A4，另存前由导出对话框确认。
- 更新：`UpdateService` 直接访问 `https://api.github.com/repos/Oscolligraph/quilldove/releases?per_page=30`，过滤草稿/预发布并选择语义版本最高的正式 Release；
  只读取该 Release 的 `Quilldove-Update.json`。当前 schema 2 要求 `version`、`installer.name/size/sha256/entry/entry_size/entry_sha256`、`notes`：先下载同一 Release 的安装套件 ZIP，校验外层大小与 SHA-256，再严格解出唯一的 `entry`（必须是预期版本目录中的内层 Setup 文件，拒绝目录穿越）并复核内层 Setup 大小与 SHA-256；旧 schema 1（直接指向 `.exe`）继续兼容。所有附件必须指向同一 Release、`browser_download_url` 为 HTTPS 且主机在白名单内；下载限制 400 MiB，用户确认后启动安装器并退出，不静默提权；便携版只检查不自动替换。
  仅在进程环境变量 `QUILLDOVE_UPDATE_TEST` 设置为 1 时使用本地测试清单基址，正式发布不带该变量。`HKCU` 的 `Software\Quilldove\Desktop` 只保存卸载注册项，不写系统级注册表。
- 应用图标：Windows 图标以 Android 自适应图标的前景矢量与 `#C4513A` 底色为源，按安全区裁切后仅将外轮廓适配为圆角方形；`desktop/tools/build-icon.ps1` 输出 16 / 20 / 24 / 32 / 40 / 48 / 64 / 128 / 256 px 九尺寸 `desktop/src/Quilldove.Desktop/Assets/quilldove.ico` 与 512 px 预览 `docs/screenshots/windows-icon.png`。
  主程序 `ApplicationIcon`、安装器与独立卸载程序共享同一 ICO；主程序还以 EmbeddedResource 嵌入该图标，`MainForm.LoadAppIcon()` 在启动时从程序集资源加载窗口标题栏与任务栏图标，缺失时回退到可执行文件关联图标。
- 构建与安装：`desktop/build.ps1` 调用 `dotnet publish` 生成自包含 win-x64 目录，并把独立卸载程序发布到 `desktop/out/uninstaller/Quilldove-Uninstaller-<version>-win-x64.exe`；若找到 Inno Setup 6 的 `ISCC.exe` 则把 `installer/Quilldove.iss` 编译到中间目录 `desktop/out/installer-out`。随后脚本把 Setup、独立卸载程序与内嵌 schema 1 清单打入 `desktop/out/release/Quilldove-windows-v<version>/Quilldove-windows-setup-v<version>.zip`，在 `desktop/out/release/Quilldove-Update.json` 生成外层 schema 2 清单（记录外层 ZIP 与内层 Setup 入口的大小/SHA-256），并把便携 ZIP 放在同一版本目录下。安装器最低 Windows 10 22H2（19045），支持当前用户安装、开始菜单与可选桌面快捷方式，卸载项在 HKCU；便携版 ZIP 由 `portable.flag` 启用。Windows 可执行文件、安装包与独立卸载程序当前未签名。
- 独立卸载程序：`desktop/src/Quilldove.Uninstaller` 是 .NET 10 WinForms 自包含 win-x64 单文件，不依赖应用运行中的文件。它扫描 HKCU/HKLM 的 64/32 位视图下 Quilldove 的 Inno 卸载注册项（AppId `{8C3D2B7E-5A4F-4E91-9D3A-6F0B7C2A1E45}_is1`），按名称前缀、发布者 `Oscolligraph`、安装目录与其中 `uninsNNN.exe` 校验后列出候选。
  确认窗按系统 DPI 手动缩放并在 150% 缩放下验证；确认后以 `UseShellExecute` 调用安装目录内的 Inno 卸载器（`/SILENT /NORESTART`；`--silent` 用 `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`），所有用户安装通过 UAC 提权。卸载不删除 `%APPDATA%\Quilldove`、`%LOCALAPPDATA%\Quilldove` 或用户文档；便携版不使用该程序。`--silent` 退出码：0 成功、2 无安装、3 卸载失败、4 多份安装需选择、1 参数或启动错误；正式发布时位于安装套件 ZIP 内，不单独作为 Release 附件上传，不写入更新清单，版本号随应用保持 2.4.0。
- Web 层桌面补充：`app.js`、`editor.js`、`export.js`、`doc-export.js` 仅在 `documentElement.dataset.desktop === 'true'` 时允许桌面单文件用父目录加载图片/相对链接，并适配对话框居中、导出文件名等；
  Android 原路径与桥接名称保持不变。`tests/profile-smoke.mjs` 提供 12 组资料界面检查；中文 / 英文 README 与 `desktop/README.md` 记录 Windows 构建、使用与已知边界。
