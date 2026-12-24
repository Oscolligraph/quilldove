# 架构说明

Quilldove 2.0.0 是一个 **Android 原生外壳 + 完全本地加载的 Web UI**。它没有服务端，也没有运行时下载网页资源的逻辑；所有渲染库、字体、脚本都在 APK 内。

```
app/src/main/
├── AndroidManifest.xml
├── java/io/github/oscolligraph/quilldove/
│   ├── MainActivity.java        Activity、WebView、JS Bridge、文件选择器、Intent、系统栏
│   ├── AppStore.java            SAF 访问、书架扫描、读写、设置与最近记录
│   ├── UpdateManager.java       GitHub Releases 检查、下载、校验、安装 Intent
│   └── UpdateFileProvider.java  只读暴露已下载 APK 的 ContentProvider
├── res/                         values + 各 API 级别的 adaptive icon
└── assets/www/
    ├── index.html               单页骨架、SVG 图标、阅读/更新面板
    ├── css/app.css              设计 token、布局、阅读、外观面板、更新面板
    ├── css/markdown.css         Markdown 正文排版、代码、表格、Mermaid、KaTeX
    ├── css/editor.css           全屏编辑器、工具栏、弹窗、更近面板
    ├── css/katex.min.css + css/fonts/
    ├── fonts/                   Noto Serif SC 分片、JetBrains Mono 分片、fonts.css
    ├── js/vendor.js             markdown-it、插件、highlight.js、KaTeX、DOMPurify（打包产物）
    ├── js/mermaid.min.js        Mermaid
    ├── js/app.js                主应用：状态、路由/视图、渲染、阅读、搜索、目录、外观、桥接
    ├── js/editor.js             自研 contenteditable 富文本 ↔ Markdown 编辑器
    └── js/updater.js            更新面板状态机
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
- 对外 Intent：
  - `ACTION_VIEW`（`content://` Markdown 文本文件）→ `AppStore.openUri`，可作为只读文档打开；
  - `ACTION_SEND`（`text/plain`）→ 取 `EXTRA_TEXT` 作为 `分享的文本`，仅存在内存的最近列表，不自动写文件。
  - 通过 `onNewIntent` 处理应用已运行时的分享 / 打开。

### 1.2 `AppStore`

- 所有持久化数据在应用私有的 `SharedPreferences`（设置、最近阅读、已授权文件夹列表）；**文稿本身不复制进应用沙箱**，仍在用户选择的 SAF 位置。
- `Folder` 保存 `uri`（tree URI）、可读写标记、显示名、ID 等；`scanFolder()` 用 `DocumentsContract` 递归查询（限制见下），结果临时缓存；打开文件夹时返回 `DocumentEntry[]` 给 JS。
- 文档解码 `decodeText()`：处理 UTF-8 / UTF-8 BOM、UTF-16 LE/BE BOM、GB18030 回退；解析大小与 MIME 校验，超过 `MAX_DOC_BYTES` 拒绝。
- 文本与图片读取：`buildLibraryDocument()`、`readLibraryDocument()`、`loadTreeAssetData()`（返回 `data:image/...;base64,...` 给 WebView，避免 WebView 直接读任意 file URI）。
- 设置 `getSettings()/saveSettings()`：主题 `light|dark|system`、强调色十六进制（校验/规范化）、字号 14–24、字体族 `serif|sans`，并保存 `autoCheck`。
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
  校验失败不进入安装态并给出中文错误原因。
- 安装：先检查 `canRequestPackageInstalls()`（Unknown sources）；没有权限时发 `installPermission` 并跳系统授权页，返回应用后自动继续。通过自定义只读 `UpdateFileProvider`（`content://io.github.oscolligraph.quilldove.updates/...`）授予临时读权限，用 `ACTION_VIEW` 交给系统安装器；不暴露任意路径，provider 只指向缓存中的那一个 APK 文件。
- 状态只在当前应用进程内有意义；下载完成但尚未安装时若进程被杀，下次检查会重新进行。

## 2. Web 层

### 2.1 `app.js`

没有前端框架或构建步骤；纯 IIFE，使用 `vendor.js` 的全局对象：`window.markdownit`、`window.DOMPurify`、`window.hljs`、`window.renderMathInElement` 等。主要职责：

- **状态**：`state = { view, bootstrap, settings, currentDoc, currentFolder, docEntries, recent, outline, search, ... }`；`theme` 的解析（浅/深/系统）、强调色变量注入、字号与字体应用；`window.__quilldove` 暴露 `state / version / getSettings / openDocument / receive / handleBack / readingUnits / toast / escapeHtml / resolveRelativePath / dirnameOf / formatBytes / displayTitle / stripExt / isMarkdownName / prepareForEditor / applySavedDocument / setAutoCheck` 供 `editor.js`、`updater.js` 和测试使用；`editor.js` 与 `updater.js` 分别注册 `window.QuilldoveEditor` 与 `window.QuilldoveUpdater`。
- **渲染**：`renderMarkdown(markdown)`（front matter、Markdown-It 配置/插件、HTML 清理、highlight.js、KaTeX、任务列表、Mermaid 预处理）；`renderReader()` 渲染标题区和正文并异步完成 Mermaid；阅读布局的标题、目录、搜索、进度条均在本地完成。
- **安全**：Markdown HTML 用 DOMPurify 清理；禁止在页面中加载远程图片（替换为离线占位卡片）、拦截非白名单链接；Mermaid 在本地渲染，原始代码块转义显示；`openRelativeDoc/Asset` 经过原生路径校验，不能越过已授权文件夹。
- **图片**：相对路径结合当前文档目录解析，通过 `Android.loadImageData(folderId, relativePath)` 取得 data URL；失败按原因显示占位；点击已显示图片打开灯箱。
- **搜索 / 目录**：DOM 文本节点包裹 `<mark class="md-search-hit">` 并滚动；目录从标题元素生成，滚动高亮当前条目。
- **桥接事件**：`window.__bridge.receive(json)` 处理 `document`、`error`、`folder`、`folderPicked`、`editDocument`、`saveResult`、`pickerCancelled`、`update`；另兼容直接带 settings/folders/recents 的 bootstrap 对象。
- **页面启动**：`DOMContentLoaded → Android.onPageReady()`（触发冷启动 Intent / 启动时自动检查更新）。在普通浏览器中没有原生 `Android` 对象，页面不会连接原生能力；自动测试由 `tests/smoke.mjs` 在页面加载前注入一个模拟的 `window.Android` 桥接。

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
| `getBootstrap(): String` | JSON：version、theme/settings、autoCheck、repo、folders、recents |
| `onPageReady()` | 页面初始化完毕，原生开始处理冷启动 Intent / 自动检查 |
| `saveSettings(json)` | 保存主题、自定义色、字号、字体（原生校验/规范化） |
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

Web → 原生异步事件统一格式 `{type, ...}`；`document` 的 `DocumentData` 含 `title/name/markdown/folderId/folderName/relativePath/pathLabel/source/key/uriString/fragment/size/modified/writable`。

### 2.5 视图切换与返回栈

- 顶层视图：`home`（书架/欢迎 + 最近 + 文件夹）、`folder`（某个已授权文件夹的文档列表）、`reader`（阅读）、`editor`（全屏编辑覆盖层）。桌面宽屏（>980px）固定侧栏，手机窄屏用抽屉。
- 顺序：`reader` 返回 → 来源文件夹（若从文件夹打开）或首页；`home` 返回 → JS 返回 `exit`，Activity 退出。
- 打开文档时重置阅读 scrollTop；有 `fragment` 时解析标题锚点；灯箱 / 目录 / 搜索 / 外观 / 更新等作为覆盖层，返回键优先关闭覆盖层；编辑器打开时返回键优先处理内部弹窗，再触发未保存确认。

## 3. 构建与打包

- 不用 Gradle：`scripts/build-apk.sh` 直接调用 Android SDK 的 `aapt2`、`d8`、`zipalign`、`apksigner` 与 JDK `javac`；`scripts/add_dex.py` 把 `classes.dex` 写入 APK zip；签名证书校验见 `UPDATING_AND_RELEASING.md`。
- `AndroidManifest.xml`：`minSdkVersion 26`、`targetSdkVersion 34`、`versionCode` / `versionName` 由构建参数注入（脚本根据 `VERSION` 计算）；包名 `io.github.oscolligraph.quilldove`；权限为 `INTERNET`、`ACCESS_NETWORK_STATE`（仅更新检查/下载）与 `REQUEST_INSTALL_PACKAGES`（安装应用内更新）；`usesCleartextTraffic="false"`、`allowBackup="false"`；`UpdateFileProvider` 用 `android:exported="false"`、`grantUriPermissions="true"`；主 Activity `exported=true`、`launchMode="singleTask"`，带 `VIEW`（content markdown 等）和 `SEND`（text/plain）intent-filter。
- 资源：自适应图标 `mipmap-anydpi-v26` 与 `mipmap-anydpi-v33`（monochrome），manifest 中 `android:icon`/`roundIcon`；明暗主题资源仅用于启动窗口背景。
- 测试：`tests/smoke.mjs` 用 Node + Playwright-Core 驱动系统 Edge/Chrome，本地静态 HTTP 服务器加载仓库内 `app/src/main/assets/www`，注入模拟的 `window.Android` 与 `window.__bridge.receive`，覆盖首页 / 更新状态机 / 阅读 / 编辑 / 保存 / 主题 / 移动端布局。

## 4. 已知边界（2.0.0）

- 无云同步、无分享导出、无 PDF 导出；网页版只作为本地预览 / 自动测试目标，不是发布用途的 Chrome 扩展。
- 富文本编辑器是自研 `contenteditable` 方案，不是完整的块编辑引擎：公式编辑、脚注 / 复杂 HTML 需源码模式；不承诺所有 Markdown 往返逐字节无损。
- 应用内更新需要自己发布一个正式 GitHub Release 并附有同签名密钥构建的更高版本 APK；在不稳定网络或 GitHub 被限流时只会显示错误与重试。
- 真实设备未逐一验证；已通过 Android 15 x86_64 手机与平板模拟器上的安装、新建、保存、重开、编辑覆盖保存、主题、分享等原生冒烟验证。
- 应用的 `targetSdk 34`；未来的 Android 版本可能要求更新 targetSdk 与 edge-to-edge 行为适配。
