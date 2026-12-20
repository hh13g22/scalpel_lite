; Scalpel runs on Electron 32, which needs Windows 10 or newer. electron-builder's own
; checks already stop 32-bit Windows and Vista or older; this stops Windows 7 and 8.
; Nothing else is required: the app's native files use only DLLs that come with Windows.
!macro customInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Scalpel needs 64-bit Windows 10 or newer.$\r$\n$\r$\nScalpel 需要 64 位 Windows 10 或更新版本。" /SD IDOK
    Quit
  ${EndIf}
!macroend
