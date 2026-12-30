namespace Quilldove.Desktop;

/// <summary>
/// Injected before any page script. WebView2 exposes host objects under
/// chrome.webview.hostObjects.sync; the shared web code talks to a frozen
/// window.Android / AndroidExport / AndroidDocExport contract instead.
/// </summary>
internal static class DesktopAdapter
{
    public static string LoadScript(string webRoot)
    {
        var path = Path.Combine(webRoot, "desktop-adapter.js");
        if (!File.Exists(path)) throw new FileNotFoundException("缺少桌面适配脚本 desktop-adapter.js。", path);
        return File.ReadAllText(path, System.Text.Encoding.UTF8);
    }
}
