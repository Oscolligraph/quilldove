using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Quilldove.Desktop;

/// <summary>
/// Synchronous host object exposed as window.Android / chrome.webview.hostObjects.sync.Android.
/// WebView2 forbids calling JavaScript from inside a synchronous host method, so events are
/// always queued in MainForm and delivered later via ExecuteScriptAsync.
/// </summary>
[ComVisible(true)]
[ClassInterface(ClassInterfaceType.AutoDual)]
public sealed class NativeBridge
{
    private readonly MainForm _host;
    private readonly AppStateService _state;

    internal NativeBridge(MainForm host, AppStateService state)
    {
        _host = host;
        _state = state;
    }

    private void Error(string message) => _host.Emit(new JsonObject { ["type"] = "error", ["message"] = message });

    private void Safe(Action action)
    {
        try { action(); }
        catch (Exception ex)
        {
            _state.Log("bridge error: " + ex);
            Error(ex.Message);
        }
    }

    // ------------------------------------------------------------ bootstrap/settings
    public string getBootstrap() => JsonUtil.Serialize(_state.GetBootstrap());

    public void onPageReady() => _host.PageReady();

    public string getLanguage() => _state.Language;

    public string getSystemTheme() => MainForm.GetSystemThemeName();

    public void setSystemBars(string mode, string bg)
    {
        // The desktop window uses the system title bar; web content styles itself.
    }

    public void saveSettings(string json)
    {
        if (!_state.SaveSettingsJson(json)) Error("无法保存设置。");
    }

    public void setAutoCheck(bool value) => _state.SetAutoCheck(value);

    // ------------------------------------------------------------ legacy/browser-compatible methods
    public string loadImageData(string? folderId, string relativePath) => _state.LoadImageData(folderId, relativePath);

    public bool openRelativeAsset(string relativePath, string mime) => _state.OpenRelativeAsset(relativePath, mime);

    public string openRelativeDoc(string relativePath, string fragment)
    {
        try
        {
            var doc = _state.OpenRelativeDoc(relativePath, fragment ?? "");
            return JsonUtil.Serialize(doc.ToJson());
        }
        catch (Exception ex)
        {
            return JsonUtil.Serialize(new JsonObject { ["error"] = ex.Message });
        }
    }

    public void copyText(string text)
    {
        try
        {
            if (!string.IsNullOrEmpty(text)) System.Windows.Forms.Clipboard.SetText(text);
        }
        catch (Exception ex) { Error("复制失败：" + ex.Message); }
    }

    // ------------------------------------------------------------ opening
    public void pickFile() => _host.Post(PickFileUi);

    public void pickFolder(string matchName) => _host.Post(() => PickFolderUi(matchName ?? ""));

    public void pickCreateFile(string markdown) => _host.Post(() => PickCreateFileUi(markdown ?? ""));

    public void openFolder(string folderId)
    {
        Safe(() =>
        {
            var scanned = _state.OpenFolder(folderId);
            _host.Emit(new JsonObject
            {
                ["type"] = "folder",
                ["folder"] = scanned.Folder.ToPublicJson(),
                ["docs"] = DocsArray(scanned.Docs),
                ["bootstrap"] = _state.GetBootstrap()
            });
        });
    }

    public void openRecent(string key)
    {
        Safe(() => _host.Emit(new JsonObject { ["type"] = "document", ["doc"] = _state.OpenRecent(key).ToJson() }));
    }

    public void openLibraryDoc(string folderId, string relativePath)
    {
        Safe(() => _host.Emit(new JsonObject { ["type"] = "document", ["doc"] = _state.LoadLibrary(folderId, relativePath).ToJson() }));
    }

    // ------------------------------------------------------------ save/create
    public void saveDocument(string markdown)
    {
        Safe(() =>
        {
            var doc = _state.SaveDocument(markdown ?? "");
            _host.Emit(new JsonObject { ["type"] = "saveResult", ["ok"] = true, ["doc"] = doc.ToJson() });
        });
    }

    public void saveDocumentAs(string markdown) => _host.Post(() => SaveDocumentAsUi(markdown ?? ""));

    public void createInFolder(string folderId, string name, string markdown)
    {
        Safe(() =>
        {
            var doc = _state.CreateInFolder(folderId, name ?? "", markdown ?? "");
            _host.Emit(new JsonObject { ["type"] = "editDocument", ["doc"] = doc.ToJson(), ["isNew"] = true });
        });
    }

    // ------------------------------------------------------------ library mutations
    public void removeFolder(string folderId)
    {
        Safe(() => _host.Emit(BootstrapEvent(_state.RemoveFolder(folderId))));
    }

    public void clearRecents()
    {
        Safe(() => _host.Emit(BootstrapEvent(_state.ClearRecents())));
    }

    // ------------------------------------------------------------ exports
    public void startExport(string payload) => _host.StartPngExport(payload ?? "");

    public void startDocumentExport(string payload) => _host.StartDocumentExport(payload ?? "");

    // ------------------------------------------------------------ updates
    public void checkForUpdates() => _host.Updater.CheckForUpdates(userInitiated: true);

    public void checkForUpdatesAuto() => _host.Updater.CheckForUpdates(userInitiated: false);

    public void downloadUpdate() => _host.Updater.DownloadUpdate();

    public void cancelUpdateDownload() => _host.Updater.CancelDownload();

    public void installUpdate() => _host.Updater.InstallUpdate();

    // ------------------------------------------------------------ UI-thread dialogs
    private void PickFileUi()
    {
        try
        {
            using var dlg = new OpenFileDialog
            {
                Title = "打开 Markdown 文档",
                Filter = "Markdown 文档 (*.md;*.markdown;*.mdown;*.mkd)|*.md;*.markdown;*.mdown;*.mkd|所有文件 (*.*)|*.*",
                CheckFileExists = true,
                Multiselect = false
            };
            if (dlg.ShowDialog(_host) != DialogResult.OK) return;
            var doc = _state.OpenFile(dlg.FileName);
            _host.Emit(new JsonObject { ["type"] = "document", ["doc"] = doc.ToJson() });
        }
        catch (Exception ex) { Safe(() => { throw new IOException(ex.Message); }); }
    }

    private void PickFolderUi(string matchName)
    {
        try
        {
            using var dlg = new FolderBrowserDialog
            {
                Description = "选择要加入书架的文件夹",
                UseDescriptionForTitle = true,
                ShowNewFolderButton = true
            };
            if (dlg.ShowDialog(_host) != DialogResult.OK) return;
            var scanned = _state.AddFolder(dlg.SelectedPath);
            var evt = new JsonObject
            {
                ["type"] = "folderPicked",
                ["folder"] = scanned.Folder.ToPublicJson(),
                ["docs"] = DocsArray(scanned.Docs),
                ["bootstrap"] = _state.GetBootstrap(),
                ["matchRequested"] = matchName
            };
            if (!string.IsNullOrWhiteSpace(matchName))
            {
                var matches = scanned.Docs.Where(d => string.Equals(JsonUtil.String(d, "name"), Path.GetFileName(matchName), StringComparison.OrdinalIgnoreCase)).ToList();
                if (matches.Count == 1)
                {
                    var rel = JsonUtil.String(matches[0], "relativePath")!;
                    var doc = _state.LoadLibrary(scanned.Folder.Id, rel);
                    evt["matchedDoc"] = doc.ToJson();
                }
            }
            _host.Emit(evt);
        }
        catch (Exception ex) { Safe(() => { throw new IOException(ex.Message); }); }
    }

    private void PickCreateFileUi(string markdown)
    {
        try
        {
            using var dlg = new SaveFileDialog
            {
                Title = "新建 Markdown 文档",
                Filter = "Markdown 文档 (*.md)|*.md|Markdown 文档 (*.markdown)|*.markdown|所有文件 (*.*)|*.*",
                DefaultExt = "md",
                AddExtension = true,
                OverwritePrompt = true,
                FileName = "未命名.md"
            };
            if (dlg.ShowDialog(_host) != DialogResult.OK)
            {
                _host.Emit(new JsonObject { ["type"] = "pickerCancelled", ["kind"] = "create" });
                return;
            }
            var doc = _state.SaveDocumentAs(dlg.FileName, markdown);
            _host.Emit(new JsonObject { ["type"] = "editDocument", ["doc"] = doc.ToJson(), ["isNew"] = true });
        }
        catch (Exception ex)
        {
            _host.Emit(new JsonObject { ["type"] = "error", ["message"] = ex.Message });
        }
    }

    private void SaveDocumentAsUi(string markdown)
    {
        try
        {
            var suggested = _state.CurrentSuggestedName ?? "未命名.md";
            using var dlg = new SaveFileDialog
            {
                Title = "另存为 Markdown 文档",
                Filter = "Markdown 文档 (*.md)|*.md|Markdown 文档 (*.markdown)|*.markdown|所有文件 (*.*)|*.*",
                DefaultExt = "md",
                AddExtension = true,
                OverwritePrompt = true,
                FileName = suggested
            };
            if (dlg.ShowDialog(_host) != DialogResult.OK)
            {
                _host.Emit(new JsonObject { ["type"] = "saveResult", ["ok"] = false, ["cancelled"] = true });
                return;
            }
            var doc = _state.SaveDocumentAs(dlg.FileName, markdown);
            _host.Emit(new JsonObject { ["type"] = "saveResult", ["ok"] = true, ["doc"] = doc.ToJson() });
        }
        catch (Exception ex)
        {
            _host.Emit(new JsonObject { ["type"] = "saveResult", ["ok"] = false, ["message"] = ex.Message });
        }
    }

    // ------------------------------------------------------------ helpers
    private static JsonArray DocsArray(IEnumerable<JsonObject> docs)
    {
        var arr = new JsonArray();
        foreach (var d in docs) arr.Add(d.DeepClone());
        return arr;
    }

    private static JsonObject BootstrapEvent(JsonObject bootstrap)
    {
        var evt = new JsonObject { ["type"] = "bootstrap" };
        foreach (var pair in bootstrap) evt[pair.Key] = pair.Value?.DeepClone();
        return evt;
    }
}
