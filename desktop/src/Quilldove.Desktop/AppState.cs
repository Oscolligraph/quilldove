using System.Text;
using System.Text.Json.Nodes;

namespace Quilldove.Desktop;

internal sealed class DocumentRecord
{
    public string Title { get; set; } = "";
    public string Name { get; set; } = "";
    public string Markdown { get; set; } = "";
    public string PathLabel { get; set; } = "";
    public string Source { get; set; } = "file";
    public string Key { get; set; } = "";
    public string FilePath { get; set; } = "";
    public string UriString { get; set; } = "";
    public string Fragment { get; set; } = "";
    public string? FolderId { get; set; }
    public string? FolderName { get; set; }
    public string? RelativePath { get; set; }
    public long Size { get; set; }
    public long Modified { get; set; }
    public bool Writable { get; set; }

    public JsonObject ToJson()
    {
        return new JsonObject
        {
            ["title"] = Title,
            ["name"] = Name,
            ["markdown"] = Markdown,
            ["folderId"] = FolderId,
            ["folderName"] = FolderName,
            ["relativePath"] = RelativePath,
            ["pathLabel"] = PathLabel,
            ["source"] = Source,
            ["key"] = string.IsNullOrEmpty(Key) ? null : Key,
            ["uriString"] = UriString,
            ["fragment"] = Fragment,
            ["size"] = Size,
            ["modified"] = Modified,
            ["writable"] = Writable
        };
    }
}

internal sealed class FolderRecord
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Path { get; set; } = "";
    public int Count { get; set; }
    public bool Writable { get; set; } = true;

    public JsonObject ToPublicJson() => new()
    {
        ["id"] = Id,
        ["name"] = Name,
        ["count"] = Count,
        ["writable"] = Writable
    };

    public JsonObject ToStoredJson() => new()
    {
        ["id"] = Id,
        ["name"] = Name,
        ["path"] = Path,
        ["writable"] = Writable
    };
}

internal sealed class RecentRecord
{
    public string Key { get; set; } = "";
    public string Title { get; set; } = "";
    public string Name { get; set; } = "";
    public string Source { get; set; } = "file";
    public string? FolderId { get; set; }
    public string? FolderName { get; set; }
    public string? RelativePath { get; set; }
    public string PathLabel { get; set; } = "";
    public string UriString { get; set; } = "";
    public string FilePath { get; set; } = "";
    public long Size { get; set; }
    public long Modified { get; set; }

    public JsonObject ToPublicJson() => new()
    {
        ["key"] = Key,
        ["title"] = Title,
        ["name"] = Name,
        ["source"] = Source,
        ["folderId"] = FolderId,
        ["relativePath"] = RelativePath,
        ["pathLabel"] = PathLabel,
        ["uriString"] = UriString,
        ["size"] = Size,
        ["modified"] = Modified
    };

    public JsonObject ToStoredJson() => new()
    {
        ["key"] = Key,
        ["title"] = Title,
        ["name"] = Name,
        ["source"] = Source,
        ["folderId"] = FolderId,
        ["folderName"] = FolderName,
        ["relativePath"] = RelativePath,
        ["pathLabel"] = PathLabel,
        ["uriString"] = UriString,
        ["filePath"] = FilePath,
        ["size"] = Size,
        ["modified"] = Modified
    };
}

internal sealed class FolderDocsResult
{
    public FolderRecord Folder { get; init; } = new();
    public List<JsonObject> Docs { get; init; } = new();
}

/// <summary>
/// Local-first document store. It mirrors the observable Android AppStore contract, but uses
/// ordinary Windows files and folders. All writes are atomic; no user file is deleted.
/// </summary>
internal sealed class AppStateService
{
    public const long MaxDocBytes = 8_388_608;
    private const int MaxRecents = 20;
    private const int MaxEntriesPerScan = 20_000;
    private const int MaxDocsPerFolder = 5_000;
    private const int MaxDepth = 24;
    public const string Repo = "Oscolligraph/quilldove";

    private readonly AppPaths _paths;
    private readonly object _settingsLock = new();
    private readonly object _libraryLock = new();
    private readonly object _docLock = new();
    private readonly List<FolderRecord> _folders = new();
    private readonly List<RecentRecord> _recents = new();
    private readonly JsonObject _settings;
    private DocumentRecord? _current;

    public AppStateService(AppPaths paths)
    {
        _paths = paths;
        _settings = LoadSettings();
        LoadLibrary();
        RefreshFolderCountsOnStartup();
    }

    // ------------------------------------------------------------------ settings

    private JsonObject DefaultSettings() => new()
    {
        ["language"] = "zh-CN",
        ["theme"] = "system",
        ["accent"] = "#B44B36",
        ["fontSize"] = 17,
        ["fontFamily"] = "serif",
        ["autoCheck"] = true
    };

    private JsonObject LoadSettings()
    {
        JsonObject? stored = null;
        try
        {
            if (File.Exists(_paths.SettingsFile))
                stored = JsonUtil.ParseObject(File.ReadAllText(_paths.SettingsFile, Encoding.UTF8));
        }
        catch { }
        var result = DefaultSettings();
        if (stored is not null)
        {
            foreach (var pair in stored) result[pair.Key] = pair.Value?.DeepClone();
        }
        return result;
    }

    public string GetSettingsJson()
    {
        lock (_settingsLock) return JsonUtil.Serialize(_settings);
    }

    public string Language
    {
        get
        {
            lock (_settingsLock)
            {
                if (_settings["language"] is JsonValue value && value.TryGetValue<string>(out var language)
                    && !string.IsNullOrWhiteSpace(language))
                    return language;
                return "zh-CN";
            }
        }
    }

    public bool SaveSettingsJson(string json)
    {
        var incoming = JsonUtil.ParseObject(json);
        if (incoming is null) return false;
        lock (_settingsLock)
        {
            // Merge instead of replace: future/profile fields survive an older web page.
            foreach (var pair in incoming)
            {
                if (pair.Key.Equals("profile", StringComparison.Ordinal) && pair.Value is null) continue;
                _settings[pair.Key] = pair.Value?.DeepClone();
            }
            try
            {
                JsonUtil.WriteAllTextAtomic(_paths.SettingsFile, JsonUtil.Serialize(_settings, pretty: true));
                return true;
            }
            catch { return false; }
        }
    }

    public bool AutoCheck
    {
        get
        {
            lock (_settingsLock)
            {
                if (_settings["autoCheck"] is JsonValue v && v.TryGetValue<bool>(out var b)) return b;
                return true;
            }
        }
    }

    public void SetAutoCheck(bool value)
    {
        lock (_settingsLock)
        {
            _settings["autoCheck"] = value;
            try { JsonUtil.WriteAllTextAtomic(_paths.SettingsFile, JsonUtil.Serialize(_settings, pretty: true)); } catch { }
        }
    }

    // ------------------------------------------------------------------ library persistence

    private void LoadLibrary()
    {
        JsonObject? stored = null;
        try
        {
            if (File.Exists(_paths.LibraryFile))
                stored = JsonUtil.ParseObject(File.ReadAllText(_paths.LibraryFile, Encoding.UTF8));
        }
        catch { }
        if (stored is not null)
        {
            if (stored["folders"] is JsonArray folders)
            {
                foreach (var node in folders)
                {
                    if (node is not JsonObject f) continue;
                    var path = JsonUtil.String(f, "path");
                    if (string.IsNullOrWhiteSpace(path)) continue;
                    if (_folders.Any(x => string.Equals(x.Path, path, StringComparison.OrdinalIgnoreCase))) continue;
                    _folders.Add(new FolderRecord
                    {
                        Id = JsonUtil.String(f, "id") ?? JsonUtil.NewId("f"),
                        Name = JsonUtil.String(f, "name") ?? "",
                        Path = path,
                        Writable = f["writable"] is JsonValue w && w.TryGetValue<bool>(out var wb) ? wb : true
                    });
                }
            }
            if (stored["recents"] is JsonArray recents)
            {
                foreach (var node in recents)
                {
                    if (node is not JsonObject r) continue;
                    var key = JsonUtil.String(r, "key");
                    if (string.IsNullOrEmpty(key)) continue;
                    if (_recents.Any(x => x.Key == key)) continue;
                    var rec = new RecentRecord
                    {
                        Key = key,
                        Title = JsonUtil.String(r, "title") ?? "",
                        Name = JsonUtil.String(r, "name") ?? "",
                        Source = JsonUtil.String(r, "source") ?? "file",
                        FolderId = JsonUtil.String(r, "folderId"),
                        FolderName = JsonUtil.String(r, "folderName"),
                        RelativePath = JsonUtil.String(r, "relativePath"),
                        PathLabel = JsonUtil.String(r, "pathLabel") ?? "",
                        UriString = JsonUtil.String(r, "uriString") ?? "",
                        FilePath = JsonUtil.String(r, "filePath") ?? "",
                        Size = r["size"] is JsonValue sz && sz.TryGetValue<long>(out var szl) ? szl : 0,
                        Modified = r["modified"] is JsonValue md && md.TryGetValue<long>(out var mdl) ? mdl : 0
                    };
                    if (rec.Source == "library")
                    {
                        if (rec.FolderId is null || rec.RelativePath is null) continue;
                        var folder = _folders.FirstOrDefault(x => x.Id == rec.FolderId);
                        if (folder is null || !Directory.Exists(folder.Path)) continue;
                        try { rec.FilePath = SafeResolve(folder.Path, rec.RelativePath); } catch { continue; }
                        rec.PathLabel = folder.Name;
                    }
                    else
                    {
                        if (string.IsNullOrEmpty(rec.FilePath) || !File.Exists(rec.FilePath)) continue;
                    }
                    _recents.Add(rec);
                    if (_recents.Count >= MaxRecents) break;
                }
            }
        }
    }

    private void SaveLibrary()
    {
        var folders = new JsonArray();
        foreach (var f in _folders) folders.Add(f.ToStoredJson());
        var recents = new JsonArray();
        foreach (var r in _recents) recents.Add(r.ToStoredJson());
        var root = new JsonObject { ["schema"] = 1, ["folders"] = folders, ["recents"] = recents };
        try { JsonUtil.WriteAllTextAtomic(_paths.LibraryFile, JsonUtil.Serialize(root, pretty: true)); } catch { }
    }

    private void RefreshFolderCountsOnStartup()
    {
        bool changed = false;
        lock (_libraryLock)
        {
            foreach (var f in _folders)
            {
                if (!Directory.Exists(f.Path))
                {
                    if (f.Count != 0 || f.Writable) { f.Count = 0; f.Writable = false; changed = true; }
                    continue;
                }
                try
                {
                    var scanned = ScanFolder(f.Path);
                    if (f.Count != scanned.Docs.Count) { f.Count = scanned.Docs.Count; changed = true; }
                    if (!f.Writable) { f.Writable = true; changed = true; }
                }
                catch
                {
                    if (f.Count != 0) { f.Count = 0; changed = true; }
                }
            }
        }
        if (changed) SaveLibrary();
    }

    // ------------------------------------------------------------------ public payloads

    public JsonObject GetBootstrap()
    {
        var folders = new JsonArray();
        lock (_libraryLock)
        {
            foreach (var f in _folders) folders.Add(f.ToPublicJson());
        }
        var recents = new JsonArray();
        lock (_libraryLock)
        {
            foreach (var r in _recents) recents.Add(r.ToPublicJson());
        }
        return new JsonObject
        {
            ["version"] = _paths.Version,
            ["settings"] = JsonNode.Parse(GetSettingsJson()),
            ["folders"] = folders,
            ["recents"] = recents,
            ["autoCheck"] = AutoCheck,
            ["repo"] = Repo
        };
    }

    public JsonObject GetBootstrapWithoutType() => GetBootstrap();

    private FolderRecord? FindFolder(string? id)
    {
        if (string.IsNullOrEmpty(id)) return null;
        lock (_libraryLock) return _folders.FirstOrDefault(f => f.Id == id);
    }

    // ------------------------------------------------------------------ opening files

    public static bool IsMarkdownName(string? name)
    {
        var ext = Path.GetExtension(name ?? "").ToLowerInvariant();
        return ext is ".md" or ".markdown" or ".mdown" or ".mkd";
    }

    private static Encoding DetectEncoding(byte[] bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF)
            return new UTF8Encoding(false);
        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE) return Encoding.Unicode;
        if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF) return Encoding.BigEndianUnicode;
        return new UTF8Encoding(false, false);
    }

    private static string ReadTextLimited(string path, out int byteCount)
    {
        var info = new FileInfo(path);
        if (info.Length > MaxDocBytes) throw new IOException("文档过大，无法打开（上限 8 MB）。");
        var bytes = File.ReadAllBytes(path);
        if (bytes.Length > MaxDocBytes) throw new IOException("文档过大，无法打开（上限 8 MB）。");
        byteCount = bytes.Length;
        var enc = DetectEncoding(bytes);
        var offset = enc is UnicodeEncoding u && u != Encoding.Unicode && u.GetPreamble().Length == 2 ? 2 : 0;
        if (enc is UTF8Encoding)
            offset = bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF ? 3 : 0;
        else
            offset = bytes.Length >= 2 && ((bytes[0] == 0xFF && bytes[1] == 0xFE) || (bytes[0] == 0xFE && bytes[1] == 0xFF)) ? 2 : 0;
        return enc.GetString(bytes, offset, bytes.Length - offset);
    }

    private static bool CanWriteExistingFile(string path)
    {
        try
        {
            if ((File.GetAttributes(path) & FileAttributes.ReadOnly) != 0) return false;
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            return fs.CanWrite;
        }
        catch { return false; }
    }

    private DocumentRecord BuildStandaloneDoc(string fullPath, string markdown, long byteCount)
    {
        var info = new FileInfo(fullPath);
        var name = info.Name;
        return new DocumentRecord
        {
            Title = Path.GetFileNameWithoutExtension(name),
            Name = name,
            Markdown = markdown,
            PathLabel = info.DirectoryName ?? "",
            Source = "file",
            Key = "file|" + fullPath,
            FilePath = fullPath,
            UriString = fullPath,
            Fragment = "",
            FolderId = null,
            FolderName = null,
            RelativePath = null,
            Size = byteCount,
            Modified = new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds(),
            Writable = CanWriteExistingFile(fullPath)
        };
    }

    private DocumentRecord OpenStandaloneInternal(string path, bool remember = true)
    {
        var full = Path.GetFullPath(path);
        if (!File.Exists(full)) throw new IOException("找不到这个文件，它可能已被移动或删除。");
        if (!IsMarkdownName(full)) throw new IOException("只支持打开 Markdown 文档（.md / .markdown / .mdown / .mkd）。");
        var text = ReadTextLimited(full, out var bytes);
        var doc = BuildStandaloneDoc(full, text, bytes);
        if (remember)
        {
            AddRecent(doc);
            lock (_docLock) _current = doc;
        }
        return doc;
    }

    public DocumentRecord OpenFile(string path) => OpenStandaloneInternal(path);

    public DocumentRecord LoadLibrary(string folderId, string relativePath, string? fragment = null)
    {
        var folder = FindFolder(folderId) ?? throw new IOException("找不到这个书架文件夹，它可能已被移除。");
        var full = SafeResolve(folder.Path, relativePath);
        if (!File.Exists(full)) throw new IOException("找不到这个文件，它可能已被移动或删除。");
        if (!IsMarkdownName(full)) throw new IOException("只支持打开 Markdown 文档。");
        var text = ReadTextLimited(full, out var bytes);
        var info = new FileInfo(full);
        var rel = relativePath.Replace('\\', '/').TrimStart('/');
        var doc = new DocumentRecord
        {
            Title = Path.GetFileNameWithoutExtension(info.Name),
            Name = info.Name,
            Markdown = text,
            PathLabel = folder.Name,
            Source = "library",
            Key = "lib|" + folder.Id + "|" + rel,
            FilePath = full,
            UriString = full,
            Fragment = fragment ?? "",
            FolderId = folder.Id,
            FolderName = folder.Name,
            RelativePath = rel,
            Size = bytes,
            Modified = new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds(),
            Writable = folder.Writable && CanWriteExistingFile(full)
        };
        AddRecent(doc);
        lock (_docLock) _current = doc;
        return doc;
    }

    public DocumentRecord OpenRecent(string key)
    {
        RecentRecord? rec;
        lock (_libraryLock) rec = _recents.FirstOrDefault(r => r.Key == key);
        if (rec is null) throw new IOException("找不到这条最近阅读记录。");
        DocumentRecord doc;
        if (rec.Source == "library" && rec.FolderId is not null && rec.RelativePath is not null)
            doc = LoadLibrary(rec.FolderId, rec.RelativePath);
        else
            doc = OpenStandaloneInternal(rec.FilePath);
        return doc;
    }

    public DocumentRecord OpenRelativeDoc(string relativePath, string fragment)
    {
        DocumentRecord current;
        lock (_docLock) current = _current ?? throw new IOException("没有正在阅读的文档。");
        if (current.FolderId is not null && current.FolderName is not null)
            return LoadLibrary(current.FolderId, relativePath, fragment);
        var root = Path.GetDirectoryName(current.FilePath) ?? "";
        var full = SafeResolve(root, relativePath);
        var opened = OpenStandaloneInternal(full, remember: false);
        opened.Fragment = fragment ?? "";
        AddRecent(opened);
        _current = opened;
        return opened;
    }

    private static string ResolveWithCurrentRoot(Func<string?> rootProvider, string relativePath)
    {
        var root = rootProvider() ?? throw new IOException("没有正在阅读的文档。");
        return SafeResolve(root, relativePath);
    }

    private string? CurrentRootDir()
    {
        DocumentRecord? current;
        lock (_docLock) current = _current;
        if (current is null) return null;
        if (current.FolderId is not null)
        {
            var folder = FindFolder(current.FolderId);
            if (folder is not null) return folder.Path;
        }
        return Path.GetDirectoryName(current.FilePath);
    }

    public string? GetCurrentRootDir() => CurrentRootDir();

    public bool OpenRelativeAsset(string relativePath, string mime)
    {
        try
        {
            var root = CurrentRootDir();
            if (root is null) return false;
            var full = SafeResolve(root, relativePath);
            if (!File.Exists(full) || AppPaths.IsSafeExternalExtension(full)) return false;
            var psi = new System.Diagnostics.ProcessStartInfo(full) { UseShellExecute = true };
            System.Diagnostics.Process.Start(psi);
            return true;
        }
        catch { return false; }
    }

    public string LoadImageData(string? folderId, string relativePath)
        => LoadImageDataFrom(null, folderId, relativePath);

    /// <summary>Used by export pages so a background export keeps the root of the document it started with.</summary>
    public string LoadImageDataFrom(string? root, string? folderId, string relativePath)
    {
        try
        {
            if (string.IsNullOrEmpty(root) && !string.IsNullOrEmpty(folderId))
            {
                var folder = FindFolder(folderId);
                if (folder is null) return "";
                root = folder.Path;
            }
            else if (string.IsNullOrEmpty(root))
            {
                root = CurrentRootDir() ?? "";
            }
            if (string.IsNullOrEmpty(root)) return "";
            var full = SafeResolve(root, DecodeRelative(relativePath));
            if (!File.Exists(full) || !AppPaths.IsAllowedImageExtension(full)) return "";
            var info = new FileInfo(full);
            if (info.Length > 32 * 1024 * 1024) return "";
            var bytes = File.ReadAllBytes(full);
            return "data:" + AppPaths.MimeForImage(full) + ";base64," + Convert.ToBase64String(bytes);
        }
        catch { return ""; }
    }

    private static string DecodeRelative(string rel)
    {
        rel = (rel ?? "").Trim();
        if (rel.Contains('%'))
        {
            try { rel = Uri.UnescapeDataString(rel); } catch { }
        }
        return rel;
    }

    public static string SafeResolve(string root, string relative)
    {
        if (string.IsNullOrWhiteSpace(root)) throw new IOException("无效的文件夹。");
        if (string.IsNullOrWhiteSpace(relative)) throw new IOException("无效的文档路径。");
        if (relative.IndexOf('\0') >= 0) throw new IOException("无效的文档路径。");
        var rel = relative.Replace('/', Path.DirectorySeparatorChar).Replace('\\', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
        if (Path.IsPathRooted(rel) || rel.Contains(':'))
            throw new IOException("不允许访问文件夹以外的路径。");
        var rootFull = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(Path.Combine(rootFull, rel));
        var prefix = rootFull + Path.DirectorySeparatorChar;
        if (!full.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            throw new IOException("不允许访问文件夹以外的路径。");
        // If the final component is a symlink, verify its target stays inside the folder.
        try
        {
            var info = new FileInfo(full);
            if (info.Exists && info.LinkTarget is not null)
            {
                var target = info.ResolveLinkTarget(returnFinalTarget: true);
                if (target is null || !Path.GetFullPath(target.FullName).StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("不允许访问文件夹以外的路径。");
            }
        }
        catch (IOException) { throw; }
        catch { }
        return full;
    }

    // ------------------------------------------------------------------ folder scanning / adding

    public static FolderDocsResult ScanFolder(string path)
    {
        var rootFull = Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar);
        if (!Directory.Exists(rootFull)) throw new IOException("找不到这个文件夹，它可能已被移动或删除。");
        var folderName = Path.GetFileName(rootFull);
        if (string.IsNullOrEmpty(folderName)) folderName = rootFull;
        var result = new FolderDocsResult
        {
            Folder = new FolderRecord { Name = folderName, Path = rootFull, Writable = true }
        };
        int entries = 0;
        var docs = new List<(string rel, JsonObject json)>();
        var stack = new Stack<(string dir, string prefix, int depth)>();
        stack.Push((rootFull, "", 0));
        bool rootSeen = false;
        while (stack.Count > 0)
        {
            var (dir, prefix, depth) = stack.Pop();
            if (depth > MaxDepth) continue;
            FileSystemInfo[] children;
            try
            {
                children = new DirectoryInfo(dir).GetFileSystemInfos();
            }
            catch (UnauthorizedAccessException)
            {
                if (!rootSeen && dir == rootFull) throw new IOException("没有读取这个文件夹的权限。");
                continue;
            }
            catch (IOException)
            {
                if (!rootSeen && dir == rootFull) throw new IOException("无法读取这个文件夹。");
                continue;
            }
            rootSeen = true;
            // Pre-order: files first, folders later in reverse so traversal is deterministic.
            var subdirs = new List<(string, string, int)>();
            foreach (var entry in children.OrderBy(c => c.Name, StringComparer.OrdinalIgnoreCase))
            {
                if (++entries > MaxEntriesPerScan) throw new IOException("这个文件夹里的内容太多，无法完整读取。");
                if (entry.Name.Contains('/') || entry.Name.Contains('\\')) continue;
                var rel = string.IsNullOrEmpty(prefix) ? entry.Name : prefix + "/" + entry.Name;
                if (entry is DirectoryInfo d)
                {
                    // Do not follow junctions/symlinks; this prevents scan loops and escaping the folder.
                    if ((d.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    subdirs.Add((d.FullName, rel, depth + 1));
                }
                else if (IsMarkdownName(entry.Name))
                {
                    if (docs.Count >= MaxDocsPerFolder) throw new IOException("这个文件夹里的 Markdown 文档太多，无法完整读取。");
                    var fi = (FileInfo)entry;
                    docs.Add((rel, new JsonObject
                    {
                        ["title"] = Path.GetFileNameWithoutExtension(fi.Name),
                        ["name"] = fi.Name,
                        ["relativePath"] = rel,
                        ["dir"] = prefix,
                        ["size"] = fi.Length,
                        ["modified"] = new DateTimeOffset(fi.LastWriteTimeUtc).ToUnixTimeMilliseconds()
                    }));
                }
            }
            for (int i = subdirs.Count - 1; i >= 0; i--) stack.Push(subdirs[i]);
        }
        docs.Sort((a, b) => StringComparer.OrdinalIgnoreCase.Compare(a.rel, b.rel));
        foreach (var d in docs) result.Docs.Add(d.json);
        result.Folder.Count = result.Docs.Count;
        return result;
    }

    public FolderDocsResult AddFolder(string path)
    {
        var rootFull = Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar);
        var scanned = ScanFolder(rootFull);
        lock (_libraryLock)
        {
            var existing = _folders.FirstOrDefault(f => string.Equals(f.Path, rootFull, StringComparison.OrdinalIgnoreCase));
            if (existing is not null)
            {
                existing.Count = scanned.Folder.Count;
                existing.Writable = true;
                scanned.Folder.Id = existing.Id;
                scanned.Folder.Name = existing.Name;
            }
            else
            {
                scanned.Folder.Id = JsonUtil.NewId("f");
                _folders.Add(scanned.Folder);
            }
            SaveLibrary();
        }
        return scanned;
    }

    public FolderDocsResult OpenFolder(string folderId)
    {
        var folder = FindFolder(folderId) ?? throw new IOException("找不到这个书架文件夹，它可能已被移除。");
        FolderDocsResult scanned;
        try
        {
            scanned = ScanFolder(folder.Path);
            scanned.Folder.Id = folder.Id;
            scanned.Folder.Name = folder.Name;
            scanned.Folder.Writable = true;
        }
        catch (Exception ex)
        {
            scanned = new FolderDocsResult { Folder = new FolderRecord { Id = folder.Id, Name = folder.Name, Path = folder.Path, Count = 0, Writable = false } };
            lock (_libraryLock)
            {
                folder.Count = 0; folder.Writable = false; SaveLibrary();
            }
            throw new IOException(ex.Message);
        }
        lock (_libraryLock)
        {
            folder.Count = scanned.Folder.Count;
            folder.Writable = true;
            SaveLibrary();
        }
        return scanned;
    }

    public JsonObject RemoveFolder(string folderId)
    {
        lock (_libraryLock)
        {
            var folder = _folders.FirstOrDefault(f => f.Id == folderId);
            if (folder is not null)
            {
                _folders.Remove(folder);
                _recents.RemoveAll(r => r.Source == "library" && r.FolderId == folderId);
                SaveLibrary();
            }
        }
        return GetBootstrap();
    }

    public JsonObject ClearRecents()
    {
        lock (_libraryLock)
        {
            _recents.Clear();
            SaveLibrary();
        }
        return GetBootstrap();
    }

    // ------------------------------------------------------------------ saving / creating

    private static long Utf8Length(string text) => Encoding.UTF8.GetByteCount(text);

    private void AddRecent(DocumentRecord doc)
    {
        var rec = new RecentRecord
        {
            Key = doc.Key,
            Title = doc.Title,
            Name = doc.Name,
            Source = doc.Source,
            FolderId = doc.FolderId,
            FolderName = doc.FolderName,
            RelativePath = doc.RelativePath,
            PathLabel = doc.PathLabel,
            UriString = doc.UriString,
            FilePath = doc.FilePath,
            Size = doc.Size,
            Modified = doc.Modified
        };
        lock (_libraryLock)
        {
            _recents.RemoveAll(r => r.Key == doc.Key);
            _recents.Insert(0, rec);
            if (_recents.Count > MaxRecents) _recents.RemoveRange(MaxRecents, _recents.Count - MaxRecents);
            SaveLibrary();
        }
    }

    public DocumentRecord SaveDocument(string markdown)
    {
        DocumentRecord current;
        lock (_docLock) current = _current ?? throw new IOException("没有正在编辑的文档。");
        if (!current.Writable || string.IsNullOrEmpty(current.FilePath))
            throw new IOException("当前文档为只读，无法保存。");
        if (Utf8Length(markdown) > MaxDocBytes) throw new IOException("文档过大，无法保存。");
        var full = current.FilePath;
        if (current.FolderId is not null && current.RelativePath is not null)
        {
            var folder = FindFolder(current.FolderId) ?? throw new IOException("找不到这个书架文件夹，它可能已被移除。");
            full = SafeResolve(folder.Path, current.RelativePath);
        }
        JsonUtil.WriteAllTextAtomic(full, markdown);
        var info = new FileInfo(full);
        current.Markdown = markdown;
        current.Size = Utf8Length(markdown);
        current.Modified = new DateTimeOffset(info.LastWriteTimeUtc).ToUnixTimeMilliseconds();
        current.Writable = CanWriteExistingFile(full);
        AddRecent(current);
        lock (_docLock) _current = current;
        return current;
    }

    public DocumentRecord SaveDocumentAs(string path, string markdown, string? suggestedName = null)
    {
        if (Utf8Length(markdown) > MaxDocBytes) throw new IOException("文档过大，无法保存。");
        var full = Path.GetFullPath(path);
        if (!IsMarkdownName(full)) full += ".md";
        var dir = Path.GetDirectoryName(full);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        JsonUtil.WriteAllTextAtomic(full, markdown);
        var doc = BuildStandaloneDoc(full, markdown, Utf8Length(markdown));
        doc.Writable = CanWriteExistingFile(full);
        AddRecent(doc);
        lock (_docLock) _current = doc;
        return doc;
    }

    public static string SafeDocumentName(string? name)
    {
        name = (name ?? "").Trim();
        if (name.Length == 0) name = "未命名";
        var invalid = new HashSet<char>(new[] { '\\', '/', ':', '*', '?', '"', '<', '>', '|' });
        var sb = new StringBuilder(name.Length);
        foreach (var ch in name)
        {
            if (ch < 32 || invalid.Contains(ch)) sb.Append('-');
            else sb.Append(ch);
        }
        name = sb.ToString().Trim().TrimEnd('.');
        if (name.Length == 0) name = "未命名";
        if (!IsMarkdownName(name)) name += ".md";
        if (name.Length > 120)
        {
            var ext = Path.GetExtension(name);
            name = Path.GetFileNameWithoutExtension(name)[..(120 - ext.Length)] + ext;
        }
        return name;
    }

    private static string UniqueNewPath(string dir, string safeName)
    {
        var stem = Path.GetFileNameWithoutExtension(safeName);
        var ext = Path.GetExtension(safeName);
        var candidate = Path.Combine(dir, safeName);
        int n = 2;
        while (File.Exists(candidate) || Directory.Exists(candidate))
        {
            candidate = Path.Combine(dir, stem + " (" + n + ")" + ext);
            n++;
            if (n > 100_000) throw new IOException("无法生成不重名的文件名。");
        }
        return candidate;
    }

    private static void WriteNewText(string path, string markdown)
    {
        if (Utf8Length(markdown) > MaxDocBytes) throw new IOException("文档过大，无法保存。");
        using var fs = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        using var sw = new StreamWriter(fs, new UTF8Encoding(false));
        sw.Write(markdown);
        sw.Flush();
        fs.Flush(true);
    }

    public DocumentRecord CreateInFolder(string folderId, string name, string markdown)
    {
        var folder = FindFolder(folderId) ?? throw new IOException("找不到这个书架文件夹，它可能已被移除。");
        var safe = SafeDocumentName(name);
        var full = UniqueNewPath(folder.Path, safe);
        WriteNewText(full, markdown);
        var rel = Path.GetRelativePath(folder.Path, full).Replace('\\', '/');
        var doc = LoadLibrary(folderId, rel);
        // Refresh count in the sidebar without rescanning the whole tree.
        lock (_libraryLock)
        {
            folder.Count = Math.Max(folder.Count + 1, ScanFolder(folder.Path).Docs.Count);
            SaveLibrary();
        }
        return doc;
    }

    public DocumentRecord CreateInCurrentDirectory(string name, string markdown)
    {
        var root = CurrentRootDir() ?? throw new IOException("没有正在阅读的文档。");
        var safe = SafeDocumentName(name);
        var full = UniqueNewPath(root, safe);
        WriteNewText(full, markdown);
        DocumentRecord? current;
        lock (_docLock) current = _current;
        if (current?.FolderId is not null)
        {
            var folder = FindFolder(current.FolderId)!;
            var rel = Path.GetRelativePath(folder.Path, full).Replace('\\', '/');
            var doc = LoadLibrary(folder.Id, rel);
            lock (_libraryLock) { folder.Count = Math.Max(folder.Count + 1, ScanFolder(folder.Path).Docs.Count); SaveLibrary(); }
            return doc;
        }
        var opened = OpenStandaloneInternal(full);
        return opened;
    }

    public string CurrentTitle => _current?.Title ?? "未命名文档";
    public string? CurrentSuggestedName => _current?.Name;

    public void Log(string message)
    {
        try
        {
            var file = Path.Combine(_paths.LogDir, "desktop.log");
            if (File.Exists(file) && new FileInfo(file).Length > 1_000_000) File.Delete(file);
            File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message + Environment.NewLine, Encoding.UTF8);
        }
        catch { }
    }
}
