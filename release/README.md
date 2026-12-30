# 版本校验信息

## Quilldove v2.4.0（本地发行候选，尚未发布至 GitHub）

- 状态：代码、安装包、独立卸载程序与清单已在本机就绪；**尚未推送、打标签或创建 GitHub Release**。公开最新版仍是 v2.3.1。
- Android APK：`Quilldove-v2.4.0.apk`，7,843,292 字节，SHA-256 `f1cd33dba7ebf244ee8ffa9bba7ecf049a883e28ce9e8d7bfb1d5e23f1dcc444`；`versionName 2.4.0`、`versionCode 20400`；v2+v3 签名，证书指纹与 2.3.1 相同。
- Windows 安装版：`windows/Quilldove-Setup-2.4.0-win-x64.exe`，44,140,705 字节，SHA-256 `e2da94b6cc0932f82ea7915f10621ae5654880d30b2f6c20897f428ae20bafd0`；当前用户安装，无需管理员权限，未签名。
- Windows 便携版：`windows/Quilldove-2.4.0-win-x64-portable.zip`，55,793,172 字节，SHA-256 `777699535a9ebd65facb327ab2de91900e9fcb72f7cea0a9af293a6ce3523a77`；解压后进入 `Quilldove-2.4.0-win-x64-portable` 文件夹运行，数据在同级 `data\`。
- Windows 独立卸载程序：`windows/Quilldove-Uninstaller-2.4.0-win-x64.exe`，49,111,869 字节，SHA-256 `f20f5da5b5ee485bdf5025bfbdb26824eb23d7cfdb17c8515459ff1908edd29b`；配合安装版使用，可定位并确认卸载已安装的 Quilldove，保留用户资料与文档；便携版直接删除解压目录即可；未签名。
- Windows 更新清单：`windows/Quilldove-Update.json`（schema 1）；指向同 Release 的安装包并声明大小与 SHA-256。资产说明见 [windows/README.md](windows/README.md)。
- 完整校验清单见 [`SHA256SUMS.txt`](SHA256SUMS.txt)（保留 v2.3.1 的原有哈希，并加入 2.4.0 APK 与 Windows 资产）。
- 发布说明：见 [../CHANGELOG.md](../CHANGELOG.md) 的 v2.4.0 条目；更新校验兼容性与已知边界见 [../desktop/README.md](../desktop/README.md)。

正式发布 2.4.0 时，把 APK、Windows 安装版、便携 ZIP、独立卸载程序与 `Quilldove-Update.json` 上传到同一个公开的非预发布 Release。Android 加固版更新器只考虑带有 APK 附件的正式 Release，两平台版本须一起发布，不能只上传 Windows 资产。

## Quilldove v2.3.1

- 文件：`Quilldove-v2.3.1.apk`
- 大小：7,830,859 字节（约 7.47 MiB）
- SHA-256：`e1f40a79d98f75362319936d3884a50dd0dbb1b6157234b9bd91d665319363c6`
- 系统要求：Android 8.0（API 26）及以上；手机 / 平板通用
- 版本：versionName `2.3.1`、versionCode `20301`
- 包名：`io.github.oscolligraph.quilldove`
- 签名：APK Signature Scheme v2 + v3；发布证书 SHA-256 指纹 `fbe1b1b7a979fcc00810183bf75a419d1792c095dcc4d40ae485d02c27828065`

正式版 APK 与 Windows 二进制仅作为 GitHub Releases 的二进制附件分发，不提交到 Git 仓库。校验清单同时保留 v2.3.1 与 v2.4.0 的记录；把下载的对应版本文件放到本目录及 `windows/` 后，可在 Git Bash / Linux 中执行（未下载的文件会提示缺失，不影响已存在文件的核对）：

```bash
sha256sum -c SHA256SUMS.txt
```

Windows PowerShell：

```powershell
(Get-FileHash .\Quilldove-v2.3.1.apk -Algorithm SHA256).Hash
```

上述信息对应使用正式发布密钥签名的 v2.3.1 正式发布构建（已发布到 GitHub Release）。改动源码或重新构建都会改变 APK 的哈希。

- 安装与使用：[../docs/USER_GUIDE.md](../docs/USER_GUIDE.md)
- 从 2.3.0 / 2.2.0 / 2.1.0 / 2.0.0 升级：沿用同一把发布签名密钥，可直接在应用内下载安装并保留本地文档、设置与文件夹授权。
- 本版更新：见 [../CHANGELOG.md](../CHANGELOG.md) 的 v2.3.1 条目（简体中文 / English 界面语言，立即切换并持久保存）。
- 从 1.x 升级须知：见 [../CHANGELOG.md](../CHANGELOG.md) 与用户指南；2.0.0 的签名与旧版“墨笺 1.0.0”不同，需要卸载旧版后重新安装一次。
