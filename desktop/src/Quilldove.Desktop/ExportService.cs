using System.Drawing;
using System.Drawing.Imaging;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Quilldove.Desktop;

/// <summary>
/// Document export host. Each export runs in a private, off-screen WebView2 using the same
/// export.html / doc-export.html pages as the Android app. The host turns the rendered page into
/// PNG tiles (stitched to long images), DOCX bytes, or a printed PDF, and publishes complete files
/// atomically into the user's Pictures/Quilldove or Documents/Quilldove folder.
/// </summary>
internal sealed class ExportService : IDisposable
{
    private const int DesignWidth = 1080;
    private const int MaxHeight = 30_000;
    private const int MaxPages = 20;
    private const int TileHeight = 2048;
    private const long MaxWordBytes = 256L * 1024 * 1024;

    private readonly MainForm _host;
    private readonly AppStateService _state;
    private Task<CoreWebView2Environment>? _environment;
    private ExportWindow? _active;
    private bool _disposed;

    public ExportService(MainForm host, AppStateService state)
    {
        _host = host;
        _state = state;
    }

    public bool HasActiveExport => _active is not null;

    public void StartPng(string payloadJson)
    {
        try
        {
            var payload = JsonNode.Parse(payloadJson ?? "") as JsonObject;
            if (payload is null) throw new InvalidOperationException("导出数据不完整。");
            Begin(ExportKind.Png, payload);
        }
        catch
        {
            EmitFailure("png", "payload", _state.Language.StartsWith("en", StringComparison.OrdinalIgnoreCase)
                ? "The export request could not be read. Please try again."
                : "导出请求无法读取，请重试。");
        }
    }

    public void StartDocument(string payloadJson)
    {
        string format = "word";
        try
        {
            var payload = JsonNode.Parse(payloadJson ?? "") as JsonObject;
            if (payload is null) throw new InvalidOperationException("导出数据不完整。");
            var raw = JsonUtil.String(payload, "format");
            if (raw == "pdf") format = "pdf";
            Begin(format == "pdf" ? ExportKind.Pdf : ExportKind.Word, payload);
        }
        catch
        {
            EmitFailure(format, "payload", _state.Language.StartsWith("en", StringComparison.OrdinalIgnoreCase)
                ? "The export request could not be read. Please try again."
                : "导出请求无法读取，请重试。");
        }
    }

    private void Begin(ExportKind kind, JsonObject payload)
    {
        if (_active is not null)
        {
            EmitFailure(FormatName(kind), "export_busy", Text(
                "另一项导出仍在进行，请等待完成后再试。",
                "Another export is still running. Please wait for it to finish."));
            return;
        }
        var title = (JsonUtil.String(payload, "title") ?? "").Trim();
        if (title.Length == 0) title = Text("未命名文档", "Untitled");
        var suggested = JsonUtil.String(payload, "suggestedName") ?? "";
        var root = _state.GetCurrentRootDir() ?? "";
        _active = new ExportWindow(this, _host, _state, kind, payload.ToJsonString(), title, suggested, root);
        _active.Show();
    }

    // ------------------------------------------------------------------ environment

    internal Task<CoreWebView2Environment> GetEnvironmentAsync()
    {
        if (_environment is null)
        {
            var folder = Path.Combine(_host.Paths.WebViewDataDir, "Export");
            var options = new CoreWebView2EnvironmentOptions(
                "--force-device-scale-factor=1 --force-color-profile=srgb");
            _environment = CoreWebView2Environment.CreateAsync(null, folder, options);
        }
        return _environment;
    }

    // ------------------------------------------------------------------ completion

    internal void Finish(ExportWindow window, JsonObject result)
    {
        if (window.IsFinished) return;
        window.IsFinished = true;
        if (ReferenceEquals(_active, window)) _active = null;
        result["type"] = "exportResult";
        if (!_host.IsDisposed) _host.Emit(result);
        if (!window.IsDisposed)
        {
            try { window.BeginInvoke(new Action(() => { if (!window.IsDisposed) window.Close(); })); }
            catch { window.Close(); }
        }
    }

    internal void EmitFailure(string format, string code, string message, bool cancelled = false)
    {
        if (_host.IsDisposed) return;
        _host.Emit(new JsonObject
        {
            ["type"] = "exportResult",
            ["format"] = format,
            ["ok"] = false,
            ["code"] = code,
            ["message"] = message,
            ["cancelled"] = cancelled
        });
    }

    internal string Text(string zh, string en)
        => _state.Language.StartsWith("en", StringComparison.OrdinalIgnoreCase) ? en : zh;

    internal static string FormatName(ExportKind kind) => kind switch
    {
        ExportKind.Png => "png",
        ExportKind.Pdf => "pdf",
        _ => "word"
    };

    internal static string SanitizeFileName(string? name, string fallback)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var chars = (name ?? "").Trim().Select(c => invalid.Contains(c) || char.IsControl(c) ? '_' : c).ToArray();
        var cleaned = new string(chars).Trim().TrimEnd('.', ' ');
        if (cleaned.Length == 0) cleaned = fallback;
        if (cleaned.Length > 90) cleaned = cleaned[..90].TrimEnd('.', ' ');
        var stem = cleaned.Split('.')[0].ToUpperInvariant();
        if (stem is "CON" or "PRN" or "AUX" or "NUL" || (stem.Length == 4 && (stem.StartsWith("COM") || stem.StartsWith("LPT")) && char.IsDigit(stem[3])))
            cleaned = "_" + cleaned;
        return cleaned.Length == 0 ? fallback : cleaned;
    }

    internal string SuggestedBaseName(string suggested, string title, string extension)
    {
        var raw = suggested.Trim();
        if (raw.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
            raw = raw[..^extension.Length];
        if (raw.Trim().Length == 0) raw = title;
        return SanitizeFileName(raw, "Quilldove");
    }

    internal string UniqueDocumentPath(string dir, string baseName, string extension)
    {
        Directory.CreateDirectory(dir);
        var candidate = Path.Combine(dir, baseName + extension);
        for (var n = 2; File.Exists(candidate); n++)
            candidate = Path.Combine(dir, $"{baseName} ({n}){extension}");
        return candidate;
    }

    internal string[] UniquePngPaths(string dir, string baseName, int pageCount)
    {
        Directory.CreateDirectory(dir);
        for (var n = 1; ; n++)
        {
            var stem = n == 1 ? baseName : $"{baseName} ({n})";
            string[] paths;
            if (pageCount == 1) paths = new[] { Path.Combine(dir, stem + ".png") };
            else
            {
                paths = new string[pageCount];
                for (var i = 0; i < pageCount; i++)
                    paths[i] = Path.Combine(dir, $"{stem}-{i + 1:00}.png");
            }
            if (paths.All(p => !File.Exists(p))) return paths;
            if (n > 500) throw new IOException("同名文件过多。");
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        try { _active?.Close(); } catch { }
        _active = null;
    }
}

internal enum ExportKind { Png, Word, Pdf }

/// <summary>Off-screen WebView2 window that hosts one export page.</summary>
internal sealed class ExportWindow : Form
{
    private readonly ExportService _service;
    private readonly MainForm _host;
    private readonly AppStateService _state;
    private readonly ExportKind _kind;
    private readonly string _payloadJson;
    private readonly string _title;
    private readonly string _suggested;
    private readonly string _rootDir;
    private readonly WebView2 _web;
    private readonly string _format;
    internal bool IsFinished;
    private bool _loadFailed;
    private bool _closingForApp;
    private TaskCompletionSource<bool>? _navigation;

    // PNG state, filled by the synchronous host object.
    private string _pngPagesJson = "";
    private int _pngWidth;
    private int _pngHeight;
    private readonly MemoryStream _wordBytes = new();

    public ExportWindow(ExportService service, MainForm host, AppStateService state, ExportKind kind,
        string payloadJson, string title, string suggested, string rootDir)
    {
        _service = service;
        _host = host;
        _state = state;
        _kind = kind;
        _payloadJson = payloadJson;
        _title = title;
        _suggested = suggested;
        _rootDir = rootDir;
        _format = ExportService.FormatName(kind);
        AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Location = new Point(-32000, -32000);
        // The shared PNG renderer measures the viewport in the 1080 px design
        // space and rejects any extra width as horizontal overflow.
        ClientSize = new Size(1080, 1600);
        Text = "Quilldove Export";
        BackColor = Color.White;
        _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.White };
        Controls.Add(_web);
        Load += OnLoadAsync;
        FormClosing += (_, _) =>
        {
            if (!IsFinished && !_closingForApp && !_loadFailed)
            {
                _service.Finish(this, new JsonObject
                {
                    ["format"] = _format,
                    ["ok"] = false,
                    ["code"] = "export_cancelled",
                    ["message"] = _service.Text(
                        "导出窗口已关闭，未保存不完整的文件。", "The export window closed; no incomplete file was saved."),
                    ["cancelled"] = true
                });
            }
            try { _wordBytes.Dispose(); } catch { }
        };
    }

    internal void CloseForApp()
    {
        _closingForApp = true;
        IsFinished = true;
        try { Close(); } catch { }
    }

    private async void OnLoadAsync(object? sender, EventArgs e)
    {
        try
        {
            var env = await _service.GetEnvironmentAsync();
            if (IsDisposed) return;
            await _web.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = _web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = _host.DevToolsEnabled;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.SetVirtualHostNameToFolderMapping("quilldove.local", _host.Paths.WebRoot, CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (_, args) =>
            {
                if (!(args.Uri.StartsWith("https://quilldove.local/", StringComparison.OrdinalIgnoreCase) ||
                      args.Uri.StartsWith("about:blank", StringComparison.OrdinalIgnoreCase)))
                    args.Cancel = true;
            };
            core.NewWindowRequested += (_, args) => args.Handled = true;

            await core.AddScriptToExecuteOnDocumentCreatedAsync(DesktopAdapter.LoadScript(_host.Paths.WebRoot));
            if (_kind == ExportKind.Png)
            {
                core.AddHostObjectToScript("AndroidExport", new PngExportBridge(this));
                _navigation = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                core.NavigationCompleted += (_, args) =>
                {
                    if (args.IsSuccess) _navigation.TrySetResult(true);
                    else _navigation.TrySetException(new InvalidOperationException("导出页面加载失败：" + args.WebErrorStatus));
                };
                core.Navigate("https://quilldove.local/export.html");
            }
            else
            {
                core.AddHostObjectToScript("AndroidDocExport", new DocumentExportBridge(this));
                _navigation = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                core.NavigationCompleted += (_, args) =>
                {
                    if (args.IsSuccess) _navigation.TrySetResult(true);
                    else _navigation.TrySetException(new InvalidOperationException("导出页面加载失败：" + args.WebErrorStatus));
                };
                core.Navigate("https://quilldove.local/doc-export.html");
            }
            var completed = await Task.WhenAny(_navigation.Task, Task.Delay(30_000));
            if (completed != _navigation.Task)
                throw new TimeoutException(_service.Text("导出页面加载超时。", "The export page took too long to load."));
            await _navigation.Task;
        }
        catch (Exception ex)
        {
            if (IsDisposed || _closingForApp) return;
            _loadFailed = true;
            Fail("init", ex.Message);
        }
    }

    // ------------------------------------------------------------------ PNG host object

    internal string GetPayload() => _payloadJson;

    internal string LoadImageData(string? folderId, string relativePath)
    {
        // Exports are tied to the document that started them, even if the reader navigates away.
        if (!string.IsNullOrEmpty(_rootDir))
            return _state.LoadImageDataFrom(_rootDir, null, relativePath);
        return _state.LoadImageData(folderId, relativePath);
    }

    internal bool ReadyPng(int width, int height, string pagesJson)
    {
        if (IsFinished || _kind != ExportKind.Png) return false;
        _pngWidth = width;
        _pngHeight = height;
        _pngPagesJson = pagesJson ?? "";
        _ = RunPngAsync();
        return true;
    }

    internal void Fail(string code, string message)
    {
        if (IsFinished) return;
        Finish(new JsonObject
        {
            ["format"] = _format,
            ["ok"] = false,
            ["code"] = string.IsNullOrWhiteSpace(code) ? "export_failed" : code,
            ["message"] = string.IsNullOrWhiteSpace(message) ? _service.Text("导出没有完成，请重试。", "The export did not finish. Please try again.") : message,
            ["cancelled"] = false
        });
    }

    private void Finish(JsonObject result)
    {
        if (IsFinished) return;
        _service.Finish(this, result);
    }

    private void Succeed(JsonObject result)
    {
        if (IsFinished) return;
        _service.Finish(this, result);
    }

    private async Task RunPngAsync()
    {
        var temps = new List<string>();
        try
        {
            if (_pngWidth != 1080) throw new ExportFailure("invalid_size", $"意外的导出宽度：{_pngWidth}");
            if (_pngHeight < 1 || _pngHeight > 30_000) throw new ExportFailure("too_large", _service.Text("文档过长，无法导出为长图。", "This document is too long to export as an image."));
            var pages = new List<(int Start, int End, int Height)>();
            var parsed = JsonNode.Parse(string.IsNullOrEmpty(_pngPagesJson) ? "[]" : _pngPagesJson) as JsonArray
                ?? throw new ExportFailure("invalid_pages", "导出分页信息无效。");
            if (parsed.Count < 1 || parsed.Count > 20)
                throw new ExportFailure("invalid_pages", "导出分页数量超出限制。");
            var cursor = 0;
            foreach (var node in parsed)
            {
                if (node is not JsonObject page) throw new ExportFailure("invalid_pages", "导出分页信息无效。");
                var start = IntValue(page, "start");
                var end = IntValue(page, "end");
                var h = IntValue(page, "height");
                if (start != cursor || h < 1 || h != end - start || end > _pngHeight)
                    throw new ExportFailure("invalid_pages", "导出分页信息无效。");
                pages.Add((start, end, h));
                cursor = end;
            }
            if (cursor != _pngHeight) throw new ExportFailure("invalid_pages", "导出分页未覆盖整篇文档。");

            var core = _web.CoreWebView2 ?? throw new InvalidOperationException("导出页面尚未准备好。");
            var baseName = _service.SuggestedBaseName(_suggested, _title, ".png");
            var dir = _host.Paths.PngExportDir;
            var finals = _service.UniquePngPaths(dir, baseName, pages.Count);
            long totalBytes = 0;
            for (var p = 0; p < pages.Count; p++)
            {
                var page = pages[p];
                var temp = Path.Combine(dir, $"~quilldove-{Guid.NewGuid():N}.png");
                temps.Add(temp);
                using (var canvas = new Bitmap(1080, page.Height, PixelFormat.Format32bppArgb))
                using (var graphics = Graphics.FromImage(canvas))
                {
                    graphics.CompositingMode = System.Drawing.Drawing2D.CompositingMode.SourceCopy;
                    graphics.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                    graphics.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
                    for (var offset = 0; offset < page.Height; offset += 2048)
                    {
                        if (IsDisposed || IsFinished) throw new OperationCanceledException();
                        var slice = Math.Min(2048, page.Height - offset);
                        var args = JsonSerializer.Serialize(new
                        {
                            format = "png",
                            fromSurface = true,
                            captureBeyondViewport = true,
                            clip = new
                            {
                                x = 0,
                                y = (double)(page.Start + offset),
                                width = (double)1080,
                                height = (double)slice,
                                scale = 1
                            }
                        });
                        var raw = await core.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", args);
                        using var doc = JsonDocument.Parse(raw);
                        var b64 = doc.RootElement.TryGetProperty("data", out var data) ? data.GetString() : null;
                        if (string.IsNullOrEmpty(b64))
                            throw new ExportFailure("screenshot", "浏览器没有返回截图数据。");
                        var bytes = Convert.FromBase64String(b64);
                        using var ms = new MemoryStream(bytes);
                        using var tile = new Bitmap(ms);
                        if (tile.Width != 1080 || tile.Height != slice)
                            throw new ExportFailure("screenshot_size", $"截图尺寸异常：{tile.Width}×{tile.Height}，预期 1080×{slice}。");
                        graphics.DrawImage(tile, new Rectangle(0, offset, 1080, slice),
                            0, 0, tile.Width, tile.Height, GraphicsUnit.Pixel);
                    }
                    canvas.Save(temp, ImageFormat.Png);
                }
                totalBytes += new FileInfo(temp).Length;
            }
            for (var i = 0; i < finals.Length; i++)
            {
                if (File.Exists(finals[i])) throw new IOException("目标文件已存在。");
                File.Move(temps[i], finals[i]);
                temps[i] = finals[i];
            }
            temps.Clear();
            Succeed(new JsonObject
            {
                ["format"] = "png",
                ["ok"] = true,
                ["width"] = _pngWidth,
                ["height"] = _pngHeight,
                ["bytes"] = totalBytes,
                ["pageCount"] = pages.Count,
                ["fileName"] = Path.GetFileName(finals[0]),
                ["fileNames"] = new JsonArray(finals.Select(f => (JsonNode?)JsonValue.Create(Path.GetFileName(f))).ToArray()),
                ["savedToGallery"] = false,
                ["savedToAppFolder"] = true
            });
        }
        catch (ExportFailure ex)
        {
            Fail(ex.Code, ex.Message);
        }
        catch (OperationCanceledException) when (IsDisposed || IsFinished)
        {
            // App is closing or export was superseded; do not report a failure.
        }
        catch (Exception ex)
        {
            Fail("export_failed", _service.Text("导出没有完成，请重试。", "The export did not finish. Please try again.") + " " + ex.Message);
        }
        finally
        {
            foreach (var t in temps)
            {
                try { if (File.Exists(t) && (Path.GetFileName(t).StartsWith("~quilldove-") || !File.Exists(t))) File.Delete(t); } catch { }
            }
        }
    }

    // ------------------------------------------------------------------ Word / PDF host object

    internal bool WriteChunk(string base64)
    {
        if (_kind == ExportKind.Png || IsFinished) return false;
        try
        {
            var bytes = Convert.FromBase64String(base64 ?? "");
            if (_wordBytes.Length + bytes.Length > 512L * 1024 * 1024) return false;
            _wordBytes.Write(bytes, 0, bytes.Length);
            return true;
        }
        catch { return false; }
    }

    internal bool ReadyDocument(string metaJson)
    {
        if (IsFinished) return false;
        _ = RunDocumentAsync(metaJson);
        return true;
    }

    private async Task RunDocumentAsync(string metaJson)
    {
        string? temp = null;
        try
        {
            if (_kind == ExportKind.Png) throw new InvalidOperationException("导出类型不匹配。");
            var meta = JsonNode.Parse(metaJson ?? "{}") as JsonObject ?? throw new ExportFailure("invalid_meta", "导出信息不完整。");
            var format = _kind == ExportKind.Word ? "word" : "pdf";
            var cliFormat = JsonUtil.String(meta, "format");
            if (!string.IsNullOrEmpty(cliFormat) && cliFormat != format)
                throw new ExportFailure("invalid_meta", "导出类型不匹配。");
            var title = JsonUtil.String(meta, "title");
            if (string.IsNullOrWhiteSpace(title)) title = _title;
            string extension = _kind == ExportKind.Word ? ".docx" : ".pdf";
            var baseName = _service.SuggestedBaseName(_suggested, title, extension);
            Directory.CreateDirectory(_host.Paths.WordExportDir);
            var path = _service.UniqueDocumentPath(_host.Paths.WordExportDir, baseName, extension);
            temp = Path.Combine(_host.Paths.WordExportDir, $"~quilldove-{Guid.NewGuid():N}{extension}");

            if (_kind == ExportKind.Word)
            {
                var expected = LongValue(meta, "bytes");
                var data = _wordBytes.ToArray();
                if (expected > 0 && data.LongLength != expected)
                    throw new ExportFailure("word_incomplete", "Word 文档写入不完整，请重试。");
                if (data.LongLength < 4 || data[0] != 0x50 || data[1] != 0x4B)
                    throw new ExportFailure("word_invalid", "生成的 Word 文档数据无效。");
                if (data.LongLength > 256L * 1024 * 1024)
                    throw new ExportFailure("too_large", "Word 文档超过大小上限。");
                await File.WriteAllBytesAsync(temp, data);
                File.Move(temp, path);
                temp = null;
                Succeed(new JsonObject
                {
                    ["format"] = "word",
                    ["ok"] = true,
                    ["fileName"] = Path.GetFileName(path),
                    ["bytes"] = data.LongLength,
                    ["pageCount"] = 0,
                    ["estimatedPages"] = LongValue(meta, "estimatedPages"),
                    ["blocks"] = LongValue(meta, "blocks"),
                    ["savedToDownloads"] = false,
                    ["savedToAppFolder"] = true
                });
            }
            else
            {
                var core = _web.CoreWebView2 ?? throw new InvalidOperationException("导出页面尚未准备好。");
                var settings = core.Environment.CreatePrintSettings();
                settings.PageWidth = 8.27;
                settings.PageHeight = 11.69;
                settings.MarginTop = 0;
                settings.MarginBottom = 0;
                settings.MarginLeft = 0;
                settings.MarginRight = 0;
                settings.ShouldPrintBackgrounds = true;
                settings.ShouldPrintHeaderAndFooter = false;
                await Task.Delay(80);
                var ok = await core.PrintToPdfAsync(temp, settings);
                if (!ok || !File.Exists(temp)) throw new ExportFailure("print", "PDF 生成失败，请重试。");
                File.Move(temp, path);
                temp = null;
                var size = new FileInfo(path).Length;
                Succeed(new JsonObject
                {
                    ["format"] = "pdf",
                    ["ok"] = true,
                    ["fileName"] = Path.GetFileName(path),
                    ["bytes"] = size,
                    ["pageCount"] = 0,
                    ["estimatedPages"] = LongValue(meta, "estimatedPages"),
                    ["savedToDownloads"] = false,
                    ["savedToAppFolder"] = true
                });
            }
        }
        catch (ExportFailure ex)
        {
            Fail(ex.Code, ex.Message);
        }
        catch (Exception ex)
        {
            Fail("export_failed", _service.Text("导出没有完成，请重试。", "The export did not finish. Please try again.") + " " + ex.Message);
        }
        finally
        {
            try { if (temp is not null && File.Exists(temp)) File.Delete(temp); } catch { }
        }
    }

    private static int IntValue(JsonObject obj, string name)
    {
        if (obj[name] is JsonValue v)
        {
            if (v.TryGetValue<int>(out var i)) return i;
            if (v.TryGetValue<double>(out var d)) return (int)Math.Round(d);
        }
        throw new ExportFailure("invalid_pages", "导出分页信息无效。");
    }

    private static long LongValue(JsonObject obj, string name)
    {
        if (obj[name] is JsonValue v)
        {
            if (v.TryGetValue<long>(out var l)) return l;
            if (v.TryGetValue<double>(out var d)) return (long)Math.Round(d);
        }
        return 0;
    }
}

internal sealed class ExportFailure : Exception
{
    public string Code { get; }
    public ExportFailure(string code, string message) : base(message) { Code = code; }
}

/// <summary>Synchronous COM host object exposed as window.AndroidExport in export.html.</summary>
[System.Runtime.InteropServices.ComVisible(true)]
[System.Runtime.InteropServices.ClassInterface(System.Runtime.InteropServices.ClassInterfaceType.AutoDual)]
public sealed class PngExportBridge
{
    private readonly ExportWindow _window;
    internal PngExportBridge(ExportWindow window) { _window = window; }
    public string getPayload() => _window.GetPayload();
    public string loadImageData(string folderId, string relativePath) => _window.LoadImageData(folderId, relativePath);
    public bool ready(int width, int height, string pagesJson) => _window.ReadyPng(width, height, pagesJson);
    public void fail(string code, string message) => _window.Fail(code, message);
}

/// <summary>Synchronous COM host object exposed as window.AndroidDocExport in doc-export.html.</summary>
[System.Runtime.InteropServices.ComVisible(true)]
[System.Runtime.InteropServices.ClassInterface(System.Runtime.InteropServices.ClassInterfaceType.AutoDual)]
public sealed class DocumentExportBridge
{
    private readonly ExportWindow _window;
    internal DocumentExportBridge(ExportWindow window) { _window = window; }
    public string getPayload() => _window.GetPayload();
    public string loadImageData(string folderId, string relativePath) => _window.LoadImageData(folderId, relativePath);
    public bool writeChunk(string base64) => _window.WriteChunk(base64);
    public bool ready(string metaJson) => _window.ReadyDocument(metaJson);
    public void fail(string code, string message) => _window.Fail(code, message);
}
