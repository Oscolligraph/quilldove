package android.print;

/**
 * Callback factories for {@link PrintDocumentAdapter#onLayout} and
 * {@link PrintDocumentAdapter#onWrite}.
 *
 * <p>Android 15 (API 35) hides the constructors of {@code LayoutResultCallback} and
 * {@code WriteResultCallback} from the public SDK: they are package-private and no longer
 * instantiable from application packages. This tiny helper lives in {@code android.print} only
 * so the anonymous subclasses below are legal when compiling against the API 35 stubs. All call
 * sites stay in the app (see {@code DocumentExportManager}); this class holds no state and does
 * not depend on any application type.</p>
 *
 * <p>On devices whose framework still exposes the constructors publicly (API 26-34) the
 * superclass constructor resolves as public and no package-private access is performed. On
 * Android 15+ the package-private access may be rejected by the runtime; callers should treat a
 * {@link LinkageError} from {@code onLayout}/{@code onWrite} as a failed print attempt.</p>
 */
public final class DocExportPrintCallbacks {

    private DocExportPrintCallbacks() {
    }

    /** Receives the result of {@link PrintDocumentAdapter#onLayout}. */
    public interface LayoutListener {
        void onLayoutFinished(PrintDocumentInfo info, boolean changed);

        void onLayoutFailed(CharSequence error);

        void onLayoutCancelled();
    }

    /** Receives the result of {@link PrintDocumentAdapter#onWrite}. */
    public interface WriteListener {
        void onWriteFinished(PageRange[] pages);

        void onWriteFailed(CharSequence error);

        void onWriteCancelled();
    }

    /** Creates a layout callback that forwards to {@code listener}. */
    public static PrintDocumentAdapter.LayoutResultCallback layout(final LayoutListener listener) {
        return new PrintDocumentAdapter.LayoutResultCallback() {
            @Override
            public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
                if (listener != null) listener.onLayoutFinished(info, changed);
            }

            @Override
            public void onLayoutFailed(CharSequence error) {
                if (listener != null) listener.onLayoutFailed(error);
            }

            @Override
            public void onLayoutCancelled() {
                if (listener != null) listener.onLayoutCancelled();
            }
        };
    }

    /** Creates a write callback that forwards to {@code listener}. */
    public static PrintDocumentAdapter.WriteResultCallback write(final WriteListener listener) {
        return new PrintDocumentAdapter.WriteResultCallback() {
            @Override
            public void onWriteFinished(PageRange[] pages) {
                if (listener != null) listener.onWriteFinished(pages);
            }

            @Override
            public void onWriteFailed(CharSequence error) {
                if (listener != null) listener.onWriteFailed(error);
            }

            @Override
            public void onWriteCancelled() {
                if (listener != null) listener.onWriteCancelled();
            }
        };
    }
}
