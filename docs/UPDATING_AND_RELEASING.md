# 更新与发版指南

这份文档说明 Quilldove 的版本号规则、APK 构建方式、签名密钥、GitHub Release 发布步骤，以及怎样验证“旧版本能收到并安装新版本”。

> 重要：应用内更新只信任 **同一个包名（`io.github.oscolligraph.quilldove`）+ 同一张签名证书 + 更高的 versionCode**。
> 2.0.0 的正式发布证书已生成，指纹见下文。后续发布必须继续用同一张证书；CI 自动构建出的 APK 使用临时测试证书，
> **不能**拿来替代正式发布包，否则老用户会收到安装失败（签名不一致）。

## 1. 版本号规则

- `VERSION` 文件、`app.js` 中的 `APP_VERSION`、`UpdateManager` 的默认值都保持同一个 `x.y.z`（当前为 `2.0.0`）。
- 构建脚本用 `versionCode = major × 10000 + minor × 100 + patch`。因此 `2.0.0 → 20000`、`2.0.1 → 20001`、`2.1.0 → 20100`、`3.0.0 → 30000`，后续版本自然比旧版本大。
- GitHub Release 的标签建议用 `v2.0.0` 这种形式；`UpdateManager.normalizeVersion()` 会去掉开头的 `v`，也接受 `2.0.0` 这种纯版本标签。
- 仓库必须至少有 **1 个正式 Release**，更新检查才工作。`/releases/latest` 会忽略 draft 和 prerelease，所以“最新正式版”应当是 Published 状态、不是 Pre-release。建议一次只保留一个最新正式 Release。
- 更新检查只比较版本号，不会因为你是 2.0.0 而提示 2.0.0；发布 2.0.1 之后才应当看到新版本。

同步修改的位置（可搜索旧版本号核对）：

1. [`VERSION`](../VERSION)
2. `app/src/main/assets/www/js/app.js` 顶部 `APP_VERSION`
3. `UpdateManager.java` 中 `currentVersionName()` 的兜底字符串（仅异常时用到）
4. `CHANGELOG.md` 增加新版本条目；`release/` 下替换新 APK 与校验文件
5. 文档里的当前版本说明（保持历史版本段落准确即可）

## 2. 签名密钥与保管

2.0.0 的正式签名证书 SHA-256 指纹：

```
fbe1b1b7a979fcc00810183bf75a419d1792c095dcc4d40ae485d02c27828065
```

- 本次交付的发布密钥保存在原开发工作区的 `_mojian_work/keys/quilldove-release.p12`（PKCS#12，别名 `quilldove`，RSA 3072，有效期 10000 天，至 2054-05-11）。
  它位于开源仓库文件夹之外，**不会随仓库上传或克隆**（仓库 `.gitignore` 也排除了常见密钥文件）。如果你只是从 GitHub 克隆了仓库，请使用你自己的发布密钥；若你要维护已发布的 2.0.0，则需要从交付方取得这张私钥的安全备份。
- 原开发环境中的密码在同目录的 `keystore-pass.txt` 中（仅一行密码，无换行或带结尾换行均可）。**请立即把 `.p12` 和密码文件加密备份到隐私位置（密码管理器、离线加密盘）**；
  一旦丢失，现有 2.0.0 用户就无法再接收应用内更新（只能卸载重装新签名版本）。
- 不要把 keystore、密码、`keys/` 放进 GitHub、Release 资产或网盘公开链接；不要为了“方便”改回公开测试签名。
- 如果想在 CI 里构建正式包，把 keystore 转成 base64 存进 GitHub Actions Secrets，在 workflow 里恢复成临时文件并写入密码 Secret，跑 `scripts/build-apk.sh`；
  不要把密钥直接写进 YAML。仓库内的 `.github/workflows/android-build.yml` 目前故意只用一次性测试密钥，产物是 **CI 测试包**。

## 3. 本地构建 APK

### 前置环境

- Windows 下使用 Git Bash（脚本依赖 POSIX shell、`mktemp`/`tr`/`cp` 等工具）；Linux、macOS 也可直接运行。
- JDK 17，设置 `JAVA_HOME`。
- Android SDK：`platforms;android-35` 与 `build-tools;35.0.0`（提供 `aapt2`、`d8.jar`、`apksigner.jar`、`zipalign`），设置 `ANDROID_HOME`；
  可以用 Android Studio 的 SDK，也可以用命令行工具安装：

  ```bash
  sdkmanager "platforms;android-35" "build-tools;35.0.0"
  ```

- Python 3（只用标准库；无第三方包依赖）。
- 不需要 Gradle，也不需要构建时联网（`scripts/build-apk.sh` 用 `aapt2 + javac + d8 + zipalign + apksigner` 手动打包）。

### 构建命令

```bash
cd Quilldove开源发布包
chmod +x scripts/build-apk.sh
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
export PYTHON=python3

# 未签名调试包（输出 release/Quilldove-v2.0.0-unsigned.apk）
./scripts/build-apk.sh
```

正式签名：

```bash
export QUILLDOVE_KEYSTORE=/secure/path/quilldove-release.p12
export QUILLDOVE_KS_PASS_FILE=/secure/path/keystore-pass.txt   # 仅包含密码文本
export QUILLDOVE_KEY_ALIAS=quilldove                            # 默认就是 quilldove
./scripts/build-apk.sh
# 输出 release/Quilldove-v2.0.0.apk
```

说明：

- `QUILLDOVE_KEYSTORE` 不设置时不签名；设置了但文件不存在或密码错误，脚本会失败退出，不会悄悄产出未签名包。
- 脚本每次会先清理并重建 `BUILD_DIR`（默认 `.build-apk/`，已被 `.gitignore` 忽略），再执行 7 步：
  资源编译 → 链接资源/清单/资产 → `javac` → `d8` → 写入 `classes.dex`（`scripts/add_dex.py`）→ `zipalign -p` → `apksigner`。
- 若想构建不同版本，可临时 `VERSION=2.0.1 ./scripts/build-apk.sh`（`versionName` 与 `versionCode` 自动对应）；但正式发布前建议改 `VERSION` 文件并提交。
- 构建后自检：

  ```bash
  "$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose --print-certs release/Quilldove-v2.0.0.apk
  "$ANDROID_HOME/build-tools/35.0.0/aapt2" dump badging release/Quilldove-v2.0.0.apk | head
  ```

  应当看到 `Verifies`（v2/v3 为 true）、包名 `io.github.oscolligraph.quilldove`、`versionCode='20000' versionName='2.0.0'`、证书指纹与上一节一致。
- 构建日志里 `aapt2 link` 出现的 `WARNING: ... header mismatch` 是当前工具链输出的小警告，不影响产物；若退出码非 0 才需要处理。
- 新增 `.java` 文件脚本会自动纳入（递归收集 `app/src/main/java` 与生成的 `R.java`）；新增网页资源直接放在 `app/src/main/assets/www/`。

## 4. 发布 GitHub Release

假设仓库已按 [GITHUB_PUBLISH.md](GITHUB_PUBLISH.md) 推送到 `https://github.com/Oscolligraph/quilldove`：

1. 确认 `VERSION`、`CHANGELOG.md`、文档、`app/` 改动已提交并推送（发版提交不能带着未提交的源码改动）。
2. 用正式密钥按上面的步骤构建。把签名 APK 复制到仓库 `release/Quilldove-v<版本>.apk`，更新 `release/SHA256SUMS.txt` 和 `release/README.md`。
   校验：`sha256sum release/Quilldove-v2.0.0.apk`（Windows 可用 `Get-FileHash`）与 `release/SHA256SUMS.txt` 一致。
3. 提交 Release 资产文件，推送 tag：

   ```bash
   git tag -a v2.0.0 -m "Quilldove v2.0.0"
   git push origin main
   git push origin v2.0.0
   ```

4. 在 GitHub 仓库页面 **Releases → Draft a new release**：
   - Choose a tag：选刚推的 tag（或直接在这里新建同名 tag）；
   - Release title：`Quilldove v2.0.0`（可带中文短句）；
   - 描述正文：直接粘贴 `CHANGELOG.md` 里对应版本的 Markdown。更新面板会把它作为 Release Notes 渲染，最长显示 6000 个字符；
   - 附件：上传 `release/Quilldove-v2.0.0.apk`。**只保留一个最准确、正式签名的 `.apk` 资产**；不要上传多个 `.apk`。
     `UpdateManager` 会选取第一个文件名以 `.apk` 结尾、且文件名不含 `source` 的资产（按 GitHub 返回顺序）；
   - 不要把它勾成 pre-release 或 draft（至少在确认最新正式版是它之前）；最后点 **Publish release**。
5. 检查：浏览器打开 `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest` 能看到 `tag_name` 与 `assets` 中的 APK。
6. 验证 Actions 的 `Web UI smoke test` 通过；`Build APK (CI-signed test artifact)` 只表示代码能打包，**不要把它的 APK 当正式版发给用户**。

> 仓库所有权 / 名称变化的提醒：若 GitHub 用户名不是 `Oscolligraph` 或仓库不叫 `quilldove`，必须同步替换更新器中的仓库：
> 1) `UpdateManager.java` 的 `static final String REPO`；
> 2) `updater.js` 顶部的 `DEFAULT_REPO`；
> 3) `MainActivity.java` 的 `getBootstrap()` 中给 `repo` 的值；
> 4) 本文件和 `README.md`、Release 链接中的 `Oscolligraph/quilldove`。
> 改完后重新构建，因为旧包会把旧仓库地址写死。

## 5. 更新功能验收

本地自动测试（不需要 Android）会用模拟的原生更新事件验证 `app.js/updater.js` 的状态展示、按钮和文案：

```bash
cd tests
npm ci
npm test
```

真机/模拟器上的完整验收需要先有一个真实的更高版本 Release（例如 2.0.1）：

1. 在 Android 设备上安装正式 2.0.0（`release/Quilldove-v2.0.0.apk`）；打开一两个文件夹、保存一篇带图片的文档、修改主题色为自定义值。
2. 把 2.0.1 发到 GitHub Releases（同签名密钥、更高 versionCode、附件有且仅有一个 APK）。
3. 在 2.0.0 打开侧边栏 →「检查更新」：应先进入「正在检查更新…」，再显示「发现新版本 v2.0.1」、更新说明、大小与发布日期；首页入口应有小圆点提示。
4. 点「下载更新」观察进度，可测试取消；下载完成后点「安装更新」。首次需要到系统设置里允许 Quilldove「安装未知应用」，返回后再次点击。
5. 系统安装器出现并覆盖安装成功；启动后版本显示 2.0.1。确认：文档仍在原处、文件夹仍可读图、最近阅读与主题色未丢失。
6. 反向用例：对相同版本应显示「已是最新版本」；没有 Release 或未公开应提示“仓库还没有发布 Release，或仓库暂未公开”；破坏下载文件、换不同密钥签的 APK 应被拒绝（校验失败提示）。
7. 检查断网、GitHub API 403/429 限制等错误状态和重试按钮。

> 截至 2.0.0 打包，`Oscolligraph/quilldove` 尚未由维护者发布 Release，所以还没有做过真实 GitHub Release 下载安装验证；已经完成的是 Web 模拟更新流（19 项自动测试）与 Android 15 模拟器上的检查更新错误态原生测试。首次发布后请务必按上面步骤做一次端到端验收。

## 6. 回滚与已发布版本处理

- **不要降级**：更新器只接受更高版本；不支持从 2.0.1 自动回退到 2.0.0。
- 如果新版本有严重问题：尽快修复并发布一个版本号更高的补丁（例如 2.0.2），不要删除/覆盖已经发布的 2.0.1 资产或移动 tag。想阻止所有人更新，可把 2.0.1 Release 先改为 Pre-release / draft（已经下载 2.0.1 的用户不受影响）。
- 不要删除或重建已有 tag 来“重发同一个版本”；要重新发版就增加版本号。更换签名密钥等于放弃已有用户的应用内更新通道，只能在发版说明里让用户卸载重装。
- 用户手动回退到旧正式包时，因为 versionCode 更低，系统可能拒绝覆盖安装；需要卸载 2.0.1 再装 2.0.0（文稿在共享存储，不会被应用卸载删除，但授权/设置需重新配置）。

## 7. 当前发布状态（2.0.0）

- 可交付的正式签名 APK：工作区根目录 `Quilldove-v2.0.0.apk`，副本在 `release/Quilldove-v2.0.0.apk`。
- SHA-256 与大小见 [`release/SHA256SUMS.txt`](../release/SHA256SUMS.txt)；证书指纹见上一节。
- 仓库文件夹已包含完整源码、可运行测试、便携构建脚本、GitHub workflow、脚本、示例、截图和文档；未代替维护者操作 GitHub。
- 仓库更新地址预设为 `Oscolligraph/quilldove`；未发布 Release 前，应用显示“无 Release 或仓库未公开”的提示属于预期状态。
