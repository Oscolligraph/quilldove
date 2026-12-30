package io.github.oscolligraph.quilldove;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.text.TextUtils;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Quilldove的本地数据层：不联网，只读写用户通过系统文件选择器授权的文档与文件夹。
 * 所有修改文档的方法都要求对应 URI 已经通过 SAF 获得持久写权限。
 */
final class AppStore {
    private static final String DEFAULT_ACCENT = "#B54832";
    private static final String LANGUAGE_ZH_CN = "zh-CN";
    private static final String LANGUAGE_EN = "en";
    private static final String KEY_FOLDERS = "folders";
    private static final String KEY_RECENTS = "recents";
    private static final String KEY_SETTINGS = "settings";
    static final int MAX_ASSET_BYTES = 12582912;
    static final int MAX_DOC_BYTES = 8388608;
    private static final int MAX_DOCS_PER_FOLDER = 1500;
    private static final int MAX_ENTRIES_PER_SCAN = 20000;
    private static final int MAX_RECENTS = 20;
    private static final int MAX_DEPTH = 24;
    static final int MAX_PROFILE_NICKNAME_CHARS = 24;
    static final int MAX_PROFILE_AVATAR_CHARS = 300 * 1024;
    private static final String PREFS = "quilldove_store";
    private static final String[] DOC_COLS = {"document_id", "_display_name", "mime_type", "_size", "last_modified"};
    private static final String[] META_COLS = {"_display_name", "_size", "last_modified", "mime_type"};
    private static final String[] CHILD_COLS = {"document_id", "_display_name"};
    private final Context context;
    private final SharedPreferences prefs;
    private final ContentResolver resolver;

    AppStore(Context context) {
        this.context = context.getApplicationContext();
        this.resolver = this.context.getContentResolver();
        this.prefs = this.context.getSharedPreferences(PREFS, 0);
    }

    static final class Folder {
        int count;
        String id;
        String name;
        Uri uri;
        boolean writable;
    }

    static final class DocEntry {
        long modified;
        String name;
        String parentDir;
        String relativePath;
        long size;
    }

    static final class FolderScan {
        List<DocEntry> docs;
        Folder folder;
    }

    static final class DocumentData {
        String folderId;
        String folderName;
        String fragment;
        String key;
        String markdown;
        long modified;
        String name;
        String pathLabel;
        String relativePath;
        long size;
        String source;
        String title;
        String uriString;
        boolean writable;

        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("title", orEmpty(this.title));
                o.put("name", orEmpty(this.name));
                o.put("markdown", orEmpty(this.markdown));
                o.put("folderId", this.folderId == null ? JSONObject.NULL : this.folderId);
                o.put("folderName", orEmpty(this.folderName));
                o.put("relativePath", this.relativePath == null ? JSONObject.NULL : this.relativePath);
                o.put("pathLabel", orEmpty(this.pathLabel));
                o.put("source", orEmpty(this.source));
                o.put("key", this.key == null ? JSONObject.NULL : this.key);
                o.put("uriString", orEmpty(this.uriString));
                o.put("fragment", orEmpty(this.fragment));
                o.put("size", this.size);
                o.put("modified", this.modified);
                o.put("writable", this.writable);
            } catch (Exception ignored) {
            }
            return o;
        }
    }

    private static final class Meta {
        String name;
        String mime;
        long size = -1L;
        long modified = 0L;
    }

    private static final class Match {
        Folder folder;
        String relativePath;
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }

    private static int clampInt(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private String appVersion() {
        try {
            String v = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName;
            return TextUtils.isEmpty(v) ? "2.0.0" : v;
        } catch (Exception e) {
            return "2.0.0";
        }
    }

    // ------------------------------------------------------------------ settings

    /**
     * Local profile: an optional display nickname and a localStorage-only raster avatar.
     * Unknown/missing fields fall back to the defaults so older settings JSON keeps loading.
     */
    private static JSONObject sanitizeProfile(JSONObject input) {
        JSONObject out = new JSONObject();
        String nickname = "";
        String avatar = "";
        JSONObject src = input == null ? new JSONObject() : input;
        Object rawNickname = src.opt("nickname");
        if (rawNickname instanceof String) {
            String trimmed = ((String) rawNickname).trim();
            int count = Math.min(MAX_PROFILE_NICKNAME_CHARS, trimmed.codePointCount(0, trimmed.length()));
            nickname = trimmed.substring(0, trimmed.offsetByCodePoints(0, count));
        }
        Object rawAvatar = src.opt("avatarDataUrl");
        if (rawAvatar instanceof String) {
            String candidate = ((String) rawAvatar).trim();
            if (candidate.length() <= MAX_PROFILE_AVATAR_CHARS && isAllowedAvatarDataUrl(candidate)) {
                avatar = candidate;
            }
        }
        try {
            out.put("nickname", nickname);
            out.put("avatarDataUrl", avatar);
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Only canvas-exported raster avatars (JPEG/PNG data URLs) are ever persisted. */
    private static boolean isAllowedAvatarDataUrl(String value) {
        String payload;
        if (value.startsWith("data:image/jpeg;base64,")) {
            payload = value.substring("data:image/jpeg;base64,".length());
        } else if (value.startsWith("data:image/png;base64,")) {
            payload = value.substring("data:image/png;base64,".length());
        } else {
            return false;
        }
        if (payload.isEmpty()) {
            return false;
        }
        int dataChars = 0;
        int padding = 0;
        for (int i = 0; i < payload.length(); i++) {
            char c = payload.charAt(i);
            if (c == '=') {
                padding++;
                if (padding > 2) {
                    return false;
                }
                continue;
            }
            if (padding > 0) {
                return false;
            }
            boolean ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '+' || c == '/';
            if (!ok) {
                return false;
            }
            dataChars++;
        }
        return dataChars > 0;
    }

    private JSONObject sanitizeSettings(JSONObject input) {
        JSONObject out = new JSONObject();
        JSONObject src = input == null ? new JSONObject() : input;
        String language = normalizeLanguage(src.optString("language", LANGUAGE_ZH_CN));
        String theme = src.optString("theme", "system");
        if (!"light".equals(theme) && !"dark".equals(theme) && !"system".equals(theme)) {
            theme = "system";
        }
        String accent = normalizeHex(src.optString("accent", DEFAULT_ACCENT));
        if (accent == null) {
            accent = DEFAULT_ACCENT;
        }
        int fontSize = clampInt(src.optInt("fontSize", 17), 14, 24);
        String fontFamily = "sans".equals(src.optString("fontFamily", "serif")) ? "sans" : "serif";
        try {
            out.put("language", language);
            out.put("theme", theme);
            out.put("accent", accent);
            out.put("fontSize", fontSize);
            out.put("fontFamily", fontFamily);
            out.put("profile", sanitizeProfile(src.optJSONObject("profile")));
        } catch (Exception ignored) {
        }
        return out;
    }

    /**
     * The only supported UI languages are Simplified Chinese (the default) and English.
     * Accept the same language tags as the web layer so stored settings and export
     * payloads normalize identically; any unknown or missing value falls back to Chinese.
     */
    static String normalizeLanguage(String language) {
        if (language == null) return LANGUAGE_ZH_CN;
        String value = language.trim().toLowerCase(java.util.Locale.ROOT).replace('_', '-');
        if (value.equals(LANGUAGE_EN) || value.startsWith(LANGUAGE_EN + "-")) return LANGUAGE_EN;
        if (value.equals("zh") || value.startsWith("zh-")) return LANGUAGE_ZH_CN;
        return LANGUAGE_ZH_CN;
    }

    synchronized String getLanguage() {
        return normalizeLanguage(getSettings().optString("language", LANGUAGE_ZH_CN));
    }

    static String normalizeHex(String s) {
        if (s == null) {
            return null;
        }
        String v = s.trim();
        if (!v.startsWith("#")) {
            v = "#" + v;
        }
        if (v.matches("(?i)#[0-9a-f]{3}")) {
            v = "#" + v.charAt(1) + v.charAt(1) + v.charAt(2) + v.charAt(2) + v.charAt(3) + v.charAt(3);
        }
        if (v.matches("(?i)#[0-9a-f]{6}")) {
            return v.toUpperCase(Locale.ROOT);
        }
        return null;
    }

    private JSONObject settingsLocked() {
        JSONObject raw = null;
        try {
            String s = this.prefs.getString(KEY_SETTINGS, null);
            if (s != null) {
                raw = new JSONObject(s);
            }
        } catch (Exception ignored) {
        }
        return sanitizeSettings(raw);
    }

    synchronized JSONObject getSettings() {
        return settingsLocked();
    }

    synchronized void saveSettings(JSONObject value) {
        this.prefs.edit().putString(KEY_SETTINGS, sanitizeSettings(value).toString()).apply();
    }

    // ------------------------------------------------------------------ permissions

    private boolean isReadableUri(Uri uri) {
        if (uri == null) {
            return false;
        }
        try {
            for (UriPermission p : this.resolver.getPersistedUriPermissions()) {
                if (p.isReadPermission() && uri.equals(p.getUri())) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private boolean hasWriteUri(Uri uri) {
        if (uri == null) {
            return false;
        }
        try {
            for (UriPermission p : this.resolver.getPersistedUriPermissions()) {
                if (p.isWritePermission() && uri.equals(p.getUri())) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    /** 尝试持久化系统授予的读/写权限，返回最终已持久化的权限位（READ=1, WRITE=2）。 */
    private int persistGrant(Uri uri, int grantedFlags) {
        int want = grantedFlags & 3;
        if (want == 0) {
            want = 1;
        }
        try {
            this.resolver.takePersistableUriPermission(uri, want);
        } catch (Exception ignored) {
            if ((want & 2) != 0) {
                try {
                    this.resolver.takePersistableUriPermission(uri, 1);
                } catch (Exception ignored2) {
                }
            }
        }
        int got = 0;
        if (isReadableUri(uri)) {
            got |= 1;
        }
        if (hasWriteUri(uri)) {
            got |= 2;
        }
        return got;
    }

    // ------------------------------------------------------------------ folders

    private JSONArray foldersLocked() {
        try {
            return new JSONArray(this.prefs.getString(KEY_FOLDERS, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private void saveFoldersLocked(JSONArray folders) {
        this.prefs.edit().putString(KEY_FOLDERS, folders.toString()).apply();
    }

    private Folder folderFromJson(JSONObject o) {
        Folder f = new Folder();
        f.id = o.optString("id", "");
        f.name = o.optString("name", AppText.t(this, "文件夹"));
        f.count = o.optInt("count", 0);
        try {
            f.uri = Uri.parse(o.optString("uri", ""));
        } catch (Exception e) {
            f.uri = null;
        }
        return f;
    }

    private Folder findFolder(JSONArray folders, String id) {
        if (id == null) {
            return null;
        }
        for (int i = 0; i < folders.length(); i++) {
            JSONObject o = folders.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) {
                return folderFromJson(o);
            }
        }
        return null;
    }

    private Folder folderWithPermission(Folder f) {
        if (f != null) {
            f.writable = hasWriteUri(f.uri);
        }
        return f;
    }

    private synchronized Folder getFolderLocked(String id) {
        return folderWithPermission(findFolder(foldersLocked(), id));
    }

    private JSONArray foldersPublicLocked() {
        JSONArray out = new JSONArray();
        JSONArray folders = foldersLocked();
        for (int i = 0; i < folders.length(); i++) {
            JSONObject o = folders.optJSONObject(i);
            if (o != null) {
                Folder f = folderWithPermission(folderFromJson(o));
                out.put(folderPublicJson(f));
            }
        }
        return out;
    }

    synchronized Folder addFolder(Uri uri, int grantedFlags) throws IOException {
        if (uri == null) {
            throw new IOException(AppText.t(this, "未选择文件夹。"));
        }
        int take = grantedFlags & 3;
        if (take == 0) {
            take = 1;
        }
        int got = persistGrant(uri, take);
        if ((got & 1) == 0) {
            throw new IOException(AppText.t(this, "无法保存对这个文件夹的访问权限，请重新选择。"));
        }
        String name = queryTreeName(uri);
        JSONArray folders = foldersLocked();
        String uriString = uri.toString();
        for (int i = 0; i < folders.length(); i++) {
            JSONObject o = folders.optJSONObject(i);
            if (o != null && uriString.equals(o.optString("uri"))) {
                try {
                    o.put("name", name);
                    folders.put(i, o);
                    saveFoldersLocked(folders);
                } catch (Exception ignored) {
                }
                return folderWithPermission(folderFromJson(o));
            }
        }
        String id;
        do {
            id = "f" + Long.toString(System.currentTimeMillis(), 36) + Integer.toString((int) (Math.random() * 46656.0d), 36);
        } while (findFolder(folders, id) != null);
        JSONObject o = new JSONObject();
        try {
            o.put("id", id);
            o.put("name", name);
            o.put("uri", uriString);
            o.put("count", 0);
        } catch (Exception ignored) {
        }
        folders.put(o);
        saveFoldersLocked(folders);
        return folderWithPermission(folderFromJson(o));
    }

    private String queryTreeName(Uri treeUri) {
        String name = null;
        try {
            Cursor c = this.resolver.query(DocumentsContract.buildDocumentUriUsingTree(treeUri, DocumentsContract.getTreeDocumentId(treeUri)), META_COLS, null, null, null);
            try {
                if (c != null && c.moveToFirst()) {
                    name = getStringOrNull(c, c.getColumnIndex("_display_name"));
                }
            } finally {
                if (c != null) {
                    c.close();
                }
            }
        } catch (Exception ignored) {
        }
        if (TextUtils.isEmpty(name)) {
            String seg = treeUri.getLastPathSegment();
            if (seg != null) {
                int colon = seg.indexOf(':');
                if (colon >= 0) {
                    seg = seg.substring(colon + 1);
                }
                int slash = seg.lastIndexOf('/');
                if (slash >= 0) {
                    seg = seg.substring(slash + 1);
                }
                name = seg;
            }
        }
        return TextUtils.isEmpty(name) ? AppText.t(this, "已选文件夹") : name;
    }

    private void updateFolderCountLocked(String folderId, int count) {
        JSONArray folders = foldersLocked();
        for (int i = 0; i < folders.length(); i++) {
            JSONObject o = folders.optJSONObject(i);
            if (o != null && folderId.equals(o.optString("id"))) {
                try {
                    o.put("count", count);
                    folders.put(i, o);
                    saveFoldersLocked(folders);
                } catch (Exception ignored) {
                }
                return;
            }
        }
    }

    static boolean isMarkdownName(String name) {
        if (name == null) {
            return false;
        }
        String n = name.toLowerCase(Locale.ROOT);
        return n.endsWith(".md") || n.endsWith(".markdown") || n.endsWith(".mdown") || n.endsWith(".mkd");
    }

    static String stripExtension(String name) {
        if (name == null) {
            return "";
        }
        int i = name.lastIndexOf(46);
        return i > 0 ? name.substring(0, i) : name;
    }

    static String parentDir(String path) {
        if (path == null) {
            return "";
        }
        int i = path.lastIndexOf(47);
        return i < 0 ? "" : path.substring(0, i);
    }

    static String lastSegment(String path) {
        if (path == null) {
            return "";
        }
        int i = path.lastIndexOf(47);
        return i < 0 ? path : path.substring(i + 1);
    }

    String normalizeRelPath(String path) throws IOException {
        if (path == null) {
            throw new IOException(AppText.t(this, "无效的文件路径。"));
        }
        String p = path.replace('\\', '/');
        while (p.startsWith("/")) {
            p = p.substring(1);
        }
        if (p.endsWith("/")) {
            p = p.substring(0, p.length() - 1);
        }
        if (p.isEmpty()) {
            throw new IOException(AppText.t(this, "无效的文件路径。"));
        }
        StringBuilder sb = new StringBuilder();
        for (String part : p.split("/", -1)) {
            if (part.isEmpty() || ".".equals(part) || "..".equals(part) || part.indexOf(0) >= 0) {
                throw new IOException(AppText.t(this, "无效的文件路径。"));
            }
            if (sb.length() > 0) {
                sb.append('/');
            }
            sb.append(part);
        }
        return sb.toString();
    }

    private void walkTree(Uri treeUri, String parentDocumentId, String parentPrefix, int depth, List<DocEntry> out, int[] counter) throws IOException {
        if (depth > MAX_DEPTH) {
            return;
        }
        Cursor c = null;
        try {
            c = this.resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocumentId), DOC_COLS, null, null, null);
            if (c == null) {
                return;
            }
            while (c.moveToNext()) {
                if (++counter[0] > MAX_ENTRIES_PER_SCAN) {
                    throw new IOException(AppText.t(this, "这个文件夹里的内容太多，无法完整读取。"));
                }
                String id = getStringOrNull(c, 0);
                String name = getStringOrNull(c, 1);
                String mime = getStringOrNull(c, 2);
                long size = c.isNull(3) ? 0L : c.getLong(3);
                long modified = c.isNull(4) ? 0L : c.getLong(4);
                if (TextUtils.isEmpty(id) || TextUtils.isEmpty(name) || name.contains("/") || name.contains("\\")) {
                    continue;
                }
                String rel = parentPrefix.isEmpty() ? name : parentPrefix + "/" + name;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    walkTree(treeUri, id, rel, depth + 1, out, counter);
                } else if (isMarkdownName(name)) {
                    if (out.size() >= MAX_DOCS_PER_FOLDER) {
                        throw new IOException(AppText.t(this, "这个文件夹里的 Markdown 文档太多，无法完整读取。"));
                    }
                    DocEntry d = new DocEntry();
                    d.name = name;
                    d.relativePath = rel;
                    d.parentDir = parentPrefix;
                    d.size = size;
                    d.modified = modified;
                    out.add(d);
                }
            }
        } catch (IOException e) {
            throw e;
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有读取这个文件夹的权限，请重新添加文件夹。"));
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "无法读取这个文件夹。"));
        } finally {
            if (c != null) {
                try {
                    c.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    synchronized FolderScan scanFolder(String folderId) throws IOException {
        Folder folder = getFolderLocked(folderId);
        if (folder == null || folder.uri == null) {
            throw new IOException(AppText.t(this, "文件夹已不在书架中。"));
        }
        try {
            String rootId = DocumentsContract.getTreeDocumentId(folder.uri);
            List<DocEntry> docs = new ArrayList<>();
            walkTree(folder.uri, rootId, "", 0, docs, new int[]{0});
            Collections.sort(docs, new Comparator<DocEntry>() {
                @Override
                public int compare(DocEntry a, DocEntry b) {
                    return a.relativePath.compareToIgnoreCase(b.relativePath);
                }
            });
            updateFolderCountLocked(folderId, docs.size());
            folder.count = docs.size();
            FolderScan scan = new FolderScan();
            scan.folder = folder;
            scan.docs = docs;
            return scan;
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "无法读取这个文件夹。"));
        }
    }

    static JSONArray docEntriesJson(List<DocEntry> list) {
        JSONArray out = new JSONArray();
        for (DocEntry d : list) {
            JSONObject o = new JSONObject();
            try {
                o.put("title", stripExtension(d.name));
                o.put("name", d.name);
                o.put("relativePath", d.relativePath);
                o.put("dir", orEmpty(d.parentDir));
                o.put("size", d.size);
                o.put("modified", d.modified);
            } catch (Exception ignored) {
            }
            out.put(o);
        }
        return out;
    }

    static JSONObject folderPublicJson(Folder folder) {
        JSONObject o = new JSONObject();
        try {
            o.put("id", folder.id);
            o.put("name", folder.name);
            o.put("count", folder.count);
            o.put("writable", folder.writable);
        } catch (Exception ignored) {
        }
        return o;
    }

    // ------------------------------------------------------------------ document ids / reads

    private static String getStringOrNull(Cursor c, int index) {
        if (index < 0 || c.isNull(index)) {
            return null;
        }
        return c.getString(index);
    }

    private Meta queryMeta(Uri uri) throws IOException {
        Cursor c = null;
        try {
            c = this.resolver.query(uri, META_COLS, null, null, null);
            if (c != null && c.moveToFirst()) {
                Meta m = new Meta();
                m.name = getStringOrNull(c, c.getColumnIndex("_display_name"));
                int sizeCol = c.getColumnIndex("_size");
                m.size = (sizeCol < 0 || c.isNull(sizeCol)) ? -1L : c.getLong(sizeCol);
                int modifiedCol = c.getColumnIndex("last_modified");
                m.modified = (modifiedCol < 0 || c.isNull(modifiedCol)) ? 0L : c.getLong(modifiedCol);
                m.mime = getStringOrNull(c, c.getColumnIndex("mime_type"));
                return m;
            }
            throw new IOException(AppText.t(this, "无法读取这个文件。"));
        } catch (IOException e) {
            throw e;
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有读取这个文件的权限，请重新选择文件或文件夹。"));
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "无法读取这个文件。"));
        } finally {
            if (c != null) {
                try {
                    c.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private String findChildId(Uri treeUri, String parentId, String name) throws IOException {
        Cursor c = null;
        try {
            c = this.resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId), CHILD_COLS, null, null, null);
            if (c == null) {
                return null;
            }
            while (c.moveToNext()) {
                if (name.equals(c.getString(1))) {
                    return c.getString(0);
                }
            }
            return null;
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有读取这个文件夹的权限，请重新添加文件夹。"));
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "读取文件夹时出错。"));
        } finally {
            if (c != null) {
                try {
                    c.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private String resolveDocId(Folder folder, String relativePath) throws IOException {
        String rel = normalizeRelPath(relativePath);
        try {
            String id = DocumentsContract.getTreeDocumentId(folder.uri);
            for (String part : rel.split("/")) {
                id = findChildId(folder.uri, id, part);
                if (id == null) {
                    throw new IOException(AppText.t(this, "找不到这个文件，它可能已被移动或重命名。"));
                }
            }
            return id;
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "无法读取这个文件夹。"));
        }
    }

    private Uri resolveDocUri(Folder folder, String relativePath) throws IOException {
        return DocumentsContract.buildDocumentUriUsingTree(folder.uri, resolveDocId(folder, relativePath));
    }

    synchronized Uri resolveTreeAssetUri(String folderId, String relativePath) throws IOException {
        Folder folder = getFolderLocked(folderId);
        if (folder == null || folder.uri == null) {
            throw new IOException(AppText.t(this, "文件夹已不在书架中。"));
        }
        return resolveDocUri(folder, relativePath);
    }

    private static final class SizeLimitException extends IOException {
        SizeLimitException(String message) {
            super(message);
        }
    }

    private byte[] readLimited(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.min(Math.max(limit, 1024), 262144));
        byte[] buf = new byte[65536];
        int total = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
            total += n;
            if (total > limit) {
                throw new SizeLimitException(AppText.format(this, "文件超过 {0} MB，手机上暂时无法处理。", limit / 1048576));
            }
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    private byte[] readUriBytes(Uri uri, Meta meta, int limit) throws IOException {
        if (meta != null && meta.size > limit) {
            throw new IOException(AppText.format(this, "文件超过 {0} MB，手机上暂时无法打开。", limit / 1048576));
        }
        try {
            InputStream in = this.resolver.openInputStream(uri);
            if (in == null) {
                throw new IOException(AppText.t(this, "无法打开这个文件。"));
            }
            try {
                return readLimited(in, limit);
            } finally {
                try {
                    in.close();
                } catch (Exception ignored) {
                }
            }
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有读取这个文件的权限，请重新选择文件或文件夹。"));
        } catch (SizeLimitException e) {
            throw e;
        } catch (IOException e) {
            throw new IOException(AppText.t(this, "读取文件失败，请重试。"));
        }
    }

    static String decodeText(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            return "";
        }
        if (bytes.length >= 4 && (bytes[0] & 255) == 255 && (bytes[1] & 255) == 254 && bytes[2] == 0 && bytes[3] == 0) {
            try {
                return new String(bytes, 4, bytes.length - 4, Charset.forName("UTF-32LE"));
            } catch (Exception ignored) {
            }
        }
        if (bytes.length >= 2 && (bytes[0] & 255) == 255 && (bytes[1] & 255) == 254) {
            return new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE);
        }
        int offset = (bytes.length >= 3 && (bytes[0] & 255) == 239 && (bytes[1] & 255) == 187 && (bytes[2] & 255) == 191) ? 3 : 0;
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes, offset, bytes.length - offset)).toString();
        } catch (CharacterCodingException e) {
            try {
                return Charset.forName("GB18030").newDecoder()
                        .onMalformedInput(CodingErrorAction.REPORT)
                        .onUnmappableCharacter(CodingErrorAction.REPORT)
                        .decode(ByteBuffer.wrap(bytes)).toString();
            } catch (Exception e2) {
                return new String(bytes, offset, bytes.length - offset, StandardCharsets.UTF_8);
            }
        }
    }

    private static String guessMime(String name) {
        String ext = "";
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf(46);
        if (dot >= 0) {
            ext = lower.substring(dot + 1);
        }
        if ("jpg".equals(ext) || "jpeg".equals(ext)) return "image/jpeg";
        if ("png".equals(ext)) return "image/png";
        if ("gif".equals(ext)) return "image/gif";
        if ("webp".equals(ext)) return "image/webp";
        if ("svg".equals(ext)) return "image/svg+xml";
        if ("bmp".equals(ext)) return "image/bmp";
        if ("ico".equals(ext)) return "image/x-icon";
        if ("avif".equals(ext)) return "image/avif";
        if ("apng".equals(ext)) return "image/apng";
        if ("tif".equals(ext) || "tiff".equals(ext)) return "image/tiff";
        try {
            String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            return m != null ? m : "application/octet-stream";
        } catch (Exception e) {
            return "application/octet-stream";
        }
    }

    static boolean isImageName(String name) {
        if (name == null) {
            return false;
        }
        String n = name.toLowerCase(Locale.ROOT);
        return n.endsWith(".jpg") || n.endsWith(".jpeg") || n.endsWith(".png") || n.endsWith(".gif")
                || n.endsWith(".webp") || n.endsWith(".svg") || n.endsWith(".bmp") || n.endsWith(".ico")
                || n.endsWith(".avif") || n.endsWith(".apng") || n.endsWith(".tif") || n.endsWith(".tiff");
    }

    synchronized String loadTreeAssetData(String folderId, String relativePath) {
        try {
            if (!isImageName(relativePath)) {
                return "";
            }
            Folder folder = getFolderLocked(folderId);
            if (folder == null) {
                return "";
            }
            Uri uri = resolveDocUri(folder, relativePath);
            Meta meta = queryMeta(uri);
            if (meta.size > MAX_ASSET_BYTES) {
                return "";
            }
            byte[] bytes = readUriBytes(uri, meta, MAX_ASSET_BYTES);
            String mime = meta.mime;
            if (TextUtils.isEmpty(mime) || "application/octet-stream".equals(mime)) {
                mime = guessMime(!TextUtils.isEmpty(meta.name) ? meta.name : relativePath);
            }
            return "data:" + mime + ";base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    // ------------------------------------------------------------------ document builders

    private Match matchFolderUri(Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme()) || TextUtils.isEmpty(uri.getAuthority())) {
            return null;
        }
        try {
            if (!DocumentsContract.isDocumentUri(this.context, uri)) {
                return null;
            }
            String docId = DocumentsContract.getDocumentId(uri);
            JSONArray folders = foldersLocked();
            for (int i = 0; i < folders.length(); i++) {
                JSONObject o = folders.optJSONObject(i);
                if (o == null) {
                    continue;
                }
                Folder f = folderWithPermission(folderFromJson(o));
                if (f.uri != null && uri.getAuthority().equals(f.uri.getAuthority())) {
                    String treeId = DocumentsContract.getTreeDocumentId(f.uri);
                    if (!treeId.endsWith(":") && !treeId.endsWith("/")) {
                        treeId = treeId + "/";
                    }
                    if (docId.startsWith(treeId) && docId.length() > treeId.length()) {
                        Match m = new Match();
                        m.folder = f;
                        try {
                            m.relativePath = normalizeRelPath(docId.substring(treeId.length()));
                        } catch (Exception e) {
                            continue;
                        }
                        return m;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private DocumentData buildLibraryDocument(Folder folder, String relativePath, String fragment) throws IOException {
        String rel = normalizeRelPath(relativePath);
        Uri uri = resolveDocUri(folder, rel);
        Meta meta = queryMeta(uri);
        if ("vnd.android.document/directory".equals(meta.mime)) {
            throw new IOException(AppText.t(this, "这是一个文件夹，不能作为文档打开。"));
        }
        String name = TextUtils.isEmpty(meta.name) ? lastSegment(rel) : meta.name;
        if (meta.size > MAX_DOC_BYTES) {
            throw new IOException(AppText.format(this, "文件超过 {0} MB，手机上暂时无法打开。", 8));
        }
        byte[] bytes = readUriBytes(uri, meta, MAX_DOC_BYTES);
        DocumentData d = new DocumentData();
        d.title = stripExtension(name);
        d.name = name;
        d.markdown = decodeText(bytes);
        d.folderId = folder.id;
        d.folderName = folder.name;
        d.relativePath = rel;
        String parent = parentDir(rel);
        d.pathLabel = folder.name + (parent.isEmpty() ? "" : " / " + parent);
        d.source = "library";
        d.key = "lib|" + folder.id + "|" + rel;
        d.uriString = uri.toString();
        d.fragment = fragment == null ? "" : fragment;
        d.size = meta.size >= 0 ? meta.size : bytes.length;
        d.modified = meta.modified;
        d.writable = folder.writable;
        return d;
    }

    private DocumentData buildFileSchemeDocument(Uri uri, String fragment) throws IOException {
        String path = uri.getPath();
        if (TextUtils.isEmpty(path)) {
            throw new IOException(AppText.t(this, "无效的文件路径。"));
        }
        File file = new File(path);
        if (!file.isFile()) {
            throw new IOException(AppText.t(this, "找不到这个文件。"));
        }
        if (file.length() > MAX_DOC_BYTES) {
            throw new IOException(AppText.format(this, "文件超过 {0} MB，手机上暂时无法打开。", 8));
        }
        FileInputStream in = new FileInputStream(file);
        byte[] bytes;
        try {
            bytes = readLimited(in, MAX_DOC_BYTES);
        } finally {
            try {
                in.close();
            } catch (Exception ignored) {
            }
        }
        DocumentData d = new DocumentData();
        d.title = stripExtension(file.getName());
        d.name = file.getName();
        d.markdown = decodeText(bytes);
        d.pathLabel = AppText.t(this, "单文件");
        d.source = "file";
        d.key = null;
        d.uriString = uri.toString();
        d.fragment = fragment == null ? "" : fragment;
        d.size = file.length();
        d.modified = file.lastModified();
        d.writable = false;
        return d;
    }

    private DocumentData buildUriDocument(Uri uri, boolean persistedRead, boolean persistedWrite, String fragment) throws IOException {
        if (uri == null) {
            throw new IOException(AppText.t(this, "没有选择文件。"));
        }
        if ("file".equals(uri.getScheme())) {
            return buildFileSchemeDocument(uri, fragment);
        }
        Meta meta = queryMeta(uri);
        if ("vnd.android.document/directory".equals(meta.mime)) {
            throw new IOException(AppText.t(this, "这是一个文件夹，不能作为文档打开。"));
        }
        String name = TextUtils.isEmpty(meta.name) ? lastSegment(uri.getLastPathSegment()) : meta.name;
        if (TextUtils.isEmpty(name)) {
            name = AppText.t(this, "未命名文档.md");
        }
        if (meta.size > MAX_DOC_BYTES) {
            throw new IOException(AppText.format(this, "文件超过 {0} MB，手机上暂时无法打开。", 8));
        }
        byte[] bytes = readUriBytes(uri, meta, MAX_DOC_BYTES);
        DocumentData d = new DocumentData();
        d.title = stripExtension(name);
        d.name = name;
        d.markdown = decodeText(bytes);
        d.uriString = uri.toString();
        d.fragment = fragment == null ? "" : fragment;
        d.size = meta.size >= 0 ? meta.size : bytes.length;
        d.modified = meta.modified;
        Match match = matchFolderUri(uri);
        if (match != null) {
            String parent = parentDir(match.relativePath);
            d.folderId = match.folder.id;
            d.folderName = match.folder.name;
            d.relativePath = match.relativePath;
            d.pathLabel = match.folder.name + (parent.isEmpty() ? "" : " / " + parent);
            d.source = "library";
            d.key = "lib|" + match.folder.id + "|" + match.relativePath;
            d.writable = match.folder.writable;
        } else if (persistedRead) {
            d.pathLabel = AppText.t(this, "单文件");
            d.source = "file";
            d.key = "file|" + uri.toString();
            d.writable = persistedWrite;
        } else {
            d.pathLabel = AppText.t(this, "分享导入");
            d.source = "share";
            d.key = null;
            d.writable = false;
        }
        return d;
    }

    synchronized DocumentData openUri(Uri uri, boolean offerPersist, String fragment, int grantedFlags) throws IOException {
        boolean persistedRead = false;
        boolean persistedWrite = false;
        if (uri != null && "content".equals(uri.getScheme())) {
            if (offerPersist) {
                int got = persistGrant(uri, grantedFlags);
                persistedRead = (got & 1) != 0;
                persistedWrite = (got & 2) != 0;
            } else {
                persistedRead = isReadableUri(uri);
                persistedWrite = hasWriteUri(uri);
            }
        }
        DocumentData d = buildUriDocument(uri, persistedRead, persistedWrite, fragment);
        if (d.key != null) {
            recordRecentLocked(d);
        }
        return d;
    }

    synchronized DocumentData loadLibrary(String folderId, String relPath, String fragment) throws IOException {
        Folder folder = getFolderLocked(folderId);
        if (folder == null || folder.uri == null) {
            throw new IOException(AppText.t(this, "文件夹已不在书架中。"));
        }
        DocumentData d = buildLibraryDocument(folder, relPath, fragment);
        recordRecentLocked(d);
        return d;
    }

    // ------------------------------------------------------------------ write / create

    private void writeUri(Uri uri, String markdown) throws IOException {
        byte[] bytes = (markdown == null ? "" : markdown).getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_DOC_BYTES) {
            throw new IOException(AppText.t(this, "保存后的文档超过 8 MB，暂时无法保存。"));
        }
        OutputStream out = null;
        try {
            out = this.resolver.openOutputStream(uri, "wt");
            if (out == null) {
                throw new IOException(AppText.t(this, "无法写入这个文件。"));
            }
            out.write(bytes);
            out.flush();
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有写入这个文件的权限，请另存为新文件，或重新添加文件夹。"));
        } catch (IllegalArgumentException e) {
            throw new IOException(AppText.t(this, "这个位置不支持直接保存，请另存为新文件。"));
        } finally {
            if (out != null) {
                try {
                    out.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    synchronized DocumentData saveDocument(DocumentData current, String markdown) throws IOException {
        if (current == null) {
            throw new IOException(AppText.t(this, "当前没有可以保存的文档。"));
        }
        if ("library".equals(current.source)) {
            Folder folder = getFolderLocked(current.folderId);
            if (folder == null || folder.uri == null) {
                throw new IOException(AppText.t(this, "文件夹已不在书架中，无法保存。"));
            }
            if (!folder.writable) {
                throw new IOException(AppText.t(this, "这个文件夹目前是只读的，请重新添加并允许写入，或另存为新文件。"));
            }
            String rel = current.relativePath;
            if (TextUtils.isEmpty(rel)) {
                throw new IOException(AppText.t(this, "找不到要保存的文件。"));
            }
            Uri uri = resolveDocUri(folder, rel);
            writeUri(uri, markdown);
            DocumentData updated = buildLibraryDocument(folder, rel, current.fragment == null ? "" : current.fragment);
            recordRecentLocked(updated);
            return updated;
        }
        if ("file".equals(current.source)) {
            Uri uri = Uri.parse(orEmpty(current.uriString));
            if (!"file".equals(uri.getScheme()) && !hasWriteUri(uri)) {
                throw new IOException(AppText.t(this, "没有写入这个文件的权限，请另存为新文件。"));
            }
            if ("file".equals(uri.getScheme())) {
                throw new IOException(AppText.t(this, "为了安全，请另存为新文件。"));
            }
            writeUri(uri, markdown);
            DocumentData updated = buildUriDocument(uri, true, true, current.fragment == null ? "" : current.fragment);
            if (updated.key != null) {
                recordRecentLocked(updated);
            }
            return updated;
        }
        throw new IOException(AppText.t(this, "这篇文档来自分享或导入文本，请使用“另存为”。"));
    }

    synchronized DocumentData saveDocumentAs(Uri uri, String markdown, int grantedFlags) throws IOException {
        if (uri == null) {
            throw new IOException(AppText.t(this, "没有选择保存位置。"));
        }
        int got = persistGrant(uri, grantedFlags);
        if ((got & 1) == 0) {
            // 极少数提供方只给一次性写权限：仍然尝试写，但标记为不可再次保存
            writeUri(uri, markdown);
            DocumentData d = buildUriDocument(uri, false, false, "");
            return d;
        }
        writeUri(uri, markdown);
        DocumentData d = buildUriDocument(uri, true, (got & 2) != 0, "");
        if (d.key != null) {
            recordRecentLocked(d);
        }
        return d;
    }

    private String safeDocumentName(String raw) {
        String name = raw == null ? "" : raw.trim();
        name = name.replace('/', '-').replace('\\', '-').replace(':', '-');
        if (name.isEmpty()) {
            name = AppText.t(this, "未命名");
        }
        if (!isMarkdownName(name)) {
            name = name + ".md";
        }
        if (name.length() > 120) {
            String ext = ".md";
            if (name.toLowerCase(Locale.ROOT).endsWith(".markdown")) ext = ".markdown";
            name = name.substring(0, 120 - ext.length()) + ext;
        }
        return name;
    }

    private String childName(Uri treeUri, String parentId, String displayName) {
        Cursor c = null;
        try {
            c = this.resolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId), CHILD_COLS, null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (displayName.equals(c.getString(1))) {
                        return displayName;
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) {
                try {
                    c.close();
                } catch (Exception ignored) {
                }
            }
        }
        return null;
    }

    synchronized DocumentData createInFolder(String folderId, String name, String markdown) throws IOException {
        Folder folder = getFolderLocked(folderId);
        if (folder == null || folder.uri == null) {
            throw new IOException(AppText.t(this, "文件夹已不在书架中。"));
        }
        if (!folder.writable) {
            throw new IOException(AppText.t(this, "这个文件夹目前是只读的，请重新添加并允许写入。"));
        }
        String base = safeDocumentName(name);
        String stem = stripExtension(base);
        String ext = base.substring(stem.length());
        String candidate = base;
        String rootId = DocumentsContract.getTreeDocumentId(folder.uri);
        for (int i = 2; i < 1000; i++) {
            if (childName(folder.uri, rootId, candidate) == null) {
                break;
            }
            candidate = stem + " (" + i + ")" + ext;
        }
        Uri parentDoc = DocumentsContract.buildDocumentUriUsingTree(folder.uri, rootId);
        Uri created;
        try {
            created = DocumentsContract.createDocument(this.resolver, parentDoc, "text/markdown", candidate);
        } catch (SecurityException e) {
            throw new IOException(AppText.t(this, "没有在这个文件夹里新建文档的权限，请重新添加并允许写入。"));
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "无法在这个文件夹里新建文档。"));
        }
        if (created == null) {
            throw new IOException(AppText.t(this, "无法在这个文件夹里新建文档。"));
        }
        Uri docUri = DocumentsContract.buildDocumentUriUsingTree(folder.uri, DocumentsContract.getDocumentId(created));
        writeUri(docUri, markdown);
        Meta meta = queryMeta(docUri);
        String actualName = TextUtils.isEmpty(meta.name) ? candidate : meta.name;
        DocumentData d = buildLibraryDocument(folder, actualName, "");
        recordRecentLocked(d);
        return d;
    }

    // ------------------------------------------------------------------ recents / bootstrap

    private JSONArray recentsLocked() {
        try {
            return new JSONArray(this.prefs.getString(KEY_RECENTS, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private void saveRecentsLocked(JSONArray recents) {
        this.prefs.edit().putString(KEY_RECENTS, recents.toString()).apply();
    }

    private void recordRecentLocked(DocumentData d) {
        if (d == null || d.key == null) {
            return;
        }
        try {
            JSONObject o = new JSONObject();
            o.put("key", d.key);
            o.put("title", orEmpty(d.title));
            o.put("name", orEmpty(d.name));
            o.put("source", orEmpty(d.source));
            o.put("folderId", d.folderId == null ? JSONObject.NULL : d.folderId);
            o.put("folderName", orEmpty(d.folderName));
            o.put("relativePath", d.relativePath == null ? JSONObject.NULL : d.relativePath);
            o.put("pathLabel", orEmpty(d.pathLabel));
            o.put("uriString", orEmpty(d.uriString));
            o.put("size", d.size);
            o.put("modified", d.modified);
            o.put("openedAt", System.currentTimeMillis());
            JSONArray old = recentsLocked();
            JSONArray out = new JSONArray();
            out.put(o);
            for (int i = 0; i < old.length() && out.length() < MAX_RECENTS; i++) {
                JSONObject item = old.optJSONObject(i);
                if (item != null && !d.key.equals(item.optString("key"))) {
                    out.put(item);
                }
            }
            saveRecentsLocked(out);
        } catch (Exception ignored) {
        }
    }

    private JSONArray publicRecentsLocked() {
        JSONArray old = recentsLocked();
        JSONArray out = new JSONArray();
        JSONArray folders = foldersLocked();
        for (int i = 0; i < old.length() && out.length() < MAX_RECENTS; i++) {
            JSONObject item = old.optJSONObject(i);
            if (item == null) {
                continue;
            }
            String source = item.optString("source");
            boolean valid = false;
            if ("library".equals(source)) {
                valid = findFolder(folders, item.optString("folderId")) != null && !TextUtils.isEmpty(item.optString("relativePath"));
            } else if ("file".equals(source)) {
                try {
                    valid = isReadableUri(Uri.parse(item.optString("uriString")));
                } catch (Exception ignored) {
                }
            }
            if (!valid) {
                continue;
            }
            try {
                JSONObject o = new JSONObject();
                o.put("key", item.optString("key"));
                o.put("title", item.optString("title"));
                o.put("name", item.optString("name"));
                o.put("source", source);
                o.put("folderId", item.opt("folderId"));
                o.put("folderName", item.optString("folderName"));
                o.put("relativePath", item.opt("relativePath"));
                o.put("pathLabel", item.optString("pathLabel"));
                o.put("size", item.optLong("size"));
                o.put("modified", item.optLong("modified"));
                o.put("openedAt", item.optLong("openedAt"));
                out.put(o);
            } catch (Exception ignored) {
            }
        }
        return out;
    }

    synchronized DocumentData openRecent(String key) throws IOException {
        JSONObject target = null;
        JSONArray recents = recentsLocked();
        for (int i = 0; i < recents.length(); i++) {
            JSONObject item = recents.optJSONObject(i);
            if (item != null && key != null && key.equals(item.optString("key"))) {
                target = item;
                break;
            }
        }
        if (target == null) {
            throw new IOException(AppText.t(this, "这条阅读记录已经不存在了。"));
        }
        if ("library".equals(target.optString("source"))) {
            return loadLibrary(target.optString("folderId"), target.optString("relativePath"), "");
        }
        try {
            Uri uri = Uri.parse(target.optString("uriString"));
            if (!isReadableUri(uri)) {
                throw new IOException(AppText.t(this, "没有读取这个文件的权限，请重新打开文件。"));
            }
            DocumentData d = buildUriDocument(uri, true, hasWriteUri(uri), "");
            if (d.key != null) {
                recordRecentLocked(d);
            }
            return d;
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException(AppText.t(this, "这条阅读记录已经失效了。"));
        }
    }

    synchronized JSONObject clearRecents() {
        saveRecentsLocked(new JSONArray());
        return bootstrap();
    }

    synchronized JSONObject removeFolder(String folderId) {
        JSONArray folders = foldersLocked();
        JSONArray kept = new JSONArray();
        JSONObject removed = null;
        for (int i = 0; i < folders.length(); i++) {
            JSONObject o = folders.optJSONObject(i);
            if (o != null) {
                if (folderId == null || !folderId.equals(o.optString("id"))) {
                    kept.put(o);
                } else {
                    removed = o;
                }
            }
        }
        if (removed != null) {
            saveFoldersLocked(kept);
            try {
                this.resolver.releasePersistableUriPermission(Uri.parse(removed.optString("uri")), 3);
            } catch (Exception ignored) {
                try {
                    this.resolver.releasePersistableUriPermission(Uri.parse(removed.optString("uri")), 1);
                } catch (Exception ignored2) {
                }
            }
            JSONArray recents = recentsLocked();
            JSONArray out = new JSONArray();
            for (int i = 0; i < recents.length(); i++) {
                JSONObject o = recents.optJSONObject(i);
                if (o != null && !folderId.equals(o.optString("folderId"))) {
                    out.put(o);
                }
            }
            saveRecentsLocked(out);
        }
        return bootstrap();
    }

    synchronized JSONObject bootstrap() {
        JSONObject o = new JSONObject();
        try {
            o.put("version", appVersion());
            o.put("settings", settingsLocked());
            o.put("folders", foldersPublicLocked());
            o.put("recents", publicRecentsLocked());
        } catch (Exception ignored) {
        }
        return o;
    }
}
