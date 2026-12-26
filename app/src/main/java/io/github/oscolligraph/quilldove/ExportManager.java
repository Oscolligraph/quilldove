package io.github.oscolligraph.quilldove;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;

/**
 * Quilldove 的 PNG 长图导出管线。
 *
 * 排版在独立的、不可导航的 WebView 中完成。页面按 devicePixelRatio 缩放到视口，
 * WebView 使用软件图层，按 1080×2048 的切片逐块绘制到 Canvas，再流式编码为单个
 * PNG 写入应用缓存。这样不依赖屏幕尺寸，也不会生成整张 1080×30000 的巨大位图。
 */
final class ExportManager {
    private static final String TAG = "QuilldoveExport";
    private static final String EXPORT_URL = "file:///android_asset/www/export.html";
    private static final String ASSET_PREFIX = "file:///android_asset/www/";
    private static final int EXPECTED_WIDTH = 1080;
    private static final int MAX_HEIGHT = 30000;
    private static final int MAX_PAGES = 20;
    private static final int RASTER_TILE_HEIGHT = 2048;
    private static final int PROGRESS_COLOR = Color.rgb(180, 75, 54);
    private static final long LAYOUT_TIMEOUT_MS = 90000L;
    private static final String GALLERY_RELATIVE_PATH = Environment.DIRECTORY_PICTURES + "/Quilldove";

    interface Listener {
        void onExportEvent(JSONObject event);
    }

    private final Activity activity;
    private final FrameLayout rootView;
    private final AppStore store;
    private final ExecutorService io;
    private final Handler mainHandler;
    private final Listener listener;

    private volatile String payloadJson;
    private volatile long sessionToken;
    private volatile boolean destroyed;
    private volatile PngStreamEncoder pngEncoder;

    private static final class Page {
        final int start;
        final int end;
        final int height;
        Page(int start, int end) {
            this.start = start;
            this.end = end;
            this.height = end - start;
        }
    }

    private boolean active;
    private boolean awaitingSavePicker;
    private boolean rendererAlive;
    private int tileHeight = RASTER_TILE_HEIGHT;
    private int totalHeight;
    private int currentPageIndex;
    private int totalTiles;
    private final List<Page> pages = new ArrayList<>();
    private final List<File> tempFiles = new ArrayList<>();
    private long[] pageBytes = new long[0];
    private int exportHeight;
    private int exportWidth = EXPECTED_WIDTH;
    private int background;
    private String suggestedName = "Quilldove-export.png";
    private long sessionStarted = 0L;
    private File tempFile;
    private FrameLayout exportLayer;
    private View hostContent;
    private WebView exportWebView;
    private AlertDialog progressDialog;
    private TextView progressMessage;
    private ProgressBar progressBar;
    private Runnable layoutTimeout;

    ExportManager(Activity activity, FrameLayout rootView, AppStore store, ExecutorService io, Listener listener) {
        this.activity = activity;
        this.rootView = rootView;
        this.store = store;
        this.io = io;
        this.mainHandler = new Handler(Looper.getMainLooper());
        this.listener = listener;
    }

    private String uiText(String zh) {
        return AppText.t(this.store, zh);
    }

    private String uiFormat(String template, Object... args) {
        return AppText.format(this.store, template, args);
    }

    boolean isActive() {
        return active;
    }

    /** Called from the "Android" JS bridge (a WebView JavaBridge thread). */
    void startExport(final String json) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                beginExport(json);
            }
        });
    }

    private void beginExport(String json) {
        if (destroyed) {
            return;
        }
        if (active) {
            emit(false, uiText("已有导出任务正在进行，请稍候。"), false, "busy");
            return;
        }
        if (json == null || json.length() == 0) {
            emit(false, uiText("导出数据不完整，请重试。"), false, "payload");
            return;
        }
        JSONObject payload;
        try {
            payload = new JSONObject(json);
        } catch (Exception e) {
            emit(false, uiText("导出数据无法读取，请重试。"), false, "payload");
            return;
        }
        this.payloadJson = json;
        this.sessionToken += 1L;
        this.active = true;
        this.awaitingSavePicker = false;
        this.exportHeight = 0;
        this.totalHeight = 0;
        this.currentPageIndex = 0;
        this.totalTiles = 0;
        this.exportWidth = EXPECTED_WIDTH;
        this.background = parseBackground(payload);
        this.suggestedName = buildSuggestedName(payload);
        this.sessionStarted = System.currentTimeMillis();
        this.tempFile = null;
        this.pages.clear();
        this.tempFiles.clear();
        this.pageBytes = new long[0];
        this.pngEncoder = null;
        showProgressDialog(uiText("正在排版和检查内容…"), true, 0);
        createRenderer();
        scheduleLayoutTimeout();
    }

    private int parseBackground(JSONObject payload) {
        try {
            if ("current".equals(payload.optString("style"))) {
                String bg = payload.optJSONObject("tokens") == null ? "" : payload.optJSONObject("tokens").optString("--bg", "");
                if (bg.matches("^#[0-9a-fA-F]{6}$")) return Color.parseColor(bg);
            }
        } catch (Exception ignored) {
        }
        return Color.parseColor("#FAF6ED");
    }

    private String buildSuggestedName(JSONObject payload) {
        String raw = payload.optString("suggestedName", "").trim();
        if (raw.length() == 0) raw = payload.optString("title", "").trim();
        if (raw.length() == 0) raw = uiText("Quilldove-长图");
        raw = raw.replaceAll("\\.[mM][dD]$", "");
        raw = raw.replaceAll("[\\\\/:*?\"<>|\\u0000-\\u001F]", "-");
        raw = raw.replaceAll("\\s+", " ").trim();
        raw = raw.replaceAll("\\.+$", "").trim();
        if (raw.length() == 0) raw = uiText("Quilldove-长图");
        if (raw.length() > 72) raw = raw.substring(0, 72).trim();
        if (!raw.toLowerCase().endsWith(".png")) raw = raw + ".png";
        return raw;
    }

    private void scheduleLayoutTimeout() {
        cancelLayoutTimeout();
        final long token = sessionToken;
        layoutTimeout = new Runnable() {
            @Override
            public void run() {
                if (active && token == sessionToken && rendererAlive && exportHeight == 0) {
                    failSession(uiText("排版超时，请重试或缩短文档。"), "timeout");
                }
            }
        };
        mainHandler.postDelayed(layoutTimeout, LAYOUT_TIMEOUT_MS);
    }

    private void cancelLayoutTimeout() {
        if (layoutTimeout != null) {
            mainHandler.removeCallbacks(layoutTimeout);
            layoutTimeout = null;
        }
    }

    private void createRenderer() {
        // 挡住并暂停阅读页的绘制，避免两个长页面同时占用 Chromium 的 tile 内存。
        if (rootView.getChildCount() > 0 && hostContent == null) {
            hostContent = rootView.getChildAt(0);
            hostContent.setVisibility(View.INVISIBLE);
        }
        exportLayer = new FrameLayout(activity);
        exportLayer.setBackgroundColor(background);
        FrameLayout.LayoutParams layerParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        rootView.addView(exportLayer, layerParams);

        WebView view = new WebView(activity);
        exportWebView = view;
        view.setBackgroundColor(background);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        view.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(EXPECTED_WIDTH, RASTER_TILE_HEIGHT);
        exportLayer.addView(view, params);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false);
        settings.setDatabaseEnabled(false);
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
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setTextZoom(100);
        // 软件绘制按 CSS 像素 × density 输出；让视口等于视图宽度，
        // 由 export.js 用 zoom=1/dpr 把 1080 px 版心精确映射到 1080 个物理像素。
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        if (Build.VERSION.SDK_INT >= 29) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        view.addJavascriptInterface(new ExportBridge(), "AndroidExport");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                Uri uri = request == null ? null : request.getUrl();
                return !(uri != null && uri.toString().startsWith(ASSET_PREFIX));
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !(url != null && url.startsWith(ASSET_PREFIX));
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                return filterRequest(request == null ? null : request.getUrl());
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    failSession(uiText("导出页面加载失败，请重试。"), "load");
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (!destroyed && active) {
                    failSession(uiText("导出渲染进程意外退出，请重试。"), "renderer");
                }
                return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, "console: " + message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
                return true;
            }
        });
        rendererAlive = true;
        Uri pageUri = Uri.parse(EXPORT_URL).buildUpon()
                .appendQueryParameter("lang", store.getLanguage())
                .build();
        view.loadUrl(pageUri.toString());
    }

    private WebResourceResponse filterRequest(Uri uri) {
        if (uri == null) return null;
        String scheme = uri.getScheme();
        String text = uri.toString();
        if ("data".equalsIgnoreCase(scheme) || "blob".equalsIgnoreCase(scheme) || "about".equalsIgnoreCase(scheme)) {
            return null;
        }
        if ("file".equalsIgnoreCase(scheme) && text.startsWith(ASSET_PREFIX)) {
            return null;
        }
        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    private void onRendererReady(final int width, final int height, final String pagesJson) {
        if (destroyed || !active || exportHeight != 0) return;
        if (width != EXPECTED_WIDTH) {
            failSession(uiText("长图版心宽度异常，已停止导出。"), "width");
            return;
        }
        if (height < 1 || height > MAX_HEIGHT * MAX_PAGES) {
            failSession(uiText("长图高度超出支持范围，已停止导出。"), "height");
            return;
        }
        List<Page> parsed;
        try {
            parsed = parsePages(pagesJson, height);
        } catch (Exception error) {
            Log.e(TAG, "invalid pages: " + pagesJson, error);
            failSession(uiText("长图分页信息无效，已停止导出。"), "pages");
            return;
        }
        if (Build.VERSION.SDK_INT < 29 && parsed.size() > 1) {
            failSession(uiFormat("当前 Android 版本一次只能另存一张图片；这篇长图需要 {0} 张。请升级到 Android 10 或以上版本后重试。",
                    parsed.size()), "legacy_pages");
            return;
        }
        cancelLayoutTimeout();
        exportWidth = width;
        exportHeight = height;
        totalHeight = height;
        pages.clear();
        pages.addAll(parsed);
        tempFiles.clear();
        for (int i = 0; i < pages.size(); i += 1) tempFiles.add(null);
        pageBytes = new long[pages.size()];
        totalTiles = 0;
        for (Page page : pages) totalTiles += tilesForPage(page);
        if (exportWebView == null) {
            failSession(uiText("导出渲染器不可用，请重试。"), "renderer");
            return;
        }
        startPage(0, sessionToken);
    }

    private List<Page> parsePages(String json, int height) throws Exception {
        JSONArray array = new JSONArray(json == null ? "[]" : json);
        if (array.length() < 1 || array.length() > MAX_PAGES) {
            throw new IllegalArgumentException("page count");
        }
        List<Page> result = new ArrayList<>();
        int cursor = 0;
        for (int i = 0; i < array.length(); i += 1) {
            JSONObject item = array.getJSONObject(i);
            int start = item.getInt("start");
            int end = item.getInt("end");
            int pageHeight = item.getInt("height");
            if (start != cursor || end <= start || end - start != pageHeight || pageHeight > MAX_HEIGHT) {
                throw new IllegalArgumentException("page bounds");
            }
            result.add(new Page(start, end));
            cursor = end;
        }
        if (cursor != height) throw new IllegalArgumentException("page coverage");
        return result;
    }

    private int tilesForPage(Page page) {
        return Math.max(1, (page.height + RASTER_TILE_HEIGHT - 1) / RASTER_TILE_HEIGHT);
    }

    private String progressText(int pageIndex, int tileIndex) {
        Page page = pages.get(pageIndex);
        int tiles = Math.max(1, (page.height + Math.min(RASTER_TILE_HEIGHT, page.height) - 1)
                / Math.min(RASTER_TILE_HEIGHT, page.height));
        if (pages.size() == 1) {
            return uiFormat("正在生成第 {0} / {1} 张切片…", tileIndex + 1, tiles);
        }
        return uiFormat("正在生成第 {0} / {1} 张（切片 {2} / {3}）…",
                pageIndex + 1, pages.size(), tileIndex + 1, tiles);
    }

    private int percentFor(int pageIndex, int tileIndex) {
        int done = 0;
        for (int i = 0; i < pageIndex && i < pages.size(); i += 1) done += tilesForPage(pages.get(i));
        return Math.min(98, Math.max(2, Math.round((done + tileIndex + 1) * 96f / Math.max(1, totalTiles))));
    }

    private void startPage(final int pageIndex, final long token) {
        if (!isSessionCurrent(token) || exportWebView == null || pageIndex < 0 || pageIndex >= pages.size()) return;
        currentPageIndex = pageIndex;
        Page page = pages.get(pageIndex);
        tileHeight = Math.min(RASTER_TILE_HEIGHT, page.height);
        ViewGroup.LayoutParams lp = exportWebView.getLayoutParams();
        lp.width = EXPECTED_WIDTH;
        lp.height = tileHeight;
        exportWebView.setLayoutParams(lp);
        exportWebView.requestLayout();
        updateProgressDialog(progressText(pageIndex, 0), false, percentFor(pageIndex, 0));
        // Give Chromium's software renderer a couple of frames after the
        // viewport height change and before the first scroll/draw.
        final WebView view = exportWebView;
        view.postOnAnimation(new Runnable() {
            @Override
            public void run() {
                if (!isSessionCurrent(token) || view != exportWebView) return;
                view.postOnAnimation(new Runnable() {
                    @Override
                    public void run() {
                        if (isSessionCurrent(token) && view == exportWebView) captureTile(pageIndex, 0, token);
                    }
                });
            }
        });
    }

    private boolean isSessionCurrent(long token) {
        return active && !destroyed && token == sessionToken;
    }

    private void captureTile(final int pageIndex, final int tileIndex, final long token) {
        if (!isSessionCurrent(token)) return;
        try {
            if (pageIndex < 0 || pageIndex >= pages.size()) return;
            final Page page = pages.get(pageIndex);
            final int pageTileHeight = Math.min(RASTER_TILE_HEIGHT, page.height);
            final int pageTiles = Math.max(1, (page.height + pageTileHeight - 1) / pageTileHeight);
            final int tileY = tileIndex * pageTileHeight;
            final int remaining = Math.min(pageTileHeight, page.height - tileY);
            final long globalY = (long) page.start + tileY;
            final int maxScroll = Math.max(0, totalHeight - pageTileHeight);
            final int scrollY = (int) Math.min(globalY, maxScroll);
            final int sourceOffset = (int) (globalY - scrollY);
            final WebView view = exportWebView;
            if (view == null) return;
            view.scrollTo(0, scrollY);
            view.invalidate();
            view.postOnAnimation(new Runnable() {
                @Override
                public void run() {
                    if (!isSessionCurrent(token) || view != exportWebView) return;
                    Bitmap bitmap = null;
                    try {
                        bitmap = Bitmap.createBitmap(EXPECTED_WIDTH, remaining, Bitmap.Config.ARGB_8888);
                        bitmap.setHasAlpha(false);
                        bitmap.eraseColor(background);
                        Canvas canvas = new Canvas(bitmap);
                        canvas.save();
                        canvas.translate(-view.getScrollX(), -view.getScrollY() - sourceOffset);
                        view.draw(canvas);
                        canvas.restore();
                    } catch (Throwable error) {
                        Log.e(TAG, "draw tile failed", error);
                        if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
                        failSession(uiText("生成图片时发生错误，请重试。"), "draw");
                        return;
                    }
                    final Bitmap readyBitmap = bitmap;
                    updateProgressDialog(progressText(pageIndex, tileIndex), false, percentFor(pageIndex, tileIndex));
                    io.execute(new Runnable() {
                        @Override
                        public void run() {
                            try {
                                if (!isSessionCurrent(token)) {
                                    readyBitmap.recycle();
                                    return;
                                }
                                if (pngEncoder == null) {
                                    File dir = new File(activity.getCacheDir(), "exports");
                                    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("cache dir");
                                    File target = new File(dir, "quilldove-" + sessionStarted + "-" + token
                                            + "-p" + (pageIndex + 1) + ".png");
                                    tempFiles.set(pageIndex, target);
                                    pngEncoder = new PngStreamEncoder(target, exportWidth, page.height,
                                            new PngStreamEncoder.CancelCheck() {
                                                @Override
                                                public boolean isCancelled() {
                                                    return !isSessionCurrent(token);
                                                }
                                            });
                                }
                                PngStreamEncoder encoder = pngEncoder;
                                if (encoder == null) throw new IllegalStateException("png encoder unavailable");
                                encoder.writeBitmap(readyBitmap);
                                if (!isSessionCurrent(token)) return;
                                if (tileIndex + 1 < pageTiles) {
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            if (isSessionCurrent(token)) captureTile(pageIndex, tileIndex + 1, token);
                                        }
                                    });
                                } else {
                                    encoder.finish();
                                    encoder.close();
                                    if (pngEncoder == encoder) pngEncoder = null;
                                    finishPage(pageIndex, token);
                                }
                            } catch (PngStreamEncoder.CancelledException cancelled) {
                                // Cancellation cleanup owns the temp file and closes the encoder.
                            } catch (Throwable error) {
                                if (isSessionCurrent(token)) {
                                    Log.e(TAG, "encode tile failed", error);
                                    mainHandler.post(new Runnable() {
                                        @Override
                                        public void run() {
                                            if (isSessionCurrent(token)) failSession(uiText("写入图片时发生错误，请重试。"), "encode");
                                        }
                                    });
                                }
                            } finally {
                                if (readyBitmap != null && !readyBitmap.isRecycled()) readyBitmap.recycle();
                            }
                        }
                    });
                }
            });
        } catch (Throwable error) {
            Log.e(TAG, "capture setup failed", error);
            failSession(uiText("写入图片时发生错误，请重试。"), "encode");
        }
    }

    /** Runs on the single export IO thread after the last tile of a page was encoded. */
    private void finishPage(final int pageIndex, final long token) {
        if (!isSessionCurrent(token)) return;
        try {
            if (pageIndex < 0 || pageIndex >= pages.size()) throw new IllegalStateException("page missing");
            final Page page = pages.get(pageIndex);
            File file = tempFiles.get(pageIndex);
            if (file == null || !file.isFile() || file.length() < 32) throw new IllegalStateException("empty png");
            PngValidator.validate(file, exportWidth, page.height);
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
            if (opts.outWidth != exportWidth || opts.outHeight != page.height) {
                throw new IllegalStateException("PNG bounds mismatch: " + opts.outWidth + "x" + opts.outHeight);
            }
            pageBytes[pageIndex] = file.length();
            if (pageIndex + 1 < pages.size()) {
                final int nextPage = pageIndex + 1;
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (isSessionCurrent(token)) startPage(nextPage, token);
                    }
                });
            } else {
                long totalBytes = 0L;
                for (long bytes : pageBytes) totalBytes += bytes;
                final long readyBytes = totalBytes;
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (isSessionCurrent(token)) startSaving(token, readyBytes);
                    }
                });
            }
        } catch (Throwable error) {
            Log.e(TAG, "finish page failed", error);
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (isSessionCurrent(token)) failSession(uiText("图片文件校验失败，请重试。"), "verify");
                }
            });
        }
    }

    /** Main thread: every page is encoded and validated. Save to the gallery by default. */
    private void startSaving(final long token, final long bytes) {
        if (!isSessionCurrent(token)) return;
        cancelLayoutTimeout();
        if (Build.VERSION.SDK_INT < 29) {
            // Only one page reaches here on Android 8/9 (checked in onRendererReady).
            tempFile = tempFiles.isEmpty() ? null : tempFiles.get(0);
            launchSavePicker(token, bytes);
            return;
        }
        // PNGs have been fully generated and verified. Release the renderer
        // before saving so the app does not retain an extra WebView.
        destroyRenderer();
        showProgressDialog(pages.size() > 1
                ? uiFormat("正在保存 {0} / {1} 张到相册…", 1, pages.size())
                : uiText("正在保存到相册…"), false, 50);
        io.execute(new Runnable() {
            @Override
            public void run() {
                saveToGallery(token);
            }
        });
    }

    private void launchSavePicker(final long token, final long bytes) {
        if (!isSessionCurrent(token)) return;
        // Legacy Android 8/9 (or an explicit fallback) asks the user where to
        // save the already verified PNG.
        cancelLayoutTimeout();
        dismissProgressDialog();
        awaitingSavePicker = true;
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/png");
            intent.putExtra(Intent.EXTRA_TITLE, suggestedName);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            activity.startActivityForResult(intent, MainActivity.REQ_EXPORT_SAVE);
        } catch (Exception error) {
            awaitingSavePicker = false;
            failSession(uiText("无法打开保存位置选择器，已取消导出。"), "picker");
        }
    }

    private String galleryName(int index, int count) {
        if (count <= 1) return suggestedName;
        String base = suggestedName;
        if (base.toLowerCase(Locale.ROOT).endsWith(".png")) {
            base = base.substring(0, base.length() - 4);
        }
        return base + "-" + String.format(Locale.ROOT, "%02d", index + 1) + ".png";
    }

    /** Runs on the export IO thread. Writes every verified page into Pictures/Quilldove. */
    private void saveToGallery(final long token) {
        final List<File> sources = new ArrayList<>(tempFiles);
        final int count = sources.size();
        final ContentResolver resolver = activity.getContentResolver();
        final List<Uri> created = new ArrayList<>();
        long savedBytes = 0L;
        try {
            if (count < 1) throw new IOException("no pages");
            for (int i = 0; i < count; i += 1) {
                if (!isSessionCurrent(token)) throw new CopyCancelledException();
                final int pageNumber = i + 1;
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (!isSessionCurrent(token)) return;
                        String label = count > 1
                                ? uiFormat("正在保存第 {0} / {1} 张到相册…", pageNumber, count)
                                : uiText("正在保存到相册…");
                        updateProgressDialog(label, false, Math.min(98, 50 + Math.round(pageNumber * 48f / count)));
                    }
                });
                File source = sources.get(i);
                if (source == null || !source.isFile()) throw new IOException("missing page file");
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, galleryName(i, count));
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, GALLERY_RELATIVE_PATH);
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
                Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("MediaStore insert failed");
                created.add(uri);
                copyFileToUri(source, uri, token);
                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (resolver.update(uri, done, null, null) <= 0) throw new IOException("MediaStore finalize failed");
                savedBytes += source.length();
            }
            // Cancellation may arrive between the last page's finalize and the
            // posted success callback. Delete every page we just inserted rather
            // than reporting a cancelled export with orphaned gallery files.
            if (!isSessionCurrent(token)) throw new CopyCancelledException();
            final long total = savedBytes;
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (isSessionCurrent(token)) finishSuccess(token, total, true, count);
                }
            });
        } catch (CopyCancelledException cancelled) {
            deleteUris(created);
        } catch (Throwable error) {
            Log.e(TAG, "save to gallery failed", error);
            deleteUris(created);
            if (isSessionCurrent(token)) {
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (isSessionCurrent(token)) {
                            failSession(uiText("保存到相册失败，请确认设备有可用存储空间后重试。"), "gallery");
                        }
                    }
                });
            }
        }
    }

    private void copyFileToUri(File source, Uri uri, long token) throws IOException, CopyCancelledException {
        InputStream in = null;
        OutputStream out = null;
        long copied = 0L;
        try {
            in = new BufferedInputStream(new FileInputStream(source), 262144);
            OutputStream opened = activity.getContentResolver().openOutputStream(uri, "w");
            if (opened == null) throw new IOException("no output stream");
            out = new BufferedOutputStream(opened, 262144);
            byte[] buffer = new byte[262144];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (!isSessionCurrent(token)) throw new CopyCancelledException();
                out.write(buffer, 0, n);
                copied += n;
            }
            out.flush();
            if (copied != source.length()) throw new IOException("short copy");
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) { }
            try { if (out != null) out.close(); } catch (Exception ignored) { }
        }
    }

    private void deleteUris(List<Uri> uris) {
        for (Uri uri : uris) {
            try { activity.getContentResolver().delete(uri, null, null); } catch (Exception ignored) { }
        }
    }

    private static final class CopyCancelledException extends Exception {}

    void onSavePickerResult(final Uri uri) {
        if (!active || !awaitingSavePicker) return;
        awaitingSavePicker = false;
        final long token = sessionToken;
        if (uri == null) {
            finishCancelled(token, uiText("已取消导出，未保存图片。"));
            return;
        }
        showProgressDialog(uiText("正在保存到所选位置…"), true, 0);
        io.execute(new Runnable() {
            @Override
            public void run() {
                copyToUri(uri, token);
            }
        });
    }

    /** Runs on the export IO thread. */
    private void copyToUri(Uri uri, final long token) {
        File source = tempFile;
        boolean ok = false;
        boolean cancelled = false;
        long copied = 0;
        String errorMessage = null;
        InputStream in = null;
        OutputStream out = null;
        try {
            if (source == null || !source.isFile()) throw new IllegalStateException("missing temp png");
            in = new BufferedInputStream(new FileInputStream(source), 262144);
            out = activity.getContentResolver().openOutputStream(uri, "w");
            if (out == null) throw new IllegalStateException("no output stream");
            out = new BufferedOutputStream(out, 262144);
            byte[] buffer = new byte[262144];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (!isSessionCurrent(token)) {
                    cancelled = true;
                    break;
                }
                out.write(buffer, 0, n);
                copied += n;
            }
            if (cancelled) {
                try { out.flush(); } catch (Exception ignored) { }
            } else {
                out.flush();
                ok = true;
            }
        } catch (Throwable error) {
            Log.e(TAG, "copy export failed", error);
            errorMessage = uiText("保存 PNG 长图失败，请重试。");
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) { }
            try { if (out != null) out.close(); } catch (Exception ignored) { }
        }
        if (cancelled) {
            try { activity.getContentResolver().delete(uri, null, null); } catch (Exception ignored) { }
        }
        final boolean success = ok;
        final boolean wasCancelled = cancelled;
        final long bytes = copied;
        final String message = errorMessage;
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (!isSessionCurrent(token)) return;
                if (wasCancelled) {
                    finishCancelled(token, uiText("已取消导出，未保存图片。"));
                } else if (success) {
                    finishSuccess(token, bytes, false, 1);
                } else {
                    failSession(message == null ? uiText("保存 PNG 长图失败，请重试。") : message, "save");
                }
            }
        });
    }

    private void finishSuccess(long token, long bytes, boolean savedToGallery, int pageCount) {
        if (!isSessionCurrent(token)) return;
        int width = exportWidth;
        int height = totalHeight;
        JSONObject payload;
        try {
            payload = new JSONObject(payloadJson == null ? "{}" : payloadJson);
        } catch (Exception e) {
            payload = new JSONObject();
        }
        try {
            payload.put("width", width);
            payload.put("height", height);
            payload.put("bytes", bytes);
            payload.put("pageCount", pageCount);
            payload.put("savedToGallery", savedToGallery);
            payload.put("ok", true);
            payload.put("cancelled", false);
            payload.put("message", pageCount > 1
                    ? uiFormat("已保存 PNG 长图（共 {0} 张）。", pageCount)
                    : uiText("已保存 PNG 长图。"));
            payload.put("type", "exportResult");
        } catch (Exception ignored) {
        }
        cleanupSession();
        safeEmit(payload);
    }

    private void finishCancelled(long token, String message) {
        if (!isSessionCurrent(token)) return;
        cleanupSession();
        emit(false, message, true, null);
    }

    private void failSession(String message, String code) {
        if (!active) return;
        cleanupSession();
        emit(false, message, false, code);
    }

    void cancelByUser() {
        if (!active || destroyed) return;
        if (awaitingSavePicker) return; // the document picker owns the UI at this point
        finishCancelled(sessionToken, uiText("已取消导出，未保存图片。"));
    }

    /**
     * The activity handles orientation by itself (see AndroidManifest configChanges),
     * so onStop is not called. Stop a running render before the overlay is re-laid out;
     * an already-open system save picker is allowed to finish normally.
     */
    void onHostConfigurationChanged() {
        if (!active || destroyed) return;
        if (awaitingSavePicker) return;
        finishCancelled(sessionToken, uiText("屏幕方向已改变，当前导出已取消，临时文件已清理。"));
    }

    /** MainActivity back press fallback while the native progress dialog is showing. */
    boolean handleBack() {
        if (!active || awaitingSavePicker) return false;
        cancelByUser();
        return true;
    }

    void onHostStop() {
        if (destroyed || !active) return;
        if (awaitingSavePicker) return;
        if (rendererAlive || tempFile != null || hasTempFiles()) {
            failSession(uiText("应用已切到后台，当前导出已取消，临时文件已清理。"), "background");
        }
    }

    void destroy() {
        destroyed = true;
        sessionToken += 1L;
        active = false;
        awaitingSavePicker = false;
        cancelLayoutTimeout();
        dismissProgressDialog();
        destroyRenderer();
        closeAndDeleteTemp();
        payloadJson = null;
    }

    private void cleanupSession() {
        sessionToken += 1L;
        active = false;
        awaitingSavePicker = false;
        cancelLayoutTimeout();
        dismissProgressDialog();
        destroyRenderer();
        closeAndDeleteTemp();
        payloadJson = null;
    }

    private void closeAndDeleteTemp() {
        PngStreamEncoder encoder = pngEncoder;
        pngEncoder = null;
        if (encoder != null) encoder.abortQuietly();
        List<File> files = new ArrayList<>(tempFiles);
        if (tempFile != null) files.add(tempFile);
        tempFile = null;
        for (File file : files) {
            if (file != null && file.exists()) {
                // Deletion is cheap and idempotent; it also runs after "success" so
                // no export copy is left behind in the app cache. Keep the list until
                // the next export starts: IO callbacks from this session may still be
                // unwinding and safely compare the session token before touching it.
                if (!file.delete()) file.deleteOnExit();
            }
        }
    }

    private boolean hasTempFiles() {
        for (File file : tempFiles) {
            if (file != null) return true;
        }
        return false;
    }

    private void destroyRenderer() {
        rendererAlive = false;
        WebView view = exportWebView;
        exportWebView = null;
        if (view != null) {
            try {
                view.removeJavascriptInterface("AndroidExport");
                view.stopLoading();
                if (view.getParent() instanceof ViewGroup) {
                    ((ViewGroup) view.getParent()).removeView(view);
                }
                view.destroy();
            } catch (Exception ignored) {
            }
        }
        FrameLayout layer = exportLayer;
        exportLayer = null;
        if (layer != null && layer.getParent() instanceof ViewGroup) {
            try { ((ViewGroup) layer.getParent()).removeView(layer); } catch (Exception ignored) { }
        }
        if (hostContent != null) {
            try { hostContent.setVisibility(View.VISIBLE); } catch (Exception ignored) { }
            hostContent = null;
        }
    }

    private void showProgressDialog(String message, boolean indeterminate, int percent) {
        if (destroyed || activity.isFinishing()) return;
        if (progressDialog == null) {
            LinearLayout box = new LinearLayout(activity);
            box.setOrientation(LinearLayout.VERTICAL);
            int padH = dp(24);
            box.setPadding(padH, dp(8), padH, dp(2));

            progressMessage = new TextView(activity);
            progressMessage.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
            progressMessage.setTextColor(Color.rgb(59, 53, 45));
            progressMessage.setLineSpacing(0f, 1.15f);
            box.addView(progressMessage, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            progressBar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
            progressBar.setMax(100);
            LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            barParams.topMargin = dp(18);
            box.addView(progressBar, barParams);

            AlertDialog.Builder builder = new AlertDialog.Builder(activity);
            builder.setTitle(uiText("导出 PNG 长图"));
            builder.setView(box);
            builder.setNegativeButton(uiText("取消"), new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            cancelByUser();
                        }
                    });
                }
            });
            builder.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface dialog) {
                    mainHandler.post(new Runnable() {
                        @Override
                        public void run() {
                            cancelByUser();
                        }
                    });
                }
            });
            progressDialog = builder.create();
            progressDialog.setCanceledOnTouchOutside(false);
            progressDialog.show();
            try {
                progressDialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(PROGRESS_COLOR);
            } catch (Exception ignored) { }
        }
        applyProgress(message, indeterminate, percent);
    }

    private void applyProgress(String message, boolean indeterminate, int percent) {
        if (progressMessage != null) progressMessage.setText(message);
        if (progressBar != null) {
            progressBar.setIndeterminate(indeterminate);
            if (!indeterminate) progressBar.setProgress(Math.max(0, Math.min(100, percent)));
        }
    }

    private void updateProgressDialog(final String message, final boolean indeterminate, final int percent) {
        if (!active || destroyed) return;
        if (Looper.myLooper() == Looper.getMainLooper()) {
            applyProgress(message, indeterminate, percent);
        } else {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (active && !destroyed) applyProgress(message, indeterminate, percent);
                }
            });
        }
    }

    private void dismissProgressDialog() {
        AlertDialog dialog = progressDialog;
        progressDialog = null;
        progressMessage = null;
        progressBar = null;
        if (dialog != null) {
            try { dialog.dismiss(); } catch (Exception ignored) { }
        }
    }

    private void emit(boolean ok, String message, boolean cancelled, String code) {
        JSONObject event = new JSONObject();
        try {
            event.put("type", "exportResult");
            event.put("ok", ok);
            event.put("cancelled", cancelled);
            event.put("message", message == null ? "" : message);
            if (code != null) event.put("code", code);
        } catch (Exception ignored) {
        }
        safeEmit(event);
    }

    private void safeEmit(JSONObject event) {
        try {
            if (listener != null) listener.onExportEvent(event);
        } catch (Exception e) {
            Log.w(TAG, "dispatch export event failed", e);
        }
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private final class ExportBridge {
        @JavascriptInterface
        public String getPayload() {
            return payloadJson == null ? "{}" : payloadJson;
        }

        @JavascriptInterface
        public String loadImageData(String folderId, String relativePath) {
            try {
                String data = store == null ? "" : store.loadTreeAssetData(folderId, relativePath);
                return data == null ? "" : data;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void ready(final int width, final int height, final String pagesJson) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (!destroyed) onRendererReady(width, height, pagesJson);
                }
            });
        }

        @JavascriptInterface
        public void fail(final String code, final String message) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (destroyed || !active) return;
                    String safe = message == null || message.length() == 0
                            ? uiText("长图排版失败，请重试。") : message;
                    failSession(safe, code == null ? "render" : code);
                }
            });
        }
    }
}
