[CmdletBinding()]
param(
    [string]$Output = (Join-Path $PSScriptRoot '..\src\Quilldove.Desktop\Assets\quilldove.ico'),
    [string]$Preview
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$source = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Quilldove.Tools
{
    /// <summary>
    /// Renders the desktop icon from the same 108x108 adaptive-icon geometry as Android
    /// (app/src/main/res/drawable/ic_launcher_foreground.xml, viewBox cropped to 18..90).
    /// The result is a multi-resolution ICO: 32-bit DIB for 16..64, PNG for 128 and 256.
    /// </summary>
    public static class IconBuilder
    {
        private const float ViewMin = 18f;
        private const float ViewSize = 72f;
        private const float BackgroundX = 19.4f;
        private const float BackgroundY = 19.4f;
        private const float BackgroundSize = 69.2f;
        private const float BackgroundRadius = 16f;

        private static readonly Color Terracotta = Color.FromArgb(196, 81, 58);   // #C4513A
        private static readonly Color LeftPaper = Color.FromArgb(245, 239, 227); // #F5EFE3
        private static readonly Color RightPaper = Color.FromArgb(235, 227, 213);// #EBE3D5
        private static readonly Color Ink = Color.FromArgb(29, 34, 32);          // #1D2220

        public static void Build(string icoPath, string previewPath)
        {
            int[] sizes = new int[] { 16, 20, 24, 32, 40, 48, 64, 128, 256 };
            List<byte[]> payloads = new List<byte[]>();
            foreach (int size in sizes)
            {
                using (Bitmap bmp = Render(size))
                {
                    if (size <= 64)
                    {
                        payloads.Add(ToDib(bmp));
                    }
                    else
                    {
                        using (MemoryStream png = new MemoryStream())
                        {
                            bmp.Save(png, ImageFormat.Png);
                            payloads.Add(png.ToArray());
                        }
                    }
                }
            }

            string directory = Path.GetDirectoryName(Path.GetFullPath(icoPath));
            if (!String.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);

            using (FileStream fs = new FileStream(icoPath, FileMode.Create, FileAccess.Write))
            using (BinaryWriter writer = new BinaryWriter(fs))
            {
                writer.Write((ushort)0);
                writer.Write((ushort)1);
                writer.Write((ushort)sizes.Length);
                uint offset = (uint)(6 + 16 * sizes.Length);
                for (int i = 0; i < sizes.Length; i++)
                {
                    byte dimension = sizes[i] >= 256 ? (byte)0 : (byte)sizes[i];
                    writer.Write(dimension);
                    writer.Write(dimension);
                    writer.Write((byte)0);
                    writer.Write((byte)0);
                    writer.Write((ushort)1);
                    writer.Write((ushort)32);
                    writer.Write((uint)payloads[i].Length);
                    writer.Write(offset);
                    offset += (uint)payloads[i].Length;
                }
                for (int i = 0; i < payloads.Count; i++) writer.Write(payloads[i]);
            }

            if (!String.IsNullOrEmpty(previewPath))
            {
                string previewDirectory = Path.GetDirectoryName(Path.GetFullPath(previewPath));
                if (!String.IsNullOrEmpty(previewDirectory)) Directory.CreateDirectory(previewDirectory);
                using (Bitmap preview = Render(512)) preview.Save(previewPath, ImageFormat.Png);
            }

            Console.WriteLine("Icon written: " + icoPath);
            if (!String.IsNullOrEmpty(previewPath)) Console.WriteLine("Preview written: " + previewPath);
        }

        private static Bitmap Render(int size)
        {
            const int supersample = 8;
            int work = size * supersample;
            using (Bitmap canvas = new Bitmap(work, work, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(canvas))
                {
                    g.Clear(Color.Transparent);
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.CompositingQuality = CompositingQuality.HighQuality;
                    float scale = work / ViewSize;
                    g.Transform = new Matrix(scale, 0f, 0f, scale, -ViewMin * scale, -ViewMin * scale);

                    using (GraphicsPath background = RoundedSquare())
                    using (SolidBrush brush = new SolidBrush(Terracotta))
                        g.FillPath(brush, background);

                    FillBezier(g, LeftPaper, new float[] {
                        54f, 41f, 48.5f, 36.2f, 41f, 34.4f, 32.5f, 35.6f,
                        32.5f, 72.2f, 41f, 71f, 48.5f, 72.8f, 54f, 77.6f
                    }, true);
                    FillBezier(g, RightPaper, new float[] {
                        54f, 41f, 59.5f, 36.2f, 67f, 34.4f, 75.5f, 35.6f,
                        75.5f, 72.2f, 67f, 71f, 59.5f, 72.8f, 54f, 77.6f
                    }, true);

                    using (Pen pen = RoundPen(2.2f))
                        g.DrawLine(pen, 54f, 42.2f, 54f, 76.4f);
                    using (Pen pen = RoundPen(2.4f))
                    {
                        DrawCurve(g, pen, 38.5f, 45.8f, 42.2f, 45.6f, 45.6f, 46.7f, 48.8f, 48.6f);
                        DrawCurve(g, pen, 38.5f, 53f, 42.2f, 52.8f, 45.6f, 53.9f, 48.8f, 55.8f);
                        DrawCurve(g, pen, 38.5f, 60.2f, 42.2f, 60f, 45.6f, 61.1f, 48.8f, 63f);
                        DrawCurve(g, pen, 68.5f, 53f, 64.8f, 52.8f, 61.4f, 53.9f, 58.2f, 55.8f);
                        DrawCurve(g, pen, 68.5f, 60.2f, 64.8f, 60f, 61.4f, 61.1f, 58.2f, 63f);
                    }

                    // The bookmark is drawn last in the background colour, making the notch in the right page.
                    using (GraphicsPath bookmark = new GraphicsPath())
                    using (SolidBrush brush = new SolidBrush(Terracotta))
                    {
                        bookmark.AddPolygon(new PointF[] {
                            new PointF(64.4f, 31.8f), new PointF(71.4f, 31.8f),
                            new PointF(71.4f, 47.8f), new PointF(67.9f, 44.8f),
                            new PointF(64.4f, 47.8f)
                        });
                        g.FillPath(brush, bookmark);
                    }
                }

                Bitmap result = new Bitmap(size, size, PixelFormat.Format32bppArgb);
                using (Graphics g = Graphics.FromImage(result))
                using (ImageAttributes attributes = new ImageAttributes())
                {
                    g.Clear(Color.Transparent);
                    g.CompositingMode = CompositingMode.SourceCopy;
                    g.CompositingQuality = CompositingQuality.HighQuality;
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    attributes.SetWrapMode(WrapMode.TileFlipXY);
                    g.DrawImage(canvas, new Rectangle(0, 0, size, size), 0, 0, work, work, GraphicsUnit.Pixel, attributes);
                }
                return result;
            }
        }

        private static GraphicsPath RoundedSquare()
        {
            float x = BackgroundX, y = BackgroundY, w = BackgroundSize, h = BackgroundSize;
            float d = BackgroundRadius * 2f;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(x, y, d, d, 180f, 90f);
            path.AddArc(x + w - d, y, d, d, 270f, 90f);
            path.AddArc(x + w - d, y + h - d, d, d, 0f, 90f);
            path.AddArc(x, y + h - d, d, d, 90f, 90f);
            path.CloseFigure();
            return path;
        }

        private static void FillBezier(Graphics g, Color color, float[] v, bool close)
        {
            using (GraphicsPath path = new GraphicsPath())
            using (SolidBrush brush = new SolidBrush(color))
            {
                path.AddBezier(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7]);
                path.AddLine(v[6], v[7], v[8], v[9]);
                path.AddBezier(v[8], v[9], v[10], v[11], v[12], v[13], v[14], v[15]);
                if (close) path.CloseFigure();
                g.FillPath(brush, path);
            }
        }

        private static void DrawCurve(Graphics g, Pen pen,
            float x0, float y0, float x1, float y1, float x2, float y2, float x3, float y3)
        {
            using (GraphicsPath path = new GraphicsPath())
            {
                path.AddBezier(x0, y0, x1, y1, x2, y2, x3, y3);
                g.DrawPath(pen, path);
            }
        }

        private static Pen RoundPen(float width)
        {
            Pen pen = new Pen(Ink, width);
            pen.StartCap = LineCap.Round;
            pen.EndCap = LineCap.Round;
            pen.LineJoin = LineJoin.Round;
            return pen;
        }

        private static byte[] ToDib(Bitmap bitmap)
        {
            int width = bitmap.Width, height = bitmap.Height;
            using (MemoryStream ms = new MemoryStream())
            using (BinaryWriter writer = new BinaryWriter(ms))
            {
                writer.Write((uint)40);
                writer.Write(width);
                writer.Write(height * 2);
                writer.Write((ushort)1);
                writer.Write((ushort)32);
                writer.Write((uint)0);
                writer.Write((uint)(width * height * 4));
                writer.Write(0);
                writer.Write(0);
                writer.Write((uint)0);
                writer.Write((uint)0);

                BitmapData data = bitmap.LockBits(new Rectangle(0, 0, width, height),
                    ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                try
                {
                    byte[] row = new byte[width * 4];
                    for (int y = height - 1; y >= 0; y--)
                    {
                        Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, row.Length);
                        writer.Write(row);
                    }
                    int maskStride = ((width + 31) / 32) * 4;
                    byte[] mask = new byte[maskStride];
                    for (int y = height - 1; y >= 0; y--)
                    {
                        Array.Clear(mask, 0, maskStride);
                        Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, row.Length);
                        for (int x = 0; x < width; x++)
                        {
                            if (row[x * 4 + 3] == 0) mask[x / 8] |= (byte)(0x80 >> (x % 8));
                        }
                        writer.Write(mask);
                    }
                }
                finally { bitmap.UnlockBits(data); }
                return ms.ToArray();
            }
        }
    }
}
'@

if (-not ('Quilldove.Tools.IconBuilder' -as [type])) {
    Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Drawing'
}

[Quilldove.Tools.IconBuilder]::Build($Output, $Preview)
