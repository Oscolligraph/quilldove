using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Quilldove.Desktop;

/// <summary>
/// The desktop shell: one WebView2 displaying the shared www UI, plus a thin set of Windows
/// services (files, library, exports, updates, single-instance activation). All user data lives
/// under AppPaths; the web layer remains the single source of UI behavior.
/// </summary>
internal sealed class MainForm : Form
{
    private const string VirtualHost = "quilldove.local";
    private const string HomeUrl = "https://" + VirtualHost + "/index.html";

    private readonly WebView2 _web;
    private readonly Icon? _appIcon;
    private readonly Queue<string> _events = new();
    private readonly Queue<string> _pendingOpenPaths = new();
    private bool _pageReady;
    private bool _draining;
    private bool _startupPathsDelivered;

    public AppPaths Paths { get; }
    public AppStateService State { get; }
    public UpdateService Updater { get; }
    public ExportService Exports { get; }
    public NativeBridge Bridge { get; }
    public bool DevToolsEnabled { get; }
    public string AppVersion => Paths.Version;

    public MainForm(AppPaths paths, bool devTools, IEnumerable<string>? initialPaths = null)
    {
        Paths = paths;
        DevToolsEnabled = devTools;
        State = new AppStateService(paths);
        Updater = new UpdateService(this, State);
        Exports = new ExportService(this, State);
        Bridge = new NativeBridge(this, State);

        Text = "Quilldove";
        BackColor = Color.FromArgb(246, 241, 231);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1920, 1080);
        var dpiScale = GetSystemDpiScale();
        MinimumSize = new Size(
            Math.Min(area.Width, (int)Math.Round(900 * dpiScale)),
            Math.Min(area.Height, (int)Math.Round(620 * dpiScale)));
        Size = new Size(
            Math.Max(MinimumSize.Width, Math.Min((int)Math.Round(1360 * dpiScale), (int)(area.Width * 0.94))),
            Math.Max(MinimumSize.Height, Math.Min((int)Math.Round(900 * dpiScale), (int)(area.Height * 0.94))));
        KeyPreview = true;
        AllowDrop = true;
        DoubleBuffered = true;
        _appIcon = LoadAppIcon();
        if (_appIcon is not null) Icon = _appIcon;

        _web = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = BackColor
        };
        Controls.Add(_web);

        if (initialPaths is not null)
            foreach (var p in initialPaths) if (!string.IsNullOrWhiteSpace(p)) _pendingOpenPaths.Enqueue(p);

        LoadWindowState();
        Load += async (_, _) => await InitializeWebViewAsync();
        FormClosing += OnFormClosing;
        DragEnter += OnDragEnter;
        DragDrop += OnDragDrop;
        SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
    }

    // ------------------------------------------------------------------ startup / WebView2

    private async Task InitializeWebViewAsync()
    {
        try
        {
            if (!File.Exists(Path.Combine(Paths.WebRoot, "index.html")))
                throw new FileNotFoundException("缺少应用界面文件，请重新安装 Quilldove。");

            var options = new CoreWebView2EnvironmentOptions("--force-color-profile=srgb");
            var environment = await CoreWebView2Environment.CreateAsync(null, Paths.WebViewDataDir, options);
            await _web.EnsureCoreWebView2Async(environment);
            var core = _web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = DevToolsEnabled;
            core.Settings.AreBrowserAcceleratorKeysEnabled = DevToolsEnabled;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDefaultScriptDialogsEnabled = true;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;

            core.SetVirtualHostNameToFolderMapping(VirtualHost, Paths.WebRoot, CoreWebView2HostResourceAccessKind.DenyCors);
            core.AddHostObjectToScript("Android", Bridge);
            await core.AddScriptToExecuteOnDocumentCreatedAsync(DesktopAdapter.LoadScript(Paths.WebRoot));

            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindowRequested;
            core.ProcessFailed += OnProcessFailed;
            core.DocumentTitleChanged += (_, _) =>
            {
                // Keep the product name stable in the taskbar; the document title is shown by the UI.
                Text = "Quilldove";
            };

            core.Navigate(HomeUrl);
        }
        catch (Exception ex)
        {
            State.Log("webview init failed: " + ex);
            MessageBox.Show(this,
                "无法启动 Quilldove 的界面组件。\r\n\r\n请确认已安装 Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带），然后重试。\r\n\r\n" + ex.Message,
                "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri))
        {
            if (uri.Scheme == Uri.UriSchemeHttps && string.Equals(uri.Host, VirtualHost, StringComparison.OrdinalIgnoreCase))
                return;
            if (TryOpenExternal(uri.AbsoluteUri)) { e.Cancel = true; return; }
        }
        // Never let the shell navigate to file://, data:, javascript: or arbitrary pages.
        e.Cancel = true;
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (TryOpenExternal(e.Uri)) return;
    }

    private static bool TryOpenExternal(string url)
    {
        try
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
            if (uri.Scheme is not ("http" or "https" or "mailto")) return false;
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            return true;
        }
        catch { return false; }
    }

    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        State.Log("webview process failed: " + e.ProcessFailedKind + " " + e.Reason);
        if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited
            or CoreWebView2ProcessFailedKind.RenderProcessExited)
        {
            Post(() =>
            {
                if (IsDisposed) return;
                MessageBox.Show(this, "界面组件意外退出。请关闭并重新打开 Quilldove；未保存的更改不会自动恢复。", "Quilldove",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            });
        }
    }

    // ------------------------------------------------------------------ event queue to JS

    /// <summary>Called by the synchronous onPageReady host method. Events are sent after it returns.</summary>
    internal void PageReady()
    {
        _pageReady = true;
        Post(ScheduleDrain);
    }

    public void Post(Action action)
    {
        if (IsDisposed) return;
        try
        {
            if (IsHandleCreated) BeginInvoke(action);
            else if (SynchronizationContext.Current is null) action();
            else BeginInvoke(action);
        }
        catch (ObjectDisposedException) { }
        catch (InvalidOperationException) { }
    }

    public void Emit(JsonObject evt)
    {
        if (IsDisposed) return;
        string json;
        try { json = JsonUtil.Serialize(evt); } catch { return; }
        // Queueing is intentionally done under the UI thread discipline: Emit may be called from
        // a worker (update download). Use BeginInvoke for every mutation of the queue.
        if (InvokeRequired)
        {
            try { BeginInvoke(new Action(() => Enqueue(json))); } catch { }
        }
        else if (IsHandleCreated)
        {
            try { BeginInvoke(new Action(() => Enqueue(json))); } catch { Enqueue(json); }
        }
        else Enqueue(json);
    }

    private void Enqueue(string json)
    {
        if (IsDisposed) return;
        _events.Enqueue(json);
        ScheduleDrain();
    }

    private void ScheduleDrain()
    {
        if (_draining || IsDisposed) return;
        _draining = true;
        Post(async () =>
        {
            try
            {
                while (_pageReady && _events.Count > 0)
                {
                    var json = _events.Dequeue();
                    try
                    {
                        var literal = JsonSerializer.Serialize(json);
                        await _web.CoreWebView2.ExecuteScriptAsync(
                            "window.__bridge && window.__bridge.receive(" + literal + ")");
                    }
                    catch (Exception ex)
                    {
                        State.Log("event delivery failed: " + ex.Message);
                    }
                }
                if (_pageReady && !_startupPathsDelivered)
                {
                    _startupPathsDelivered = true;
                    while (_pendingOpenPaths.Count > 0) OpenPathNow(_pendingOpenPaths.Dequeue());
                }
            }
            finally
            {
                _draining = false;
                if (_pageReady && (_events.Count > 0 || (!_startupPathsDelivered && _pendingOpenPaths.Count > 0)))
                    ScheduleDrain();
            }
        });
    }

    // ------------------------------------------------------------------ open files/folders

    /// <summary>Single-instance pipe and Explorer file/folder activation.</summary>
    public void ActivateFromExternal()
    {
        Post(() =>
        {
            if (IsDisposed) return;
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            Activate();
            TopMost = true;
            TopMost = false;
        });
    }

    /// <summary>Single-instance pipe and Explorer file/folder activation.</summary>
    public void OpenExternalPath(string path)
    {
        Post(() =>
        {
            if (IsDisposed) return;
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            Activate();
            if (_startupPathsDelivered) OpenPathNow(path);
            else _pendingOpenPaths.Enqueue(path);
        });
    }

    private void OpenPathNow(string path)
    {
        try
        {
            if (Directory.Exists(path))
            {
                var scanned = State.AddFolder(path);
                Emit(new JsonObject
                {
                    ["type"] = "folderPicked",
                    ["folder"] = scanned.Folder.ToPublicJson(),
                    ["docs"] = DocsArray(scanned.Docs),
                    ["bootstrap"] = State.GetBootstrap(),
                    ["matchRequested"] = false
                });
                return;
            }
            if (!File.Exists(path))
                throw new FileNotFoundException("找不到要打开的文件。", path);
            if (!AppStateService.IsMarkdownName(path))
                throw new IOException("Quilldove 只能打开 Markdown 文档（.md、.markdown、.mdown、.mkd）。");
            var doc = State.OpenFile(Path.GetFullPath(path));
            Emit(new JsonObject { ["type"] = "document", ["doc"] = doc.ToJson() });
        }
        catch (Exception ex)
        {
            State.Log("open failed: " + ex.Message);
            Emit(new JsonObject { ["type"] = "error", ["message"] = ex.Message });
        }
    }

    private static JsonArray DocsArray(IEnumerable<JsonObject> docs)
    {
        var arr = new JsonArray();
        foreach (var d in docs) arr.Add(d.DeepClone());
        return arr;
    }

    private void OnDragEnter(object? sender, DragEventArgs e)
    {
        e.Effect = e.Data?.GetDataPresent(DataFormats.FileDrop) == true ? DragDropEffects.Copy : DragDropEffects.None;
    }

    private void OnDragDrop(object? sender, DragEventArgs e)
    {
        if (e.Data?.GetData(DataFormats.FileDrop) is not string[] paths) return;
        foreach (var path in paths.Take(20)) OpenPathNow(path);
    }

    // ------------------------------------------------------------------ exports / updates called by bridge

    public void StartPngExport(string payload) => Exports.StartPng(payload);
    public void StartDocumentExport(string payload) => Exports.StartDocument(payload);

    internal void QuitForInstall()
    {
        Close();
    }

    // ------------------------------------------------------------------ form lifecycle / theme

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyTitleBarTheme();
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        try { SaveWindowState(); } catch { }
        SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            try { SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged; } catch { }
            try { Exports.Dispose(); } catch { }
            _appIcon?.Dispose();
        }
        base.Dispose(disposing);
    }

    private static Icon? LoadAppIcon()
    {
        try
        {
            using var stream = typeof(MainForm).Assembly.GetManifestResourceStream("Quilldove.Desktop.Assets.quilldove.ico");
            if (stream is not null) return new Icon(stream);
        }
        catch { }
        try
        {
            var executable = Environment.ProcessPath ?? Application.ExecutablePath;
            if (!string.IsNullOrEmpty(executable)) return Icon.ExtractAssociatedIcon(executable);
        }
        catch { }
        return null;
    }

    private void OnUserPreferenceChanged(object sender, UserPreferenceChangedEventArgs e)
    {
        if (e.Category is not (UserPreferenceCategory.General or UserPreferenceCategory.Color or UserPreferenceCategory.VisualStyle))
            return;
        Post(() =>
        {
            if (IsDisposed) return;
            ApplyTitleBarTheme();
            Emit(new JsonObject { ["type"] = "systemTheme", ["dark"] = GetSystemThemeName() == "dark" });
        });
    }

    public static string GetSystemThemeName()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            if (key?.GetValue("AppsUseLightTheme") is int light) return light == 0 ? "dark" : "light";
        }
        catch { }
        return "light";
    }

    private void ApplyTitleBarTheme()
    {
        if (!IsHandleCreated) return;
        try
        {
            int dark = GetSystemThemeName() == "dark" ? 1 : 0;
            if (DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)) != 0)
                DwmSetWindowAttribute(Handle, 19, ref dark, sizeof(int));
            BackColor = dark == 1 ? Color.FromArgb(24, 22, 20) : Color.FromArgb(246, 241, 231);
            _web.DefaultBackgroundColor = BackColor;
        }
        catch { }
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    private void LoadWindowState()
    {
        try
        {
            if (!File.Exists(Paths.WindowFile)) return;
            var obj = JsonUtil.ParseObject(File.ReadAllText(Paths.WindowFile, System.Text.Encoding.UTF8));
            if (obj is null) return;
            int x = IntGet(obj, "x", int.MinValue), y = IntGet(obj, "y", int.MinValue);
            int w = IntGet(obj, "width", 0), h = IntGet(obj, "height", 0);
            if (w >= MinimumSize.Width && h >= MinimumSize.Height)
            {
                Size = new Size(Math.Min(w, 6000), Math.Min(h, 6000));
                var bounds = new Rectangle(x, y, Width, Height);
                if (x != int.MinValue && y != int.MinValue && Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(bounds)))
                    StartPosition = FormStartPosition.Manual;
                if (x != int.MinValue && y != int.MinValue && Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(bounds)))
                    Location = new Point(x, y);
            }
            if (JsonUtil.String(obj, "windowState") == "maximized") WindowState = FormWindowState.Maximized;
        }
        catch { }
    }

    private static float GetSystemDpiScale()
    {
        try
        {
            using var g = Graphics.FromHwnd(IntPtr.Zero);
            return Math.Clamp(g.DpiX / 96f, 1f, 3f);
        }
        catch { return 1f; }
    }

    private void SaveWindowState()
    {
        var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        var obj = new JsonObject
        {
            ["x"] = b.X, ["y"] = b.Y, ["width"] = b.Width, ["height"] = b.Height,
            ["windowState"] = WindowState == FormWindowState.Maximized ? "maximized" : "normal"
        };
        JsonUtil.WriteAllTextAtomic(Paths.WindowFile, JsonUtil.Serialize(obj, pretty: true));
    }

    private static int IntGet(JsonObject obj, string name, int fallback)
    {
        if (obj.TryGetPropertyValue(name, out var node) && node is JsonValue v && v.TryGetValue<int>(out var n)) return n;
        return fallback;
    }
}
