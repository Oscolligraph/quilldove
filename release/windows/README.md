# Quilldove 2.4.0 · Windows 发行资产（本地候选，尚未发布）

本目录是 2.4.0 的本地发行暂存区。截至 2026-12-31，所有文件只存在于本机工作区，尚未推送到 GitHub，也没有创建或上传 GitHub Release。

## 资产

| 文件 | 用途 | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `Quilldove-Setup-2.4.0-win-x64.exe` | Windows 10 22H2 / 11 x64 安装版，当前用户安装，无需管理员权限 | 44,248,669 | `2a0c6c68623e96c44d0f5f2a1800daef708f2f5761a9a58ff14025ca04c57fd4` |
| `Quilldove-2.4.0-win-x64-portable.zip` | 便携版，解压后进入 `Quilldove-2.4.0-win-x64-portable` 运行 `Quilldove.exe`；数据在同级 `data\` | 55,880,414 | `91c0b3c1c12bac2d62bf8c4060fe4a90d300f744cdc1a1c64943be1c506607f3` |
| `Quilldove-Uninstaller-2.4.0-win-x64.exe` | Windows 独立配套卸载程序，仅用于安装版；便携版直接删除解压目录即可 | 49,199,037 | `abf631ddd53fd27f78ae4144cee4b2e28e2c2c18eb022d37f12bfe6adecc67be` |
| `Quilldove-Update.json` | Windows 应用内更新清单（schema 1），指向同 Release 的安装包 | 400 | `f555bb3898aeb0f072d3e13f9d90d31fc96125fe94d28d15c199f06e6b717852` |
| `../Quilldove-v2.4.0.apk` | Android 8.0+ APK，`versionCode 20400`，v2+v3 签名 | 7,843,292 | `f1cd33dba7ebf244ee8ffa9bba7ecf049a883e28ce9e8d7bfb1d5e23f1dcc444` |

安装包、便携 ZIP、独立卸载程序与 APK 是 GitHub Release 的二进制附件，不提交到 Git。清单、校验和与本说明随仓库提交。正式发布时把上述四个二进制附件与 `Quilldove-Update.json` 一并上传到同一个非预发布、非草稿的 `v2.4.0` Release，且 Android APK 必须存在，否则 Android 端更新器会跳过该 Release。不要单独发布仅含 Windows 包的 Release。

本版 Windows 主程序、安装器与独立卸载器统一使用由 Android 自适应图标矢量源重绘的图标：保留赤陶底色、左右书页的深浅差、书脊与右页书签镂空，仅将外轮廓适配为 Windows 圆角方形。图标资源 `desktop\src\Quilldove.Desktop\Assets\quilldove.ico` 包含 16–256 px 共 9 个尺寸，由 `desktop\tools\build-icon.ps1` 生成；预览见 `docs/screenshots/windows-icon.png`。

Windows 更新器只读取所列 Release 的 `Quilldove-Update.json`，只允许从该 Release 的 HTTPS 附件地址下载其指定的安装包，并在下载后核对清单中的大小与 SHA-256。安装由用户在界面中确认后启动，不做静默安装；便携版只提示有更新，不自动替换自身。

独立卸载程序面向已安装的 Quilldove：它只读取 Quilldove 自己的 Inno 卸载注册项，校验安装位置与其中的 `unins000.exe`，展示版本、安装范围和路径，确认后调用该安装的卸载器。安装版默认是当前用户安装，运行卸载程序不需要管理员权限；若存在所有用户的安装，会通过 UAC 请求提权。`--silent` 供自动化调用：退出码 0 表示卸载成功，2 表示未检测到安装，3 表示卸载失败，4 表示检测到多份安装需交互选择，1 表示参数或启动错误。卸载只移除安装目录与卸载注册项，**不删除** `%APPDATA%\Quilldove` 与 `%LOCALAPPDATA%\Quilldove` 中的个人资料、设置、最近阅读、WebView2 数据或更新缓存，也不删除你的文档。便携版没有安装注册项，直接删除解压目录即可。

## 校验

在 PowerShell 中（先进入本目录）：

```powershell
Get-FileHash .\Quilldove-Setup-2.4.0-win-x64.exe -Algorithm SHA256
Get-FileHash .\Quilldove-2.4.0-win-x64-portable.zip -Algorithm SHA256
Get-FileHash .\Quilldove-Uninstaller-2.4.0-win-x64.exe -Algorithm SHA256
Get-FileHash ..\Quilldove-v2.4.0.apk -Algorithm SHA256
```

Git Bash 或 Linux 可用 `sha256sum -c SHA256SUMS.txt`。

## 构建与验证（2026-12-31）

Windows 资产由仓库内的 `desktop\build.ps1 -Portable` 生成（.NET SDK 10.0.202，自包含 `win-x64`，Inno Setup 6.7.4）。图标重绘后，本目录的三件套与清单已于 2026-12-31 重新构建并替换；安装版、便携版与独立卸载器均使用新的多尺寸图标，旧候选文件作废。安装版为当前用户安装（`PrivilegesRequired=lowest`），不写入系统级目录或机器级注册表；同哈希的新安装包已静默安装到测试目录，提取图标与标题栏核对为新图标，并完成启动、版本检查及独立卸载器静默卸载。新便携 ZIP 重新解压后启动成功，版本为 2.4.0，`portable.flag` 使数据目录落在程序旁 `data\`。独立卸载程序由同一脚本构建为自包含 win-x64 单文件，保留 150% DPI 确认窗口与数据保留验证结果（见下）。

两端均未代码签名。Windows 10 22H2 为声明的最低系统，未在独立 Windows 10 机器上实测；仅在本机 Windows 11 x64（build 26300）验证。受控本地更新夹具已验证发现、大小/哈希校验、下载、用户确认安装与退出，真实公开发布版本的升级安装尚未验证。详见 `../../desktop/README.md` 与 `../../CHANGELOG.md`。

## 安装版行为

- 安装到当前用户目录，卸载项位于 HKCU；安装器与程序不请求提权。
- 设置、书库、最近文档位于 `%APPDATA%\Quilldove`；WebView2 数据、日志与下载的更新位于 `%LOCALAPPDATA%\Quilldove`。
- 安装版可通过开始菜单 / Windows“已安装的应用”或本目录的独立卸载程序卸载；独立卸载程序保留用户数据，不删除文档。
- 如需彻底清理残留本地数据，请在卸载后手动删除 `%APPDATA%\Quilldove` 和 `%LOCALAPPDATA%\Quilldove`；删除前请确认其中没有需要的本地资料。
