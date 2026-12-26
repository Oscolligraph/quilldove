package io.github.oscolligraph.quilldove;

import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native UI copy for the local storage, main activity and PNG long-image export flows.
 * Chinese source strings are also the lookup keys, so an omitted translation deliberately
 * falls back to the original Chinese copy. The current language is always read from the
 * store by the caller at the point of use; this class never caches a language choice.
 */
final class AppText {
    private static final String ZH_CN = "zh-CN";
    private static final String EN = "en";
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([0-9]+)\\}");
    private static final Map<String, String> ENGLISH = new HashMap<>();

    static {
        // AppStore: user-facing errors and generated labels.
        put("文件夹", "Folder");
        put("已选文件夹", "Selected folder");
        put("未命名文档.md", "Untitled.md");
        put("未命名", "Untitled");
        put("单文件", "Single file");
        put("分享导入", "Shared import");
        put("未选择文件夹。", "No folder was selected.");
        put("无法保存对这个文件夹的访问权限，请重新选择。", "Couldn't keep access to this folder. Please select it again.");
        put("无效的文件路径。", "Invalid file path.");
        put("这个文件夹里的内容太多，无法完整读取。", "This folder has too many items to read completely.");
        put("这个文件夹里的 Markdown 文档太多，无法完整读取。", "This folder has too many Markdown documents to read completely.");
        put("没有读取这个文件夹的权限，请重新添加文件夹。", "Quilldove doesn't have permission to read this folder. Please add the folder again.");
        put("无法读取这个文件夹。", "Couldn't read this folder.");
        put("文件夹已不在书架中。", "This folder is no longer in your library.");
        put("无法读取这个文件。", "Couldn't read this file.");
        put("没有读取这个文件的权限，请重新选择文件或文件夹。", "Quilldove doesn't have permission to read this file. Please select the file or folder again.");
        put("读取文件夹时出错。", "Something went wrong while reading this folder.");
        put("找不到这个文件，它可能已被移动或重命名。", "Couldn't find this file. It may have been moved or renamed.");
        put("文件超过 {0} MB，手机上暂时无法处理。", "The file is over {0} MB, which is too large to process on this phone.");
        put("文件超过 {0} MB，手机上暂时无法打开。", "The file is over {0} MB, which is too large to open on this phone.");
        put("无法打开这个文件。", "Couldn't open this file.");
        put("读取文件失败，请重试。", "Couldn't read the file. Please try again.");
        put("这是一个文件夹，不能作为文档打开。", "This is a folder and can't be opened as a document.");
        put("找不到这个文件。", "Couldn't find this file.");
        put("没有选择文件。", "No file was selected.");
        put("保存后的文档超过 8 MB，暂时无法保存。", "Saving would make the document larger than 8 MB, so it can't be saved right now.");
        put("无法写入这个文件。", "Couldn't write to this file.");
        put("没有写入这个文件的权限，请另存为新文件，或重新添加文件夹。", "Quilldove doesn't have permission to write to this file. Save it as a new file or add the folder again.");
        put("这个位置不支持直接保存，请另存为新文件。", "This location doesn't support saving in place. Please save as a new file.");
        put("当前没有可以保存的文档。", "There is no document to save.");
        put("当前没有可保存的文档。", "There is no document to save.");
        put("文件夹已不在书架中，无法保存。", "This folder is no longer in your library. The document can't be saved.");
        put("这个文件夹目前是只读的，请重新添加并允许写入，或另存为新文件。", "This folder is currently read-only. Add it again and allow writing, or save as a new file.");
        put("找不到要保存的文件。", "Couldn't find the file to save.");
        put("没有写入这个文件的权限，请另存为新文件。", "Quilldove doesn't have permission to write to this file. Please save as a new file.");
        put("为了安全，请另存为新文件。", "For security reasons, please save as a new file.");
        put("这篇文档来自分享或导入文本，请使用“另存为”。", "This document came from shared or imported text. Please use “Save as”.");
        put("没有选择保存位置。", "No save location was selected.");
        put("这个文件夹目前是只读的，请重新添加并允许写入。", "This folder is currently read-only. Add it again and allow writing.");
        put("没有在这个文件夹里新建文档的权限，请重新添加并允许写入。", "Quilldove doesn't have permission to create documents in this folder. Add the folder again and allow writing.");
        put("无法在这个文件夹里新建文档。", "Couldn't create a document in this folder.");
        put("这条阅读记录已经不存在了。", "This recent item no longer exists.");
        put("没有读取这个文件的权限，请重新打开文件。", "Quilldove doesn't have permission to read this file. Please open the file again.");
        put("这条阅读记录已经失效了。", "This recent item is no longer available.");

        // MainActivity: errors and generated text for shared content.
        put("无法显示这篇文档。", "Couldn't display this document.");
        put("无法打开编辑器。", "Couldn't open the editor.");
        put("操作没有完成，请重试。", "The operation didn't complete. Please try again.");
        put("保存失败，请重试。", "Couldn't save. Please try again.");
        put("这个链接指向同文件夹中的另一篇文档，请先打开这篇文档所在的文件夹。", "This link points to another document in the same folder. Open this document from its folder first.");
        put("没有找到可以查看这张图片的应用。", "No app was found that can view this image.");
        put("无法打开系统文件选择器。", "Couldn't open the system file picker.");
        put("无法打开系统文件夹选择器。", "Couldn't open the system folder picker.");
        put("未命名.md", "Untitled.md");
        put("无法打开系统保存位置选择器。", "Couldn't open the system save location picker.");
        put("分享的文本过长，暂时无法显示。", "The shared text is too long to display.");
        put("分享的文本", "Shared text");
        put("分享文本.md", "Shared text.md");
        put("来自其他应用", "From another app");

        // ExportManager: PNG long-image progress, failures, results and generated names.
        put("已有导出任务正在进行，请稍候。", "An export is already in progress. Please wait.");
        put("导出数据不完整，请重试。", "The export data is incomplete. Please try again.");
        put("导出数据无法读取，请重试。", "Couldn't read the export data. Please try again.");
        put("正在排版和检查内容…", "Preparing layout and checking content…");
        put("排版超时，请重试或缩短文档。", "Layout timed out. Please try again or shorten the document.");
        put("导出页面加载失败，请重试。", "Couldn't load the export page. Please try again.");
        put("导出渲染进程意外退出，请重试。", "The export renderer stopped unexpectedly. Please try again.");
        put("长图版心宽度异常，已停止导出。", "The long image has an unexpected content width. Export stopped.");
        put("长图高度超出支持范围，已停止导出。", "The long image is taller than the supported limit. Export stopped.");
        put("长图分页信息无效，已停止导出。", "The long image has invalid pagination data. Export stopped.");
        put("当前 Android 版本一次只能另存一张图片；这篇长图需要 {0} 张。请升级到 Android 10 或以上版本后重试。", "This Android version can save only one image at a time, but this long image needs {0} images. Please upgrade to Android 10 or later and try again.");
        put("导出渲染器不可用，请重试。", "The export renderer is unavailable. Please try again.");
        put("正在生成第 {0} / {1} 张切片…", "Generating tile {0} of {1}…");
        put("正在生成第 {0} / {1} 张（切片 {2} / {3}）…", "Generating image {0} of {1} (tile {2} of {3})…");
        put("生成图片时发生错误，请重试。", "Something went wrong while creating the image. Please try again.");
        put("写入图片时发生错误，请重试。", "Something went wrong while writing the image. Please try again.");
        put("图片文件校验失败，请重试。", "The image file failed verification. Please try again.");
        put("正在保存 {0} / {1} 张到相册…", "Saving image {0} of {1} to your gallery…");
        put("正在保存到相册…", "Saving to your gallery…");
        put("无法打开保存位置选择器，已取消导出。", "Couldn't open the save location picker. Export cancelled.");
        put("正在保存第 {0} / {1} 张到相册…", "Saving image {0} of {1} to your gallery…");
        put("保存到相册失败，请确认设备有可用存储空间后重试。", "Couldn't save to your gallery. Check that your device has enough free space and try again.");
        put("已取消导出，未保存图片。", "Export cancelled. No images were saved.");
        put("正在保存到所选位置…", "Saving to the selected location…");
        put("保存 PNG 长图失败，请重试。", "Couldn't save the PNG long image. Please try again.");
        put("已保存 PNG 长图（共 {0} 张）。", "Saved {0} PNG long-image pages.");
        put("已保存 PNG 长图。", "Saved the PNG long image.");
        put("屏幕方向已改变，当前导出已取消，临时文件已清理。", "The screen orientation changed. The export was cancelled and temporary files were cleaned up.");
        put("应用已切到后台，当前导出已取消，临时文件已清理。", "The app went to the background. The export was cancelled and temporary files were cleaned up.");
        put("导出 PNG 长图", "Export PNG long image");
        put("取消", "Cancel");
        put("长图排版失败，请重试。", "Couldn't lay out the long image. Please try again.");
        put("Quilldove-长图", "Quilldove-long-image");
    }

    private AppText() {
    }

    private static void put(String zh, String en) {
        ENGLISH.put(zh, en);
    }

    static String t(AppStore store, String zh) {
        return t(store == null ? ZH_CN : store.getLanguage(), zh);
    }

    static String t(String language, String zh) {
        if (zh == null || !EN.equals(AppStore.normalizeLanguage(language))) {
            return zh;
        }
        String translated = ENGLISH.get(zh);
        return translated == null ? zh : translated;
    }

    static String format(AppStore store, String template, Object... args) {
        return format(store == null ? ZH_CN : store.getLanguage(), template, args);
    }

    static String format(String language, String template, Object... args) {
        String pattern = t(language, template);
        if (pattern == null || args == null || args.length == 0) {
            return pattern;
        }
        Matcher matcher = PLACEHOLDER.matcher(pattern);
        StringBuffer out = new StringBuffer();
        while (matcher.find()) {
            int index;
            try {
                index = Integer.parseInt(matcher.group(1));
            } catch (NumberFormatException ignored) {
                index = -1;
            }
            String replacement = index >= 0 && index < args.length ? String.valueOf(args[index]) : matcher.group(0);
            matcher.appendReplacement(out, Matcher.quoteReplacement(replacement));
        }
        matcher.appendTail(out);
        return out.toString();
    }
}
