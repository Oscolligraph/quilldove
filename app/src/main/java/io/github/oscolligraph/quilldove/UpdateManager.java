package io.github.oscolligraph.quilldove;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 通过 GitHub Releases 检查、下载并校验 APK，然后交给系统安装器。
 * 所有网络请求都在原生 HttpURLConnection 中完成；WebView 仍然完全断网。
 */
final class UpdateManager {
    static final String REPO = "Oscolligraph/quilldove";
    private static final String TAG = "QuilldoveUpdate";
    private static final String PREFS = "quilldove_updates";
    private static final String KEY_AUTO_CHECK = "autoCheck";
    private static final String LATEST_API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    private static final long MAX_APK_BYTES = 150L * 1024L * 1024L;
    private static final long MAX_JSON_BYTES = 1024L * 1024L;
    private static final class UpdateFailure extends IOException {
        private static final long serialVersionUID = 1L;
        final String code;
        final int httpStatus;

        UpdateFailure(String code, String message) {
            this(code, message, 0);
        }

        UpdateFailure(String code, String message, int httpStatus) {
            super(message);
            this.code = code;
            this.httpStatus = httpStatus;
        }
    }

    interface Listener {
        void onUpdateEvent(JSONObject event);
    }

    private final Activity activity;
    private final Context context;
    private final ExecutorService executor;
    private final Handler mainHandler;
    private final Listener listener;
    private final SharedPreferences prefs;
    private final Handler handlerForFile = new Handler(android.os.Looper.getMainLooper());
    private volatile boolean checking;
    private volatile boolean downloading;
    private volatile boolean cancelDownload;
    private boolean pendingInstallAfterPermission;
    private String latestVersion;
    private String latestTag;
    private String latestNotes;
    private String latestAssetUrl;
    private String latestAssetName;
    private String latestPublishedAt;
    private long latestAssetSize;
    private boolean hasDownloaded;

    UpdateManager(Activity activity, ExecutorService executor, Handler mainHandler, Listener listener) {
        this.activity = activity;
        this.context = activity.getApplicationContext();
        this.executor = executor;
        this.mainHandler = mainHandler;
        this.listener = listener;
        this.prefs = this.context.getSharedPreferences(PREFS, 0);
    }

    private boolean isEnglish() {
        try {
            SharedPreferences store = this.activity.getSharedPreferences("quilldove_store", Context.MODE_PRIVATE);
            String settings = store.getString("settings", "");
            if (!TextUtils.isEmpty(settings)) {
                String language = new JSONObject(settings).optString("language", "zh-CN");
                return "en".equals(AppStore.normalizeLanguage(language));
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private String tr(String zh, String en) {
        return isEnglish() ? en : zh;
    }

    boolean isAutoCheck() {
        return this.prefs.getBoolean(KEY_AUTO_CHECK, true);
    }

    void setAutoCheck(boolean enabled) {
        this.prefs.edit().putBoolean(KEY_AUTO_CHECK, enabled).apply();
    }

    String currentVersionName() {
        try {
            return this.context.getPackageManager().getPackageInfo(this.context.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "2.3.1";
        }
    }

    private long currentVersionCode() {
        try {
            PackageInfo info = this.context.getPackageManager().getPackageInfo(this.context.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
        } catch (Exception e) {
            return 0L;
        }
    }

    private JSONObject event(String stage) {
        JSONObject e = new JSONObject();
        try {
            e.put("type", "update");
            e.put("stage", stage);
            e.put("version", currentVersionName());
            e.put("repo", REPO);
        } catch (Exception ignored) {
        }
        return e;
    }

    private void emit(JSONObject event) {
        if (this.listener != null) {
            this.listener.onUpdateEvent(event);
        }
    }

    void check(final boolean userInitiated) {
        if (this.checking || this.downloading) {
            return;
        }
        this.checking = true;
        JSONObject start = event("checking");
        try {
            start.put("userInitiated", userInitiated);
        } catch (Exception ignored) {
        }
        emit(start);
        this.executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    doCheck(userInitiated);
                } finally {
                    checking = false;
                }
            }
        });
    }

    private void doCheck(boolean userInitiated) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(LATEST_API);
            conn = openJson(url);
            int code = conn.getResponseCode();
            if (code != 200) {
                String message;
                if (code == 404) {
                    emitError("release_not_found", tr("仓库还没有发布 Release，或仓库暂未公开。", "The repository has no published releases yet, or it isn't public."), userInitiated);
                    return;
                } else if (code == 403 || code == 429) {
                    emitError("check_rate_limited", tr("GitHub 接口暂时限制了请求，请稍后再试。", "GitHub is temporarily limiting requests. Please try again later."), userInitiated);
                    return;
                } else {
                    message = tr("检查更新失败（HTTP " + code + "）。", "Update check failed (HTTP " + code + ").");
                }
                emitError("check_http_error", message, userInitiated, false, code);
                return;
            }
            String body = readText(conn, MAX_JSON_BYTES);
            JSONObject release = new JSONObject(body);
            String tag = release.optString("tag_name", "").trim();
            String version = normalizeVersion(tag);
            String notes = release.optString("body", "");
            if (notes.length() > 6000) {
                notes = notes.substring(0, 6000) + "\n…";
            }
            if (TextUtils.isEmpty(version)) {
                emitError("release_invalid_version", tr("最新 Release 没有可识别的版本号。", "The latest release does not have a recognizable version number."), userInitiated);
                return;
            }
            String assetUrl = null;
            String assetName = null;
            long assetSize = 0;
            JSONArray assets = release.optJSONArray("assets");
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.optJSONObject(i);
                    if (asset == null) {
                        continue;
                    }
                    String name = asset.optString("name", "");
                    String lower = name.toLowerCase(Locale.ROOT);
                    if (lower.endsWith(".apk") && !lower.contains("source")) {
                        assetUrl = asset.optString("browser_download_url", "");
                        assetName = name;
                        assetSize = asset.optLong("size", 0);
                        break;
                    }
                }
            }
            if (compareVersions(version, currentVersionName()) <= 0) {
                JSONObject e = event("none");
                e.put("userInitiated", userInitiated);
                e.put("latestVersion", version);
                emit(e);
                return;
            }
            if (TextUtils.isEmpty(assetUrl)) {
                emitError("release_missing_apk", tr("最新版本没有提供 APK 安装包，请稍后再试。", "The latest release does not include an APK package. Please try again later."), userInitiated);
                return;
            }
            if (!assetUrl.startsWith("https://")) {
                emitError("release_insecure_url", tr("更新地址不是安全的 HTTPS 地址。", "The update URL is not a secure HTTPS address."), userInitiated);
                return;
            }
            if (assetSize > MAX_APK_BYTES) {
                emitError("release_package_too_large", tr("更新包体积异常，已停止下载。", "The update package is too large. The download has been stopped."), userInitiated);
                return;
            }
            latestVersion = version;
            latestTag = tag;
            latestNotes = notes;
            latestAssetUrl = assetUrl;
            latestAssetName = assetName;
            latestAssetSize = assetSize;
            latestPublishedAt = release.optString("published_at", "");
            hasDownloaded = false;
            clearDownloadFiles();
            JSONObject e = event("available");
            e.put("userInitiated", userInitiated);
            e.put("latestVersion", version);
            e.put("tag", tag);
            e.put("notes", notes);
            e.put("assetName", assetName);
            e.put("assetSize", assetSize);
            e.put("publishedAt", latestPublishedAt);
            emit(e);
        } catch (Exception e) {
            emitError(checkFailureCode(e), friendlyError(e), userInitiated);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private HttpURLConnection openJson(URL url) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(25000);
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept", "application/vnd.github+json");
        conn.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
        conn.setRequestProperty("User-Agent", "Quilldove/" + currentVersionName());
        return conn;
    }

    private void emitError(String code, String message, boolean userInitiated) {
        emitError(code, message, userInitiated, false, 0);
    }

    private void emitError(String code, String message, boolean userInitiated, boolean cancelled) {
        emitError(code, message, userInitiated, cancelled, 0);
    }

    private void emitError(String code, String message, boolean userInitiated, boolean cancelled, int httpStatus) {
        JSONObject e = event("error");
        try {
            e.put("userInitiated", userInitiated);
            e.put("code", code);
            e.put("cancelled", cancelled);
            if (httpStatus > 0) {
                e.put("httpStatus", httpStatus);
            }
            e.put("message", message);
        } catch (Exception ignored) {
        }
        emit(e);
    }

    private String checkFailureCode(Exception e) {
        if (e instanceof UpdateFailure) {
            return ((UpdateFailure) e).code;
        }
        if (e instanceof UnknownHostException) {
            return "check_network";
        }
        if (e instanceof SocketTimeoutException) {
            return "check_timeout";
        }
        return "check_failed";
    }

    private String friendlyError(Exception e) {
        if (e instanceof UpdateFailure) {
            return e.getMessage();
        }
        if (e instanceof UnknownHostException) {
            return tr("无法连接 GitHub，请检查网络后重试。", "Cannot connect to GitHub. Check your network connection and try again.");
        }
        if (e instanceof SocketTimeoutException) {
            return tr("连接超时，请检查网络后重试。", "The connection timed out. Check your network connection and try again.");
        }
        return tr("检查更新失败，请检查网络后重试。", "Update check failed. Check your network connection and try again.");
    }

    private static String readText(HttpURLConnection conn, long limit) throws IOException {
        InputStream in = conn.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        long total = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
            total += n;
            if (total > limit) {
                throw new IOException("Response body exceeds the size limit.");
            }
            out.write(buf, 0, n);
        }
        in.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String normalizeVersion(String tag) {
        if (tag == null) {
            return "";
        }
        String v = tag.trim();
        while (v.startsWith("v") || v.startsWith("V")) {
            v = v.substring(1);
        }
        return v.trim();
    }

    static int compareVersions(String a, String b) {
        String[] pa = a == null ? new String[0] : a.split("[^0-9]+");
        String[] pb = b == null ? new String[0] : b.split("[^0-9]+");
        int len = Math.max(pa.length, pb.length);
        for (int i = 0; i < len; i++) {
            long x = 0;
            long y = 0;
            try {
                if (i < pa.length && !pa[i].isEmpty()) x = Long.parseLong(pa[i]);
            } catch (Exception ignored) {
            }
            try {
                if (i < pb.length && !pb[i].isEmpty()) y = Long.parseLong(pb[i]);
            } catch (Exception ignored) {
            }
            if (x != y) {
                return x < y ? -1 : 1;
            }
        }
        return 0;
    }

    void download() {
        if (this.downloading) {
            return;
        }
        if (TextUtils.isEmpty(this.latestAssetUrl)) {
            emitError("download_not_ready", tr("请先检查更新。", "Check for updates first."), true);
            return;
        }
        this.downloading = true;
        this.cancelDownload = false;
        this.executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    doDownload();
                } finally {
                    downloading = false;
                }
            }
        });
    }

    private void doDownload() {
        HttpURLConnection conn = null;
        File tmp = null;
        try {
            File dir = new File(this.context.getCacheDir(), "updates");
            if (!dir.isDirectory() && !dir.mkdirs()) {
                throw new UpdateFailure("download_cache_dir", tr("无法创建更新缓存目录。", "Unable to create the update cache directory."));
            }
            File dest = new File(dir, "quilldove-update.apk");
            tmp = new File(dir, "quilldove-update.apk.part");
            clearDownloadFiles();
            URL url = new URL(this.latestAssetUrl);
            int redirects = 0;
            while (true) {
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("Accept", "application/octet-stream");
                conn.setRequestProperty("User-Agent", "Quilldove/" + currentVersionName());
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || ++redirects > 6) {
                        throw new UpdateFailure("download_bad_redirect", tr("下载失败：重定向异常。", "Download failed: unexpected redirect."));
                    }
                    url = new URL(url, location);
                    if (!"https".equalsIgnoreCase(url.getProtocol())) {
                        throw new UpdateFailure("download_insecure_url", tr("下载地址必须使用 HTTPS。", "The download URL must use HTTPS."));
                    }
                    continue;
                }
                if (code != 200) {
                    throw new UpdateFailure("download_http_error", tr("下载失败（HTTP " + code + "）。", "Download failed (HTTP " + code + ")."), code);
                }
                break;
            }
            long total = conn.getContentLengthLong();
            if (total > MAX_APK_BYTES) {
                throw new UpdateFailure("download_package_too_large", tr("更新安装包体积异常，已取消下载。", "The update package is too large. The download was cancelled."));
            }
            InputStream in = conn.getInputStream();
            FileOutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[65536];
            long got = 0;
            int lastPercent = -1;
            long lastEmit = 0;
            int n;
            try {
                while ((n = in.read(buf)) != -1) {
                    if (this.cancelDownload) {
                        throw new UpdateFailure("download_cancelled", tr("已取消更新下载。", "Update download cancelled."));
                    }
                    got += n;
                    if (got > MAX_APK_BYTES) {
                        throw new UpdateFailure("download_package_too_large", tr("更新安装包体积异常，已取消下载。", "The update package is too large. The download was cancelled."));
                    }
                    out.write(buf, 0, n);
                    long now = System.currentTimeMillis();
                    if (total > 0) {
                        int pct = (int) Math.min(100L, (got * 100L) / total);
                        if (pct >= lastPercent + 2 || now - lastEmit > 500) {
                            lastPercent = pct;
                            lastEmit = now;
                            JSONObject e = event("downloading");
                            e.put("progress", pct);
                            e.put("downloaded", got);
                            e.put("total", total);
                            emit(e);
                        }
                    }
                }
                out.flush();
            } finally {
                try {
                    out.close();
                } catch (Exception ignored) {
                }
                try {
                    in.close();
                } catch (Exception ignored) {
                }
            }
            if (got == 0) {
                throw new UpdateFailure("download_empty", tr("下载失败：安装包为空。", "Download failed: the package is empty."));
            }
            if (total > 0 && got != total) {
                throw new UpdateFailure("download_incomplete", tr("下载不完整，请重试。", "The download is incomplete. Please try again."));
            }
            if (this.cancelDownload) {
                throw new UpdateFailure("download_cancelled", tr("已取消更新下载。", "Update download cancelled."));
            }
            if (dest.exists() && !dest.delete()) {
                throw new UpdateFailure("download_cache_write", tr("无法写入更新缓存。", "Unable to write to the update cache."));
            }
            if (!tmp.renameTo(dest)) {
                throw new UpdateFailure("download_save_failed", tr("无法保存更新安装包。", "Unable to save the update package."));
            }
            tmp = null;
            PackageInfo archive = verifyDownloadedApk(dest);
            this.hasDownloaded = true;
            JSONObject e = event("downloaded");
            e.put("latestVersion", TextUtils.isEmpty(archive.versionName) ? latestVersion : archive.versionName);
            e.put("versionCode", Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode);
            e.put("size", got);
            emit(e);
        } catch (Exception e) {
            if (tmp != null) {
                try {
                    tmp.delete();
                } catch (Exception ignored) {
                }
            }
            clearDownloadFiles();
            UpdateFailure failure = e instanceof UpdateFailure ? (UpdateFailure) e : null;
            if (this.cancelDownload) {
                emitError("download_cancelled", tr("已取消更新下载。", "Update download cancelled."), true, true);
            } else {
                emitError(downloadFailureCode(e), downloadFriendlyError(e), true, false, failure == null ? 0 : failure.httpStatus);
            }
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private String downloadFailureCode(Exception e) {
        if (e instanceof UpdateFailure) {
            return ((UpdateFailure) e).code;
        }
        if (e instanceof UnknownHostException) {
            return "download_network";
        }
        if (e instanceof SocketTimeoutException) {
            return "download_timeout";
        }
        return "download_failed";
    }

    private String downloadFriendlyError(Exception e) {
        if (e instanceof UpdateFailure) {
            return e.getMessage();
        }
        if (e instanceof UnknownHostException) {
            return tr("无法连接下载服务器，请检查网络后重试。", "Cannot connect to the download server. Check your network connection and try again.");
        }
        if (e instanceof SocketTimeoutException) {
            return tr("下载超时，请检查网络后重试。", "The download timed out. Check your network connection and try again.");
        }
        return tr("下载更新失败，请检查网络后重试。", "Update download failed. Check your network connection and try again.");
    }

    private void clearDownloadFiles() {
        File apk = UpdateFileProvider.downloadedApk(this.context);
        File tmp = new File(apk.getParentFile(), "quilldove-update.apk.part");
        try {
            if (apk.exists()) apk.delete();
            if (tmp.exists()) tmp.delete();
        } catch (Exception ignored) {
        }
        this.hasDownloaded = false;
    }

    void cancelDownload() {
        this.cancelDownload = true;
    }

    private byte[] signerCertificate(PackageInfo info) throws Exception {
        if (Build.VERSION.SDK_INT >= 28) {
            SigningInfo signing = info.signingInfo;
            if (signing == null) {
                throw new UpdateFailure("apk_signature_unreadable", tr("无法读取 APK 签名。", "Unable to read the APK signature."));
            }
            Signature[] signers = signing.getApkContentsSigners();
            if (signers == null || signers.length != 1) {
                throw new UpdateFailure("apk_signature_count", tr("APK 签名数量异常。", "The APK has an unexpected signature count."));
            }
            return signers[0].toByteArray();
        }
        Signature[] signatures = info.signatures;
        if (signatures == null || signatures.length != 1) {
            throw new UpdateFailure("apk_signature_count", tr("APK 签名数量异常。", "The APK has an unexpected signature count."));
        }
        return signatures[0].toByteArray();
    }

    private PackageInfo verifyDownloadedApk(File file) throws Exception {
        PackageManager pm = this.context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = pm.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (archive == null) {
            throw new UpdateFailure("apk_unparseable", tr("下载的安装包无法解析。", "The downloaded package could not be parsed."));
        }
        if (!this.context.getPackageName().equals(archive.packageName)) {
            throw new UpdateFailure("apk_wrong_package", tr("下载的安装包不属于Quilldove。", "The downloaded package is not a Quilldove package."));
        }
        long archiveCode = Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
        if (archiveCode <= currentVersionCode()) {
            throw new UpdateFailure("apk_not_newer", tr("下载的安装包版本没有高于当前版本。", "The downloaded package is not newer than the installed version."));
        }
        PackageInfo self = pm.getPackageInfo(this.context.getPackageName(), flags);
        byte[] selfCert = signerCertificate(self);
        byte[] newCert = signerCertificate(archive);
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        if (!Arrays.equals(md.digest(selfCert), md.digest(newCert))) {
            throw new UpdateFailure("apk_signature_mismatch", tr("下载的安装包签名与当前应用不一致，已取消安装。", "The downloaded package's signature does not match the installed app. Installation cancelled."));
        }
        return archive;
    }

    private boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT >= 26) {
            return this.context.getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    void install() {
        this.mainHandler.post(new Runnable() {
            @Override
            public void run() {
                File apk = UpdateFileProvider.downloadedApk(context);
                if (!hasDownloaded || !apk.isFile()) {
                    emitError("install_not_ready", tr("还没有下载好更新安装包，请先下载。", "The update package has not been downloaded yet. Download it first."), true);
                    return;
                }
                if (!canInstallPackages()) {
                    pendingInstallAfterPermission = true;
                    JSONObject e = event("installPermission");
                    try {
                        e.put("code", "install_permission_required");
                        e.put("message", tr("请允许Quilldove安装未知应用。授权后返回Quilldove，将自动继续安装。", "Allow Quilldove to install unknown apps. After granting permission, return to Quilldove and installation will continue automatically."));
                    } catch (Exception ignored) {
                    }
                    emit(e);
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.startActivity(i);
                    } catch (Exception ex) {
                        emitError("install_permission_settings_failed", tr("无法打开“安装未知应用”设置，请手动授权后重试。", "Unable to open the “Install unknown apps” settings. Grant permission manually and try again."), true);
                    }
                    return;
                }
                startInstaller(apk);
            }
        });
    }

    private void startInstaller(File apk) {
        try {
            Uri uri = UpdateFileProvider.uriForUpdate(this.context);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.setClipData(ClipData.newUri(this.context.getContentResolver(), tr("Quilldove更新", "Quilldove update"), uri));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            JSONObject e = event("installing");
            try {
                e.put("latestVersion", latestVersion);
            } catch (Exception ignored) {
            }
            emit(e);
            this.activity.startActivity(i);
        } catch (Exception ex) {
            emitError("install_launch_failed", tr("无法启动系统安装器，请重试。", "Unable to launch the system installer. Please try again."), true);
        }
    }

    void onResume() {
        if (this.pendingInstallAfterPermission && canInstallPackages()) {
            this.pendingInstallAfterPermission = false;
            this.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    File apk = UpdateFileProvider.downloadedApk(context);
                    if (hasDownloaded && apk.isFile()) {
                        startInstaller(apk);
                    }
                }
            });
        }
    }

    void onDestroy() {
        this.cancelDownload = true;
    }
}
