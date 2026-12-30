# Quilldove 2.4.0 · Windows 发行资产（更新版本地资产，待替换线上附件）

本目录是 2.4.0 的更新版 Windows 发行资产。截至 2026-12-31 00:55（Asia/Shanghai），GitHub Release v2.4.0 已公开，但线上还是 2026-12-30 的旧 Windows 构建：两个同名旧 ZIP 与 APK，且缺少独立的 `Quilldove-Update.json`。本目录中的两个 ZIP 与独立清单是配合 schema 2 更新器重建的更新版，尚未推送或上传；需要替换线上两个同名 ZIP，并补传清单，APK 可沿用原附件（哈希未变）。

## 目录与附件

自 2026-12-31 起，Windows 附件使用以下目录形式，并由 `desktop\build.ps1 -Portable` 生成到 `desktop\out\release`：

```text
release/
├── Quilldove-v2.4.0.apk
└── windows/
    ├── Quilldove-Update.json
    ├── README.md
    ├── SHA256SUMS.txt
    └── Quilldove-windows-v2.4.0/
        ├── Quilldove-windows-setup-v2.4.0.zip
        └── Quilldove-2.4.0-win-x64-portable.zip
```

| 本地文件 | 用途 | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `Quilldove-windows-v2.4.0/Quilldove-windows-setup-v2.4.0.zip` | Windows 安装包套件，ZIP 内根目录为 `Quilldove-windows-setup-v2.4.0/`，含 Setup 安装器、独立 Quilldove-Uninstaller 与清单（schema 1）；解压后运行 `Quilldove-Setup-2.4.0-win-x64.exe` | 87,269,379 | `420b009aba82130c8048052c11a9748aaa5a2af3b231f83cff4abb2f6ec73105` |
| `Quilldove-windows-v2.4.0/Quilldove-2.4.0-win-x64-portable.zip` | 便携版；解压后进入单层目录 `Quilldove-2.4.0-win-x64-portable` 运行 `Quilldove.exe`，数据在同级 `data\`，不含卸载器 | 55,882,116 | `9aaebfeff1df9914a5b2a1387b506a5b32a7dbba15027d68ef664867e7177ec8` |
| `Quilldove-Update.json` | Windows 应用内更新清单（schema 2），指向同 Release 的 setup ZIP，并声明外层 ZIP 与内层 Setup 的大小/SHA-256 | 752 | `7fda33e90efce2d17bdf1b37f60f10d06d1a242aa98e52ae7cce3831834a6520` |
| `../Quilldove-v2.4.0.apk` | Android 8.0+ APK，`versionCode 20400`，v2+v3 签名 | 7,843,292 | `f1cd33dba7ebf244ee8ffa9bba7ecf049a883e28ce9e8d7bfb1d5e23f1dcc444` |

GitHub Release 的附件是平铺的。请把下面 **4 个附件** 放入同一个公开、非草稿、非预发布的 `v2.4.0` Release：APK 可沿用已有附件，两个 ZIP 覆盖/替换线上同名旧附件，`Quilldove-Update.json` 为新增附件。

1. `Quilldove-windows-v2.4.0/Quilldove-windows-setup-v2.4.0.zip`（GitHub 附件名为 `Quilldove-windows-setup-v2.4.0.zip`）
2. `Quilldove-windows-v2.4.0/Quilldove-2.4.0-win-x64-portable.zip`（GitHub 附件名为 `Quilldove-2.4.0-win-x64-portable.zip`）
3. `Quilldove-Update.json`（必须作为单独附件上传，不能只放在 setup ZIP 内）
4. `../Quilldove-v2.4.0.apk`（GitHub 附件名为 `Quilldove-v2.4.0.apk`）

本地 `Quilldove-windows-v2.4.0/` 目录用于整理上传源文件，**不是** GitHub Release 里的目录结构。Android APK 必须存在，否则 Android 端更新器会跳过该 Release；不要单独发布仅含 Windows 包的 Release。

安装包 ZIP、便携 ZIP 与 APK 是二进制附件，不提交到 Git；清单、校验和、构建脚本与说明随仓库提交。

本版 Windows 主程序、安装器与独立卸载器统一使用由 Android 自适应图标矢量源重绘的图标：保留赤陶底色、左右书页的深浅差、书脊与右页书签镂空，仅将外轮廓适配为 Windows 圆角方形。图标资源 `desktop\src\Quilldove.Desktop\Assets\quilldove.ico` 包含 16–256 px 共 9 个尺寸，由 `desktop\tools\build-icon.ps1` 生成；README 已移除大图标预览。

## 更新与卸载

- Windows 应用内更新器读取同一 Release 的 `Quilldove-Update.json`。当前格式为 **schema 2**：清单指定 setup ZIP 的名称、外层大小与 SHA-256，以及其中 Setup 入口路径、入口大小与 SHA-256；更新器只允许从同一 Release 的 HTTPS 附件地址下载，核对压缩包后只解出该 Setup 入口并再次核对哈希，最后由用户确认后启动安装，不做静默安装。旧格式 **schema 1**（直接指向 `.exe`）仍向后兼容，以便读取历史版本清单。
- 便携版只提示有更新，不自动替换自身；更新安装包请解压新便携 ZIP 后手动替换程序文件（保留自己的 `data\`）。便携版没有安装注册项，删除解压目录即可。
- 安装版默认当前用户安装，无需管理员权限，安装器与程序不请求提权。设置、书库、最近文档位于 `%APPDATA%\Quilldove`；WebView2 数据、日志与下载的更新位于 `%LOCALAPPDATA%\Quilldove`。
- 独立卸载程序位于 setup ZIP 内，面向已安装的 Quilldove。它只读取 Quilldove 自己的 Inno 卸载注册项，校验安装位置与其中的 `unins000.exe`，展示版本、安装范围和路径，确认后调用该安装的卸载器。`--silent` 供自动化调用：退出码 0 表示卸载成功，2 表示未检测到安装，3 表示卸载失败，4 表示检测到多份安装需交互选择，1 表示参数或启动错误。多副本并存时它不会自动选择，也不会误删安装。
- 卸载只移除安装目录与卸载注册项，**不删除** `%APPDATA%\Quilldove` 与 `%LOCALAPPDATA%\Quilldove` 中的个人资料、设置、最近阅读、WebView2 数据或更新缓存，也不删除你的文档。如需彻底清理本地数据，请在卸载后确认其中没有需要的资料，再手动删除这两个目录。

## 校验

在 PowerShell 中（先进入本目录）：

```powershell
Get-FileHash .\Quilldove-windows-v2.4.0\Quilldove-windows-setup-v2.4.0.zip -Algorithm SHA256
Get-FileHash .\Quilldove-windows-v2.4.0\Quilldove-2.4.0-win-x64-portable.zip -Algorithm SHA256
Get-FileHash .\Quilldove-Update.json -Algorithm SHA256
Get-FileHash ..\Quilldove-v2.4.0.apk -Algorithm SHA256
```

Git Bash 或 Linux 在本目录执行 `sha256sum -c SHA256SUMS.txt`（`SHA256SUMS.txt` 中的相对路径与本地目录布局一致；从 GitHub Release 单独下载的附件需要按上述目录放回后再核对）。

## 构建与验证（2026-12-31）

- `desktop\build.ps1 -Portable` 使用 .NET SDK 10.0.202（自包含 `win-x64`）与 Inno Setup 6.7.4 生成安装包、独立卸载器、schema 1 内嵌清单、外层 schema 2 清单、setup ZIP 与便携 ZIP；多尺寸图标资源由 `desktop\tools\build-icon.ps1` 单独生成并已随代码提交。完整构建退出码 0；`desktop\test.ps1` 退出码 0，0 错误 1 个既有 MSB3277 警告，49 项测试全部通过。
- **受控本地更新验证**：使用 loopback GitHub-style 夹具（安装器版本为 9.9.9），测试版应用发现更新、显示更新说明、下载 setup ZIP、核对大小/SHA-256、解出并核对内层 Setup，用户点击“安装更新”后假安装器写入了标记；未设置假安装器标记环境变量的对照运行不写标记。schema 1 路径保留在更新服务中。真实公开发布版本的升级安装尚未验证。
- **发行包冒烟**：重新解压 setup ZIP 后静默安装到临时目录成功，安装版启动进入首页并显示 2.4.0；便携 ZIP 解压到单层目录后启动成功，`portable.flag` 使数据目录落在程序旁 `data\`。独立卸载器已通过单副本静默卸载（退出码 0）、无安装返回 2、非法参数返回 1，以及多副本并存时拒绝自动选择并返回 4；多副本测试中的临时副本由它自己的 `unins000.exe` 清理，没有触碰机器上已有的安装。150% DPI 确认窗口与数据保留行为沿用前一轮验证。
- 两端均未代码签名。Windows 10 22H2 为声明的最低系统，未在独立 Windows 10 机器上实测；仅在本机 Windows 11 x64（build 26300）验证。Android APK 带 v2+v3 签名且本版未重建。详见 `../../desktop/README.md` 与 `../../CHANGELOG.md`。
