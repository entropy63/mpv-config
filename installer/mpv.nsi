; Installer for one person, without administrator rights. Made by build.js, which gives FILES (the folder to pack), VERSION and OUT.
Unicode true
SetCompressor /SOLID lzma
!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include Sections.nsh
!include WinVer.nsh
!include x64.nsh

Name "mpv"
OutFile "${OUT}"
ManifestDPIAware true
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\mpv"
InstallDirRegKey HKCU "Software\mpv-config" "Folder"
BrandingText "mpv 0.42 with its own look, ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "mpv"
VIAddVersionKey FileDescription "Installer of mpv 0.42 with its own look"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey LegalCopyright "mpv: GNU GPL"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\mpv-config"

!define MUI_ICON "mpv.ico"
!define MUI_UNICON "mpv.ico"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\mpv.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open mpv"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro NOT_OPEN
  ${Do}
    ${IfNot} ${FileExists} "$INSTDIR\mpv.exe"
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $0 "$INSTDIR\mpv.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "mpv is open, or this folder cannot be written to.$\n$\nClose mpv and try again." /SD IDCANCEL IDRETRY +3
    SetErrorLevel 2
    Abort
  ${Loop}
!macroend

Section "mpv" SecMain
  SectionIn RO
  !insertmacro NOT_OPEN
  ; An mpv of the person's own in this folder: its settings are kept aside, whole.
  ${If} ${FileExists} "$INSTDIR\portable_config\*.*"
    ${If} ${FileExists} "$INSTDIR\uninstall-mpv.exe"
      CreateDirectory "$INSTDIR\portable_config\before-update"
      CopyFiles /SILENT "$INSTDIR\portable_config\mpv.conf" "$INSTDIR\portable_config\before-update\mpv.conf"
      CopyFiles /SILENT "$INSTDIR\portable_config\input.conf" "$INSTDIR\portable_config\before-update\input.conf"
    ${Else}
      StrCpy $1 1
      ${While} ${FileExists} "$INSTDIR\portable_config-yours-$1\*.*"
        IntOp $1 $1 + 1
      ${EndWhile}
      ClearErrors
      Rename "$INSTDIR\portable_config" "$INSTDIR\portable_config-yours-$1"
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONSTOP "The settings that are in this folder could not be kept aside, so nothing was changed." /SD IDOK
        SetErrorLevel 2
        Abort
      ${EndIf}
    ${EndIf}
  ${EndIf}
  SetOverwrite on
  ClearErrors
  SetOutPath "$INSTDIR"
  File /r "${FILES}\*.*"
  WriteUninstaller "$INSTDIR\uninstall-mpv.exe"
  WriteRegStr HKCU "Software\mpv-config" "Folder" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "mpv (own look)"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "entropy63"
  WriteRegStr HKCU "${UNINST}" "URLInfoAbout" "https://github.com/entropy63/mpv-config"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\mpv.exe"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\uninstall-mpv.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\uninstall-mpv.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" $0
SectionEnd

Section "Start menu" SecStart
  CreateShortcut "$SMPROGRAMS\mpv (own look).lnk" "$INSTDIR\mpv.exe"
SectionEnd

Section /o "Desktop shortcut" SecDesk
  CreateShortcut "$DESKTOP\mpv (own look).lnk" "$INSTDIR\mpv.exe"
SectionEnd

Section "Open videos with mpv" SecVideos
  nsExec::ExecToLog '"$INSTDIR\mpv.com" --no-config --register'
  Pop $0
  ${If} $0 == 0
    WriteRegDWORD HKCU "Software\mpv-config" "Registered" 1
    ; mpv lists itself as an app of its own too; one entry is enough
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\mpv"
  ${EndIf}
SectionEnd

LangString DescMain ${LANG_ENGLISH} "The player with its pages, menus and settings."
LangString DescStart ${LANG_ENGLISH} "An entry in the Start menu."
LangString DescDesk ${LANG_ENGLISH} "A shortcut on the desktop."
LangString DescVideos ${LANG_ENGLISH} "Lists mpv under Open with and Default apps. Windows asks you before anything opens with it by itself."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} $(DescMain)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStart} $(DescStart)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesk} $(DescDesk)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecVideos} $(DescVideos)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "This mpv needs 64-bit Windows 10 or 11." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  ; Another mpv is offered for videos already: that stays as it is unless one ticks it here.
  SetRegView 64
  ReadRegStr $0 HKLM "Software\RegisteredApplications" "mpv"
  ReadRegStr $1 HKCU "Software\RegisteredApplications" "mpv"
  ReadRegDWORD $2 HKCU "Software\mpv-config" "Registered"
  ${If} "$0$1" != ""
  ${AndIf} $2 != 1
    !insertmacro UnselectSection ${SecVideos}
  ${EndIf}
FunctionEnd

Function un.onInit
  SetRegView 64
FunctionEnd

Section "Uninstall"
  ${IfNot} ${FileExists} "$INSTDIR\mpv.exe"
  ${OrIfNot} ${FileExists} "$INSTDIR\portable_config\scripts\home\main.lua"
    MessageBox MB_OK|MB_ICONSTOP "mpv is not in this folder any more." /SD IDOK
  ${EndIf}
  !insertmacro NOT_OPEN
  ReadRegDWORD $0 HKCU "Software\mpv-config" "Registered"
  ${If} $0 == 1
    nsExec::ExecToLog '"$INSTDIR\mpv.com" --no-config --unregister'
    Pop $0
  ${EndIf}
  ; Only what was installed, one by one: other files in the folder stay.
  !include "${LIST}"
  RMDir /r "$INSTDIR\portable_config\shaders\cache"
  RMDir "$INSTDIR\portable_config\shaders"
  RMDir /r "$INSTDIR\portable_config\cache"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your history, settings and the subtitles you added?$\n$\nYour videos are not touched." /SD IDNO IDNO keep
    RMDir /r "$INSTDIR\portable_config\saved"
    RMDir /r "$INSTDIR\portable_config\watch_later"
    RMDir /r "$INSTDIR\portable_config\before-update"
    Delete "$INSTDIR\portable_config\persistent_config.json"
  keep:
  RMDir "$INSTDIR\portable_config"
  Delete "$SMPROGRAMS\mpv (own look).lnk"
  Delete "$DESKTOP\mpv (own look).lnk"
  DeleteRegKey HKCU "${UNINST}"
  DeleteRegKey HKCU "Software\mpv-config"
  Delete "$INSTDIR\uninstall-mpv.exe"
  RMDir "$INSTDIR"
SectionEnd
