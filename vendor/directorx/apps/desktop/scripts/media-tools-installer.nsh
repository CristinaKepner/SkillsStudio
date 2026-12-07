!macro mediaToolsDetail english chinese
  ${If} $LANGUAGE == ${LANG_SIMPCHINESE}
  ${OrIf} $LANGUAGE == ${LANG_TRADCHINESE}
    DetailPrint "${chinese}"
  ${Else}
    DetailPrint "${english}"
  ${EndIf}
!macroend

!macro customInstall
  ; A machine-wide install or an elevated process may belong to a different
  ; account. In those cases each user prepares media tools at first launch.
  ${If} $installMode == "CurrentUser"
  ${AndIfNot} ${UAC_IsAdmin}
    Push $0
    Push $1
    SetDetailsPrint both
    !insertmacro mediaToolsDetail "Preparing video export tools..." "正在准备视频导出工具……"
    ReadEnvStr $0 "ELECTRON_RUN_AS_NODE"
    System::Call 'kernel32::SetEnvironmentVariableW(w "ELECTRON_RUN_AS_NODE", w "1") i.r1'
    ${If} $1 != 0
      ; The CLI bounds network and lock waits. A healthy download can be silent.
      nsExec::ExecToLog '"$appExe" "$INSTDIR\resources\app\out\media-tools-install.cjs"'
      Pop $1
      ${If} $0 == ""
        System::Call 'kernel32::SetEnvironmentVariableW(w "ELECTRON_RUN_AS_NODE", p 0)'
      ${Else}
        System::Call 'kernel32::SetEnvironmentVariableW(w "ELECTRON_RUN_AS_NODE", w r0)'
      ${EndIf}
    ${Else}
      StrCpy $1 "error"
    ${EndIf}
    ${If} $1 != "0"
      !insertmacro mediaToolsDetail "Video tools will be prepared the next time DirectorX opens." "下次打开 DirectorX 时将重新准备视频工具。"
    ${EndIf}
    SetDetailsPrint lastused
    ClearErrors
    Pop $1
    Pop $0
  ${EndIf}
!macroend
