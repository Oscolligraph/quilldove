using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Quilldove.Desktop;

internal static class JsonUtil
{
    public static readonly JsonSerializerOptions Compact = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false
    };

    public static readonly JsonSerializerOptions Pretty = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = true
    };

    public static string Serialize(JsonNode? node, bool pretty = false) =>
        node?.ToJsonString(pretty ? Pretty : Compact) ?? "null";

    public static JsonObject? ParseObject(string? text)
    {
        try
        {
            return JsonNode.Parse(text ?? "") as JsonObject;
        }
        catch
        {
            return null;
        }
    }

    public static string? String(JsonObject? obj, string name)
    {
        if (obj is null || !obj.TryGetPropertyValue(name, out var node) || node is null) return null;
        try
        {
            if (node is JsonValue value)
            {
                if (value.TryGetValue<string>(out var s)) return s;
            }
        }
        catch { }
        return node.ToString();
    }

    /// <summary>Write beside the target and swap, so a crash never leaves a half-written user file.</summary>
    public static void WriteAllTextAtomic(string path, string text, Encoding? encoding = null)
    {
        encoding ??= new UTF8Encoding(false);
        var dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        var tmp = Path.Combine(dir ?? ".", "." + Path.GetFileName(path) + "." + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var fs = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var sw = new StreamWriter(fs, encoding))
            {
                sw.Write(text);
                sw.Flush();
                fs.Flush(true);
            }
            File.Move(tmp, path, overwrite: true);
        }
        finally
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
        }
    }

    public static string NewId(string prefix) => prefix + Guid.NewGuid().ToString("N");
}
