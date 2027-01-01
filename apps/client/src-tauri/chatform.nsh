; Tauri includes this before its first page. Extend the existing welcome page,
; which the stock installer skips in passive and silent mode.
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ChatFormWelcome
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ChatFormLeave
!define MUI_PAGE_UNINSTALLER_PREFIX ""
!insertmacro MUI_WELCOMEPAGE_INTERFACE
!undef MUI_PAGE_UNINSTALLER_PREFIX
!undef MUI_WELCOMEFINISHPAGE_BITMAP

Var ChatFormCheck
Var ChatFormStart
Var ChatFormDesktop

Function ChatFormWelcome
  ${GetOptions} $CMDLINE "/UPDATE" $0
  ${IfNot} ${Errors}
    Return
  ${EndIf}
  ${GetOptions} $CMDLINE "/NS" $0
  ${IfNot} ${Errors}
    Return
  ${EndIf}

  ; A manual upgrade can uninstall the old version before copying the new one.
  ; Remember only the shortcuts this installer made and the person kept.
  StrCpy $1 "Software\Microsoft\Windows\CurrentVersion\Uninstall\$(^Name)"
  ReadRegStr $0 SHCTX "$1" "UninstallString"
  ClearErrors
  ${If} $0 != ""
    ${If} ${FileExists} "$SMPROGRAMS\ChatForm.lnk"
      ReadRegDWORD $ChatFormStart SHCTX "$1" "ChatFormStart"
    ${EndIf}
    ${If} ${FileExists} "$DESKTOP\ChatForm.lnk"
      ReadRegDWORD $ChatFormDesktop SHCTX "$1" "ChatFormDesktop"
    ${EndIf}
    ClearErrors
    Return
  ${EndIf}

  ; Reserve the bottom of MUI's text column. Dialog units scale with Windows.
  ShowWindow $mui.WelcomePage.Text ${SW_HIDE}
  ${NSD_CreateLabel} 120u 45u 195u 86u "$(MUI_TEXT_WELCOME_INFO_TEXT)"
  Pop $0
  SetCtlColors $0 "" "transparent"
  ${NSD_CreateCheckBox} 120u 136u 195u 14u "Install ChatForm as a separate app"
  Pop $ChatFormCheck
  SetCtlColors $ChatFormCheck "" "transparent"
  ${NSD_SetState} $ChatFormCheck $ChatFormStart
  ${NSD_CreateLabel} 131u 153u 184u 32u "Adds Start menu and desktop shortcuts. Uses your Foundation sign-in."
  Pop $0
  SetCtlColors $0 "" "transparent"
FunctionEnd

Function ChatFormLeave
  ${If} $ChatFormCheck P<> 0
    ${NSD_GetState} $ChatFormCheck $ChatFormStart
    StrCpy $ChatFormDesktop $ChatFormStart
  ${EndIf}
FunctionEnd

!macro ChatFormCreate link state flag
  ${If} ${state} = ${BST_CHECKED}
  ${AndIfNot} ${FileExists} "${link}"
    ClearErrors
    CreateShortcut "${link}" "$INSTDIR\${MAINBINARYNAME}.exe" "--chatform" "$INSTDIR\chatform.ico"
    ${IfNot} ${Errors}
      !insertmacro SetLnkAppUserModelId "${link}"
      WriteRegDWORD SHCTX "${UNINSTKEY}" "${flag}" 1
    ${EndIf}
  ${EndIf}
!macroend

; End every program that runs from a file, now. Restart Manager names them; its
; own way to end one that has no window waits half a minute first.
!macro FoundationEndNow path
  !insertmacro RestartManager_StartSession $R0
  ${If} $R0 != ""
    !insertmacro RestartManager_RegisterFile $R0 "${path}"
    StrCpy $R2 32
    System::Alloc 21376 ; 32 of its RM_PROCESS_INFO, 668 bytes each, the process id first
    Pop $R3
    System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i R2R2, p R3, *i .r2) i .r0'
    ${If} $0 = 0
    ${AndIf} $R2 > 0
      IntOp $R2 $R2 - 1
      ${For} $R4 0 $R2
        IntOp $R5 $R4 * 668
        IntPtrOp $R5 $R3 + $R5
        System::Call '*$R5(i .R1)'
        System::Call 'kernel32::OpenProcess(i 0x100001, i 0, i R1) p .r1' ; to end it, and to wait for that
        ${If} $1 P<> 0
          System::Call 'kernel32::TerminateProcess(p r1, i 0)'
          System::Call 'kernel32::WaitForSingleObject(p r1, i 5000)'
          System::Call 'kernel32::CloseHandle(p r1)'
        ${EndIf}
      ${Next}
    ${EndIf}
    System::Free $R3
    !insertmacro RestartManager_EndSession $R0
  ${EndIf}
!macroend

; Foundation in the tray, then the Node it carries: its server, T3 and the
; sessions reader run from that file. Tauri's own check, which follows, looks for
; the main program only, and one of these left running held server\node.exe, so
; an update could stop half way. An update ends them; by hand it asks first.
!macro FoundationEnd
  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    !insertmacro FoundationEndNow "$INSTDIR\server\node.exe"
  ${EndIf}
  !insertmacro CheckIfAppIsRunning "$INSTDIR\server\node.exe" "${PRODUCTNAME}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro FoundationEnd
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${IfNot} ${Silent}
  ${AndIf} $PassiveMode <> 1
  ${AndIf} $UpdateMode <> 1
  ${AndIf} $NoShortcutMode <> 1
    ; Tauri's shortcut helper reads BUNDLEID at macro expansion.
    !define FOUNDATION_BUNDLE_ID "${BUNDLEID}"
    !define /redef BUNDLEID "co.normallab.foundation.chatform"
    !insertmacro ChatFormCreate "$SMPROGRAMS\ChatForm.lnk" $ChatFormStart ChatFormStart
    !insertmacro ChatFormCreate "$DESKTOP\ChatForm.lnk" $ChatFormDesktop ChatFormDesktop
    !define /redef BUNDLEID "${FOUNDATION_BUNDLE_ID}"
    !undef FOUNDATION_BUNDLE_ID
    ClearErrors
  ${EndIf}
!macroend

; Don't remove a shortcut if the person replaced it or changed its arguments.
!macro ChatFormRemove link state
  ${If} ${state} = 1
  ${AndIf} ${FileExists} "${link}"
    StrCpy $6 0
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
    ${If} $0 P<> 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
      ${If} $1 P<> 0
        ${IPersistFile::Load} $1 '("${link}",${STGM_READ}).r2'
        ${If} $2 = 0
          ${IShellLink::GetPath} $0 '(.r3,${NSIS_MAX_STRLEN},0,${SLGP_RAWPATH}).r2'
          ${IShellLink::GetArguments} $0 '(.r4,${NSIS_MAX_STRLEN}).r5'
          ${If} $2 = 0
          ${AndIf} $5 = 0
          ${AndIf} $3 == "$INSTDIR\${MAINBINARYNAME}.exe"
          ${AndIf} $4 S== "--chatform"
            StrCpy $6 1
          ${EndIf}
        ${EndIf}
        ${IUnknown::Release} $1 ""
      ${EndIf}
      ${IUnknown::Release} $0 ""
    ${EndIf}
    ${If} $6 = 1
      !insertmacro UnpinShortcut "${link}"
      Delete "${link}"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro FoundationEnd
  ; Tauri removes the registry key before POSTUNINSTALL.
  ReadRegDWORD $ChatFormStart SHCTX "${UNINSTKEY}" "ChatFormStart"
  ReadRegDWORD $ChatFormDesktop SHCTX "${UNINSTKEY}" "ChatFormDesktop"
  ClearErrors
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro ChatFormRemove "$SMPROGRAMS\ChatForm.lnk" $ChatFormStart
    !insertmacro ChatFormRemove "$DESKTOP\ChatForm.lnk" $ChatFormDesktop
  ${EndIf}
!macroend
