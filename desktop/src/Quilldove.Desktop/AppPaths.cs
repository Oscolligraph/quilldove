using System.Reflection;

namespace Quilldove.Desktop;

/// <summary>All writable locations are chosen once, so portable and installed builds never mix data.</summary>
internal sealed class AppPaths
{
    public string BaseDir { get; }
    public bool IsPortable { get; }
    public string DataDir { get; }
    public string WebViewDataDir { get; }
    public string UpdatesDir { get; }
    public string WebRoot { get; }
    public string SettingsFile => Path.Combine(DataDir, "settings.json");
    public string LibraryFile => Path.Combine(DataDir, "library.json");
    public string WindowFile => Path.Combine(DataDir, "window.json");
    public string LogDir => Path.Combine(DataDir, "logs");
    public string WordExportDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Quilldove");
    public string PngExportDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Quilldove");
    public string DownloadsDir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

    public string Version =>
        typeof(AppPaths).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion?.Split('+')[0]
        ?? "2.4.0";

    private AppPaths()
    {
        BaseDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        IsPortable = File.Exists(Path.Combine(BaseDir, "portable.flag"));
        DataDir = IsPortable
            ? Path.Combine(BaseDir, "data")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Quilldove");
        WebViewDataDir = IsPortable
            ? Path.Combine(DataDir, "WebView2")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Quilldove", "WebView2");
        UpdatesDir = IsPortable
            ? Path.Combine(DataDir, "updates")
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Quilldove", "updates");
        WebRoot = Path.Combine(BaseDir, "Web");
    }

    public static AppPaths Create()
    {
        var paths = new AppPaths();
        Directory.CreateDirectory(paths.DataDir);
        Directory.CreateDirectory(paths.WebViewDataDir);
        Directory.CreateDirectory(paths.UpdatesDir);
        Directory.CreateDirectory(paths.LogDir);
        return paths;
    }

    public static bool IsSafeExternalExtension(string path)
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        return ext is ".exe" or ".bat" or ".cmd" or ".ps1" or ".psm1" or ".vbs" or ".vbe" or ".js" or ".jse"
            or ".wsf" or ".wsh" or ".lnk" or ".url" or ".scr" or ".msi" or ".msp" or ".com" or ".reg" or ".hta"
            or ".dll" or ".cpl" or ".pif" or ".gadget" or ".application" or ".jar" or ".py" or ".pyw" or ".ahk";
    }

    public static bool IsAllowedImageExtension(string path)
    {
        return Path.GetExtension(path).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".gif" or ".webp"
            or ".bmp" or ".svg" or ".ico" or ".avif";
    }

    public static string MimeForImage(string path)
    {
        return Path.GetExtension(path).ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            ".bmp" => "image/bmp",
            ".svg" => "image/svg+xml",
            ".ico" => "image/x-icon",
            ".avif" => "image/avif",
            _ => "application/octet-stream"
        };
    }
}
