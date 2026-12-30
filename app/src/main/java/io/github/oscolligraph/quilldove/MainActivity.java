package io.github.oscolligraph.quilldove;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Quilldove的主界面：WebView 负责离线渲染与编辑，Android 层负责 SAF 文件访问、
 * 系统栏、应用内更新以及把系统事件安静地送给网页。
 */
public final class MainActivity extends Activity {
    private static final String TAG = "Quilldove";
    private static final String START_URL = "file:///android_asset/www/index.html";
    private static final String ASSET_PREFIX = "file:///android_asset/www/";
    private static final int REQ_FILE = 1001;
    private static final int REQ_FOLDER = 1002;
    private static final int REQ_SAVE_AS = 1003;
    private static final int REQ_CREATE = 1004;
    static final int REQ_EXPORT_SAVE = 1005;
    private static final int REQ_AVATAR = 1006;
    private static final int FLAG_READ = 1;
    private static final int FLAG_WRITE = 2;
    private static final int PERSIST_FLAGS = Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;

    private volatile AppStore.DocumentData currentDoc;
    private ExecutorService io;
    private Intent pendingIntent;
    private FrameLayout rootView;
    private AppStore store;
    private WebView webView;
    private ExportManager exportManager;
    private DocumentExportManager documentExportManager;
    private UpdateManager updateManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile boolean webReady = false;
    private volatile boolean pickerOpen = false;
    private volatile boolean destroyed = false;
    private String pendingFolderMatch = "";
    private String pendingSaveMarkdown = null;
    private String pendingCreateMarkdown = null;
    private ValueCallback<Uri[]> avatarFileCallback = null;
    private String lastSystemTheme = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        this.store = new AppStore(this);
        this.io = Executors.newSingleThreadExecutor();
        this.pendingIntent = getIntent();
        this.updateManager = new UpdateManager(this, this.io, this.mainHandler, new UpdateManager.Listener() {
            @Override
            public void onUpdateEvent(JSONObject event) {
                MainActivity.this.dispatch(event);
            }
        });

        this.lastSystemTheme = currentSystemTheme();
        int parseColor = Color.parseColor(initialDarkBackground() ? "#121313" : "#F4F0E7");
        getWindow().setBackgroundDrawable(new ColorDrawable(parseColor));
        FrameLayout frameLayout = new FrameLayout(this);
        this.rootView = frameLayout;
        frameLayout.setBackgroundColor(parseColor);
        WebView view = new WebView(this);
        this.webView = view;
        view.setBackgroundColor(parseColor);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        this.rootView.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        configureWindowInsets();
        setContentView(this.rootView);
        this.exportManager = new ExportManager(this, this.rootView, this.store, this.io,
                new ExportManager.Listener() {
                    @Override
                    public void onExportEvent(JSONObject event) {
                        MainActivity.this.dispatch(event);
                    }
                });
        this.documentExportManager = new DocumentExportManager(this, this.rootView, this.store, this.io,
                new DocumentExportManager.Listener() {
                    @Override
                    public void onExportEvent(JSONObject event) {
                        MainActivity.this.dispatch(event);
                    }
                });

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);
        settings.setBlockNetworkImage(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setDefaultTextEncodingName("UTF-8");
        settings.setLoadsImagesAutomatically(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setSafeBrowsingEnabled(false);
        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= 29) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
        }
        view.addJavascriptInterface(new Bridge(), "Android");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return shouldBlockNavigation(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return shouldBlockNavigation(Uri.parse(url));
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                return filterRequest(request.getUrl());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (destroyed) {
                    return true;
                }
                Log.w(TAG, "WebView renderer gone, recreating activity");
                recreate();
                return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, "console: " + message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (destroyed || callback == null) {
                    if (callback != null) callback.onReceiveValue(null);
                    return false;
                }
                ValueCallback<Uri[]> previous = avatarFileCallback;
                avatarFileCallback = null;
                if (previous != null) previous.onReceiveValue(null);
                avatarFileCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("image/*");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(intent, REQ_AVATAR);
                } catch (Exception e) {
                    avatarFileCallback = null;
                    callback.onReceiveValue(null);
                    Log.w(TAG, "avatar picker unavailable", e);
                    return false;
                }
                return true;
            }
        });
        view.loadUrl(START_URL);
    }

    private boolean shouldBlockNavigation(Uri uri) {
        if (uri == null) {
            return true;
        }
        String text = uri.toString();
        return !(text.equals(START_URL) || text.startsWith(ASSET_PREFIX));
    }

    /**
     * 系统深浅色只以 Android 配置中的 uiMode 为准，供网页跟随系统模式使用。
     */
    private boolean systemDarkFromConfig() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private String currentSystemTheme() {
        return systemDarkFromConfig() ? "dark" : "light";
    }

    private boolean initialDarkBackground() {
        try {
            JSONObject saved = this.store.getSettings();
            String mode = saved == null ? "system" : saved.optString("theme", "system");
            if ("dark".equals(mode)) {
                return true;
            }
            if ("light".equals(mode)) {
                return false;
            }
        } catch (Exception ignored) {
        }
        return systemDarkFromConfig();
    }

    private void dispatchSystemTheme(boolean onlyIfChanged) {
        String theme = currentSystemTheme();
        if (onlyIfChanged && theme.equals(this.lastSystemTheme)) {
            return;
        }
        this.lastSystemTheme = theme;
        try {
            JSONObject o = new JSONObject();
            o.put("type", "systemTheme");
            o.put("dark", "dark".equals(theme));
            dispatch(o);
        } catch (Exception ignored) {
        }
    }

    private WebResourceResponse filterRequest(Uri uri) {
        if (uri == null) {
            return null;
        }
        String scheme = uri.getScheme();
        String text = uri.toString();
        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            return emptyResponse();
        }
        if (!"file".equalsIgnoreCase(scheme) || text.startsWith(ASSET_PREFIX)) {
            return null;
        }
        return emptyResponse();
    }

    private static WebResourceResponse emptyResponse() {
        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    private void postJs(final String script) {
        this.mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (destroyed || webView == null || !webReady) {
                    return;
                }
                try {
                    webView.evaluateJavascript(script, null);
                } catch (Exception e) {
                    Log.w(TAG, "evaluateJavascript failed", e);
                }
            }
        });
    }

    private void dispatch(JSONObject object) {
        if (object == null) {
            return;
        }
        String payload = JSONObject.quote(object.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        postJs("window.__bridge && window.__bridge.receive(JSON.parse(" + payload + "));");
    }

    private void dispatchDocument(AppStore.DocumentData doc) {
        this.currentDoc = doc;
        try {
            JSONObject o = new JSONObject();
            o.put("type", "document");
            o.put("doc", doc.toJson());
            dispatch(o);
        } catch (Exception e) {
            dispatchError("无法显示这篇文档。");
        }
    }

    private void dispatchEditDocument(AppStore.DocumentData doc, boolean isNew) {
        this.currentDoc = doc;
        try {
            JSONObject o = new JSONObject();
            o.put("type", "editDocument");
            o.put("doc", doc.toJson());
            o.put("isNew", isNew);
            dispatch(o);
        } catch (Exception e) {
            dispatchError("无法打开编辑器。");
        }
    }

    private void dispatchError(String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "error");
            String fallback = AppText.t(this.store, "操作没有完成，请重试。");
            String display = TextUtils.isEmpty(message) ? fallback : message;
            o.put("message", AppText.t(this.store, display));
            dispatch(o);
        } catch (Exception ignored) {
        }
    }

    private void dispatchSaveFailure(String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "saveResult");
            o.put("ok", false);
            String fallback = AppText.t(this.store, "保存失败，请重试。");
            String display = TextUtils.isEmpty(message) ? fallback : message;
            o.put("message", AppText.t(this.store, display));
            dispatch(o);
        } catch (Exception ignored) {
        }
    }

    private void dispatchSaveCancelled() {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "saveResult");
            o.put("ok", false);
            o.put("cancelled", true);
            dispatch(o);
        } catch (Exception ignored) {
        }
    }

    private void dispatchPickerCancelled(String kind) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "pickerCancelled");
            o.put("kind", kind);
            dispatch(o);
        } catch (Exception ignored) {
        }
    }

    private String userMessage(Throwable error) {
        if (error == null) {
            return AppText.t(this.store, "操作没有完成，请重试。");
        }
        if ((error instanceof IOException || error instanceof SecurityException || error instanceof IllegalArgumentException)
                && !TextUtils.isEmpty(error.getMessage())) {
            return error.getMessage();
        }
        return AppText.t(this.store, "操作没有完成，请重试。");
    }

    private String errorJson(String message) {
        String fallback = AppText.t(this.store, "操作没有完成，请重试。");
        String safe = TextUtils.isEmpty(message) ? fallback : AppText.t(this.store, message);
        try {
            JSONObject o = new JSONObject();
            o.put("error", safe);
            return o.toString();
        } catch (Exception ignored) {
            return "{\"error\":" + JSONObject.quote(safe) + "}";
        }
    }

    private static int grantFlagsFromIntent(Intent intent) {
        if (intent == null) {
            return 0;
        }
        int flags = intent.getFlags();
        int out = 0;
        if ((flags & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) {
            out |= FLAG_READ;
        }
        if ((flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
            out |= FLAG_WRITE;
        }
        return out;
    }

    private static int grantFlagsFromPickerResult(Intent data) {
        int flags = data == null ? 0 : (data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
        return flags == 0 ? (FLAG_READ | FLAG_WRITE) : flags;
    }

    private final class Bridge {
        @JavascriptInterface
        public String getBootstrap() {
            JSONObject o = MainActivity.this.store.bootstrap();
            try {
                o.put("autoCheck", MainActivity.this.updateManager.isAutoCheck());
                o.put("repo", UpdateManager.REPO);
            } catch (Exception ignored) {
            }
            return o.toString();
        }

        @JavascriptInterface
        public void onPageReady() {
            MainActivity.this.webReady = true;
            MainActivity.this.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    MainActivity.this.handlePendingIntent();
                }
            });
        }

        @JavascriptInterface
        public void startExport(String payloadJson) {
            if (MainActivity.this.exportManager != null) {
                MainActivity.this.exportManager.startExport(payloadJson);
            }
        }

        @JavascriptInterface
        public void startDocumentExport(String payloadJson) {
            if (MainActivity.this.documentExportManager != null) {
                MainActivity.this.documentExportManager.startExport(payloadJson);
            }
        }

        @JavascriptInterface
        public void saveSettings(String json) {
            try {
                MainActivity.this.store.saveSettings(new JSONObject(json));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void setSystemBars(String mode, String background) {
            MainActivity.this.applySystemBars(mode, background);
        }

        @JavascriptInterface
        public String getSystemTheme() {
            return MainActivity.this.currentSystemTheme();
        }

        @JavascriptInterface
        public String getLanguage() {
            return MainActivity.this.store.getLanguage();
        }

        @JavascriptInterface
        public void pickFile() {
            MainActivity.this.launchFilePicker();
        }

        @JavascriptInterface
        public void pickFolder(String matchName) {
            MainActivity.this.launchFolderPicker(matchName == null ? "" : matchName);
        }

        @JavascriptInterface
        public void pickCreateFile(String markdown) {
            MainActivity.this.launchCreatePicker(markdown == null ? "" : markdown, true);
        }

        @JavascriptInterface
        public void saveDocument(final String markdown) {
            final AppStore.DocumentData doc = MainActivity.this.currentDoc;
            if (doc == null) {
                MainActivity.this.dispatchSaveFailure("当前没有可保存的文档。");
                return;
            }
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        AppStore.DocumentData updated = MainActivity.this.store.saveDocument(doc, markdown == null ? "" : markdown);
                        if (MainActivity.this.currentDoc == doc) {
                            MainActivity.this.currentDoc = updated;
                        }
                        JSONObject o = new JSONObject();
                        o.put("type", "saveResult");
                        o.put("ok", true);
                        o.put("doc", updated.toJson());
                        MainActivity.this.dispatch(o);
                    } catch (Exception e) {
                        MainActivity.this.dispatchSaveFailure(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void saveDocumentAs(String markdown) {
            MainActivity.this.launchCreatePicker(markdown == null ? "" : markdown, false);
        }

        @JavascriptInterface
        public void createInFolder(final String folderId, final String name, final String markdown) {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        AppStore.DocumentData created = MainActivity.this.store.createInFolder(folderId, name, markdown == null ? "" : markdown);
                        MainActivity.this.dispatchEditDocument(created, true);
                    } catch (Exception e) {
                        MainActivity.this.dispatchSaveFailure(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void openFolder(final String folderId) {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        AppStore.FolderScan scan = MainActivity.this.store.scanFolder(folderId);
                        JSONObject o = new JSONObject();
                        o.put("type", "folder");
                        o.put("folder", AppStore.folderPublicJson(scan.folder));
                        o.put("docs", AppStore.docEntriesJson(scan.docs));
                        o.put("bootstrap", MainActivity.this.store.bootstrap());
                        MainActivity.this.dispatch(o);
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void openRecent(final String key) {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        MainActivity.this.dispatchDocument(MainActivity.this.store.openRecent(key));
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void openLibraryDoc(final String folderId, final String relativePath) {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        MainActivity.this.dispatchDocument(MainActivity.this.store.loadLibrary(folderId, relativePath, ""));
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public String openRelativeDoc(String relativePath, String fragment) {
            try {
                AppStore.DocumentData doc = MainActivity.this.currentDoc;
                if (doc != null && doc.folderId != null) {
                    AppStore.DocumentData loaded = MainActivity.this.store.loadLibrary(doc.folderId, relativePath, fragment == null ? "" : fragment);
                    MainActivity.this.currentDoc = loaded;
                    return loaded.toJson().toString();
                }
                return MainActivity.this.errorJson("这个链接指向同文件夹中的另一篇文档，请先打开这篇文档所在的文件夹。");
            } catch (Exception e) {
                return MainActivity.this.errorJson(MainActivity.this.userMessage(e));
            }
        }

        @JavascriptInterface
        public boolean openRelativeAsset(String relativePath, final String mime) {
            final AppStore.DocumentData doc = MainActivity.this.currentDoc;
            if (doc == null || doc.folderId == null) {
                return false;
            }
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Uri uri = MainActivity.this.store.resolveTreeAssetUri(doc.folderId, relativePath);
                        String type = mime;
                        if (type == null || !type.startsWith("image/")) {
                            type = MainActivity.this.getContentResolver().getType(uri);
                        }
                        if (type == null || !type.startsWith("image/")) {
                            type = "image/*";
                        }
                        Intent intent = new Intent(Intent.ACTION_VIEW);
                        intent.setDataAndType(uri, type);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        MainActivity.this.startActivity(intent);
                    } catch (ActivityNotFoundException e) {
                        MainActivity.this.dispatchError("没有找到可以查看这张图片的应用。");
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
            return true;
        }

        @JavascriptInterface
        public String loadImageData(String folderId, String relativePath) {
            return MainActivity.this.store.loadTreeAssetData(folderId, relativePath);
        }

        @JavascriptInterface
        public void copyText(String text) {
            final String value = text == null ? "" : text;
            MainActivity.this.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager clipboard = (ClipboardManager) MainActivity.this.getSystemService(CLIPBOARD_SERVICE);
                        if (clipboard != null) {
                            clipboard.setPrimaryClip(ClipData.newPlainText("Quilldove", value));
                        }
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void removeFolder(final String folderId) {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        MainActivity.this.dispatch(MainActivity.this.store.removeFolder(folderId));
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void clearRecents() {
            MainActivity.this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        MainActivity.this.dispatch(MainActivity.this.store.clearRecents());
                    } catch (Exception e) {
                        MainActivity.this.dispatchError(MainActivity.this.userMessage(e));
                    }
                }
            });
        }

        @JavascriptInterface
        public void setAutoCheck(boolean enabled) {
            MainActivity.this.updateManager.setAutoCheck(enabled);
        }

        @JavascriptInterface
        public void checkForUpdates() {
            MainActivity.this.updateManager.check(true);
        }

        @JavascriptInterface
        public void checkForUpdatesAuto() {
            MainActivity.this.updateManager.check(false);
        }

        @JavascriptInterface
        public void downloadUpdate() {
            MainActivity.this.updateManager.download();
        }

        @JavascriptInterface
        public void cancelUpdateDownload() {
            MainActivity.this.updateManager.cancelDownload();
        }

        @JavascriptInterface
        public void installUpdate() {
            MainActivity.this.updateManager.install();
        }
    }

    private void launchFilePicker() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (destroyed || pickerOpen) {
                    return;
                }
                pickerOpen = true;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/*", "application/octet-stream", "application/markdown", "application/json"});
                    intent.addFlags(PERSIST_FLAGS);
                    startActivityForResult(intent, REQ_FILE);
                } catch (Exception e) {
                    pickerOpen = false;
                    dispatchError("无法打开系统文件选择器。");
                }
            }
        });
    }

    private void launchFolderPicker(final String matchName) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (destroyed || pickerOpen) {
                    return;
                }
                pendingFolderMatch = matchName == null ? "" : matchName;
                pickerOpen = true;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(PERSIST_FLAGS | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    startActivityForResult(intent, REQ_FOLDER);
                } catch (Exception e) {
                    pickerOpen = false;
                    pendingFolderMatch = "";
                    dispatchError("无法打开系统文件夹选择器。");
                }
            }
        });
    }

    private void launchCreatePicker(final String markdown, final boolean forNew) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (destroyed) {
                    return;
                }
                if (pickerOpen) {
                    if (forNew) {
                        dispatchPickerCancelled("create");
                    } else {
                        dispatchSaveCancelled();
                    }
                    return;
                }
                String suggested = AppText.t(MainActivity.this.store, "未命名.md");
                if (!forNew && currentDoc != null && !TextUtils.isEmpty(currentDoc.name)) {
                    suggested = currentDoc.name;
                }
                suggested = suggested.replace('/', '-').replace('\\', '-');
                if (!AppStore.isMarkdownName(suggested)) {
                    suggested = suggested + ".md";
                }
                if (forNew) {
                    pendingCreateMarkdown = markdown == null ? "" : markdown;
                } else {
                    pendingSaveMarkdown = markdown == null ? "" : markdown;
                }
                pickerOpen = true;
                try {
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("text/markdown");
                    intent.putExtra(Intent.EXTRA_TITLE, suggested);
                    intent.addFlags(PERSIST_FLAGS);
                    startActivityForResult(intent, forNew ? REQ_CREATE : REQ_SAVE_AS);
                } catch (Exception e) {
                    pickerOpen = false;
                    pendingCreateMarkdown = null;
                    pendingSaveMarkdown = null;
                    if (forNew) {
                        dispatchError("无法打开系统保存位置选择器。");
                    } else {
                        dispatchSaveFailure("无法打开系统保存位置选择器。");
                    }
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_AVATAR) {
            ValueCallback<Uri[]> callback = this.avatarFileCallback;
            this.avatarFileCallback = null;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            if (callback != null) callback.onReceiveValue(results);
            return;
        }
        if (this.documentExportManager != null
                && this.documentExportManager.onSavePickerResult(requestCode, resultCode, data)) {
            return;
        }
        if (requestCode == REQ_EXPORT_SAVE) {
            Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
            if (this.exportManager != null) this.exportManager.onSavePickerResult(uri);
            return;
        }
        if (requestCode != REQ_FILE && requestCode != REQ_FOLDER && requestCode != REQ_SAVE_AS && requestCode != REQ_CREATE) {
            return;
        }
        this.pickerOpen = false;
        boolean ok = resultCode == RESULT_OK && data != null && data.getData() != null;
        if (requestCode == REQ_FOLDER) {
            String match = this.pendingFolderMatch;
            this.pendingFolderMatch = "";
            if (ok) {
                handleFolderGrant(data.getData(), match, grantFlagsFromPickerResult(data));
            }
            return;
        }
        if (requestCode == REQ_FILE) {
            if (ok) {
                handleFileOpen(data.getData(), grantFlagsFromPickerResult(data));
            }
            return;
        }
        if (requestCode == REQ_SAVE_AS) {
            String markdown = this.pendingSaveMarkdown == null ? "" : this.pendingSaveMarkdown;
            this.pendingSaveMarkdown = null;
            if (!ok) {
                dispatchSaveCancelled();
                return;
            }
            handleSaveAs(data.getData(), grantFlagsFromPickerResult(data), markdown);
            return;
        }
        String markdown = this.pendingCreateMarkdown == null ? "" : this.pendingCreateMarkdown;
        this.pendingCreateMarkdown = null;
        if (!ok) {
            dispatchPickerCancelled("create");
            return;
        }
        handleCreate(data.getData(), grantFlagsFromPickerResult(data), markdown);
    }

    private void handleFileOpen(final Uri uri, final int flags) {
        this.io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    dispatchDocument(store.openUri(uri, true, "", flags));
                } catch (Exception e) {
                    dispatchError(userMessage(e));
                }
            }
        });
    }

    private void handleSaveAs(final Uri uri, final int flags, final String markdown) {
        this.io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    AppStore.DocumentData saved = store.saveDocumentAs(uri, markdown, flags);
                    currentDoc = saved;
                    JSONObject o = new JSONObject();
                    o.put("type", "saveResult");
                    o.put("ok", true);
                    o.put("doc", saved.toJson());
                    dispatch(o);
                } catch (Exception e) {
                    dispatchSaveFailure(userMessage(e));
                }
            }
        });
    }

    private void handleCreate(final Uri uri, final int flags, final String markdown) {
        this.io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    AppStore.DocumentData created = store.saveDocumentAs(uri, markdown, flags);
                    dispatchEditDocument(created, true);
                } catch (Exception e) {
                    dispatchError(userMessage(e));
                }
            }
        });
    }

    private void handleFolderGrant(final Uri uri, final String matchName, final int flags) {
        this.io.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    AppStore.Folder added = store.addFolder(uri, flags);
                    AppStore.FolderScan scan = store.scanFolder(added.id);
                    AppStore.DocumentData matched = null;
                    if (!TextUtils.isEmpty(matchName)) {
                        AppStore.DocEntry chosen = null;
                        int count = 0;
                        for (AppStore.DocEntry entry : scan.docs) {
                            if (entry.name.equalsIgnoreCase(matchName)) {
                                count++;
                                if (count == 1) {
                                    chosen = entry;
                                }
                            }
                        }
                        if (count == 1 && chosen != null) {
                            matched = store.loadLibrary(added.id, chosen.relativePath, "");
                        }
                    }
                    JSONObject o = new JSONObject();
                    o.put("type", "folderPicked");
                    o.put("folder", AppStore.folderPublicJson(scan.folder));
                    o.put("docs", AppStore.docEntriesJson(scan.docs));
                    o.put("bootstrap", store.bootstrap());
                    o.put("matchRequested", !TextUtils.isEmpty(matchName));
                    if (matched != null) {
                        currentDoc = matched;
                        o.put("matchedDoc", matched.toJson());
                    }
                    dispatch(o);
                } catch (Exception e) {
                    dispatchError(userMessage(e));
                }
            }
        });
    }

    private void handlePendingIntent() {
        Intent intent = this.pendingIntent;
        this.pendingIntent = null;
        if (intent == null || destroyed) {
            return;
        }
        handleIntent(intent);
    }

    private void handleIntent(final Intent intent) {
        if (intent == null) {
            return;
        }
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
            final Uri uri = intent.getData();
            final String fragment = uri.getFragment() == null ? "" : uri.getFragment();
            final int flags = grantFlagsFromIntent(intent);
            this.io.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        dispatchDocument(store.openUri(uri, true, fragment, flags));
                    } catch (Exception e) {
                        dispatchError(userMessage(e));
                    }
                }
            });
            return;
        }
        if (Intent.ACTION_SEND.equals(action) && intent.getType() != null && intent.getType().startsWith("text/")) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (TextUtils.isEmpty(text)) {
                return;
            }
            if (text.length() > 1000000) {
                dispatchError("分享的文本过长，暂时无法显示。");
                return;
            }
            AppStore.DocumentData doc = new AppStore.DocumentData();
            doc.title = AppText.t(this.store, "分享的文本");
            doc.name = AppText.t(this.store, "分享文本.md");
            doc.markdown = text;
            doc.pathLabel = AppText.t(this.store, "来自其他应用");
            doc.source = "share";
            doc.key = null;
            doc.writable = false;
            doc.size = text.getBytes(StandardCharsets.UTF_8).length;
            doc.modified = System.currentTimeMillis();
            dispatchDocument(doc);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (this.webReady) {
            handleIntent(intent);
        } else {
            this.pendingIntent = intent;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        dispatchSystemTheme(true);
        if (this.updateManager != null) {
            this.updateManager.onResume();
        }
    }

    @Override
    protected void onStop() {
        if (this.documentExportManager != null) {
            this.documentExportManager.onHostStop();
        }
        if (this.exportManager != null) {
            this.exportManager.onHostStop();
        }
        super.onStop();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        dispatchSystemTheme(true);
        if (this.exportManager != null) {
            this.exportManager.onHostConfigurationChanged();
        }
        if (this.documentExportManager != null) {
            this.documentExportManager.onHostConfigurationChanged();
        }
    }

    private void configureWindowInsets() {
        Window window = getWindow();
        window.addFlags(Integer.MIN_VALUE);
        window.setStatusBarColor(0);
        window.setNavigationBarColor(0);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            Api30.configureEdgeToEdge(window);
        }
        window.getDecorView().setSystemUiVisibility(window.getDecorView().getSystemUiVisibility() | 1792);
        this.rootView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View view, WindowInsets windowInsets) {
                if (Build.VERSION.SDK_INT >= 30) {
                    return Api30.applyInsets(view, windowInsets);
                }
                view.setPadding(0, windowInsets.getSystemWindowInsetTop(), 0, windowInsets.getSystemWindowInsetBottom());
                return windowInsets;
            }
        });
        this.rootView.requestApplyInsets();
    }

    private static final class Api30 {
        private Api30() {
        }

        static void configureEdgeToEdge(Window window) {
            window.setDecorFitsSystemWindows(false);
        }

        static WindowInsets applyInsets(View view, WindowInsets windowInsets) {
            Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return windowInsets;
        }

        static void setAppearance(Window window, boolean dark) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller == null) {
                return;
            }
            controller.setSystemBarsAppearance(dark ? 0 : 24, 24);
        }
    }

    private void applySystemBars(String mode, String background) {
        final boolean dark = "dark".equals(mode);
        int parsed;
        try {
            parsed = Color.parseColor(background);
        } catch (Exception e) {
            parsed = Color.parseColor(dark ? "#121313" : "#F4F0E7");
        }
        final int color = parsed;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (destroyed) {
                    return;
                }
                try {
                    Window window = getWindow();
                    window.addFlags(Integer.MIN_VALUE);
                    if (rootView != null) {
                        rootView.setBackgroundColor(color);
                    }
                    if (webView != null) {
                        webView.setBackgroundColor(color);
                    }
                    window.setStatusBarColor(0);
                    window.setNavigationBarColor(0);
                    View decorView = window.getDecorView();
                    int visibility = decorView.getSystemUiVisibility();
                    int base = visibility | 1792;
                    decorView.setSystemUiVisibility(base);
                    if (Build.VERSION.SDK_INT >= 30) {
                        Api30.setAppearance(window, dark);
                    } else if (dark) {
                        decorView.setSystemUiVisibility(base & ~8192 & ~16);
                    } else {
                        decorView.setSystemUiVisibility(base | 8192 | 16);
                    }
                } catch (Exception ignored) {
                }
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (this.exportManager != null && this.exportManager.handleBack()) {
            return;
        }
        if (this.documentExportManager != null && this.documentExportManager.handleBack()) {
            return;
        }
        if (this.webView == null || !this.webReady || this.destroyed) {
            super.onBackPressed();
            return;
        }
        try {
            this.webView.evaluateJavascript(
                    "(function(){try{return (window.__bridge&&window.__bridge.handleBack)?window.__bridge.handleBack():'exit';}catch(e){return 'exit';}})()",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            if (value == null || "null".equals(value) || "\"exit\"".equals(value)) {
                                finish();
                            }
                        }
                    });
        } catch (Exception e) {
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        this.destroyed = true;
        ValueCallback<Uri[]> pendingAvatar = this.avatarFileCallback;
        this.avatarFileCallback = null;
        if (pendingAvatar != null) {
            try {
                pendingAvatar.onReceiveValue(null);
            } catch (Exception ignored) {
            }
        }
        if (this.documentExportManager != null) {
            this.documentExportManager.destroy();
        }
        if (this.exportManager != null) {
            this.exportManager.destroy();
        }
        if (this.updateManager != null) {
            this.updateManager.onDestroy();
        }
        this.mainHandler.removeCallbacksAndMessages(null);
        if (this.io != null) {
            this.io.shutdownNow();
        }
        if (this.webView != null) {
            try {
                this.webView.removeJavascriptInterface("Android");
                this.webView.stopLoading();
                this.webView.loadUrl("about:blank");
                if (this.webView.getParent() instanceof ViewGroup) {
                    ((ViewGroup) this.webView.getParent()).removeView(this.webView);
                }
                this.webView.destroy();
            } catch (Exception ignored) {
            }
            this.webView = null;
        }
        super.onDestroy();
    }
}
