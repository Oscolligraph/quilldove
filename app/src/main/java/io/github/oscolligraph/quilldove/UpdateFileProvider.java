package io.github.oscolligraph.quilldove;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/**
 * 只暴露 app 缓存里的那一个待安装 APK，且只在系统安装器临时获得读取授权时可用。
 */
public final class UpdateFileProvider extends ContentProvider {
    static final String AUTHORITY = "io.github.oscolligraph.quilldove.updates";
    static final String APK_NAME = "update.apk";
    private static final String MIME_APK = "application/vnd.android.package-archive";

    static File downloadedApk(android.content.Context context) {
        return new File(new File(context.getCacheDir(), "updates"), "quilldove-update.apk");
    }

    static Uri uriForUpdate(android.content.Context context) {
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(APK_NAME).build();
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri uri) {
        return MIME_APK;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode) || uri == null || !APK_NAME.equals(uri.getLastPathSegment())) {
            throw new SecurityException("更新文件为只读，且只能通过授权访问。");
        }
        android.content.Context ctx = getContext();
        if (ctx == null) {
            throw new FileNotFoundException("没有上下文。");
        }
        File file = downloadedApk(ctx);
        if (!file.isFile()) {
            throw new FileNotFoundException("更新安装包不存在。");
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        android.content.Context ctx = getContext();
        if (ctx == null || uri == null || !APK_NAME.equals(uri.getLastPathSegment())) {
            return null;
        }
        File file = downloadedApk(ctx);
        String[] cols = projection;
        if (cols == null) {
            cols = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        }
        MatrixCursor cursor = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                row[i] = "Quilldove更新.apk";
            } else if (OpenableColumns.SIZE.equals(cols[i])) {
                row[i] = file.length();
            } else {
                row[i] = null;
            }
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
