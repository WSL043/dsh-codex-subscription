export const STYLE = `
.codexDraftMedia{display:flex;flex-wrap:wrap;gap:4px 12px;padding-block:3px;flex-basis:100%;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexDraftMedia>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:100%}
.codexDraftMedia>span[data-skipped=true]{color:var(--dsw-alias-state-warning,#bb8029)}
.codexActivityButton{display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:4px;border:0;border-radius:8px;color:var(--dsw-alias-label-secondary);background:transparent;cursor:pointer;font-size:12px}
.codexActivityButton:hover,.codexActivityButton[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.codexTaskPanel.codexQuotaPopover[popover]{width:min(336px,calc(100vw - 24px));max-height:min(460px,70vh);overflow:auto;padding:8px 14px;line-height:20px;font-size:13px;font-variant-numeric:tabular-nums;border-radius:14px;overflow-wrap:anywhere;overscroll-behavior:contain}
.codexTaskPanel>header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:6px}
.codexTaskPanel button{border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;padding:4px;border-radius:7px}
.codexTaskPanel>header button{display:grid;place-items:center;color:var(--dsw-alias-label-secondary)}
.codexTaskPanel button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.codexTaskPanel>*+*{display:block;padding-block:7px;border-top:1px solid var(--dsw-alias-border-l2)}
.codexTaskPanel>.codexInlineStats{display:flex}
.codexTaskPanel>.codexInlineStats+.codexInlineStats{border-top:0}
.codexTaskPanel>.codexInlineStats time{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.codexTaskPanel summary{cursor:pointer}
@media(max-width:560px){.codexActivityButton span{display:none}}
.codexBudgetPreview{display:grid;gap:2px;font-size:12px;line-height:18px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.codexBudgetPreview>.codexSubscriptionPreferenceLabel{font:inherit;color:inherit}
.codexSettingsSearch{padding:8px 0 4px;position:relative}
.codexSettingsSearch input,.codexPickerFilter input[type=search]{box-sizing:border-box;min-width:0;width:100%;padding:9px 12px;border:1px solid var(--dsw-alias-border-l2,#8885);background:var(--dsw-alias-bg-layer-2,transparent);color:inherit;border-radius:10px;font:inherit}
.codexSettingsSearch>div{max-height:min(240px,35vh);overflow:auto;display:grid;padding:6px 0;gap:3px}
.codexSettingsSearch button,.codexInlineStats,.codexPickerFilter{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.codexSettingsSearch button,.codexInlineStats button,.codexPickerFilter button{border:none;background:transparent;color:inherit;text-align:start;border-radius:7px;padding:6px;cursor:pointer;font:inherit}
.codexSettingsSearch button:hover{background:var(--dsw-alias-bg-layer-2,#80808017)}
.codexInlineStats,.codexSettingsSearch small{font-size:12px;color:var(--dsw-alias-label-secondary)}
.codexEffortChoices{display:flex;align-items:center;justify-content:flex-end;gap:6px;max-width:100%;min-width:0}
.codexEffortChoices .codexSubscriptionContextTrigger:first-child:not(:last-child){min-width:0;max-width:min(186px,42vw)}
.codexEffortChoices .codexSubscriptionContextTrigger>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.codexEffortChoices .codexSubscriptionContextTrigger svg{flex:none}
.codexEffortDefaults .codexSubscriptionPreferenceCopy{flex:1 1 130px}
.dcsMenu:has([role=menuitemcheckbox]){min-width:min(176px,calc(100vw - 32px));max-height:min(390px,calc(100vh - 32px))}
@media(max-width:430px){.codexEffortChoices{margin-inline-start:auto}}
.dcsMenu:has([role=menuitemcheckbox]) button{min-height:30px;padding-inline:10px}
.dcsMenu:has([role=menuitemcheckbox]) button[role=menuitem]{justify-content:center}
.codexPickerFilter label{display:flex;align-items:center;gap:6px;padding:6px 5px;cursor:pointer;overflow-wrap:anywhere}
.codexPickerFilter{padding:6px 0;font-size:13px}
.codexSubscription :focus-visible{outline:2px solid var(--dsw-alias-label-primary,currentColor);outline-offset:2px}
.codexSubscription .codexSubscriptionPreferenceCopy{min-width:0;overflow-wrap:anywhere}
.codexSubscription .codexSettingsTabs{overflow-x:auto;scrollbar-width:thin}
.codexSubscription .codexSettingsTabs [role=tab]{flex-shrink:0}
.codexVoiceCounter,.codexSleepCounter{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;color:inherit}
.codexSleepCounter{border-radius:12px;padding:3px 8px;cursor:pointer;border:1px solid #80808050;background:transparent}
@media(max-width:540px){.codexSleepCounter span{display:none}.codexSubscription .codexSubscriptionPreference{flex-wrap:wrap}.codexSubscription .codexSubscriptionContextTrigger{max-width:100%}}
@media(prefers-reduced-motion:reduce){.codexSubscription *{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}

.codexModelSelectBolt{display:block;flex:none;width:14px;height:14px;color:var(--dsw-alias-label-primary)}
.codexModelInlineLabel{display:inline}
.codexModelInlineLabel>.codexModelSelectBolt{display:inline-block;vertical-align:-2px;margin-inline-end:4px}
.codexModelInlineLabel[data-placement=trigger]>.codexModelCatalogBadge{margin-inline-end:4px}
.codexModelInlineLabel:not([data-placement=trigger])>.codexModelCatalogBadge{margin-inline-start:4px}
.codexModelCatalogBadge{font-size:11px;line-height:16px;padding:0 3px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.codexModelSelectMenu{inset:auto;margin:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-sizing:border-box;position:fixed;display:flex;flex-direction:column;width:max-content;min-width:min(240px,calc(100vw - 32px));max-width:min(420px,calc(100vw - 32px));max-height:min(360px,calc(100vh - 32px));padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);overflow:hidden}
.codexModelOptionsMenu{border:0;overflow:auto}
.codexModelSelectCell{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:auto;min-width:100%;height:34px;padding:0 8px;border:none;border-radius:var(--dsw-radius-md);outline:none;background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;text-align:left;cursor:pointer}
.codexModelSelectCell:hover:not(:disabled),.codexModelSelectCell:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.codexModelSelectCell:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}
.codexModelSelectCellLabel{flex:none;white-space:nowrap}
.codexModelSelectCellValue{flex:auto;min-width:0;overflow:hidden;color:var(--dsw-alias-label-tertiary);text-align:right;text-overflow:ellipsis;white-space:nowrap}
.codexModelSelectCellChevron{flex:none;width:12px;height:12px;color:var(--dsw-alias-menu-icon)}
.codexModelSelectOption{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:auto;min-width:100%;min-height:34px;padding:5px 7px;border:none;border-radius:var(--dsw-radius-md);outline:none;background:transparent;color:inherit;text-align:left;cursor:pointer}
.codexModelSelectOption:hover:not(:disabled),.codexModelSelectOption:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.codexModelSelectOption:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}
.codexModelSelectOptionCopy{display:flex;flex:1;flex-direction:column;min-width:0}
.codexModelSelectOptionName{overflow:hidden;color:inherit;font-size:13px;font-weight:400;line-height:18px;text-overflow:ellipsis;white-space:nowrap}
.codexModelSelectCheck{display:grid;place-items:center;flex:0 0 14px;color:var(--dsw-alias-label-primary)}
.codexModelSelectCheck svg{width:14px;height:14px}

.codexSubscription[data-embedded=true]{max-width:960px}
.codexQuotaSettingsLink{display:block;width:100%;margin-top:8px;padding:8px 0 0;border:0;border-top:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-link,var(--dsw-alias-label-primary));font:inherit;text-align:start;cursor:pointer}
.codexQuotaSettingsLink:hover{text-decoration:underline}
.codexQuotaSettingsLink:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:3px;border-radius:2px}
.codexSubscriptionAdvancedPreferences{display:flex;flex-direction:column;gap:10px}
.codexSubscriptionAdvancedPreferences[data-others-off=true]>[data-governed=true]{opacity:.55;transition:opacity .15s}
.codexSubscriptionSearchChoices.codexSubscriptionQuotaModes{display:flex;flex:0 0 auto;gap:0;grid-template-columns:none}
.codexSubscriptionWebProviderTrigger{max-width:100%}
.codexSubscriptionWebProviderTrigger>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.codexSubscriptionSettingsDisclosure>summary>.codexSubscriptionPreferenceHint{margin-left:auto;font-weight:400}
.codexComposerQuota[data-warning=true]{color:var(--dsw-alias-state-error-primary)}
.codexComposerQuota[data-warning=true] progress{accent-color:var(--dsw-alias-state-error-primary)}
.codexComposerQuota[data-warning=true] progress::-webkit-progress-value{background:var(--dsw-alias-state-error-primary)}
.codexQuotaThresholds{display:flex;gap:14px;flex-wrap:wrap;font-size:12px}.codexQuotaThresholds label{display:flex;align-items:center;gap:5px}.codexQuotaThresholds input{width:64px}.codexQuotaThresholds [role=alert]{color:var(--dsw-alias-label-error)}
.codexImagePreference{align-items:flex-start;padding:10px 0}
.codexImagePreference>.codexSubscriptionPreferenceCopy{flex:1;min-width:0}
.codexImagePreference .codexSubscriptionPreferenceHint{max-width:none}
.codexImagePreference>.codexSubscriptionContextTrigger{flex:none;max-width:55%}
.codexSubscription{display:flex;flex-direction:column;gap:10px;max-width:720px;color:var(--dsw-alias-label-primary);container-type:inline-size}
.codexSubscription h2,.codexSubscription h3,.codexSubscription p{margin:0}
.codexSubscriptionHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.codexSubscription h2{font-size:16px;line-height:24px;font-weight:500}
.codexSubscription h3{font-size:14px;line-height:22px;font-weight:500}
.codexSubscriptionCard{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.codexSubscriptionUsageCard{padding:12px 14px;gap:9px}
.codexSubscriptionPreferencesCard{padding:12px 14px;gap:10px}
.codexCustomInstructions{display:grid;gap:6px;font-size:13px}
.codexCustomInstructions textarea{box-sizing:border-box;width:100%;min-height:64px;resize:vertical;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;font:inherit;padding:6px 8px}
.codexCustomInstructions textarea:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.codexCustomInstructions>.dcsButton{justify-self:end}
.codexSubscriptionPreference{min-height:32px;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.codexSubscriptionPreferenceCopy{display:flex;min-width:0;flex-direction:column;gap:2px}
.codexSubscriptionPreferenceLabel{display:flex;align-items:center;gap:6px}
.codexSubscriptionPreference>.codexSubscriptionPreferenceCopy{flex:1 1 240px}
.codexSubscriptionPreferenceHint{max-width:none;font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionPreferenceStack>.codexSubscriptionQuotaModes{flex:1 1 100%;margin-left:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.codexSubscriptionPreferenceStack .codexSubscriptionQuotaMode{min-height:30px;padding:4px 8px;text-align:center;white-space:normal;line-height:16px}
.codexSubscriptionPreferenceLabel small{padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-tertiary);font-size:10px;font-weight:500;line-height:16px}
@container (max-width:560px){.codexSubscriptionPreferenceStack>.codexSubscriptionQuotaModes{grid-auto-flow:row;grid-template-columns:repeat(2,minmax(0,1fr))}}
.codexSubscriptionModeNote{flex:1 1 100%;padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionModeNote[data-danger=true]{background:color-mix(in srgb,var(--dsw-alias-label-danger,#d92d20) 12%,transparent);color:var(--dsw-alias-label-danger,#d92d20)}
.codexSubscriptionQuotaModes{display:flex;flex-wrap:wrap;max-width:100%;align-items:center;gap:3px;padding:2px;border-radius:9px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionQuotaMode{position:relative;display:flex;align-items:center;justify-content:center;min-height:26px;padding:0 9px;border-radius:7px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap}
.codexSubscriptionQuotaMode small{margin-left:3px;font-size:9px;line-height:1;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionQuotaMode:has(input:checked),.codexSubscriptionQuotaMode[data-active=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l3)}
.codexSubscriptionQuotaMode:has(input:focus-visible),button.codexSubscriptionQuotaMode:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:1px}
button.codexSubscriptionQuotaMode{border:0;background:transparent;font:inherit}
.codexSubscriptionQuotaMode:has(input:disabled){cursor:not-allowed;opacity:.5}
.codexSubscriptionQuotaMode input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.codexSubscriptionContext{display:flex;flex-direction:column;gap:8px}
.codexSubscriptionPickerSetting{display:flex;flex-direction:column;gap:8px}
.codexSubscriptionContextHead{font-size:13px;line-height:20px;display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.codexSubscriptionContextCopy{display:flex;min-width:0;flex:1;flex-direction:column;gap:2px}
.codexSubscriptionContextHint{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionContextTrigger{height:32px;min-width:108px;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;padding:0 10px 0 12px;border:0;border-radius:999px;outline:0;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.codexSubscriptionContextTrigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.codexSubscriptionContextTrigger:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-l3)}
.codexSubscriptionContextTrigger:disabled{color:var(--dsw-alias-label-dimmed);cursor:not-allowed}
.codexSubscriptionContextTrigger svg{color:var(--dsw-alias-label-tertiary);transition:transform 120ms var(--ds-ease-in-out)}
.codexSubscriptionContextTrigger[aria-expanded=true] svg{transform:rotate(180deg)}
.codexSubscriptionContextModels{display:flex;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionContextModel{min-height:42px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionContextModel:last-child{border-bottom:0}
.codexSubscriptionContextModelCopy{display:flex;min-width:0;flex-direction:column}
.codexSubscriptionContextModelCopy strong{font-size:12px;line-height:18px;font-weight:500}
.codexSubscriptionContextModelCopy span{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionContextInput{width:116px}
.codexSubscriptionSearch{display:flex;flex-direction:column;gap:2px}
.codexSubscriptionDivider{height:1px;background:var(--dsw-alias-border-l2)}
.codexSubscriptionQuotaModes[data-saving=true] .codexSubscriptionQuotaMode:has(input:disabled){cursor:wait;opacity:1}
.codexSubscriptionSearchChoices[data-saving=true] .codexSubscriptionQuotaMode:has(input:disabled){cursor:wait;opacity:1}
.codexSubscriptionAccountRow,.codexSubscriptionSectionHead{display:flex;align-items:center;justify-content:space-between;gap:12px}
.codexSubscriptionStatus{display:flex;align-items:center;gap:8px;font-size:14px;line-height:22px;font-weight:500}
.codexSubscriptionAccounts{display:flex;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionAccount{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:42px;border-bottom:1px solid var(--dsw-alias-border-l2);font-size:13px}
.codexSubscriptionAccount:last-child{border-bottom:0}
.codexSubscriptionAccountMain{display:flex;flex-direction:column;gap:2px;padding:6px 0;min-width:0}
.codexSubscriptionAccountQuota{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:12px;color:var(--dsw-alias-text-l2)}
.codexSubscriptionAccount[data-active=true] .codexSubscriptionEmail,.codexSubscriptionAccount[data-active=true]>span{font-weight:600}
.codexSubscriptionEmail{max-width:100%;overflow:hidden;padding:2px 4px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.codexSubscriptionEmail:hover{background:var(--dsw-alias-interactive-bg-hover)}
.codexSubscriptionEmail:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:1px}
.codexSubscriptionFlow label{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionDot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-dimmed)}
.codexSubscriptionDot[data-state=connected]{background:var(--dsw-alias-state-success-primary)}
.codexSubscriptionDot[data-state=disconnected]{background:var(--dsw-alias-state-error-primary)}
.codexSubscriptionActions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.codexSubscriptionFlow{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border-radius:10px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionFlow p{font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionCode{width:max-content;max-width:100%;font:600 16px/22px ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:.08em;overflow-wrap:anywhere}
.codexSubscriptionError{font-size:13px;line-height:20px;color:var(--dsw-alias-state-error-primary)}
.codexSubscriptionInput{width:100%;box-sizing:border-box}
.codexSubscriptionRecover{display:flex;align-items:center;justify-content:space-between;gap:12px}
.codexSubscriptionRecover .codexSubscriptionError{flex:1}
.codexSubscriptionRecover button{flex:0 0 auto}
.codexSubscriptionDiagnostics{color:var(--dsw-alias-label-secondary)}.codexSubscriptionDiagnostics h3{color:var(--dsw-alias-label-primary)}
.codexSubscriptionDiagnostics ul{margin:0;padding-left:18px;font-size:13px;line-height:20px}
.codexSubscriptionDiagnostics li+li{margin-top:6px}
.codexSubscriptionDiagnostics li strong{font-weight:600;color:var(--dsw-alias-label-primary)}
.codexSubscriptionDiagnostics [role=status]>p{margin:0;font-size:13px}
.codexSubscriptionDiagnostics pre{max-height:240px;margin:0;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-module-platform);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/17px ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionLink{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:0 13px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;text-decoration:none;white-space:nowrap}
.codexSubscriptionLink:hover{background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionLink:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:2px}
.codexSubscriptionSectionTitle{display:flex;flex:1;min-width:0;flex-direction:column;gap:2px}
.codexSubscriptionFreshness{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionFreshness[data-stale=true]{color:var(--dsw-alias-label-secondary)}
.codexSubscriptionRefresh{flex:0 0 auto;min-width:72px;width:max-content;white-space:nowrap!important;word-break:keep-all!important;overflow-wrap:normal!important;writing-mode:horizontal-tb!important}
.codexSubscriptionRefresh *{white-space:nowrap!important;word-break:keep-all!important;writing-mode:horizontal-tb!important}
.codexSubscriptionEmpty{padding:18px;border:1px dashed var(--dsw-alias-border-l3);border-radius:10px;text-align:center;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionHistory{margin-top:10px;border-top:1px solid var(--dsw-alias-border-l3);padding-top:8px}
.codexSubscriptionHistoryToolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:8px 0 6px}
.codexSubscriptionHistoryBuckets{flex:0 0 auto}
.codexSubscriptionHistoryRefresh{margin:0 0 0 auto;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.codexSubscriptionHistoryRefresh:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.codexSubscriptionHistoryRefresh:disabled{opacity:.5;cursor:default}
.codexSubscriptionHistory>summary{cursor:pointer;font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionHistoryPeriods{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px}
.codexSubscriptionHistoryPeriods button{height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l3);border-radius:13px;background:transparent;color:inherit;font-size:12px;cursor:pointer}
.codexSubscriptionHistoryPeriods button[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-inverted)}
.codexSubscriptionHistoryPicker{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:6px 0 10px}
.codexSubscriptionHistoryTrigger{min-width:190px;max-width:100%;font-variant-numeric:tabular-nums}
.codexSubscriptionHistoryTriggerMeta{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-weight:500}
.codexSubscriptionHistoryPager{display:inline-flex;align-items:center;gap:4px}
.codexSubscriptionHistoryStep{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.codexSubscriptionHistoryStep:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.codexSubscriptionHistoryStep:disabled{opacity:.35;cursor:default}
.codexSubscriptionHistoryCount{min-width:44px;text-align:center;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.codexSubscriptionHistorySummary{margin:4px 0 8px;font-size:13px}
.codexSubscriptionHistoryGroup{margin:8px 0}
.codexSubscriptionHistoryGroup h4{margin:0 0 4px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionOverviewStats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:10px 0}
.codexSubscriptionOverviewStats div{padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.08))}
.codexSubscriptionOverviewStats dt{margin:0;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionOverviewStats dd{margin:2px 0 0;font-size:15px;font-weight:600}
.codexSubscriptionHeatmap{display:block;width:100%;max-width:520px;margin:6px 0 4px}
.codexSubscriptionHeatmap rect{fill:var(--dsw-alias-border-l3,rgba(127,127,127,.25))}
.codexSubscriptionHeatmap rect[data-level="1"]{fill:#0a84ff;fill-opacity:.3}
.codexSubscriptionHeatmap rect[data-level="2"]{fill:#0a84ff;fill-opacity:.5}
.codexSubscriptionHeatmap rect[data-level="3"]{fill:#0a84ff;fill-opacity:.75}
.codexSubscriptionHeatmap rect[data-level="4"]{fill:#0a84ff}
.codexSubscriptionHistoryRow{display:grid;grid-template-columns:minmax(80px,32%) 1fr 52px;align-items:center;gap:8px;font-size:12px;line-height:20px}
.codexSubscriptionHistoryKey{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.codexSubscriptionHistoryRow progress{width:100%;height:6px;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l3);accent-color:var(--dsw-alias-brand-primary,#3964fe);-webkit-appearance:none;appearance:none}
.codexSubscriptionHistoryRow progress::-webkit-progress-bar{background:var(--dsw-alias-border-l3);border-radius:999px}
.codexSubscriptionHistoryRow progress::-webkit-progress-value{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSubscriptionHistoryRow progress::-moz-progress-bar{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSubscriptionHistoryRow strong{text-align:right;font-weight:500}
.codexSubscriptionLimits{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:6px}
.codexSubscriptionLimit{min-width:0;border-radius:10px;padding:9px 12px;background:var(--dsw-alias-bg-module-platform);display:flex;flex-direction:column;gap:6px}
.codexSubscriptionLimitTop{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.codexSubscriptionLimitLabel{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionLimit strong{font:600 18px/24px ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-numeric:tabular-nums}
.codexSubscriptionLimit progress{width:100%;height:4px;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l3);accent-color:var(--dsw-alias-brand-primary,#3964fe);-webkit-appearance:none;appearance:none}
.codexSubscriptionLimit progress::-webkit-progress-bar{background:var(--dsw-alias-border-l3);border-radius:999px}
.codexSubscriptionLimit progress::-webkit-progress-value{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSubscriptionLimit progress::-moz-progress-bar{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSubscriptionLimitMeta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionLimitPeriod{display:flex;gap:8px;flex-wrap:wrap}
.codexSubscriptionSearch>.codexSubscriptionSearchOptions{margin-top:0;padding-top:2px;border-top:1px solid var(--dsw-alias-border-l2);font-size:12px}
.codexSubscriptionDivider+.codexSubscriptionDivider{display:none}
.codexSubscriptionPickerModels{display:flex;flex-direction:column;padding-block:4px}
.codexModelTools,.codexModelHidden,.codexModelEmpty,.codexSkydiveCheck{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}
.codexModelTools{justify-content:space-between;margin-bottom:10px}
.codexModelTools .dcsInput{flex:1 1 140px;min-width:0;gap:6px;color:var(--dsw-alias-label-tertiary)}
.codexModelTools .dcsInput input{width:0;font-size:13px}
.codexModelHidden{margin-inline-start:auto;color:var(--dsw-alias-label-secondary)}
.codexModelEmpty{justify-content:center;color:var(--dsw-alias-label-secondary);padding:14px 0}
.codexSubscriptionPickerModel{display:flex;align-items:center;gap:12px;min-height:40px;border-bottom:1px solid var(--dsw-alias-border-l2);font-size:13px}
.codexModelName{display:grid;gap:2px;flex:1;min-width:0;overflow-wrap:anywhere;padding:5px 0}
.codexModelCapabilities{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary)}
.codexModelCapabilities small{font-size:12px;border-radius:6px;padding:1px 6px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);min-width:24px;max-width:22vw;overflow-wrap:anywhere;text-align:center}
.codexSkydiveGuide{display:grid;gap:10px;font-size:13px;min-width:0;padding-bottom:10px}
.codexSkydiveGuide>.codexSubscriptionPreference{flex-wrap:wrap;gap:8px}
.codexSubscription .codexSkydiveGuide .codexSubscriptionQuotaMode,.codexSubscription .codexModelTools .codexSubscriptionQuotaMode{white-space:normal;overflow-wrap:anywhere;text-align:center;flex:auto;min-width:0;padding-block:3px;box-sizing:border-box}
.codexSkydiveSteps{display:grid;gap:5px;counter-reset:step;color:var(--dsw-alias-label-secondary);line-height:1.55;overflow-wrap:anywhere}
.codexSkydiveSteps>div{display:flex;align-items:baseline;gap:8px}
.codexSkydiveSteps>div:before{counter-increment:step;content:counter(step);flex:none;width:18px;line-height:18px;font-size:11px;text-align:center;border-radius:50%;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary)}
.codexSkydiveCheck>span{flex:1 1 140px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexSubscriptionPickerModel:last-child{border-bottom:0}
.codexSubscriptionSearchOptions>summary{cursor:pointer;color:var(--dsw-alias-label-primary);padding:6px 0}
.codexSubscriptionSearchOptions>summary>span{float:right;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionSearchOptions[open]>summary{margin-bottom:8px}
.codexSubscriptionCreditSection{display:flex;flex-direction:column;gap:7px}
.codexSubscriptionCreditNote{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionCreditExpiry{display:grid;gap:2px;font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}.codexSubscriptionCreditExpiry p{margin:0}.codexSubscriptionCreditExpiry[data-soon=true]{color:var(--dsw-alias-label-secondary);font-weight:600}
.codexSubscriptionCreditRows{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}
.codexSubscriptionCreditBalance,.codexSubscriptionSpendLimit{min-width:0;border-radius:10px;padding:12px 14px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionCreditBalance{display:flex;flex-direction:column;gap:6px}
.codexSubscriptionCreditBalance span,.codexSubscriptionCreditLabel{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionCreditBalance strong{font:600 18px/24px ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.codexSubscriptionCreditRows{display:flex;flex-direction:column;gap:6px}
.codexSubscriptionResetMeta{display:flex;min-width:0;flex-direction:column;gap:1px}
.codexSubscriptionResetPanel{display:flex;flex-direction:column;gap:10px;margin-top:6px}
.codexSubscriptionResetHead{display:flex;flex-direction:column;gap:2px}
.codexSubscriptionResetHead strong{font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary)}
.codexSubscriptionResetHead span{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionResetBox{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:6px 14px 2px}
.codexSubscriptionResetTabs{display:flex;gap:8px;padding:6px 0 10px;border-bottom:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionResetTabs span{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:8px;background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary)}
.codexSubscriptionResetTabs b{font-weight:400;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionResetBox .codexSubscriptionResetBalance{gap:0}
.codexSubscriptionResetBox .codexSubscriptionResetCard{padding:12px 0;border:0;border-radius:0;background:none}
.codexSubscriptionResetBox .codexSubscriptionResetCard+.codexSubscriptionResetCard{border-top:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionResetBox .codexSubscriptionResetCard strong{font-size:13px;line-height:20px;font-weight:600}
.codexSubscriptionResetBox .codexSubscriptionResetExpiry{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionResetBox .codexSubscriptionResetUse{min-height:28px;padding:0 12px;border:0!important;border-radius:8px;background:var(--dsw-alias-bg-module-platform);font-size:12px;font-weight:600}
.codexSubscriptionResetBox>.codexSubscriptionResetBalance>.codexSubscriptionCreditNote{padding:12px 0}
.codexSubscriptionResetBalance{display:flex;flex-direction:column;gap:8px}
.codexSubscriptionResetCard{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:9px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionResetCard{flex-wrap:wrap}
.codexSubscriptionResetCard .codexSubscriptionResetMeta{flex:1 1 180px}
.codexSubscriptionResetCard .codexSubscriptionActions{width:auto;flex:0 0 auto}
.codexSubscriptionResetCard strong{overflow:hidden;font-size:12px;line-height:18px;font-weight:500;text-overflow:ellipsis;white-space:nowrap}
.codexSubscriptionResetCard .codexSubscriptionResetUse{min-height:28px;padding:0 10px}
.codexSubscriptionResetBalance .codexSubscriptionActions{justify-content:flex-start}
.codexSubscriptionResetFlow{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--dsw-alias-border-l2);padding-top:10px}
.codexSubscriptionResetFlow h4{margin:0;font-size:13px;line-height:20px;font-weight:500}
.codexSubscriptionResetWarning{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionResetExpiry{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionResetCheck{display:flex;align-items:flex-start;gap:8px;padding:9px 10px;border-radius:8px;background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:pointer}
.codexSubscriptionResetCheck input{margin:3px 0 0;accent-color:var(--dsw-alias-label-primary)}
.codexSubscriptionResetFinal{border-color:var(--dsw-alias-state-error-primary)!important;color:var(--dsw-alias-state-error-primary)!important}
.codexSubscriptionResetResult{font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary)}
.codexSubscriptionResetUse:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.codexSubscriptionResetUse:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:1px}
.codexSubscriptionSpendLimit{display:flex;flex-direction:column;gap:8px}
.codexSubscriptionSpendTop{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.codexSubscriptionSpendTop strong{font:600 16px/22px ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-numeric:tabular-nums}
.codexSubscriptionSpendLimit progress{width:100%;height:6px;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l3);accent-color:var(--dsw-alias-brand-primary,#3964fe);-webkit-appearance:none;appearance:none}
.codexSubscriptionSpendLimit progress::-webkit-progress-bar{background:var(--dsw-alias-border-l3);border-radius:999px}
.codexSubscriptionSpendLimit progress::-webkit-progress-value{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSubscriptionSpendLimit progress::-moz-progress-bar{background:var(--dsw-alias-brand-primary,#3964fe);border-radius:999px}
.codexSettingsTabs{position:sticky;top:0;z-index:2;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;padding:4px;background:var(--dsw-alias-bg-module-platform);border-radius:12px}
.codexSettingsTabs button{min-width:0;min-height:36px;border:0;border-radius:9px;padding:7px 6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.codexSettingsTabs button:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:1px}
.codexSettingsTabs button[aria-selected=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px #0001}
.codexSubscription>[role=tabpanel]:not([hidden]){display:flex;flex-direction:column;gap:10px}
.codexComposerQuota:focus-visible{outline:1px solid var(--dsw-alias-border-l3);outline-offset:2px}
.codexComposerQuota{display:inline-flex;align-items:center;gap:9px;flex:0 0 auto;height:28px;box-sizing:border-box;padding:0 5px;border:0;border-radius:6px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;line-height:20px;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
.codexComposerQuota:hover,.codexComposerQuota[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover)}
.codexQuotaCompactWindow{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:min(380px,55vw)}
.codexQuotaCompactWindow>span:last-child{overflow:hidden;text-overflow:ellipsis}
.codexQuotaPopover{position:fixed;z-index:1000;width:max-content;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto;box-sizing:border-box;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 4px 16px #0002;font-size:12px;line-height:20px;outline:none}
.codexQuotaDetail+ .codexQuotaDetail{margin-top:5px;padding-top:5px;border-top:1px solid var(--dsw-alias-border-l2)}
.codexQuotaDetail>div{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.codexQuotaDetail strong{font-weight:500}
.codexQuotaReset,.codexQuotaDetail p{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px}
.codexComposerQuotaBar{width:100%;margin-top:8px}
.codexComposerQuotaBar{display:block;width:40px;height:4px;border:0;border-radius:999px;overflow:hidden;background:var(--dsw-alias-border-l3);accent-color:var(--dsw-alias-label-secondary);-webkit-appearance:none;appearance:none}
.codexComposerQuotaBar::-webkit-progress-bar{background:var(--dsw-alias-border-l3);border-radius:999px}
.codexComposerQuotaBar::-webkit-progress-value{background:var(--dsw-alias-label-secondary);border-radius:999px}
.codexComposerQuotaBar::-moz-progress-bar{background:var(--dsw-alias-label-secondary);border-radius:999px}
.codexImageTool{display:flex;flex-direction:column;gap:8px;margin:4px 0;color:var(--dsw-alias-label-primary)}
.codexImageToolRow{display:flex;align-items:center;min-height:24px;gap:8px;font-size:13px;line-height:20px}
.codexImageToolIcon{display:block;flex-shrink:0;width:16px;height:16px;color:var(--dsw-alias-label-secondary)}
.codexImageTool[data-state=running] .codexImageToolIcon{animation:codexImageSpin 800ms linear infinite}
.codexImageTool[data-state=error] .codexImageToolIcon{color:var(--dsw-alias-state-error-primary)}
.codexImageToolTitle{font-weight:500}
.codexImageToolState{color:var(--dsw-alias-label-tertiary)}
.codexImageToolError{margin:0 0 0 24px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary)}
.codexImageToolGallery{margin-left:0}
.codexImageDetails{margin-left:24px;font-size:12px;color:var(--dsw-alias-label-secondary)}.codexImageDetails summary{cursor:pointer}.codexImageDetails p{margin:6px 0;line-height:1.6;overflow-wrap:anywhere}
.codexGeneratedImageFrame{display:flex;align-items:center;justify-content:center;width:min(240px,100%);height:240px;padding:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-tertiary);cursor:pointer}
.codexGeneratedImageFrame img{display:block;width:100%;height:100%;object-fit:cover}
.codexGeneratedImageRetry{min-height:36px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);cursor:pointer}
@keyframes codexImageSpin{to{transform:rotate(360deg)}}
.codexImageToolGallery{display:flex;align-items:flex-start;flex-direction:column;gap:8px}
@container (max-width:560px){.codexSubscriptionCreditRows{grid-template-columns:1fr}}
@container (max-width:480px){.codexSubscriptionAccountRow,.codexSubscriptionSectionHead{align-items:flex-start;flex-direction:column}
.codexSubscriptionActions{width:100%}
.codexSubscriptionSearchChoices{grid-template-columns:1fr}}
/* Reserve the account buttons' natural width and let email/quota text shrink.
   Match the narrow layout's boundary exactly, including fractional CSS widths. */
@container (width > 480px){.codexSubscriptionAccount>.codexSubscriptionActions{flex-wrap:nowrap;flex:0 0 auto}}
.codexSubscriptionRuntime .codexSubscriptionPreference{flex-wrap:wrap;align-items:flex-start}
.codexSubscriptionRuntime .codexSubscriptionPreference>span{flex:1;min-width:180px;font-size:12px;color:var(--dsw-alias-label-secondary)}
@media(max-width:640px){.codexSubscriptionCard{padding:14px}}
.codexSubscriptionHelp{font-size:12px;line-height:1.65;color:var(--dsw-alias-label-tertiary)}
.codexImageSettings>.codexSubscriptionSectionHead{flex-direction:row;align-items:center}
.codexSubscriptionSettingRows>.codexImagePreference+.codexImagePreference{border-top:1px solid var(--dsw-alias-border-l2)}
.codexSubscriptionDiagnostics .codexSubscriptionSectionHead{align-items:flex-start;flex-direction:column;gap:12px}
.codexSubscriptionDiagnostics .codexSubscriptionSectionTitle{display:flex;flex-direction:column;gap:5px}
.codexSubscriptionRemotePair{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:8px}.codexSubscriptionRemotePair>div:not(.codexSubscriptionRemoteQr){flex:1 1 220px;min-width:0}.codexSubscriptionRemoteQr{width:168px;height:168px;flex:none;border-radius:12px;overflow:hidden;background:#fff}.codexSubscriptionRemoteQr svg{display:block;width:100%;height:100%}.codexSubscriptionRemoteCode{margin:6px 0;font:600 20px/28px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.08em;user-select:all}
.codexSubscriptionStorageMeter{display:flex;flex-direction:column;gap:9px;padding:12px;border-radius:10px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionStorageHead{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap}
.codexSubscriptionStorageTitle{display:flex;align-items:baseline;gap:6px 12px;flex-wrap:wrap;min-width:0}
.codexSubscriptionStorageTitle output{font-size:12px;line-height:18px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionStorageMeter progress{width:100%;height:4px;border:0;border-radius:4px;overflow:hidden;accent-color:var(--dsw-alias-label-secondary)}
.codexSubscriptionStorageMeter progress::-webkit-progress-bar{background:var(--dsw-alias-border-l2)}
.codexSubscriptionStorageMeter progress::-webkit-progress-value{background:var(--dsw-alias-label-secondary)}
.codexSubscriptionConfirm{padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;font-size:12px;line-height:1.65}
.codexSubscriptionConfirm p{margin-bottom:12px}
.codexSubscriptionRuntime details{margin-top:8px}.codexSubscriptionRuntime details[open]>summary{margin-bottom:10px}
@container (max-width:480px){.codexSubscriptionPreference,.codexSubscriptionContextHead{flex-wrap:wrap}.codexSubscriptionPreferenceHint{max-width:none}.codexSubscriptionPreference>.codexSubscriptionPreferenceCopy{flex:1 1 220px}.codexSubscriptionQuotaModes{max-width:100%;flex-wrap:wrap}.codexSubscriptionQuotaMode{min-height:30px}.codexSubscriptionActions{flex-wrap:wrap}}
@container (max-width:420px){.codexSettingsTabs{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(max-content,1fr);overflow-x:auto;scrollbar-width:none}.codexSettingsTabs button{padding:7px 10px;white-space:nowrap}}
@media(prefers-reduced-motion:reduce){.codexSubscription *{transition:none!important}}
.codexSubscriptionLogHead{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-top:12px}.codexSubscriptionLogHead h4{margin:0;font-size:13px}.codexSubscriptionLog{max-height:320px;overflow:auto;margin:6px 0 0;padding:8px 10px;border:1px solid var(--border,#0002);border-radius:8px;font:11.5px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}.codexSubscriptionLog_error{color:#c0392b}.codexSubscriptionLog_warn{color:#b9770e}.codexSubscriptionLog_info{opacity:.8}
.codexSubscriptionConnectors>.codexSubscriptionQuotaModes{flex:0 0 auto;display:flex;flex-wrap:nowrap;margin-left:auto}
.codexSubscriptionConnectors .codexSubscriptionQuotaMode{min-height:28px;padding:0 10px;white-space:nowrap}
.codexSubscriptionConnectors>.codexSubscriptionModeNote{padding:0;background:none;font-size:12px;line-height:18px}
.codexSubscriptionConnectors>.codexSubscriptionModeNote[data-danger=true]{background:none}
.codexConnectorAccount>.codexSubscriptionContextTrigger{max-width:100%;min-width:0}
.codexConnectorAccount>.codexSubscriptionContextTrigger>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.codexConnectorAccount>.codexSubscriptionContextTrigger>svg{flex:none}
.codexConnectorAccount>.codexSubscriptionPreferenceCopy{overflow-wrap:anywhere}
.codexConnectorAccount>.codexSubscriptionPreferenceHint{flex-basis:100%}
.codexConnectorAccount>.codexSubscriptionContextTrigger[aria-disabled=true]{opacity:.65;cursor:progress}
.codexConnectorRecovery{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
@container (max-width:520px){.codexSubscriptionConnectors>.codexSubscriptionQuotaModes{flex:1 1 100%;margin-left:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}.codexSubscriptionConnectors .codexSubscriptionQuotaMode{padding:0 4px;white-space:normal;text-align:center}}
.codexVoiceChoice{display:flex;align-items:center;gap:8px}
.codexVoiceChoice .codexSubscriptionContextTrigger{min-width:150px;justify-content:space-between}
.codexVoiceChoice .codexSubscriptionContextTrigger:first-child:not(:last-child){min-width:0;justify-content:center}
/* The voice button wears the send button's own classes, so its colours, shape and theme are always the send button's. */
.codexVoiceCall{position:absolute;z-index:2;margin:0}
a.codexVoiceCall{display:flex;align-items:center;justify-content:center;box-sizing:border-box;text-decoration:none}
/* DSH's send button is the light info colour at rest and darkens on hover. The voice button is an action in its own right, so it keeps the stronger colour all the time and only deepens a little on hover. */
.codexVoiceCall:not(:disabled){background:var(--dsw-alias-button-info-hover,#4176e6)!important;filter:none}
.codexVoiceCall:not(:disabled):hover{filter:brightness(.92)}
.codexVoiceCall:disabled{cursor:progress}
.codexVoiceCall[data-state=connecting]{animation:codexVoicePulse 1.1s ease-in-out infinite}
.codexVoiceCallNote{position:absolute;bottom:calc(100% + 8px);z-index:3;width:max-content;max-width:320px;padding:6px 10px;border-radius:8px;background:var(--dsw-alias-surface-elevated,#2a2a2e);color:var(--dsw-alias-label-primary,#fff);font-size:12px;line-height:16px;box-shadow:0 4px 16px rgba(0,0,0,.3);white-space:normal}
.codexVoiceBrowserActions{display:flex;gap:12px;flex-wrap:wrap;margin-top:6px}.codexVoiceBrowserActions a,.codexVoiceBrowserActions button{color:inherit;text-decoration:underline;background:none;border:0;padding:0;cursor:pointer;font:inherit}
@keyframes codexVoicePulse{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.codexVoiceCall{animation:none!important}}

@keyframes codexVoiceStageIn{from{opacity:0;margin-top:8px}to{opacity:1;margin-top:0}}
@media (prefers-reduced-motion:reduce){.codexVoiceOrb,.codexVoiceDot,.codexVoiceStage,.codexVoiceLines p{animation:none!important;transition:none!important}}
.codexVoiceStage{position:fixed;z-index:60;display:flex;flex-direction:column;align-items:center;gap:6px;width:min(560px,92vw);pointer-events:none;animation:codexVoiceStageIn .28s cubic-bezier(.33,1,.68,1)}
.codexVoiceStage[data-side=above]{transform:translate(-50%,calc(-100% - 16px))}
.codexVoiceStage[data-side=below]{transform:translate(-50%,22px);flex-direction:column-reverse}
.codexVoiceOrbBox{position:relative;width:120px;height:120px;flex:none;margin:-14px 0}
.codexVoiceOrb{position:absolute;inset:0;transition:opacity .5s ease}
.codexVoiceOrb[data-ready=false]{opacity:0}
.codexVoiceOrb canvas{display:block;width:100%;height:100%}
.codexVoiceDot{position:absolute;left:35px;top:35px;width:50px;height:50px;border-radius:50%;background:var(--dsw-alias-label-primary,#fff);animation:codexVoicePulse 1.1s ease-in-out infinite;transition:opacity .35s ease,transform .5s cubic-bezier(.33,1,.68,1)}
.codexVoiceDot[data-gone=true]{opacity:0;transform:scale(1.8);animation:none}
.codexVoiceLines{display:flex;flex-direction:column;align-items:center;gap:2px;max-width:100%;min-height:0;text-align:center}
.codexVoiceLines p{margin:0;max-width:100%;font-size:13px;line-height:19px;color:var(--dsw-alias-label-primary);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;animation:codexVoiceStageIn .28s cubic-bezier(.33,1,.68,1)}
.codexVoiceLines p[data-role=user]{color:var(--dsw-alias-label-secondary)}
.codexVoiceLines p[data-old]{opacity:.45}
.codexVoiceStatus{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.codexVoiceTools{display:inline-flex;align-items:center;gap:2px}
[data-voice-live]>[data-slot="conversation.input.activity"]{display:none!important}
.codexVoiceTool{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.codexVoiceTool:hover{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary)}
.codexVoiceTool[aria-pressed=true]{color:var(--dsw-alias-label-tertiary)}

/* Every fold-out in the settings reads as pressable: a full-width row, a chevron on the right that turns when it opens, a hover state. */
.codexSubscriptionHistory>summary,.codexSubscriptionSearchOptions>summary,.codexSubscriptionRuntime summary,.codexSubscriptionDiagnostics details>summary,.codexImageDetails summary{display:flex;align-items:center;gap:8px;width:auto;box-sizing:border-box;min-height:32px;margin:0 -10px;padding:4px 10px;border-radius:8px;list-style:none;cursor:pointer;user-select:none;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary);transition:background .12s}
.codexSubscriptionHistory>summary::-webkit-details-marker,.codexSubscriptionSearchOptions>summary::-webkit-details-marker,.codexSubscriptionRuntime summary::-webkit-details-marker,.codexSubscriptionDiagnostics details>summary::-webkit-details-marker,.codexImageDetails summary::-webkit-details-marker{display:none}
.codexSubscriptionHistory>summary::after,.codexSubscriptionSearchOptions>summary::after,.codexSubscriptionRuntime summary::after,.codexSubscriptionDiagnostics details>summary::after,.codexImageDetails summary::after{content:"";flex:none;margin-left:auto;width:7px;height:7px;border:solid var(--dsw-alias-label-tertiary);border-width:0 1.6px 1.6px 0;transform:translateY(-2px) rotate(45deg);transition:transform .15s,border-color .12s}
.codexSubscriptionHistory[open]>summary::after,.codexSubscriptionSearchOptions[open]>summary::after,.codexSubscriptionRuntime details[open]>summary::after,.codexSubscriptionDiagnostics details[open]>summary::after,.codexImageDetails[open]>summary::after{transform:translateY(2px) rotate(-135deg)}
.codexSubscriptionHistory>summary:hover,.codexSubscriptionSearchOptions>summary:hover,.codexSubscriptionRuntime summary:hover,.codexSubscriptionDiagnostics details>summary:hover,.codexImageDetails summary:hover{background:var(--dsw-alias-interactive-bg-hover)}
.codexSubscriptionHistory>summary:hover::after,.codexSubscriptionSearchOptions>summary:hover::after,.codexSubscriptionRuntime summary:hover::after,.codexSubscriptionDiagnostics details>summary:hover::after,.codexImageDetails summary:hover::after{border-color:var(--dsw-alias-label-primary)}
.codexSubscriptionHistory>summary:focus-visible,.codexSubscriptionSearchOptions>summary:focus-visible,.codexSubscriptionRuntime summary:focus-visible,.codexSubscriptionDiagnostics details>summary:focus-visible,.codexImageDetails summary:focus-visible{outline:2px solid var(--dsw-alias-border-l3);outline-offset:0}
.codexSubscriptionSearchOptions>summary>span{float:none;margin-left:auto;font-weight:400}
.codexSubscriptionSearchOptions>summary::after{margin-left:6px}

/* Feature overview: one row per feature, a sentence, a switch and optional options */
.codexFeatureOverview{display:flex;flex-direction:column;gap:0}
.codexFeatureOverview>h3{margin:0 0 4px}
.codexFeatureRow{border-top:1px solid var(--dsw-alias-border-l2)}.codexFeatureOverview>h3+.codexFeatureRow{border-top:0}
.codexFeatureMain{display:flex;align-items:center;gap:12px;padding:10px 0;min-height:52px}
.codexFeatureCopy{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.codexFeatureTitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.codexFeatureTitle small{margin-left:6px;font-size:10px;font-weight:500;padding:0 5px;border-radius:5px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-tertiary)}
.codexFeatureSummary{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.codexFeatureRow[data-blocked=true] .codexFeatureSummary{color:var(--dsw-alias-label-tertiary)}
.codexFeatureStatus{flex:none;font-size:12px;color:var(--dsw-alias-label-secondary)}
.codexFeatureMore{flex:none;display:inline-flex;align-items:center;gap:4px;min-width:68px;justify-content:flex-end;border:0;background:transparent;padding:4px 0 4px 6px;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.codexFeatureMore:hover{color:var(--dsw-alias-label-primary)}.codexFeatureMore[aria-expanded=true] svg{transform:rotate(180deg)}
.codexFeatureMoreSpace{flex:none;min-width:68px}
.codexQuotaAlerts[data-disabled=true]>.codexSubscriptionPreference{opacity:.5}
.codexAdvancedFold{padding:0}.codexAdvancedFold>summary{display:flex;align-items:center;gap:10px;padding:12px 16px;cursor:pointer;list-style:none;font-size:13px;font-weight:600}
.codexAdvancedFold>summary::-webkit-details-marker{display:none}
.codexAdvancedFold>summary>span{font-weight:400;font-size:12px;color:var(--dsw-alias-label-tertiary);margin-left:auto}
.codexAdvancedFold>summary::after{content:"";flex:none;width:7px;height:7px;border:solid var(--dsw-alias-label-tertiary);border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.codexAdvancedFold[open]>summary::after{transform:translateY(2px) rotate(-135deg)}
.codexAdvancedBody{display:flex;flex-direction:column;gap:10px;padding:2px 16px 14px}
.codexAdvancedInline{margin-top:6px;border:0;border-top:1px solid var(--dsw-alias-border-l2);border-radius:0;background:transparent}.codexAdvancedInline>summary{padding:10px 0}.codexAdvancedInline>.codexSubscriptionPreference{margin-bottom:8px}
/* Settings pages in DSH's own look. One set of sizes for every page:
   frame 1px / radius 12 / side padding 16 / gap between frames 8; row min-height 52, padding 8 0; title 13/20, hint 12/18;
   every in-row control 32px high, radius 10, 13px; a hairline only under a row, never above one. */
.codexFlat{display:flex;flex-direction:column;gap:0}.codexFlat[hidden]{display:none}
.codexFlat .codexSubscriptionAdvancedPreferences{gap:0}
.codexFlat .codexSubscriptionCard,.codexFlat .codexSubscriptionPreferencesCard,.codexFlat .codexImageSettings{border:1px solid var(--dsw-alias-border-l2);background:transparent;box-shadow:none;border-radius:12px;padding:2px 16px;margin:0 0 8px}
.codexFlat .codexSubscriptionPreferencesCard,.codexFlat .codexFeatureOverview{gap:0}
.codexFlat h3,.codexFlat .codexSubscriptionSectionHead h3{margin:10px 0 2px;font-size:14px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}
.codexFlat .codexSubscriptionPreference,.codexFlat .codexFeatureRow>.codexFeatureMain{box-sizing:border-box;padding:8px 0;min-height:52px;gap:6px 16px;align-items:center}
.codexFlat .codexSubscriptionPreference,.codexFlat .codexFeatureRow{border-bottom:1px solid var(--dsw-alias-border-l2)}
.codexFlat .codexFeatureRow,.codexFlat .codexSubscriptionPreference{border-top:0}
.codexFlat section>.codexSubscriptionPreference:last-child,.codexFlat .codexSubscriptionCard>.codexSubscriptionPreference:last-child,.codexFlat section>.codexFeatureRow:last-of-type,.codexFlat section>div:last-child>.codexSubscriptionPreference:last-child,.codexFlat .codexAdvancedBody>.codexSubscriptionPreference:last-child{border-bottom:0}
.codexFlat .codexSubscriptionPreferenceLabel,.codexFlat .codexFeatureTitle{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:400;line-height:20px;min-height:20px;color:var(--dsw-alias-label-primary)}
.codexFlat .codexSubscriptionPreferenceLabel small,.codexFlat .codexFeatureTitle small{line-height:16px;height:16px;display:inline-flex;align-items:center}
.codexFlat .codexSubscriptionPreferenceHint,.codexFlat .codexFeatureSummary{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.codexFlat .codexSubscriptionPreferenceCopy{gap:0}
.codexFlat .codexComposerMenuGroup>.codexSubscriptionPreference:not(:last-child){border-bottom:0;padding-bottom:0}
.codexFlat .codexComposerMenuOption{padding-inline-start:16px;min-height:40px}
.codexComposerSpeedShortcutSetting>.codexSubscriptionPreferenceCopy{flex:1 1 auto}
.codexComposerSpeedShortcutSetting>.codexSubscriptionQuotaModes{margin-inline-start:auto}
.codexFlat .codexSubscriptionDivider{display:none}
.codexFlat .codexSubscriptionQuotaModes{background:var(--dsw-alias-bg-module-platform);border-radius:10px;padding:2px;gap:2px;min-height:32px;box-sizing:border-box}
.codexFlat .codexSubscriptionQuotaMode{min-height:28px;border-radius:8px;padding:0 10px;font-size:13px;white-space:nowrap}
.codexFlat .codexSubscriptionContextTrigger{background:var(--dsw-alias-bg-module-platform);border-radius:10px;padding:0 12px;min-height:32px;height:32px;color:var(--dsw-alias-label-primary);font-size:13px}
.codexFlat .codexSubscriptionPreference button[class*=_md_],.codexFlat .codexSubscriptionActions button[class*=_md_]{border-radius:10px;padding:0 12px;min-height:32px;height:32px;font-size:13px}
.codexFlat .codexSubscriptionActions .codexSubscriptionContextTrigger{min-height:32px}
.codexFlat .codexFeatureMore{box-sizing:border-box;width:28px;min-width:28px;height:28px;padding:0;gap:0;justify-content:center;background:transparent;border-radius:8px;color:var(--dsw-alias-label-secondary)}.codexFlat .codexFeatureMore:hover{background:var(--dsw-alias-bg-module-platform)}
.codexFlat .codexFeatureMoreSpace{display:block;width:28px;min-width:28px;height:28px}
.codexFlat .codexFeatureStatus{font-size:12px;color:var(--dsw-alias-label-secondary)}
.codexFlat .codexFeatureOverview>h3{margin-top:10px}
.codexFlat .codexAdvancedFold{margin-top:0;padding:0 16px}
.codexFlat .codexAdvancedFold>summary{padding:10px 0;font-weight:500;font-size:13px;line-height:20px}
.codexFlat .codexAdvancedBody{padding:0 0 4px}
.codexFlat .codexAdvancedInline{margin-top:0;border-top:0;padding:0}.codexFlat .codexAdvancedInline>summary{padding:10px 0;font-weight:400}
.codexFlat .codexSubscriptionSearch>.codexSubscriptionSearchOptions,.codexFlat .codexSubscriptionRuntime,.codexFlat .codexSubscriptionHistory{border-top:0;margin-top:0;padding-top:0}
.codexFlat .codexSubscriptionSearchOptions{margin:0;padding:0}
.codexFlat .codexSubscriptionSearchOptions>summary{margin:2px 2px 4px;padding:6px 8px}
.codexFlat .codexSubscriptionCard:has(>.codexSubscriptionAccounts),.codexFlat .codexSubscriptionCard:has(>.codexSubscriptionActions),.codexFlat .codexSubscriptionStorage{padding-block:10px}
.codexFlat .codexSubscriptionCreditSection{display:block}.codexFlat .codexSubscriptionCreditSection[open]>summary{border-bottom:1px solid var(--dsw-alias-border-l2);margin-bottom:8px}
.codexFlat .codexSubscriptionStorage{gap:6px}
.codexFlat .codexSubscriptionStorageTitle h3{margin:0}
.codexFlat .codexSubscriptionStorageMeter{background:transparent;padding:0}
.codexFlat .codexSubscriptionResetBox{border:0;border-radius:0;padding:0}
.codexFlat :is(button,summary,a):focus-visible,.codexFlat label:has(:focus-visible){outline:2px solid var(--dsw-alias-border-inverted);outline-offset:2px;box-shadow:none}
.codexSettingsTabs{position:sticky;top:0;z-index:2;background:var(--dsw-alias-bg-layer-1);border-radius:0;padding:6px 0 0;margin-top:-6px;gap:18px;display:flex;overflow-x:auto;scrollbar-width:none;grid-template-columns:none;border-bottom:1px solid var(--dsw-alias-border-l2);margin-bottom:8px}
.codexSettingsTabs button{flex:none;min-height:34px;padding:0 2px;border-radius:0;border-bottom:2px solid transparent;margin-bottom:-1px;font-size:14px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.codexSettingsTabs button[aria-selected=true]{background:transparent;box-shadow:none;color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-label-primary)}
.codexSubscriptionNotices{display:flex;flex-direction:column;gap:6px;margin:0 0 8px}
.codexSubscriptionNotices p{margin:0;padding:8px 12px;border-radius:10px;background:var(--dsw-alias-bg-module-platform)}
.codexSubscriptionNotice{font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.codexSubscriptionNotices button{margin-left:6px;border:0;background:transparent;padding:0;font:inherit;color:var(--dsw-alias-label-primary);text-decoration:underline;cursor:pointer}
.codexSubscriptionForecast{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.codexSubscriptionForecast p{margin:0}
.codexQuotaDetail p,.codexSubscriptionForecast p{white-space:pre-line}
.codexQuotaDetail p.codexQuotaOutlook,.codexSubscriptionForecast .codexQuotaOutlook{color:var(--dsw-alias-label-secondary)}
.codexSubscriptionLimit[data-pace=true] progress{accent-color:var(--dsw-alias-state-warning-primary,#f5a300)}
.codexSubscriptionLimit[data-pace=true] progress::-webkit-progress-value{background:var(--dsw-alias-state-warning-primary,#f5a300)}
.codexSubscriptionLimit[data-pace=true] progress::-moz-progress-bar{background:var(--dsw-alias-state-warning-primary,#f5a300)}
.codexFlat .codexSubscriptionDiagnostics details.codexAdvancedFold{margin:0;padding:0;border-top:1px solid var(--dsw-alias-border-l2)}.codexFlat .codexSubscriptionDiagnostics details>summary{margin:0}
.codexModelsHead{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;padding:8px 0 2px}.codexModelsHead h3{margin:0!important;flex:0 0 auto}
.codexModelsHead>span{flex:1 1 auto;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.codexModelsHead>button{flex:0 0 auto;margin-left:auto;height:28px;min-height:28px;padding:0 10px;font-size:12px}
.codexFlat details.codexAdvancedFold.codexSubscriptionCard{padding-block:0}
.codexFlat .codexAdvancedFold>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0;box-sizing:border-box}
.codexFlat .codexAdvancedInline>summary{min-height:44px}
.codexFlat details.codexAdvancedFold{display:block}
.codexFlat :is(button,summary,a):focus-visible,.codexFlat label:has(:focus-visible){outline-color:var(--dsw-alias-brand-primary,#3964fe)}
.codexSubscriptionAccountQuota{color:var(--dsw-alias-label-secondary)}
.codexFeatureLoadStatus{display:inline-flex;align-items:center;color:var(--dsw-alias-label-secondary);flex:none}
.codexFeatureLoadStatus svg{width:16px;height:16px}
.codexFeatureRetryIcon{color:var(--dsw-alias-label-secondary)}
.codexFeatureLoadingIcon{animation:codexFeatureLoading 1s linear infinite}
.codexFeatureLoadNotice{position:fixed;z-index:1000;bottom:32px;left:50%;transform:translateX(-50%);padding:4px 8px;border:1px solid var(--dsw-alias-line-base,rgba(128,128,128,.2));border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 4px 16px rgba(0,0,0,.08)}
@keyframes codexFeatureLoading{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.codexFeatureLoadingIcon{animation:none}}
.dcsButton{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,12px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;cursor:pointer}
.dcsButton[data-size=sm]{height:28px;padding:0 10px;border-radius:var(--dsw-radius-sm,8px);font-size:12px;line-height:18px}
.dcsButton[data-variant=outline]{box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-alias-border-l3)}
.dcsButton[data-variant=primary]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.dcsButton:hover:not(:disabled),.dcsMenu button:hover:not(:disabled),.dcsMenu button:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.dcsButton[data-variant=primary]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.dcsButton:disabled,.dcsSwitch:disabled{cursor:default;opacity:.4}
.dcsButtonIcon{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px}
.dcsInput{display:inline-flex;align-items:center;height:32px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1)}
.dcsInput:focus-within{border-color:var(--dsw-alias-state-business-primary)}
.dcsInput input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px}
.dcsInput input::placeholder{color:var(--dsw-alias-label-dimmed)}
.dcsSwitch{box-sizing:border-box;flex:none;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer}
.dcsSwitch[aria-checked=true]{background:var(--dsw-alias-brand-primary)}
.dcsSwitch>span{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-switch-thumb);transition:transform 120ms ease}
.dcsSwitch[aria-checked=true]>span{transform:translateX(16px);background:var(--dsw-alias-label-primary-foreground)}
.dcsButton:focus-visible,.dcsSwitch:focus-visible,.dcsLightbox button:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.dcsMenu,.dcsTooltip,.codexQuotaPopover[popover]{position:fixed;inset:auto;margin:0;box-sizing:border-box;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);overflow:auto}
.dcsMenu{z-index:1100;min-width:min(144px,calc(100vw - 24px));width:max-content;max-height:min(320px,calc(100vh - 32px));padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-prominent)}
.dcsMenu button{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:28px;padding:3px 8px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:inherit;text-align:start;font:inherit;font-size:13px;cursor:pointer}
.dcsMenu button:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}
.dcsMenu button>span{min-width:0;overflow-wrap:anywhere}
.dcsMenu button svg{flex:none}
.dcsMenuSeparator{height:1px;margin:4px;background:var(--dsw-alias-border-l2)}
.dcsMenuLabel{padding:4px 8px;color:var(--dsw-alias-label-secondary);font-size:12px}
.dcsMenuChildren{margin-inline-start:10px;padding-inline-start:4px;border-inline-start:1px solid var(--dsw-alias-border-l2)}
.dcsTooltip{z-index:1100;width:max-content;max-width:min(360px,calc(100vw - 24px));padding:3px 7px;border:0;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-tooltip-bg);color:var(--dsw-alias-toast-label);font-size:13px;line-height:20px;white-space:pre-line;overflow-wrap:anywhere;pointer-events:none}
.dcsTooltip[data-pinned]{pointer-events:auto}
.dcsLightbox{position:fixed;inset:0;box-sizing:border-box;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:48px 24px 24px;border:0;overflow:hidden;background:transparent}
.dcsLightbox[open]{display:grid;place-items:center}
.dcsLightbox::backdrop{background:var(--dsw-alias-bg-mask-1);backdrop-filter:var(--dsw-mask-blur);clip-path:inset(var(--dsh-frame-chrome-top,0px) 0 0)}
.dcsLightbox img{max-width:100%;max-height:100%;object-fit:contain}
.dcsLightboxDownload{position:absolute;inset-block-end:24px;inset-inline-end:24px;padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dcsLightbox button{position:absolute;inset-block-start:calc(var(--dsh-frame-chrome-top,0px) + 16px);inset-inline-end:16px;display:grid;place-items:center;width:36px;height:36px;padding:0;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
.codexSubscriptionHealthList{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:12px 0 0;padding:0;list-style:none}
.codexSubscriptionHealthItem{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));font-size:12px;line-height:1.4}
.codexSubscriptionHealthLabel{color:var(--dsw-alias-label-secondary)}
.codexSubscriptionHealthValue{color:var(--dsw-alias-label-primary);font-weight:500}
.codexSubscriptionHealthItem[data-status=warn]{border-color:var(--dsw-alias-state-warning-primary,#d97706)}
.codexSubscriptionHealthItem[data-status=warn] .codexSubscriptionHealthValue{color:var(--dsw-alias-state-warning-primary,#d97706)}
@media(prefers-reduced-motion:reduce){.dcsSwitch>span{transition:none}}
.codexProxyPage{display:flex;flex-direction:column;gap:12px}
.codexProxyPage .dcsInput{height:32px;padding:0 10px;border-radius:10px}
.codexProxyPage .dcsInput input{font-size:13px}
.codexProxyPage .dcsInput:has(input[aria-invalid=true]){border-color:var(--dsw-alias-state-error-primary)}
.codexProxyPage .dcsButton{height:32px;padding:0 12px;border-radius:10px;font-size:13px;line-height:20px}
.codexProxyHint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxySummary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-module-platform)}
.codexProxySummaryItem{display:flex;flex:1 1 220px;min-width:0;flex-direction:column;gap:1px}
.codexProxySummaryLabel{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.codexProxySummaryValue{font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.codexProxySummaryMeta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.codexProxyBadges{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:none}
.codexProxyBadge{display:inline-flex;align-items:center;gap:4px;flex:none;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);font-size:10px;font-weight:500;line-height:16px;white-space:nowrap}
.codexProxyBadge:not([data-tone]){box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2)}
.codexProxyBadge[data-tone=on]{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}
.codexProxyBadge[data-tone=unsaved]{color:var(--dsw-alias-state-warning-primary);background:color-mix(in srgb,var(--dsw-alias-state-warning-primary) 14%,transparent)}
.codexProxyFiles{display:flex;flex-direction:column;gap:2px;margin:0;font-size:11px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxyFiles p{margin:0}
.codexProxyFileLabel{color:var(--dsw-alias-label-secondary)}
.codexProxyFiles code{font:inherit;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexFlat .codexProxyCard{display:flex;flex-direction:column;gap:12px;padding:2px 16px 14px}
.codexProxyCardHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px}
.codexFlat .codexProxyCardHead>h3{margin:0}
.codexProxyCardHead>.codexProxyBadge{margin-left:auto}
.codexProxyField{display:flex;flex-direction:column;gap:6px;min-width:0}
.codexProxyLabel{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexProxyError{margin:0;font-size:11px;line-height:17px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.codexProxyError p{margin:0}
.codexProxyActions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.codexProxyTextarea{box-sizing:border-box;width:100%;min-height:68px;padding:6px 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;resize:vertical}
.codexProxyTextarea::placeholder{color:var(--dsw-alias-label-dimmed)}
.codexProxyTextarea:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-alias-state-business-primary);outline-offset:1px;border-color:var(--dsw-alias-state-business-primary)}
.codexProxyTextarea[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}
.codexProxyTextarea:disabled{opacity:.5}
.codexProxyNotice{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxyNotice[data-tone=ok]{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent)}
.codexProxyNotice[data-tone=error]{color:var(--dsw-alias-state-error-primary)}
.codexProxyNotice[data-tone=warn]{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-state-warning-primary) 10%,transparent)}
.codexProxyTestResult{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px}
.codexProxyTestResult p{margin:0}
.codexProxyTestResultHeader{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.codexProxyTestResultTitle{font-size:11px;font-weight:500;line-height:16px;color:var(--dsw-alias-label-secondary)}
.codexProxyTestResult code{font:inherit;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxyTestErrorDetail{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxyTestList{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none}
.codexProxyTestList li{display:flex;align-items:flex-start;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.codexProxyTestList li[data-ok=true]{color:var(--dsw-alias-label-primary)}
.codexProxyHost{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l2)}
.codexProxyHostHeader{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.codexProxyHostHeader>div{display:flex;min-width:0;flex-direction:column;gap:2px}
.codexProxyHostHeader h4{margin:0;font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}
.codexProxyHostStatus{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.codexProxyConfirm{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-warning-primary) 12%,transparent);font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary)}
.codexProxyConfirm p{margin:0}
.codexProxyConfirmTitle{font-weight:500}
.codexProxyAccounts{display:flex;flex-direction:column;gap:8px}
.codexProxyAccount{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent}
.codexProxyAccountHeader{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:20px}
.codexProxyAccountIdentity{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0;flex:1 1 auto}
.codexProxyAccountName{min-width:0;font-size:13px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.codexProxyAccountMeta{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
@media(max-width:640px){.codexProxyHostHeader{align-items:flex-start}}
@media(prefers-reduced-motion:reduce){.dcsSwitch>span{transition:none}}
`
