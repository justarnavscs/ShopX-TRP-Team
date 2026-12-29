#ifndef AppVersion
  #error AppVersion must be supplied by the build
#endif
#ifndef Stage
  #error Stage must be supplied by the build
#endif
#ifndef OutDir
  #error OutDir must be supplied by the build
#endif
[Setup]
AppId={{D0C5AD52-14CF-460A-A9F6-0C0467CF236A}
AppName=ShopX TRP Team Host
AppVersion={#AppVersion}
AppPublisher=Studio ArnX
DefaultDirName={localappdata}\Programs\ShopX TRP Team Host
DefaultGroupName=ShopX TRP Team Host
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
DisableDirPage=yes
UsePreviousAppDir=yes
OutputDir={#OutDir}
OutputBaseFilename=ShopX-TRP-Team-Host-Windows-x64-Candidate
Compression=lzma2
SolidCompression=yes
CloseApplications=yes
RestartApplications=no
UninstallDisplayIcon={app}\node.exe
SetupLogging=yes
[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{autoprograms}\ShopX TRP Team Host"; Filename: "{app}\node.exe"; Parameters: """{app}\team\server.mjs"""; WorkingDir: "{app}"
