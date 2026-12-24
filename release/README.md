# 发布包

## Quilldove v2.0.0

- 文件：`Quilldove-v2.0.0.apk`
- 大小：7,686,256 字节（约 7.33 MiB）
- SHA-256：`bc781e6fbb3acfd5ef3273536fbb52d7dc11d4182ea6f2f18a61fbc8e19c627d`
- 系统要求：Android 8.0（API 26）及以上；手机 / 平板通用
- 版本：versionName `2.0.0`、versionCode `20000`
- 包名：`io.github.oscolligraph.quilldove`
- 签名：APK Signature Scheme v2 + v3；发布证书 SHA-256 指纹 `fbe1b1b7a979fcc00810183bf75a419d1792c095dcc4d40ae485d02c27828065`

校验（在当前目录执行）：

```bash
sha256sum -c SHA256SUMS.txt
```

Windows PowerShell：

```powershell
(Get-FileHash .\Quilldove-v2.0.0.apk -Algorithm SHA256).Hash
```

这个 APK 是用正式发布密钥签好的 2.0.0 构建，与工作区根目录的 `Quilldove-v2.0.0.apk` 相同。改动源码或重新构建会改变 APK 的哈希；如果重新构建了同版本包，请同步更新 `SHA256SUMS.txt` 并确认仍用同一张发布证书签名。

- 安装与使用：[../docs/USER_GUIDE.md](../docs/USER_GUIDE.md)
- 从 1.x 升级须知：见 [../CHANGELOG.md](../CHANGELOG.md) 与用户指南；2.0.0 的签名与旧版“墨笺 1.0.0”不同，需要卸载旧版后重新安装一次。
- 发布这个 APK 时请把它附到 GitHub Release 的二进制资产中（每个 Release 只附一个 `.apk`），步骤见 [../docs/UPDATING_AND_RELEASING.md](../docs/UPDATING_AND_RELEASING.md)。
