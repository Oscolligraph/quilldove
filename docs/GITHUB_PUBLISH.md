# Quilldove GitHub 发布操作手册

> 写给第一次使用 GitHub 的人：不用懂 Git，也不用改代码，照着做就能把 Quilldove 2.0.0 发布到 GitHub，让朋友直接下载 APK，并让应用里的「检查更新」可用。

## 完成后你会得到什么

- 一个公开的源码仓库：<https://github.com/Oscolligraph/quilldove>
- 一个正式 Release：`Quilldove v2.0.0`，附件里有可下载的签名 APK
- 一个可以直接发给朋友的下载页：<https://github.com/Oscolligraph/quilldove/releases/latest>
- Quilldove 的「检查更新」能访问到 GitHub Releases（发布 2.0.0 后，已安装的 2.0.0 会显示“已是最新版本”）

预计用时 15～30 分钟。跟着下面的清单一步步做即可，看到不需要打勾的选项保持默认。

---

## 开始前，先确认 3 件事

### 1. 你的 GitHub 用户名和仓库名

应用内的更新地址已经写好，必须与 GitHub 上的地址一致：

- GitHub 用户名：`Oscolligraph`
- 仓库名：`quilldove`
- 发布后的地址：`https://github.com/Oscolligraph/quilldove`

登录 GitHub，打开 <https://github.com/settings/profile> 可以查看你的 Username。

- **如果 Username 不是 `Oscolligraph`**：先不要上传，直接把你的正确用户名告诉我。更新地址需要改代码并重新打包，否则仓库虽然能打开，应用里的「检查更新」会一直找不到 Release。
- 如果 `Oscolligraph/quilldove` 这个仓库已经被别人占用，也要换一个新的仓库名（把你想用的名字告诉我）。

### 2. 把签名密钥另外备份好

发布用的签名密钥不在开源文件夹里，目前保存在本机工作区：

- 密钥文件：`E:\ds-harness-desktop\WorkSpace\Project_Text\_mojian_work\keys\quilldove-release.p12`
- 密码文件：`E:\ds-harness-desktop\WorkSpace\Project_Text\_mojian_work\keys\keystore-pass.txt`

请把这两个文件复制到**私密的离线位置**（例如只有你知道密码的加密 U 盘、密码管理器）。

- 不要上传到 GitHub，也不要放进网盘公开链接、聊天群或截图里。
- 以后发布 2.0.1、2.1.0 等更新时，必须继续使用这同一把密钥签名；如果丢了，已经安装 2.0.0 的用户就无法再收到应用内更新。

### 3. 认准要上传的文件夹

要在电脑上上传的是这个文件夹：

```text
E:\ds-harness-desktop\WorkSpace\Project_Text\Quilldove开源发布包
```

只上传这个文件夹里的内容。**不要上传整个 `Project_Text` 工作区**，也不要把 `_mojian_work`、旧版 `墨笺` 安装包或签名密钥上传上去。

这个文件夹里已经准备好了：

- `app/`、`scripts/`、`tests/`、`docs/`、`examples/`、`release/`、`README.md`、`LICENSE` 等全部开源内容
- 正式安装包 `release/Quilldove-v2.0.0.apk`（约 7.33 MB）
- `.github/` 工作流模板、Issue 模板等
- `.gitignore` 已自动排除密钥、缓存和测试产物

整个文件夹共约 195 个文件、19.7 MB。

---

## 选择一种上传路线

三条路线**选一条做到底**即可（不要先做 A 又在网页手动建同名仓库）。

| 路线 | 适合谁 | 需要安装什么 |
| --- | --- | --- |
| **A. GitHub Desktop（最推荐）** | 不想敲命令、想一次成功 | GitHub Desktop（免费图形软件） |
| B. Git 命令行 | 电脑已装 Git，愿意复制粘贴命令 | Git for Windows |
| C. 只在网页上传 | 实在不能装软件时的备选 | 只要浏览器，但操作较麻烦 |

---

## 路线 A：GitHub Desktop 图形化上传（推荐）

### A1. 安装并登录 GitHub Desktop

1. 打开 <https://desktop.github.com/download/>，下载 Windows 版并安装。
2. 启动 GitHub Desktop，点 **Sign in to GitHub.com**（或 **Sign in to GitHub**）。
3. 浏览器会打开 GitHub 授权页面，点 **Authorize desktop**，然后回到 GitHub Desktop。

### A2. 把 Quilldove 文件夹添加为本地仓库

1. 菜单栏点 **File → Add local repository…**。
2. 选择文件夹：`E:\ds-harness-desktop\WorkSpace\Project_Text\Quilldove开源发布包`。
3. 如果提示这个文件夹还不是 Git 仓库，点 **create a repository**（在这个文件夹里创建仓库）。
   - **Name**：保持默认即可（如果默认不是 `quilldove` 也没关系，仓库对外叫什么在下一步发布时设置）。
   - **Git ignore**：选 **None**（项目已经有 `.gitignore`）。
   - **License**：选 **None**（项目已经有 `LICENSE`）。
   - 如果看到 **Initialize with README** 之类的勾选项，不要勾。
   - 点 **Create repository**。
4. 回到主界面，点左侧的 **Changes**。应该能看到约 195 个待提交文件，路径里有 `app/`、`docs/`、`release/`、`README.md` 等。
   - 列表里**不应出现** `_mojian_work`、`keys/`、`*.p12`、`node_modules`。
   - 如果出现了这些，说明选错了文件夹；请回到 A2 第 2 步重新选择。

### A3. 在本地保存一次提交

1. 在左下角的 **Summary** 框里填写：`release: Quilldove v2.0.0`
2. 点 **Commit to main**。等它处理完，界面会提示已提交、没有待更改的文件。

这一步只是保存在你的电脑上，还没有上传。

### A4. 发布到 GitHub

1. 点窗口顶部的 **Publish repository**。
2. 在弹出的窗口里填写：
   - **Name**：`quilldove`（全小写，必须一致）
   - **Description**：可填 `本地优先的 Android Markdown 读写工具`，也可以留空
   - **Keep this code private**：**取消勾选**（保持公开；私有仓库会让应用内的更新检查无法读取）
   - **Organization**：选 **None**
3. 点 **Publish repository**，等待上传完成。
4. 点顶部提示里的 **View on GitHub**，或自己用浏览器打开：

   ```text
   https://github.com/Oscolligraph/quilldove
   ```

能看到排版好的 README、项目目录和右侧的 Releases 区域，就说明上传成功了。接着直接跳到下面的「**三、发布 v2.0.0 Release**」。

> 如果顶部按钮显示的是 **Push origin** 而不是 Publish repository：先到 **Repository → Repository settings → Remote** 看地址是否是 `https://github.com/Oscolligraph/quilldove.git`；不对就改成这个地址再点 Push origin。

---

## 路线 B：Git 命令行上传

适合已经安装 Git for Windows 的情况。

### B1. 先在 GitHub 网页创建空仓库

1. 登录 GitHub，点右上角 **+** → **New repository**。
2. 填写：
   - **Owner**：`Oscolligraph`
   - **Repository name**：`quilldove`
   - **Description**：可填 `本地优先的 Android Markdown 读写工具`
   - **Visibility**：**Public**
   - 下面的 **Add a README file**、**Add .gitignore**、**Choose a license** 全部**不要勾选**
3. 点 **Create repository**。

创建后会看到 “Quick setup” 页面，先不用管它。

### B2. 打开 Git Bash 并提交、推送

1. 如果没有 Git，打开 <https://git-scm.com/downloads/win> 下载安装 Git for Windows。
2. 在资源管理器打开 `Quilldove开源发布包` 文件夹，在地址栏输入 `cmd` 回车；或者从开始菜单打开 Git Bash 后进入文件夹：

   ```bash
   cd "/e/ds-harness-desktop/WorkSpace/Project_Text/Quilldove开源发布包"
   ```

   路径因电脑而异时，把文件夹拖进 Git Bash 窗口也能得到正确路径。
3. 在 Git Bash 里逐段复制执行下面的命令：

   ```bash
   git init -b main
   git add .
   git status --short
   ```

   `git status --short` 会列出一长串将要上传的文件（约 195 项）。确认里面是 `app/`、`docs/`、`README.md` 等项目文件，没有 `keys`、`*.p12`、`_mojian_work`、`node_modules`。

4. 如果这是你第一次使用 Git，需要先告诉 Git 提交者是谁（邮箱换成你的 GitHub 注册邮箱）：

   ```bash
   git config user.name "Oscolligraph"
   git config user.email "你的GitHub邮箱"
   ```

5. 提交并推送：

   ```bash
   git commit -m "release: Quilldove v2.0.0"
   git remote add origin https://github.com/Oscolligraph/quilldove.git
   git push -u origin main
   ```

6. 第一次推送时通常会弹出浏览器窗口让你登录 GitHub，点授权即可。如果窗口里要求输入用户名和密码，**密码不能填 GitHub 登录密码**，需要改用 personal access token，或者换回路线 A 用 GitHub Desktop。
7. 推送完成后，刷新 GitHub 仓库页面，确认文件都出现了。

---

## 路线 C：只在 GitHub 网页上传（备选，不推荐）

仓库有约 195 个文件（其中 100 多个是字体文件），还包含以点开头的隐藏目录 `.github`。网页上传比较费事，容易漏文件，只建议作为最后备选。

1. 按「路线 B1」在网页创建一个**空**的 `quilldove` 仓库。
2. 在空仓库页面点 **uploading an existing file**。
3. 在 Windows 资源管理器里打开 `Quilldove开源发布包` 文件夹，先按 `Ctrl + Shift + .`（或点“查看 → 显示 → 隐藏的项目”）把隐藏项目显示出来，确保能看到 `.github` 和 `.gitignore`。
4. 进入该文件夹，全选里面的**内容**（不是选中文件夹本身，不要再套一层 `Quilldove开源发布包`），拖进 GitHub 上传区。GitHub 网页一次最多通常只能上传 100 个文件；如果一次没传完，先提交第一批，再用 **Add file → Upload files** 分批补齐（例如先传 `app/`、`docs/`，再传 `fonts/`、根文件等），并保证子目录层级与原文件夹一致。
5. 页面底部填提交说明 `release: Quilldove v2.0.0`，点 **Commit changes**。
6. 刷新仓库首页，逐项确认存在：`app/`、`docs/`、`examples/`、`release/Quilldove-v2.0.0.apk`、`scripts/`、`tests/`、`.github/workflows/android-build.yml`、`README.md`、`LICENSE`。

---

## 三、发布 v2.0.0 Release（关键一步）

> 只上传代码还不够。**必须再发布一个正式的 GitHub Release，并把 APK 作为附件上传**，别人才能在你的发布页直接下载安装包，应用内的「检查更新」也才读得到版本信息。

### 第 1 步：打开发布页面

打开仓库页面 `https://github.com/Oscolligraph/quilldove`，在右侧栏找到 **Releases**，点 **Create a new release**（也可以直接打开 `https://github.com/Oscolligraph/quilldove/releases/new`）。

### 第 2 步：填写标签和标题

- **Choose a tag**：输入 `v2.0.0`，然后点下面的 **Create new tag: v2.0.0 on publish**。
- **Target**：选 `main`。
- **Release title**：`Quilldove v2.0.0`。
- **Describe this release**（描述）里粘贴下面这段即可（想写更长可从 `CHANGELOG.md` 的 `## v2.0.0` 段复制）：

```markdown
Quilldove v2.0.0 是首个正式版本：一款本地优先的 Android Markdown 读写工具。

### 新增
- 所见即所得 + Markdown 源码双模式编辑
- 新建、写回保存、另存为；文件夹授权与相对路径图片
- 应用内检查更新、下载与签名校验

### 阅读与外观
- Markdown 表格、任务清单、脚注、代码高亮、KaTeX 公式、Mermaid 图表
- 明暗主题、六套预设主题色与自定义主题色、字号与字体

### 兼容性
- 支持 Android 8.0 及以上，手机与平板共用安装包

SHA-256：bc781e6fbb3acfd5ef3273536fbb52d7dc11d4182ea6f2f18a61fbc8e19c627d
```

### 第 3 步：上传 APK 附件

1. 在页面下方找到附件区域，把下面这个文件拖进去，或点文字选择它：

   ```text
   E:\ds-harness-desktop\WorkSpace\Project_Text\Quilldove开源发布包\release\Quilldove-v2.0.0.apk
   ```

2. 等上传进度结束，确认附件卡片里的文件名是 `Quilldove-v2.0.0.apk`、大小约 **7.33 MB**（7,686,256 字节）。
3. **这一个 Release 里只放这一个 `.apk` 文件**。不要上传：
   - GitHub Actions 里的 `Quilldove-CI-APK`（那是测试密钥签名的测试包，和正式版不兼容）
   - 旧版墨笺的 APK、未签名包、压缩包形式的 APK
   - `_mojian_work` 里的任何文件

### 第 4 步：检查选项并公开发布

- **Set as the latest release**：保持选中。
- **Set as a pre-release**：**不要勾选**（预发布不算“最新正式版”）。
- **Save draft** 只是存草稿，**不算发布**。

确认无误后，点绿色的 **Publish release**。

### 第 5 步：验收

1. 发布后的页面地址应为：

   ```text
   https://github.com/Oscolligraph/quilldove/releases/tag/v2.0.0
   ```

   页面上应有 `Latest` 标记，下方 **Assets** 里有 `Quilldove-v2.0.0.apk`。

2. 在浏览器打开：

   ```text
   https://api.github.com/repos/Oscolligraph/quilldove/releases/latest
   ```

   页面会显示一段 JSON。按 `Ctrl + F` 搜索应能找到：

   - `"tag_name": "v2.0.0"`
   - `"name": "Quilldove-v2.0.0.apk"`

   如果显示 `Not Found` 或 404，等 1～5 分钟刷新；仍然没有就检查仓库是不是 Public、Release 是不是已经 Publish（而不是 Draft 或 Pre-release）、用户名/仓库名是否写对。

3. 在手机上打开 Quilldove（就是已安装的 2.0.0）→ 打开左上角菜单/侧边栏 → 点底部 **检查更新**。正常情况下会显示 **“已是最新版本”**，而不再提示找不到 Release。
   - 因为你现在安装的就是 2.0.0，所以这次发布 2.0.0 **不会弹出可下载的新版本**，这是正常的。
   - GitHub 接口与缓存可能延迟几分钟；第一次仍然报错的话，稍等后点“重新检查”或重新打开应用。

到这里，你的应用就已经正式在 GitHub 上线了。

---

## 四、把应用发给朋友 / 用户

把下面这个链接发给他们即可：

```text
https://github.com/Oscolligraph/quilldove/releases/latest
```

对方打开后：

1. 在页面下方 **Assets** 里点 `Quilldove-v2.0.0.apk` 下载。
2. 用手机打开下载的 APK；系统若提示“不允许安装未知应用”，按提示允许浏览器或文件管理器安装即可。
3. 支持 Android 8.0 及以上版本，手机和平板使用同一个 APK。
4. 如果对方以前装过旧版 **墨笺 1.x**：需要先卸载旧版，再安装 Quilldove 2.0.0（新版换了签名与包名，不能直接覆盖）。从 Quilldove 2.0.0 起，后续版本只要继续用同一把发布密钥，就能在应用内直接升级。

---

## 五、让仓库主页更好看（可选）

在仓库首页右侧 **About** 旁边点齿轮：

- **Description**：`本地优先的 Android Markdown 读写工具`
- **Topics**：填 `android`、`markdown`、`markdown-editor`、`offline-first`、`java`（输入一个按一次回车）
- **Website**：留空即可
- **GitHub Pages**：不需要开启

> 上传完成后，GitHub 可能会自动运行 `.github/workflows/android-build.yml` 里的两个检查。它们是可选的自动化模板，本次没有在真实 GitHub 环境替你验证过；即使有一项显示红叉，只要前面的上传和 Release 步骤完成，用户下载和安装 APK 不受影响。不要下载里面的 CI 包当正式版发布。

---

## 六、以后要发布新版本怎么办

2.0.0 只是起点。以后要发 2.0.1、2.1.0 之类的新版本时：

1. 改代码和版本号（`VERSION`、`APP_VERSION` 等，详见 `docs/UPDATING_AND_RELEASING.md`）。
2. **继续用同一把正式签名密钥**构建新的 APK。不要用 GitHub Actions 里临时测试密钥签出来的包发给用户。
3. 再新建一个 Release（如标签 `v2.0.1`），附上**新的、唯一的** `.apk`，点 **Publish release**。不要覆盖或移动已经发布的旧 tag。
4. 每个 Release 只放一个正式的 `.apk` 附件；文件名不要包含 `source`。应用取“最新正式 Release”里第一个 `.apk`，并在安装前校验包名、更高的版本号和相同的签名证书。
5. 想验证真实的应用内升级：先在一台设备上装好 2.0.0，再发布一个更高版本（例如 2.0.1），然后从 2.0.0 的「检查更新」下载并安装。

更完整的发版、签名、回滚规则见 `docs/UPDATING_AND_RELEASING.md`。下次要发新版，把改动和目标版本号告诉我就行，我可以帮你改好源码、打包并用同一把密钥签名。

---

## 七、常见问题排查

| 遇到的情况 | 怎么处理 |
| --- | --- |
| 点 Publish repository 后仓库是私有的 | 到仓库 **Settings → General → Danger Zone → Change visibility → Make public**。更新器读取公开 Release，私有仓库无法检查更新。 |
| GitHub Desktop 报 `Failed creating repository`，里面写 `fatal: detected dubious ownership in repository` 和 `does not record ownership` | 工作区在 exFAT 格式的 E: 盘，这类文件系统不保存 Git 需要的主人信息，Git 的所有权保护因此拦截了仓库操作，不是文件损坏。在 PowerShell、cmd 或 Git Bash 执行报错框里给出的命令（本机只需执行一次）：`git config --global --add safe.directory 'E:/ds-harness-desktop/WorkSpace/Project_Text/Quilldove开源发布包'`，然后关闭报错框，在 GitHub Desktop 重新添加该文件夹。不要改用 `safe.directory '*'`，那会关闭所有目录的保护。换电脑、移动文件夹或换路径后要重新添加新路径。 |
| 顶部是 Push origin 而不是 Publish repository | 说明本地已经关联了远程。打开 **Repository → Repository settings → Remote**，确认 URL 是 `https://github.com/Oscolligraph/quilldove.git`，不对就修改后推送。 |
| GitHub 上没看到 `.github` 或 `scripts/` | 用网页上传时漏了隐藏文件夹或空目录。改用 GitHub Desktop 或命令行重新上传完整文件夹。 |
| 命令行报 `src refspec main does not match any` | 当前分支出错了，执行 `git branch -M main`，再 `git push -u origin main`。 |
| 命令行报 `remote origin already exists` | 执行 `git remote set-url origin https://github.com/Oscolligraph/quilldove.git`，再推送。 |
| 命令行报 `failed to push some refs` / `fetch first` | 建仓库时勾了 README 等初始化文件。最省事：在 GitHub 删除刚建的空仓库，重新建一个什么都不勾选的空仓库；或者尝试 `git pull --rebase origin main`，解决冲突后推送。 |
| 推送时要求密码 / 认证失败 | 用 GitHub Desktop 的浏览器登录，或创建只授权此仓库的 fine-grained personal access token 代替密码；不要把 token 写到文档、截图或远程地址里。 |
| 应用检查更新仍然说“未发布 Release 或仓库暂未公开” | 按顺序检查：仓库是 Public；Release 点了 Publish；没有标成 Pre-release；附件里确实有 `.apk`；用户名/仓库名是 `Oscolligraph/quilldove`；等几分钟再检查。 |
| 手机提示“应用未安装”/ 签名不一致 | 确认安装的是 `release/Quilldove-v2.0.0.apk` 或其同签名新版；旧版墨笺需要先卸载；不要把 CI 测试包发给用户。 |
| 我的 GitHub 用户名不是 Oscolligraph | 先不要上传。告诉我用户名，我需要把更新器里的仓库地址、相关链接和文档改好并**重新打包**。仅仅在 GitHub 建同名仓库是不够的。 |

---

## 八、最后检查清单

- [ ] 已把 `_mojian_work/keys/quilldove-release.p12` 和 `keystore-pass.txt` 私密备份
- [ ] 已把 `Quilldove开源发布包` 上传到公开仓库 `Oscolligraph/quilldove`，不是上传整个工作区
- [ ] 仓库里没有 `keys/`、`.p12`、密码文件、`_mojian_work`
- [ ] Release 标签是 `v2.0.0`，标题是 `Quilldove v2.0.0`，状态是已发布（不是草稿/预发布）
- [ ] Release 附件里有且只有 `Quilldove-v2.0.0.apk`（约 7.33 MB）
- [ ] `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest` 能看到 `v2.0.0` 和这个 APK
- [ ] 手机端 Quilldove 的「检查更新」显示“已是最新版本”
- [ ] 已经把下载页 `https://github.com/Oscolligraph/quilldove/releases/latest` 发给朋友

相关文档：`README.md`（项目介绍）、`CHANGELOG.md`（版本说明）、`docs/UPDATING_AND_RELEASING.md`（以后如何发新版本与保管密钥）、`docs/USER_GUIDE.md`（用户使用说明）。
