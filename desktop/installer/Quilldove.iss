; Quilldove Desktop · Inno Setup 6 installer definition
; Build with desktop\build.ps1, or directly from the repository root:
;   ISCC.exe /DStageDir=<published Quilldove folder> /DOutDir=<output folder> desktop\installer\Quilldove.iss

#ifndef AppVersion
  #define AppVersion "2.4.0"
#endif
#ifndef VersionQuad
  #define VersionQuad "2.4.0.0"
#endif
#ifndef StageDir
  #define StageDir "..\..\out\stage\Quilldove"
#endif
#ifndef OutDir
  #define OutDir "..\..\out\release"
#endif

[Setup]
AppId={{8C3D2B7E-5A4F-4E91-9D3A-6F0B7C2A1E45}
AppName=Quilldove
AppVersion={#AppVersion}
AppVerName=Quilldove {#AppVersion}
AppPublisher=Oscolligraph
AppPublisherURL=https://github.com/Oscolligraph/quilldove
AppSupportURL=https://github.com/Oscolligraph/quilldove/issues
AppUpdatesURL=https://github.com/Oscolligraph/quilldove/releases
VersionInfoDescription=Quilldove Desktop installer
VersionInfoCompany=Oscolligraph
VersionInfoProductName=Quilldove
VersionInfoProductVersion={#AppVersion}
VersionInfoVersion={#VersionQuad}
DefaultDirName={autopf}\Quilldove
DefaultGroupName=Quilldove
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19045
OutputDir={#OutDir}
OutputBaseFilename=Quilldove-Setup-{#AppVersion}-win-x64
SetupIconFile=..\src\Quilldove.Desktop\Assets\quilldove.ico
UninstallDisplayIcon={app}\Quilldove.exe
LicenseFile=..\..\LICENSE
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UsePreviousAppDir=yes
UsePreviousGroup=yes
AllowNoIcons=yes
SetupLogging=yes
AppMutex=Quilldove.Desktop.SingleInstance

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Quilldove"; Filename: "{app}\Quilldove.exe"
Name: "{group}\{cm:UninstallProgram,Quilldove}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Quilldove"; Filename: "{app}\Quilldove.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Quilldove.exe"; Description: "{cm:LaunchProgram,Quilldove}"; Flags: nowait postinstall skipifsilent
