; JARVIS NSIS Installer Customization
; Minimal customization - only page macros and functions

!include "MUI2.nsh"

; Directory page
!insertmacro MUI_PAGE_DIRECTORY

; Install page
!insertmacro MUI_PAGE_INSTFILES

; Finish page
!insertmacro MUI_PAGE_FINISH

; Language
!insertmacro MUI_LANGUAGE "English"

; Custom sections (optional)
Section "JARVIS Core" SecCore
  SectionIn RO
  ; Core files installed by electron-builder
SectionEnd

; Post-install message
Function .onInstSuccess
  DetailPrint "JARVIS installed successfully!"
  DetailPrint "Launch JARVIS from the Start Menu or Desktop shortcut."
FunctionEnd

; Uninstaller
Function un.onUninstSuccess
  DetailPrint "JARVIS uninstalled successfully!"
FunctionEnd