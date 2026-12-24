# 版本校验信息

## Quilldove v2.0.0

- 文件：`Quilldove-v2.0.0.apk`
- 大小：7,686,256 字节（约 7.33 MiB）
- SHA-256：`bc781e6fbb3acfd5ef3273536fbb52d7dc11d4182ea6f2f18a61fbc8e19c627d`
- 系统要求：Android 8.0（API 26）及以上；手机 / 平板通用
- 版本：versionName `2.0.0`、versionCode `20000`
- 包名：`io.github.oscolligraph.quilldove`
- 签名：APK Signature Scheme v2 + v3；发布证书 SHA-256 指纹 `fbe1b1b7a979fcc00810183bf75a419d1792c095dcc4d40ae485d02c27828065`

正式版 APK 仅作为 GitHub Releases 的二进制附件分发，不提交到 Git 仓库。把下载的 `Quilldove-v2.0.0.apk` 放到本目录后，可执行：

```bash
sha256sum -c SHA256SUMS.txt
```

Windows PowerShell：

```powershell
(Get-FileHash .\Quilldove-v2.0.0.apk -Algorithm SHA256).Hash
```

上述信息对应使用正式发布密钥签名的 2.0.0 构建。改动源码或重新构建都会改变 APK 的哈希。

- 安装与使用：[../docs/USER_GUIDE.md](../docs/USER_GUIDE.md)
- 从 1.x 升级须知：见 [../CHANGELOG.md](../CHANGELOG.md) 与用户指南；2.0.0 的签名与旧版“墨笺 1.0.0”不同，需要卸载旧版后重新安装一次。
