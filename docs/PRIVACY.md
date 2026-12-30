# 隐私说明

适用版本：Quilldove 2.4.0（Android 包名 `io.github.oscolligraph.quilldove`；Windows 桌面应用 `Quilldove.exe`）
最后更新：2026-12-30

Quilldove 是本地优先的离线 Markdown 阅读 / 编辑工具。**我们不运营服务器，不收集、不上传、不出售你的文档或个人信息。**

## 1. 应用会处理哪些数据，存在哪里

| 数据 | 用途 | 存放位置 | 是否离开设备 |
| --- | --- | --- | --- |
| 你打开 / 新建的 Markdown 文本与正文引用的本地图片 | 阅读、编辑、保存由你选择的文件 | 你通过系统文件选择器指定并在保存时选择的位置（共享存储、下载目录、自建文件夹等） | 否 |
| 文件夹的显示名、文档相对路径、数量、大小、修改时间 | 书架与文件夹列表 | 应用私有数据（SharedPreferences） | 否 |
| 最近阅读：标题、文件名、来源、路径摘要、文件夹名 / 相对路径、大小、修改时间、打开时间 | 显示“最近阅读” | 应用私有数据（SharedPreferences，最多 20 条） | 否 |
| 设置：浅色 / 深色 / 跟随系统、主题色、字号、字体、界面语言、启动时自动检查更新开关 | 保存外观、界面语言和行为偏好 | 应用私有数据（SharedPreferences） | 否 |
| 更新检查得到的版本号与 Release 信息 | 显示更新说明和可用版本 | 应用进程内存 | 仅由 GitHub API 请求直接返回；不上传任何本地数据 |
| 已下载的更新 APK（含临时文件） | 校验并交给 Android 系统安装器 | 应用缓存目录（私有） | 否（除非你主动交给系统安装器） |
| 导出 PNG 长图时的排版快照：文档标题、正文、图表源码与外观选项 | 在隔离的本地导出页重新排版为长图 | 应用进程内存 | 否 |
| 导出时的临时 PNG 与编码缓冲 | 生成一张或多张 PNG 后写入系统相册或交给你另存 | 应用缓存目录（私有）中的本次临时分页文件；缓冲仅在内存 | 否（Android 10+ 仅写入本机相册；Android 8/9 仅在你选择保存位置后写入） |
| 导出 Word / PDF 时的排版快照：文档标题、正文、图表源码、已解析的本地图片与字体度量结果 | 在隔离的本地文档导出页生成 DOCX / PDF；Mermaid 仅在内存中渲染为临时图片、公式在本地转换为 OMML | 应用进程内存 | 否 |
| 导出时的临时 DOCX / PDF 与分块数据 | 生成完整文件并校验后，写入 `Download/Quilldove` 或交给你另存；取消、切后台、旋转或失败时清理 | 应用缓存目录（私有）中的本次临时文件；分块数据仅在内存与私有缓存间流式传递 | 否（Android 10+ 仅写入本机 `Download/Quilldove`；Android 8/9 仅在你选择保存位置后写入） |

另外，应用没有账号体系，不请求邮箱、手机号、通讯录、位置、相机、麦克风、设备标识符或广告 ID；不接入统计 / 埋点 / 崩溃上报 / 广告 SDK。
应用在 `AndroidManifest.xml` 中设置 `allowBackup="false"`，不会把应用私有的设置、最近阅读列表交给 Android 云备份。

## 2. 网络请求

Quilldove 只在以下情况访问网络，且全部由原生 Java 代码发起（WebView 自身禁止网络加载）：

1. 你在「检查更新」面板中点击检查 / 重新检查；
2. 你开启了「启动时自动检查更新」，应用冷启动时请求一次版本信息；
3. 你点击「下载更新」后下载 GitHub Release 中附带的 APK。

请求目标：

- `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest`（最新正式 Release 版本信息、更新说明、附件大小与 HTTPS 下载地址）；
- GitHub Release 附件提供的 `https://...` APK 下载地址（经过 HTTPS 校验，仅允许 HTTPS）。
- 面板里的「发布页」链接只会在浏览器中打开；应用不会在 WebView 内访问它。

这些请求可能让 GitHub（及其 CDN 提供商）获得你的 IP 地址、连接时间、User-Agent（`Quilldove/<版本号>`）等普通网络日志信息，其处理适用 [GitHub 隐私声明](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement)。请求**不包含**你的文档内容、文件名、目录、主题设置或任何账号标识。若不希望应用发起启动检查，可在更新面板关闭「启动时自动检查更新」；关闭后仅在主动点击检查时联网。

## 3. 权限与用途

| 权限 / 机制 | 用途 |
| --- | --- |
| `INTERNET` | 检查更新、下载新版 APK |
| `ACCESS_NETWORK_STATE` | 与 `INTERNET` 一同声明，为更新下载流程的网络状态判断预留；当前版本不通过它收集任何设备或位置信息 |
| `REQUEST_INSTALL_PACKAGES` | 用户确认下载更新后，调起系统安装器安装新版 APK；需要用户在系统设置中允许“安装未知应用” |
| Storage Access Framework（系统文件 / 文件夹选择器） | 只访问你主动选择的文件或文件夹；应用不声明大范围外部存储权限 |
| 系统 MediaStore（仅 Android 10 及以上） | 通过 `ContentResolver` 将导出的 PNG 写入本机相册 `Pictures/Quilldove`，将 Word / PDF 写入本机 `Download/Quilldove`；不申请存储权限，也不读取其他文件 |

Quilldove 不申请 `READ_EXTERNAL_STORAGE`、`WRITE_EXTERNAL_STORAGE`、`MANAGE_EXTERNAL_STORAGE`（所有文件访问）、相机、位置、通讯录等权限。
Android 8/9 的导出仍回退到系统保存位置选择器（SAF）；Android 10 及以上的 PNG 多张与 Word / PDF 通过 MediaStore 直接写入对应目录，不需要存储权限。
你授予的文件夹授权可以随时在系统设置中撤销，或在应用内删除文件夹条目（只撤销应用内的授权记录，不删除文件）。

## 4. 第三方组件

应用的 Markdown 渲染、公式、图表、编辑与字体均在本地运行，组件源码 / 资源随 APK 分发，不通过 CDN 加载：
markdown-it 及插件、highlight.js、KaTeX、Mermaid、DOMPurify、Noto Serif SC、JetBrains Mono 等。
它们不会独立收集或上传数据。详见 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 与各项目的许可证。
更新下载直接连接 GitHub，不经过任何由我们控制的中间服务器，也没有第三方广告或分析服务。

## 5. 数据保留与删除

- **删除应用内记录**：「清空记录」只清空最近阅读；删除文件夹条目只移除应用内书架记录与授权；两者均不删除你的文件。
- **Android 卸载应用 / 清除应用数据**：会删除应用私有设置、最近阅读、文件夹授权、更新缓存与导出临时文件；**不会删除**你保存在设备共享存储中的 Markdown、图片与你已保存的 PNG 长图、Word / PDF 文档。文稿与导出文件由你自行备份和管理。Windows 安装版的卸载行为见第 7 节：保留本地设置与资料目录，不会删除文稿。
- **拒绝保存 / 放弃更改**：未保存的草稿仅存在内存，不会被上传；应用进程结束后即消失。
- **已下载更新包**：安装成功或下次检查到新版本时会清理缓存；卸载应用时随应用私有数据删除。
- **导出长图**：生成中取消、切到后台、旋转重建或关闭应用会取消本次导出并清理私有缓存中的临时 PNG；保存成功或保存对话框取消后也会删除临时文件。
  Android 10+ 写入相册的图片归入本机相册 `Pictures/Quilldove`；若写入阶段被取消，应用会删除本次已插入的图片，不留下半成品。
  你已保存到相册或系统保存选择器指定位置的 PNG 会一直保留，直到你在系统图库 / 文件管理器中自行删除。
- **导出 Word / PDF**：生成、校验与保存期间，取消、切到后台、旋转重建或关闭应用会取消本次导出并清理私有缓存中的临时 DOCX / PDF；保存失败时不会留下未完成的文件，原 Markdown 不会被修改。
  Android 10+ 的成功结果写入本机 `Download/Quilldove`（重名自动编号），Android 8/9 写入你通过系统保存选择器指定的位置；你已保存的文档会一直保留，直到你在文件管理器中自行删除。
- 我们本身不持有你的任何数据副本，因此也不存在向我方申请导出或删除个人数据的流程。若你的文稿位于云盘同步目录，其同步行为由对应云盘 / 文件提供方按其隐私政策处理，与 Quilldove 无关。

## 6. 安全

- 所有本地网页内容由 APK 内置资源加载，禁止网页层发起网络请求；仅受控的原生桥接能把本地文件转换为文本 / 图片数据。
- 长图导出与 Word / PDF 导出都使用独立的本地导出页；原生层拦截其网络请求与导航，只放行导出资产、受控的 data/blob 资源与最终 PNG / DOCX / PDF 的保存流程（文档导出页通过受控桥接回传文档标签、分块与完成状态）。导出不会上传文档，也不新增权限。
- 更新 APK 只接受 HTTPS，校验包名、比当前更高的版本号、且签名证书与当前安装应用一致，才交给系统安装器；不安装其他应用或不同签名的包。
- Markdown 中的 HTML 在显示前经 DOMPurify 清理；远程图片不加载，只显示离线占位说明。
- 请注意：任何本地文件都可能因设备被他人使用、恶意软件或系统备份而暴露；建议为设备设置锁屏，妥善保管私人文稿与发布签名密钥。

## 7. Windows 桌面版补充（2.4.0）

- 桌面版是 .NET 10 WinForms + WebView2 的本地应用，不提供账号、云同步、统计或广告。安装版在 `%APPDATA%\Quilldove` 保存设置、最近记录、文件夹库与本地昵称 / 头像；
  WebView2 用户数据在 `%LOCALAPPDATA%\Quilldove\WebView2`，更新临时文件在 `%LOCALAPPDATA%\Quilldove\updates`，日志在 `%LOCALAPPDATA%\Quilldove\logs`。
  便携版把上述数据放在程序旁 `data\`（`settings.json`、`library.json`、`window.json`、头像裁切后的本地图片等）。
- 文档、图片与导出文件只写入用户通过系统选择器选择的位置，或 Windows 默认导出目录 `图片\Quilldove`、`文档\Quilldove`。PNG 长图切片、DOCX 分块、PDF 打印与 Mermaid 临时渲染均在本地进程内完成，不上传内容。
- 网络只在检查 / 下载更新时由原生代码访问 `api.github.com` 与同一 GitHub Release 的 HTTPS 附件；桌面 WebView2 只加载虚拟 HTTPS 源 `https://quilldove.local/` 内的本地页面，
  外部链接交给系统默认浏览器，远程脚本 / 样式 / 图片 / 字体不加载。更新清单、外层安装套件 ZIP 与内层 Setup 会校验版本、大小、SHA-256 与 Release 资产归属；当前安装包未做商业代码签名。
- 应用不读取与任务无关的个人文件、浏览器凭据、注册表密钥或系统管理员权限；不需要管理员权限，卸载注册项只写入当前用户 HKCU。
- 随安装套件 ZIP 提供的独立卸载程序 `Quilldove-Uninstaller-2.4.0-win-x64.exe` 只读取 Quilldove 自己的 Inno 卸载注册项（HKCU，或在检测所有用户安装时读取 HKLM）并检查对应安装目录内的卸载器文件，不读取、上传或删除文档与个人资料。它调用安装版自带的 Inno 卸载器移除程序目录与卸载注册项；`%APPDATA%\Quilldove`、`%LOCALAPPDATA%\Quilldove` 中的设置、昵称头像、最近阅读、WebView2 数据、日志与更新缓存均保留，需由你在卸载后手动删除。所有用户安装的卸载会按 Windows 标准通过 UAC 请求管理员权限；当前用户安装不需要提权。便携版不含安装注册项，直接删除解压目录即可；若曾运行，其 `data\` 也会保留，请自行一并删除。

## 8. 联系方式与变更

如对本隐私说明有疑问，请通过仓库 Issues（`https://github.com/Oscolligraph/quilldove/issues`）联系维护者；不要在公开 Issue 里粘贴私人文稿或敏感信息。
如果未来版本新增网络功能（例如云同步）或改变数据处理方式，我们会更新本说明并在 [CHANGELOG.md](../CHANGELOG.md) 中注明。当前 2.4.0 不包含任何云同步或远程分析功能；长图、Word 与 PDF 导出全程离线。
