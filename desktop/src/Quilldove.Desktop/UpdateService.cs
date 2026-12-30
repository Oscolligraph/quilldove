using System.Globalization;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Quilldove.Desktop;

internal sealed class UpdateException : Exception
{
    public string Code { get; }
    public UpdateException(string code, string message) : base(message) { Code = code; }
}

/// <summary>
/// Windows updater. Resolves the highest published, non-prerelease GitHub Release that carries a
/// valid Windows manifest and installer, verifies the manifest and installer hash, and only runs
/// the installer after an explicit user action. No GitHub token or stored credential is used.
/// </summary>
internal sealed class UpdateService
{
    private const string Repository = "Oscolligraph/quilldove";
    private const string ReleasesApi = "https://api.github.com/repos/" + Repository + "/releases?per_page=100";
    private const string DownloadPrefix = "/" + Repository + "/releases/download/";
    private const string ManifestName = "Quilldove-Update.json";
    private const long MaxManifestBytes = 256 * 1024;
    private const long MaxJsonBytes = 4 * 1024 * 1024;
    private const long MaxInstallerBytes = 300L * 1024 * 1024;
    private const string UserAgent = "Quilldove-Desktop/2.4.0";

    private readonly MainForm _host;
    private readonly AppStateService _state;
    private readonly HttpClient _http;
    private readonly object _lock = new();
    private string _stage = "idle";
    private ReleaseCandidate? _candidate;
    private string? _downloadedPath;
    private CancellationTokenSource? _downloadCts;
    private bool _checking;

    internal UpdateService(MainForm host, AppStateService state)
    {
        _host = host;
        _state = state;
        _http = new HttpClient(new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            ConnectTimeout = TimeSpan.FromSeconds(10),
            AutomaticDecompression = DecompressionMethods.All,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5)
        })
        { Timeout = TimeSpan.FromMinutes(30) };
    }

    private string CurrentVersion => _host.AppVersion;
    private bool English => _state.Language.StartsWith("en", StringComparison.OrdinalIgnoreCase);
    private string L(string zh, string en) => English ? en : zh;

#if QUILLDOVE_UPDATE_TEST
    // Compiled only into the separate update-test build: lets an automated test point the
    // updater at a loopback fixture. The shipped Release build never reads these variables.
    private static string TestApiUrl => Environment.GetEnvironmentVariable("QUILLDOVE_UPDATE_TEST_API") ?? "";
    private static string TestOriginUrl => Environment.GetEnvironmentVariable("QUILLDOVE_UPDATE_TEST_ORIGIN") ?? "";
    private static bool TestModeActive => IsTestUrl(TestApiUrl) && IsTestUrl(TestOriginUrl);

    private static bool IsTestUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback;

    private static bool IsLocalTestUrl(Uri uri)
    {
        if (!TestModeActive) return false;
        return IsTestUrl(uri.AbsoluteUri)
            && string.Equals(uri.Authority, new Uri(TestOriginUrl).Authority, StringComparison.OrdinalIgnoreCase);
    }
#endif

    private static string EffectiveReleasesApi
    {
        get
        {
#if QUILLDOVE_UPDATE_TEST
            if (TestModeActive) return TestApiUrl;
#endif
            return ReleasesApi;
        }
    }

    private void Emit(JsonObject evt)
    {
        evt["type"] = "update";
        evt["version"] = CurrentVersion;
        _host.Emit(evt);
    }

    private void EmitError(string code, string message, bool userInitiated, bool cancelled = false)
    {
        Emit(new JsonObject
        {
            ["stage"] = "error",
            ["code"] = code,
            ["message"] = message,
            ["userInitiated"] = userInitiated,
            ["cancelled"] = cancelled
        });
    }

    // ------------------------------------------------------------------ check
    public void CheckForUpdates(bool userInitiated)
    {
        bool busy = false;
        lock (_lock)
        {
            if (_stage is "downloading" or "installing")
            {
                busy = true;
            }
            else if (_stage == "downloaded")
            {
                if (userInitiated)
                {
                    var candidate = _candidate;
                    var path = _downloadedPath;
                    if (candidate != null)
                    {
                        Emit(new JsonObject
                        {
                            ["stage"] = "downloaded",
                            ["latestVersion"] = candidate.Version,
                            ["downloadedPath"] = path ?? "",
                            ["userInitiated"] = true
                        });
                    }
                }
                return;
            }
            else if (_checking)
            {
                busy = true;
            }
            else
            {
                _checking = true;
                _stage = "checking";
                _candidate = null;
            }
        }
        if (busy)
        {
            if (userInitiated)
            {
                var downloading = false;
                lock (_lock) downloading = _stage == "downloading";
                if (downloading)
                {
                    EmitError("update_busy", L("正在下载更新，请稍候。", "An update is being downloaded. Please wait."), true);
                }
            }
            return;
        }
        Emit(new JsonObject { ["stage"] = "checking", ["userInitiated"] = userInitiated });
        _ = Task.Run(() => CheckCoreAsync(userInitiated));
    }

    private async Task CheckCoreAsync(bool userInitiated)
    {
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            var ct = timeout.Token;
            var releases = await FetchReleasesAsync(ct).ConfigureAwait(false);
            var current = ParseVersion(CurrentVersion) ?? throw new UpdateException("check_failed", "Invalid current version.");
            var candidates = releases
                .Select(r => new { Release = r, Version = ParseVersion(r.Version) })
                .Where(x => x.Version != null && Compare(x.Version, current) > 0)
                .OrderByDescending(x => x.Version!, new VersionComparer())
                .ToList();
            var latest = candidates.Count > 0 ? candidates[0].Release.Version : null;
            if (candidates.Count == 0)
            {
                FinishCheck("none", null);
                Emit(new JsonObject { ["stage"] = "none", ["latestVersion"] = latest ?? "", ["userInitiated"] = userInitiated });
                return;
            }

            foreach (var entry in candidates)
            {
                var release = entry.Release;
                var manifestAsset = release.Assets.FirstOrDefault(a => string.Equals(a.Name, ManifestName, StringComparison.Ordinal));
                if (manifestAsset == null) continue;
                if (manifestAsset.Size <= 0 || manifestAsset.Size > MaxManifestBytes)
                    throw new UpdateException("release_invalid_manifest", L("更新清单大小异常。", "The update manifest has an invalid size."));
                if (!IsOfficialReleaseUrl(manifestAsset.Url, out _))
                    throw new UpdateException("release_untrusted_url", L("更新清单地址不是官方 Release 资产。", "The update manifest URL is not an official release asset."));

                using var resp = await GetWithRedirectsAsync(manifestAsset.Url, "application/vnd.github+json", "release", ct).ConfigureAwait(false);
                if (!resp.IsSuccessStatusCode)
                    throw new UpdateException("release_manifest_http", L($"获取更新清单失败（HTTP {(int)resp.StatusCode}）。", $"Could not fetch the update manifest (HTTP {(int)resp.StatusCode})."));
                var bytes = await ReadLimitedAsync(resp, MaxManifestBytes, "release_invalid_manifest", ct).ConfigureAwait(false);
                var manifest = JsonUtil.ParseObject(System.Text.Encoding.UTF8.GetString(bytes))
                    ?? throw new UpdateException("release_invalid_manifest", L("更新清单格式无效。", "The update manifest is not valid JSON."));
                var candidate = ValidateManifest(manifest, release, manifestAsset.Url);
                lock (_lock)
                {
                    _candidate = candidate;
                    _stage = "available";
                    _checking = false;
                }
                Emit(new JsonObject
                {
                    ["stage"] = "available",
                    ["latestVersion"] = candidate.Version,
                    ["tag"] = candidate.Tag,
                    ["notes"] = candidate.Notes,
                    ["assetName"] = candidate.InstallerName,
                    ["assetSize"] = candidate.InstallerSize,
                    ["publishedAt"] = candidate.PublishedAt,
                    ["assetDigest"] = "sha256:" + candidate.InstallerSha256,
                    ["userInitiated"] = userInitiated
                });
                return;
            }
            FinishCheck("none", null);
            Emit(new JsonObject { ["stage"] = "none", ["latestVersion"] = latest ?? "", ["userInitiated"] = userInitiated });
        }
        catch (OperationCanceledException)
        {
            FinishCheck("error", null);
            EmitError("check_timeout", L("检查更新超时，请稍后重试。", "Checking for updates timed out. Please try again."), userInitiated);
        }
        catch (UpdateException ex)
        {
            FinishCheck("error", null);
            EmitError(ex.Code, ex.Message, userInitiated);
        }
        catch (HttpRequestException ex)
        {
            FinishCheck("error", null);
            _state.Log("update check network error: " + ex.Message);
            EmitError("check_network", L("无法连接更新服务，请检查网络后重试。", "Could not reach the update service. Check your network and try again."), userInitiated);
        }
        catch (JsonException ex)
        {
            FinishCheck("error", null);
            _state.Log("update check JSON error: " + ex.Message);
            EmitError("check_json", L("更新服务返回了无法解析的数据。", "The update service returned unreadable data."), userInitiated);
        }
        catch (Exception ex)
        {
            FinishCheck("error", null);
            _state.Log("update check error: " + ex);
            EmitError("check_failed", L("检查更新失败：" + ex.Message, "Update check failed: " + ex.Message), userInitiated);
        }
    }

    private void FinishCheck(string stage, ReleaseCandidate? candidate)
    {
        lock (_lock)
        {
            _checking = false;
            _stage = stage;
            if (candidate != null) _candidate = candidate;
        }
    }

    // ------------------------------------------------------------------ download
    public void DownloadUpdate()
    {
        ReleaseCandidate? candidate;
        string? existingPath;
        CancellationTokenSource cts;
        lock (_lock)
        {
            if (_stage == "downloaded")
            {
                var current = _candidate;
                if (current != null)
                {
                    Emit(new JsonObject { ["stage"] = "downloaded", ["latestVersion"] = current.Version, ["downloadedPath"] = _downloadedPath ?? "", ["userInitiated"] = true });
                }
                return;
            }
            if (_stage == "downloading" || _stage == "checking")
            {
                EmitError("update_busy", L("正在处理更新，请稍候。", "An update task is already running. Please wait."), true);
                return;
            }
            if (_candidate == null || _stage != "available")
            {
                EmitError("download_not_available", L("没有可下载的更新，请先检查更新。", "No update is ready to download. Check for updates first."), true);
                return;
            }
            candidate = _candidate;
            existingPath = _downloadedPath;
            _stage = "downloading";
            cts = new CancellationTokenSource();
            _downloadCts = cts;
        }
        _ = Task.Run(() => DownloadCoreAsync(candidate, cts));
    }

    public void CancelDownload()
    {
        lock (_lock)
        {
            if (_stage == "downloading") _downloadCts?.Cancel();
        }
    }

    private async Task DownloadCoreAsync(ReleaseCandidate candidate, CancellationTokenSource cts)
    {
        var token = cts.Token;
        var finalPath = Path.Combine(_host.Paths.UpdatesDir, candidate.InstallerName);
        var partPath = finalPath + ".part";
        bool success = false;
        bool cancelled = false;
        string errorCode = "";
        string errorMessage = "";
        try
        {
            Directory.CreateDirectory(_host.Paths.UpdatesDir);
            Emit(new JsonObject
            {
                ["stage"] = "downloading",
                ["latestVersion"] = candidate.Version,
                ["progress"] = 0,
                ["downloaded"] = 0,
                ["total"] = candidate.InstallerSize,
                ["userInitiated"] = true
            });
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromMinutes(20));
            var linked = timeout.Token;
            using var resp = await GetWithRedirectsAsync(candidate.InstallerUrl, "application/octet-stream", "download", linked).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
                throw new UpdateException("download_http", L($"下载更新失败（HTTP {(int)resp.StatusCode}）。", $"Update download failed (HTTP {(int)resp.StatusCode})."));
            if (resp.Content.Headers.ContentLength is long declared && declared >= 0 && declared != candidate.InstallerSize)
                throw new UpdateException("download_size_mismatch", L("服务器返回的文件大小与更新清单不一致。", "The server-reported size does not match the update manifest."));
            await using (var input = await resp.Content.ReadAsStreamAsync(linked).ConfigureAwait(false))
            await using (var output = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 128 * 1024, useAsync: true))
            {
                var buffer = new byte[128 * 1024];
                long total = 0;
                long lastReported = 0;
                var lastTick = Environment.TickCount64;
                while (true)
                {
                    int read = await input.ReadAsync(buffer.AsMemory(0, buffer.Length), linked).ConfigureAwait(false);
                    if (read <= 0) break;
                    total += read;
                    if (total > candidate.InstallerSize || total > MaxInstallerBytes)
                        throw new UpdateException("download_package_too_large", L("下载内容超过更新清单声明的大小。", "The download exceeds the size declared in the update manifest."));
                    await output.WriteAsync(buffer.AsMemory(0, read), linked).ConfigureAwait(false);
                    var now = Environment.TickCount64;
                    if (now - lastTick >= 150 || total == candidate.InstallerSize)
                    {
                        lastTick = now;
                        lastReported = total;
                        Emit(new JsonObject
                        {
                            ["stage"] = "downloading",
                            ["latestVersion"] = candidate.Version,
                            ["progress"] = Math.Round(total * 100.0 / candidate.InstallerSize, 1),
                            ["downloaded"] = total,
                            ["total"] = candidate.InstallerSize,
                            ["userInitiated"] = true
                        });
                    }
                }
                await output.FlushAsync(linked).ConfigureAwait(false);
                if (total <= 0)
                    throw new UpdateException("download_empty", L("下载到的安装包为空。", "The downloaded installer is empty."));
                if (total != candidate.InstallerSize)
                    throw new UpdateException("download_incomplete", L("更新包没有下载完整，请重试。", "The update download is incomplete. Please try again."));
                if (total != lastReported)
                {
                    Emit(new JsonObject
                    {
                        ["stage"] = "downloading",
                        ["latestVersion"] = candidate.Version,
                        ["progress"] = 100,
                        ["downloaded"] = total,
                        ["total"] = candidate.InstallerSize,
                        ["userInitiated"] = true
                    });
                }
            }
            token.ThrowIfCancellationRequested();
            var actualHash = await Task.Run(() => ComputeSha256(partPath), token).ConfigureAwait(false);
            if (!string.Equals(actualHash, candidate.InstallerSha256, StringComparison.OrdinalIgnoreCase))
            {
                try { File.Delete(partPath); } catch { }
                throw new UpdateException("download_digest_mismatch", L("更新包校验失败，文件可能不完整或已被替换，请重试。", "The installer checksum did not match. The file may be incomplete or altered. Please try again."));
            }
            File.Move(partPath, finalPath, overwrite: true);
            success = true;
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            cancelled = true;
            errorCode = "download_cancelled";
            errorMessage = L("已取消下载。", "Download cancelled.");
        }
        catch (OperationCanceledException)
        {
            errorCode = "download_timeout";
            errorMessage = L("下载超时，请检查网络后重试。", "The download timed out. Check your network and try again.");
        }
        catch (UpdateException ex)
        {
            errorCode = ex.Code;
            errorMessage = ex.Message;
        }
        catch (IOException ex)
        {
            _state.Log("update download IO error: " + ex);
            errorCode = "download_io";
            errorMessage = L("无法写入更新包，请检查磁盘空间后重试。", "Could not write the update file. Check free disk space and try again.");
        }
        catch (HttpRequestException ex)
        {
            _state.Log("update download network error: " + ex.Message);
            errorCode = "download_network";
            errorMessage = L("下载更新时网络中断，请重试。", "The network connection was interrupted while downloading. Please try again.");
        }
        catch (Exception ex)
        {
            _state.Log("update download error: " + ex);
            errorCode = "download_failed";
            errorMessage = L("下载更新失败：" + ex.Message, "Update download failed: " + ex.Message);
        }
        finally
        {
            try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
            lock (_lock)
            {
                if (ReferenceEquals(_downloadCts, cts))
                {
                    _downloadCts = null;
                    if (success)
                    {
                        _stage = "downloaded";
                        _downloadedPath = finalPath;
                    }
                    else
                    {
                        _stage = "available";
                    }
                }
            }
        }
        if (success)
        {
            Emit(new JsonObject
            {
                ["stage"] = "downloaded",
                ["latestVersion"] = candidate.Version,
                ["downloadedPath"] = finalPath,
                ["userInitiated"] = true
            });
            _state.Log("update downloaded: " + finalPath + " (" + candidate.InstallerSha256 + ")");
        }
        else
        {
            EmitError(errorCode, errorMessage, true, cancelled);
        }
    }

    // ------------------------------------------------------------------ install
    public void InstallUpdate()
    {
        ReleaseCandidate? candidate;
        string? path;
        lock (_lock)
        {
            if (_stage == "installing") return;
            if (_stage != "downloaded" || _candidate == null || string.IsNullOrEmpty(_downloadedPath))
            {
                EmitError("install_not_ready", L("更新包尚未下载完成，请先检查并下载更新。", "The update has not been downloaded yet."), true);
                return;
            }
            candidate = _candidate;
            path = _downloadedPath;
            _stage = "installing";
        }
        _ = Task.Run(() => InstallCoreAsync(candidate, path));
    }

    private async Task InstallCoreAsync(ReleaseCandidate candidate, string path)
    {
        try
        {
            if (_host.Paths.IsPortable)
                throw new UpdateException("portable_install_unsupported", L("便携版不会自动覆盖自身。请前往 Releases 下载新版安装包。", "The portable build cannot replace itself. Get the new installer from Releases."));
            if (!File.Exists(path))
                throw new UpdateException("apk_missing", L("已下载的更新包不存在，请重新下载。", "The downloaded installer is missing. Please download it again."));
            var info = new FileInfo(path);
            if (info.Length != candidate.InstallerSize)
                throw new UpdateException("download_size_mismatch", L("更新包大小与清单不一致，请重新下载。", "The installer size does not match the manifest. Please download it again."));
            var hash = await Task.Run(() => ComputeSha256(path)).ConfigureAwait(false);
            if (!string.Equals(hash, candidate.InstallerSha256, StringComparison.OrdinalIgnoreCase))
                throw new UpdateException("install_verification_failed", L("更新包校验失败，已移除损坏文件，请重新下载。", "The installer failed verification and was removed. Please download it again."));
            var launchPath = string.IsNullOrEmpty(candidate.InstallerEntry)
                ? path
                : await ExtractVerifiedInstallerAsync(candidate, path).ConfigureAwait(false);
            Emit(new JsonObject { ["stage"] = "installing", ["latestVersion"] = candidate.Version, ["userInitiated"] = true });
            _state.Log("launching installer: " + launchPath);
            var start = new System.Diagnostics.ProcessStartInfo
            {
                FileName = launchPath,
                UseShellExecute = true,
                WorkingDirectory = Path.GetDirectoryName(launchPath) ?? _host.Paths.UpdatesDir
            };
            System.Diagnostics.Process.Start(start);
            _host.Post(() => _host.QuitForInstall());
        }
        catch (UpdateException ex)
        {
            if (ex.Code is "install_verification_failed" or "install_package_invalid")
            {
                try { if (File.Exists(path)) File.Delete(path); } catch { }
                lock (_lock)
                {
                    _downloadedPath = null;
                    _stage = "available";
                }
            }
            else lock (_lock) _stage = _downloadedPath != null ? "downloaded" : "available";
            EmitError(ex.Code, ex.Message, true);
        }
        catch (System.ComponentModel.Win32Exception ex)
        {
            lock (_lock) _stage = "downloaded";
            _state.Log("installer launch error: " + ex.Message);
            EmitError("install_launch_failed", L("无法启动更新安装程序：" + ex.Message, "Could not start the installer: " + ex.Message), true);
        }
        catch (Exception ex)
        {
            lock (_lock) _stage = "downloaded";
            _state.Log("install error: " + ex);
            EmitError("install_failed", L("安装更新失败：" + ex.Message, "Update install failed: " + ex.Message), true);
        }
    }

    private async Task<string> ExtractVerifiedInstallerAsync(ReleaseCandidate candidate, string packagePath)
    {
        var target = Path.Combine(_host.Paths.UpdatesDir, "Quilldove-Setup-" + SafeFileName(candidate.Version) + "-win-x64.exe");
        var temp = target + ".extracting";
        try
        {
            Directory.CreateDirectory(_host.Paths.UpdatesDir);
            using (var archive = ZipFile.OpenRead(packagePath))
            {
                var entry = archive.Entries.FirstOrDefault(e => string.Equals(e.FullName.Replace('\\', '/'), candidate.InstallerEntry, StringComparison.Ordinal));
                if (entry == null || entry.Length <= 0 || entry.Length != candidate.InstallerEntrySize || entry.Length > MaxInstallerBytes)
                    throw new UpdateException("install_package_invalid", L("更新压缩包内的安装程序与清单不一致，请重新下载。", "The installer inside the update archive does not match the manifest. Please download it again."));
                await using var input = entry.Open();
                await using var output = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 128 * 1024, useAsync: true);
                await input.CopyToAsync(output).ConfigureAwait(false);
                await output.FlushAsync().ConfigureAwait(false);
            }
            var info = new FileInfo(temp);
            if (info.Length != candidate.InstallerEntrySize)
                throw new UpdateException("install_package_invalid", L("更新压缩包内的安装程序大小与清单不一致，请重新下载。", "The installer inside the update archive does not match the manifest size. Please download it again."));
            var hash = await Task.Run(() => ComputeSha256(temp)).ConfigureAwait(false);
            if (!string.Equals(hash, candidate.InstallerEntrySha256, StringComparison.OrdinalIgnoreCase))
                throw new UpdateException("install_verification_failed", L("更新压缩包内的安装程序校验失败，已移除文件，请重新下载。", "The installer inside the update archive failed verification and was removed. Please download it again."));
            File.Move(temp, target, overwrite: true);
            return target;
        }
        catch (InvalidDataException ex)
        {
            _state.Log("update package invalid: " + ex.Message);
            throw new UpdateException("install_package_invalid", L("更新压缩包已损坏，已移除文件，请重新下载。", "The update archive is damaged and was removed. Please download it again."));
        }
        catch (IOException ex)
        {
            _state.Log("update package extraction error: " + ex.Message);
            throw new UpdateException("install_extract_failed", L("无法解压更新安装程序，请检查磁盘空间后重试。", "Could not extract the update installer. Check free disk space and try again."));
        }
        finally
        {
            try { if (File.Exists(temp)) File.Delete(temp); } catch { }
        }
    }

    // ------------------------------------------------------------------ GitHub helpers
    private async Task<List<ReleaseInfo>> FetchReleasesAsync(CancellationToken ct)
    {
        using var resp = await GetWithRedirectsAsync(EffectiveReleasesApi, "application/vnd.github+json", "check", ct).ConfigureAwait(false);
        if (!resp.IsSuccessStatusCode)
        {
            if ((int)resp.StatusCode == 403 || (int)resp.StatusCode == 429)
                throw new UpdateException("check_rate_limited", L("更新服务暂时限制了请求，请稍后重试。", "The update service is rate limiting requests. Please try again later."));
            if (resp.StatusCode == HttpStatusCode.NotFound)
                throw new UpdateException("release_not_found", L("没有找到公开的 Release。", "No published releases were found."));
            throw new UpdateException("check_http", L($"更新服务返回错误（HTTP {(int)resp.StatusCode}）。", $"The update service returned HTTP {(int)resp.StatusCode}."));
        }
        var bytes = await ReadLimitedAsync(resp, MaxJsonBytes, "check_json", ct).ConfigureAwait(false);
        JsonNode? root;
        try { root = JsonNode.Parse(bytes); }
        catch (JsonException) { throw new UpdateException("check_json", L("更新服务返回了无法解析的数据。", "The update service returned unreadable data.")); }
        if (root is not JsonArray array)
            throw new UpdateException("check_json", L("更新服务返回的数据格式不正确。", "The update service returned an unexpected format."));
        var releases = new List<ReleaseInfo>();
        foreach (var item in array)
        {
            if (item is not JsonObject obj) continue;
            if (obj["draft"] is JsonValue dv && dv.TryGetValue<bool>(out var draft) && draft) continue;
            if (obj["prerelease"] is JsonValue pv && pv.TryGetValue<bool>(out var pre) && pre) continue;
            var tag = JsonUtil.String(obj, "tag_name")?.Trim() ?? "";
            var version = NormalizeVersion(tag);
            if (ParseVersion(version) == null) continue;
            var info = new ReleaseInfo
            {
                Tag = tag,
                Version = version,
                Notes = Convert.ToString(JsonUtil.String(obj, "body")) ?? "",
                PublishedAt = JsonUtil.String(obj, "published_at") ?? "",
                Draft = false,
                Prerelease = false
            };
            if (obj["assets"] is JsonArray assets)
            {
                foreach (var assetNode in assets)
                {
                    if (assetNode is not JsonObject asset) continue;
                    var name = JsonUtil.String(asset, "name") ?? "";
                    var url = JsonUtil.String(asset, "browser_download_url") ?? "";
                    long size = 0;
                    if (asset["size"] is JsonValue sv) sv.TryGetValue<long>(out size);
                    info.Assets.Add(new AssetInfo { Name = name, Url = url, Size = size });
                }
            }
            releases.Add(info);
        }
        if (releases.Count == 0)
            throw new UpdateException("release_not_found", L("没有找到公开的正式 Release。", "No stable published releases were found."));
        return releases;
    }

    private ReleaseCandidate ValidateManifest(JsonObject manifest, ReleaseInfo release, string manifestUrl)
    {
        int schema = 0;
        if (manifest["schema"] is not JsonValue schemaValue || !schemaValue.TryGetValue<int>(out schema) || (schema != 1 && schema != 2))
            throw new UpdateException("release_invalid_manifest", L("更新清单版本不受支持。", "The update manifest schema is not supported."));
        var manifestVersion = NormalizeVersion(JsonUtil.String(manifest, "version") ?? "");
        if (!string.Equals(manifestVersion, release.Version, StringComparison.OrdinalIgnoreCase) || !SameVersion(manifestVersion, release.Version))
            throw new UpdateException("release_invalid_manifest", L("更新清单版本与 Release 不一致。", "The update manifest version does not match the release."));
        if (manifest["installer"] is not JsonObject installer)
            throw new UpdateException("release_invalid_manifest", L("更新清单缺少安装包信息。", "The update manifest does not describe an installer."));
        bool packaged = schema == 2;
        var name = (JsonUtil.String(installer, "name") ?? "").Trim();
        var expectedName = packaged
            ? $"Quilldove-windows-setup-v{release.Version}.zip"
            : $"Quilldove-Setup-{release.Version}-win-x64.exe";
        if (!string.Equals(name, expectedName, StringComparison.Ordinal))
            throw new UpdateException("release_invalid_manifest", L("更新清单中的安装包文件名无效。", "The installer name in the update manifest is invalid."));
        long size = 0;
        if (installer["size"] is not JsonValue sizeValue || !sizeValue.TryGetValue<long>(out size) || size <= 0 || size > MaxInstallerBytes)
            throw new UpdateException("release_invalid_asset_size", L("更新清单中的安装包大小无效。", "The installer size in the update manifest is invalid."));
        var hash = NormalizeSha256(JsonUtil.String(installer, "sha256"));
        if (hash == null)
            throw new UpdateException("release_invalid_digest", L("更新清单缺少有效的 SHA-256 校验值。", "The update manifest has no valid SHA-256 digest."));
        var entry = "";
        long entrySize = 0;
        var entryHash = "";
        if (packaged)
        {
            entry = (JsonUtil.String(installer, "entry") ?? "").Trim();
            var expectedEntry = $"Quilldove-windows-setup-v{release.Version}/Quilldove-Setup-{release.Version}-win-x64.exe";
            if (!string.Equals(entry, expectedEntry, StringComparison.Ordinal))
                throw new UpdateException("release_invalid_manifest", L("更新清单中的安装程序条目无效。", "The installer entry in the update manifest is invalid."));
            if (installer["entry_size"] is not JsonValue entrySizeValue || !entrySizeValue.TryGetValue<long>(out entrySize) || entrySize <= 0 || entrySize > MaxInstallerBytes)
                throw new UpdateException("release_invalid_asset_size", L("更新清单中的内部安装程序大小无效。", "The installer entry size in the update manifest is invalid."));
            entryHash = NormalizeSha256(JsonUtil.String(installer, "entry_sha256")) ?? "";
            if (entryHash.Length == 0)
                throw new UpdateException("release_invalid_digest", L("更新清单缺少内部安装程序的 SHA-256 校验值。", "The update manifest has no valid digest for the installer entry."));
        }
        var asset = release.Assets.FirstOrDefault(a => string.Equals(a.Name, name, StringComparison.Ordinal));
        if (asset == null)
            throw new UpdateException("release_missing_installer", L("Release 中缺少清单指定的安装包。", "The release is missing the installer named by its manifest."));
        if (asset.Size != size)
            throw new UpdateException("release_invalid_asset_size", L("安装包实际大小与更新清单不一致。", "The installer asset size does not match the update manifest."));
        if (!IsOfficialReleaseUrl(asset.Url, out var assetUri))
            throw new UpdateException("release_untrusted_url", L("安装包地址不是官方 Release 资产。", "The installer URL is not an official release asset."));
        var expectedPath = DownloadPrefix + release.Tag + "/" + name;
        var actualPath = Uri.UnescapeDataString(assetUri.AbsolutePath);
        if (!string.Equals(actualPath, expectedPath, StringComparison.Ordinal))
            throw new UpdateException("release_untrusted_url", L("安装包地址与该版本 Release 不匹配。", "The installer URL does not belong to this release."));
        var notes = JsonUtil.String(manifest, "notes");
        if (string.IsNullOrEmpty(notes)) notes = release.Notes;
        if (notes.Length > 8000) notes = notes.Substring(0, 8000);
        return new ReleaseCandidate
        {
            Tag = release.Tag,
            Version = release.Version,
            Notes = notes ?? "",
            PublishedAt = release.PublishedAt,
            InstallerName = name,
            InstallerSize = size,
            InstallerSha256 = hash,
            InstallerUrl = asset.Url,
            InstallerEntry = entry,
            InstallerEntrySize = entrySize,
            InstallerEntrySha256 = entryHash
        };
    }

    private async Task<HttpResponseMessage> GetWithRedirectsAsync(string initialUrl, string accept, string prefix, CancellationToken ct)
    {
        if (!Uri.TryCreate(initialUrl, UriKind.Absolute, out var uri))
            throw new UpdateException(prefix + "_insecure_url", L("更新地址必须使用 HTTPS。", "Update URLs must use HTTPS."));
        bool localTest = false;
#if QUILLDOVE_UPDATE_TEST
        localTest = IsLocalTestUrl(uri);
#endif
        if (!localTest && uri.Scheme != Uri.UriSchemeHttps)
            throw new UpdateException(prefix + "_insecure_url", L("更新地址必须使用 HTTPS。", "Update URLs must use HTTPS."));
        if (uri.UserInfo.Length > 0)
            throw new UpdateException(prefix + "_untrusted_url", L("更新地址包含不受支持的主机信息。", "The update URL contains unsupported host information."));
        if (prefix == "check")
        {
            bool official = string.Equals(uri.Host, "api.github.com", StringComparison.OrdinalIgnoreCase)
                && string.Equals(uri.AbsolutePath, "/repos/" + Repository + "/releases", StringComparison.Ordinal)
                && uri.Scheme == Uri.UriSchemeHttps;
            bool local = localTest
                && string.Equals(uri.AbsoluteUri, new Uri(EffectiveReleasesApi).AbsoluteUri, StringComparison.Ordinal);
            if (!official && !local)
                throw new UpdateException("check_untrusted_url", L("更新接口不是官方地址。", "The update API URL is not official."));
        }
        else if (!IsOfficialReleaseUrl(initialUrl, out _))
        {
            throw new UpdateException(prefix + "_untrusted_url", L("更新地址不是官方 Release 资产。", "The update URL is not an official release asset."));
        }
        for (int hop = 0; hop <= 6; hop++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            request.Headers.TryAddWithoutValidation("User-Agent", UserAgent);
            request.Headers.TryAddWithoutValidation("Accept", accept);
            var resp = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
            int status = (int)resp.StatusCode;
            if (status is 301 or 302 or 303 or 307 or 308)
            {
                var location = resp.Headers.Location;
                resp.Dispose();
                if (location == null || hop == 6)
                    throw new UpdateException(prefix + "_bad_redirect", L("更新服务返回了无效的重定向。", "The update service returned an invalid redirect."));
                var next = location.IsAbsoluteUri ? location : new Uri(uri, location);
                bool nextLocal = false;
#if QUILLDOVE_UPDATE_TEST
                nextLocal = IsLocalTestUrl(next);
#endif
                if (!nextLocal && next.Scheme != Uri.UriSchemeHttps)
                    throw new UpdateException(prefix + "_insecure_url", L("更新下载被重定向到了不安全的地址。", "The update download redirected to an insecure address."));
                if (!nextLocal && !IsAllowedRedirectHost(next))
                    throw new UpdateException(prefix + "_untrusted_url", L("更新下载被重定向到了不受信任的主机。", "The update download redirected to an untrusted host."));
                uri = next;
                continue;
            }
            return resp;
        }
        throw new UpdateException(prefix + "_bad_redirect", L("更新服务重定向次数过多。", "The update service redirected too many times."));
    }

    private static async Task<byte[]> ReadLimitedAsync(HttpResponseMessage resp, long limit, string code, CancellationToken ct)
    {
        if (resp.Content.Headers.ContentLength is long declared && declared > limit)
            throw new UpdateException(code, "Response is too large.");
        await using var stream = await resp.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        using var memory = new MemoryStream();
        var buffer = new byte[64 * 1024];
        while (true)
        {
            int n = await stream.ReadAsync(buffer.AsMemory(0, buffer.Length), ct).ConfigureAwait(false);
            if (n <= 0) break;
            if (memory.Length + n > limit)
                throw new UpdateException(code, "Response is too large.");
            memory.Write(buffer, 0, n);
        }
        return memory.ToArray();
    }

    private static void ValidateOfficialInitial(string url, string code)
    {
        if (!IsOfficialReleaseUrl(url, out _)) throw new UpdateException(code, "Untrusted update URL.");
    }

    private static bool IsOfficialReleaseUrl(string? url, out Uri uri)
    {
        uri = null!;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var parsed)) return false;
        uri = parsed;
        bool localTest = false;
#if QUILLDOVE_UPDATE_TEST
        localTest = IsLocalTestUrl(uri);
#endif
        if (localTest)
        {
            if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        }
        else
        {
            if (uri.Scheme != Uri.UriSchemeHttps) return false;
            if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
            if (!uri.IsDefaultPort) return false;
            if (!string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase)) return false;
        }
        var path = Uri.UnescapeDataString(uri.AbsolutePath);
        if (!path.StartsWith(DownloadPrefix, StringComparison.Ordinal)) return false;
        if (path.Contains("/../", StringComparison.Ordinal) || path.Contains("/./", StringComparison.Ordinal)) return false;
        return true;
    }

    private static bool IsAllowedRedirectHost(Uri uri)
    {
        if (uri.Scheme != Uri.UriSchemeHttps) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        if (!uri.IsDefaultPort) return false;
        var host = uri.Host;
        return string.Equals(host, "github.com", StringComparison.OrdinalIgnoreCase)
            || string.Equals(host, "www.github.com", StringComparison.OrdinalIgnoreCase)
            || host.EndsWith(".githubusercontent.com", StringComparison.OrdinalIgnoreCase)
            || string.Equals(host, "githubusercontent.com", StringComparison.OrdinalIgnoreCase);
    }

    // ------------------------------------------------------------------ version/hash helpers
    internal static string NormalizeVersion(string? raw)
    {
        var s = (raw ?? "").Trim();
        if (s.StartsWith("v", StringComparison.OrdinalIgnoreCase)) s = s.Substring(1);
        return s;
    }

    private static bool SameVersion(string a, string b)
    {
        var pa = ParseVersion(a);
        var pb = ParseVersion(b);
        return pa != null && pb != null && Compare(pa, pb) == 0;
    }

    internal static int[]? ParseVersion(string? raw)
    {
        var s = NormalizeVersion(raw);
        if (s.Length == 0) return null;
        var cut = s.IndexOfAny(new[] { '-', '+', ' ' });
        if (cut >= 0) s = s.Substring(0, cut);
        var parts = s.Split('.');
        if (parts.Length < 1 || parts.Length > 4) return null;
        var nums = new int[4];
        for (int i = 0; i < parts.Length; i++)
        {
            if (parts[i].Length == 0 || !parts[i].All(char.IsDigit)) return null;
            if (!int.TryParse(parts[i], NumberStyles.None, CultureInfo.InvariantCulture, out nums[i])) return null;
        }
        return nums;
    }

    internal static int Compare(int[] a, int[] b)
    {
        for (int i = 0; i < 4; i++)
        {
            int c = a[i].CompareTo(b[i]);
            if (c != 0) return c;
        }
        return 0;
    }

    private sealed class VersionComparer : IComparer<int[]>
    {
        public int Compare(int[]? x, int[]? y) => UpdateService.Compare(x!, y!);
    }

    internal static string? NormalizeSha256(string? raw)
    {
        var s = (raw ?? "").Trim();
        if (s.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase)) s = s.Substring(7);
        if (s.Length != 64 || !s.All(Uri.IsHexDigit)) return null;
        return s.ToLowerInvariant();
    }

    internal static string ComputeSha256(string path)
    {
        using var sha = SHA256.Create();
        using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 128 * 1024, FileOptions.SequentialScan);
        return Convert.ToHexString(sha.ComputeHash(fs)).ToLowerInvariant();
    }

    private static string SafeFileName(string value)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var chars = value.Select(c => invalid.Contains(c) ? '_' : c).ToArray();
        return new string(chars);
    }

    private sealed class ReleaseInfo
    {
        public string Tag = "";
        public string Version = "";
        public string Notes = "";
        public string PublishedAt = "";
        public bool Draft;
        public bool Prerelease;
        public List<AssetInfo> Assets = new();
    }

    private sealed class AssetInfo
    {
        public string Name = "";
        public string Url = "";
        public long Size;
    }

    private sealed class ReleaseCandidate
    {
        public string Tag = "";
        public string Version = "";
        public string Notes = "";
        public string PublishedAt = "";
        public string InstallerName = "";
        public long InstallerSize;
        public string InstallerSha256 = "";
        public string InstallerUrl = "";
        public string InstallerEntry = "";
        public long InstallerEntrySize;
        public string InstallerEntrySha256 = "";
    }
}
