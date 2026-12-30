/* Quilldove · English copy for the in-app updater (updater.js + native messages). */
(function () {
  'use strict';
  if (!window.QI18n) return;
  window.QI18n.add('en', {
    // Shared shell actions and labels used by the updater panel
    '检查更新': 'Check for updates',
    '关闭': 'Close',
    '关闭更新面板': 'Close update panel',
    '从 GitHub Releases 获取官方版本。安装包会校验应用归属与签名，更新不会丢失本地文档和文件夹授权。': 'Get official builds from GitHub Releases. Each package is checked for app identity and signature, and updates keep your local documents and folder access.',
    '从 GitHub Releases 获取官方版本。Windows 版安装包在下载后会校验大小与 SHA-256 摘要，安装由系统确认，不会丢失本地文档和文件夹授权。': 'Get official builds from GitHub Releases. The Windows package is checked for size and SHA-256 digest after download; installation is confirmed by Windows, and updates keep your local documents and folder access.',
    '更新下载进度': 'Update download progress',
    '启动时自动检查更新': 'Automatically check for updates at startup',
    '只访问 GitHub Releases 检查版本；不会上传任何阅读内容。': 'Only GitHub Releases is contacted to check for updates. Your reading content is never uploaded.',
    '取消下载': 'Cancel download',
    '正在取消…': 'Cancelling…',

    // Idle, update available and download controls
    '保持最新，安心阅读。': 'Stay up to date and read with peace of mind.',
    '点击“检查更新”，从 GitHub Releases 获取Quilldove的最新版本。': 'Select “Check for updates” to get the latest version of Quilldove from GitHub Releases.',
    '再次检查': 'Check again',
    '检查更新，发现新版本 v{version}': 'Check for updates: version v{version} is available',
    '当前 v{version}': 'Current v{version}',
    '发现新版本 v{version}': 'New version v{version} is available',
    '新版本已发布，可以下载官方安装包。下载完成后会校验应用归属与签名。': 'A new version is available to download as an official package. Its app identity and signature will be verified after download.',
    '新版本已发布，可以下载安装包。Windows 版会校验大小与 SHA-256 摘要，不会自动安装。': 'A new version is available to download. The Windows build checks the file size and SHA-256 digest, and never installs automatically.',
    '下载更新': 'Download update',
    '新版本 v{version}': 'New version v{version}',
    '安装包 {size}': 'Package {size}',
    '已下载 {size}': 'Downloaded {size}',

    // Progress and installation
    '正在检查更新…': 'Checking for updates…',
    '正在连接 GitHub Releases…': 'Connecting to GitHub Releases…',
    '已是最新版本': "You're up to date",
    '当前版本 v{version} 已是最新，无需更新。': "You're on the latest version, v{version}.",
    '正在下载更新…': 'Downloading update…',
    '正在获取安装包…': 'Fetching package…',
    '更新已准备就绪': 'Update ready',
    'v{version} 已下载并通过签名校验，可以安装。': 'v{version} has been downloaded and its signature verified. You can install it now.',
    'v{version} 已下载并通过大小与 SHA-256 摘要校验，可以安装。': 'v{version} has been downloaded and passed size and SHA-256 verification. You can install it now.',
    '安装更新': 'Install update',
    '需要安装权限': 'Installation permission required',
    '正在打开系统安装器…': 'Opening the system installer…',
    '按系统提示确认安装。完成后重新打开Quilldove即可使用新版本。': 'Confirm the installation when prompted. Reopen Quilldove after installation to use the new version.',

    // Error titles and actions
    '下载更新失败': 'Update download failed',
    '检查更新失败': 'Update check failed',
    '请检查网络连接后重试。': 'Check your network connection and try again.',
    '重试下载': 'Retry download',
    '重新检查': 'Recheck',
    '发生未知错误，请稍后重试。': 'An unknown error occurred. Please try again later.',
    '更新失败：{message}': 'Update failed: {message}',

    // Updater toasts and local (WebView-side) errors
    '暂时无法取消下载，请稍候重试。': 'Unable to cancel the download right now. Please try again shortly.',
    '已开启启动时自动检查更新。': 'Automatic update checks at startup are on.',
    '已关闭启动时自动检查更新。': 'Automatic update checks at startup are off.',
    '外部链接已复制，可到浏览器中打开。': 'External link copied. You can open it in a browser.',
    '发现新版本 v{version}，可在“检查更新”中查看。': 'New version v{version} is available. Open Check for updates to see the details.',
    '更新已下载，可在“检查更新”中安装。': 'The update has been downloaded. Open Check for updates to install it.',
    '已取消更新下载。': 'Update download cancelled.',
    '更新功能需要在 Android 应用中使用。': 'Updates are only available in the Android app.',
    '无法启动更新检查，请重新打开Quilldove后再试。': 'Unable to start the update check. Reopen Quilldove and try again.',
    '无法开始下载更新，请稍后重试。': 'Unable to start the update download. Please try again later.',
    '无法打开系统安装器，请稍后重试。': 'Unable to open the system installer. Please try again later.',

    // Native UpdateManager messages · update check
    '仓库还没有发布 Release，或仓库暂未公开。': "The repository has no published releases yet, or it isn't public.",
    'GitHub 接口暂时限制了请求，请稍后再试。': 'GitHub is temporarily limiting requests. Please try again later.',
    '检查更新失败（HTTP {status}）。': 'Update check failed (HTTP {status}).',
    '最新 Release 没有可识别的版本号。': 'The latest release does not have a recognizable version number.',
    '最新版本没有提供 APK 安装包，请稍后再试。': 'The latest release does not include an APK package. Please try again later.',
    '更新地址不是安全的 HTTPS 地址。': 'The update URL is not a secure HTTPS address.',
    '更新包体积异常，已停止下载。': 'The update package is too large. The download has been stopped.',
    '无法连接 GitHub，请检查网络后重试。': 'Cannot connect to GitHub. Check your network connection and try again.',
    '连接超时，请检查网络后重试。': 'The connection timed out. Check your network connection and try again.',
    '检查更新失败，请检查网络后重试。': 'Update check failed. Check your network connection and try again.',

    // Native UpdateManager messages · download
    '请先检查更新。': 'Check for updates first.',
    '无法创建更新缓存目录。': 'Unable to create the update cache directory.',
    '下载失败：重定向异常。': 'Download failed: unexpected redirect.',
    '下载地址必须使用 HTTPS。': 'The download URL must use HTTPS.',
    '下载失败（HTTP {status}）。': 'Download failed (HTTP {status}).',
    '更新安装包体积异常，已取消下载。': 'The update package is too large. The download was cancelled.',
    '下载失败：安装包为空。': 'Download failed: the package is empty.',
    '下载不完整，请重试。': 'The download is incomplete. Please try again.',
    '无法写入更新缓存。': 'Unable to write to the update cache.',
    '无法保存更新安装包。': 'Unable to save the update package.',
    '无法连接下载服务器，请检查网络后重试。': 'Cannot connect to the download server. Check your network connection and try again.',
    '下载超时，请检查网络后重试。': 'The download timed out. Check your network connection and try again.',
    '下载更新失败，请检查网络后重试。': 'Update download failed. Check your network connection and try again.',

    // Native UpdateManager messages · verification and installation
    '无法读取 APK 签名。': 'Unable to read the APK signature.',
    'APK 签名数量异常。': 'The APK has an unexpected signature count.',
    '下载的安装包无法解析。': 'The downloaded package could not be parsed.',
    '下载的安装包不属于Quilldove。': 'The downloaded package is not a Quilldove package.',
    '下载的安装包版本没有高于当前版本。': 'The downloaded package is not newer than the installed version.',
    '下载的安装包签名与当前应用不一致，已取消安装。': "The downloaded package's signature does not match the installed app. Installation cancelled.",
    '还没有下载好更新安装包，请先下载。': 'The update package has not been downloaded yet. Download it first.',
    '请允许Quilldove安装未知应用。授权后返回Quilldove，将自动继续安装。': 'Allow Quilldove to install unknown apps. After granting permission, return to Quilldove and installation will continue automatically.',
    '无法打开“安装未知应用”设置，请手动授权后重试。': 'Unable to open the “Install unknown apps” settings. Grant permission manually and try again.',
    '无法启动系统安装器，请重试。': 'Unable to launch the system installer. Please try again.',
    // Native-only ClipData label for the system installer chooser
    'Quilldove更新': 'Quilldove update'
  });
})();
