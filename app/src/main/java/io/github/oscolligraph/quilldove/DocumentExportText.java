package io.github.oscolligraph.quilldove;

/**
 * App-generated text for the Word/PDF export flow. Simplified Chinese is the default and
 * keeps the original wording; only an exact "en" snapshot selects English. Document
 * titles, suggested file names and renderer-provided messages are never translated here.
 */
final class DocumentExportText {
    static final String ZH_CN = "zh-CN";
    static final String EN = "en";

    private DocumentExportText() { }

    private static String text(String language, String zh, String en) {
        return EN.equals(language) ? en : zh;
    }

    static String cancelled(String language) {
        return text(language,
                "已取消导出，未保存文件。",
                "Export cancelled. No file was saved.");
    }

    static String cancelledPicker(String language) {
        return text(language,
                "已取消保存，未保存文件。",
                "Save cancelled. No file was saved.");
    }

    static String background(String language) {
        return text(language,
                "应用已切到后台，当前导出已取消，临时文件已清理。",
                "The app went to the background. The export was cancelled and temporary files were cleaned up.");
    }

    static String rotation(String language) {
        return text(language,
                "屏幕方向已改变，当前导出已取消，临时文件已清理。",
                "Screen orientation changed. The export was cancelled and temporary files were cleaned up.");
    }

    static String wordInvalid(String language) {
        return text(language,
                "生成的 Word 文件未通过校验，请重试。",
                "The generated Word file failed validation. Please try again.");
    }

    static String pdfInvalid(String language) {
        return text(language,
                "生成的 PDF 文件未通过校验，请重试。",
                "The generated PDF file failed validation. Please try again.");
    }

    static String pdfPages(String language) {
        return text(language,
                "文档超过 300 页的安全上限，请拆分后重试。",
                "The document exceeds the 300-page safety limit. Split it into smaller documents and try again.");
    }

    static String pdfPrint(String language) {
        return text(language,
                "生成 PDF 失败，请重试。",
                "Couldn't generate the PDF. Please try again.");
    }

    static String pageLoad(String language) {
        return text(language,
                "导出页面加载失败，请重试。",
                "Couldn't load the export page. Please try again.");
    }

    static String rendererGone(String language) {
        return text(language,
                "导出页面意外退出，请重试。",
                "The export page closed unexpectedly. Please try again.");
    }

    static String busy(String language) {
        return text(language,
                "已有导出正在进行，请稍候。",
                "An export is already in progress. Please wait.");
    }

    static String payload(String language) {
        return text(language,
                "导出数据无法读取，请重试。",
                "Couldn't read the export data. Please try again.");
    }

    static String payloadEmpty(String language) {
        return text(language,
                "导出数据不完整，请重试。",
                "The export data is incomplete. Please try again.");
    }

    static String format(String language) {
        return text(language,
                "无法识别导出格式，请重试。",
                "Unrecognized export format. Please try again.");
    }

    static String temp(String language) {
        return text(language,
                "无法创建临时文件，请检查设备存储空间后重试。",
                "Couldn't create a temporary file. Check your device storage and try again.");
    }

    static String picker(String language) {
        return text(language,
                "无法打开保存位置选择器，已取消导出。",
                "Couldn't open the save location picker. Export cancelled.");
    }

    static String render(String language) {
        return text(language,
                "文档生成失败，请重试。",
                "Couldn't generate the document. Please try again.");
    }

    static String renderStyle(String language) {
        return text(language,
                "文档排版失败，请重试。",
                "Couldn't lay out the document. Please try again.");
    }

    static String preparing(String language) {
        return text(language, "正在准备导出…", "Preparing export…");
    }

    static String validatingWord(String language) {
        return text(language, "正在校验 Word 文档…", "Validating Word document…");
    }

    static String layingOutA4(String language) {
        return text(language, "正在排版 A4 页面…", "Laying out A4 pages…");
    }

    static String writingPdf(String language) {
        return text(language, "正在写入 PDF 文件…", "Writing PDF file…");
    }

    static String validatingPdf(String language) {
        return text(language, "正在校验 PDF 文档…", "Validating PDF document…");
    }

    static String writingFile(String language) {
        return text(language, "正在写入文件…", "Writing file…");
    }

    static String saving(String language) {
        return text(language, "正在保存…", "Saving…");
    }

    static String cancel(String language) {
        return text(language, "取消", "Cancel");
    }

    static String defaultFileName(String language) {
        return text(language, "Quilldove-文档", "Quilldove Document");
    }

    static String defaultJobTitle(String language) {
        return text(language, "Quilldove 文档", "Quilldove document");
    }

    static String formatLabel(String language, boolean pdf) {
        return pdf
                ? text(language, "PDF 文档", "PDF document")
                : text(language, "Word 文档", "Word document");
    }

    static String savingFormat(String language, boolean pdf) {
        return pdf
                ? text(language, "正在保存PDF 文档…", "Saving the PDF document…")
                : text(language, "正在保存Word 文档…", "Saving the Word document…");
    }

    static String exportTitle(String language, boolean pdf) {
        return pdf
                ? text(language, "导出 PDF 文档", "Export PDF document")
                : text(language, "导出 Word 文档", "Export Word document");
    }

    static String saved(String language, boolean pdf) {
        return pdf
                ? text(language, "已保存 PDF 文档", "PDF document saved")
                : text(language, "已保存 Word 文档", "Word document saved");
    }

    static String saveFailed(String language, boolean pdf, boolean selectedLocation) {
        if (selectedLocation) {
            return pdf
                    ? text(language,
                            "保存PDF 文档失败，请确认所选位置可写入后重试。",
                            "Couldn't save the PDF document. Check that the selected location is writable and try again.")
                    : text(language,
                            "保存Word 文档失败，请确认所选位置可写入后重试。",
                            "Couldn't save the Word document. Check that the selected location is writable and try again.");
        }
        return pdf
                ? text(language,
                        "保存PDF 文档失败，请确认设备有可用存储空间后重试。",
                        "Couldn't save the PDF document. Check that your device has enough free storage and try again.")
                : text(language,
                        "保存Word 文档失败，请确认设备有可用存储空间后重试。",
                        "Couldn't save the Word document. Check that your device has enough free storage and try again.");
    }
}
