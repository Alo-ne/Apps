Unicode true
!include MUI2.nsh
!include LogicLib.nsh

!define NAME "AloneMail"
!define EXE "alone-mail.exe"
!define APP_DIR "$LOCALAPPDATA\Programs\alone-mail"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\alone-mail"
!define WEBVIEW_KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Name "${NAME}"
OutFile "..\bin\AloneMail-Setup.exe"
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma

!define MUI_ICON "..\bin\icon.ico"
!define MUI_UNICON "..\bin\icon.ico"
!define MUI_FINISHPAGE_RUN "${APP_DIR}\${EXE}"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro CloseApp
  nsExec::Exec 'taskkill /F /IM ${EXE}'
  Sleep 500
!macroend

Section
  !insertmacro CloseApp
  SetOutPath "${APP_DIR}"
  File "/oname=${EXE}" "..\bin\alone-mail-windows-amd64.exe"

  ReadRegStr $0 HKLM "${WEBVIEW_KEY}" "pv"
  ReadRegStr $1 HKCU "${WEBVIEW_KEY}" "pv"
  ${If} "$0$1" == ""
    File "/oname=$PLUGINSDIR\webview.exe" "..\bin\MicrosoftEdgeWebview2Setup.exe"
    ExecWait '"$PLUGINSDIR\webview.exe" /silent /install'
  ${EndIf}

  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "${APP_DIR}\${EXE}"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "${APP_DIR}\${EXE}"
  WriteUninstaller "${APP_DIR}\uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "${APP_DIR}\${EXE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "alo.ne"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"${APP_DIR}\uninstall.exe"'
SectionEnd

Section Uninstall
  !insertmacro CloseApp
  RMDir /r "${APP_DIR}"
  RMDir /r "$APPDATA\alone-mail"
  RMDir /r "$APPDATA\${EXE}"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
SectionEnd
