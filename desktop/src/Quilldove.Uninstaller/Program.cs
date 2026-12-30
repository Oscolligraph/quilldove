using System.Globalization;

namespace Quilldove.Uninstaller;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        var chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName
            .Equals("zh", StringComparison.OrdinalIgnoreCase);
        string T(string zh, string en) => chinese ? zh : en;

        var silent = false;
        var unknownArgument = false;
        foreach (var arg in args)
        {
            if (string.Equals(arg, "--silent", StringComparison.OrdinalIgnoreCase)) silent = true;
            else unknownArgument = true;
        }

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        try
        {
            if (unknownArgument)
            {
                if (!silent)
                {
                    MessageBox.Show(
                        T("用法：Quilldove-Uninstaller.exe [--silent]",
                          "Usage: Quilldove-Uninstaller.exe [--silent]"),
                        "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return 1;
            }

            var copies = InstalledCopyLocator.FindAll();
            if (copies.Count == 0)
            {
                if (!silent)
                {
                    MessageBox.Show(
                        T("未检测到已安装的 Quilldove。\r\n\r\n便携版无需卸载，直接删除解压目录即可。",
                          "No installed copy of Quilldove was found.\r\n\r\nThe portable edition needs no uninstaller: just delete its folder."),
                        "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return 2;
            }

            if (silent)
            {
                if (copies.Count > 1) return 4;
                var outcome = UninstallRunner.RunAsync(copies[0], verySilent: true).GetAwaiter().GetResult();
                return outcome.Success ? 0 : 3;
            }

            using var form = new MainForm(copies, chinese);
            Application.Run(form);
            return form.ExitCode;
        }
        catch (Exception ex)
        {
            if (!silent)
            {
                MessageBox.Show(
                    T("无法启动卸载程序。\r\n\r\n", "The uninstaller could not start.\r\n\r\n") + ex.Message,
                    "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            return 1;
        }
    }
}
