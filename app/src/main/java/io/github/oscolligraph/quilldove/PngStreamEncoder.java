package io.github.oscolligraph.quilldove;

import android.graphics.Bitmap;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;
import java.util.zip.Deflater;
import java.util.zip.DeflaterOutputStream;

/**
 * 把一张 1080 × N 的长图按行流式编码为单个 PNG，不把整张长图放进内存。
 *
 * 每个切片在 IO 线程写入同一个 zlib 流。IDAT 块攒满缓冲就落盘，结束时再写
 * IEND，所以即使文档达到高度上限，也只需要一个切片的位图和少量 Zip 缓冲。
 */
final class PngStreamEncoder {
    interface CancelCheck {
        boolean isCancelled();
    }

    static final class CancelledException extends IOException {
        CancelledException() {
            super("cancelled");
        }
    }

    private static final byte[] SIGNATURE = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    };

    private final OutputStream rawOut;
    private final Deflater deflater;
    private final DeflaterOutputStream compressedOut;
    private final IdatOutputStream idatOut;
    private final int width;
    private final int height;
    private final CancelCheck cancel;
    private int rowsWritten;
    private boolean closed;

    PngStreamEncoder(File file, int width, int height, CancelCheck cancel) throws IOException {
        if (width <= 0 || height <= 0) throw new IllegalArgumentException("bad png size");
        this.width = width;
        this.height = height;
        this.cancel = cancel;
        this.rawOut = new BufferedOutputStream(new FileOutputStream(file), 256 * 1024);
        try {
            rawOut.write(SIGNATURE);
            byte[] header = new byte[13];
            putInt(header, 0, width);
            putInt(header, 4, height);
            header[8] = 8;   // bit depth
            header[9] = 2;   // colour type: truecolour (opaque RGB)
            header[10] = 0;  // deflate
            header[11] = 0;  // adaptive PNG filtering
            header[12] = 0;  // no interlace
            writeChunk(rawOut, "IHDR", header, header.length);
            idatOut = new IdatOutputStream(rawOut);
            deflater = new Deflater(Deflater.DEFAULT_COMPRESSION);
            compressedOut = new DeflaterOutputStream(idatOut, deflater, 64 * 1024);
        } catch (IOException error) {
            try { rawOut.close(); } catch (IOException ignored) { }
            throw error;
        }
    }

    synchronized void writeBitmap(Bitmap bitmap) throws IOException {
        if (closed) throw new IOException("png encoder closed");
        if (bitmap == null || bitmap.getWidth() != width) {
            throw new IOException("bad tile width");
        }
        final int rows = bitmap.getHeight();
        if (rows <= 0 || rowsWritten + rows > height) {
            throw new IOException("bad tile height");
        }
        final int[] pixels = new int[width * rows];
        bitmap.getPixels(pixels, 0, width, 0, 0, width, rows);
        final byte[] line = new byte[1 + width * 3];
        int base = 0;
        for (int y = 0; y < rows; y++) {
            if (cancel.isCancelled()) throw new CancelledException();
            line[0] = 0; // PNG filter: None
            int at = 1;
            for (int x = 0; x < width; x++) {
                int color = pixels[base + x];
                line[at++] = (byte) (color >>> 16); // R
                line[at++] = (byte) (color >>> 8);  // G
                line[at++] = (byte) color;          // B
            }
            base += width;
            compressedOut.write(line);
        }
        rowsWritten += rows;
    }

    synchronized void finish() throws IOException {
        if (closed) throw new IOException("png encoder closed");
        if (rowsWritten != height) throw new IOException("png rows mismatch: " + rowsWritten + "/" + height);
        compressedOut.finish();
        compressedOut.flush();
        idatOut.emitPending();
        writeChunk(rawOut, "IEND", new byte[0], 0);
        rawOut.flush();
    }

    synchronized void close() {
        if (closed) return;
        closed = true;
        try { compressedOut.close(); } catch (IOException ignored) { }
        try { deflater.end(); } catch (Exception ignored) { }
        try { rawOut.close(); } catch (IOException ignored) { }
    }

    synchronized void abortQuietly() {
        if (closed) return;
        closed = true;
        try { compressedOut.close(); } catch (Exception ignored) { }
        try { deflater.end(); } catch (Exception ignored) { }
        try { rawOut.close(); } catch (Exception ignored) { }
    }

    private static void putInt(byte[] data, int offset, int value) {
        data[offset] = (byte) (value >>> 24);
        data[offset + 1] = (byte) (value >>> 16);
        data[offset + 2] = (byte) (value >>> 8);
        data[offset + 3] = (byte) value;
    }

    private static void writeInt(OutputStream out, int value) throws IOException {
        out.write((value >>> 24) & 0xFF);
        out.write((value >>> 16) & 0xFF);
        out.write((value >>> 8) & 0xFF);
        out.write(value & 0xFF);
    }

    private static void writeChunk(OutputStream out, String type, byte[] data, int length) throws IOException {
        writeInt(out, length);
        byte[] typeBytes = type.getBytes(StandardCharsets.US_ASCII);
        out.write(typeBytes);
        if (length > 0) out.write(data, 0, length);
        CRC32 crc = new CRC32();
        crc.update(typeBytes);
        if (length > 0) crc.update(data, 0, length);
        writeInt(out, (int) crc.getValue());
    }

    private static final class IdatOutputStream extends OutputStream {
        private final OutputStream target;
        private final byte[] buffer = new byte[64 * 1024];
        private int count;

        IdatOutputStream(OutputStream target) {
            this.target = target;
        }

        @Override
        public void write(int b) throws IOException {
            if (count == buffer.length) emitPending();
            buffer[count++] = (byte) b;
        }

        @Override
        public void write(byte[] data, int offset, int length) throws IOException {
            while (length > 0) {
                if (count == buffer.length) emitPending();
                int take = Math.min(length, buffer.length - count);
                System.arraycopy(data, offset, buffer, count, take);
                offset += take;
                length -= take;
                count += take;
            }
        }

        void emitPending() throws IOException {
            if (count == 0) return;
            writeChunk(target, "IDAT", buffer, count);
            count = 0;
        }

        @Override
        public void flush() throws IOException {
            // Keep IDAT buffering under our control: flushing every PNG row
            // would create tens of thousands of tiny chunks.
        }

        @Override
        public void close() throws IOException {
            emitPending();
        }
    }
}
