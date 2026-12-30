# Quilldove for Windows

Quilldove 2.4.0 is a native Windows desktop shell around the **same local web UI** used by Android.
It is built with C# / .NET 10 WinForms and Microsoft Edge WebView2, and ships as a self-contained `win-x64` app.

## Requirements and data locations

- Windows 10 22H2 (build 19045) or Windows 11, x64.
- Microsoft Edge WebView2 Runtime (normally already present; install the Evergreen Runtime if missing).
- Installer build: `%APPDATA%\Quilldove` for settings, library and recent documents; `%LOCALAPPDATA%\Quilldove\WebView2` for browser data; `%LOCALAPPDATA%\Quilldove\updates` and `logs` for update downloads and logs.
- Portable build: put `portable.flag` beside `Quilldove.exe`. All of the above moves to `data\` beside the executable, so the folder can be moved or copied as a unit.

## What is shared, what is desktop-specific

| Area | Implementation |
| --- | --- |
| Reading, editing, search, outline, themes, bilingual UI | `app/src/main/assets/www` — copied into the desktop publish output at build time |
| Long PNG / Word / PDF pages | `export.html`, `doc-export.html` and their existing JS modules, hosted in dedicated hidden WebView2 windows |
| Desktop bridge | `NativeBridge.cs` + `DesktopAdapter.cs`; `window.Android` maps to the synchronous WebView2 host object and native events arrive through `window.__bridge.receive` |
| Desktop polish | `Web/desktop.css` (persistent sidebar, centered dialogs, focus styles) and `Web/desktop-adapter.js` |
| Files, exports, updates | `AppState.cs`, `ExportService.cs`, `UpdateService.cs`, `MainForm.cs`, `Program.cs` |
| Companion uninstaller | `src/Quilldove.Uninstaller` — standalone self-contained WinForms uninstaller for the installed edition |
| App icon | `tools/build-icon.ps1` reproduces the Android adaptive-icon vector as a 9-size `Assets/quilldove.ico`; embedded in the desktop EXE, loaded for the title bar/taskbar, and reused by the installer and standalone uninstaller |

The HTML is loaded only from the virtual HTTPS origin `https://quilldove.local/` backed by the publish `Web\` folder.
Remote navigation is not allowed; external links open in the system browser. No remote scripts, styles, images or fonts are loaded.
The existing shared JS changes in 2.4.0 are guarded by `document.documentElement.dataset.desktop === 'true'`; Android behaviour is unchanged.

## Build

Prerequisites: .NET 10 SDK. Inno Setup 6 is needed for the installer; Node.js + `npm ci` in `tests/` are needed for web tests.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1 -Portable
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\build.ps1 -SkipInstaller -Portable
powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\test.ps1
```

`build.ps1` runs `dotnet publish -c Release -r win-x64 --self-contained true` into `desktop\out\stage\Quilldove`, then compiles
`installer\Quilldove.iss` into `desktop\out\release` when `ISCC.exe` is found. It also publishes `src\Quilldove.Uninstaller\Quilldove.Uninstaller.csproj`
as a self-contained win-x64 single file into `desktop\out\release\Quilldove-Uninstaller-<version>-win-x64.exe` (pass `-SkipUninstaller` to omit it). `-Portable` additionally copies the stage, adds
`portable.flag` and creates a ZIP. Run `desktop\test.ps1` to execute `npm test` in `tests/` and a Release build of the desktop project.
`-ExecutionPolicy Bypass` applies to that single PowerShell process only; it is needed when the machine's execution policy blocks local scripts.

The 2.4.0 build was compiled with .NET SDK 10.0.202 and Inno Setup 6.7.4. Installer output:
`Quilldove-Setup-2.4.0-win-x64.exe`; portable output: `Quilldove-2.4.0-win-x64-portable.zip`; standalone uninstaller:
`Quilldove-Uninstaller-2.4.0-win-x64.exe`.
Regenerate the Windows icon and its 512 px preview with `powershell -NoProfile -ExecutionPolicy Bypass -File .\desktop\tools\build-icon.ps1`; the script writes `src\Quilldove.Desktop\Assets\quilldove.ico` and `docs\screenshots\windows-icon.png` from the shared Android vector artwork.
The installer writes its uninstall entry under the current user (HKCU) and does not require administrator rights.
The installer, desktop EXE and standalone uninstaller are not code-signed in this release.

## Feature coverage

- Open single `.md / .markdown / .mdown / .mkd` files, open folders (persisted library), create, write back, Save As, and browse recent documents.
  Single-file documents resolve same-directory relative images and relative Markdown links on desktop; folder modes support nested documents and assets.
- Shared GFM rendering, tables, task lists, footnotes, code highlighting, KaTeX, Mermaid, outline, search, lightbox, progress and themes.
- Long PNG export: same 1080 px layout, paper-white/current appearance, safe pagination at ≤ 30000 px, up to 20 pages; hidden WebView2 captures 2048 px vertical tiles and streams PNG chunks to disk.
  Default target: `Pictures\Quilldove`; automatic `(2)`, `(3)` suffix on collision; optional Save As.
- Word export: shared OOXML builder and MathML→OMML conversion, streamed in 48 KiB chunks, ZIP structure validated before saving to `Documents\Quilldove`.
- PDF export: WebView2 `PrintToPdfAsync` with A4 page settings, validated page count, saved to `Documents\Quilldove` or chosen location.
- Local profile: nickname (up to 24 characters) and square-cropped local avatar, stored as data URL/base64 inside local settings; restore default; never uploaded.
- Updates: manual or launch check. `UpdateService` lists formal GitHub Releases, picks the highest semantic version, reads that Release's `Quilldove-Update.json`
  (schema 1: `version`, `installer.name/size/sha256`, `notes`), downloads only same-Release HTTPS assets, verifies declared size and SHA-256, then
  launches the installer after the user confirms. It never installs silently or elevates privileges. Portable installs show update availability but do not self-replace.
  `QUILLDOVE_UPDATE_TEST=1` is a local QA-only environment override for the manifest base URL; it is never set by the app.

## Standalone uninstaller

`Quilldove-Uninstaller-2.4.0-win-x64.exe` is a companion download for the installed edition; the installer's existing Start Menu and
Windows "Installed apps" uninstall entry remains available. It looks up Quilldove's own Inno uninstall registration under HKCU/HKLM
(64- and 32-bit registry views), accepts the `Quilldove` display name and `Oscolligraph` publisher, and requires that the registered
`uninsNNN.exe` resolves to a file inside the recorded install directory. It does not uninstall portable copies, which have no
registration and simply need their extracted folder deleted.

The confirm window shows the detected version, install scope and path. After confirmation it starts the installed copy's Inno
uninstaller (`/SILENT /NORESTART`; `--silent` uses `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`) and waits for the result. All-users
installations request elevation through UAC; per-user installations do not. Uninstalling removes the installation directory and
uninstall registration but deliberately leaves `%APPDATA%\Quilldove`, `%LOCALAPPDATA%\Quilldove`, and user documents untouched.
For command-line callers, `--silent` returns 0 on success, 2 when no installation was found, 3 when uninstallation failed, 4 when
multiple installations require interactive selection, and 1 for invalid arguments or launch errors.

## Update release assets

For a published Windows release, attach these assets to the same GitHub Release:

- `Quilldove-Setup-<version>-win-x64.exe` — the installer referenced by `installer.name` in the manifest;
- `Quilldove-<version>-win-x64-portable.zip` — optional portable download;
- `Quilldove-Uninstaller-<version>-win-x64.exe` — optional companion standalone uninstaller for installed copies; not referenced by the update manifest;
- `Quilldove-v<version>.apk` — required so Android's hardened updater can see the release;
- `Quilldove-Update.json` — Windows manifest, schema 1:

```json
{
  "schema": 1,
  "version": "2.4.0",
  "installer": {
    "name": "Quilldove-Setup-2.4.0-win-x64.exe",
    "size": 44248669,
    "sha256": "2a0c6c68623e96c44d0f5f2a1800daef708f2f5761a9a58ff14025ca04c57fd4"
  },
  "notes": "Release notes shown in the Windows update dialog."
}
```

The manifest must not reference an asset from a different Release, a non-HTTPS URL, or an absolute local/UNC path.

## Verification status (2026-12-31)

- App icon: the 63,806-byte ICO contains 16, 20, 24, 32, 40, 48, 64, 128 and 256 px entries. The 32 px icon extracted from the installed desktop EXE, Setup and standalone uninstaller matches the new artwork; the rebuilt desktop window's title-bar icon was checked visually and the 512 px preview is `docs/screenshots/windows-icon.png`.
- WebView2 desktop window: home, reading, local image, formula and Mermaid rendering, editing/saving/reopening, local profile save, and real GitHub “already up to date” check.
- Exports on desktop: long PNG 1080 × 3437 visually inspected; Word DOCX structure parsed; PDF two A4 pages.
- Rebuilt assets (2026-12-31): silent install of the new Setup to a test directory, launch with version 2.4.0 / home checked, standalone uninstaller removed the install directory and HKCU registration with exit code 0. The new portable ZIP was extracted and launched with `data\` created. `desktop/test.ps1` passed all 49 tests after the final changes.
- Standalone uninstaller: confirm window checked at 150% DPI; silent run removed a per-user 2.4.0 test installation and its HKCU uninstall registration (exit 0) while sentinel files under both `%APPDATA%\Quilldove` and `%LOCALAPPDATA%\Quilldove` were preserved; no-install run returned 2 and an unknown argument returned 1.
- Update flow: controlled local fixture release 9.9.9 (valid schema and fake single-file installer) exercised discovery, size/SHA-256 verification, download,
  user-clicked install, installer launch, and app exit. A real published update has not been installed over 2.4.0 yet.
- Android 2.4.0 APK: signed build verified (`versionCode 20400`, v2/v3 signatures) and installed on an Android 15 x86_64 emulator; home, profile save, and real update check verified.

## Known limits

- Only Windows 11 x64 (build 26300) was tested on this machine. Windows 10 22H2 is declared as the minimum target via manifest and installer but was not separately tested on a Windows 10 machine.
- Executables and installer are unsigned; SmartScreen may warn. The WebView2 Runtime and Evergreen installer have their own Microsoft licensing/privacy terms.
- Desktop uses the shared editor and export semantics; complex table/formula editing limitations match the Android implementation. Android-only SAF/share-intent flows do not exist on desktop.
- The standalone uninstaller follows the installer's Inno Setup registration only; if no registration exists it does not search for leftover directories. It preserves local user data by design, and its silent mode returns 4 rather than guessing when multiple installations are registered.
- The 2.4.0 local build has not been pushed to GitHub or published as a GitHub Release. No public release asset has been uploaded.
