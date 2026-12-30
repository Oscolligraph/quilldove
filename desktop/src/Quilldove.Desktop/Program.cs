using System.IO.Pipes;
using System.Text;

namespace Quilldove.Desktop;

internal static class Program
{
    private const string MutexName = @"Local\Quilldove.Desktop.SingleInstance";
    private const string PipeName = "Quilldove.Desktop.Activation";

    [STAThread]
    private static void Main(string[] args)
    {
        var devTools = args.Any(a => string.Equals(a, "--devtools", StringComparison.OrdinalIgnoreCase))
            || string.Equals(Environment.GetEnvironmentVariable("QUILLDOVE_DEVTOOLS"), "1", StringComparison.Ordinal);
        var paths = args.Where(a => !a.StartsWith("--", StringComparison.Ordinal)).ToArray();

        using var mutex = new Mutex(initiallyOwned: true, MutexName, out bool createdNew);
        if (!createdNew)
        {
            mutex.Dispose();
            SendToExisting(paths);
            return;
        }

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        AppPaths pathsConfig;
        try { pathsConfig = AppPaths.Create(); }
        catch (Exception ex)
        {
            MessageBox.Show("无法创建 Quilldove 的数据目录：\r\n" + ex.Message, "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        using var form = new MainForm(pathsConfig, devTools, paths);
        using var cts = new CancellationTokenSource();
        form.FormClosed += (_, _) => cts.Cancel();
        _ = Task.Run(() => RunPipeServerAsync(form, cts.Token));
        Application.Run(form);
        cts.Cancel();
        try { mutex.ReleaseMutex(); } catch { }
    }

    private static async Task RunPipeServerAsync(MainForm form, CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            try
            {
                using var server = new NamedPipeServerStream(PipeName, PipeDirection.In, 1,
                    PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
                await server.WaitForConnectionAsync(token).ConfigureAwait(false);
                using var reader = new StreamReader(server, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, 4096, leaveOpen: true);
                while (!token.IsCancellationRequested)
                {
                    var line = await reader.ReadLineAsync(token).ConfigureAwait(false);
                    if (line is null) break;
                    if (line == "ACTIVATE")
                    {
                        form.ActivateFromExternal();
                        continue;
                    }
                    if (line.StartsWith("OPEN:", StringComparison.Ordinal))
                    {
                        try
                        {
                            var bytes = Convert.FromBase64String(line[5..]);
                            var path = Encoding.UTF8.GetString(bytes);
                            if (!string.IsNullOrWhiteSpace(path)) form.OpenExternalPath(path);
                        }
                        catch { }
                    }
                }
            }
            catch (OperationCanceledException) { break; }
            catch (ObjectDisposedException) { break; }
            catch (Exception)
            {
                if (token.IsCancellationRequested) break;
                await Task.Delay(250, token).ConfigureAwait(false);
            }
        }
    }

    private static void SendToExisting(string[] paths)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out);
            client.Connect(3000);
            using var writer = new StreamWriter(client, new UTF8Encoding(false)) { AutoFlush = true };
            if (paths.Length == 0) writer.WriteLine("ACTIVATE");
            else
                foreach (var path in paths)
                    writer.WriteLine("OPEN:" + Convert.ToBase64String(Encoding.UTF8.GetBytes(Path.GetFullPath(path))));
        }
        catch (Exception ex)
        {
            MessageBox.Show("Quilldove 已在运行，但无法联系到已打开的窗口。\r\n" + ex.Message, "Quilldove",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }
}
