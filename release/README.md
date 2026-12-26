# 版本校验信息

## Quilldove v2.3.1

- 文件：`Quilldove-v2.3.1.apk`
- 大小：7,830,859 字节（约 7.47 MiB）
- SHA-256：`e1f40a79d98f75362319936d3884a50dd0dbb1b6157234b9bd91d665319363c6`
- 系统要求：Android 8.0（API 26）及以上；手机 / 平板通用
- 版本：versionName `2.3.1`、versionCode `20301`
- 包名：`io.github.oscolligraph.quilldove`
- 签名：APK Signature Scheme v2 + v3；发布证书 SHA-256 指纹 `fbe1b1b7a979fcc00810183bf75a419d1792c095dcc4d40ae485d02c27828065`

正式版 APK 仅作为 GitHub Releases 的二进制附件分发，不提交到 Git 仓库。把下载的 `Quilldove-v2.3.1.apk` 放到本目录后，可执行：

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
