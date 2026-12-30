using System.Security;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Quilldove.Uninstaller;

internal sealed class InstalledCopy
{
    public required string DisplayVersion { get; init; }
    public required string InstallLocation { get; init; }
    public required string UninstallerPath { get; init; }
    public bool AllUsers { get; init; }

    public string DisplayLabel(bool chinese)
    {
        var scope = AllUsers
            ? (chinese ? "所有用户" : "All users")
            : (chinese ? "当前用户" : "Current user");
        return $"{DisplayVersion} · {scope} — {InstallLocation}";
    }
}

internal static partial class InstalledCopyLocator
{
    // Inno Setup appends _is1 to the AppId from desktop/installer/Quilldove.iss.
    private const string RegistryKeyPath =
        @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{8C3D2B7E-5A4F-4E91-9D3A-6F0B7C2A1E45}_is1";

    [GeneratedRegex(@"^unins\d{3}\.exe$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UninstallerFileName();

    /// <summary>
    /// Finds only Inno uninstall records for Quilldove whose uninstaller still exists inside
    /// the recorded installation directory. Registry values are treated as untrusted input.
    /// </summary>
    public static List<InstalledCopy> FindAll()
    {
        var copies = new List<InstalledCopy>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var (hive, allUsers) in new[]
                 {
                     (RegistryHive.CurrentUser, false),
                     (RegistryHive.LocalMachine, true),
                 })
        {
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using var baseKey = RegistryKey.OpenBaseKey(hive, view);
                    using var key = baseKey.OpenSubKey(RegistryKeyPath, writable: false);
                    if (key is null) continue;
                    var copy = Read(key, allUsers);
                    if (copy is not null && seen.Add(copy.UninstallerPath)) copies.Add(copy);
                }
                catch (Exception ex) when (ex is SecurityException or UnauthorizedAccessException or IOException)
                {
                    // A view that can't be read is skipped; other views may still be valid.
                }
            }
        }

        return copies;
    }

    private static InstalledCopy? Read(RegistryKey key, bool allUsers)
    {
        // Inno uses AppVerName for DisplayName, so our installs appear as "Quilldove 2.4.0".
        var displayName = (key.GetValue("DisplayName") as string)?.Trim();
        if (displayName is null ||
            (!string.Equals(displayName, "Quilldove", StringComparison.OrdinalIgnoreCase) &&
             !displayName.StartsWith("Quilldove ", StringComparison.OrdinalIgnoreCase)))
        {
            return null;
        }

        var publisher = (key.GetValue("Publisher") as string)?.Trim();
        if (!string.Equals(publisher, "Oscolligraph", StringComparison.OrdinalIgnoreCase)) return null;

        var installLocation = NormalizeDirectory(key.GetValue("InstallLocation") as string);
        if (installLocation is null || !Directory.Exists(installLocation)) return null;

        var executable = ExtractExecutablePath(key.GetValue("UninstallString") as string);
        if (executable is null) return null;

        try
        {
            var uninstallerPath = Path.GetFullPath(executable);
            var parent = Path.GetDirectoryName(uninstallerPath);
            if (parent is null) return null;
            var normalizedParent = NormalizeDirectory(parent);
            if (!string.Equals(normalizedParent, installLocation, StringComparison.OrdinalIgnoreCase)) return null;
            if (!UninstallerFileName().IsMatch(Path.GetFileName(uninstallerPath))) return null;
            if (!File.Exists(uninstallerPath)) return null;

            var version = (key.GetValue("DisplayVersion") as string)?.Trim();
            return new InstalledCopy
            {
                DisplayVersion = string.IsNullOrWhiteSpace(version) ? "?" : version,
                InstallLocation = installLocation,
                UninstallerPath = uninstallerPath,
                AllUsers = allUsers,
            };
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException or SecurityException)
        {
            return null;
        }
    }

    private static string? NormalizeDirectory(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        try
        {
            var expanded = Environment.ExpandEnvironmentVariables(value.Trim());
            if (!Path.IsPathFullyQualified(expanded)) return null;
            return Path.TrimEndingDirectorySeparator(Path.GetFullPath(expanded));
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException or SecurityException)
        {
            return null;
        }
    }

    private static string? ExtractExecutablePath(string? commandLine)
    {
        if (string.IsNullOrWhiteSpace(commandLine)) return null;
        var text = commandLine.Trim();
        if (text[0] == '"')
        {
            var closing = text.IndexOf('"', 1);
            return closing > 1 ? text[1..closing] : null;
        }
        var exeEnd = text.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
        if (exeEnd >= 0) return text[..(exeEnd + 4)];
        var space = text.IndexOf(' ');
        return space < 0 ? text : text[..space];
    }
}
