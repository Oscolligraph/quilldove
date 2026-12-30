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

`build.ps1` runs `dotnet publish -c Release -r win-x64 --self-contained true` into `desktop\out\stage\Quilldove`, then publishes
`src\Quilldove.Uninstaller\Quilldove.Uninstaller.csproj` as a self-contained win-x64 single file into `desktop\out\uninstaller\Quilldove.Uninstaller.exe`
and copies it into `desktop\out\setup\Quilldove-windows-setup-v<version>\Quilldove-Uninstaller-<version>-win-x64.exe`
(pass `-SkipUninstaller` to omit it). When `ISCC.exe` is found and neither `-SkipInstaller` nor `-SkipUninstaller` is set, the script compiles
`installer\Quilldove.iss` into the intermediate directory `desktop\out\installer-out`, then builds the 2.4.0 release layout under `desktop\out\release`:

- `Quilldove-windows-v2.4.0\Quilldove-windows-setup-v2.4.0.zip` — setup suite; its single root folder
  `Quilldove-windows-setup-v2.4.0\` contains the Setup executable, the standalone uninstaller, and an embedded schema 1 manifest.
- `Quilldove-2.4.0-win-x64-portable.zip` — optional portable ZIP in the same version folder (with `-Portable`).
- `Quilldove-Update.json` — standalone schema 2 manifest at the release root, referencing the outer setup ZIP and the inner Setup entry.

The release notes shown in the update dialog come from `desktop\update-notes.txt` by default, or from `-UpdateNotes`. `-Portable` additionally copies the stage, adds `portable.flag`, and creates the portable ZIP. Run `desktop\test.ps1` to execute `npm test` in `tests/` and a Release build of the desktop project. `build.ps1` writes under `desktop\out`; copy its release folder contents into `release\windows` when updating the versioned local staging directory. `-ExecutionPolicy Bypass` applies to that single PowerShell process only; it is needed when the machine's execution policy blocks local scripts.

The 2.4.0 build was compiled with .NET SDK 10.0.202 and Inno Setup 6.7.4. The current local staging layout is the two versioned ZIPs under `release\windows\Quilldove-windows-v2.4.0\` plus `release\windows\Quilldove-Update.json`; the old unversioned Setup/Uninstaller downloads were superseded by this Release format.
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
- Updates: manual or launch check. `UpdateService` lists formal GitHub Releases, picks the highest semantic version, and reads that Release's `Quilldove-Update.json`.
  The current schema 2 manifest names the setup suite ZIP and its outer `size`/`sha256`, plus the expected Setup `entry` inside the ZIP and its `entry_size`/`entry_sha256`.
  The updater downloads only same-Release HTTPS assets, verifies the outer ZIP, extracts only the expected entry under the versioned ZIP folder, verifies the inner Setup hash, then
  launches the installer after the user confirms. Legacy schema 1 manifests that point directly to an `.exe` remain readable. It never installs silently or elevates privileges. Portable installs show update availability but do not self-replace.
  `QUILLDOVE_UPDATE_TEST=1` is a local QA-only environment override for the manifest base URL; it is never set by the app.

## Standalone uninstaller

`Quilldove-Uninstaller-2.4.0-win-x64.exe` is provided inside the setup suite ZIP for the installed edition; the installer's existing Start Menu and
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

Upload these four files to the same GitHub Release. GitHub release assets are flat filenames; the `windows/Quilldove-windows-v2.4.0/` directory is only the local packaging layout.

- `Quilldove-v2.4.0.apk` — required so Android's hardened updater can see the release;
- `Quilldove-windows-setup-v2.4.0.zip` — setup suite referenced by `installer.name`; it contains the Setup executable, the standalone uninstaller, and the embedded schema 1 manifest under `Quilldove-windows-setup-v2.4.0/`;
- `Quilldove-2.4.0-win-x64-portable.zip` — optional portable download;
- `Quilldove-Update.json` — standalone Windows manifest, schema 2:

```json
{
  "schema": 2,
  "version": "2.4.0",
  "installer": {
    "name": "Quilldove-windows-setup-v2.4.0.zip",
    "size": 87269379,
    "sha256": "420b009aba82130c8048052c11a9748aaa5a2af3b231f83cff4abb2f6ec73105",
    "entry": "Quilldove-windows-setup-v2.4.0/Quilldove-Setup-2.4.0-win-x64.exe",
    "entry_size": 44256485,
    "entry_sha256": "9c16e871fd2dbf361e6215e04d2c2681bcd1b328711d89857d00ac2b73503d27"
  },
  "notes": "Quilldove 2.4.0：Windows 桌面版与独立卸载程序；Android 与 Windows 更新校验加固；两端新增本地昵称与头像；Windows 图标与移动端统一。"
}
```

The manifest must not reference an asset from a different Release, a non-HTTPS URL, an absolute local/UNC path, or an entry outside the expected versioned folder. The manifest must be attached separately and must not exist only inside the setup ZIP. Legacy schema 1 manifests (`installer.name` ending in `.exe`) remain supported for reading older releases.

## Verification status (2026-12-31)

- App icon: the 63,806-byte ICO contains 16, 20, 24, 32, 40, 48, 64, 128 and 256 px entries. The 32 px icon extracted from the installed desktop EXE, Setup and standalone uninstaller matches the new artwork; the rebuilt desktop window's title-bar icon was checked visually and the 512 px preview is `docs/screenshots/windows-icon.png`.
- WebView2 desktop window: home, reading, local image, formula and Mermaid rendering, editing/saving/reopening, local profile save, and real GitHub “already up to date” check.
- Exports on desktop: long PNG 1080 × 3437 visually inspected; Word DOCX structure parsed; PDF two A4 pages.
- Rebuilt schema 2 assets (2026-12-31): the setup suite ZIP was extracted, silently installed to a temporary directory, launched with version 2.4.0 / home checked, and removed with that temporary copy's own Inno uninstaller (the machine's separate existing installation was not touched). The standalone uninstaller returned exit code 4 when it detected multiple installations, which is the designed no-guess guard. The portable ZIP was extracted as a single top-level folder, launched, and created its local `data\`. `desktop/test.ps1` passed all 49 tests after the final changes.
- Standalone uninstaller (earlier single-install run, still applicable): confirm window checked at 150% DPI; silent run removed a per-user 2.4.0 test installation and its HKCU registration (exit 0) while sentinel files under both `%APPDATA%\Quilldove` and `%LOCALAPPDATA%\Quilldove` were preserved; no-install run returned 2 and an unknown argument returned 1.
- Update flow: a controlled local fixture release 9.9.9 with schema 2 and a fake setup ZIP (containing a fake Setup that writes a marker) exercised discovery, notes, outer ZIP download and size/SHA-256 verification, inner Setup extraction and hash verification, user-clicked install, installer launch, and app exit. The legacy schema 1 path remains in the service but was not separately re-run end-to-end in this round. A real published update has not been installed over 2.4.0 yet.
- Android 2.4.0 APK: signed build verified (`versionCode 20400`, v2/v3 signatures) and installed on an Android 15 x86_64 emulator; home, profile save, and real update check verified.

## Known limits

- Only Windows 11 x64 (build 26300) was tested on this machine. Windows 10 22H2 is declared as the minimum target via manifest and installer but was not separately tested on a Windows 10 machine.
- Executables and installer are unsigned; SmartScreen may warn. The WebView2 Runtime and Evergreen installer have their own Microsoft licensing/privacy terms.
- Desktop uses the shared editor and export semantics; complex table/formula editing limitations match the Android implementation. Android-only SAF/share-intent flows do not exist on desktop.
- The standalone uninstaller follows the installer's Inno Setup registration only; if no registration exists it does not search for leftover directories. It preserves local user data by design, and its silent mode returns 4 rather than guessing when multiple installations are registered.
- The public `v2.4.0` Release exists with the earlier Windows assets and no standalone update manifest. The rebuilt schema 2 assets described here are local and await replacing the two same-name ZIP assets and adding `Quilldove-Update.json`; the Android APK is unchanged. Do not assume the new assets have been uploaded until the Release is rechecked.
