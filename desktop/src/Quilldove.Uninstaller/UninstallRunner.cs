using System.ComponentModel;
using System.Diagnostics;

namespace Quilldove.Uninstaller;

internal sealed record UninstallOutcome(bool Success, bool Cancelled, int ExitCode, string? ErrorMessage);

internal static class UninstallRunner
{
    /// <summary>
    /// Launches the verified Inno uninstaller that belongs to the selected installation.
    /// The browser wrapper owns the confirmation UI; the Inno uninstaller performs the
    /// actual file and registry cleanup.
    /// </summary>
    public static async Task<UninstallOutcome> RunAsync(
        InstalledCopy copy,
        bool verySilent,
        CancellationToken cancellationToken = default)
    {
        var startInfo = new ProcessStartInfo
        {
            FileName = copy.UninstallerPath,
            Arguments = verySilent
                ? "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART"
                : "/SILENT /NORESTART",
            WorkingDirectory = copy.InstallLocation,
            UseShellExecute = true,
        };
        if (copy.AllUsers)
        {
            // Per-machine installs need elevation; HKCU installs launch directly.
            startInfo.Verb = "runas";
        }

        try
        {
            using var process = Process.Start(startInfo);
            if (process is null)
            {
                return new UninstallOutcome(false, false, -1, "The uninstaller could not be started.");
            }
            await process.WaitForExitAsync(cancellationToken).ConfigureAwait(false);
            return process.ExitCode == 0
                ? new UninstallOutcome(true, false, 0, null)
                : new UninstallOutcome(false, false, process.ExitCode,
                    $"The uninstaller exited with code {process.ExitCode}.");
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            // ERROR_CANCELLED: the user declined the UAC prompt.
            return new UninstallOutcome(false, true, 1223, null);
        }
        catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException
                                      or UnauthorizedAccessException or OperationCanceledException)
        {
            return new UninstallOutcome(false, false, -1, ex.Message);
        }
    }
}
