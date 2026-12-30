using System.Drawing.Drawing2D;
using System.Globalization;
using System.Runtime.InteropServices;

namespace Quilldove.Uninstaller;

internal sealed class MainForm : Form
{
    private static readonly Color Background = Color.FromArgb(247, 243, 236);
    private static readonly Color Surface = Color.FromArgb(255, 253, 249);
    private static readonly Color TextPrimary = Color.FromArgb(36, 30, 28);
    private static readonly Color TextSecondary = Color.FromArgb(102, 93, 88);
    private static readonly Color Accent = Color.FromArgb(181, 72, 50);
    private static readonly Color AccentHover = Color.FromArgb(158, 59, 40);
    private static readonly Color AccentPressed = Color.FromArgb(132, 47, 32);
    private static readonly Color Border = Color.FromArgb(222, 212, 201);

    private readonly List<InstalledCopy> _copies;
    private readonly bool _chinese;
    private readonly ComboBox _picker = new();
    private readonly Label _versionLabel = new();
    private readonly Label _pathLabel = new();
    private readonly Label _statusLabel = new();
    private readonly RoundedButton _cancelButton = new();
    private readonly RoundedButton _uninstallButton = new();
    private readonly float _uiScale;
    private bool _busy;

    public int ExitCode { get; private set; }

    public MainForm(List<InstalledCopy> copies, bool chinese)
    {
        _copies = copies.Count > 0 ? copies : throw new ArgumentException("At least one installation is required.", nameof(copies));
        _chinese = chinese;
        _uiScale = Math.Max(1F, GetDpiForSystem() / 96F);

        Text = T("卸载 Quilldove", "Uninstall Quilldove");
        ClientSize = PxSize(608, 470);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ShowIcon = true;
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Background;
        AutoScaleMode = AutoScaleMode.None;
        Font = new Font(chinese ? "Microsoft YaHei UI" : "Segoe UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
        DoubleBuffered = true;

        try
        {
            var processPath = Environment.ProcessPath;
            var icon = !string.IsNullOrEmpty(processPath) ? Icon.ExtractAssociatedIcon(processPath) : null;
            Icon = icon ?? (Icon)SystemIcons.Application.Clone();
        }
        catch
        {
            Icon = (Icon)SystemIcons.Application.Clone();
        }

        BuildLayout();
    }

    private string T(string zh, string en) => _chinese ? zh : en;

    [DllImport("user32.dll")]
    private static extern uint GetDpiForSystem();

    private int Px(int value) => (int)Math.Round(value * _uiScale, MidpointRounding.AwayFromZero);

    private Point PxPoint(int x, int y) => new(Px(x), Px(y));

    private Size PxSize(int width, int height) => new(Px(width), Px(height));

    private void BuildLayout()
    {
        var accentStrip = new Panel
        {
            Dock = DockStyle.Top,
            Height = Px(5),
            BackColor = Accent,
        };

        var iconBox = new PictureBox
        {
            Location = PxPoint(32, 30),
            Size = PxSize(64, 64),
            SizeMode = PictureBoxSizeMode.Zoom,
            BackColor = Color.Transparent,
            Image = Icon?.ToBitmap(),
            TabStop = false,
        };

        var title = new Label
        {
            Text = "Quilldove",
            Location = PxPoint(112, 23),
            AutoSize = true,
            BackColor = Color.Transparent,
            ForeColor = TextPrimary,
            Font = new Font(Font.FontFamily, 22F, FontStyle.Bold, GraphicsUnit.Point),
        };

        var subtitle = new Label
        {
            Text = T("卸载已安装的桌面版本", "Remove an installed desktop copy"),
            Location = PxPoint(115, 67),
            AutoSize = true,
            BackColor = Color.Transparent,
            ForeColor = TextSecondary,
            Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point),
        };

        var divider = new Panel
        {
            Location = PxPoint(32, 112),
            Size = PxSize(544, 1),
            BackColor = Border,
        };

        _versionLabel.Location = PxPoint(32, 130);
        _versionLabel.Size = PxSize(544, 30);
        _versionLabel.AutoEllipsis = true;
        _versionLabel.ForeColor = TextPrimary;
        _versionLabel.Font = new Font(Font.FontFamily, 12.5F, FontStyle.Bold, GraphicsUnit.Point);

        _pathLabel.Location = PxPoint(32, 162);
        _pathLabel.Size = PxSize(544, 42);
        _pathLabel.AutoEllipsis = true;
        _pathLabel.ForeColor = TextSecondary;
        _pathLabel.Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point);

        Controls.AddRange(new Control[] { accentStrip, iconBox, title, subtitle, divider, _versionLabel, _pathLabel });

        var noteTop = 222;
        if (_copies.Count > 1)
        {
            var pickerLabel = new Label
            {
                Text = T("检测到多份安装，请选择要卸载的一份：", "Multiple installations found. Choose one to uninstall:"),
                Location = PxPoint(32, 214),
                Size = PxSize(544, 22),
                ForeColor = TextSecondary,
                Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point),
            };
            _picker.Location = PxPoint(32, 240);
            _picker.Size = PxSize(544, 34);
            _picker.DropDownStyle = ComboBoxStyle.DropDownList;
            _picker.FlatStyle = FlatStyle.Flat;
            _picker.BackColor = Surface;
            _picker.ForeColor = TextPrimary;
            _picker.Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            foreach (var copy in _copies) _picker.Items.Add(copy.DisplayLabel(_chinese));
            _picker.SelectedIndexChanged += (_, _) => UpdateSelection();
            _picker.SelectedIndex = 0;
            Controls.Add(pickerLabel);
            Controls.Add(_picker);
            noteTop = 292;
        }

        var note = new Label
        {
            Text = T(
                "个人资料、昵称头像、设置与最近阅读会保留，文档不会被修改。\r\n如需彻底清理本地数据，可在卸载后删除 %APPDATA%\\Quilldove 和 %LOCALAPPDATA%\\Quilldove。",
                "Personal data, profile, settings and recents are kept. Your documents are never modified.\r\nTo remove local app data later, delete %APPDATA%\\Quilldove and %LOCALAPPDATA%\\Quilldove."),
            Location = PxPoint(32, noteTop),
            Size = PxSize(544, 68),
            ForeColor = TextSecondary,
            Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point),
        };

        _statusLabel.Location = PxPoint(32, noteTop + 76);
        _statusLabel.Size = PxSize(544, 24);
        _statusLabel.ForeColor = Accent;
        _statusLabel.Font = new Font(Font.FontFamily, 9.5F, FontStyle.Regular, GraphicsUnit.Point);
        _statusLabel.Visible = false;

        _cancelButton.Text = T("取消", "Cancel");
        _cancelButton.Location = PxPoint(272, 396);
        _cancelButton.Size = PxSize(112, 42);
        _cancelButton.Anchor = AnchorStyles.Bottom | AnchorStyles.Right;
        _cancelButton.Style(primary: false);
        _cancelButton.Click += (_, _) =>
        {
            if (!_busy) Close();
        };
        CancelButton = _cancelButton;

        _uninstallButton.Text = T("卸载 Quilldove", "Uninstall Quilldove");
        _uninstallButton.Location = PxPoint(396, 396);
        _uninstallButton.Size = PxSize(180, 42);
        _uninstallButton.Anchor = AnchorStyles.Bottom | AnchorStyles.Right;
        _uninstallButton.Style(primary: true);
        _uninstallButton.Click += OnUninstallClickAsync;

        Controls.Add(note);
        Controls.Add(_statusLabel);
        Controls.Add(_cancelButton);
        Controls.Add(_uninstallButton);

        ActiveControl = _cancelButton;
        FormClosing += (_, e) =>
        {
            if (_busy) e.Cancel = true;
        };
        UpdateSelection();
    }

    private void UpdateSelection()
    {
        var index = _picker.Visible || _copies.Count > 1 ? Math.Max(0, _picker.SelectedIndex) : 0;
        if (index >= _copies.Count) index = 0;
        var copy = _copies[index];
        var scope = copy.AllUsers
            ? T("所有用户", "All users")
            : T("当前用户", "Current user");
        _versionLabel.Text = $"Quilldove {copy.DisplayVersion} · {scope}";
        _pathLabel.Text = T("安装位置：", "Install location: ") + copy.InstallLocation;
    }

    private async void OnUninstallClickAsync(object? sender, EventArgs e)
    {
        if (_busy) return;
        var index = _copies.Count > 1 ? Math.Max(0, _picker.SelectedIndex) : 0;
        if (index >= _copies.Count) return;
        var copy = _copies[index];

        SetBusy(true);
        UninstallOutcome outcome;
        try
        {
            outcome = await UninstallRunner.RunAsync(copy, verySilent: false);
        }
        catch (Exception ex)
        {
            outcome = new UninstallOutcome(false, false, -1, ex.Message);
        }

        if (IsDisposed) return;
        SetBusy(false);

        if (outcome.Success)
        {
            ExitCode = 0;
            MessageBox.Show(
                this,
                T("Quilldove 已卸载。\r\n\r\n个人资料与设置已保留。",
                  "Quilldove has been removed.\r\n\r\nYour personal data and settings were kept."),
                T("卸载完成", "Uninstall complete"),
                MessageBoxButtons.OK, MessageBoxIcon.Information);
            Close();
            return;
        }

        ExitCode = 3;
        if (outcome.Cancelled)
        {
            MessageBox.Show(
                this,
                T("未获得管理员权限，已取消卸载。", "Administrator approval was not granted. The uninstall was cancelled."),
                "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        else
        {
            MessageBox.Show(
                this,
                T("卸载没有完成。\r\n\r\n", "The uninstall did not complete.\r\n\r\n")
                    + (outcome.ErrorMessage ?? T("请稍后重试。", "Please try again.")),
                "Quilldove", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void SetBusy(bool busy)
    {
        _busy = busy;
        if (_copies.Count > 1) _picker.Enabled = !busy;
        _cancelButton.Enabled = !busy;
        _uninstallButton.Enabled = !busy;
        _uninstallButton.Text = busy
            ? T("正在卸载…", "Uninstalling…")
            : T("卸载 Quilldove", "Uninstall Quilldove");
        _statusLabel.Text = busy
            ? T("正在卸载 Quilldove，请稍候…", "Uninstalling Quilldove, please wait…")
            : string.Empty;
        _statusLabel.Visible = busy;
    }

    private sealed class RoundedButton : Button
    {
        private bool _primary;
        private bool _hover;
        private bool _pressed;

        public RoundedButton()
        {
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            BackColor = Background;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer |
                     ControlStyles.ResizeRedraw, true);
            Cursor = Cursors.Hand;
            UseVisualStyleBackColor = false;
        }

        public void Style(bool primary)
        {
            _primary = primary;
            Font = new Font(Font.FontFamily, 10F, primary ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Point);
            Invalidate();
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            _hover = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = false;
            _pressed = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs mevent)
        {
            _pressed = true;
            Invalidate();
            base.OnMouseDown(mevent);
        }

        protected override void OnMouseUp(MouseEventArgs mevent)
        {
            _pressed = false;
            Invalidate();
            base.OnMouseUp(mevent);
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            Invalidate();
            base.OnEnabledChanged(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(BackColor);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(0, 0, Width - 1, Height - 1);
            using var path = RoundedRect(rect, 8);
            var fill = _primary
                ? Enabled
                    ? (_pressed ? AccentPressed : _hover ? AccentHover : Accent)
                    : Color.FromArgb(196, 160, 150)
                : Enabled
                    ? (_hover ? Color.FromArgb(255, 255, 255) : Surface)
                    : Color.FromArgb(239, 233, 226);
            using var brush = new SolidBrush(fill);
            e.Graphics.FillPath(brush, path);
            if (!_primary)
            {
                using var pen = new Pen(Border, 1F);
                e.Graphics.DrawPath(pen, path);
            }
            TextRenderer.DrawText(
                e.Graphics, Text, Font, ClientRectangle,
                _primary ? Color.White : TextPrimary,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
            if (Focused && ShowFocusCues)
            {
                var focusRect = Rectangle.Inflate(ClientRectangle, -4, -4);
                using var focusPen = new Pen(_primary ? Color.White : Accent, 1F) { DashStyle = DashStyle.Dot };
                e.Graphics.DrawRectangle(focusPen, focusRect.X, focusRect.Y, focusRect.Width - 1, focusRect.Height - 1);
            }
        }

        private static GraphicsPath RoundedRect(Rectangle rect, int radius)
        {
            var diameter = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(rect.X, rect.Y, diameter, diameter, 180, 90);
            path.AddArc(rect.Right - diameter, rect.Y, diameter, diameter, 270, 90);
            path.AddArc(rect.Right - diameter, rect.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(rect.X, rect.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
