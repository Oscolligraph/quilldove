<div align="center">

# Quilldove

English · [简体中文](README.zh.md)

**A local-first Markdown reader and writer for Android and Windows**

Write it down. Let your mind settle.

[![Platform](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](#download-and-installation)
[![Platform](https://img.shields.io/badge/Windows-10%2022H2%2B%20x64-0078D4?logo=windows11&logoColor=white)](#download-and-installation)
[![Version](https://img.shields.io/badge/version-2.4.0-C4513A)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-2F6D5A)](LICENSE)
[![No account](https://img.shields.io/badge/account-not%20required-777777)](#privacy-and-permissions)

[Download latest](https://github.com/Oscolligraph/quilldove/releases/latest) ·
[User guide](docs/USER_GUIDE.md) ·
[Architecture](docs/ARCHITECTURE.md) ·
[Privacy](docs/PRIVACY.md)

</div>

![Quilldove bookshelf and document list on a phone](docs/screenshots/android-drawer.png)

## What is Quilldove

Quilldove is a Markdown tool for Android phones and tablets and for Windows PCs: quiet enough to read with, yet direct enough to write with like a lightweight Typora. No account, no cloud sync, no analytics; reading, editing, saving, local images, and folder permissions all stay on your device.

It grew out of the 1.0 read-only app "Mojian" (墨笺). Version 2.0 introduced a new name and signing key and added WYSIWYG editing, source mode, local write-back, and in-app update checks. Version 2.1 added long-image PNG export of a whole Markdown document without leaving the app. Version 2.2 made long inline code wrap inside the text column, split long images into multiple images at safe boundaries when they exceeded the per-image height limit, and saved them to the system gallery by default. Version 2.3 added editable Word (`.docx`) and searchable PDF export, both A4 portrait, and fixed "Follow system" appearance not following changes to the system light/dark mode. Version 2.3.1 added a bilingual Chinese/English interface, defaulting to Simplified Chinese and switchable to English in Settings immediately. Version 2.4.0 adds a Windows desktop app built on the same web UI and rendering core, on-device nicknames and avatars on both platforms, hardened update systems, and a refreshed Windows app icon redrawn from the shared Android vector artwork.

## Features

- **Two editing modes**: WYSIWYG rich text and Markdown source mode, one click apart. Supports headings, bold, italic, strikethrough, inline code, links, blockquotes, unordered / ordered / task lists, tables, horizontal rules, undo, and redo.
- **A complete rendering pipeline**: GitHub-style tables, task lists, footnotes, links, syntax-highlighted code, KaTeX math, and Mermaid diagrams (including fullscreen and zoom).
- **Local-first file handling**: open a single file or grant access to a whole folder through the system file picker; create drafts, save as, and write back to local documents. Folder mode lists Markdown documents in subdirectories and loads local images by relative path.
- **Reading tools**: outline, in-document search with jump to matches, image lightbox, reading progress, and a quick return to top.
- **Long-image PNG export**: reader's More menu (`…`) → "Export document" → "Long PNG". Re-layout at a final width of 1080 px (body 38 px, code 32 px), choosing "Paper white HD" or the current light/dark look; diagrams, math, tables, code, footnotes, and local images are all preserved. Long inline code wraps while keeping its text color, background, corners, typeface, and size. The per-image limit is 1080 × 30000 px; when exceeded, pages split between complete text lines or outside indivisible content such as table rows, math, diagrams, and images (up to 20 images per export), without cutting text or shrinking text. On Android 10+, images go directly to the system gallery at `Pictures/Quilldove`; on Android 8/9, a single image is saved through the system save picker. Everything is generated offline without changing the original document; layout overflow or an inability to split safely produces a clear message.
- **Word / PDF document export**: reader's `…` → "Export document", then choose "Long PNG", "Word", or "PDF". Word and PDF are both A4 portrait (210 × 297 mm), with 2.54 cm top/bottom and 3.18 cm left/right margins, 10.5 pt body text (Songti for Chinese, Times New Roman for Latin), 1.5 line spacing, and bold Heiti headings. They always use black on white with standard document colors, independent of the app's current light or dark theme. Word is editable: headings carry outline levels, tables, images, Mermaid, task lists, and links are preserved, common math formulas become editable Word equations, and unsupported formulas remain as TeX text. PDF is printed locally by Chromium: text is selectable and searchable, external links and footnote links remain, and Chinese text is embedded as Type3 glyph subsets. On Android 10+, files save to `Download/Quilldove` with automatic numbering on name collisions; on Android 8/9, the system save dialog is used. Everything is generated locally without changing the original document.
- **Restrained personalization**: Light / Dark / Follow system (Follow system responds immediately to the system light/dark mode; manual Light or Dark ignores it); six preset accent colors plus a custom accent via hue, saturation, brightness, or HEX; body text sizes 14–24 px; and two body styles, Songti or Heiti. Settings apply immediately and save automatically.
- **Bilingual Chinese/English interface**: in Reading settings → "Language", choose 简体中文 (default) or English. The interface switches immediately and remembers the choice. App-owned interface text and notifications in the bookshelf, reader, editor, settings, export, and update flows follow the language; your document titles, body text, input, file names, and folder names are never translated. Platform UI such as the system file picker and installer permission sheets still follows Android.
- **Works without a network**: apart from "Check for updates", the app makes no network requests; the WebView layer is blocked from loading external scripts, stylesheets, images, and fonts.
- **Local nickname and avatar**: click the profile card at the bottom of the sidebar / drawer to set a nickname (up to 24 characters) and a local avatar (cropped square), or restore the default. Profile data stays on this device, is not uploaded, and is not tied to an account.
- **In-app updates**: checks GitHub Releases manually or on launch and shows release notes. Android verifies application identity, version code, signing certificate, and digest. Windows reads `Quilldove-Update.json` attached to the same Release: the current schema 2 manifest points to the setup ZIP, checks the outer ZIP and inner Setup entry sizes and SHA-256 values, and remains compatible with legacy schema 1 manifests. It starts the installer only after user confirmation, without silent elevation.
- **Adapted for both tablets and phones**: landscape and large tablet widths automatically switch to a sidebar layout; phones use a drawer and bottom sheets.
- **Windows desktop app**: a WinForms + WebView2 shell that reuses the shared web UI, renderer, editor, bilingual interface, long-image PNG, Word, and PDF pipelines. It adds a persistent sidebar, resizable window, native file / folder pickers, default export folders and automatic collision numbering. The desktop app, installer, and standalone uninstaller share the terracotta open-book icon redrawn from the Android adaptive icon, including its two-tone pages and bookmark cutout. Requires Windows 10 22H2 / Windows 11 x64; a setup suite ZIP, a portable ZIP, and a companion standalone uninstaller are provided (currently unsigned).

## Interface preview

| Reading (light) | Reading (dark) |
| --- | --- |
| ![Light reading view](docs/screenshots/reader-light-top.png) | ![Mermaid diagram in dark mode](docs/screenshots/reader-dark-diagram.png) |

| WYSIWYG editing | Source mode |
| --- | --- |
| ![Desktop WYSIWYG editor](docs/screenshots/editor-rich-light.png) | ![Desktop Markdown source mode](docs/screenshots/editor-source-light.png) |

| Native Android reading | Native Android editor | Update dialog |
| --- | --- |
| ![Native Android reading](docs/screenshots/android-reader.png) | ![Native Android editor](docs/screenshots/editor-mobile.png) | ![Update panel](docs/screenshots/update-available.png) |

> Note: `update-available.png` uses a test bridge to show the update-flow UI, so the version shown in the image is not necessarily the version currently available for download. When the 2.4.0 Windows assets were refreshed locally on 2026-12-31, the public `v2.4.0` Release already existed with the earlier Windows assets and without the standalone update manifest; the rebuilt schema 2 assets are being prepared for upload. Whether an update is offered depends on the published Release and its manifest. All book titles and text in the screenshots are demo content.

## Download and installation

Official builds are distributed through **GitHub Releases**: <https://github.com/Oscolligraph/quilldove/releases/latest>. The repository does not commit APK or Windows binary installers. After downloading, verify the SHA-256 with the `SHA256SUMS.txt` in the matching release folder. The public `v2.4.0` Release exists, but its Windows attachments are still the earlier build without the standalone manifest. The rebuilt local assets follow the new format: the two ZIPs under `release/windows/Quilldove-windows-v2.4.0/` plus the standalone `release/windows/Quilldove-Update.json` (schema 2); their sizes and hashes are updated in the release checksums. They are prepared for replacing the matching Release attachments. See [`release/windows/README.md`](release/windows/README.md), the ignored local staging directories `release/` and `release/windows/`, and the outside-repository archive `Quilldove-历史版本归档/` for older Android packages.

Installation steps:

1. Transfer the APK to an Android phone or tablet (USB cable, file hosting, or local network), open it in a file manager, and allow "Install unknown apps" when prompted.
2. Requires **Android 8.0 (API 26) or later**. The app has no native dependencies and uses one package for phones and tablets.
3. **Upgrading from Mojian 1.x**: the 1.x signing key was lost during earlier cleanup, and 2.0 uses a brand-new release key, so it cannot be installed over an old-signed package. Back up your drafts from WeChat or the file manager, uninstall "Mojian", then install Quilldove and reauthorize your folder once.
4. **From Quilldove 2.0.0 onward**: as long as the same release key continues to be used, newer versions can be installed in-app directly and keep local documents, folder grants, and settings.

See the [user guide](docs/USER_GUIDE.md) for more on installation, file permissions, and troubleshooting.

### Windows desktop version

- **Requirements**: Windows 10 22H2 (build 19045) or Windows 11, x64; Microsoft Edge WebView2 Runtime (normally present on Windows 10/11; the Evergreen Runtime is available from Microsoft).
- **Setup suite**: download `Quilldove-windows-v2.4.0/Quilldove-windows-setup-v2.4.0.zip`, extract it, open the `Quilldove-windows-setup-v2.4.0` folder and run `Quilldove-Setup-2.4.0-win-x64.exe`. Follow the wizard; a desktop shortcut is optional. The default install location is `%LOCALAPPDATA%\Programs\Quilldove`. The ZIP also contains `Quilldove-Uninstaller-2.4.0-win-x64.exe` and the schema 1 manifest embedded for the bundle.
- **Portable**: download `Quilldove-windows-v2.4.0/Quilldove-2.4.0-win-x64-portable.zip`. Extract it, open the `Quilldove-2.4.0-win-x64-portable` folder and run `Quilldove.exe`; data lives in a `data\` folder beside the executable, so the whole directory can be moved.
- **Uninstaller**: the installed edition keeps its Start Menu and Windows "Installed apps" entry. The standalone `Quilldove-Uninstaller-2.4.0-win-x64.exe` in the setup suite locates an installed Quilldove copy, shows its version and location, and runs that copy's Inno uninstaller after confirmation (version remains 2.4.0). Uninstalling keeps your local profile, settings, recents, and documents. The portable edition needs no uninstaller: just delete its folder.
- **Update manifest**: `Quilldove-Update.json` (schema 2) is a separate GitHub Release asset alongside the Android APK, the setup suite ZIP, and the portable ZIP. GitHub release assets are flat filenames; the version folder is only a local packaging layout.
- **Verification**: see [`release/windows/SHA256SUMS.txt`](release/windows/SHA256SUMS.txt) and [`release/windows/README.md`](release/windows/README.md). The installer is not commercially code-signed and may trigger a SmartScreen prompt on first launch.
- **Icon**: the Windows icon uses the Android adaptive icon artwork; the same 16–256 px multi-size ICO is embedded in the desktop app, installer and standalone uninstaller. The window title bar and taskbar load the embedded icon directly.
- See [`desktop/README.md`](desktop/README.md) for desktop build steps, data locations, the bridge contract, and known limits.

## Quick start

1. **Just read**: Home → "Open file" and choose a `.md / .markdown / .mdown / .mkd` file.
2. **Read better**: in folder mode, relative-path images appear automatically; the top-right controls open the outline, search, and appearance.
3. **Create / edit**: Home → "New Markdown document" → start writing → "Save" at the top right → choose a location and file name. Editing and saving a document in an authorized folder writes directly back to the original file.
4. **Change the theme**: top-right `Aa` → Appearance (Light / Dark / Follow system), accent color, text size, and typeface; every change applies and saves immediately.
5. **Change the interface language**: top-right `Aa` → "Language", then choose 简体中文 or English. The change is immediate and saved automatically for the next launch.
6. **Check for updates**: "Check for updates" at the bottom of the sidebar or drawer.
7. **Export a document**: reader's top-right `…` → "Export document", then choose Long PNG, Word, or PDF. Long images can use paper white or the current look; Android 10+ saves them directly to the system gallery at `Pictures/Quilldove`, and long documents are split into numbered images. Word / PDF use fixed A4 black-on-white layout and save to `Download/Quilldove` on Android 10+ with automatic numbering on collisions; Android 8/9 uses the system save picker.
   On Windows the default folders are `Pictures\Quilldove` and `Documents\Quilldove`, and "Save As" is available. A single-file document can also resolve images relative to its own directory.
8. **Local profile (2.4.0)**: click the profile card at the bottom of the sidebar / drawer to set a nickname and local avatar. They stay on this device and can be reset to defaults.

To preview it first, copy the whole [`examples/welcome`](examples/welcome) folder to your phone and choose "Open folder" in Quilldove. It contains a readable, editable welcome document with a cover image, math, a task list, and a Mermaid diagram.

## Privacy and permissions

| Permission | Purpose |
| --- | --- |
| `INTERNET`, `ACCESS_NETWORK_STATE` | **Only** for checking GitHub Releases and downloading new APKs; no remote resources are loaded and no content is uploaded |
| `REQUEST_INSTALL_PACKAGES` | Hands a downloaded APK to the Android system installer; first use opens the system permission screen |

- **No storage permissions are requested.** Files and folders are accessed through the Android Storage Access Framework (SAF); the app reads only the files or directories you choose.
- **Long-image export happens entirely on-device**: temporary PNGs go only to the app's private cache; Android 10+ writes to `Pictures/Quilldove` through the system MediaStore with no added storage permission; Android 8/9 asks you to choose a location with the system save picker. Documents and images are never uploaded.
- **Word / PDF export happens entirely on-device**: isolated local pages handle layout, and temporary files stay in the app's private cache; Android 10+ writes to `Download/Quilldove` through the system MediaStore with no added storage permission. Documents and images are never uploaded.
- Settings, recent documents, and folder grants are stored on this device; document files stay wherever you choose, with no cloud sync or telemetry.
- Automatic update checks are on by default and can be turned off in the update panel; once disabled, GitHub is contacted only when you manually tap "Check for updates".
- The installer accepts only official Release assets from `https://api.github.com/repos/Oscolligraph/quilldove/releases/latest`. It verifies package name, version code, and signing certificate before invoking the installer. See the [privacy policy](docs/PRIVACY.md) for details.

## Project structure

```text
quilldove/
├── README.md                     # English README (this file)
├── README.zh.md                  # Chinese README
├── LICENSE                       # MIT
├── CHANGELOG.md                  # Version history
├── VERSION                       # Current version (2.4.0)
├── app/src/main/
│   ├── AndroidManifest.xml
│   ├── assets/www/               # Native HTML/CSS/JS UI, bundled offline dependencies and fonts
│   │   ├── index.html
│   │   ├── export.html           # Offline layout page for long-image export
│   │   ├── doc-export.html       # Offline layout and print page for Word / PDF export
│   │   ├── css/{app,markdown,editor,kaTeX,export,doc-export}.css
│   │   ├── js/{app,editor,updater,profile,render-core,export,export-ui,doc-export,docx-writer,math-omml}.js
│   │   ├── js/i18n.js and i18n-*.js   # Bilingual UI runtime and per-module English dictionaries
│   │   ├── js/{vendor,mermaid.min}.js
│   │   └── fonts/, css/fonts/
│   ├── java/io/github/oscolligraph/quilldove/
│   │   ├── MainActivity.java     # WebView host, SAF pickers, back handling, and system bars
│   │   ├── AppStore.java         # Settings, recents, directory scanning, reads/writes, and text decoding
│   │   ├── AppText.java          # Native UI text dictionaries (Chinese and English) and formatting
│   │   ├── DocumentExportText.java # Text dictionary for Word / PDF export pages
│   │   ├── UpdateManager.java    # GitHub Releases checks, downloads, signature/version verification
│   │   ├── ExportManager.java    # Dedicated export WebView, pagination, pixel slicing, gallery saving (SAF fallback on old systems), lifecycle
│   │   ├── DocumentExportManager.java # Dedicated document-export WebView, DOCX builder, PDF printing and saving
│   │   ├── PngStreamEncoder.java # Chunked RGB PNG streaming encoder that avoids holding a whole long image in memory
│   │   ├── PngValidator.java     # Independent structure and dimension validation for exported PNGs
│   │   └── UpdateFileProvider.java
│   ├── java/android/print/
│   │   └── DocExportPrintCallbacks.java # Compatibility wrapper for Android print callbacks
│   └── res/                      # Icons, themes, strings
├── scripts/
│   ├── build-apk.sh              # Reproducible APK build script that does not need Gradle
│   └── add_dex.py
├── desktop/                      # Windows desktop shell (.NET 10 WinForms + WebView2), Inno Setup script, build helper
├── tests/                        # Playwright smoke tests (with simulated Android bridge) and profile suite
├── examples/welcome/             # Sample document ready to open / edit
├── docs/                         # User guide, architecture, privacy policy, screenshots
├── release/                      # Version notes and checksums; release/windows/ holds Windows release docs, manifest and local artifacts
└── .github/                      # CI workflows, issue / PR templates
```

For modules, bridge protocols, and security boundaries in detail, see the [architecture document](docs/ARCHITECTURE.md).

## Building from source

The project **does not use Gradle**. It directly calls the Android SDK tools `aapt2`, `javac`, `d8`, `zipalign`, and `apksigner`, so neither Android Studio nor a large Gradle dependency download is needed. You can reproduce the official build locally or in CI.

Requirements:

- JDK 17
- Android SDK: `platforms;android-35` and `build-tools;35.0.0`
- Python 3 (standard library only)
- Bash (Linux / macOS; use Git Bash or WSL on Windows)

```bash
# Unsigned build (output: release/Quilldove-v2.4.0-unsigned.apk, for inspection only)
export ANDROID_HOME="$HOME/Android/Sdk"
export JAVA_HOME=/path/to/jdk-17
bash scripts/build-apk.sh

# Build signed with the release key (output: release/Quilldove-v2.4.0.apk)
export QUILLDOVE_KEYSTORE=/secure/path/quilldove-release.p12
export QUILLDOVE_KS_PASS_FILE=/secure/path/keystore-pass.txt   # text file containing only the password
export QUILLDOVE_KEY_ALIAS=quilldove                           # default, can be omitted
bash scripts/build-apk.sh
```

On Windows, if the repository path contains non-ASCII characters, point `BUILD_DIR` at a short ASCII path (for example `C:/Temp/quilldove-build`) and run the script in Git Bash. `scripts/build-apk.sh` accepts version overrides through `VERSION` / `VERSION_CODE`; by default it reads [`VERSION`](VERSION) from the repository root.

Keep the signing key and its password safe locally and never commit them to the repository. If you cannot configure a local toolchain, push the repository to GitHub and download the CI artifact from the Actions page (CI artifacts are signed with a one-time test key and **cannot** replace an officially installed release).

The Windows desktop app additionally needs the .NET 10 SDK. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File desktop\build.ps1 -Portable` to publish a self-contained `win-x64` app. When Inno Setup 6 is installed, the same script also builds the standalone uninstaller, the setup suite ZIP (with embedded schema 1 manifest), the standalone outer `Quilldove-Update.json` (schema 2), and the portable ZIP. The app icon can be regenerated with `desktop\tools\build-icon.ps1` from the shared Android vector artwork. See [`desktop/README.md`](desktop/README.md) for details, packaging layout, and known limits.

## Testing

```bash
cd tests
npm ci
npm test
```

`tests/smoke.mjs` starts a local static server and a headless system browser (it looks for Edge / Chrome automatically; you can also set `BROWSER_PATH`) and runs 29 desktop + phone viewport checks through a simulated Android bridge: reading rendering, task / math / Mermaid round trips, search, outline, themes, the update-panel state machine, unsaved prompts, Save As, retry on failure, no horizontal overflow on mobile, and fixed-width long-image export, short-document height, preflight notices, overflow rejection, long inline-code wrapping, automatic splitting at safe boundaries, limit / page-count rejection, and gallery-save results. Screenshots go to `tests/artifacts/`.

`tests/i18n-smoke.mjs` adds 8 bilingual Chinese/English flows: Chinese by default, instant switching in settings and persistence, inheritance after reload, preserving search / outline / scroll position during a switch, untranslated user content, English editor and export-panel text, and language snapshots and fallback for export pages and document-export pages. `tests/profile-smoke.mjs` adds 12 nickname / avatar checks. `npm test` runs all 49 browser checks in sequence.

Windows 2.4.0 was also validated in a real WebView2 desktop window: home, reading, local images, editing, saving and reopening, long-image PNG (visual check of a 1080 × 3437 output), Word (DOCX structure), PDF (two A4 pages), the profile panel, and the update panel. The installer and portable builds were each launched and checked. After the icon refresh, the title bar and the icons extracted from the installed app, Setup, and standalone uninstaller matched the new artwork. After the Release format and schema 2 updater changes, the rebuilt setup suite ZIP was extracted, silently installed to a temporary directory, launched, and removed with that temporary copy's own Inno uninstaller; the standalone uninstaller's multiple-install guard returned exit code 4 without touching another existing installation. The portable ZIP started with its local `data\` directory. A loopback Release fixture verified the schema 2 download, outer ZIP and inner Setup hash checks, and marker execution of a fake installer; `desktop/test.ps1` passed all 49 checks. The signed Android 2.4.0 package was installed on an Android 15 x86_64 emulator, where the home screen, profile save with immediate UI update, and a real GitHub update check were verified.

Word / PDF export and system-theme integration from 2.3 are additionally covered by acceptance scripts outside the repository: browser checks for DOCX structure, OMML math, styles, and PDF A4 pages, pagination, text search, and links; Microsoft Word 16.0 opened natively exported DOCX files with no repair prompt; PyMuPDF rendering checked PDF page count, A4 pages, and content; an Android 15 phone emulator (1080 × 2400) completed Word / PDF end-to-end export, duplicate-name auto-numbering, cancel / background / rotation cleanup, and Follow system updates at launch, while switching foreground/background, and when the system light/dark mode changes.

The native layer received manual validation on Android 15 phone (1080×2400) and tablet (2560×1600) emulators, covering SAF file open / save, local images and Mermaid rendering, light/dark themes, custom HEX accent color, settings and folder grants surviving a force-stop, rotation, the system back-button chain, shared-text intents, native create → save → edit-write-back, and update-panel access to the GitHub API. The 2.1 export was validated on an Android 15 phone emulator for paper-white / dark long images, preflight confirmation, cancel / background cleanup, and a near-limit single image. The 2.2 work was validated on the same emulator for long inline-code wrapping, a 43-section document automatically producing two 1080 × 16151 / 1080 × 15950 images directly into the gallery at `Pictures/Quilldove`, single short images, dark appearance, and pagination / background / rotation cancellation with temporary-file cleanup. Version 2.3 was validated on the same Android 15 emulator for Word / PDF export, collision auto-numbering, cancel / background / rotation cleanup, and Follow system behavior during cold start, system theme changes, and returning from the background. Xiaomi / MIUI physical devices have not been individually verified.

This is not a claim of testing every vendor's hardware; how SAF, status bars, and installation authorization behave may vary slightly across systems.

## Tech stack and acknowledgements

- Android native: Java, WebView, Storage Access Framework, native HTTPS download implementation (`HttpURLConnection`)
- Windows native: C# / .NET 10, WinForms, Microsoft WebView2 (sharing the web UI and export pages)
- Web UI: native HTML / CSS / JavaScript; a lightweight in-house `contenteditable` rich-text core with two-way Markdown conversion; rendering is based on markdown-it, highlight.js, KaTeX, Mermaid, and DOMPurify; Word export uses an in-house DOCX writer and MathML→OMML conversion, and PDF export uses WebView's Chromium printing
- Fonts: bundled open-source Chinese fonts and monospace fonts (see THIRD_PARTY_NOTICES.md)
- Full third-party components and licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Contributing and security

Issues and pull requests are welcome; please read the [contributing guide](CONTRIBUTING.md) first. For security issues, report privately according to the [security policy](SECURITY.md).

## License

[MIT License](LICENSE) © 2026 Oscolligraph
