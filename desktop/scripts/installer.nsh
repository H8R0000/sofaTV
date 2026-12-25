!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "sofaTV Desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SofaTV"
  ${EndIf}
!macroend

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  Var /GLOBAL wizardHandle
  ${IfNot} ${Silent}
    InitPluginsDir
    File "/oname=$PLUGINSDIR\Wizard.exe" "${PROJECT_DIR}\dist\installer\Wizard.exe"
    File "/oname=$PLUGINSDIR\plex400.ttf" "${PROJECT_DIR}\dist\installer\plex400.ttf"
    File "/oname=$PLUGINSDIR\plex600.ttf" "${PROJECT_DIR}\dist\installer\plex600.ttf"
    File "/oname=$PLUGINSDIR\plex-OFL.txt" "${PROJECT_DIR}\dist\installer\plex-OFL.txt"
    ReadRegStr $R1 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    System::Call 'kernel32::GetCurrentProcessId() i.r0'
    ${StdUtils.ExecShellWaitEx} $R2 $wizardHandle "$PLUGINSDIR\Wizard.exe" "open" '$0 "${VERSION}" "$R1" "$INSTDIR" ${APP_64_UNPACKED_SIZE}'
    ${If} $R2 != "ok"
      MessageBox MB_ICONSTOP "Не удалось открыть мастер установки SofaTV."
      SetErrorLevel 2
      Quit
    ${EndIf}
    ; StdUtils returns hProc:XXXXXXXX. Keep the original value for WaitForProcEx.
    StrCpy $R3 $wizardHandle "" 6
    waitForConfirmation:
      System::Call 'kernel32::WaitForSingleObject(p 0x$R3, i 100) i.r0'
      ${If} $0 != 258
        SetErrorLevel 1
        Quit
      ${EndIf}
      IfFileExists "$PLUGINSDIR\confirmed" 0 waitForConfirmation
    SetSilent silent
  ${EndIf}
!macroend

!macro customFiles_x64
  ${If} $wizardHandle != ""
    FileOpen $0 "$PLUGINSDIR\copied" w
    FileClose $0
  ${EndIf}
!macroend

!macro customInstall
  ${If} $wizardHandle != ""
    IfFileExists "$appExe" +3
      SetErrorLevel 2
      Quit
    ClearErrors
    FileOpen $0 "$PLUGINSDIR\finished" w
    IfErrors 0 +3
      SetErrorLevel 2
      Quit
    FileClose $0
    ${StdUtils.WaitForProcEx} $0 $wizardHandle
    ${If} $0 == 10
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    ${EndIf}
    !insertmacro quitSuccess
  ${EndIf}
!macroend
