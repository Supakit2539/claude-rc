; FACP Wiring Lab for Windows: the installer, made from dist/win-unpacked (electron-builder) by build.js:
;   makensis -DVERSION=1.0.0 -DSRC=<dist/win-unpacked> -DOUTFILE=<dist/FACP-Wiring-Lab-Setup-1.0.0.exe> build/setup.nsi
; Installs for the current user only (no admin rights) into %LOCALAPPDATA%\Programs\FACP Wiring Lab,
; with shortcuts on the desktop and in the Start menu and an entry in Settings > Apps for removing it.
; The work people saved (%APPDATA%\FACP Wiring Lab) is never touched, so installing over an old version keeps it.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
RequestExecutionLevel user

!define APP "FACP Wiring Lab"
!define EXE "FACP Wiring Lab.exe"
!define UNINST "Uninstall FACP Wiring Lab.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FACPWiringLab"

Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
BrandingText "${APP} ${VERSION}"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "setup-side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "setup-side.bmp"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "ติดตั้ง ${APP} ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "โปรแกรมฝึกต่อสาย ตั้งโปรแกรม และใช้งานตู้แจ้งเหตุเพลิงไหม้ Notifier NFS2-3030 / NFS2-640 / NFS-320$\r$\n$\r$\n• ติดตั้งให้ผู้ใช้คนนี้ ไม่ต้องใช้สิทธิ์ผู้ดูแลระบบ$\r$\n• ใช้งานได้โดยไม่ต้องต่ออินเทอร์เน็ต$\r$\n• ถ้าเคยติดตั้งไว้ จะติดตั้งทับเวอร์ชันเดิม งานที่บันทึกไว้ยังอยู่ครบ$\r$\n$\r$\nกด ถัดไป เพื่อเริ่มติดตั้ง"
!define MUI_WELCOMEPAGE_TITLE_3LINES
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "ติดตั้งเรียบร้อยแล้ว"
!define MUI_FINISHPAGE_TEXT "เปิดโปรแกรมได้จากไอคอน ${APP} บนหน้าจอ (เดสก์ท็อป) หรือในเมนู Start$\r$\n$\r$\nลบโปรแกรมได้ที่ การตั้งค่า › แอป"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "เปิดโปรแกรมเลย"
!insertmacro MUI_PAGE_FINISH

!define MUI_UNCONFIRMPAGE_TEXT_TOP "จะลบโปรแกรม ${APP} ออกจากเครื่องนี้ งานที่บันทึกไว้จะยังอยู่ ติดตั้งใหม่แล้วใช้ต่อได้"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Thai"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_THAI} "ProductName" "${APP}"
VIAddVersionKey /LANG=${LANG_THAI} "FileDescription" "ติดตั้ง ${APP}"
VIAddVersionKey /LANG=${LANG_THAI} "CompanyName" "${APP}"
VIAddVersionKey /LANG=${LANG_THAI} "LegalCopyright" "${APP}"
VIAddVersionKey /LANG=${LANG_THAI} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_THAI} "ProductVersion" "${VERSION}"

; the program must be closed before its files are replaced or removed
!macro WaitClosed
  retry:
    nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq ${EXE}" /NH | find /I "${EXE}"'
    Pop $0
    Pop $1
    ${If} $0 == 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "โปรแกรม ${APP} เปิดอยู่$\r$\nกรุณาปิดโปรแกรมก่อน แล้วกด ลองใหม่" /SD IDCANCEL IDRETRY retry
      Abort
    ${EndIf}
!macroend

Section "Install"
  !insertmacro WaitClosed
  SetOutPath "$INSTDIR"
  ; files of an older version that a newer one may not have
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${SRC}/*.*"
  WriteUninstaller "$INSTDIR\${UNINST}"
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "${APP}"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\${UNINST}"'
  WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '"$INSTDIR\${UNINST}" /S'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" $0
SectionEnd

Section "Uninstall"
  !insertmacro WaitClosed
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  ; only the program's own folder (it holds the program, never the saved work)
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    RMDir /r "$INSTDIR"
  ${Else}
    Delete "$INSTDIR\${UNINST}"
    RMDir "$INSTDIR"
  ${EndIf}
SectionEnd
