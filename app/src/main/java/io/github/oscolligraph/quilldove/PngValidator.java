package io.github.oscolligraph.quilldove;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.zip.CRC32;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

/**
 * 独立于 Android 解码器的 PNG 结构校验：逐块核对签名、IHDR、CRC、IDAT 压缩流和 IEND。
 * 生成长图后、交给系统保存选择器前调用；校验失败不会暴露半成品文件。
 */
final class PngValidator {
    private static final byte[] SIGNATURE = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    };
    private static final int MAX_CHUNK_BYTES = 16 * 1024 * 1024;

    private PngValidator() {
    }

    static void validate(File file, int expectedWidth, int expectedHeight) throws IOException {
        if (file == null || !file.isFile()) throw new IOException("png missing");
        if (expectedWidth <= 0 || expectedHeight <= 0) throw new IOException("bad expected size");
        final long rowBytes = 1L + expectedWidth * 3L;
        final long expectedInflated = rowBytes * expectedHeight;
        final Inflater inflater = new Inflater();
        try (DataInputStream in = new DataInputStream(
                new BufferedInputStream(new FileInputStream(file), 256 * 1024))) {
            byte[] signature = new byte[SIGNATURE.length];
            in.readFully(signature);
            if (!Arrays.equals(signature, SIGNATURE)) throw new IOException("bad PNG signature");

            byte[] inflated = new byte[64 * 1024];
            long inflatedBytes = 0;
            boolean seenHeader = false;
            boolean seenData = false;
            boolean seenEnd = false;
            int chunkIndex = 0;
            while (!seenEnd) {
                int length = in.readInt();
                if (length < 0 || length > MAX_CHUNK_BYTES) throw new IOException("bad PNG chunk length");
                byte[] typeBytes = new byte[4];
                in.readFully(typeBytes);
                String type = new String(typeBytes, StandardCharsets.US_ASCII);
                if (!isChunkType(type)) throw new IOException("bad PNG chunk type");
                byte[] data = new byte[length];
                in.readFully(data);
                int storedCrc = in.readInt();
                CRC32 crc = new CRC32();
                crc.update(typeBytes);
                crc.update(data);
                if ((int) crc.getValue() != storedCrc) throw new IOException("bad PNG chunk CRC");

                if (chunkIndex == 0) {
                    if (!"IHDR".equals(type) || length != 13) throw new IOException("PNG must start with IHDR");
                    int width = readInt(data, 0);
                    int height = readInt(data, 4);
                    int depth = data[8] & 0xFF;
                    int colorType = data[9] & 0xFF;
                    int compression = data[10] & 0xFF;
                    int filter = data[11] & 0xFF;
                    int interlace = data[12] & 0xFF;
                    if (width != expectedWidth || height != expectedHeight) {
                        throw new IOException("IHDR size mismatch: " + width + "x" + height);
                    }
                    if (depth != 8 || colorType != 2 || compression != 0 || filter != 0 || interlace != 0) {
                        throw new IOException("unexpected PNG format");
                    }
                    seenHeader = true;
                } else if ("IHDR".equals(type)) {
                    throw new IOException("duplicate IHDR");
                }

                if ("IDAT".equals(type)) {
                    if (!seenHeader || inflater.finished()) throw new IOException("misplaced IDAT");
                    seenData = true;
                    inflater.setInput(data);
                    while (!inflater.needsInput() && !inflater.finished()) {
                        int produced;
                        try {
                            produced = inflater.inflate(inflated);
                        } catch (DataFormatException error) {
                            throw new IOException("bad PNG deflate data", error);
                        }
                        if (produced == 0) {
                            if (inflater.needsDictionary() || inflater.needsInput()) break;
                            throw new IOException("PNG deflate stream stalled");
                        }
                        inflatedBytes += produced;
                        if (inflatedBytes > expectedInflated) throw new IOException("PNG pixel data too long");
                    }
                    if (inflater.finished() && inflater.getRemaining() != 0) {
                        throw new IOException("data after PNG deflate stream");
                    }
                } else if ("IEND".equals(type)) {
                    if (length != 0 || !seenHeader || !seenData) throw new IOException("bad IEND");
                    seenEnd = true;
                }
                chunkIndex++;
            }

            while (!inflater.finished()) {
                int produced;
                try {
                    produced = inflater.inflate(inflated);
                } catch (DataFormatException error) {
                    throw new IOException("bad PNG deflate data", error);
                }
                if (produced == 0) {
                    if (inflater.needsInput() || inflater.needsDictionary()) {
                        throw new IOException("incomplete PNG deflate stream");
                    }
                    throw new IOException("PNG deflate stream stalled");
                }
                inflatedBytes += produced;
                if (inflatedBytes > expectedInflated) throw new IOException("PNG pixel data too long");
            }
            if (inflatedBytes != expectedInflated) {
                throw new IOException("PNG scanline size mismatch: " + inflatedBytes + "/" + expectedInflated);
            }
            if (in.read() != -1) throw new IOException("trailing bytes after IEND");
        } finally {
            inflater.end();
        }
    }

    private static boolean isChunkType(String type) {
        if (type.length() != 4) return false;
        for (int i = 0; i < 4; i++) {
            char c = type.charAt(i);
            if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))) return false;
        }
        return true;
    }

    private static int readInt(byte[] data, int offset) {
        return ((data[offset] & 0xFF) << 24)
                | ((data[offset + 1] & 0xFF) << 16)
                | ((data[offset + 2] & 0xFF) << 8)
                | (data[offset + 3] & 0xFF);
    }
}
