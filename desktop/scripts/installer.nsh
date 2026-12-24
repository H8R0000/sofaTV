!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customPageAfterChangeDir
  Var previousVersion
  Page custom sofaConfirm

  Function sofaConfirm
    ReadRegStr $previousVersion HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Quit
    ${EndIf}
    GetDlgItem $1 $HWNDPARENT 1
    ${If} $previousVersion == ""
      !insertmacro MUI_HEADER_TEXT "Установка sofaTV Desktop ${VERSION}" "Для текущего пользователя Windows"
      ${NSD_CreateLabel} 0 6u 100% 30u "Все файлы уже в установщике. После установки ярлык sofaTV появится на рабочем столе и в меню «Пуск»."
      Pop $0
      SendMessage $1 ${WM_SETTEXT} 0 "STR:Установить"
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Заменить sofaTV Desktop?" "Установлена версия $previousVersion. Версия в пакете — ${VERSION}."
      ${NSD_CreateLabel} 0 6u 100% 34u "Мастер удалит версию $previousVersion и установит ${VERSION}. Адрес сервера, профиль и разрешения сохранятся."
      Pop $0
      SendMessage $1 ${WM_SETTEXT} 0 "STR:Заменить"
    ${EndIf}
    ${NSD_CreateLabel} 0 46u 100% 12u "Папка установки"
    Pop $0
    ${NSD_CreateLabel} 0 60u 100% 30u "$INSTDIR"
    Pop $0
    ${NSD_CreateLabel} 0 104u 100% 24u "Отменить установку можно до начала копирования файлов."
    Pop $0
    nsDialogs::Show
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_SHOW sofaInstalling
  Function sofaInstalling
    GetDlgItem $0 $HWNDPARENT 2
    ShowWindow $0 ${SW_HIDE}
    ${If} $previousVersion == ""
      !insertmacro MUI_HEADER_TEXT "Установка sofaTV Desktop ${VERSION}" "Распаковываем файлы приложения…"
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Обновление sofaTV Desktop" "Заменяем версию $previousVersion на ${VERSION}…"
    ${EndIf}
  FunctionEnd
!macroend

!macro customFiles_x64
  ${IfNot} ${Silent}
    !insertmacro MUI_HEADER_TEXT "Завершение установки" "Сохраняем настройки установки и создаём ярлыки…"
  ${EndIf}
!macroend
