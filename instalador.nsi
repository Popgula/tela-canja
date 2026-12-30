Unicode true
!include MUI2.nsh
Name "Tela Canja"
OutFile "saida/Instalar Tela Canja.exe"
InstallDir "$LOCALAPPDATA\Programs\Tela Canja"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\TelaCanja"
!define MUI_ICON "icone.ico"
!define MUI_UNICON "icone.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tela Canja.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o Tela Canja agora"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"
VIProductVersion "2.2.0.0"
VIAddVersionKey /LANG=1046 "ProductName" "Tela Canja"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do Tela Canja"
VIAddVersionKey /LANG=1046 "FileVersion" "2.2.0"
VIAddVersionKey /LANG=1046 "LegalCopyright" ""
Section
  nsExec::Exec 'taskkill /IM "Tela Canja.exe" /F'
  Pop $0
  Sleep 600
  SetOutPath "$INSTDIR"
  File /r "saida/Tela Canja/*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  CreateShortCut "$DESKTOP\Tela Canja.lnk" "$INSTDIR\Tela Canja.exe"
  CreateShortCut "$SMPROGRAMS\Tela Canja.lnk" "$INSTDIR\Tela Canja.exe"
  WriteRegStr HKCU "Software\Classes\telacanja" "" "URL:Convite do Tela Canja"
  WriteRegStr HKCU "Software\Classes\telacanja" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\telacanja\DefaultIcon" "" "$INSTDIR\Tela Canja.exe,0"
  WriteRegStr HKCU "Software\Classes\telacanja\shell\open\command" "" '"$INSTDIR\Tela Canja.exe" "%1"'
  WriteRegStr HKCU "${CHAVE}" "DisplayName" "Tela Canja"
  WriteRegStr HKCU "${CHAVE}" "DisplayVersion" "2.2.0"
  WriteRegStr HKCU "${CHAVE}" "DisplayIcon" "$INSTDIR\Tela Canja.exe"
  WriteRegStr HKCU "${CHAVE}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CHAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKCU "${CHAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  nsExec::Exec 'taskkill /IM "Tela Canja.exe" /F'
  Pop $0
  Sleep 600
  Delete "$DESKTOP\Tela Canja.lnk"
  Delete "$SMPROGRAMS\Tela Canja.lnk"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.*"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Classes\telacanja"
  DeleteRegKey HKCU "${CHAVE}"
SectionEnd
