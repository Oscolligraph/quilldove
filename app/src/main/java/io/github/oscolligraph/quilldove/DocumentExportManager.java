package io.github.oscolligraph.quilldove;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.DocExportPrintCallbacks;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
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

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Holds the native half of the "export as Word / PDF" feature.
 *
 * <p>Word flow: the hidden export page builds the OOXML package in JS and streams it in
 * base64 chunks through {@code AndroidDocExport.writeChunk(...)}; native appends each chunk
 * to a cache-dir {@code doc-export-<token>.docx}, then {@code ready(meta)} validates the ZIP
 * and saves it. PDF flow: after {@code ready(meta)} native prints the same hidden page with
 * {@link WebView#createPrintDocumentAdapter(String)} (ISO A4, colour, 300 dpi, no native
 * margins — page margins come from the CSS {@code @page} rule) into a cache-dir PDF, checks
 * the {@code %PDF-} / {@code %%EOF} markers and the page count with {@link PdfRenderer}, then
 * saves it.</p>
 *
 * <p>Everything here runs on the UI thread except chunk writing (JS bridge thread) and
 * validation / saving (the shared single-thread IO executor). A monotonically increasing
 * {@code sessionToken} plus {@code active} / {@code destroyed} guards makes late callbacks
 * from a previous session harmless.</p>
 *
 * <p>MainActivity wiring (not done here): construct with
 * {@code new DocumentExportManager(this, rootView, store, io, listener)} where the listener
 * calls {@code dispatch(event)}; route the doc-export payload to {@link #startExport(String)};
 * forward {@code onActivityResult} for {@link #REQ_DOC_EXPORT_SAVE} to
 * {@link #onSavePickerResult(int, int, Intent)}; call {@link #onHostStop()},
 * {@link #onHostConfigurationChanged()}, {@link #handleBack()} and {@link #destroy()}
 * exactly like the PNG export manager.</p>
 */
@SuppressWarnings({"deprecation", "unused"})
public final class DocumentExportManager {
    private static final String TAG = "QuilldoveDocExport";

    /** requestCode used for the API &lt; 29 ACTION_CREATE_DOCUMENT save picker. */
    public static final int REQ_DOC_EXPORT_SAVE = 1006;

    private static final String DOC_EXPORT_URL = "file:///android_asset/www/doc-export.html";
    private static final String ASSET_PREFIX = "file:///android_asset/www/";
    private static final String BRIDGE_NAME = "AndroidDocExport";

    private static final String FORMAT_WORD = "word";
    private static final String FORMAT_PDF = "pdf";
    private static final String MIME_WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    private static final String MIME_PDF = "application/pdf";

    private static final String DOWNLOAD_SUBDIR = "Quilldove";
    private static final int MAX_PDF_PAGES = 300;
    private static final int MAX_NAME_CHARS = 90;
    private static final int COPY_BUFFER_SIZE = 256 * 1024;
    private static final int MAX_MESSAGE_CHARS = 300;

    /** Result channel to MainActivity: always invoked on the main thread. */
    public interface Listener {
        void onExportEvent(JSONObject event);
    }

    private final Activity activity;
    private final FrameLayout rootView;
    private final AppStore store;
    private final ExecutorService io;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Listener listener;

    /** Guards {@link #wordStream} / {@link #wordBytes} against the bridge thread and cleanup. */
    private final Object writeLock = new Object();
    private FileOutputStream wordStream;
    private long wordBytes;

    private volatile long sessionToken;
    private volatile boolean active;
    private volatile boolean destroyed;
    private boolean awaitingSavePicker;
    private volatile String payloadJson;

    /** Current document session metadata (written on main before the page is loaded). */
    private volatile String docFormat = FORMAT_WORD;
    /** AppStore language captured when this export started; never re-read mid-session. */
    private volatile String sessionLanguage = DocumentExportText.ZH_CN;
    private String docTitle = "";
    private String suggestedName = "";
    private String displayName = "";
    private volatile File tempFile;

    private boolean wordReady;
    private boolean printing;
    /** True once onLayoutFinished for the current PDF session has been consumed. */
    private boolean pdfLayoutHandled;
    private CancellationSignal printSignal;
    private ParcelFileDescriptor printPfd;

    /** Values captured when the SAF picker was opened, consumed by onSavePickerResult. */
    private long pendingBytes;
    private int pendingPageCount;

    private WebView exportWebView;
    private FrameLayout exportLayer;
    private View hostContent;

    private AlertDialog progressDialog;
    private TextView progressMessage;
    private ProgressBar progressBar;

    public DocumentExportManager(Activity activity, FrameLayout rootView, AppStore store,
                                 ExecutorService io, Listener listener) {
        this.activity = activity;
        this.rootView = rootView;
        this.store = store;
        this.io = io;
        this.listener = listener;
    }

    // ------------------------------------------------------------------------------------
    // Public API used by MainActivity
    // ------------------------------------------------------------------------------------

    /** Starts a document export from any thread. Re-entrant calls fail fast with code "busy". */
    public void startExport(final String payloadJson) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                beginExport(payloadJson);
            }
        });
    }

    /** Returns true when this requestCode belongs to the document export save picker. */
    public boolean onSavePickerResult(final int requestCode, final int resultCode, final Intent data) {
        if (requestCode != REQ_DOC_EXPORT_SAVE) return false;
        if (Looper.myLooper() == Looper.getMainLooper()) {
            handleSavePickerResult(resultCode, data);
        } else {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    handleSavePickerResult(resultCode, data);
                }
            });
        }
        return true;
    }

    /** Back press: cancel a running export (but never the system save picker). */
    public boolean handleBack() {
        if (destroyed || !active || awaitingSavePicker) return false;
        cancelByUser();
        return true;
    }

    /** Host went to the background. Keeps waiting while the SAF picker is in front. */
    public void onHostStop() {
        if (destroyed || !active || awaitingSavePicker) return;
        failSession(DocumentExportText.background(sessionLanguage), "background");
    }

    /** Host configuration changed. Keeps waiting while the SAF picker is in front. */
    public void onHostConfigurationChanged() {
        if (destroyed || !active || awaitingSavePicker) return;
        finishCancelled(sessionToken, DocumentExportText.rotation(sessionLanguage));
    }

    /** Negative button / dialog cancel. */
    public void cancelByUser() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    cancelByUser();
                }
            });
            return;
        }
        if (destroyed || !active || awaitingSavePicker) return;
        cancelPrint();
        finishCancelled(sessionToken, DocumentExportText.cancelled(sessionLanguage));
    }

    /** MainActivity onDestroy: silent teardown, no event. */
    public void destroy() {
        destroyed = true;
        sessionToken += 1L;
        active = false;
        awaitingSavePicker = false;
        pendingBytes = 0;
        pendingPageCount = 0;
        cancelPrint();
        dismissProgressDialog();
        destroyRenderer();
        closeWordStream();
        deleteTempFile();
        payloadJson = null;
        mainHandler.removeCallbacksAndMessages(null);
    }

    public boolean isActive() {
        return active && !destroyed;
    }

    // ------------------------------------------------------------------------------------
    // Session start
    // ------------------------------------------------------------------------------------

    private void beginExport(String json) {
        if (destroyed) return;
        final String language = languageForPayload(json);
        if (active) {
            emitBusy(guessFormat(json), language);
            return;
        }
        if (json == null || json.trim().isEmpty()) {
            emitFailure(guessFormat(json), "payload", DocumentExportText.payloadEmpty(language));
            return;
        }
        JSONObject payload;
        try {
            payload = new JSONObject(json);
        } catch (Exception e) {
            Log.w(TAG, "startExport: invalid payload json", e);
            emitFailure(guessFormat(json), "payload", DocumentExportText.payload(language));
            return;
        }
        String format = normalizeFormat(optString(payload, "format"));
        if (format == null) {
            emitFailure(FORMAT_WORD, "payload", DocumentExportText.format(language));
            return;
        }
        String title = optString(payload, "title").replaceAll("\\s+", " ").trim();
        String requestedName = optString(payload, "suggestedName");
        String safeName = sanitizeFileName(requestedName, format, title, language);

        final File cacheDir = activity.getCacheDir();
        if (cacheDir == null || !cacheDir.isDirectory()) {
            emitFailure(format, "storage", DocumentExportText.temp(language));
            return;
        }

        long token = sessionToken + 1L;
        sessionToken = token;
        docFormat = format;
        sessionLanguage = language;
        docTitle = title;
        suggestedName = safeName;
        displayName = safeName;
        awaitingSavePicker = false;
        wordReady = false;
        printing = false;
        pdfLayoutHandled = false;
        pendingBytes = 0;
        pendingPageCount = 0;
        wordBytes = 0;
        closeWordStream();
        deleteTempFile();
        tempFile = null;
        payloadJson = json;

        final File target = new File(cacheDir,
                "doc-export-" + token + (FORMAT_WORD.equals(format) ? ".docx" : ".pdf"));
        if (target.exists()) {
            //noinspection ResultOfMethodCallIgnored
            target.delete();
        }
        tempFile = target;

        if (FORMAT_WORD.equals(format)) {
            try {
                synchronized (writeLock) {
                    wordStream = new FileOutputStream(target, false);
                }
            } catch (Exception e) {
                Log.e(TAG, "cannot create temp docx", e);
                tempFile = null;
                payloadJson = null;
                deleteTempFile();
                emitFailure(format, "storage", DocumentExportText.temp(language));
                return;
            }
        }

        active = true;
        showProgressDialog(DocumentExportText.preparing(language), true, 0);
        createRenderer();
    }

    private void createRenderer() {
        if (destroyed || !active) return;
        if (rootView == null) {
            failSession(DocumentExportText.pageLoad(sessionLanguage), "load");
            return;
        }
        if (rootView.getChildCount() > 0 && hostContent == null) {
            View first = rootView.getChildAt(0);
            if (first != null) {
                hostContent = first;
                try {
                    hostContent.setVisibility(View.INVISIBLE);
                } catch (Exception ignored) { }
            }
        }
        final FrameLayout layer = new FrameLayout(activity);
        layer.setBackgroundColor(Color.WHITE);
        layer.setClickable(true);
        layer.setElevation(dp(24));
        try {
            layer.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        } catch (Exception ignored) { }
        exportLayer = layer;
        rootView.addView(layer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        final WebView view = new WebView(activity);
        exportWebView = view;
        view.setBackgroundColor(Color.WHITE);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        layer.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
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
        // doc-export.html declares <meta name="viewport" content="width=794">; the page is
        // 210 mm wide with 31.8 mm side padding, matching the CSS @page content box.
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        if (Build.VERSION.SDK_INT >= 29) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(false);
        }

        view.addJavascriptInterface(new DocExportBridge(), BRIDGE_NAME);
        view.setWebViewClient(new DocWebViewClient());
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                if (message != null) {
                    Log.d(TAG, "console: " + message.message() + " (" + message.sourceId()
                            + ":" + message.lineNumber() + ")");
                }
                return true;
            }
        });
        view.loadUrl(exportUrl(sessionLanguage));
    }

    // ------------------------------------------------------------------------------------
    // JS bridge (called on the WebView's JavaScript bridge thread)
    // ------------------------------------------------------------------------------------

    private final class DocExportBridge {
        @JavascriptInterface
        public String getPayload() {
            String json = payloadJson;
            return json == null ? "{}" : json;
        }

        @JavascriptInterface
        public String loadImageData(String folderId, String relativePath) {
            try {
                if (store == null || folderId == null || relativePath == null) return "";
                String data = store.loadTreeAssetData(folderId, relativePath);
                return data == null ? "" : data;
            } catch (Exception e) {
                Log.w(TAG, "loadImageData failed", e);
                return "";
            }
        }

        /**
         * Appends one base64 chunk to the temporary .docx. Synchronous and serialized by the
         * WebView bridge; returns false when the session was cancelled or the write failed so
         * the page can stop and report the error.
         */
        @JavascriptInterface
        public boolean writeChunk(String chunk) {
            final long token = sessionToken;
            if (chunk == null || !active || destroyed || token != sessionToken) return false;
            if (!FORMAT_WORD.equals(docFormat)) return false;
            final byte[] bytes;
            try {
                bytes = Base64.decode(chunk, Base64.DEFAULT);
            } catch (Throwable t) {
                Log.w(TAG, "writeChunk: invalid base64 chunk", t);
                return false;
            }
            if (bytes.length == 0) return true;
            synchronized (writeLock) {
                if (!active || destroyed || token != sessionToken || wordStream == null) return false;
                try {
                    wordStream.write(bytes);
                    wordBytes += bytes.length;
                    return true;
                } catch (IOException e) {
                    Log.e(TAG, "writeChunk failed", e);
                    return false;
                }
            }
        }

        /**
         * Returns true when the ready signal was accepted. The page checks this return value
         * (doc-export.js: {@code ok = bridge.ready(...)}), so a boolean is returned even though
         * the original contract described it as void. Duplicate calls are idempotent.
         */
        @JavascriptInterface
        public boolean ready(String metaJson) {
            final long token = sessionToken;
            if (!active || destroyed || token != sessionToken) return false;
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    onRendererReady(token, metaJson);
                }
            });
            return true;
        }

        @JavascriptInterface
        public void fail(String code, String message) {
            final long token = sessionToken;
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    onRendererFail(token, code, message);
                }
            });
        }
    }

    // ------------------------------------------------------------------------------------
    // WebView client / URL filtering
    // ------------------------------------------------------------------------------------

    private static boolean isAllowedAssetUri(Uri uri) {
        if (uri == null) return false;
        String value = uri.toString();
        return value != null && value.startsWith(ASSET_PREFIX);
    }

    /** Only in-app assets and inline data/blob/about documents are allowed. */
    private static WebResourceResponse filterRequest(Uri uri) {
        if (uri == null) return blockedResponse();
        String scheme = uri.getScheme();
        if ("data".equals(scheme) || "blob".equals(scheme) || "about".equals(scheme)) return null;
        if ("file".equals(scheme) && isAllowedAssetUri(uri)) return null;
        return blockedResponse();
    }

    private static WebResourceResponse blockedResponse() {
        WebResourceResponse blocked = new WebResourceResponse("text/plain", "utf-8",
                new ByteArrayInputStream(new byte[0]));
        try {
            blocked.setStatusCodeAndReasonPhrase(403, "Forbidden");
        } catch (Exception ignored) { }
        return blocked;
    }

    private final class DocWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request == null ? null : request.getUrl();
            return !isAllowedAssetUri(uri);
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return url == null || !url.startsWith(ASSET_PREFIX);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return filterRequest(request == null ? null : request.getUrl());
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request == null || !request.isForMainFrame()) return;
            // Capture the session this view belongs to; a late error from an old page must
            // never fail a newer export session.
            final long token = sessionToken;
            int code = error == null ? 0 : error.getErrorCode();
            String description = error == null ? "" : String.valueOf(error.getDescription());
            Log.e(TAG, "document export page failed to load: " + code + " " + description);
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (isSessionCurrent(token)) {
                        failSession(DocumentExportText.pageLoad(sessionLanguage), "load");
                    }
                }
            });
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            final long token = sessionToken;
            boolean crashed = detail != null && detail.didCrash();
            Log.e(TAG, "document export renderer gone, crashed=" + crashed);
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (isSessionCurrent(token)) {
                        failSession(DocumentExportText.rendererGone(sessionLanguage), "renderer");
                    }
                }
            });
            return true;
        }
    }

    // ------------------------------------------------------------------------------------
    // Renderer callbacks (main thread)
    // ------------------------------------------------------------------------------------

    private void onRendererReady(final long token, String metaJson) {
        if (!isSessionCurrent(token)) return;
        if (FORMAT_WORD.equals(docFormat)) {
            if (wordReady) return;
            wordReady = true;
            closeWordStream();
            File source = tempFile;
            long bytes = source == null ? 0L : source.length();
            if (source == null || bytes <= 0L) {
                failSession(DocumentExportText.wordInvalid(sessionLanguage), "verify");
                return;
            }
            updateProgressDialog(DocumentExportText.validatingWord(sessionLanguage), true, 0);
            io.execute(new Runnable() {
                @Override
                public void run() {
                    verifyAndSaveWord(token, source, bytes);
                }
            });
        } else {
            if (printing) return;
            printing = true;
            startPdfPrint(token);
        }
    }

    private void onRendererFail(final long token, String code, String message) {
        if (!isSessionCurrent(token)) return;
        String safeCode = sanitizeCode(code);
        String safeMessage = sanitizeMessage(message, DocumentExportText.render(sessionLanguage));
        Log.w(TAG, "document export page reported failure: code=" + safeCode + " message=" + safeMessage);
        failSession(safeMessage, safeCode);
    }

    // ------------------------------------------------------------------------------------
    // Word: validation + save
    // ------------------------------------------------------------------------------------

    private void verifyAndSaveWord(final long token, final File source, final long bytes) {
        if (!isSessionCurrent(token)) return;
        try {
            validateDocx(source);
        } catch (Throwable error) {
            Log.e(TAG, "docx validation failed", error);
            postFailure(token, DocumentExportText.wordInvalid(sessionLanguage), "verify");
            return;
        }
        if (!isSessionCurrent(token)) return;
        if (bytes != source.length()) {
            postFailure(token, DocumentExportText.wordInvalid(sessionLanguage), "verify");
            return;
        }
        saveValidated(token, source, bytes, 0);
    }

    /** A .docx must be a readable ZIP with a non-empty word/document.xml and OOXML parts. */
    private static void validateDocx(File file) throws IOException {
        if (file == null || !file.isFile()) throw new IOException("docx file missing");
        if (file.length() < 22L) throw new IOException("docx file too small");
        try {
            ZipFile zip = new ZipFile(file);
            try {
                ZipEntry document = zip.getEntry("word/document.xml");
                if (document == null || document.isDirectory()) {
                    throw new IOException("word/document.xml entry missing");
                }
                long documentSize = document.getSize();
                if (documentSize == 0L) throw new IOException("word/document.xml is empty");
                long readTotal = 0L;
                InputStream in = zip.getInputStream(document);
                try {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        readTotal += read;
                    }
                } finally {
                    try { in.close(); } catch (IOException ignored) { }
                }
                if (readTotal <= 0L) throw new IOException("word/document.xml is empty");
                ZipEntry contentTypes = zip.getEntry("[Content_Types].xml");
                if (contentTypes == null || contentTypes.isDirectory()) {
                    throw new IOException("[Content_Types].xml entry missing");
                }
                ZipEntry rels = zip.getEntry("_rels/.rels");
                if (rels == null || rels.isDirectory()) {
                    throw new IOException("_rels/.rels entry missing");
                }
            } finally {
                try { zip.close(); } catch (IOException ignored) { }
            }
        } catch (IOException e) {
            throw e;
        } catch (Throwable t) {
            throw new IOException("invalid docx archive", t);
        }
    }

    // ------------------------------------------------------------------------------------
    // PDF: WebView print
    // ------------------------------------------------------------------------------------

    private void startPdfPrint(final long token) {
        if (!isSessionCurrent(token) || !printing) return;
        final WebView view = exportWebView;
        if (view == null) {
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
            return;
        }
        final String jobTitle = docTitle == null || docTitle.isEmpty()
                ? DocumentExportText.defaultJobTitle(sessionLanguage) : docTitle;
        final PrintAttributes attributes;
        try {
            attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 300, 300))
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .build();
        } catch (Throwable error) {
            Log.e(TAG, "cannot build print attributes", error);
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
            return;
        }
        final PrintDocumentAdapter adapter;
        try {
            adapter = view.createPrintDocumentAdapter(jobTitle);
        } catch (Throwable error) {
            Log.e(TAG, "createPrintDocumentAdapter failed", error);
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
            return;
        }
        if (adapter == null) {
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
            return;
        }
        final CancellationSignal signal = new CancellationSignal();
        printSignal = signal;
        updateProgressDialog(DocumentExportText.layingOutA4(sessionLanguage), true, 0);
        try {
            // The API 35 SDK hides these callback constructors; DocExportPrintCallbacks (package
            // android.print) is the only legal place to instantiate them. onLayout's fifth
            // argument is the (unused) Bundle extras.
            adapter.onLayout(null, attributes, signal, DocExportPrintCallbacks.layout(
                    new DocExportPrintCallbacks.LayoutListener() {
                        @Override
                        public void onLayoutFinished(final PrintDocumentInfo info, boolean changed) {
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    onPdfLayoutFinished(token, adapter, signal, info);
                                }
                            });
                        }

                        @Override
                        public void onLayoutFailed(CharSequence error) {
                            Log.e(TAG, "PDF layout failed: " + error);
                            postFailure(token, DocumentExportText.pdfPrint(sessionLanguage), "print");
                        }

                        @Override
                        public void onLayoutCancelled() {
                            finishCancelled(token, DocumentExportText.cancelled(sessionLanguage));
                        }
                    }), null);
        } catch (Throwable error) {
            Log.e(TAG, "PrintDocumentAdapter.onLayout threw", error);
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
        }
    }

    private void onPdfLayoutFinished(final long token, final PrintDocumentAdapter adapter,
                                     final CancellationSignal signal, PrintDocumentInfo info) {
        if (!isSessionCurrent(token) || !printing) return;
        if (pdfLayoutHandled) return;
        pdfLayoutHandled = true;
        if (signal != null && signal.isCanceled()) {
            finishCancelled(token, DocumentExportText.cancelled(sessionLanguage));
            return;
        }
        // Chromium reports an unknown page count (-1) in onLayoutFinished; a real count above
        // the safety limit can still be rejected early by another adapter implementation.
        if (info != null && info.getPageCount() > MAX_PDF_PAGES) {
            failSession(DocumentExportText.pdfPages(sessionLanguage), "pages");
            return;
        }
        File target = tempFile;
        if (target == null) {
            failSession(DocumentExportText.temp(sessionLanguage), "storage");
            return;
        }
        final ParcelFileDescriptor pfd;
        try {
            pfd = ParcelFileDescriptor.open(target,
                    ParcelFileDescriptor.MODE_READ_WRITE
                            | ParcelFileDescriptor.MODE_CREATE
                            | ParcelFileDescriptor.MODE_TRUNCATE);
        } catch (Throwable error) {
            Log.e(TAG, "cannot open temp pdf for writing", error);
            failSession(DocumentExportText.temp(sessionLanguage), "storage");
            return;
        }
        printPfd = pfd;
        updateProgressDialog(DocumentExportText.writingPdf(sessionLanguage), true, 0);
        try {
            adapter.onWrite(new PageRange[]{PageRange.ALL_PAGES}, pfd, signal,
                    DocExportPrintCallbacks.write(new DocExportPrintCallbacks.WriteListener() {
                        @Override
                        public void onWriteFinished(PageRange[] pages) {
                            // NOTE: Chromium converts the requested ALL_PAGES range into ONE
                            // PageRange(0, pageCount - 1). pages.length is therefore 1, not the
                            // page count; count the covered pages instead (PdfRenderer is the
                            // authoritative check that runs next on the IO thread).
                            final int rangeCount = countPagesFromRanges(pages);
                            final int arrayLength = pages == null ? 0 : pages.length;
                            mainHandler.post(new Runnable() {
                                @Override
                                public void run() {
                                    onPdfWriteFinished(token, rangeCount, arrayLength);
                                }
                            });
                        }

                        @Override
                        public void onWriteFailed(CharSequence error) {
                            Log.e(TAG, "PDF write failed: " + error);
                            postFailure(token, DocumentExportText.pdfPrint(sessionLanguage), "print");
                        }

                        @Override
                        public void onWriteCancelled() {
                            finishCancelled(token, DocumentExportText.cancelled(sessionLanguage));
                        }
                    }));
        } catch (Throwable error) {
            Log.e(TAG, "PrintDocumentAdapter.onWrite threw", error);
            failSession(DocumentExportText.pdfPrint(sessionLanguage), "print");
        }
    }

    private void onPdfWriteFinished(final long token, int rangeCount, int arrayLength) {
        if (!isSessionCurrent(token) || !printing) return;
        closePrintPfd();
        File source = tempFile;
        if (source == null || !source.isFile() || source.length() <= 0L) {
            failSession(DocumentExportText.pdfInvalid(sessionLanguage), "verify");
            return;
        }
        final long bytes = source.length();
        final int reported = rangeCount > 0 ? rangeCount : arrayLength;
        updateProgressDialog(DocumentExportText.validatingPdf(sessionLanguage), true, 0);
        io.execute(new Runnable() {
            @Override
            public void run() {
                verifyAndSavePdf(token, source, bytes, reported);
            }
        });
    }

    /**
     * Pages covered by the ranges returned in onWriteFinished. {@link PageRange#ALL_PAGES} is
     * an open-ended sentinel and is reported as 0 ("unknown").
     */
    private static int countPagesFromRanges(PageRange[] pages) {
        if (pages == null || pages.length == 0) return 0;
        long total = 0L;
        for (PageRange range : pages) {
            if (range == null) continue;
            int start = range.getStart();
            int end = range.getEnd();
            if (start < 0) start = 0;
            if (end == Integer.MAX_VALUE || end < start) return 0;
            total += (long) end - (long) start + 1L;
            if (total > 100000L) return 0;
        }
        return total > Integer.MAX_VALUE ? 0 : (int) total;
    }

    private void verifyAndSavePdf(final long token, final File source, final long bytes,
                                  final int reportedPages) {
        if (!isSessionCurrent(token)) return;
        final int pageCount;
        try {
            pageCount = validatePdf(source, reportedPages);
        } catch (Throwable error) {
            Log.e(TAG, "pdf validation failed", error);
            postFailure(token, DocumentExportText.pdfInvalid(sessionLanguage), "verify");
            return;
        }
        if (!isSessionCurrent(token)) return;
        if (pageCount > MAX_PDF_PAGES) {
            Log.w(TAG, "pdf rejected: " + pageCount + " pages exceeds " + MAX_PDF_PAGES);
            postFailure(token, DocumentExportText.pdfPages(sessionLanguage), "pages");
            return;
        }
        if (bytes != source.length()) {
            postFailure(token, DocumentExportText.pdfInvalid(sessionLanguage), "verify");
            return;
        }
        saveValidated(token, source, bytes, pageCount);
    }

    /**
     * Checks the PDF magic header and trailing %%EOF marker, then counts pages with
     * {@link PdfRenderer}. If the renderer cannot open the file, falls back to the page count
     * reported by the print adapter (or the raw range count).
     */
    private static int validatePdf(File file, int reportedPages) throws IOException {
        if (file == null || !file.isFile()) throw new IOException("pdf file missing");
        if (file.length() < 32L) throw new IOException("pdf file too small");
        if (!hasPdfHeader(file)) throw new IOException("missing %PDF- header");
        if (!hasPdfEof(file)) throw new IOException("missing %%EOF trailer");
        int rendered = 0;
        ParcelFileDescriptor pfd = null;
        PdfRenderer renderer = null;
        try {
            pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
            renderer = new PdfRenderer(pfd);
            rendered = renderer.getPageCount();
        } catch (Throwable error) {
            Log.w(TAG, "PdfRenderer could not inspect PDF, falling back to adapter count: " + error);
        } finally {
            if (renderer != null) {
                try { renderer.close(); } catch (Throwable ignored) { }
            }
            if (pfd != null) {
                try { pfd.close(); } catch (Throwable ignored) { }
            }
        }
        int pages = rendered > 0 ? rendered : reportedPages;
        if (pages <= 0) throw new IOException("PDF has no readable pages");
        if (rendered > 0 && reportedPages > 0 && rendered != reportedPages) {
            Log.w(TAG, "PDF page count mismatch: PdfRenderer=" + rendered
                    + " adapter=" + reportedPages + " (using PdfRenderer)");
        }
        return pages;
    }

    private static boolean hasPdfHeader(File file) throws IOException {
        InputStream in = new FileInputStream(file);
        try {
            byte[] head = new byte[5];
            int read = 0;
            while (read < head.length) {
                int n = in.read(head, read, head.length - read);
                if (n < 0) return false;
                read += n;
            }
            return head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F' && head[4] == '-';
        } finally {
            try { in.close(); } catch (IOException ignored) { }
        }
    }

    private static boolean hasPdfEof(File file) throws IOException {
        RandomAccessFile raf = new RandomAccessFile(file, "r");
        try {
            long length = raf.length();
            int window = (int) Math.min(length, 4096L);
            if (window < 5) return false;
            byte[] tail = new byte[window];
            raf.seek(length - window);
            raf.readFully(tail);
            byte[] marker = "%%EOF".getBytes("US-ASCII");
            outer:
            for (int i = window - marker.length; i >= 0; i--) {
                for (int j = 0; j < marker.length; j++) {
                    if (tail[i + j] != marker[j]) continue outer;
                }
                return true;
            }
            return false;
        } finally {
            try { raf.close(); } catch (IOException ignored) { }
        }
    }

    // ------------------------------------------------------------------------------------
    // Saving (runs on the IO thread unless stated otherwise)
    // ------------------------------------------------------------------------------------

    private void saveValidated(final long token, final File source, final long bytes,
                               final int pageCount) {
        if (!isSessionCurrent(token)) return;
        if (Build.VERSION.SDK_INT >= 29) {
            updateProgressDialog(DocumentExportText.savingFormat(
                    sessionLanguage, FORMAT_PDF.equals(docFormat)), false, 35);
            saveToDownloads(token, source, bytes, pageCount);
        } else {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    launchSavePicker(token, bytes, pageCount);
                }
            });
        }
    }

    /** API &lt; 29: let the user pick a destination with ACTION_CREATE_DOCUMENT. */
    private void launchSavePicker(final long token, long bytes, int pageCount) {
        if (!isSessionCurrent(token)) return;
        pendingBytes = bytes;
        pendingPageCount = pageCount;
        awaitingSavePicker = true;
        dismissProgressDialog();
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeTypeFor(docFormat));
        intent.putExtra(Intent.EXTRA_TITLE, suggestedName);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            activity.startActivityForResult(intent, REQ_DOC_EXPORT_SAVE);
        } catch (Throwable error) {
            Log.e(TAG, "cannot start ACTION_CREATE_DOCUMENT", error);
            awaitingSavePicker = false;
            pendingBytes = 0;
            pendingPageCount = 0;
            failSession(DocumentExportText.picker(sessionLanguage), "picker");
        }
    }

    private void handleSavePickerResult(int resultCode, Intent data) {
        if (destroyed || !active || !awaitingSavePicker) return;
        final long token = sessionToken;
        final Uri uri = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (uri == null) {
            awaitingSavePicker = false;
            pendingBytes = 0;
            pendingPageCount = 0;
            finishCancelled(token, DocumentExportText.cancelledPicker(sessionLanguage));
            return;
        }
        awaitingSavePicker = false;
        final File source = tempFile;
        final long bytes = pendingBytes;
        final int pageCount = pendingPageCount;
        pendingBytes = 0;
        pendingPageCount = 0;
        if (source == null || !source.isFile()) {
            failSession(DocumentExportText.pdfInvalid(sessionLanguage), "verify");
            return;
        }
        showProgressDialog(DocumentExportText.savingFormat(
                sessionLanguage, FORMAT_PDF.equals(docFormat)), false, 35);
        io.execute(new Runnable() {
            @Override
            public void run() {
                saveToUri(token, uri, source, bytes, pageCount);
            }
        });
    }

    /** API &gt;= 29: insert into MediaStore Downloads/Quilldove with IS_PENDING. */
    private void saveToDownloads(final long token, final File source, final long bytes,
                                 final int pageCount) {
        if (!isSessionCurrent(token)) return;
        final ContentResolver resolver = activity.getContentResolver();
        Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, displayName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeTypeFor(docFormat));
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                    Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOAD_SUBDIR);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IOException("MediaStore insert returned null");
            if (!isSessionCurrent(token)) {
                deleteUriQuietly(resolver, uri);
                return;
            }
            updateProgressDialog(DocumentExportText.writingFile(sessionLanguage), false, 40);
            copyFileToUri(resolver, source, uri, token, "wt", 40);
            if (!isSessionCurrent(token)) {
                deleteUriQuietly(resolver, uri);
                return;
            }
            updateProgressDialog(DocumentExportText.saving(sessionLanguage), false, 96);
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            int updated = resolver.update(uri, done, null, null);
            if (updated <= 0) throw new IOException("failed to clear IS_PENDING");
            if (!isSessionCurrent(token)) {
                deleteUriQuietly(resolver, uri);
                return;
            }
            String actualName = queryDisplayName(resolver, uri, displayName);
            postSuccess(token, actualName, bytes, true, pageCount);
        } catch (CopyCancelledException e) {
            if (uri != null) deleteUriQuietly(resolver, uri);
            Log.i(TAG, "save to Downloads cancelled");
        } catch (Throwable error) {
            Log.e(TAG, "save document to Downloads failed", error);
            if (uri != null) deleteUriQuietly(resolver, uri);
            postFailure(token, DocumentExportText.saveFailed(
                    sessionLanguage, FORMAT_PDF.equals(docFormat), false), "save");
        }
    }

    /** API &lt; 29: write into the URI returned by ACTION_CREATE_DOCUMENT. */
    private void saveToUri(final long token, final Uri uri, final File source, final long bytes,
                           final int pageCount) {
        if (!isSessionCurrent(token)) return;
        final ContentResolver resolver = activity.getContentResolver();
        try {
            updateProgressDialog(DocumentExportText.writingFile(sessionLanguage), false, 40);
            copyFileToUri(resolver, source, uri, token, "w", 40);
            if (!isSessionCurrent(token)) {
                deleteUriQuietly(resolver, uri);
                return;
            }
            updateProgressDialog(DocumentExportText.saving(sessionLanguage), false, 96);
            postSuccess(token, displayName, bytes, false, pageCount);
        } catch (CopyCancelledException e) {
            deleteUriQuietly(resolver, uri);
            Log.i(TAG, "save to selected uri cancelled");
        } catch (Throwable error) {
            Log.e(TAG, "save document to selected uri failed", error);
            deleteUriQuietly(resolver, uri);
            postFailure(token, DocumentExportText.saveFailed(
                    sessionLanguage, FORMAT_PDF.equals(docFormat), true), "save");
        }
    }

    private static final class CopyCancelledException extends Exception { }

    /**
     * Copies the validated temp file into {@code target}. Checks the session token between
     * chunks and throws {@link CopyCancelledException} when the export was cancelled.
     */
    private void copyFileToUri(ContentResolver resolver, File source, Uri target, final long token,
                               String mode, int basePercent) throws IOException, CopyCancelledException {
        final long sourceLength = Math.max(1L, source.length());
        InputStream in = null;
        OutputStream out = null;
        int lastPercent = -1;
        try {
            in = new FileInputStream(source);
            out = resolver.openOutputStream(target, mode);
            if (out == null) throw new IOException("openOutputStream returned null");
            byte[] buffer = new byte[COPY_BUFFER_SIZE];
            long copied = 0L;
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (!isSessionCurrent(token)) throw new CopyCancelledException();
                if (read == 0) continue;
                out.write(buffer, 0, read);
                copied += read;
                int percent = basePercent + (int) Math.min(50L, copied * 50L / sourceLength);
                if (percent != lastPercent) {
                    lastPercent = percent;
                    updateProgressDialog(DocumentExportText.writingFile(sessionLanguage), false, percent);
                }
            }
            out.flush();
            if (!isSessionCurrent(token)) throw new CopyCancelledException();
            if (copied <= 0L) throw new IOException("source file empty");
            if (copied != source.length()) throw new IOException("short copy " + copied + "/" + source.length());
        } finally {
            if (in != null) {
                try { in.close(); } catch (IOException ignored) { }
            }
            if (out != null) {
                try { out.close(); } catch (IOException ignored) { }
            }
        }
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        android.database.Cursor cursor = null;
        try {
            cursor = resolver.query(uri, new String[]{MediaStore.MediaColumns.DISPLAY_NAME}, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.trim().isEmpty()) return name;
            }
        } catch (Throwable ignored) {
        } finally {
            if (cursor != null) {
                try { cursor.close(); } catch (Throwable ignored) { }
            }
        }
        return fallback;
    }

    private static void deleteUriQuietly(ContentResolver resolver, Uri uri) {
        if (resolver == null || uri == null) return;
        try {
            resolver.delete(uri, null, null);
        } catch (Throwable ignored) { }
    }

    // ------------------------------------------------------------------------------------
    // Renderer teardown / temp file cleanup
    // ------------------------------------------------------------------------------------

    private void closeWordStream() {
        synchronized (writeLock) {
            FileOutputStream out = wordStream;
            wordStream = null;
            if (out != null) {
                try { out.flush(); } catch (IOException ignored) { }
                try { out.close(); } catch (IOException ignored) { }
            }
        }
    }

    private void closePrintPfd() {
        ParcelFileDescriptor pfd = printPfd;
        printPfd = null;
        if (pfd != null) {
            try { pfd.close(); } catch (Throwable ignored) { }
        }
    }

    private void cancelPrint() {
        CancellationSignal signal = printSignal;
        printSignal = null;
        if (signal != null) {
            try { signal.cancel(); } catch (Throwable ignored) { }
        }
        closePrintPfd();
    }

    private void deleteTempFile() {
        File file = tempFile;
        tempFile = null;
        if (file != null) {
            try {
                if (file.exists() && !file.delete()) {
                    Log.w(TAG, "could not delete temp file " + file.getName());
                }
            } catch (Throwable ignored) { }
        }
    }

    private void destroyRenderer() {
        WebView view = exportWebView;
        exportWebView = null;
        if (view != null) {
            try { view.removeJavascriptInterface(BRIDGE_NAME); } catch (Exception ignored) { }
            try { view.stopLoading(); } catch (Exception ignored) { }
            try {
                ViewGroup parent = (ViewGroup) view.getParent();
                if (parent != null) parent.removeView(view);
            } catch (Exception ignored) { }
            try { view.destroy(); } catch (Exception ignored) { }
        }
        FrameLayout layer = exportLayer;
        exportLayer = null;
        if (layer != null) {
            try {
                ViewGroup parent = (ViewGroup) layer.getParent();
                if (parent != null) parent.removeView(layer);
            } catch (Exception ignored) { }
        }
        if (hostContent != null) {
            try { hostContent.setVisibility(View.VISIBLE); } catch (Exception ignored) { }
            hostContent = null;
        }
    }

    // ------------------------------------------------------------------------------------
    // Session finish
    // ------------------------------------------------------------------------------------

    private boolean isSessionCurrent(long token) {
        return active && !destroyed && token == sessionToken;
    }

    /**
     * Invalidates the session, tears down the WebView, cancels printing, dismisses the dialog
     * and removes the temporary file. Safe to call more than once. Main thread only.
     */
    private void cleanupSession() {
        sessionToken += 1L;
        active = false;
        awaitingSavePicker = false;
        wordReady = false;
        printing = false;
        pdfLayoutHandled = false;
        pendingBytes = 0L;
        pendingPageCount = 0;
        cancelPrint();
        dismissProgressDialog();
        destroyRenderer();
        closeWordStream();
        deleteTempFile();
        payloadJson = null;
    }

    private void finishCancelled(final long token, final String message) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    finishCancelled(token, message);
                }
            });
            return;
        }
        if (!isSessionCurrent(token)) return;
        String format = docFormat;
        cleanupSession();
        emit(format, false, message, true, null);
    }

    private void postFailure(final long token, final String message, final String code) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (isSessionCurrent(token)) failSession(message, code);
            }
        });
    }

    /** Fails and cleans up the current session. Main thread only. */
    private void failSession(String message, String code) {
        if (destroyed || !active) return;
        String format = docFormat;
        String safeMessage = sanitizeMessage(message, DocumentExportText.render(sessionLanguage));
        String safeCode = sanitizeCode(code);
        cleanupSession();
        emit(format, false, safeMessage, false, safeCode);
    }

    private void postSuccess(final long token, final String fileName, final long bytes,
                             final boolean savedToDownloads, final int pageCount) {
        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (!isSessionCurrent(token)) return;
                String format = docFormat;
                String language = sessionLanguage;
                cleanupSession();
                try {
                    JSONObject event = new JSONObject();
                    event.put("type", "exportResult");
                    event.put("format", format);
                    event.put("ok", true);
                    event.put("cancelled", false);
                    event.put("fileName", fileName == null || fileName.isEmpty() ? displayName : fileName);
                    event.put("bytes", bytes);
                    event.put("savedToDownloads", savedToDownloads);
                    event.put("pageCount", pageCount);
                    event.put("message", DocumentExportText.saved(
                            language, FORMAT_PDF.equals(format)));
                    safeEmit(event);
                } catch (Exception e) {
                    Log.w(TAG, "could not build exportResult event", e);
                }
            }
        });
    }

    // ------------------------------------------------------------------------------------
    // Event helpers
    // ------------------------------------------------------------------------------------

    private void emit(String format, boolean ok, String message, boolean cancelled, String code) {
        try {
            JSONObject event = new JSONObject();
            event.put("type", "exportResult");
            event.put("format", format == null ? FORMAT_WORD : format);
            event.put("ok", ok);
            event.put("cancelled", cancelled);
            event.put("message", message == null ? "" : message);
            if (code != null) event.put("code", code);
            safeEmit(event);
        } catch (Exception e) {
            Log.w(TAG, "could not build exportResult event", e);
        }
    }

    private void emitFailure(String format, String code, String message) {
        emit(format, false, message, false, code);
    }

    private void emitBusy(String format, String language) {
        emit(format, false, DocumentExportText.busy(language), false, "busy");
    }

    private void safeEmit(JSONObject event) {
        try {
            if (listener != null) listener.onExportEvent(event);
        } catch (Throwable error) {
            Log.w(TAG, "dispatch document export event failed", error);
        }
    }

    // ------------------------------------------------------------------------------------
    // Progress dialog
    // ------------------------------------------------------------------------------------

    private void showProgressDialog(String message, boolean indeterminate, int percent) {
        if (destroyed || activity == null || activity.isFinishing()) return;
        if (Build.VERSION.SDK_INT >= 17 && activity.isDestroyed()) return;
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
            builder.setTitle(DocumentExportText.exportTitle(
                    sessionLanguage, FORMAT_PDF.equals(docFormat)));
            builder.setView(box);
            builder.setNegativeButton(DocumentExportText.cancel(sessionLanguage),
                    new DialogInterface.OnClickListener() {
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
                progressDialog.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(Color.rgb(180, 75, 54));
            } catch (Exception ignored) { }
        }
        applyProgress(message, indeterminate, percent);
    }

    private void applyProgress(String message, boolean indeterminate, int percent) {
        if (progressMessage != null && message != null) progressMessage.setText(message);
        if (progressBar != null) {
            progressBar.setIndeterminate(indeterminate);
            if (!indeterminate) progressBar.setProgress(Math.max(0, Math.min(100, percent)));
        }
    }

    private void updateProgressDialog(final String message, final boolean indeterminate,
                                      final int percent) {
        if (!active || destroyed) return;
        if (Looper.myLooper() == Looper.getMainLooper()) {
            applyProgress(message, indeterminate, percent);
        } else {
            final long token = sessionToken;
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    if (isSessionCurrent(token)) applyProgress(message, indeterminate, percent);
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

    // ------------------------------------------------------------------------------------
    // Small utilities
    // ------------------------------------------------------------------------------------

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    private static String optString(JSONObject object, String key) {
        Object value = object.opt(key);
        if (value == null || value == JSONObject.NULL) return "";
        return String.valueOf(value);
    }

    private static String guessFormat(String json) {
        if (json != null) {
            try {
                JSONObject parsed = new JSONObject(json);
                if (FORMAT_PDF.equals(normalizeFormat(optString(parsed, "format")))) return FORMAT_PDF;
            } catch (Exception ignored) { }
        }
        return FORMAT_WORD;
    }

    private static String normalizeFormat(String raw) {
        String f = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (FORMAT_PDF.equals(f)) return FORMAT_PDF;
        if (FORMAT_WORD.equals(f) || "docx".equals(f) || "doc".equals(f)) return FORMAT_WORD;
        return null;
    }

    private static String mimeTypeFor(String format) {
        return FORMAT_PDF.equals(format) ? MIME_PDF : MIME_WORD;
    }

    /** Reads the AppStore language for this export attempt; defaults to Chinese. */
    private String currentLanguage() {
        if (store == null) return DocumentExportText.ZH_CN;
        return AppStore.normalizeLanguage(store.getLanguage());
    }

    /** Uses the valid language snapshot sent by the export UI, with store fallback. */
    private String languageForPayload(String json) {
        if (json != null && !json.trim().isEmpty()) {
            try {
                Object raw = new JSONObject(json).opt("language");
                if (raw instanceof String) return AppStore.normalizeLanguage((String) raw);
            } catch (Exception ignored) {
            }
        }
        return currentLanguage();
    }

    /** Loads the hidden export page with the same language snapshot stored in the payload. */
    private static String exportUrl(String language) {
        return Uri.parse(DOC_EXPORT_URL).buildUpon()
                .appendQueryParameter("lang", language)
                .build()
                .toString();
    }

    /**
     * Sanitizes the suggested file name, strips an existing document extension and forces the
     * extension for the requested format. The final name (including extension) is at most 90
     * characters. Falls back to a localized "Quilldove" document name.
     */
    private static String sanitizeFileName(String raw, String format, String title,
                                           String language) {
        String base = raw == null ? "" : raw.trim();
        if (base.isEmpty() && title != null) base = title.trim();
        if (base.isEmpty()) base = DocumentExportText.defaultFileName(language);
        base = base.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "-");
        base = base.replaceAll("\\s+", " ").trim();
        base = base.replaceFirst("(?i)\\.(docx|doc|pdf)$", "");
        base = base.replaceFirst("(?i)\\.(md|markdown)$", "");
        base = base.replaceAll("^[. ]+", "").replaceAll("[. ]+$", "");
        String ext = FORMAT_PDF.equals(format) ? ".pdf" : ".docx";
        int maxBase = MAX_NAME_CHARS - ext.length();
        if (base.length() > maxBase) {
            base = base.substring(0, maxBase);
            base = base.replaceAll("[. ]+$", "");
        }
        if (base.isEmpty()) base = DocumentExportText.defaultFileName(language);
        if (base.length() > maxBase) base = base.substring(0, maxBase);
        return base + ext;
    }

    private static String sanitizeCode(String code) {
        String value = code == null ? "" : code.trim();
        if (value.isEmpty()) return "render";
        if (value.length() > 32) value = value.substring(0, 32);
        return value;
    }

    private static String sanitizeMessage(String message, String fallback) {
        String value = message == null ? "" : message.replaceAll("\\s+", " ").trim();
        if (value.isEmpty()) value = fallback;
        if (value.length() > MAX_MESSAGE_CHARS) value = value.substring(0, MAX_MESSAGE_CHARS) + "…";
        return value;
    }
}
