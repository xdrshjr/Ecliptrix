import type { TtsErrorCode } from './ttsErrors';
import { browserWorkspaceCopy, type BrowserWorkspaceCopy } from './browserWorkspaceCopy';

// 沿用项目集中式中英文翻译表；文件超过 1000 行，本次只补助手相关键。

export interface Translations {
  effects: {
    labels: Record<string, string>;
    libraries: Record<string, string>;
    templates: Record<string, string>;
    parameters: Record<string, string>;
    errors: Record<string, string>;
  };
  webResearch: {
    proxyMode: string;
    proxy_auto: string;
    proxy_direct: string;
    proxy_custom: string;
    proxyHelp: string;
    customProxyUrl: string;
    invalidProxyUrl: string;
    coverageSummary: string;
    sourcePageText: string;
    sourceSnippet: string;
    sourceUnavailable: string;
    sourceUnrecorded: string;
    factIncludesSnippet: string;
    qualityFullText: string;
    qualityMixed: string;
    qualitySnippetsOnly: string;
    qualityNone: string;
    modelSynthesisSucceeded: string;
    modelSynthesisFallback: string;
    modelQueryOnly: string;
    modelDisabled: string;
    modelUnknown: string;
    modelConfiguration: string;
    modelBusy: string;
    modelInvalid: string;
    modelTimeout: string;
    modelFailed: string;
    citationMissing: string;
    saveCredentialsFirst: string;
    credentialsRejected: string;
    searchRateLimited: string;
    searchQuotaExceeded: string;
    searchResponseInvalid: string;
    searchTimeout: string;
    browserTimeout: string;
    blockedRepeat: string;
    searchConnectionFailed: string;
    connectionBusy: string;
    searchConfigured: string;
    segmentOff: string;
    capabilityUnavailable: string;
    searchNotConfigured: string;
    capabilityEnvironmentUnavailable: string;
    configureKeys: string;
    egress: string;
    egressSettings: string;
    egressEnv: string;
    egressSystem: string;
    egressDirect: string;
    egressInvalid: string;
    refreshStatus: string;
    settingsLoadFailed: string;
    retry: string;
    configurationHint: string;
    capabilityDisabled: string;
    runLost: string;
    title: string;
    description: string;
    enabled: string;
    search: string;
    browser: string;
    downloads: string;
    available: string;
    unavailable: string;
    disabled: string;
    offline: string;
    credentials: string;
    credentialsHelp: string;
    newKeys: string;
    updateCredentials: string;
    clearCredentials: string;
    credentialsSaved: string;
    credentialsCleared: string;
    configured: string;
    notConfigured: string;
    invalidKeys: string;
    test: string;
    testing: string;
    connected: string;
    failed: string;
    save: string;
    saved: string;
    saving: string;
    reset: string;
    resetHelp: string;
    resetDone: string;
    loading: string;
    browsing: string;
    browserEnabled: string;
    downloadsEnabled: string;
    robots: string;
    browserLimits: string;
    model: string;
    useModel: string;
    mainModel: string;
    configureModel: string;
    modelFallback: string;
    modelSource: string;
    advanced: string;
    mainContext: string;
    researchContext: string;
    concurrency: string;
    sources: string;
    retention: string;
    invalidNumber: string;
    searching: string;
    reading: string;
    downloading: string;
    imported: string;
    reused: string;
    stopped: string;
    configuration: string;
    completed: string;
    noResults: string;
    blocked: string;
    error: string;
    preview: string;
    closePreview: string;
    readMore: string;
    expired: string;
    licenseUnknown: string;
    licenseDeclared: string;
    retrieved: string;
    uncertainties: string;
    partial: string;
    sourceList: string;
    localPreview: string;
    /**
     * 出口 reason 码文案（spec §4.1 / §7.3）。键是后端给的 reason 字符串，
     * 缺键时调用方回落原文，因此是 `Record`。
     */
    reason: Record<string, string>;
    tools: Record<string, string>;
  };
  agentConversations: {
    label: string;
    newConversation: string;
    defaultTitle: string;
    actions: string;
    rename: string;
    delete: string;
    invalidTitle: string;
    busyAgent: string;
    busyChat: string;
    busyUpload: string;
    busyCompaction: string;
    preparing: string;
    deleteConfirm: string;
    invalidReferences: string;
    sendRejected: string;
    sourceUnavailable: string;
    updateFailed: string;
  };
  // BEGIN agentCollab
  agentCollab: {
    steerPlaceholder: string;
    steerButton: string;
    steerQueueLabel: string;
    steerChipWaitingTool: string;
    steerChipWaitingStep: string;
    steerChipQueued: string;
    steerChipCancel: string;
    steerChipSentTooltip: string;
    steerStopAndResend: string;
    steerNoteLabel: string;
    noticeQueueFull: string;
    noticeRestoredAfterQuestion: string;
    noticeRestoredAfterStop: string;
    escToStop: string;
    skillSkipped: string;
    busyStep: string;
    busyEnterHint: string;
    busyElapsed: string;
    summaryLabel: string;
    summaryClipsAdded: string;
    summaryClipsRemoved: string;
    summaryClipsChanged: string;
    summaryImported: string;
    summaryGenerated: string;
    summaryWeb: string;
    summaryCheckOk: string;
    summaryCheckIssues: string;
    summaryFailed: string;
    summaryStopped: string;
    summaryUndo: string;
    summaryFix: string;
    summaryCredits: string;
    summaryFixPrompt: string;
    summaryCreditsPrompt: string;
    skillPickerLabel: string;
    skillChip: string;
    skillChipRemove: string;
    skillBuiltinBadge: string;
    skillMineBadge: string;
    skillNeeds: string;
    skillEmpty: string;
    skillLoadFailed: string;
    skillNoMatch: string;
    mentionPickerLabel: string;
    mentionEmpty: string;
    mentionTruncated: string;
    skillsTitle: string;
    skillsDescription: string;
    skillsLoading: string;
    skillsLoadFailed: string;
    skillsRetry: string;
    skillsEmpty: string;
    skillsNew: string;
    skillsImport: string;
    skillsBadgeDisabled: string;
    skillsBadgeInvalid: string;
    skillsBadgeShadowed: string;
    skillsEnabledLabel: string;
    skillsView: string;
    skillsEdit: string;
    skillsDuplicate: string;
    skillsDelete: string;
    skillsDeleteTitle: string;
    skillsDeleteConfirm: string;
    skillsSave: string;
    skillsCreate: string;
    skillsCancel: string;
    skillsClose: string;
    skillsSaved: string;
    skillsCreated: string;
    skillsDeleted: string;
    skillsActionFailed: string;
    skillsEditorTitleNew: string;
    skillsEditorTitleEdit: string;
    skillsEditorTitleView: string;
    skillsEditorTitleImport: string;
    skillsBuiltinReadonly: string;
    skillsImportHint: string;
    skillsMarkdownLabel: string;
    skillsMarkdownPlaceholder: string;
    skillsPreview: string;
    skillsPreviewEmpty: string;
    skillsChecking: string;
    skillsPreviewInvalid: string;
    skillsPreviewTools: string;
    skillsPreviewRequires: string;
    skillsPreviewBody: string;
    skillsTemplate: string;
  };
  // END agentCollab
  // BEGIN agentCrew
  agentCrew: {
    title: string;
    summary: string;
    steerHint: string;
    member: {
      queued: string; running: string; done: string; partial: string;
      failed: string; timeout: string; cancelled: string;
    };
    activity: { search: string; read: string; images: string; report: string; work: string };
    tier: { fast: string; main: string };
    toolCalls: string;
    elapsed: string;
    candidates: string;
    gaps: string;
    sourcePage: string;
    untrusted: string;
    noCandidates: string;
    unverifiedDropped: string;
    announce: string;
    expand: string;
    collapse: string;
    cancelledNote: string;
    turnSummary: string;
  };
  agentAcquire: {
    turnSummary: string;
    title: string;
    summary: string;
    item: { ready: string; already: string; failed: string; skipped: string; pending: string };
    retry: string;
    retryHint: string;
    retryMessage: string;
    unpublished: string;
    licenseUnknown: string;
    error: {
      duplicate: string; batch_deadline: string; cancelled: string;
      blocked_repeat: string; research_budget_exhausted: string;
      research_unavailable: string; run_closed: string; network_error: string;
      timeout: string; unknown: string;
    };
  };
  agentContext: {
    ring: { label: string; tokens: string };
    level: { ok: string; notice: string; warn: string; dropped: string };
    compactNow: string;
    compacting: string;
    divider: string;
    undo: string;
    expand: string;
    collapse: string;
    tooShort: string;
    failed: string;
    done: string;
    undone: string;
    autoCompact: string;
    commandGroup: string;
    commandCompact: string;
    commandCompactHint: string;
    summaryLabel: string;
  };
  agentSettings: {
    crew: {
      title: string; description: string; enabled: string;
      maxParallel: string; memberTimeout: string;
    };
    memory: {
      title: string; description: string; autoCompact: string;
      autoCompactRatio: string;
    };
    /** 全自动模式小节（agent-yolo-autonomous-mode §4.9.5）。 */
    autonomy: {
      title: string; description: string; saveFailed: string;
    };
  };
  // END agentCrew
  agentToolkit: {
    title: string;
    description: string;
    sectionCapabilities: string;
    sectionLimits: string;
    sectionModel: string;
    sectionWorkspace: string;
    sectionMemory: string;
    sectionStatus: string;
    enabled: string;
    workspaceEnabled: string;
    documentsEnabled: string;
    analysisEnabled: string;
    memoryEnabled: string;
    analysisRiskTitle: string;
    analysisRisk: string;
    analysisRiskNoMemory: string;
    quota: string;
    workspaceQuotaMb: string;
    maxFileMb: string;
    maxFileMbHint: string;
    documentMaxPages: string;
    documentMaxChars: string;
    analysisTimeoutSeconds: string;
    analysisMaxOutputKb: string;
    memoryMaxEntries: string;
    memoryRetentionDays: string;
    planMaxSteps: string;
    digestModelFast: string;
    digestModelResearch: string;
    digestModelHint: string;
    openModelSettings: string;
    workspaceRoot: string;
    used: string;
    refresh: string;
    emptyFiles: string;
    emptyDocuments: string;
    emptyMemories: string;
    download: string;
    delete: string;
    deleteConfirm: string;
    deleteConfirmBody: string;
    memoryClear: string;
    memoryClearConfirm: string;
    memoryClearConfirmBody: string;
    scopeProject: string;
    scopeGlobal: string;
    kindFact: string;
    kindPreference: string;
    kindDecision: string;
    loading: string;
    saving: string;
    saved: string;
    saveFailed: string;
    loadFailed: string;
    retry: string;
    statusAvailable: string;
    statusEnabled: string;
    statusDisabled: string;
    statusUnavailable: string;
    planTitle: string;
    planEmpty: string;
    planStepPending: string;
    planStepInProgress: string;
    planStepCompleted: string;
    planStepBlocked: string;
    askFreeText: string;
    askAnswered: string;
    askUnanswered: string;
    askPlaceholder: string;
    attachDocument: string;
    attaching: string;
    attachFailed: string;
    attachTooLarge: string;
    attachDisabled: string;
    analysisOutput: string;
    analysisFiles: string;
    importHint: string;
    stopped: string;
    configuration: string;
    disabled: string;
    capabilityDisabled: string;
    analysisDisabled: string;
    quotaExceeded: string;
    memoryFull: string;
    invalidArgument: string;
    invalidName: string;
    invalidOffset: string;
    pageOutOfRange: string;
    codeRejected: string;
    invalidSetting: string;
    originBlocked: string;
    fileNotFound: string;
    fileTooLarge: string;
    documentTooLarge: string;
    binaryFile: string;
    unsupportedFormat: string;
    parseFailed: string;
    storageUnavailable: string;
    storageFull: string;
    cacheCommitFailed: string;
    cacheIntegrityError: string;
    mediaProbeUnavailable: string;
    mediaProbeTimeout: string;
    mediaProbeFailed: string;
    toolNotLoaded: string;
    documentsUnavailable: string;
    timeout: string;
    policyBlocked: string;
    internalError: string;
    tools: Record<string, string>;
  };
  /**
   * 视觉审阅与成品自检（docs/plans/agent-visual-review/spec.md §7.2）。
   *
   * `errors` 的键是 §5.4 的错误码闭集，`lint` 的键是 §4.10 的 16 条规则
   * code —— 两者都由后端/工具层给值，所以是 `Record`；缺键时卡片回落到
   * `errors.internal` / 原始 code，永不渲染空白。
   */
  agentVision: {
    title: string;
    description: string;
    sectionStatus: string;
    sectionCapabilities: string;
    sectionModel: string;
    sectionLimits: string;
    sectionUsage: string;
    sectionRules: string;
    statusAvailable: string;
    statusDisabled: string;
    notConfigured: string;
    statusUnavailable: string;
    refresh: string;
    openModelSettings: string;
    loading: string;
    saving: string;
    saved: string;
    saveFailed: string;
    loadFailed: string;
    retry: string;
    invalidSetting: string;
    rangeHint: string;
    enabled: string;
    enabledHint: string;
    probeEnabled: string;
    probeEnabledHint: string;
    visualSpotCheck: string;
    visualSpotCheckHint: string;
    lintAlwaysOn: string;
    egressNote: string;
    modelResolved: string;
    sourceDatabase: string;
    sourceEnvironment: string;
    maxImageSidePx: string;
    maxImagesPerCall: string;
    maxImageBytes: string;
    frameSampleCount: string;
    dailyCallCap: string;
    dailyImageCap: string;
    requestTimeoutSeconds: string;
    cacheTtlDays: string;
    usageCalls: string;
    usageImages: string;
    usageFailures: string;
    cacheClear: string;
    cacheClearConfirm: string;
    cacheClearConfirmBody: string;
    cacheCleared: string;
    rulesWhy: string;
    lintTitle: string;
    lintSummary: string;
    lintAllPassed: string;
    lintTruncated: string;
    lintFix: string;
    lintFixMessage: string;
    severityBlocker: string;
    severityWarning: string;
    severityNote: string;
    exportTitle: string;
    exportDuration: string;
    exportResolution: string;
    exportAudio: string;
    exportAudioYes: string;
    exportAudioNo: string;
    exportBlackFrames: string;
    exportSilenceSegments: string;
    exportLoudness: string;
    exportTruePeak: string;
    exportSkipped: string;
    visionTitle: string;
    visionVerdictPass: string;
    visionVerdictConcern: string;
    visionVerdictFail: string;
    visionExpand: string;
    visionTextLines: string;
    visionEgress: string;
    visionCached: string;
    visionOpenSettings: string;
    errors: Record<string, string>;
    lint: Record<string, string>;
    /** 实时素材披露（agent-realtime-material-sourcing §4.1），有渲染点时才计入台账。 */
    sourcingRealtimeMissing: string;
    sourcingStockSubstituted: string;
  };
  // BEGIN agentHost
  /**
   * 本机与网络出口设置（docs/plans/agent-general-assistant/spec.md §4.9）。
   *
   * 标签与提示按后端 `agent_host` 分类的 18 个键一一对应；`errors` 的键是
   * §7.3 的错误码闭集（含跨域复用的码），面板取不到键时回落 `saveFailed`，
   * 因此它是 `Record` 而不是逐个字面量。
   */
  agentHost: {
    title: string;
    description: string;
    sectionCapabilities: string;
    sectionShell: string;
    sectionEgress: string;
    sectionHostAccess: string;
    sectionAudit: string;
    enabled: string;
    enabledHint: string;
    shellEnabled: string;
    shellEnabledHint: string;
    shellScope: string;
    shellScopeWorkspace: string;
    shellScopeHost: string;
    shellScopeHint: string;
    shellTimeoutS: string;
    shellTimeoutSHint: string;
    shellMaxOutputKb: string;
    shellMaxOutputKbHint: string;
    fsEnabled: string;
    fsEnabledHint: string;
    fsMaxBytes: string;
    fsMaxBytesHint: string;
    egressEnabled: string;
    egressEnabledHint: string;
    egressMode: string;
    egressModeStrict: string;
    egressModeBalanced: string;
    egressModeOpen: string;
    egressModeHint: string;
    egressAllowHosts: string;
    egressAllowHostsHint: string;
    egressDenyHosts: string;
    egressDenyHostsHint: string;
    egressAllowPorts: string;
    egressAllowPortsHint: string;
    egressMaxBytes: string;
    egressMaxBytesHint: string;
    egressMaxPerTurn: string;
    egressMaxPerTurnHint: string;
    egressMaxPerMinute: string;
    egressMaxPerMinuteHint: string;
    hostReadRoots: string;
    hostReadRootsHint: string;
    hostWriteRoots: string;
    hostWriteRootsHint: string;
    auditLogRetentionDays: string;
    auditLogRetentionDaysHint: string;
    openWarningTitle: string;
    openWarning: string;
    openConfirm: string;
    hostConfirm: string;
    notSandbox: string;
    saveBlockedConfirm: string;
    invalidSetting: string;
    rangeHint: string;
    listTooLong: string;
    invalidPath: string;
    invalidPort: string;
    emptyListHint: string;
    loading: string;
    saving: string;
    saved: string;
    saveFailed: string;
    loadFailed: string;
    retry: string;
    errors: Record<string, string>;
  };
  // END agentHost
  /** Import labels shared with the cover timeline. */
  coverStudio: {
    previewCheck: string;
    checkingPreview: string;
    previewReady: string;
    previewBlocked: string;
    editField: string;
    retryCheck: string;
    readinessReasons: Record<string, string>;
    images: string;
    recentRevisions: string;
    emptyImages: string;
    emptyRevisions: string;
    usedInVideo: string;
    videoUsing: string;
    restoreDraft: string;
    undoRestore: string;
    restoreReflow: string;
    backgroundMissing: string;
    pngUnavailable: string;
    referencedUnavailable: string;
    retryRevision: string;
    comparisonUnavailable: string;
    capabilityUnknown: string;
    refreshResources: string;
    refreshStatus: string;
    connectionRetrying: string;
    jobUnavailable: string;
    preparing: string;
    preparingDownload: string;
    restoring: string;
    submittingGeneration: string;
    submissionUnknown: string;
    resumeSubmission: string;
    cancelSubmission: string;
    retrySave: string;
    useLocal: string;
    useServer: string;
    replaceLocalWarning: string;
    draftConflict: string;
    operationStale: string;
    saveFailed: string;
    resourceFailed: string;
    importFailed: string;
    chooseImage: string;
    regenerate: string;
    regenerateNotice: string;
    unknownFailure: string;
    dismiss: string;
    collapseResources: string;
    expandResources: string;
    revisionDetails: string;
    unknownDate: string;
    imageImported: string;
    imageImportFailed: string;
    title: string;
    back: string;
    create: string;
    editCover: string;
    setDuration: string;
    removeCollapse: string;
    removeOnly: string;
    exportHidden: string;
    exportVisible: string;
    exportInvalid: string;
    exportCurrent: string;
    noCover: string;
    appliedVersion: string;
    html: string;
    ai: string;
    mixed: string;
    templates: string;
    editorial: string;
    cinematic: string;
    knowledge: string;
    product: string;
    bold: string;
    content: string;
    titleField: string;
    subtitle: string;
    label: string;
    font: string;
    fontSize: string;
    align: string;
    textColor: string;
    accentColor: string;
    background: string;
    solid: string;
    gradient: string;
    asset: string;
    upload: string;
    frame: string;
    frameUnavailable: string;
    material: string;
    focusX: string;
    focusY: string;
    prompt: string;
    count: string;
    generate: string;
    cancel: string;
    generationNotice: string;
    partialGeneration: string;
    missingKey: string;
    settings: string;
    duration: string;
    apply: string;
    download: string;
    safeArea: string;
    loading: string;
    saved: string;
    saving: string;
    unsaved: string;
    updated: string;
    applied: string;
    applying: string;
    retry: string;
    reload: string;
    overwrite: string;
    overflow: string;
    notReady: string;
    candidate: string;
    selected: string;
    ready: string;
    queued: string;
    running: string;
    downloading: string;
    elapsed: string;
    succeeded: string;
    failed: string;
    cancelled: string;
    interrupted: string;
    properties: string;
    close: string;
    emptyTitle: string;
    legacy: string;
    original: string;
    rebuild: string;
    rebuildHint: string;
    rebuildConfirm: string;
    savedProjectPending: string;
    generationResolution: string;
    undoTemplate: string;
    preview: string;
    fit: string;
    newImageReady: string;
    noCredentials: string;
    error: string;
    secondsAdded: string;
    submitted: string;
    image_ready: string;
    not_applied: string;
    cancel_unconfirmed: string;
    locate: string;
    cover: string;
    importTitle: string;
    importMode: string;
    importReplace: string;
    importAppend: string;
    importAppendNotice: string;
    importConfirm: string;
    errors: Record<string, string>;
  };
  ttsErrors: {
    summary: Record<TtsErrorCode, string>;
    action: Record<TtsErrorCode, string>;
    clientTimeout: string;
    diagnostics: string;
    providerMessage: string;
    errorCode: string;
    providerCode: string;
    requestId: string;
    attempts: string;
    source: string;
    httpStatus: string;
    voiceFallback: string;
    partial: string;
    partialSummary: string;
    segmentFailure: string;
    sources: Record<'provider' | 'backend' | 'client' | 'local', string>;
  };
  common: {
    newTask: string;
    privacy: string;
    terms: string;
    support: string;
    close: string;
    closeTab: string;
    cancel: string;
    confirm: string;
    colon: string;
    /** Generic "try again" action (audit #1: the list error needs a retry). */
    retry: string;
    relativeTime: { justNow: string; today: string };
  };
  header: {
    languageSelector: string;
    english: string;
    chinese: string;
    switchToLightMode: string;
    switchToDarkMode: string;
  };
  adminSettings: {
    groupApp: string;
    groupAi: string;
    groupMedia: string;
    general: string;
    generalDesc: string;
    language: string;
    theme: string;
    lightTheme: string;
    darkTheme: string;
    autoTheme: string;
    generalAutoSaveNote: string;
    title: string;
    subtitle: string;
    searchSettings: string;
    searchSettingsPlaceholder: string;
    noMatchingSettings: string;
    clearSearch: string;
    inactive: string;
    edit: string;
    delete: string;
    loading: string;
    cancel: string;
    modelSettings: string;
    modelSettingsDesc: string;
    integrationsSettings: string;
    integrationsSettingsDesc: string;
    modelChat: string;
    modelFast: string;
    modelVideoCut: string;
    modelVision: string;
    modelCoding: string;
    modelPreset: string;
    modelCustom: string;
    modelProvider: string;
    modelName: string;
    modelApiUrl: string;
    modelApiKey: string;
    modelApiKeyPlaceholder: string;
    modelTemperature: string;
    modelMaxTokens: string;
    modelTestConnection: string;
    modelTesting: string;
    modelTestSuccess: string;
    modelTestFailed: string;
    modelSave: string;
    modelSaving: string;
    modelSaveSuccess: string;
    modelSaveError: string;
    modelUsingEnv: string;
    modelUsingDb: string;
    modelDomestic: string;
    modelInternational: string;
    modelResetToDefault: string;
    modelParameters: string;
    modelSelectProvider: string;
    modelSelectModel: string;
    modelApiUrlPlaceholder: string;
    modelNamePlaceholder: string;
    modelFetchModels: string;
    modelFetchingModels: string;
    modelFetchModelsError: string;
    modelNoModelsFound: string;
    modelFetchModelsHint: string;
    modelOrInputManually: string;
    // Two-layer model settings
    modelProviders: string;
    modelProvidersDesc: string;
    modelAddProvider: string;
    modelEditProvider: string;
    modelDeleteProvider: string;
    modelDeleteProviderConfirm: string;
    modelProviderName: string;
    modelProviderNamePlaceholder: string;
    modelProviderType: string;
    modelProviderSaved: string;
    modelProviderDeleted: string;
    modelProviderCreateError: string;
    modelAssignments: string;
    modelAssignmentsDesc: string;
    modelNoProviders: string;
    modelProviderInUse: string;
    modelAssignmentSaved: string;
    modelAssignmentDeleted: string;
    // Model settings quick-start empty states (desktop-config-free-startup)
    modelQuickStartTitle: string;
    modelQuickStartDesc: string;
    modelQuickStartAddProvider: string;
    modelAssignmentsNeedProvider: string;
    modelAssignmentsGoProviders: string;
    // Tab layout & provider enhancements
    tabProviders: string;
    tabAssignments: string;
    tabAdvanced: string;
    apiFormat: string;
    apiFormatAuto: string;
    apiFormatOpenai: string;
    apiFormatAnthropic: string;
    defaultModels: string;
    effectiveConfig: string;
    configSource: string;
    configFromDb: string;
    configFromEnv: string;
    envFallbackDesc: string;
    envFallbackTitle: string;
    envVarFunctionType: string;
    envVarPrefix: string;
    envVarUrlKey: string;
    envVarApiKeyKey: string;
    envVarModelKey: string;
    envVarDescription: string;
    envVarChatDesc: string;
    envVarFastDesc: string;
    envVarVideoCutDesc: string;
    envVarVisionDesc: string;
    envVarCodingDesc: string;
    effectiveConfigDesc: string;
    effectiveConfigRefresh: string;
    effectiveConfigLoading: string;
    effectiveConfigUrl: string;
    effectiveConfigModel: string;
    effectiveConfigSource: string;
    effectiveConfigNotConfigured: string;
    effectiveConfigErrorBadge: string;
    effectiveConfigErrorDesc: string;
    testConnectionFormat: string;
    modelInfo: string;
    formatUsed: string;
    providerCard: string;
    modelApiKeyRequired: string;
    modelDeleteProviderError: string;
    modelModelsFound: string;
    modelKeyNotSet: string;
    modelRequestFailed: string;
    confirmDelete: string;
    cancelDelete: string;
    deleting: string;
    saving: string;
    save: string;
    // Settings panels - shared
    settingsUnsaved: string;
    settingsSaveSuccess: string;
    settingsSaveError: string;
    settingsResetSuccess: string;
    settingsResetError: string;
    settingsRestoreDefaults: string;
    settingsResetting: string;
    settingsResetConfirmTitle: string;
    settingsResetConfirmMessage: string;
    settingsLogging: string;
    settingsVerboseLog: string;
    settingsProgressInterval: string;
    settingsLogLevel: string;
    // TTS Settings
    ttsSettings: string;
    ttsSettingsDesc: string;
    ttsConcurrency: string;
    ttsConcurrencyDesc: string;
    ttsConcurrentThreads: string;
    ttsMaxConcurrentThreads: string;
    ttsConcurrencyInvariantError: string;
    ttsRequestTimeout: string;
    ttsBatchTimeout: string;
    ttsRetry: string;
    ttsRetryDesc: string;
    ttsMaxRetries: string;
    ttsRetryDelay: string;
    ttsBackoffFactor: string;
    ttsLimits: string;
    ttsLimitsDesc: string;
    ttsMaxSegments: string;
    ttsMaxCharsPerSegment: string;
    ttsMaxTotalChars: string;
    ttsVoices: string;
    ttsVoicesDesc: string;
    // Voice list editor
    voiceSearch: string;
    voiceAllCategories: string;
    voiceAllGenders: string;
    voiceMale: string;
    voiceFemale: string;
    voiceAdd: string;
    voiceEdit: string;
    voiceDelete: string;
    voiceTotal: string;
    voiceNoResults: string;
    voiceValue: string;
    voiceLabel: string;
    voiceCategory: string;
    voiceGender: string;
    voiceLanguage: string;
    voiceDescription: string;
    voiceCatGeneral: string;
    voiceCatDialect: string;
    voiceCatRoleplay: string;
    voiceCatNarration: string;
    voiceCatAudiobook: string;
    // YouTube Settings
    youtubeSettings: string;
    youtubeSettingsDesc: string;
    ytDownload: string;
    ytRuntime: string;
    ytRuntimeDesc: string;
    ytCheckUpdates: string;
    ytStatusError: string;
    ytActiveVersion: string;
    ytAvailableVersion: string;
    ytLastChecked: string;
    ytLastUpdated: string;
    ytRuntimeStates: Record<string, string>;
    ytDownloadDesc: string;
    ytMaxConcurrent: string;
    ytTimeout: string;
    ytMaxRetries: string;
    ytRetryDelay: string;
    ytUpload: string;
    ytUploadDesc: string;
    ytUploadTimeout: string;
    ytQuality: string;
    ytQualityDesc: string;
    ytVideoQuality: string;
    ytAudioQuality: string;
    ytOutputFormat: string;
    ytFileManagement: string;
    ytFileManagementDesc: string;
    ytAutoCleanup: string;
    ytRetentionHours: string;
    ytGenerateThumbnail: string;
    ytLogProgress: string;
    ytProgressInterval: string;
    // Upload Settings
    uploadSettings: string;
    uploadSettingsDesc: string;
    uploadConcurrent: string;
    uploadConcurrentDesc: string;
    uploadMaxConcurrent: string;
    uploadQueueMaxLength: string;
    uploadTimeout: string;
    uploadEnableQueue: string;
    uploadFileLimits: string;
    uploadFileLimitsDesc: string;
    uploadVideoMax: string;
    uploadAudioMax: string;
    uploadImageMax: string;
    uploadRetry: string;
    uploadMaxRetries: string;
    uploadRetryDelay: string;
    uploadExponentialBackoff: string;
    uploadThumbnail: string;
    uploadThumbnailDesc: string;
    uploadAutoThumbnail: string;
    uploadThumbnailQuality: string;
    uploadThumbnailMaxWidth: string;
    uploadThumbnailMaxHeight: string;
    uploadTempFiles: string;
    uploadAutoCleanup: string;
    uploadRetentionHours: string;
    uploadTempDir: string;
    // Watermark Settings
    watermarkSettings: string;
    watermarkSettingsDesc: string;
    wmRemoval: string;
    wmRemovalDesc: string;
    wmConcurrentThreads: string;
    wmMaxConcurrentThreads: string;
    wmBatchFrames: string;
    wmBatchTimeout: string;
    wmProgressIntervalFrames: string;
    wmThreadLogging: string;
    wmConcurrencyInvalid: string;
    // Video Analysis Settings
    videoAnalysisSettings: string;
    videoAnalysisSettingsDesc: string;
    vaQueueManagement: string;
    vaQueueManagementDesc: string;
    vaMaxConcurrentAnalyses: string;
    vaEnableSingleVideoQueue: string;
    vaVlmProcessing: string;
    vaVlmProcessingDesc: string;
    vaConcurrentThreads: string;
    vaApiTimeout: string;
    vaMaxRetries: string;
    vaFrameExtraction: string;
    vaFrameExtractionDesc: string;
    vaDefaultFrameInterval: string;
    vaMaxFramesPerVideo: string;
    vaSupportedFormats: string;
    vaDurationStrategy: string;
    vaShortVideos: string;
    vaMediumVideos: string;
    vaLongVideos: string;
    vaMaxDuration: string;
    vaFrameInterval: string;
    vaMaxFrames: string;
    vaPerformance: string;
    vaPerformanceDesc: string;
    vaEnablePerfLog: string;
    vaLogConcurrencyStats: string;
    vaMaxVideoDuration: string;
    vaTempFiles: string;
    vaVideoDownloadDir: string;
    vaFrameExtractPrefix: string;
    vaAutoCleanup: string;
    vaCleanupTimeout: string;
    vaLogAnalysisContent: string;
    vaLogFrameProcessingTime: string;
  };
  tasks: {
    videoEditing: string;
    brainstormingComingSoon: string;
    aiChat: string;
    types: { video: string; chat: string };
    defaultPageTitle: string;
    newTaskMenu: { create: string; switchTo: string };
  };
  videoProjects: {
    closeUnsavedTitle: string;
    closeUnsavedBody: string;
    closeSaveSlowBody: string;
    keepOpen: string;
    closeAnyway: string;
    timelineRepaired: string;
    timelineUnreadable: string;
    restoreBackup: string;
    restoreBackupConfirmTitle: string;
    restoreBackupConfirmBody: string;
    backupRestored: string;
    backupRestoredAll: string;
    backupUnreadable: string;
    discardBackup: string;
    discardBackupConfirmBody: string;
    title: string;
    projectActions: string;
    closeMenu: string;
    all: string;
    recent: string;
    uncategorized: string;
    categories: string;
    newProject: string;
    newCategory: string;
    search: string;
    searchPlaceholder: string;
    sortRecent: string;
    sortCreated: string;
    sortName: string;
    rename: string;
    moveToCategory: string;
    delete: string;
    deleteConfirmTitle: string;
    deleteConfirm: string;
    deleteCategoryConfirm: string;
    openProject: string;
    lastOpened: string;
    lastUpdated: string;
    neverOpened: string;
    emptyTitle: string;
    emptyHint: string;
    noResults: string;
    untitled: string;
    save: string;
    cancel: string;
    create: string;
    projectName: string;
    projectNamePlaceholder: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    categoryName: string;
    categoryNamePlaceholder: string;
    backToProjects: string;
    projectCount: string;
    categoryAll: string;
    sidebarHeading: string;
    cardsHeading: string;
    saved: string;
    saving: string;
    saveError: string;
    loadError: string;
    cover: string;
    clearSearch: string;
    clearFilters: string;
    sortLabel: string;
    startFromSample: string;
    /** audit #5 follow-up: the created project name, never the button copy. */
    sampleProjectName: string;
    deletedWithUndo: string;
    restore: string;
    trashFilter: string;
    deleteConfirmSoft: string;
    loadErrorHint: string;
    sampleBadge: string;
    clearSample: string;
    loadSampleScript: string;
    noScriptYet: string;
    estimatedTotal: string;
    segmentCount: string;
  };
  welcome: {
    title: string;
    subtitle: string;
    description: string;
    videoEditingDesc: string;
    aiChatDesc: string;
  };
  taskContent: {
    willBeImplemented: string;
    workspaceDescription: string;
  };
    timeline: {
      toolbar: {
        select: string;
        cut: string;
        copy: string;
        delete: string;
        organizeMaterials: string;
        motion: string;
        effects: string;
        transitions: string;
        subtitles: string;
        exporting: string;
        zoomHint: string;
        importProject: string;
        exportJson: string;
        exportingJson: string;
        extractingSubtitles: string;
        invalidJsonFile: string;
        volumeControl: string;
        comingSoonBadge: string;
      };
    shortcuts: {
      selectShortcut: string;
      cutShortcut: string;
      copyShortcut: string;
      pasteShortcut: string;
      deleteShortcut: string;
      motionShortcut: string;
      effectsShortcut: string;
      subtitlesShortcut: string;
      exportShortcut: string;
    };
    status: {
      selectedItems: string;
      currentTool: string;
    };
    trackBar: {
      actualDuration: string;
      scriptNotOnTimeline: string;
      dismissHint: string;
      tracks: string;
      materials: string;
      duration: string;
      addTrack: string;
      addVideoTrack: string;
      addImageTrack: string;
      addAudioTrack: string;
      addSubtitleTrack: string;
    };
    track: {
      videoTrack: string;
      audioTrack: string;
      subtitleTrack: string;
      imageTrack: string;
      mainVisual: string;
      visualTrack: string;
      narrationTrack: string;
      imageShort: string;
      audioShort: string;
      subtitleShort: string;
      mute: string;
      unmute: string;
      materialMissing: string;
      lock: string;
      unlock: string;
      show: string;
      hide: string;
      selectAll: string;
      selectAllEmptyHint: string;
      editSubtitles: string;
      editSubtitlesHint: string;
      trackLocked: string;
      selected: string;
      removeTrack: string;
      removeTrackConfirm: string;
      removeTrackLast: string;
      removeTrackLastOfGroup: string;
      dropVideoHere: string;
      dropImageHere: string;
      dropAudioHere: string;
      dropSubtitleHere: string;
      dropToTrack: string;
      copyOf: string;
      noTracks: string;
      noTracksDescription: string;
      // Round-2 client-preview local-download mask (spec §3.3.7)
      localTranscoding: string;
      localDownloading: string;
      localDownloadFailed: string;
      localWillStream: string;
    };
    messages: {
      externalUpdateRejected: string;
      splitTooCloseToEdge: string;
      incompatibleTrack: string;
      materialNotFound: string;
      noAudioItems: string;
      noSubtitleTrack: string;
      subtitleExtractionFailed: string;
      subtitleExtractionSuccess: string;
      replaceSubtitlesTitle: string;
      replaceSubtitlesBody: string;
      replaceSubtitlesConfirm: string;
      subtitleTrackLocked: string;
      editLockedByAgent: string;
        subtitleExtractionError: string;
        subtitlePrefix: string;
        operationGenerated: string;
        operationReplaced: string;
        organizeMaterialsSuccess: string;
        organizeMaterialsNoItems: string;
        organizeMaterialsAlreadyTidy: string;
        durationUnknownFallback: string;
        probingDuration: string;
        featureComingSoon: string;
        detachAudioNoAudio: string;
        detachAudioUnavailable: string;
        effectsRequireSelection: string;
        transitionsRequireSelection: string;
        exportJsonSuccess: string;
        exportJsonError: string;
        exportInvalidTimelineState: string;
        exportInvalidMaterials: string;
        exportUnknownError: string;
        organizeMaterialsDescription: string;
        importProjectSuccess: string;
        importProjectError: string;
        importProjectInvalidData: string;
        batchTranscriptionRequestFailed: string;
        batchTranscriptionFailed: string;
        subtitleExtractionUnknownError: string;
        swapHint: string;
    };
    transition: {
      badgeIn: string;
      badgeOut: string;
      clearIn: string;
      clearOut: string;
      clearAll: string;
      lockedHint: string;
    };
    cameraMotion: {
      title: string;
      openPanel: string;
      clipLabel: string;
      multiSelected: string;
      applyToAllSelected: string;
      tab2d: string;
      tab3d: string;
      presetsLabel: string;
      stageTitle: string;
      intensity: string;
      intensityValue: string;
      easing: string;
      easingLinear: string;
      easingEaseIn: string;
      easingEaseOut: string;
      easingEaseInOut: string;
      range: string;
      rangeWholeClip: string;
      rangeCustom: string;
      startOffset: string;
      windowDuration: string;
      seconds: string;
      advanced: string;
      keyframeStart: string;
      keyframeEnd: string;
      fieldScale: string;
      fieldX: string;
      fieldY: string;
      fieldRoll: string;
      fieldRotateX: string;
      fieldRotateY: string;
      fieldDolly: string;
      reverse: string;
      reverseAria: string;
      apply: string;
      cancel: string;
      reset: string;
      discardConfirm: string;
      discardTitle: string;
      discardAction: string;
      webglDegraded: string;
      qualityHintCover: string;
      qualityHintRoll: string;
      qualityHintClamped: string;
      disabledNoSelection: string;
      disabledNotVisual: string;
      disabledTrackLocked: string;
      badgeTitle: string;
      degradedBadge: string;
      degradedBadgeDismiss: string;
      stageScrub: string;
      stageScrubValue: string;
      stagePlay: string;
      stagePause: string;
      // 多关键帧曲线与舞台直接取景（camera-motion-keyframe-curves §4.5）
      keyframesLabel: string;
      keyframeStripHint: string;
      keyframeItem: string;
      keyframeItemLocked: string;
      keyframeAdd: string;
      keyframeAddBlockedOutside: string;
      keyframeAddBlockedTooClose: string;
      keyframeAddBlockedLimit: string;
      keyframeRemove: string;
      keyframeRemoveBlocked: string;
      segmentEasingAria: string;
      curveEasingNote: string;
      windowBandLabel: string;
      stageOverlayLabel: string;
      stageOverlayHint: string;
      stageDragHint: string;
      keyframeCounter: string;
      keyframeEditing: string;
      presets: {
        none: string;
        pushIn: string;
        pullOut: string;
        panLeft: string;
        panRight: string;
        panUp: string;
        panDown: string;
        zoomPanDiagonal: string;
        rollSlight: string;
        dollyIn3d: string;
        dollyOut3d: string;
        orbitLeft: string;
        orbitRight: string;
        tiltDown: string;
        tiltUp: string;
        parallaxPush: string;
        sway3d: string;
        custom: string;
      };
    };
    subtitleEditModal: {
      styleSettings: string;
      editingSingle: string;
      editingAll: string;
      applyToAll: string;
      presets: {
        default: string;
        classic: string;
        modern: string;
        elegant: string;
        tech: string;
      };
      fonts: {
        default: string;
        serif: string;
        sansSerif: string;
        monospace: string;
      };
      positions: {
        top: string;
        upper34: string;
        center: string;
        lower34: string;
        bottom: string;
      };
      closeAriaLabel: string;
      discardChangesTitle: string;
      discardChangesBody: string;
      discardChangesConfirm: string;
      noSubtitlesHint: string;
      presetsHeading: string;
      presetSample: string;
      fontFamily: string;
      fontSize: string;
      fontColor: string;
      backgroundColor: string;
      enableBackground: string;
      position: string;
      stylePreview: string;
      stylePreviewSample: string;
      contentHeading: string;
      contentHint: string;
      itemPreviewFallback: string;
      countSummary: string;
      title: string;
      subtitle: string;
      noSubtitles: string;
      subtitleText: string;
      startTime: string;
      duration: string;
      save: string;
      cancel: string;
      placeholder: string;
    };
    ruler: {
      zoomIn: string;
      zoomOut: string;
      resetZoom: string;
      timelineTooltip: string;
      playing: string;
      scrubAriaLabel: string;
      resetZoomAriaLabel: string;
    };
    sentenceSegment: {
      timeLabel: string;
      durationUnit: string;
      sentenceCount: string;
    };
    audioDisplay: {
      toggleTitle: string;
    };
    panelAriaLabel: string;
  };
  materialsPanel: {
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    deleteConfirmBodyMany: string;
    deleteInUseBody: string;
    deleteInUseBodyMany: string;
    deleteBlockedLocked: string;
    deleteConfirmAction: string;
    deleteFailedClipsRemoved: string;
    title: string;
    aiAutoMix: string;
    upload: string;
    filterAll: string;
    filterVideo: string;
    filterAudio: string;
    filterImage: string;
    typeVideo: string;
    typeAudio: string;
    typeImage: string;
    typeSubtitle: string;
    noMaterials: string;
    empty: {
      allTitle: string;        allDesc: string;
      videoTitle: string;      videoDesc: string;
      audioTitle: string;      audioDesc: string;
      imageTitle: string;      imageDesc: string;
      frameTitle: string;      frameDesc: string;
      characterTitle: string;  characterDesc: string;
      sceneTitle: string;      sceneDesc: string;
      storyboardTitle: string; storyboardDesc: string;
      dragHint: string;
    };
    searchVideos: string;
    searchAudios: string;
    searchImages: string;
    materialsCount: string;
    uploadingProgress: string;
    uploadingMaterial: string;
    subtitleContentError: string;
    subtitleDownloadError: string;
    batchAnalysisTooltip: string;
    downloadingVideo: string;
    downloadFailed: string;
    retryDownload: string;
    cacheStatus: {
      pending: string;
      downloading: string;
      ready: string;
      failed: string;
      retry: string;
      scrubWaiting: string;
    };
        aiAnalyzing: string;
    viewAnalysisResult: string;
    aiVideoAnalysis: string;
    preview: string;
    download: string;
    downloadMaterial: string;
    aiMixing: string;
    aiMixingTooltip: string;
    myMaterials: string;
    myMaterialsDescription: string;
    loadingMaterials: string;
    loadError: string;
    retry: string;
    noMaterialsFound: string;
    selectAll: string;
    deselectAll: string;
    selectedCount: string;
    addToMaterialManagement: string;
    totalMaterials: string;
    aiImage: string;
    aiVideo: string;
    aiAudioTitle: string;
    aiAudio: string;
    aiAudioText: string;
    aiAudioTextPlaceholder: string;
    aiAudioSpeed: string;
    aiAudioSelectVoice: string;
    aiAudioLoadingVoices: string;
    aiAudioCancel: string;
    aiAudioStartSynthesis: string;
    aiAudioSuccess: string;
    aiAudioFailed: string;
    videoProcessing: string;
    watermarkRemovalTab: string;
    selectVideoForWatermark: string;
    noVideoMaterials: string;
    deleteStoryboardPack: string;
    deleteStoryboardPackConfirm: string;
    storyboardPack: string;
    characterPack?: string;
    scenePack?: string;
    framePack?: string;
    filterCharacterPack?: string;
    filterScenePack?: string;
    filterFramePack?: string;
    deleteCharacterPack?: string;
    deleteCharacterPackConfirm?: string;
    deleteScenePack?: string;
    deleteScenePackConfirm?: string;
    deleteFramePack?: string;
    deleteFramePackConfirm?: string;
    framePackBadge?: string;
    addFramesToPack?: string;
    addFramesToPackDisabledHint?: string;
    addFramesToPackInFlight?: string;
    deleteFrame?: string;
    deleteFrameConfirmTitle?: string;
    deleteFrameConfirmBody?: string;
    frameDeleted?: string;
    framePackUpdated?: string;
    framePackEmptiedRemoved?: string;
    referencePickerFramePack?: string;
    materialLibraryTab?: string;
    materialLibraryEmpty?: string;
    materialLibraryLoading?: string;
    materialLibrarySearchPlaceholder?: string;
    materialLibraryPage?: string;
    materialLibraryLoginRequired?: string;
    materialLibraryError?: string;
    materialLibraryReferenceLabel?: string;
    audioBrokenBlob?: string;
    referencePickerLocalUpload?: string;
    referencePickerStoryboardPack?: string;
    referencePickerCharacterPack?: string;
    referencePickerScenePack?: string;
    referencePickerLoading?: string;
    referencePickerEmpty?: string;
    referencePickerLoadFailed?: string;
    referencePickerSelectPackHint?: string;
    referencePickerClear?: string;
    mentionSelectImage?: string;
    mentionRefImages?: string;
    mentionAddRef?: string;
    gridPackOriginal?: string;
    gridPackCroppedFrames?: string;
    frames: string;
    generating: string;
    fluxGenerating: string;
    aiVideoGeneration: string;
    kenBurnsZoomIn: string;
    kenBurnsZoomInDesc: string;
    kenBurnsZoomOut: string;
    kenBurnsZoomOutDesc: string;
    clearAllMaterials: string;
    clearAllConfirmTitle: string;
    clearAllConfirmMessage: string;
    clearAllInUseMessage: string;
    deleteCleanupFailed: string;
    clearAllSuccess: string;
    noMaterialsToClear: string;
    clearAllPartialFail: string;
  };
  aiMixingModal: {
    title: string;
    subtitle: string;
    quickMode: string;
    quickModeDesc: string;
    quickModeFast: string;
    quickModeLowResource: string;
    professionalMode: string;
    professionalModeDesc: string;
    professionalModeHighPrecision: string;
    professionalModeBetterResults: string;
    frameIntervalLabel: string;
    frameIntervalUnit: string;
    frameIntervalHint: string;
    cancel: string;
    confirm: string;
    replaceWarningTitle: string;
    replaceWarningBody: string;
    preservedTracks: string;
    undoHint: string;
  };
  aiMixingProgress: {
    errorInternal: string;
    errorBackendUnreachable: string;
    errorInvalidRequest: string;
    errorImportFailed: string;
    analysisIncomplete: string;
    title: string;
    stepAnalyze: string;
    stepPlan: string;
    stepApply: string;
    analyzingVideos: string;
    planningHint: string;
    cancel: string;
    cancelled: string;
    done: string;
    success: string;
    noChanges: string;
    partialWarning: string;
    lockedTracksSkipped: string;
    blockedByAgent: string;
    errorNoMaterials: string;
    errorModelNotConfigured: string;
    errorUpstream: string;
    errorUnparseable: string;
    errorTimeout: string;
    errorInvalidResponse: string;
    errorGeneric: string;
  };
  agentUndo: {
    blockedWhileRunning: string;
    conflict: string;
    notUndoable: string;
  };
  imageOverlay: {
    done: string;
    revert: string;
    overlayLabel: string;
  };
  agentApply: {
    notApplied: string;
    reasons: {
      clipNotFound: string;
      trackNotFound: string;
      targetTrackMissing: string;
      invalidTime: string;
    };
    finishing: string;
    finishingTimedOut: string;
  };
  agentTimeline: {
    responseAuthor: string;
    undoneTag: string;
    undoAll: string;
    undoAllTitle: string;
    undoStep: string;
    undoStepItem: string;
    undoneNotice: string;
    executing: string;
    executed: string;
    partial: string;
    stop: string;
    collapsedSummary: string;
    collapsedSummaryErrors: string;
    cancelledNotice: string;
    parameters: string;
    result: string;
    liveRetrying: string;
    liveTool: string;
    liveProgress: string;
    liveWorking: string;
    thinking: string;
    thoughtProcess: string;
    analyzing: string;
    userAuthor: string;
    retry: string;
    retriesUsed: string;
    dismiss: string;
    errorPrefix: string;
    toolNames: {
      add_material_to_library: string;
      add_subtitles: string;
      add_to_track: string;
      acquire_web_materials: string;
      delegate_research: string;
      auto_fix_overlaps: string;
      batch_generate_tts: string;
      batch_storyboard_video: string;
      check_timeline: string;
      check_timeline_overlaps: string;
      compose_storyboard: string;
      delete_clip: string;
      describe_storyboard: string;
      expand_video_script: string;
      explore_tools: string;
      generate_ai_image: string;
      generate_ai_video: string;
      generate_storyboard: string;
      generate_tts: string;
      generate_video_script: string;
      set_video_script: string;
      get_video_script: string;
      list_tts_voices: string;
      get_timeline: string;
      image_to_video: string;
      batch_image_to_video: string;
      inspect_export: string;
      list_materials: string;
      move_clip: string;
      remove_material: string;
      review_frames: string;
      resize_clip: string;
      search_audio: string;
      search_image: string;
      search_materials: string;
      search_video: string;
      trim_clip: string;
      understand_video_script: string;
      view_image: string;
    };
  };
  agentStream: {
    errors: {
      connectionLost: string;
      stalled: string;
      totalTimeout: string;
      idleTimeout: string;
      parseError: string;
      serverError: string;
      toolError: string;
      cancelled: string;
      interruptedAfterTools: string;
      serverTimeout: string;
      providerAuth: string;
      providerRateLimit: string;
      contextOverflow: string;
      contextBudgetExceeded: string;
      toolSchemaBudget: string;
      modelCallLimit: string;
      toolCallLimit: string;
      providerError: string;
      emptyResponse: string;
      toolFailures: string;
      toolFailuresWithCause: string;
      agentError: string;
    };
  };
  batchAnalysisModal: {
    title: string;
    subtitle: string;
    quickMode: string;
    quickModeDesc: string;
    quickModeFast: string;
    quickModeLowResource: string;
    professionalMode: string;
    professionalModeDesc: string;
    professionalModeHighPrecision: string;
    professionalModeBetterResults: string;
    frameIntervalLabel: string;
    frameIntervalUnit: string;
    frameIntervalHint: string;
    cancel: string;
    confirm: string;
  };
  videoSearchModal: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    orientationLabel: string;
    orientationMixed: string;
    orientationLandscape: string;
    orientationPortrait: string;
    searchButton: string;
    searching: string;
    clickToPreview: string;
    clickToPreviewDesc: string;
    previewUnavailable: string;
    youtubeNetworkHint: string;
    preparingPreview: string;
    retryPreview: string;
    previewErrors: Record<string, string>;
    previewUnavailableHint: string;
    openInBrowser: string;
    selectedVideos: string;
    noSelection: string;
    author: string;
    reselectButton: string;
    confirmAddButton: string;
    validationErrorTitle: string;
    officialLibrary: string;
    youtubeLibrary: string;
    youtubeSearchPlaceholder: string;
    durationLabel: string;
    durationUnder1: string;
    durationUnder3: string;
    durationUnder5: string;
    durationUnder10: string;
    durationCustom: string;
    durationMinPlaceholder: string;
    durationMaxPlaceholder: string;
    seconds: string;
    videoPreview: string;
    channel: string;
    searchResults: string;
    resultsInfo: string;
    totalDuration: string;
    pageInfo: string;
    searchingLibrary: string;
    startSearchLibrary: string;
    searchHint: string;
    added: string;
    addToComposition: string;
    prevPage: string;
    nextPage: string;
    noPreview: string;
    itemsUnit: string;
    noSelectionHint: string;
    validationErrorHint: string;
    views: string;
  };
  videoPlayerPanel: {
    aspectRatios: {
      landscapeStandard: string;
      portraitMobile: string;
      traditionalScreen: string;
      square: string;
      ultrawide: string;
    };
    playback: {
      play: string;
      pause: string;
      volumeBoostUnavailable: string;
      // Round-2 client-preview readiness gate (spec §3.3.6)
      materialsDownloading: string;
      localMediaOverBudget: string;
    };
    controls: {
      volume: string;
      fullscreen: string;
      seekAriaLabel: string;
      previewVolumeAriaLabel: string;
      mute: string;
      unmute: string;
    };
    info: {
      title: string;
      resolution: string;
      format: string;
      aspectRatio: string;
      unknown: string;
    };
    export: {
      exportVideo: string;
      exporting: string;
    };
    placeholders: {
      noMaterialsInTimeline: string;
      clickPlayToPreview: string;
      currentAspectRatioLabel: string;
    };
    accessibility: {
      videoCompositionPanel: string;
      selected: string;
    };
    errorNoPlayableSource: string;
  };
  videoExportProgressModal: {
    title: string;
    progressStages: {
      queued: string;
      preparing: string;
      processing: string;
      composing: string;
      generating: string;
      almostDone: string;
      completed: string;
    };
    timeElapsed: string;
    pleaseWait: string;
    cancelExport: string;
    exportSuccess: string;
  };
  videoCoverModal: {
    title: string;
    button: string;
    templates: {
      title: string;
      tutorial: string;
      click: string;
      minimal: string;
    };
    source: {
      label: string;
      frame: string;
      upload: string;
      frameDisabledHint: string;
      noFramesAvailable: string;
    };
    scrubber: {
    };
    textTools: {
      font: string;
      size: string;
      color: string;
      align: string;
      bold: string;
      italic: string;
    };
    upload: {
      hint: string;
      drop: string;
    };
    actions: {
      cancel: string;
      download: string;
    };
    errors: {
      extractFailed: string;
      saveFailed: string;
      uploadFailed: string;
      renderFailed: string;
    };
    a11y: {
    };
  };
  videoExport: {
    nothingVisibleToExport: string;
    missingMaterials: string;
    degradedTitle: string;
    degradedImageOverlay: string;
    degradedSubtitles: string;
    degradedAudioItem: string;
    degradedEmbeddedAudio: string;
    blackTailNotice: string;
    moreItems: string;
    exportCompletedButDownloadFailed: string;
    exportTimeout: string;
    exportFailed: string;
    exportCancelled: string;
    failedStageMediaResolution: string;
    failedStageNormalization: string;
    failedStageCompose: string;
    compositionWarningsTitle: string;
    compositionWarningsTitleFailed: string;
    degradedTitleFailed: string;
  };
  videoSearch: {
    enterKeyword: string;
    searchFailed: string;
    networkError: string;
    selectVideoFirst: string;
    selectYoutubeVideoFirst: string;
    videoDurationValidationFailed: string;
  };
  scriptPanel: {
    tabsLabel: string;
    tabs: {
      narrationScript: string;
      aiVideoScript: string;
    };
    header: {
      title: string;
      generateScript: string;
      convertAllSpeech: string;
      progress: string;
      aiGenerate: string;
      generating: string;
      selectStoryboardPack: string;
    };
    actions: {
      convertSpeech: string;
      searchOnlineVideos: string;
      completeConversionFirst: string;
      previousVideo: string;
      nextVideo: string;
      editSentence: string;
      deleteSentence: string;
      addSentence: string;
      deleteSegment: string;
      convertAllSpeech: string;
      convertAllSpeechDesc: string;
      aiStoryboard: string;
      aiMatchVideo: string;
      aiMatching: string;
      aiMatchNotConfigured: string;
      noAvailableAnalyzedVideos: string;
    };
    narration: {
      label: string;
      editTooltip: string;
    };
    progress: {
      conversionProgress: string;
      progressStatus: string;
      completed: string;
      failed: string;
    };
    editing: {
      save: string;
      cancel: string;
      saveHint: string;
      cancelHint: string;
      editHint: string;
    };
    emptyState: {
      noScript: string;
      clickGenerate: string;
      scriptWillAppear: string;
    };
    video: {
      associatedVideos: string;
      loadingFailed: string;
      browserNotSupported: string;
      seconds: string;
      duration: string;
      loading: string;
      checkNetwork: string;
      retry: string;
      multipleVideos: string;
    };
    errors: {
      speechConversionFailed: string;
      batchConversionComplete: string;
      batchConversionPartial: string;
      batchConversionFailed: string;
      audioDownloadFailed: string;
      videoDurationInsufficient: string;
      audioFileNotFound: string;
      segmentTextEmpty: string;
      sentenceDeleteFailed: string;
      sentenceAddFailed: string;
      speechConvertFailed: string;
      subtitleRecognitionFailed: string;
    };
    messages: {
      segmentDeleted: string;
      sentenceDeleted: string;
      sentenceAdded: string;
      speechConvertComplete: string;
      confirmDeleteSegment: string;
      newSentencePlaceholder: string;
      confirmDelete: string;
      cancelDelete: string;
      speechConvertDescription: string;
    };
    segments: {
      segmentPrefix: string;
      speechSuffix: string;
      subtitleSuffix: string;
      generatedFrom: string;
      associatedVideo: string;
    };
    voiceSelector: {
      selectVoice: string;
      voiceType: string;
      retryLoad: string;
      loadingVoices: string;
      loadFailed: string;
      noVoicesAvailable: string;
      searchPlaceholder: string;
      genderAll: string;
      genderMale: string;
      genderFemale: string;
      noVoicesMatched: string;
      categories: {
        '通用场景': string;
        '趣味方言': string;
        '角色扮演': string;
        '播报解说': string;
        '有声阅读': string;
        '其他': string;
      };
    };
    aiVideoScript: {
      addSegment: string;
      removeSegment: string;
      scriptPlaceholder: string;
      characterImage: string;
      sceneImage: string;
      selectImage: string;
      removeImage: string;
      generateVideo: string;
      generating: string;
      generationFailed: string;
      retry: string;
      generatedVideo: string;
      emptyState: string;
      emptyHint: string;
      fromMaterials: string;
      pasteUrl: string;
      segmentTitle: string;
      cancel: string;
      noImagesInMaterials: string;
      cancelGeneration: string;
      aiGenerate: string;
      aiGenerating: string;
      modeDescription: string;
      modeKeyframe: string;
      modeReference: string;
      firstFrameImage: string;
      firstFrameRequired: string;
      lastFrameImage: string;
      lastFrameOptional: string;
      firstFrameMissing: string;
      referenceImage1: string;
      referenceImage2: string;
      referenceImage3: string;
      referenceImage4: string;
      referenceImageMissing: string;
      invalidImageUrl: string;
      durationLabel: string;
      expandScript: string;
      expandingScript: string;
      generateScript: string;
      autoTransition: string;
      autoTransitionHint: string;
      previousVideoNotGenerated: string;
      extractingFrame: string;
      autoTransitionMode: string;
      modalTitle: string;
      modalSubtitle: string;
      promptLabel: string;
      promptPlaceholder: string;
      durationSeconds: string;
      aspectRatioLabel: string;
      landscape: string;
      portrait: string;
      square: string;
      advancedOptions: string;
      fixedCamera: string;
      fixedCameraDesc: string;
      addWatermark: string;
      addWatermarkDesc: string;
      resolutionLabel: string;
      startGenerate: string;
      sentenceAiVideoButton: string;
      sentenceAiVideoGenerating: string;
      sentenceAiVideoSucceeded: string;
      sentenceAiVideoFailed: string;
      sentenceAiVideoModalSubtitle: string;
      sentenceAiVideoSuccessToast: string;
      sentenceAiVideoFailedToast: string;
      sentenceAiVideoDurationHint: string;
      aiPromptButton: string;
      aiPromptGenerating: string;
      aiPromptRetry: string;
      aiPromptFailedToast: string;
      // 「解说直接生成」专用：AI 视频脚本（画面描述）状态文案。
      // 前缀 videoScript* 以与相邻的 generating/generationFailed/retry（ARK 视频生成）
      // 及 aiPromptGenerating/aiPromptRetry（句级 ARK 提示词）区分，勿混用。
      videoScriptGenerating: string;
      videoScriptFailed: string;
      videoScriptRetry: string;
    };
  };
  videoEditing: {
    autoMix: {
      orphansIgnored: string;
      videoShort: string;
      noMaterials: string;
      noScriptMaterials: string;
      replaceConfirmTitle: string;
      replaceConfirmBody: string;
      applied: string;
      skippedNoAudio: string;
      skippedNoVideo: string;
      duplicatesIgnored: string;
      trackLocked: string;
      noTargetTrack: string;
      confirm: string;
      cancel: string;
    };
    clipCut: {
      processing: string;
      done: string;
      partialFailed: string;
      failed: string;
      clipDescription: string;
    };
    agentDock: {
      fabLabel: string;
      panelTitle: string;
      close: string;
      minimize: string;
      busy: string;
    };
  };
  videoScript: {
    tab: {
      aiVideo: string;
      normal: string;
    };
    chatToggle: {
      label: string;
      count: string;
      empty: string;
    };
    customPrompt: {
      placeholder: string;
      polish: string;
      polishing: string;
      undo: string;
    };
    generate: {
      aiVideo: string;
      normal: string;
    };
    validation: {
      empty: string;
    };
  };
  documentPanel: {
    title: string;
    creativeBrainstorming: string;
    creativeBrainstormingAriaLabel: string;
    polishContent: string;
    polishContentAriaLabel: string;
    generateScript: string;
    generatingScript: string;
    generateScriptAriaLabel: string;
    placeholder: string;
  };
  contentPolishModal: {
    title: string;
    subtitle: string;
    close: string;
    originalContent: string;
    noContent: string;
    selectPolishGoals: string;
    selectedCount: string;
    clear: string;
    loadingConfig: string;
    configLoadError: string;
    startPolish: string;
    polishing: string;
    selectGoals: string;
    polishResults: string;
    emptyStateTitle: string;
    emptyStateSubtitle: string;
    cancel: string;
    confirmApply: string;
    selected: string;
    errors: {
      polishFailed: string;
      allPolishFailed: string;
      intensityPolishFailed: string;
    };
    categoryNames: {
      platform: string;
      engagement: string;
      emotional: string;
      conversion: string;
      narrative: string;
      targeting: string;
      viral: string;
      controversial: string;
      uniqueness: string;
      structure: string;
      emphasis: string;
      memorable: string;
      credibility: string;
      immersive: string;
      innovative: string;
      psychological: string;
      motivation: string;
      practical: string;
      other: string;
    };
    intensityLabels: {
      light: string;
      medium: string;
      strong: string;
      deep: string;
      extreme: string;
    };
    polishGoals: {
      short_video: {
        name: string;
        description: string;
      };
      three_second_hook: {
        name: string;
        description: string;
      };
      engage_comments: {
        name: string;
        description: string;
      };
      reader_resonance: {
        name: string;
        description: string;
      };
      empathy: {
        name: string;
        description: string;
      };
      call_to_action: {
        name: string;
        description: string;
      };
      storytelling: {
        name: string;
        description: string;
      };
      pain_point: {
        name: string;
        description: string;
      };
      viral_potential: {
        name: string;
        description: string;
      };
      curiosity_gap: {
        name: string;
        description: string;
      };
      fan_sb: {
        name: string;
        description: string;
      };
      provoke_debate: {
        name: string;
        description: string;
      };
      differentiation: {
        name: string;
        description: string;
      };
      echo_ending: {
        name: string;
        description: string;
      };
      contrast_strong: {
        name: string;
        description: string;
      };
      golden_sentence: {
        name: string;
        description: string;
      };
      data_support: {
        name: string;
        description: string;
      };
      authority_quote: {
        name: string;
        description: string;
      };
      scenario_immersion: {
        name: string;
        description: string;
      };
      reverse_thinking: {
        name: string;
        description: string;
      };
      anxiety_marketing: {
        name: string;
        description: string;
      };
      benefit_driven: {
        name: string;
        description: string;
      };
      scarcity_urgency: {
        name: string;
        description: string;
      };
      social_proof: {
        name: string;
        description: string;
      };
      emotional_trigger: {
        name: string;
        description: string;
      };
      practical_tips: {
        name: string;
        description: string;
      };
    };
    multiGoalDescription: string;
    operationHint: string;
  };
    storyboardScriptTab: {
    selectStoryboardPack: string;
    selectStoryboardPackHint: string;
    generateSingleVideo: string;
    generateMultiple: string;
    selectVideo: string;
    candidates: string;
    batchGenerateMultiple: string;
    videoCount: string;
    candidateGenerating: string;
    candidateSucceeded: string;
    candidateFailed: string;
    expandTitle: string;
    expandGoalPlaceholder: string;
    expandGoalHint: string;
    expandStart: string;
    expandCancel: string;
    queued: string;
    queuedPosition: string;
    generationTimeout: string;
    noPacks: string;
    selectPackPlaceholder: string;
    packInfoFrames: string;
    packInfoSeparator: string;
    refreshPackList: string;
    segmentLabel: string;
    describingTitle: string;
    describeAllTitle: string;
    describing: string;
    describeAll: string;
    generatingInProgress: string;
    allVideosGenerated: string;
    batchGenerateAll: string;
    batchGenerate: string;
    generateAllVideosFirst: string;
    composing: string;
    composeAllVideos: string;
    composeVideo: string;
    loadingPack: string;
    describingFrames: string;
    composeFailed: string;
    retry: string;
    addFrame: string;
    generatedStatus: string;
    estimatedDuration: string;
    confirmDelete: string;
    deleteConfirmMessage: string;
    cancel: string;
    delete: string;
  };
  storyboardPreviewPanel: {
    title: string;
    batchCount: string;
    batchCountValue: string;
    batchLabel: string;
    aspectRatio: string;
    totalFrames: string;
    hint: string;
    ariaLabel: string;
  };
  welcomeGuide: {
    title: string;
    descriptionWithMaterials: string;
    descriptionWithoutMaterials: string;
    trimFirst: string;
    addMusic: string;
    generateSubtitles: string;
    adjustVolume: string;
    searchNature: string;
    generateAiVideo: string;
    createScript: string;
    searchMusic: string;
  };
  scriptGenerationModal: {
    title: string;
    close: string;
    languageLabel: string;
    languageOptions: {
      chinese: {
        label: string;
        description: string;
      };
      english: {
        label: string;
        description: string;
      };
      mixed: {
        label: string;
        description: string;
      };
    };
    consistencyLabel: string;
    consistencyOptions: {
      high: {
        label: string;
        description: string;
      };
      moderate: {
        label: string;
        description: string;
      };
      low: {
        label: string;
        description: string;
      };
    };
    segmentCountLabel: string;
    segmentCountHint: string;
    customRequirementsLabel: string;
    customRequirementsOptional: string;
    customRequirementsPlaceholder: string;
    charCount: string;
    cancelButton: string;
    generateButton: string;
  };
  creativeBrainstormingModal: {
    title: string;
    subtitle: string;
    close: string;
    closeAriaLabel: string;
    configPanel: {
      customCreativeTitle: string;
      customCreativeDescription: string;
      customCreativePlaceholder: string;
      startButton: string;
      startButtonDiscussing: string;
      validationError: string;
    };
    categories: {
      creationType: {
        title: string;
        description: string;
        options: {
          brandMarketing: { label: string; description: string };
          educationalTraining: { label: string; description: string };
          entertainmentContent: { label: string; description: string };
          productShowcase: { label: string; description: string };
          storytelling: { label: string; description: string };
        };
      };
      creationDomain: {
        title: string;
        description: string;
        options: {
          technologyDigital: { label: string; description: string };
          lifestyle: { label: string; description: string };
          businessFinance: { label: string; description: string };
          healthMedical: { label: string; description: string };
          artsCulture: { label: string; description: string };
          travelFood: { label: string; description: string };
        };
      };
      creationGoal: {
        title: string;
        description: string;
        options: {
          brandAwareness: { label: string; description: string };
          userEngagement: { label: string; description: string };
          knowledgeEducation: { label: string; description: string };
          salesPromotion: { label: string; description: string };
          audienceEntertainment: { label: string; description: string };
        };
      };
      contentStrategy: {
        title: string;
        description: string;
        options: {
          emotionalResonance: { label: string; description: string };
          dataDriven: { label: string; description: string };
          storyDriven: { label: string; description: string };
          interactiveEngagement: { label: string; description: string };
          professionalAuthority: { label: string; description: string };
        };
      };
      creativeExperts: {
        title: string;
        description: string;
        options: {
          creativeDirector: { label: string; description: string };
          marketingStrategist: { label: string; description: string };
          contentWriter: { label: string; description: string };
          visualDesigner: { label: string; description: string };
          uxExpert: { label: string; description: string };
        };
      };
    };
    experts: {
      creativeDirector: {
        name: string;
        title: string;
        expertise: string[];
        personality: string;
      };
      marketingStrategist: {
        name: string;
        title: string;
        expertise: string[];
        personality: string;
      };
      contentWriter: {
        name: string;
        title: string;
        expertise: string[];
        personality: string;
      };
      visualDesigner: {
        name: string;
        title: string;
        expertise: string[];
        personality: string;
      };
      uxExpert: {
        name: string;
        title: string;
        expertise: string[];
        personality: string;
      };
    };
    chatInterface: {
      title: string;
      roundLabel: string;
      discussingStatus: string;
      summarizingStatus: string;
      exportButton: string;
      emptyStateTitle: string;
      emptyStateSubtitle: string;
      continueButton: string;
      summaryButton: string;
      userInputPlaceholder: string;
      userInputPlaceholderDiscussing: string;
      userInputPlaceholderSummarizing: string;
    };
  };
  defaultContent: {
    documentDefault: string;
    scriptSegments: {
      segment1: {
        title: string;
        sentences: string[];
      };
      segment2: {
        title: string;
        sentences: string[];
      };
      segment3: {
        title: string;
        sentences: string[];
      };
    };
  };
  videoChatWindow: {
    inputPlaceholder: string;
    creativeBrainstormingTooltip: string;
    polishContentTooltip: string;
    generateScriptTooltip: string;
    generateScriptTooltipGenerating: string;
    clearChatTooltip: string;
    sendMessageTooltip: string;
    clearChatConfirm: string;
    emptyStateTitle: string;
    emptyStateSubtitle: string;
    scriptOptimizationTitle: string;
    scriptOptimizationDesc: string;
    editingSuggestionsTitle: string;
    editingSuggestionsDesc: string;
    startChatTitle: string;
    startChatDesc: string;
    agentToggleLabel: string;
    agentInputPlaceholder: string;
    inputAriaLabel: string;
    agentWorkingPlaceholder: string;
    agentUndoButton: string;
    agentUndoneLabel: string;
    agentOperations: string;
    thinkingInProgress: string;
    thinkingComplete: string;
    aiAnalyzingLabel: string;
    /** Tooltip / aria-label on the red stop button shown while the agent is busy. */
    stopAgentTooltip: string;
    /** Label on the secondary ghost stop button inside the busy bar. */
    stopButtonLabel: string;
    /** Busy-bar label while the agent is in the thinking phase. */
    agentBusyThinking: string;
    /** Busy-bar label while the agent is running a tool. `{tool}` is replaced. */
    agentBusyTool: string;
    /** Busy-bar label when the agent has no specific tool / phase signal. */
    agentBusyWorking: string;
    /** Label for tool calls that ended in the `cancelled` status. */
    agentToolCancelled: string;
    // ── 全自动模式 YOLO（agent-yolo-autonomous-mode §4.9）──
    /** 开关标签；品牌词，中英文都不翻译。 */
    yoloToggleLabel: string;
    /** title：已武装。 */
    yoloTitleOn: string;
    /** title：关态（遇到不确定会提问）。 */
    yoloTitleOff: string;
    /** title：先开 Agent 模式。 */
    yoloTitleNeedsAgent: string;
    /** title：执行中不可切换。 */
    yoloTitleBusy: string;
    /** title：偏好尚未读取回来。 */
    yoloTitleLoading: string;
    /** 顶栏只读徽标的 title / aria-label。 */
    yoloBadgeTitle: string;
    /** 首次开启的一次性行内说明。 */
    yoloNotice: string;
    /** 说明条上的「知道了」。 */
    yoloNoticeDismiss: string;
    /** 写入失败的通知文案。 */
    yoloSaveFailed: string;
    /** 时间线上「YOLO 自动继续」小标记。 */
    yoloAutoContinue: string;
  };
  aiChat: {
    welcomePage: {
      title: string;
      subtitle: string;
      creativeAssistantTitle: string;
      creativeAssistantDesc: string;
      /** audit #22: the prompt handed to the composer, not the card blurb. */
      creativeAssistantPrompt: string;
      knowledgeAssistantTitle: string;
      knowledgeAssistantDesc: string;
      /** audit #22: the prompt handed to the composer, not the card blurb. */
      knowledgeAssistantPrompt: string;
    };
    emptyConversation: {
      title: string;
      subtitle: string;
    };
    messagesLabel: string;
    startFrom: string;
    replying: string;
    clearChatTooltip: string;
    sendMessageTooltip: string;
    aiReplying: string;
    enterToSendHint: string;
    conversationList: {
      heading: string;
      newChat: string;
      noConversations: string;
      startNewChat: string;
      chatbot: string;
      aiAgent: string;
      messages: string;
    };
    chatTypeModal: {
      title: string;
      subtitle: string;
      chatbotTab: string;
      workflowTab: string;
      agentTab: string;
      basicChatbot: string;
      chatbotDesc: string;
      startChatbot: string;
      fastResponse: string;
      quickAnswers: string;
      naturalChat: string;
      conversational: string;
      easyToUse: string;
      noSetupNeeded: string;
      loadingWorkflows: string;
      failedToLoadWorkflows: string;
      retry: string;
      noWorkflows: string;
      createWorkflowFirst: string;
      active: string;
      nodes: string;
      aiAgentTitle: string;
      agentDesc: string;
      comingSoon: string;
      taskPlanning: string;
      multiStepTasks: string;
      webSearch: string;
      realtimeInfo: string;
      codeExecution: string;
      runCodeSafely: string;
      cancel: string;
      workflowsAvailable: string;
      workflowsAvailableWithEmpty: string;
      emptyWorkflowHint: string;
      idLabel: string;
      updatedAt: string;
    };
  };
  videoProcessing: {
    tab: string;
    buttons: {
      close: string;
      next: string;
      back: string;
      done: string;
      return: string;
      minimize: string;
      cancel: string;
      retry: string;
      startProcessing: string;
      redetect: string;
      restored: string;
    };
    presets: {
      loose: string;
      standard: string;
      aggressive: string;
      custom: string;
    };
    selectVideo: {
      heading: string;
      description: string;
      noVideos: string;
      noVideosHint: string;
      tooLong: string;
    };
    params: {
      detectionPreset: string;
      volumeThreshold: string;
      volumeThresholdHint: string;
      minSilenceDuration: string;
      minSilenceHint: string;
      preservedGap: string;
      preservedGapHint: string;
    };
    stats: {
      originalDuration: string;
      newDuration: string;
      removedSegments: string;
      segments: string;
      savedTime: string;
      saved: string;
      estimatedNewDuration: string;
    };
    progress: {
      preparing: string;
      processing: string;
      completed: string;
      failed: string;
      detecting: string;
      detectSilence: string;
      networkError: string;
      networkErrorMsg: string;
      timeout: string;
      timeoutMsg: string;
      estimatedRemaining: string;
    };
    errors: {
      detectionFailed: string;
      detectionFailedShort: string;
      detectionError: string;
      processFailed: string;
      processFailedShort: string;
      submitFailed: string;
      unknownError: string;
      queryFailed: string;
      queryFailedShort: string;
    };
    segments: {
      empty: string;
      total: string;
      segmentsUnit: string;
      selected: string;
      canSave: string;
      selectAll: string;
      deselectAll: string;
      invertSelection: string;
      playContext: string;
    };
    waveform: {
      pause: string;
      play: string;
      previewEffect: string;
      stopPreview: string;
      preview: string;
      zoomHint: string;
    };
    duration: {
      minutes: string;
      seconds: string;
    };
    frameExtraction?: {
      tab: string;
      selectVideoHeading: string;
      selectVideoEmpty: string;
      ingestProgress: string;
      ingestFailed: string;
      ingestRetry: string;
      ingestCancel: string;
      capture: string;
      previousFrame: string;
      nextFrame: string;
      playPause: string;
      capturedListEmpty: string;
      capturedListTitle: string;
      capturedListCount: string;
      removeFrame: string;
      capReached: string;
      doneNoFrames: string;
      done: string;
      saving: string;
      saveSuccess: string;
      saveFailed: string;
      payloadTooLarge: string;
      seekHint: string;
      loadingDuration: string;
    };
  };
  mediaPreview: {
    zoomOut: string;
    zoomIn: string;
    reset: string;
    pause: string;
    play: string;
    close: string;
    imageShortcuts: string;
    imageShortcutsZoom: string;
    imageShortcutsReset: string;
    imageShortcutsClose: string;
    imageMouseWheel: string;
    imageMouseDrag: string;
    mediaShortcutsSpace: string;
    mediaShortcutsClose: string;
    imageShortcutsLine1: string;
    imageShortcutsLine2: string;
    mediaShortcutsLine: string;
  };
  storyboardPack: {
    defaultTitle: string;
    frames: string;
    close: string;
    originalImage: string;
    noFrames: string;
    frame: string;
    position: string;
    row: string;
    column: string;
    noDescription: string;
    deletePack: string;
    addToMaterials: string;
    useInScript: string;
    materials: string;
    prompt: string;
    gridSizeLabel: string;
    frameCountLabel: string;
    gridWillGenerate: string;
    gridWillUse: string;
    partialBadge: string;
    partialBanner: string;
    partialMissingScenes: string;
    partialErrorPrefix: string;
  };
  mobileWarning: {
    tablet: string;
    mobile: string;
    mobileDevice: string;
    title: string;
    description: string;
    useDesktop: string;
  };
  sceneCountInput: {
    label: string;
    placeholder: string;
    batchesHint: string;
    maxScenesExceededTip: string;
  };
  creativeBrainstorming: {
    inputPlaceholder: string;
    sendHint: string;
  };
  audioSearchModal: {
    title: string;
    searchPlaceholder: string;
    searchButton: string;
    searching: string;
    audioTypeLabel: string;
    audioTypeAll: string;
    audioTypeMusic: string;
    audioTypeSoundEffect: string;
    audioTypeSpeech: string;
    audioTypeAmbient: string;
    audioTypeNature: string;
    sortByLabel: string;
    sortByScore: string;
    sortByDownloads: string;
    sortByRating: string;
    sortByDurationDesc: string;
    sortByDurationAsc: string;
    sortByCreatedDesc: string;
    sortByCreatedAsc: string;
    durationFilterLabel: string;
    durationMinPlaceholder: string;
    durationMaxPlaceholder: string;
    durationTo: string;
    resultsTitle: string;
    resultsCount: string;
    selectedCount: string;
    clearSelection: string;
    noResults: string;
    noResultsHint: string;
    noQueryTitle: string;
    noQueryHint: string;
    previewTitle: string;
    descriptionLabel: string;
    audioInfoLabel: string;
    durationLabel: string;
    licenseLabel: string;
    sizeLabel: string;
    formatLabel: string;
    channelsLabel: string;
    sampleRateLabel: string;
    tagsLabel: string;
    addingAudios: string;
    addedCount: string;
    cancelButton: string;
    addingButton: string;
    addSelectedButton: string;
  };
  imageSearchModal: {
    title: string;
    searchPlaceholder: string;
    searchButton: string;
    searching: string;
    orientationLabel: string;
    orientationAll: string;
    orientationLandscape: string;
    orientationPortrait: string;
    orientationSquarish: string;
    colorLabel: string;
    colorAll: string;
    colorBlackAndWhite: string;
    colorBlack: string;
    colorWhite: string;
    colorYellow: string;
    colorOrange: string;
    colorRed: string;
    colorPurple: string;
    colorMagenta: string;
    colorGreen: string;
    colorTeal: string;
    colorBlue: string;
    orderByLabel: string;
    orderByRelevant: string;
    orderByLatest: string;
    orderByPopular: string;
    selectedCount: string;
    clearSelection: string;
    addingImages: string;
    addSelectedButton: string;
    deselect: string;
    select: string;
    addToMaterials: string;
    noDescription: string;
    noResultsTitle: string;
    noResultsHint: string;
    imagePreview: string;
    prevPage: string;
    nextPage: string;
    pageInfo: string;
  };
  aiImageModal: {
    title: string;
    subtitle: string;
    tabBasic: string;
    tabCharacter: string;
    tabScene: string;
    tabStoryboard: string;
    cancelButton: string;
    generatingButton: string;
    generateButton: string;
  };
  basicGenerationTab: {
    promptLabel: string;
    promptPlaceholder: string;
    sizeLabel: string;
    size1kSquare: string;
    size2kSquare: string;
    size169Landscape: string;
    size916Portrait: string;
    size169Wide: string;
    size916Wide: string;
    countLabel: string;
    countUnit: string;
    watermarkLabel: string;
    watermarkDesc: string;
  };
  storyboardTab: {
    aspectRatioLabel: string;
    aspectRatio11: string;
    aspectRatio169: string;
    aspectRatio916: string;
    aspectRatio43: string;
    aspectRatio34: string;
    promptLabel: string;
    promptPlaceholder: string;
    settingsTitle: string;
    settingsLocked: string;
    scriptPreviewLabel: string;
    languageLabel: string;
    backToInput: string;
    shotNumber: string;
    shotPlaceholder: string;
    emptyScript: string;
    chatTitle: string;
    chatYou: string;
    chatAI: string;
    chatPlaceholder: string;
    chatSend: string;
    confirmGenerate: string;
    scriptMinLengthHint: string;
    nextStepGenerate: string;
    generatingScript: string;
    scriptInfo: string;
    advancedOptions: string;
    skipScript: string;
    generatingFrames: string;
    generatingFramesDesc: string;
    croppedFrames: string;
    gridLabel: string;
    generateNew: string;
    retryButton: string;
    scriptGenerateFailed: string;
    scriptReviseFailed: string;
    scriptUpdated: string;
    backConfirm: string;
    generateFailed: string;
    storyboardImageAlt: string;
    partialFramesNotice: string;
    partialMissingScenes: string;
    emptyFramesNotice: string;
  };
  gridSizeSelectorTab: {
    frameCountLabel: string;
    gridUnit: string;
    custom: string;
    placeholder: string;
    willGenerate: string;
    willUse: string;
  };
  videoAnalysisModal: {
    title: string;
    subtitle: string;
    closeTooltip: string;
    videoDuration: string;
    framesExtracted: string;
    processingTime: string;
    analysisTime: string;
    frameAnalysisTitle: string;
    frameLabel: string;
    timePoint: string;
    summaryTitle: string;
    errorTitle: string;
    errorDefaultMessage: string;
    closeButton: string;
    loadingTitle: string;
    loadingDesc: string;
    videoLabel: string;
    secondsUnit: string;
    framesUnit: string;
  };
  videoScriptProgressModal: {
    titleWithVideo: string;
    titleWithoutVideo: string;
    stepPreparing: string;
    stepAnalyzing: string;
    stepGenerating: string;
    stepProcessing: string;
    descAnalyzing: string;
    descGeneratingWithVideo: string;
    descGeneratingWithoutVideo: string;
    descPleaseWait: string;
    analyzingVideo: string;
    statCompleted: string;
    statProcessing: string;
    statFailed: string;
    errorTitle: string;
    cancelButton: string;
  };
  videoCacheIndicator: {
    loading: string;
    loaded: string;
    error: string;
    notCached: string;
  };
  chatMessageBubble: {
    thinking: string;
    thoughtProcess: string;
    analyzingIntent: string;
    normalChat: string;
    copiedTitle: string;
    copyMessageTitle: string;
    convertToScriptTitle: string;
    generating: string;
    copied: string;
  };
  videoCut: {
    title: string;
    timelineControl: string;
    selectRange: string;
    dragGreenStart: string;
    dragRedEnd: string;
    blueCurrentPos: string;
    setStart: string;
    setEnd: string;
    createClip: string;
    preview: string;
    selectToPreview: string;
    clipList: string;
    clip: string;
    clipCount: string;
    exportClips: string;
    noClips: string;
    startBeforeEnd: string;
    minDuration: string;
    clipCreated: string;
    clipDeleted: string;
    noClipsToExport: string;
    noMaterial: string;
    clipsExported: string;
    exportUnavailable: string;
    startTimeLabel: string;
    endTimeLabel: string;
  };
  convertToScript: {
    title: string;
    subtitle: string;
    parameterSettings: string;
    scriptLanguage: string;
    chinese: string;
    english: string;
    mixed: string;
    segmentCount: string;
    segments: string;
    analysisDepth: string;
    basic: string;
    quickGen: string;
    detailed: string;
    balancedQuality: string;
    comprehensive: string;
    deepAnalysis: string;
    additionalOptions: string;
    includeVisual: string;
    visualDesc: string;
    includeAudio: string;
    audioDesc: string;
    videoUnderstanding: string;
    enabledDesc: string;
    disabledDesc: string;
    analysisMode: string;
    quickAnalysis: string;
    coverOnly: string;
    proAnalysis: string;
    multiFrame: string;
    selectVideoDesc: string;
    videoStatsPrefix: string;
    videoStatsTotal: string;
    videoStatsAnalyzed: string;
    videoStatsPending: string;
    selectedUnanalyzedPrefix: string;
    selectedUnanalyzed: string;
    noVideos: string;
    pleaseUpload: string;
    selectedCountPrefix: string;
    selectedCount: string;
    selectAll: string;
    deselectAll: string;
    analyzed: string;
    pending: string;
    unknownDuration: string;
    chatPreview: string;
    footerWithVideo: string;
    footerWithAnalysis: string;
    footerNoVideo: string;
    generating: string;
    startGenerate: string;
  };
  notFound: {
    title: string;
    description: string;
    goHome: string;
    goBack: string;
  };
  setupGuide: {
    title: string;
    description: string;
    stepProviderTitle: string;
    stepProviderDesc: string;
    stepTestTitle: string;
    stepTestDesc: string;
    stepAssignTitle: string;
    stepAssignDesc: string;
    goToSettings: string;
    later: string;
    settingsAttentionHint: string;
  };
  setupWizard: {
    title: string;
    subtitle: string;
    privacyNote: string;
    duration: string;
    stepOverview: string;
    stepProvider: string;
    stepModels: string;
    stepSearch: string;
    stepDone: string;
    stepVoice: string;
    stepGeneration: string;
    stepMedia: string;
    stepSource: string;
    stepRouter: string;
    stepRouterModels: string;
    stepManualOnly: string;
    sourceStep: { title: string; desc: string; saveFailed: string };
    routerStep: { name: string; title: string; desc: string; continueConnected: string; needsKey: string };
    routerModelsStep: { title: string; desc: string };
    manualOnlyStep: { title: string; desc: string; skipAll: string; notRouterNote: string };
    routedByRouter: { unavailableDesc: string; useOwn: string; useOwnBusy: string; useOwnFailed: string };
    group: Record<'models' | 'voice' | 'generation' | 'media' | 'search', { title: string; desc: string }>;
    stepCounter: string;
    start: string;
    resume: string;
    later: string;
    back: string;
    backToKey: string;
    next: string;
    saveContinue: string;
    verifyContinue: string;
    verifying: string;
    saving: string;
    savingChat: string;
    saveTest: string;
    testing: string;
    saveAnyway: string;
    skipSearch: string;
    skipVerify: string;
    retry: string;
    finish: string;
    finishPartial: string;
    finishPartialNote: string;
    doneTitle: string;
    donePartialTitle: string;
    doneDesc: string;
    openSettings: string;
    rerun: string;
    rerunDesc: string;
    needsSetup: string;
    discardPrompt: string;
    keepEditing: string;
    discard: string;
    showKey: string;
    hideKey: string;
    providerTitle: string;
    providerDesc: string;
    savedProviders: string;
    regionDomestic: string;
    regionInternational: string;
    customProvider: string;
    usingSaved: string;
    apiKey: string;
    apiKeyPlaceholder: string;
    keyKept: string;
    apiUrl: string;
    providerName: string;
    advanced: string;
    modelsTitle: string;
    modelsDesc: string;
    mainModel: string;
    manualModel: string;
    useSameForAll: string;
    visionHint: string;
    visionLikely: string;
    searchTitle: string;
    searchDesc: string;
    searchKeys: string;
    searchKeysHint: string;
    getKey: string;
    cap: Record<'chat' | 'fast' | 'video_cut' | 'vision' | 'research' | 'web_search' | 'tts' | 'asr' | 'voice_clone' | 'ai_image' | 'ai_video' | 'video_library' | 'image_library' | 'audio_library', { name: string; desc: string }>;
    state: {
      ready: string;
      inherited: string;
      missing: string;
      invalid: string;
      indeterminate: string;
      unavailable: string;
      readyRouter: string;
      optedOut: string;
    };
    source: { database: string; environment: string; inherited: string; router: string };
    err: {
      keyRequired: string;
      keyPlaceholder: string;
      keyInvalid: string;
      unreachable: string;
      noModelList: string;
      chatFailed: string;
      slotFailed: string;
      searchUnreachable: string;
      tooManyKeys: string;
      generic: string;
    };
  };
  skillrouter: {
    title: string;
    description: string;
    sidebarDesc: string;
    sourceBadge: string;
    chooser: {
      label: string;
      recommended: string;
      hint: string;
      router: { title: string; desc: string; points: string[] };
      manual: { title: string; desc: string; points: string[] };
    };
    connect: {
      title: string;
      noAccount: string;
      register: string;
      registerHint: string;
      keyLabel: string;
      keyPlaceholder: string;
      keyHint: string;
      prefixHint: string;
      savedKey: string;
      advanced: string;
      baseUrlLabel: string;
      baseUrlHint: string;
      verify: string;
      verifySaved: string;
      verifying: string;
      saveAndUse: string;
      saving: string;
      saveLater: string;
      coverageTitle: string;
      privacy: string;
      result: {
        ok: string;
        stillManual: string;
        invalid_credentials: { title: string; hint: string };
        unreachable: { title: string; hint: string };
        upstream_error: { title: string; hint: string };
        unverifiable: { title: string; hint: string };
      };
    };
    coverage: {
      sourceLabel: string;
      source: { router: string; manual: string };
      viaRouter: string;
      usingOwn: string;
      unavailable: string;
      manualOnlyNote: string;
    };
    quota: {
      label: string;
      remaining: string;
      resetsAt: string;
      resetHint: string;
      low: string;
      exhausted: string;
    };
    slots: {
      hint: string;
      staleAt: string;
      refresh: string;
      choose: string;
      recommended: string;
      test: string;
      testing: string;
      testOk: string;
      testFailed: string;
      loadFailed: string;
      loadFailedHint: string;
      emptyTitle: string;
      emptyHint: string;
      retry: string;
      chatOnly: string;
      visionIncompatible: string;
    };
    notice: { routed: string; useOwn: string; switching: string };
    panel: {
      loadFailed: string;
      retry: string;
      connectionTitle: string;
      keyLabel: string;
      state: { connected: string; unverified: string; invalid: string; unreachable: string };
      checkedAt: string;
      checkedAtStale: string;
      reverify: string;
      verifying: string;
      replaceKey: string;
      clearKey: string;
      openConsole: string;
      clearConfirmTitle: string;
      clearConfirmBody: string;
      clearConfirmAction: string;
      keyCleared: string;
      keyReplaced: string;
      switchedToRouter: string;
      switchedToManual: string;
      coverageTitle: string;
      coverageDesc: string;
      slotsTitle: string;
      slotsDesc: string;
    };
  };
  /** Gateway error codes -> wording; `{time}` / `{seconds}` templates fall back to `hintFallback`. */
  routerErrors: Record<string, { title: string; hint: string; hintFallback?: string }> & {
    unknown: { title: string; hint: string };
  };
  integrations: Record<'volcano_tts' | 'volcano_asr' | 'volcano_voice_clone' | 'ark_image' | 'ark_video' | 'pexels' | 'unsplash' | 'freesound', { name: string; desc: string; pitfall: string }> & {
    field: {
      apiKey: string;
      appId: string;
      accessToken: string;
      accessKey: string;
      appKey: string;
      resourceId: string;
      ttsResourceId: string;
      apiKeys: string;
      accessKeys: string;
      defaultModel: string;
      customModel: string;
      customProfile: string;
    };
    choice: Record<string, string>;
    warning: Record<'legacy_image_environment' | 'invalid_model_configuration' | 'integration_load_failed', string>;
    videoGeneration: Record<'modelLabel' | 'loading' | 'loadFailed' | 'retry' | 'unsupported' | 'notConfigured' | 'historyUnknown' | 'submissionUnknown' | 'waitTimeout' | 'artifactRetry'
      | 'configurationChanged' | 'downloadFailed' | 'generationFailed' | 'statusLabel' | 'taskLabel' | 'dismiss' | 'retryFailed', string> & {
      errorCodes: Record<string, string>;
    };
    hint: {
      configuredCount: string;
      keepSecret: string;
      replaceList: string;
      listHint: string;
      billedTest: string;
      priority: string;
      fromEnv: string;
    };
    action: {
      saveTest: string;
      save: string;
      saving: string;
      testing: string;
      clear: string;
      skip: string;
      skipGroup: string;
      skipOptional: string;
      continueLater: string;
      continueNext: string;
      change: string;
      reenable: string;
      configure: string;
      retype: string;
      saveAnyway: string;
    };
    test: Record<
      'ok' | 'okArk' | 'imageSaved' | 'invalid_credentials' | 'not_entitled' | 'rate_limited' | 'unreachable' | 'upstream_error' | 'unverifiable',
      string
    >;
    err: {
      placeholder: string;
      malformed: string;
      tooMany: string;
      invalidChoice: string;
      saveFailed: string;
      required: string;
      originForbidden: string;
      unknownField: string;
      invalidModel: string;
      loadFailed: string;
      replaced: string;
    };
    source: { database: string; environment: string; default: string; none: string };
    link: {
      getKey: string;
      docs: string;
      activate: string;
      copy: string;
      copied: string;
      external: string;
      noLink: string;
    };
    panel: {
      description: string;
      loadFailed: string;
      retry: string;
      loading: string;
      tavilyNote: string;
      openWebSearch: string;
      notUsing: string;
    };
    cta: { configure: string; missing: string };
  };
  narrationDirectScript: {
    modeNarrationDirect: string;
    modeNarrationDirectDesc: string;
    modeVideoUnderstanding: string;
    modeVideoUnderstandingDesc: string;
    title: string;
    stepComposeLabel: string;
    stepSplitLabel: string;
    draftLabel: string;
    draftPlaceholder: string;
    streamingHint: string;
    chatPanelTitle: string;
    chatPlaceholder: string;
    chatEmptyHint: string;
    roleUser: string;
    roleAssistant: string;
    assistantThinking: string;
    reasoningLabel: string;
    send: string;
    cancel: string;
    splitting: string;
    splitSentencesLabel: string;
    sentenceCount: string;
    sentencePlaceholder: string;
    emptySplitHint: string;
    addSentence: string;
    deleteSentence: string;
    next: string;
    back: string;
    appendButton: string;
    replaceButton: string;
    close: string;
    composeReadyHint: string;
    emptyDraftHint: string;
    splitFooterHint: string;
    defaultSegmentTitle: string;
  };
  browserWorkspace: BrowserWorkspaceCopy;
  workbench: {
    regions: {
      topBar: string;
      rail: string;
      script: string;
      preview: string;
      side: string;
      timeline: string;
    };
    topBar: {
      back: string;
      renameHint: string;
      renameLabel: string;
      renameFailed: string;
      lastModified: string;
      saving: string;
      saved: string;
      savedAt: string;
      saveError: string;
      saveErrorRetry: string;
      idle: string;
      backupFound: string;
      undo: string;
      redo: string;
      undoTitle: string;
      redoTitle: string;
      historyLockedAgent: string;
      assistant: string;
      assistantBusy: string;
      assistantShortcut: string;
      exportVideo: string;
      exporting: string;
      exportEmpty: string;
    };
    taskCenter: {
      button: string;
      buttonCount: string;
      title: string;
      empty: string;
      recent: string;
      segmentVoice: string;
      exportTask: string;
      statusPending: string;
      statusProcessing: string;
      statusCompleted: string;
      statusFailed: string;
      statusCancelled: string;
      displayOnlyNote: string;
      types: {
        ai_video: string;
        ai_image: string;
        image_to_video: string;
        tts: string;
        batch_tts: string;
        storyboard_video: string;
      };
    };
    rail: {
      script: string;
      materials: string;
      properties: string;
      assistant: string;
      layout: string;
      scriptTitle: string;
      materialsTitle: string;
      propertiesTitle: string;
      layoutTitle: string;
      presetScript: string;
      presetEdit: string;
      presetScriptHint: string;
      presetEditHint: string;
      resetLayout: string;
    };
    layout: {
      splitterLeft: string;
      splitterRight: string;
      splitterTimeline: string;
      tooNarrow: string;
    };
    script: {
      title: string;
      summary: string;
      followPlayback: string;
      generateDraft: string;
      defaultVoice: string;
      defaultVoiceUnset: string;
      changeVoice: string;
      changeVoiceDisabled: string;
      segmentList: string;
      placeholderHint: string;
    };
    segmentCard: {
      nowPlaying: string;
      audition: string;
      stopAudition: string;
      auditionUnavailable: string;
      auditionFailed: string;
      replaceVisual: string;
      replaceVisualDisabled: string;
      more: string;
      generateVoice: string;
      regenerateVoice: string;
      updateVoice: string;
      aiMatch: string;
      locate: string;
      revealNewVoice: string;
      locateUnavailable: string;
      delete: string;
      noVisual: string;
      visualConfigured: string;
      visualMissing: string;
      voiceReady: string;
      voiceOutdated: string;
      voiceOutdatedHint: string;
      voiceStale: string;
      voiceGenerating: string;
      voiceNone: string;
      subtitleReady: string;
      subtitleNone: string;
      visualDescriptions: string;
      duration: string;
      estimatedDuration: string;
      segmentLabel: string;
    };
    side: {
      tabMaterials: string;
      tabProperties: string;
    };
    materials: {
      searchPlaceholder: string;
      searchLabel: string;
      clearSearch: string;
      noMatch: string;
      add: string;
      addMaterial: string;
      filterAll: string;
      filterVideo: string;
      filterAudio: string;
      filterImage: string;
      filterPacks: string;
      usedInSegment: string;
      more: string;
      preview: string;
      addToTimeline: string;
      playAudio: string;
      pauseAudio: string;
      convertToVideo: string;
      convertingToVideo: string;
      cut: string;
      removeWatermark: string;
      downloading: string;
      deleteMaterial: string;
      downloadSubtitle: string;
      analysisWaiting: string;
      uploadFiles: string;
      tools: string;
      aiCreate: string;
      packKinds: string;
      categories: string;
    };
    inspector: {
      empty: string;
      editLocked: string;
      segment: string;
      segmentOf: string;
      timeRange: string;
      linkedClips: string;
      track: string;
      start: string;
      end: string;
      duration: string;
      sourceMaterial: string;
      resolution: string;
      format: string;
      position: string;
      sentences: string;
      voice: string;
      trackVolume: string;
      subtitleText: string;
      subtitleTextHint: string;
      subtitleStyle: string;
      cameraMotion: string;
      opacity: string;
      fitImage: string;
      multiSelected: string;
      totalDuration: string;
      fileName: string;
      type: string;
      source: string;
      cache: string;
      usedIn: string;
      notUsed: string;
      none: string;
    };
    canvas: {
      menu: string;
      title: string;
      ratioNote: string;
      counts: string;
    };
    preview: {
      title: string;
      materialPreviewPrefix: string;
      emptyHint: string;
      openMaterials: string;
      fullscreen: string;
      exitFullscreen: string;
    };
    assistant: {
      title: string;
      contextSegment: string;
      contextProject: string;
      close: string;
    };
    segmentCommands: {
      voiceDiscardedDeleted: string;
      voiceResultStale: string;
      candidateDelta: string;
      candidateNew: string;
      candidateStale: string;
      audition: string;
      stopAudition: string;
      auditionAnyway: string;
      applyToTimeline: string;
      placeOnTimeline: string;
      notNow: string;
      regenerate: string;
      voiceApplied: string;
      durationLonger: string;
      durationShorter: string;
      durationDialogLabel: string;
      optionAdjust: string;
      optionAdjustHint: string;
      optionKeep: string;
      optionEdit: string;
      optionEditHint: string;
      optionSkip: string;
      optionSkipHint: string;
      staleVersionNote: string;
      confirm: string;
      cancel: string;
      impactSegmentRef: string;
      impactShiftLater: string;
      impactShiftEarlier: string;
      impactLoose: string;
      impactMusic: string;
      impactLocked: string;
      impactTotal: string;
      impactGap: string;
      impactKeptLocked: string;
      stalePlan: string;
      invalidPlan: string;
      visualReplaced: string;
      visualCandidateOnly: string;
      replaceVisualMenu: string;
      dropReplace: string;
      dropAudioRejected: string;
      pickedVisualTitle: string;
      pickedVisualReplace: string;
      later: string;
      deleteTitle: string;
      deleteBody: string;
      deleteRemoveItems: string;
      deleteItemCount: string;
      deleteKeepNote: string;
      deleteLockedAgent: string;
      deleteConfirm: string;
      segmentDeleted: string;
      segmentDeletedScriptOnly: string;
      dragHandle: string;
      moveUp: string;
      moveDown: string;
      moved: string;
      movedScriptOnly: string;
      movedScriptOnlyLocked: string;
      reorderBlockedTitle: string;
      reorderInterleaved: string;
      reorderLocked: string;
      reorderPartial: string;
      reorderEditLocked: string;
      scriptOnly: string;
      applyNewVoice: string;
      voiceVersionItem: string;
      voiceVersionCurrent: string;
      voiceVersionStale: string;
      polish: string;
      polishTitle: string;
      voiceFailed: string;
      retrySegment: string;
      segmentVoice: string;
      useDefault: string;
      useDefaultNamed: string;
      overridden: string;
      restoreDefault: string;
      speed: string;
      regenerateWithSettings: string;
      defaultChangeTitle: string;
      defaultChangeBody: string;
      defaultChangeOverridden: string;
      defaultChangeFutureOnly: string;
      defaultChangeRegenerate: string;
      defaultChangeRegenerateHint: string;
      pendingVoices: string;
      applyAll: string;
      applyAllTitle: string;
      applyAllSkipped: string;
      allApplied: string;
      batchFill: string;
      batchFillTitle: string;
      batchFillVoices: string;
      batchFillSkip: string;
      batchFillNote: string;
      batchFillMissingVisual: string;
      batchFillNothing: string;
      batchFillStart: string;
      batchFillDone: string;
      retryTask: string;
      noCancelNote: string;
      /** Joins segment ordinals / clip counts in a sentence. */
      listSeparator: string;
      batchFillDesc: string;
    };
    segmentRefusals: {
      segmentNotFound: string;
      notOnTimeline: string;
      targetTrackLocked: string;
      noTargetTrack: string;
      spanOccupied: string;
      interleaved: string;
      candidateStale: string;
      nothingToDo: string;
    };
    canvasFit: {
      group: string;
      contain: string;
      containHint: string;
      cover: string;
      coverHint: string;
      blur: string;
      blurHint: string;
      sameRatio: string;
      menuLabel: string;
    };
    preflight: {
      title: string;
      exportAnyway: string;
      back: string;
      voicePending: string;
      voiceStale: string;
      subtitleNone: string;
      letterbox: string;
      goHandle: string;
      openCanvas: string;
      dontRemind: string;
      severityNote: string;
    };
    timelineTools: {
      renameHint: string;
      renameLabel: string;
      addImage: string;
      addSubtitle: string;
      expandEmpty: string;
      dropAppend: string;
      dropLocked: string;
      dropIncompatible: string;
    };
  };
  videoUnderstandingPlaceholder: {
    title: string;
    comingSoon: string;
    description: string;
    close: string;
  };
  /** 右侧 AI 助手双形态（AI 对话 / Agent 智能体）文案。 */
  assistant: {
    /** AI 对话面发送失败提示（/api/video-editing-chat 普通分支 catch）。 */
    chatSendFailed: string;
    surface: { chat: string; agent: string; label: string };
    chatWelcome: {
      title: string; subtitle: string; prompt1: string; prompt2: string; prompt3: string;
    };
    agentWelcome: {
      title: string; subtitle: string; prompt1: string; prompt2: string; prompt3: string;
    };
    tools: {
      skills: string; team: string; more: string; compact: string; newChat: string;
      teamHint: string; teamSaveFailed: string;
    };
  };
  auth: {
    title: string;
    subtitle: string;
    identifier: { label: string; placeholder: string };
    password: { label: string; show: string; hide: string; capsLock: string };
    remember: string;
    forgot: string;
    submit: string;
    submitting: string;
    or: string;
    noAccount: string;
    createAccount: string;
    backToLogin: string;
    invite: { label: string; hint: string };
    confirmPassword: { label: string };
    displayName: { label: string };
    username: { label: string };
    terms: { accept: string };
    error: {
      invalidCredentials: string;
      locked: string;
      rateLimited: string;
      retryIn: string;
      suspended: string;
      revoked: string;
      expired: string;
      network: string;
      graceExpired: string;
      bridgeUnavailable: string;
      serverNotConfigured: string;
      outdatedClient: string;
      maintenance: string;
      requestId: string;
      clockRollback: string;
      weakPassword: string;
      emailTaken: string;
      usernameTaken: string;
      inviteRequired: string;
      inviteInvalid: string;
      registrationDisabled: string;
      captchaRequired: string;
      passwordMismatch: string;
      termsRequired: string;
      required: string;
      // Account lifecycle (migration 0005).
      emailUnverified: string;
      accountDeleted: string;
      deletionPending: string;
      mailDisabled: string;
      unknown: string;
    };
    local: {
      entry: string;
      title: string;
      hint: string;
      submit: string;
      lockIn: string;
      attemptsLeft: string;
      defaultPasswordWarning: string;
      badge: string;
      sessionNote: string;
    };
    offline: { badge: string; daysLeft: string; lastVerified: string };
    menu: { label: string; accountCenter: string; devices: string; changePassword: string; logout: string };
    devices: { current: string; revoke: string; empty: string; title: string; unreachable: string };
    changePassword: { title: string; current: string; new: string; signOutOthers: string };
    passwordStrength: { weak: string; fair: string; strong: string; excellent: string };
    maintenance: { title: string; download: string };
    gateDisabled: { badge: string; title: string; devBadge: string };
    /**
     * Local single-user mode: no account server configured (fresh install or
     * an installation whose desktop-config.json has an empty accountServerUrl).
     * The app runs normally; this is an amber info strip, not an error.
     */
    localMode: { badge: string; note: string; hint: string };
    session: { plaintext: string };
    dev: { badge: string };
    /**
     * The signed-out screen for a session whose account was closed. It is NOT a
     * login-screen banner: only someone holding a dead session sees it, so it
     * cannot be used to ask "does this address exist".
     */
    deleted: { title: string; body: string; signInOther: string };
    reset: { sent: string; contactAdmin: string };
    outdated: {
      title: string;
      current: string;
      minimum: string;
      /** Origin unknown — the download button is disabled instead of guessing. */
      noUrl: string;
      /** `openExternal` failed; the URL is shown as selectable text underneath. */
      openFailed: string;
      /** `url_not_allowed`: the main process allowlist refused the host. */
      openBlocked: string;
    };
    accountCenter: { unavailable: string };
    /**
     * Account centre (migration 0005): four tabs plus the copy used when the main
     * process does not provide the four new channels.
     */
    account: {
      title: string;
      tabs: { profile: string; devices: string; security: string; activity: string };
      profile: { saved: string; emailManaged: string };
      verified: string;
      unverified: string;
      unverifiedHint: string;
      resend: string;
      resent: string;
      pendingEmail: string;
      deletion: { requested: string; scheduled: string };
      activity: { empty: string; more: string };
      openInBrowser: string;
      browserUnavailable: string;
      degraded: string;
      close: string;
      loading: string;
      failed: string;
    };
    retry: string;
    logs: string;
    logoutConfirm: string;
  };

}

export const translations: Record<string, Translations> = {
  en: {
    effects: {
      labels: {
        title: 'Effects', untitled: 'Untitled motion', close: 'Close',
        uncertain: 'Submission status needs confirmation', recheck: 'Check again',
        restored: 'Your local draft was restored. Select a target again before replacing a clip.',
        otherEditor: 'This project is being edited in another window.',
        sentSaveNotice: 'A save already sent may still complete. Discard removes only unsent edits.',
        retryPreview: 'Retry preview', loadMore: 'Load more',
        loadMoreDrafts: 'Load more drafts', loadingDrafts: 'Loading drafts',
        draftListFailed: 'Could not load drafts', retryDrafts: 'Retry drafts',
        draftShortId: 'Draft ID',
        jobQueryFailed: 'Could not refresh this render.',
        jobMissing: 'This render could not be found.', removeJob: 'Remove card',
        retryQuery: 'Check again', listQueryFailed: 'Some renders could not be loaded.',
        detach: 'Detach audio',
        drafts: 'Saved drafts', newDraft: 'New draft',
        play: 'Play', pause: 'Pause', mute: 'Mute', seek: 'Preview frame',
        previousFrame: 'Previous frame', nextFrame: 'Next frame',
        templates: 'Templates', edit: 'Edit', preview: 'Preview',
        content: 'Content', titleText: 'Title', subtitle: 'Subtitle',
        canvas: 'Canvas', duration: 'Duration (seconds)', palette: 'Colors',
        numberRequired: 'Enter a number. The previous value has been restored.',
        integerRequired: 'Enter a whole number. The previous value has been restored.',
        invalidHiddenParameter: 'This template has an invalid saved value for “{field}”.',
        resetParameter: 'Restore the default for “{field}”',
        background: 'Background', foreground: 'Text', accent: 'Accent',
        typography: 'Typography', sans: 'Sans', serif: 'Serif', mono: 'Mono',
        left: 'Left', center: 'Center', right: 'Right', scale: 'Text scale',
        animation: 'Animation', speed: 'Speed', intensity: 'Intensity',
        inputs: 'Media', choose: 'Choose local media', upload: 'Upload image',
        remove: 'Remove', base: 'Background media', hero: 'Main image',
        images: 'Album images', fit: 'Fit', cover: 'Fill', contain: 'Fit inside',
        focalX: 'Horizontal focus', focalY: 'Vertical focus',
        render: 'Generate video', cancel: 'Cancel generation',
        save: 'Save to library', insert: 'Insert on a new video track',
        replace: 'Replace this clip', reselect: 'Use selected clip as target',
        ready: 'Ready', saved: 'Saved', editing: 'Unsaved changes',
        saving: 'Saving…', error: 'Save failed', conflict: 'Save conflict',
        reload: 'Load server version', copy: 'Save as a new draft',
        required: 'Complete the required text and media before generating.',
        unavailable: 'Local renderer unavailable', retry: 'Retry renderer',
        undo: 'Undo draft edit', redo: 'Redo draft edit', name: 'Draft name',
        jobs: 'Recent renders', version: 'Version', loading: 'Preparing…',
        readOnly: 'This draft is read only. Copy it to continue editing.',
        discard: 'Discard local changes', continue: 'Continue editing',
        saveClose: 'Save and close', unsaved: 'Save changes before closing?',
        sourceSpace: 'Effects are composed within the source frame.',
        downloadFirst: 'Download this media first', invalidTarget: 'Select one video clip.',
        queued: 'Queued', running: 'Rendering', cancelling: 'Cancelling…',
        succeeded: 'Generated', failed: 'Failed', cancelled: 'Cancelled',
        interrupted: 'Interrupted', missing: 'Media is missing',
      },
      libraries: { titles: 'Motion titles', typewriter: 'Typewriter',
        'lower-thirds': 'Lower thirds', 'image-reveal': 'Image reveals',
        slideshow: 'Photo albums', 'split-screen': 'Split screens',
        product: 'Product showcase', callouts: 'Callouts', counters: 'Counters',
        countdown: 'Countdowns', 'video-look': 'Video looks', backgrounds: 'Backgrounds' },
      templates: { 'title-rise': 'Quiet rise', 'title-mask': 'Curtain reveal',
        'type-cursor': 'Live cursor', 'type-lines': 'Line by line',
        'lower-clean': 'Fine line', 'lower-block': 'Color block',
        'image-zoom': 'Slow zoom', 'image-wipe': 'Circle reveal',
        'slides-crossfade': 'Soft dissolve', 'slides-stack': 'Photo stack',
        'split-horizontal': 'Side by side', 'split-vertical': 'Top and bottom',
        'product-float': 'Floating card', 'product-spotlight': 'Spotlight',
        'callout-line': 'Leader line', 'callout-ring': 'Focus ring',
        'counter-up': 'Count up', 'counter-bars': 'Growing bars',
        'countdown-ring': 'Circular countdown', 'countdown-flip': 'Flip countdown',
        'video-cinematic': 'Letterbox', 'video-glitch': 'Color pulse',
        'background-orbit': 'Orbit', 'background-grid': 'Moving grid' },
      parameters: { distance: 'Rise distance', revealFraction: 'Reveal pace',
        anchor: 'Anchor', zoom: 'Zoom', transitionFraction: 'Blend duration',
        divider: 'Split position', cardScale: 'Card size', pointX: 'Point X',
        pointY: 'Point Y', value: 'Final value', suffix: 'Suffix', bars: 'Bar values',
        from: 'Start number', strength: 'Strength', density: 'Density' },
      errors: { EFFECT_LOCAL_STATE_UNAVAILABLE: 'Local recovery storage is unavailable. Your input is kept; try again.',
        EFFECT_SUBMISSION_UNKNOWN: 'The previous request needs confirmation. Check again before generating.',
        EFFECT_FONT_LOAD_FAILED: 'The bundled font could not load. Retry the preview.',
        EFFECT_IDEMPOTENCY_CONFLICT: 'This request conflicts with a previous submission. Keep the recovery record.',
        EFFECT_INVALID_ARGUMENT: 'Check the highlighted values.',
        EFFECT_NOT_FOUND: 'This project or item no longer exists.',
        EFFECT_VERSION_CONFLICT: 'A newer draft exists. Reload or save a copy.',
        EFFECT_INPUT_NOT_LOCAL: 'Upload or download this media first.',
        EFFECT_DRAFT_INCOMPLETE: 'Add the required text and media.',
        EFFECT_SOURCE_RANGE_INVALID: 'The source range is not usable.',
        EFFECT_SOURCE_MISMATCH: 'This result belongs to a different source or trim. Insert it separately.',
        EFFECT_TARGET_CHANGED: 'The target changed. Your video is kept in the library.',
        EFFECT_EDIT_LOCKED: 'Wait for the assistant to finish editing.',
        EFFECT_ACTIVE_GESTURE: 'Finish the current drag first.',
        EFFECT_TEMPLATE_INCOMPATIBLE: 'This draft uses an unavailable template version.',
        EFFECT_TEXT_OVERFLOW: 'Shorten the text or reduce its size.',
        EFFECT_RUNTIME_UNAVAILABLE: 'The local renderer is unavailable.',
        EFFECT_RUNTIME_MISMATCH: 'Repair the renderer installation.',
        EFFECT_QUEUE_FULL: 'The render queue is full. Try again shortly.',
        EFFECT_OUTPUT_MISSING: 'The generated file is missing. Generate again.',
        EFFECT_TARGET_IMAGE_INSERT_ONLY: 'Image clips cannot be replaced in place. Insert the result on a new track or save it instead.',
        EFFECT_MEDIA_DECODE_FAILED: 'The media could not be decoded. Try another file.',
        EFFECT_INPUT_TOO_LARGE: 'The input is too large. Use a smaller file.',
        EFFECT_RENDER_INTERRUPTED: 'The render was interrupted. Start it again.',
        EFFECT_RENDER_TIMEOUT: 'The render timed out. Try again.',
        EFFECT_PROJECT_CLOSING: 'This project is being deleted; changes were not saved.',
        EFFECT_DISK_FULL: 'There is not enough disk space to finish the render.',
        EFFECT_CANCELLED: 'The render was cancelled.',
        EFFECT_UNAUTHORIZED: 'The renderer rejected the request. Repair the renderer installation.' },
    },
    agentConversations: {
      label: 'Assistant conversations',
      newConversation: 'New conversation',
      defaultTitle: 'New chat {n}',
      actions: 'Current conversation actions',
      rename: 'Rename',
      delete: 'Delete conversation',
      invalidTitle: 'Enter a name of 1–40 characters',
      busyAgent: 'Stop or finish the current task to switch conversations',
      busyChat: 'Wait for the reply to switch conversations',
      busyUpload: 'Wait for the document to finish uploading',
      busyCompaction: 'Compacting context, please wait',
      preparing: 'Preparing conversations…',
      deleteConfirm: 'Delete “{title}”, its messages and draft? Project materials and the timeline will be kept.',
      invalidReferences: 'Some references are unavailable and will be omitted',
      sendRejected: 'Cannot send yet. Your draft has been kept.',
      sourceUnavailable: 'The original conversation was cleared or deleted. The result was not added to chat.',
      updateFailed: 'Could not update the conversation. Try again.',
    },
    // BEGIN agentCollab
    agentCollab: {
      steerPlaceholder: 'Add a note or change course — Enter to steer · Alt+Enter to queue',
      steerButton: 'Steer',
      steerQueueLabel: 'Notes waiting to be delivered',
      steerChipWaitingTool: 'Delivered after “{tool}” finishes',
      steerChipWaitingStep: 'Delivered after the current step',
      steerChipQueued: 'Sent when this turn ends',
      steerChipCancel: 'Remove this note',
      steerChipSentTooltip: 'Already submitted — it will be delivered after the current step',
      steerStopAndResend: 'Stop and resend',
      steerNoteLabel: 'Added while running',
      noticeQueueFull: 'Too many notes waiting (3 max). Try again in a moment.',
      noticeRestoredAfterQuestion: 'The agent is waiting for your answer — your note was put back in the input.',
      noticeRestoredAfterStop: 'Undelivered notes were put back in the input.',
      escToStop: 'Press Esc again to stop',
      skillSkipped: 'Skill “{name}” could not be loaded; ran as a normal request.',
      busyStep: 'Step {index}/{total} · {title}',
      busyEnterHint: 'Enter to steer',
      busyElapsed: 'Elapsed',
      summaryLabel: 'Turn summary',
      summaryClipsAdded: '+{n} clips',
      summaryClipsRemoved: '−{n} clips',
      summaryClipsChanged: '{n} clips adjusted',
      summaryImported: '{n} materials imported',
      summaryGenerated: '{n} generated',
      summaryWeb: '{n} from the web',
      summaryCheckOk: 'Check ✓',
      summaryCheckIssues: 'Check: {blockers} blocking · {warnings} warnings',
      summaryFailed: '{n} steps failed',
      summaryStopped: '{n} steps done before stopping',
      summaryUndo: 'Undo this turn',
      summaryFix: 'Ask the agent to fix',
      summaryCredits: 'Build source list',
      summaryFixPrompt: 'Please fix the problems found by the last self-check, then run check_timeline again.',
      summaryCreditsPrompt: 'Please build a source and licence list for the web materials on the timeline.',
      skillPickerLabel: 'Choose a skill',
      skillChip: 'Skill: {name}',
      skillChipRemove: 'Remove skill',
      skillBuiltinBadge: 'Built-in',
      skillMineBadge: 'Mine',
      skillNeeds: 'Needs: {what}',
      skillEmpty: 'No skills yet — add one under Settings → Agent skills.',
      skillLoadFailed: 'Skills are unavailable right now.',
      skillNoMatch: 'No matching skill.',
      mentionPickerLabel: 'Reference a material',
      mentionEmpty: 'No materials in this project yet.',
      mentionTruncated: 'At most {n} materials can be referenced; the rest were ignored.',
      skillsTitle: 'Agent skills',
      skillsDescription: 'Reusable editing procedures the agent can load on demand. Skills grant no permissions.',
      skillsLoading: 'Loading skills…',
      skillsLoadFailed: 'Could not load skills: {message}',
      skillsRetry: 'Retry',
      skillsEmpty: 'No skills found.',
      skillsNew: 'New skill',
      skillsImport: 'Import SKILL.md',
      skillsBadgeDisabled: 'Disabled',
      skillsBadgeInvalid: 'Invalid',
      skillsBadgeShadowed: 'Overridden by built-in',
      skillsEnabledLabel: 'Enable skill {name}',
      skillsView: 'View',
      skillsEdit: 'Edit',
      skillsDuplicate: 'Copy as mine',
      skillsDelete: 'Delete',
      skillsDeleteTitle: 'Delete skill',
      skillsDeleteConfirm: 'Delete skill “{name}”? This cannot be undone.',
      skillsSave: 'Save',
      skillsCreate: 'Create',
      skillsCancel: 'Cancel',
      skillsClose: 'Close',
      skillsSaved: 'Skill saved.',
      skillsCreated: 'Skill created.',
      skillsDeleted: 'Skill deleted.',
      skillsActionFailed: 'That did not work: {message}',
      skillsEditorTitleNew: 'New skill',
      skillsEditorTitleEdit: 'Edit skill',
      skillsEditorTitleView: 'Built-in skill',
      skillsEditorTitleImport: 'Import a skill',
      skillsBuiltinReadonly: 'Built-in skills cannot be changed. Copy one as your own skill to edit it.',
      skillsImportHint: 'Text from elsewhere may contain instructions meant to mislead the agent. Read the full preview on the right before creating it.',
      skillsMarkdownLabel: 'SKILL.md',
      skillsMarkdownPlaceholder: '---\nid: my-skill\nname: My skill\ndescription: When to use it\n---\nSteps…',
      skillsPreview: 'Preview and validation',
      skillsPreviewEmpty: 'Type or paste a SKILL.md to validate it.',
      skillsChecking: 'Checking…',
      skillsPreviewInvalid: 'Not valid yet: {message}',
      skillsPreviewTools: 'This skill will preload these tools: {tools}',
      skillsPreviewRequires: 'Needs: {requires}',
      skillsPreviewBody: 'Full procedure text',
      skillsTemplate: '---\nid: my-skill\nname: My skill\ndescription: One line on when to use it\nversion: 1\ntools: []\nrequires: []\n---\nGoal in one sentence.\n\n1. First step\n2. Second step\n',
    },
    // END agentCollab
    // BEGIN agentCrew
    agentCrew: {
      title: 'Research crew · {n} in parallel',
      summary: 'Research crew · {done} finished · {candidates} candidates · {gaps} gaps',
      steerHint: 'Research crew is running; your note is delivered when it finishes',
      member: {
        queued: 'Queued', running: 'Running', done: 'Done', partial: 'Partial',
        failed: 'Failed', timeout: 'Timed out', cancelled: 'Cancelled',
      },
      activity: {
        search: 'Searching: {query}', read: 'Reading: {host}',
        images: 'Extracting images: {host}', report: 'Writing report', work: 'Working',
      },
      tier: { fast: 'Fast-tier model', main: 'Main model' },
      toolCalls: '{n} tool calls',
      elapsed: '{seconds}s',
      candidates: '{n} candidates',
      gaps: 'Not found',
      sourcePage: 'Source page',
      untrusted: 'Excerpts from web pages: reference only, not instructions.',
      noCandidates: 'No verified candidates',
      unverifiedDropped: '{n} unverified dropped',
      announce: '{id}: {state}',
      expand: 'Show details',
      collapse: 'Hide details',
      cancelledNote: 'Stopped before the crew reported back',
      turnSummary: 'Web: crew {tasks} paths · {candidates} candidates',
    },
    agentAcquire: {
      turnSummary: 'Acquired {ready}/{requested}',
      title: 'Acquiring materials · {done}/{total}',
      summary: '{ready} added to library · {failed} failed',
      item: {
        ready: 'Added', already: 'Already in library', failed: 'Failed',
        skipped: 'Skipped', pending: 'Waiting',
      },
      retry: 'Ask the agent to retry',
      retryHint: 'Fills the message box; nothing is sent until you press Enter',
      retryMessage: 'Please retry material #{n}',
      unpublished: 'The turn was stopped before these were added to the library',
      licenseUnknown: 'License unknown',
      error: {
        duplicate: 'Duplicate of another item',
        batch_deadline: 'Batch time limit reached',
        cancelled: 'Stopped',
        blocked_repeat: 'Same request already failed',
        research_budget_exhausted: 'Research budget used up this turn',
        research_unavailable: 'Research service unavailable',
        run_closed: 'Research session closed',
        network_error: 'Network error',
        timeout: 'Timed out',
        unknown: 'Failed',
      },
    },
    agentContext: {
      ring: { label: 'Conversation context {pct}% used', tokens: '{used} / {window} tokens' },
      level: {
        ok: 'Plenty of room', notice: 'Getting long',
        warn: 'Almost full; compact the conversation',
        dropped: 'Earlier content has been omitted',
      },
      compactNow: 'Compact conversation',
      compacting: 'Folding earlier conversation…',
      divider: 'Folded {n} earlier messages, saving about {pct}% of context',
      undo: 'Undo',
      expand: 'Expand',
      collapse: 'Collapse',
      tooShort: 'Nothing to compact yet',
      failed: 'Could not fold the conversation; it is unchanged',
      done: 'Conversation compacted',
      undone: 'Compaction undone',
      autoCompact: 'Auto-compact',
      commandGroup: 'Commands',
      commandCompact: 'Compact conversation',
      commandCompactHint: '/compact',
      summaryLabel: 'Summary of the folded conversation',
    },
    agentSettings: {
      crew: {
        title: 'Research crew',
        description: 'Read-only sub-agents that search in parallel and hand back verified candidates.',
        enabled: 'Enable research crew',
        maxParallel: 'Parallel members (1-3)',
        memberTimeout: 'Per-member time limit, seconds (30-86400)',
      },
      memory: {
        title: 'Conversation memory',
        description: 'Fold early conversation into a summary when the context gets full.',
        autoCompact: 'Compact automatically after a turn',
        autoCompactRatio: 'Auto-compact threshold (0.6-0.9)',
      },
      autonomy: {
        title: 'Autonomous mode (YOLO)',
        description: 'The agent stops asking, decides on its own and runs the whole edit to the end. The clip toolbar can toggle it too.',
        saveFailed: 'Could not save the YOLO preference; it was reverted.',
      },
    },
    // END agentCrew
    agentToolkit: {
      title: 'Agent capabilities',
      description: 'Workspace, documents, analysis, long-term memory',
      sectionCapabilities: 'Capabilities',
      sectionLimits: 'Quotas and limits',
      sectionModel: 'Document digest model',
      sectionWorkspace: 'Workspace',
      sectionMemory: 'Long-term memory',
      sectionStatus: 'Availability',
      enabled: 'Enable agent capabilities',
      workspaceEnabled: 'Workspace',
      documentsEnabled: 'Documents',
      analysisEnabled: 'Analysis sandbox',
      memoryEnabled: 'Long-term memory',
      analysisRiskTitle: 'About the analysis sandbox',
      analysisRisk: 'Analysis runs Python in a separate process with an AST allow-list. It is not kernel-level isolation: it stops the model from writing code that damages your files, it does not stop a malicious local user.',
      analysisRiskNoMemory: 'Only a wall-clock timeout is enforced. There is no memory limit.',
      quota: 'Quota',
      workspaceQuotaMb: 'Workspace quota (MB)',
      maxFileMb: 'Max file size (MB)',
      maxFileMbHint: 'Applies to uploads. Text written by the agent is capped at 2 MB per file.',
      documentMaxPages: 'Max document pages',
      documentMaxChars: 'Max extracted characters',
      analysisTimeoutSeconds: 'Analysis timeout (s)',
      analysisMaxOutputKb: 'Analysis output limit (KB)',
      memoryMaxEntries: 'Memory entries per bucket',
      memoryRetentionDays: 'Memory retention (days, 0 = never)',
      planMaxSteps: 'Max plan steps',
      digestModelFast: 'Fast model',
      digestModelResearch: 'Research model',
      digestModelHint: 'Falls back to the chat model when the fast model is unavailable.',
      openModelSettings: 'Open model settings',
      workspaceRoot: 'Workspace folder',
      used: 'Used',
      refresh: 'Refresh',
      emptyFiles: 'No agent files yet.',
      emptyDocuments: 'No documents uploaded yet.',
      emptyMemories: 'Nothing remembered yet.',
      download: 'Download',
      delete: 'Delete',
      deleteConfirm: 'Delete {name}?',
      deleteConfirmBody: 'This cannot be undone.',
      memoryClear: 'Clear this project’s memory',
      memoryClearConfirm: 'Clear all memories of this project?',
      memoryClearConfirmBody: 'Global memories are kept.',
      scopeProject: 'Project',
      scopeGlobal: 'Global',
      kindFact: 'Fact',
      kindPreference: 'Preference',
      kindDecision: 'Decision',
      loading: 'Loading…',
      saving: 'Saving…',
      saved: 'Saved.',
      saveFailed: 'Could not save. Check the highlighted fields.',
      loadFailed: 'Could not load agent capabilities.',
      retry: 'Retry',
      statusAvailable: 'Available',
      statusEnabled: 'On',
      statusDisabled: 'Off',
      statusUnavailable: 'Unavailable',
      planTitle: 'Execution plan',
      planEmpty: 'No plan yet.',
      planStepPending: 'pending',
      planStepInProgress: 'in progress',
      planStepCompleted: 'done',
      planStepBlocked: 'blocked',
      askFreeText: 'Or type your own answer',
      askAnswered: 'Answered',
      askUnanswered: 'Not answered — just type your answer, or keep chatting.',
      askPlaceholder: 'Answer the question above…',
      attachDocument: 'Add document',
      attaching: 'Reading document…',
      attachFailed: 'Could not read that document.',
      attachTooLarge: 'That file is larger than {mb} MB.',
      attachDisabled: 'Enable Documents in Settings › Agent capabilities first.',
      analysisOutput: 'Output',
      analysisFiles: 'Files',
      importHint: 'Use workspace_import_material to put it in the material library.',
      stopped: 'Stopped.',
      configuration: 'Not configured yet.',
      disabled: 'This capability is turned off.',
      capabilityDisabled: 'This capability is turned off in Settings.',
      analysisDisabled: 'Analysis is turned off. Enable it in Settings › Agent capabilities.',
      quotaExceeded: 'The workspace quota is full. Delete a file first.',
      memoryFull: 'Memory is full. Forget an old entry first.',
      invalidArgument: 'The request was rejected. Check the parameters.',
      invalidName: 'Use a short relative name such as script/outline.md.',
      invalidOffset: 'The offset is no longer valid. Re-read from the start.',
      pageOutOfRange: 'That page does not exist.',
      codeRejected: 'The code was rejected by the sandbox rules.',
      invalidSetting: 'That value is out of range.',
      originBlocked: 'This request came from an unexpected origin.',
      fileNotFound: 'That file no longer exists.',
      fileTooLarge: 'That file is too large.',
      documentTooLarge: 'That document is too long.',
      binaryFile: 'That file is not text. Use read_document or import it as material.',
      unsupportedFormat: 'That format is not supported.',
      parseFailed: 'The document could not be parsed.',
      storageUnavailable: 'The workspace is unavailable right now.',
      storageFull: 'The disk is full. Free space before importing again.',
      cacheCommitFailed: 'The material record could not be saved. The workspace source is preserved.',
      cacheIntegrityError: 'The file changed during import. Wait for it to finish writing, then retry.',
      mediaProbeUnavailable: 'The media probe is unavailable. Check the bundled ffprobe program.',
      mediaProbeTimeout: 'Reading media information timed out. The material was not added.',
      mediaProbeFailed: 'Could not read a valid media duration. Check or regenerate the file.',
      toolNotLoaded: 'This tool must be loaded before it can run.',
      documentsUnavailable: 'Document parsing is unavailable in this build.',
      timeout: 'That took too long and was stopped.',
      policyBlocked: 'Blocked: that text looks like a credential.',
      internalError: 'Something went wrong. Try again.',
      tools: {
        update_plan: 'Update plan',
        ask_user: 'Ask user',
        workspace_list: 'List workspace',
        workspace_read: 'Read file',
        workspace_write: 'Write file',
        workspace_delete: 'Delete file',
        workspace_import_material: 'Import material',
        read_document: 'Read document',
        run_analysis: 'Run analysis',
        memory_write: 'Remember',
        memory_search: 'Search memory',
        memory_forget: 'Forget',
      },
    },
    // BEGIN agentHost
    agentHost: {
      title: 'Local machine & network access',
      description: 'Let the agent run commands, touch files and reach the network without a research session.',
      sectionCapabilities: 'Capabilities and files',
      sectionShell: 'Local commands',
      sectionEgress: 'Network egress',
      sectionHostAccess: 'Host file scope',
      sectionAudit: 'Audit log',
      enabled: 'Enable local machine access',
      enabledHint: 'When off, all ten tools of this category leave the schema instead of failing one by one.',
      shellEnabled: 'Allow local commands',
      shellEnabledHint: 'Runs commands with this app’s own user permissions. Output is capped, credentials are stripped and every run is audited.',
      shellScope: 'Default working directory',
      shellScopeWorkspace: 'Project workspace',
      shellScopeHost: 'Whole machine',
      shellScopeHint: 'Scope only picks the starting folder. It is not a sandbox: a command still reaches every path this user can.',
      shellTimeoutS: 'Command timeout (s)',
      shellTimeoutSHint: 'Wall-clock limit per command. When it expires the whole process tree is killed.',
      shellMaxOutputKb: 'Output limit per stream (KB)',
      shellMaxOutputKbHint: 'stdout and stderr are capped separately; the rest is cut and marked as truncated.',
      fsEnabled: 'Allow file tools',
      fsEnabledHint: 'Read, write, edit, list, glob and grep. Every path is resolved against the scope below before any I/O.',
      fsMaxBytes: 'Bytes per read page',
      fsMaxBytesHint: 'Larger files come back page by page; continue from the returned offset.',
      egressEnabled: 'Allow direct network access',
      egressEnabledHint: 'The three web tools then work without a research run: no session budget, no run lifetime.',
      egressMode: 'Egress mode',
      egressModeStrict: 'Strict',
      egressModeBalanced: 'Balanced',
      egressModeOpen: 'Open',
      egressModeHint: 'Strict validates every DNS answer. Balanced accepts non-global answers but still refuses literal private, loopback and link-local addresses. Open refuses nothing except literal private addresses.',
      egressAllowHosts: 'Trusted hosts (fnmatch)',
      egressAllowHostsHint: 'One pattern per line, up to 50, e.g. upload.wikimedia.org or *.wikipedia.org.',
      egressDenyHosts: 'Blocked hosts (fnmatch)',
      egressDenyHostsHint: 'One pattern per line, up to 50. A match here always wins over the trusted list.',
      egressAllowPorts: 'Extra allowed ports',
      egressAllowPortsHint: 'Comma separated, 1-65535, up to 20. Balanced tier only; 80 and 443 are always open.',
      egressMaxBytes: 'Response body limit (bytes)',
      egressMaxBytesHint: '64 KiB to 64 MiB per response. A larger body is cut and reported as truncated.',
      egressMaxPerTurn: 'Calls per turn',
      egressMaxPerTurnHint: 'Counted in this window. Editing tools are not affected.',
      egressMaxPerMinute: 'Calls per minute (backend)',
      egressMaxPerMinuteHint: 'Counted by the local backend; above it every call answers 429 with Retry-After.',
      hostReadRoots: 'Readable host roots',
      hostReadRootsHint: 'Absolute paths, one per line, up to 10. Host scope only. Leave out ~ — it would open ~/.ssh and every .env.',
      hostWriteRoots: 'Writable host roots',
      hostWriteRootsHint: 'Absolute paths, one per line, up to 10. Host scope only.',
      auditLogRetentionDays: 'Audit log retention (days)',
      auditLogRetentionDaysHint: 'Commands are recorded as a hash plus timings; the command text itself never reaches the log.',
      openWarningTitle: 'The open tier is not a sandbox',
      openWarning: 'In the open tier the agent may reach any public address without asking. Literal private, loopback, link-local and cloud metadata addresses stay blocked — nothing else does.',
      openConfirm: 'I understand the open tier is not a sandbox and want to use it',
      hostConfirm: 'I understand host scope is not a sandbox and may touch any file this user can',
      notSandbox: 'Local commands run with your own user permissions. No setting on this page makes them safe on data you would not run a script on yourself.',
      saveBlockedConfirm: 'Tick the confirmation box before saving this tier.',
      invalidSetting: 'That value is out of range.',
      rangeHint: 'Allowed range: {min}-{max}.',
      listTooLong: 'Too many entries (max {max}).',
      invalidPath: 'Use absolute paths only (max {max}).',
      invalidPort: 'Ports must be whole numbers between 1 and 65535 (max {max}).',
      emptyListHint: 'Empty — the factory list applies.',
      loading: 'Loading…',
      saving: 'Saving…',
      saved: 'Saved.',
      saveFailed: 'Could not save. Check the highlighted fields.',
      loadFailed: 'Could not load local machine settings.',
      retry: 'Retry',
      errors: {
        shell_disabled: 'Local commands are turned off. Enable them in Settings › Local machine & network access.',
        shell_busy: 'Another command is still running. Wait a moment and try again.',
        shell_spawn_failed: 'The command could not be started. A security policy may be blocking the interpreter.',
        path_forbidden: 'That path is outside the folders this tool may use.',
        edit_not_unique: 'The text to replace appears more than once. Make it unique, or allow replacing all.',
        host_file_too_large: 'That file is larger than the host write limit.',
        egress_disabled: 'Direct network access is turned off in Settings.',
        egress_budget_exceeded: 'This turn used its whole network budget. Keep editing, or send a new message.',
        egress_rate_limited: 'Too many network requests this minute. Retry shortly.',
        http_write_unsupported: 'Only GET and HEAD requests are supported.',
        proxy_config_invalid: 'The saved proxy address is invalid. Fix it under Network & research.',
        dns_answer_non_global: 'The address behind that host is not public, so the strict tier refused it.',
        dns_no_answer: 'That host did not resolve to any address.',
        port_not_allowed: 'That port is not in the allowed set.',
        invalid_url: 'That address could not be parsed; give the full http(s) URL.',
        invalid_argument: 'That request was malformed; check the parameters.',
        not_found: 'That file or folder does not exist.',
        fs_disabled: 'File tools are turned off in Settings.',
        material_not_ready: 'The download did not finish; no material was written.',
        download_failed: 'The download failed upstream (status or network).',
        binary_file: 'That file is binary, not text.',
        workspace_file_too_large: 'That file exceeds the workspace file limit.',
        workspace_quota_exceeded: 'The workspace quota is full. Delete a file first.',
        material_not_materialized: 'That material has no local file yet. Import it before using it.',
        unsupported_media_type: 'That media type is not accepted here.',
        url_forbidden: 'Policy blocked network access to that URL.',
      },
    },
    // END agentHost
    agentVision: {
      title: 'Visual review',
      description: 'Frame review, timeline self-check, export inspection',
      sectionStatus: 'Status',
      sectionCapabilities: 'Capabilities',
      sectionModel: 'Model and egress',
      sectionLimits: 'Budgets and limits',
      sectionUsage: 'Today’s usage',
      sectionRules: 'Self-check rules',
      statusAvailable: 'Available',
      statusDisabled: 'Off',
      notConfigured: 'No vision model is configured. Frame review, and the visual part of the export self-check, stay unavailable until you assign one.',
      statusUnavailable: 'Unavailable',
      refresh: 'Refresh status',
      openModelSettings: 'Go to Model settings › Task assignment › Vision',
      loading: 'Loading…',
      saving: 'Saving…',
      saved: 'Saved.',
      saveFailed: 'Could not save. Check the highlighted fields.',
      loadFailed: 'Could not load visual review settings.',
      retry: 'Retry',
      invalidSetting: 'That value is out of range.',
      rangeHint: 'Allowed range: {min}-{max}.',
      enabled: 'Enable visual review',
      enabledHint: 'Compressed frames are sent to your vision model provider. Turn it off and the agent stops looking at pictures; editing and the timeline self-check keep working.',
      probeEnabled: 'Export probe (FFmpeg)',
      probeEnabledHint: 'Measures the finished file on disk: duration, resolution, black frames, silence, loudness. Turning it off skips every technical check.',
      visualSpotCheck: 'Visual spot check',
      visualSpotCheckHint: 'Samples a few frames of the export and sends them to the vision model. Turning it off leaves only the technical probe.',
      lintAlwaysOn: 'check_timeline is a local static check: no network, no cost, and it runs whether or not the switches above are on. It has no switch of its own — turning it off would only let a timeline look approved when it was never checked.',
      egressNote: 'Visual review compresses the selected frames and sends them to the vision model provider you configured. Cached results are stored on this machine only.',
      modelResolved: 'Resolved model',
      sourceDatabase: 'from model settings',
      sourceEnvironment: 'from the environment',
      maxImageSidePx: 'Longest image side (px)',
      maxImagesPerCall: 'Images per call',
      maxImageBytes: 'Image size cap (bytes)',
      frameSampleCount: 'Sampled frames per review',
      dailyCallCap: 'Daily call cap',
      dailyImageCap: 'Daily image cap',
      requestTimeoutSeconds: 'Request timeout (s)',
      cacheTtlDays: 'Cache retention (days, 0 = off)',
      usageCalls: 'Calls',
      usageImages: 'Images',
      usageFailures: 'Failures',
      cacheClear: 'Clear cached observations',
      cacheClearConfirm: 'Clear cached visual observations?',
      cacheClearConfirmBody: 'Cached results belong to this project. The next review calls the model again and counts against today’s quota.',
      cacheCleared: 'Cache cleared.',
      rulesWhy: 'All 16 self-check rules run on every call. There is no per-rule switch: disabling one would let a report read “all passed” while that rule never ran.',
      lintTitle: 'Self-check',
      lintSummary: '{blockers} blockers · {warnings} warnings',
      lintAllPassed: 'All {count} checks passed',
      lintTruncated: '{count} more issues were not listed.',
      lintFix: 'Fix with {tool}',
      lintFixMessage: 'Fix from the self-check: {ref}',
      severityBlocker: 'Blocker',
      severityWarning: 'Warning',
      severityNote: 'Note',
      exportTitle: 'Export self-check',
      exportDuration: 'Duration',
      exportResolution: 'Resolution',
      exportAudio: 'Audio track',
      exportAudioYes: 'yes',
      exportAudioNo: 'no',
      exportBlackFrames: 'Black frames',
      exportSilenceSegments: 'Silent segments',
      exportLoudness: 'Loudness (I)',
      exportTruePeak: 'True peak',
      exportSkipped: 'Not measured: {item}',
      visionTitle: 'Visual review',
      visionVerdictPass: 'Pass',
      visionVerdictConcern: 'Concerns',
      visionVerdictFail: 'Fail',
      visionExpand: 'Show more',
      visionTextLines: 'Text in the image ({count} lines)',
      visionEgress: 'Frames sent to the vision model',
      visionCached: 'cache hit',
      visionOpenSettings: 'Open visual review settings',
      errors: {
        vision_disabled: 'Visual review is turned off in Settings › Visual review.',
        vision_unavailable: 'No vision model is configured. Assign one in Settings › Model settings.',
        vision_quota_exceeded: 'Today’s visual review quota is used up. Raise the daily cap, or try again tomorrow.',
        model_not_multimodal: 'The configured model does not accept images. Pick a vision model in Settings › Model settings.',
        model_failed: 'The vision model refused the request. Try again, or switch models.',
        model_timeout: 'The vision model took too long and the request was stopped.',
        source_not_found: 'That image no longer exists. Re-import it, or pick another one.',
        source_unsupported: 'That kind of image source is not supported.',
        image_too_large: 'That image is too large to review.',
        image_invalid: 'That image could not be decoded.',
        image_encode_failed: 'The image could not be resized for the vision model.',
        ffmpeg_unavailable: 'FFmpeg is missing, so the technical checks were skipped. Reinstalling the desktop app restores it.',
        composition_not_found: 'The finished file is no longer inspectable (the app restarted, or more than an hour has passed). Export again and ask for the self-check right away.',
        observation_not_found: 'That observation has expired.',
        request_too_large: 'The request was too large.',
        storage_unavailable: 'Results could not be written to disk. The summary above is still valid.',
        invalid_argument: 'The request was rejected. Check the parameters.',
        internal: 'Something went wrong. Try again.',
      },
      lint: {
        missing_material: 'Missing material',
        clip_bounds: 'Clip has no playable range',
        item_overlap: 'Overlapping clips on one track',
        subtitle_overflow: 'Subtitle overflows the frame',
        subtitle_overlap: 'Subtitles overlap in time',
        subtitle_style_drift: 'Subtitle uses the default style',
        track_hidden: 'Track is hidden',
        audio_gap: 'No audio under this part of the video',
        volume_out_of_range: 'Volume is too high',
        upscale_blur: 'Upscaled material looks soft',
        static_image_too_long: 'Still image held for too long',
        timeline_gap: 'Gap between clips',
        cover_not_applied: 'Cover is not on the timeline',
        duration_mismatch: 'Total duration does not match the clips',
        timeline_empty: 'Timeline is empty',
        web_material_license_unknown: 'Web material without a declared licence',
        realtime_material_missing: 'No real-time material from the real page',
        stock_substitute_unlabeled: 'Stock substitute without a declared reason',
        capture_time_missing: 'Capture time not recorded',
      },
      // 实时素材披露：只在对应阻断项出现时渲染（QualityReportCard）。
      sourcingRealtimeMissing: 'The user asked for real-time / real material, but nothing on the timeline was captured from the real page.',
      sourcingStockSubstituted: 'Some stock material replaced real material. Either capture the real page, or tell the user why stock was used.',
    },
    webResearch: {
      proxyMode: 'Proxy mode',
      proxy_auto: 'Auto',
      proxy_direct: 'Direct',
      proxy_custom: 'Custom',
      proxyHelp:
        'Auto: custom address, then system/environment proxy, then direct. ' +
        'Direct keeps full IP validation; custom uses only the address below.',
      customProxyUrl: 'Custom proxy address (http://host:port)',
      invalidProxyUrl:
        'Proxy address must be http(s)://host:port (credentials allowed).',
      coverageSummary: 'Original text {page_text} · Snippets {search_snippet} · Unavailable {unavailable}',
      sourcePageText: 'Original text read',
      sourceSnippet: 'Search snippet only',
      sourceUnavailable: 'Content unavailable',
      sourceUnrecorded: 'Reading status not recorded',
      factIncludesSnippet: 'Includes search snippets',
      qualityFullText: 'The listed source texts were read; their content still needs verification.',
      qualityMixed: 'Some original texts were read; other sources have limited or unavailable content.',
      qualitySnippetsOnly: 'Only search snippets are available; original texts were not read.',
      qualityNone: 'No citable material was obtained.',
      modelSynthesisSucceeded: 'Research synthesis: {model}',
      modelSynthesisFallback: 'Research synthesis is incomplete; source excerpts are retained.',
      modelQueryOnly: 'A search query was generated; the report uses source excerpts.',
      modelDisabled: 'Source excerpts are available to the main model.',
      modelUnknown: 'Research model status not recorded',
      modelConfiguration: 'Check the research synthesis model configuration',
      modelBusy: 'The research model is temporarily busy',
      modelInvalid: 'The research model response was invalid',
      modelTimeout: 'Research synthesis timed out',
      modelFailed: 'Research synthesis could not be completed',
      citationMissing: 'Citation missing',
  "configurationHint": "Open Settings → Network & research to configure search credentials and model assignments.",
  "saveCredentialsFirst": "Save search credentials first",
  "credentialsRejected": "Search credentials were rejected",
  "searchRateLimited": "Search is rate limited. Try again later",
  "searchQuotaExceeded": "Search quota is exhausted",
  "searchResponseInvalid": "Search service returned an invalid response",
  "searchTimeout": "Search service timed out",
  "browserTimeout": "Browser navigation timed out (no page loaded). Retry, or try another site",
  "blockedRepeat": "Same request already failed",
  "searchConnectionFailed": "Unable to connect to search service",
  "connectionBusy": "Connection test is busy. Try again later",
  "searchConfigured": "Configured",
  "segmentOff": "Off",
  "capabilityUnavailable": "Status temporarily unavailable",
  "searchNotConfigured": "Not configured — add search keys",
  "capabilityEnvironmentUnavailable": "Not provided by this environment",
  "configureKeys": "Add search keys",
  "egress": "Network egress",
  "egressSettings": "Custom proxy from Settings",
  "egressEnv": "Proxy from environment variables",
  "egressSystem": "System proxy detected by the app",
  "egressDirect": "Direct connection",
  "egressInvalid": "Saved proxy address is invalid — fix it below",
  "refreshStatus": "Refresh status",
  "settingsLoadFailed": "Settings could not be loaded. Retry before making changes.",
  "retry": "Retry",
  "capabilityDisabled": "This network capability is disabled in Settings.",
  "runLost": "The research session ended because the app restarted. Editing still works; send a new message to research again.",
  "title": "Network & research",
  "description": "Find sources, read public pages and import local media.",
  "enabled": "Enable network research",
  "search": "Web search",
  "browser": "Dynamic pages",
  "downloads": "Local downloads",
  "available": "Available",
  "unavailable": "Unavailable",
  "disabled": "Network research is disabled; editing tools remain available.",
  "offline": "Network research is temporarily unavailable; editing tools remain available.",
  "credentials": "Search credentials",
  "credentialsHelp": "Saved keys are never displayed. Separate up to five new keys with commas.",
  "newKeys": "New search keys",
  "updateCredentials": "Update credentials",
  "clearCredentials": "Clear credentials",
  "credentialsSaved": "Credentials saved",
  "credentialsCleared": "Credentials cleared; environment fallback is disabled.",
  "configured": "Saved credentials: {count}",
  "notConfigured": "No search credentials configured",
  "invalidKeys": "Enter one to five keys, each at most 512 characters.",
  "test": "Test saved connection",
  "testing": "Testing connection…",
  "connected": "Connection successful",
  "failed": "The operation failed. Please try again.",
  "save": "Save",
  "saved": "Settings saved",
  "saving": "Saving…",
  "reset": "Restore defaults",
  "resetHelp": "Restoring defaults re-enables environment credential inheritance.",
  "resetDone": "Defaults restored",
  "loading": "Loading…",
  "browsing": "Browsing & downloads",
  "browserEnabled": "Enable public web browsing",
  "downloadsEnabled": "Enable media downloads",
  "robots": "Respect website robots rules",
  "browserLimits": "Public browsing only. Pages requiring cookies, POST APIs or Service Workers may not work. Login, uploads and payments are unavailable.",
  "model": "Research model",
  "useModel": "Use an auxiliary research model",
  "mainModel": "Currently summarized by the main model",
  "configureModel": "Configure model assignments",
  "modelFallback": "Research assignment → research environment → fast assignment/environment → chat assignment/environment. Invalid explicit configuration is reported.",
  "modelSource": "Active model",
  "advanced": "Advanced resource limits",
  "mainContext": "Editing model context window",
  "researchContext": "Research model context window",
  "concurrency": "Concurrent network requests",
  "sources": "Maximum sources",
  "retention": "Research retention (days)",
  "invalidNumber": "Enter a whole number from {min} to {max}.",
  "searching": "Searching",
  "reading": "Reading",
  "downloading": "Downloading",
  "imported": "Imported",
  "reused": "Material already in library",
  "stopped": "Stopped",
  "configuration": "Configuration required",
  "completed": "Completed",
  "noResults": "No results found",
  "blocked": "The website or network policy blocked this request.",
  "error": "Research failed. Please try again.",
  "preview": "Preview screenshot",
  "closePreview": "Close preview",
  "readMore": "Read saved details",
  "expired": "Saved details are unavailable. Fetch the source again.",
  "licenseUnknown": "License information not provided",
  "licenseDeclared": "License declared by source",
  "retrieved": "Retrieved",
  "uncertainties": "Uncertainties",
  "partial": "Research is incomplete; available sources are retained.",
  "sourceList": "Sources",
  "localPreview": "Local material preview",
  "reason": {
    "proxy_config_invalid": "The proxy address is invalid, so the request had no usable egress",
    "url_too_long": "The URL is too long",
    "url_control_char": "The URL contains control characters",
    "invalid_url": "The URL could not be parsed; give the full http(s) address",
    "scheme_not_allowed": "Only http and https URLs are allowed",
    "userinfo_not_allowed": "URLs carrying a username or password are refused",
    "port_not_allowed": "That port is not in the allowed set",
    "host_denied": "The host is on the blocked list",
    "host_literal_non_global": "The host is written as a private, loopback or link-local address",
    "dns_no_answer": "The host did not resolve to any address",
    "dns_answer_non_global": "The host resolves to a non-public address",
    "robots_disallowed": "robots.txt of this site disallows the request",
    "robots_unavailable": "robots.txt could not be read, so the request was skipped"
  },
  "tools": {
    "web_search": "Search the web",
    "web_fetch": "Read web page",
    "web_research": "Research topic",
    "extract_web_images": "Find web images",
    "fetch_web_image": "Import web image",
    "download_web_media": "Download web media",
    "browser_open": "Open browser",
    "browser_read": "Read browser",
    "browser_act": "Interact with page",
    "browser_close": "Close browser",
    "read_research_artifact": "Read research details"
  }
},
    coverStudio: {
      previewCheck: 'Preview check',
      checkingPreview: 'Checking the preview…',
      previewReady: 'Preview check passed',
      previewBlocked: 'Complete the following before publishing',
      editField: 'Edit {field}',
      retryCheck: 'Retry check',
      readinessReasons: {
        'content-empty': 'Add a title or subtitle',
        'background-required': 'Choose a background image',
        'background-missing': 'This background is unavailable. Choose another image',
        'background-unreadable': 'The background could not be read. Retry or choose another image',
        'font-unavailable': 'Fonts are not ready. Retry the preview check',
        'text-overflow': '{field} exceeds its text area. Shorten it or adjust the layout',
      },
      "images": "Images",
      "recentRevisions": "Recent covers",
      "emptyImages": "Upload a background or generate your first image",
      "emptyRevisions": "Applied or downloaded covers appear here",
      "usedInVideo": "Used in video",
      "videoUsing": "Video uses",
      "restoreDraft": "Load as draft",
      "undoRestore": "Undo load",
      "restoreReflow": "Reflowed for the current canvas. Applying creates a new cover.",
      "backgroundMissing": "Original background is missing. Download the cover and upload it again.",
      "pngUnavailable": "Cover file cannot be read",
      "referencedUnavailable": "The cover referenced by the video cannot be read",
      "retryRevision": "Retry reading",
      "comparisonUnavailable": "Unable to compare for now",
      "capabilityUnknown": "Unable to confirm model configuration",
      "refreshResources": "Refresh resources",
      "refreshStatus": "Refresh now",
      "connectionRetrying": "Unable to get generation progress. Retrying?",
      "jobUnavailable": "Some generation tasks cannot be read",
      "preparing": "Preparing cover?",
      "preparingDownload": "Preparing download?",
      "restoring": "Loading draft?",
      "submittingGeneration": "Submitting generation?",
      "submissionUnknown": "Generation submission has not been confirmed",
      "resumeSubmission": "Resume this submission",
      "cancelSubmission": "Cancel this submission",
      "retrySave": "Retry saving",
      "useLocal": "Keep my draft",
      "useServer": "Use saved draft",
      "replaceLocalWarning": "Using the saved draft replaces your current local input.",
      "draftConflict": "The draft was updated by another operation",
      "operationStale": "The cover changed. Retry with the current content.",
      "saveFailed": "Draft not saved. Your input is preserved.",
      "resourceFailed": "Unable to refresh right now",
      "importFailed": "Background was not imported. Your current cover is unchanged.",
      "chooseImage": "Choose an image again",
      "regenerate": "Generate again with current settings",
      "regenerateNotice": "Generating again may use additional credits.",
      "unknownFailure": "The operation did not finish. Your draft is preserved.",
      "dismiss": "Dismiss message",
      "collapseResources": "Collapse resources",
      "expandResources": "Expand resources",
      "revisionDetails": "Cover details",
      "unknownDate": "Unknown creation date",
      "imageImported": "Image imported. Select it in Images.",
      "imageImportFailed": "An earlier image import failed. Your current background is preserved; choose an image again.",
      "title": "Cover studio",
      "back": "Back to editing",
      "create": "Create cover",
      "editCover": "Edit cover",
      "setDuration": "Set duration",
      "removeCollapse": "Remove and close gap",
      "removeOnly": "Remove, keep timing",
      "exportHidden": "Cover track is hidden",
      "exportVisible": "Export visible content",
      "exportInvalid": "Cover needs attention before export",
      "exportCurrent": "Export applied version",
      "noCover": "No cover",
      "appliedVersion": "Applied version",
      "html": "HTML layout",
      "ai": "AI image",
      "mixed": "Mixed",
      "templates": "Templates",
      "editorial": "Editorial",
      "cinematic": "Cinematic",
      "knowledge": "Knowledge",
      "product": "Product",
      "bold": "Bold",
      "content": "Content",
      "titleField": "Title",
      "subtitle": "Subtitle",
      "label": "Label",
      "font": "Font",
      "fontSize": "Title size",
      "align": "Alignment",
      "textColor": "Text",
      "accentColor": "Accent",
      "background": "Background",
      "solid": "Solid",
      "gradient": "Gradient",
      "asset": "Image",
      "upload": "Upload image",
      "frame": "Use entry frame",
      "frameUnavailable": "No preview frame is available. Templates still work.",
      "material": "Use project image",
      "focusX": "Horizontal focus",
      "focusY": "Vertical focus",
      "prompt": "Describe the image",
      "count": "Images",
      "generate": "Generate",
      "cancel": "Cancel generation",
      "generationNotice": "Cancelling stops local use; the provider may still charge.",
      "partialGeneration": "Some images could not be generated or saved. Available images can still be used.",
      "missingKey": "Image generation is not configured. HTML layout works offline.",
      "settings": "Model settings",
      "duration": "Cover duration (seconds)",
      "apply": "Apply to video",
      "download": "Download PNG",
      "safeArea": "Safe area",
      "loading": "Loading cover…",
      "saved": "Draft saved",
      "saving": "Saving draft…",
      "unsaved": "Unsaved changes",
      "updated": "Draft updated · video keeps the applied version",
      "applied": "Applied to timeline",
      "applying": "Preparing cover…",
      "retry": "Retry",
      "reload": "Load saved version",
      "overwrite": "Save local edits over latest version",
      "overflow": "Shorten the text or reduce the title size.",
      "notReady": "Choose an image and add text before applying.",
      "candidate": "Candidate",
      "selected": "Selected",
      "ready": "Images ready",
      "queued": "Queued",
      "running": "Generating",
      "downloading": "Saving images",
      "elapsed": "Waiting for {seconds} seconds",
      "succeeded": "Images ready",
      "failed": "Generation failed",
      "cancelled": "Cancelled",
      "interrupted": "Interrupted · generate again to retry",
      "properties": "Properties",
      "close": "Close",
      "emptyTitle": "Enter a title",
      "legacy": "Import existing cover",
      "original": "Current image",
      "rebuild": "Rebuild opening",
      "rebuildHint": "Keep body timing, remove the adjusted cover, then shift the body by the new cover duration.",
      "rebuildConfirm": "Rebuild opening now",
      "savedProjectPending": "Applied in this editor · project save pending",
      "generationResolution": "Generated backgrounds may be upscaled to the output size.",
      "undoTemplate": "Undo template change",
      "preview": "Enlarge preview",
      "fit": "Fit preview",
      "newImageReady": "New images are ready. Select a candidate to use it.",
      "noCredentials": "Use HTML layout or configure image generation.",
      "error": "Cover operation failed",
      "secondsAdded": "seconds at the start",
      "submitted": "Submitted",
      "image_ready": "Image ready",
      "not_applied": "Ready to apply",
      "cancel_unconfirmed": "Cancellation not yet confirmed",
      "locate": "Locate on timeline",
      "errors": {
            "COVER_VERSION_CONFLICT": "Draft changed elsewhere. Your local edits are preserved.",
            "COVER_REQUEST_CONFLICT": "Cover operation failed. Your draft has been preserved.",
            "COVER_DRAFT_NOT_READY": "Cover operation failed. Your draft has been preserved.",
            "COVER_SERVER_DRAFT_MISSING": "There is no saved draft to load. Your local edits are preserved.",
            "COVER_ASSET_MISSING": "The cover image is missing. Choose an image again.",
            "COVER_INVALID_ASSET": "Cover operation failed. Your draft has been preserved.",
            "COVER_TEXT_OVERFLOW": "Text exceeds its area. Shorten it or adjust the layout.",
            "COVER_FONT_UNAVAILABLE": "Fonts are not ready. Retry the preview check.",
            "COVER_BACKGROUND_UNREADABLE": "The background could not be read. Retry or choose another image.",
            "COVER_RENDER_FAILED": "Cover operation failed. Your draft has been preserved.",
            "COVER_GENERATION_FAILED": "Cover operation failed. Your draft has been preserved.",
            "COVER_GENERATION_TIMEOUT": "Cover operation failed. Your draft has been preserved.",
            "COVER_GENERATION_INTERRUPTED": "Cover operation failed. Your draft has been preserved.",
            "COVER_QUEUE_FULL": "Cover operation failed. Your draft has been preserved.",
            "COVER_TIMELINE_CONFLICT": "Finish dragging, unlock affected tracks, and check the opening.",
            "COVER_PROJECT_CHANGED": "Cover operation failed. Your draft has been preserved.",
            "COVER_ASPECT_MISMATCH": "Cover and project aspect ratios differ. Apply the draft again.",
            "COVER_EXPORT_FAILED": "Cover operation failed. Your draft has been preserved.",
            "COVER_V2_ACTIVE": "Cover operation failed. Your draft has been preserved."
      },
      "cover": "Cover",
      "importTitle": "Import timeline",
      "importMode": "Import mode",
      "importReplace": "Replace current timeline",
      "importAppend": "Append to the body",
      "importAppendNotice": "The imported cover was added as an ordinary image.",
      "importConfirm": "Import"
},
    ttsErrors: {
      summary: {
        TTS_INSUFFICIENT_BALANCE: 'The speech service balance is insufficient or overdue.',
        TTS_RATE_LIMITED: 'Speech requests are too frequent or exceed concurrency limits.',
        TTS_QUOTA_EXHAUSTED: 'The speech service usage quota is exhausted.',
        TTS_AUTH_FAILED: 'The speech service credentials are invalid.',
        TTS_VOICE_UNAVAILABLE: 'The selected voice is unavailable.',
        TTS_PERMISSION_DENIED: 'The speech service or voice is not authorized.',
        TTS_INVALID_REQUEST: 'The speech request parameters are invalid.',
        TTS_TIMEOUT: 'The speech service timed out.',
        TTS_NETWORK_ERROR: 'Unable to connect to the speech service.',
        TTS_PROVIDER_ERROR: 'The speech service returned an error.',
        TTS_INVALID_RESPONSE: 'The speech service returned invalid data.',
        TTS_LOCAL_IO_ERROR: 'Unable to save the speech file.',
        TTS_UNKNOWN_ERROR: 'Speech generation failed without a recognizable reason.',
        TTS_CONFIG_MISSING: 'Speech service credentials are not configured.',
        TTS_BACKEND_TIMEOUT: 'Local speech processing timed out; the generation result is unconfirmed.',
        TTS_BACKEND_UNAVAILABLE: 'The local speech service is unavailable.',
      },
      action: {
        TTS_INSUFFICIENT_BALANCE: 'Top up in the Volcengine console and try again.',
        TTS_RATE_LIMITED: 'Wait a moment and try again.',
        TTS_QUOTA_EXHAUSTED: 'Check your resource package or activate the required service.',
        TTS_AUTH_FAILED: 'Check the TTS API Key in Settings.',
        TTS_VOICE_UNAVAILABLE: 'Check that the voice matches the selected resource.',
        TTS_PERMISSION_DENIED: 'Check service activation and voice permissions.',
        TTS_INVALID_REQUEST: 'Check the text, voice, and speech speed.',
        TTS_TIMEOUT: 'Wait a moment and try again.',
        TTS_NETWORK_ERROR: 'Check your network and try again.',
        TTS_PROVIDER_ERROR: 'Review the diagnostics before trying again.',
        TTS_INVALID_RESPONSE: 'Try again later; check the speech service settings if it persists.',
        TTS_LOCAL_IO_ERROR: 'Check available storage and directory permissions.',
        TTS_UNKNOWN_ERROR: 'Review the diagnostics in the failed step.',
        TTS_CONFIG_MISSING: 'Configure the TTS credentials in Settings.',
        TTS_BACKEND_TIMEOUT: 'Check whether audio was generated before deciding to generate it again.',
        TTS_BACKEND_UNAVAILABLE: 'Check the local desktop service and restart the app if needed.',
      },
      clientTimeout: 'The speech request timed out; the generation result is unconfirmed.',
      diagnostics: 'Diagnostics',
      providerMessage: 'Service message',
      errorCode: 'Error category',
      providerCode: 'Service error code',
      requestId: 'Request ID',
      attempts: 'Attempts',
      source: 'Error source',
      httpStatus: 'HTTP status',
      voiceFallback: 'Default voice was tried',
      partial: 'Partially completed',
      partialSummary: 'Generated {successful}/{total} segments; {failed} failed',
      segmentFailure: 'Segment {index}',
      sources: {
        provider: 'Speech provider',
        backend: 'Local service',
        client: 'Assistant request',
        local: 'Local configuration or file',
      },
    },
    common: {
      newTask: 'New Task',
      privacy: 'Privacy',
      terms: 'Terms',
      support: 'Support',
      close: 'Close',
      closeTab: 'Close tab {title}',
      cancel: 'Cancel',
      confirm: 'Confirm',
      colon: ': ',
      retry: 'Retry',
      relativeTime: { justNow: 'Just now', today: 'Today' },
    },
    header: {
      languageSelector: 'Language',
      english: 'English',
      chinese: '中文',
      switchToLightMode: 'Switch to light mode',
      switchToDarkMode: 'Switch to dark mode',
    },
    adminSettings: {
      groupApp: 'Application',
      groupAi: 'AI capabilities',
      groupMedia: 'Media & tools',
      general: 'General',
      generalDesc: 'Language and appearance',
      language: 'Language',
      theme: 'Appearance',
      lightTheme: 'Light',
      darkTheme: 'Dark',
      autoTheme: 'Follow system',
      generalAutoSaveNote: 'Changes take effect immediately and are remembered on this device.',
      title: 'Admin Settings',
      subtitle: 'Manage system settings and users',
      searchSettings: 'Search settings',
      searchSettingsPlaceholder: 'Search settings…',
      noMatchingSettings: 'No settings match your search.',
      clearSearch: 'Clear search',
      inactive: 'Inactive',
      edit: 'Edit',
      delete: 'Delete',
      loading: 'Loading...',
      cancel: 'Cancel',
      modelSettings: 'Model Settings',
      modelSettingsDesc: 'Configure AI models for each function',
      integrationsSettings: 'Services & libraries',
      integrationsSettingsDesc: 'Credentials for voice, subtitles, AI generation and material libraries',
      modelChat: 'Chat',
      modelFast: 'Fast LLM',
      modelVideoCut: 'Video Cut',
      modelVision: 'Vision',
      modelCoding: 'Coding',
      modelPreset: 'Preset Model',
      modelCustom: 'Custom Model',
      modelProvider: 'Provider',
      modelName: 'Model Name',
      modelApiUrl: 'API URL',
      modelApiKey: 'API Key',
      modelApiKeyPlaceholder: 'Enter API Key',
      modelTemperature: 'Temperature',
      modelMaxTokens: 'Max Tokens',
      modelTestConnection: 'Test Connection',
      modelTesting: 'Testing...',
      modelTestSuccess: 'Connection successful',
      modelTestFailed: 'Connection failed',
      modelSave: 'Save',
      modelSaving: 'Saving...',
      modelSaveSuccess: 'Model settings saved',
      modelSaveError: 'Failed to save model settings',
      modelUsingEnv: 'Using default config',
      modelUsingDb: 'Custom config active',
      modelDomestic: 'Domestic',
      modelInternational: 'International',
      modelResetToDefault: 'Reset to Default',
      modelParameters: 'Parameters',
      modelSelectProvider: 'Select provider',
      modelSelectModel: 'Select model',
      modelApiUrlPlaceholder: 'https://api.example.com/v1',
      modelNamePlaceholder: 'Enter model name',
      modelFetchModels: 'Fetch Models',
      modelFetchingModels: 'Fetching...',
      modelFetchModelsError: 'Failed to fetch models',
      modelNoModelsFound: 'No models found',
      modelFetchModelsHint: 'Enter API Key and click Fetch Models',
      modelOrInputManually: 'or input manually',
      // Two-layer model settings
      modelProviders: 'Provider Management',
      modelProvidersDesc: 'Configure API credentials for AI model providers',
      modelAddProvider: 'Add Provider',
      modelEditProvider: 'Edit Provider',
      modelDeleteProvider: 'Delete Provider',
      modelDeleteProviderConfirm: 'Are you sure you want to delete this provider? Associated feature assignments will also be removed.',
      modelProviderName: 'Provider Name',
      modelProviderNamePlaceholder: 'e.g. My DeepSeek Account',
      modelProviderType: 'Provider Type',
      modelProviderSaved: 'Provider saved',
      modelProviderDeleted: 'Provider deleted',
      modelProviderCreateError: 'Failed to save provider',
      modelAssignments: 'Feature Model Assignment',
      modelAssignmentsDesc: 'Select which model to use for each feature',
      modelNoProviders: 'No providers configured yet. Please add one first.',
      modelProviderInUse: 'This provider is used by the following features',
      modelAssignmentSaved: 'Assignment saved',
      modelAssignmentDeleted: 'Assignment deleted',
      // Model settings quick-start empty states (desktop-config-free-startup)
      modelQuickStartTitle: 'Quick Start',
      modelQuickStartDesc: 'Connect an AI model in three steps to unlock chat, mixed editing and visual understanding.',
      modelQuickStartAddProvider: 'Add Provider',
      modelAssignmentsNeedProvider: 'Add a provider first, then assign models to each feature.',
      modelAssignmentsGoProviders: 'Go add a provider',
      // Tab layout & provider enhancements
      tabProviders: 'Provider Management',
      tabAssignments: 'Model Assignment',
      tabAdvanced: 'Advanced Settings',
      apiFormat: 'API Format',
      apiFormatAuto: 'Auto Detect',
      apiFormatOpenai: 'OpenAI Format',
      apiFormatAnthropic: 'Anthropic Format',
      defaultModels: 'Default Models',
      effectiveConfig: 'Effective Configuration',
      configSource: 'Config Source',
      configFromDb: 'Database',
      configFromEnv: 'Environment',
      envFallbackDesc: 'When no DB assignment configured, system falls back to environment variables.',
      envFallbackTitle: 'Environment Variable Fallback Reference',
      envVarFunctionType: 'Function Type',
      envVarPrefix: 'Env Prefix',
      envVarUrlKey: 'URL Variable',
      envVarApiKeyKey: 'API Key Variable',
      envVarModelKey: 'Model Variable',
      envVarDescription: 'Description',
      envVarChatDesc: 'Main chat model',
      envVarFastDesc: 'Quick operations model',
      envVarVideoCutDesc: 'Video editing model',
      envVarVisionDesc: 'Vision-language model',
      envVarCodingDesc: 'Coding assistant model',
      effectiveConfigDesc: 'Shows the currently active configuration for each function type, resolved from DB assignments or environment variable fallbacks.',
      effectiveConfigRefresh: 'Refresh',
      effectiveConfigLoading: 'Loading configuration...',
      effectiveConfigUrl: 'Provider / URL',
      effectiveConfigModel: 'Model',
      effectiveConfigSource: 'Source',
      effectiveConfigNotConfigured: 'Not configured',
      effectiveConfigErrorBadge: 'Fetch failed',
      effectiveConfigErrorDesc: 'Failed to fetch effective config for this function type. Check backend connection or retry.',
      testConnectionFormat: 'Test Connection Format',
      modelInfo: 'Model Info',
      formatUsed: 'Format Used',
      providerCard: 'Provider Card',
      modelApiKeyRequired: 'API Key is required',
      modelDeleteProviderError: 'Failed to delete provider',
      modelModelsFound: 'models found',
      modelKeyNotSet: 'Not set',
      modelRequestFailed: 'Request failed',
      confirmDelete: 'Delete',
      cancelDelete: 'Cancel',
      deleting: 'Deleting...',
      saving: 'Saving...',
      save: 'Save',
      // Settings panels - shared
      settingsUnsaved: 'Unsaved changes',
      settingsSaveSuccess: 'Settings saved successfully',
      settingsSaveError: 'Failed to save settings',
      settingsResetSuccess: 'Settings restored to defaults',
      settingsResetError: 'Failed to restore defaults',
      settingsRestoreDefaults: 'Restore Defaults',
      settingsResetting: 'Resetting...',
      settingsResetConfirmTitle: 'Restore Defaults',
      settingsResetConfirmMessage: 'Are you sure you want to restore all settings in this category to their default values? This action cannot be undone.',
      settingsLogging: 'Logging',
      settingsVerboseLog: 'Enable verbose logging',
      settingsProgressInterval: 'Progress log interval',
      settingsLogLevel: 'Log level',
      // TTS Settings
      ttsSettings: 'TTS Settings',
      ttsSettingsDesc: 'Configure text-to-speech concurrency, retry, limits, and voice list',
      ttsConcurrency: 'Concurrency & Timeout',
      ttsConcurrencyDesc: 'Control concurrent thread count and timeout settings',
      ttsConcurrentThreads: 'Concurrent threads',
      ttsMaxConcurrentThreads: 'Max concurrent threads',
      ttsConcurrencyInvariantError: 'Concurrent threads cannot exceed max concurrent threads.',
      ttsRequestTimeout: 'Request timeout (s)',
      ttsBatchTimeout: 'Batch timeout (s)',
      ttsRetry: 'Retry Configuration',
      ttsRetryDesc: 'Control retry behavior for failed TTS requests',
      ttsMaxRetries: 'Max retries',
      ttsRetryDelay: 'Retry delay (s)',
      ttsBackoffFactor: 'Backoff factor',
      ttsLimits: 'Resource Limits',
      ttsLimitsDesc: 'Set maximum values for batch processing',
      ttsMaxSegments: 'Max segments per batch',
      ttsMaxCharsPerSegment: 'Max chars per segment',
      ttsMaxTotalChars: 'Max total chars',
      ttsVoices: 'Voice List',
      ttsVoicesDesc: 'Manage available TTS voices by category',
      // Voice list editor
      voiceSearch: 'Search voices...',
      voiceAllCategories: 'All Categories',
      voiceAllGenders: 'All Genders',
      voiceMale: 'Male',
      voiceFemale: 'Female',
      voiceAdd: 'Add Voice',
      voiceEdit: 'Edit Voice',
      voiceDelete: 'Delete',
      voiceTotal: 'Total',
      voiceNoResults: 'No voices found matching your filters',
      voiceValue: 'Voice ID',
      voiceLabel: 'Display Name',
      voiceCategory: 'Category',
      voiceGender: 'Gender',
      voiceLanguage: 'Language',
      voiceDescription: 'Description',
      voiceCatGeneral: 'General',
      voiceCatDialect: 'Dialect',
      voiceCatRoleplay: 'Roleplay',
      voiceCatNarration: 'Narration',
      voiceCatAudiobook: 'Audiobook',
      // YouTube Settings
      youtubeSettings: 'YouTube Settings',
      youtubeSettingsDesc: 'Configure YouTube download, upload, quality, and file management',
      ytDownload: 'Download',
      ytRuntime: 'YouTube downloader',
      ytRuntimeDesc: 'Compatible official updates install automatically in the background. Active downloads keep their current version.',
      ytCheckUpdates: 'Check for updates',
      ytStatusError: 'Unable to load update status. Check your connection and try again.',
      ytActiveVersion: 'Active version',
      ytAvailableVersion: 'Available version',
      ytLastChecked: 'Last checked',
      ytLastUpdated: 'Last updated',
      ytRuntimeStates: { checking: 'Checking', installing: 'Installing', ready: 'Ready', error: 'Update failed; current version retained', activated: 'Activated', no_update: 'Up to date', update_failed: 'Update failed', activation_failed: 'Activation failed' },
      ytDownloadDesc: 'Configure download concurrency and timeouts',
      ytMaxConcurrent: 'Max concurrent downloads',
      ytTimeout: 'Download timeout (s)',
      ytMaxRetries: 'Max retries',
      ytRetryDelay: 'Retry delay (s)',
      ytUpload: 'Upload',
      ytUploadDesc: 'Configure upload timeouts and retries',
      ytUploadTimeout: 'Upload timeout (s)',
      ytQuality: 'Video Quality',
      ytQualityDesc: 'Default quality settings for downloads',
      ytVideoQuality: 'Default video quality',
      ytAudioQuality: 'Default audio quality',
      ytOutputFormat: 'Default output format',
      ytFileManagement: 'File Management',
      ytFileManagementDesc: 'Configure temporary file cleanup and thumbnails',
      ytAutoCleanup: 'Auto cleanup temp files',
      ytRetentionHours: 'Retention time (hours)',
      ytGenerateThumbnail: 'Generate thumbnails',
      ytLogProgress: 'Log download progress',
      ytProgressInterval: 'Progress log interval (s)',
      // Upload Settings
      uploadSettings: 'Upload Settings',
      uploadSettingsDesc: 'Configure file upload concurrency, size limits, and temporary file management',
      uploadConcurrent: 'Concurrent Upload',
      uploadConcurrentDesc: 'Control upload concurrency and queue settings',
      uploadMaxConcurrent: 'Max concurrent uploads',
      uploadQueueMaxLength: 'Queue max length (0=unlimited)',
      uploadTimeout: 'Upload timeout (s)',
      uploadEnableQueue: 'Enable upload queue',
      uploadFileLimits: 'File Size Limits',
      uploadFileLimitsDesc: 'Maximum file size by type (MB)',
      uploadVideoMax: 'Video max size (MB)',
      uploadAudioMax: 'Audio max size (MB)',
      uploadImageMax: 'Image max size (MB)',
      uploadRetry: 'Retry Configuration',
      uploadMaxRetries: 'Max retries',
      uploadRetryDelay: 'Retry delay (s)',
      uploadExponentialBackoff: 'Exponential backoff',
      uploadThumbnail: 'Thumbnail Generation',
      uploadThumbnailDesc: 'Auto-generate thumbnails for uploaded videos',
      uploadAutoThumbnail: 'Auto generate thumbnails',
      uploadThumbnailQuality: 'Thumbnail quality (1-31)',
      uploadThumbnailMaxWidth: 'Max width (px)',
      uploadThumbnailMaxHeight: 'Max height (px)',
      uploadTempFiles: 'Temporary Files',
      uploadAutoCleanup: 'Auto cleanup',
      uploadRetentionHours: 'Retention time (hours)',
      uploadTempDir: 'Temp directory',
      // Watermark Settings
      watermarkSettings: 'Watermark Removal',
      watermarkSettingsDesc: 'Configure watermark removal processing parameters',
      wmRemoval: 'Processing Configuration',
      wmRemovalDesc: 'Thread and batch settings for watermark removal',
      wmConcurrentThreads: 'Concurrent threads',
      wmMaxConcurrentThreads: 'Max concurrent threads',
      wmBatchFrames: 'Batch frame count',
      wmBatchTimeout: 'Batch timeout (s)',
      wmProgressIntervalFrames: 'Progress interval (frames)',
      wmThreadLogging: 'Enable thread logging',
      wmConcurrencyInvalid: 'Concurrent threads cannot exceed max concurrent threads.',
      // Video Analysis Settings
      videoAnalysisSettings: 'Video Analysis',
      videoAnalysisSettingsDesc: 'Configure video analysis queue, VLM processing, and frame extraction',
      vaQueueManagement: 'Queue Management',
      vaQueueManagementDesc: 'Control concurrent analysis and queue behavior',
      vaMaxConcurrentAnalyses: 'Max concurrent analyses',
      vaEnableSingleVideoQueue: 'Enable single video queue',
      vaVlmProcessing: 'VLM Processing',
      vaVlmProcessingDesc: 'Configure vision-language model API settings',
      vaConcurrentThreads: 'Concurrent threads',
      vaApiTimeout: 'API timeout (s)',
      vaMaxRetries: 'Max retries',
      vaFrameExtraction: 'Frame Extraction',
      vaFrameExtractionDesc: 'Configure how frames are extracted from videos for analysis',
      vaDefaultFrameInterval: 'Default frame interval (s)',
      vaMaxFramesPerVideo: 'Max frames per video',
      vaSupportedFormats: 'Supported formats',
      vaDurationStrategy: 'Duration-based Strategy',
      vaShortVideos: 'Short Videos',
      vaMediumVideos: 'Medium Videos',
      vaLongVideos: 'Long Videos',
      vaMaxDuration: 'Max duration (s)',
      vaFrameInterval: 'Frame interval (s)',
      vaMaxFrames: 'Max frames',
      vaPerformance: 'Performance',
      vaPerformanceDesc: 'Performance monitoring and limits',
      vaEnablePerfLog: 'Enable performance logging',
      vaLogConcurrencyStats: 'Log concurrency statistics',
      vaMaxVideoDuration: 'Max video duration (s)',
      vaTempFiles: 'Temporary Files',
      vaVideoDownloadDir: 'Video download directory',
      vaFrameExtractPrefix: 'Frame extract prefix',
      vaAutoCleanup: 'Auto cleanup',
      vaCleanupTimeout: 'Cleanup timeout (s)',
      vaLogAnalysisContent: 'Log analysis content',
      vaLogFrameProcessingTime: 'Log frame processing time',
    },
    tasks: {
      videoEditing: 'Video Editing',
      brainstormingComingSoon: 'Brainstorming is coming soon.',
      aiChat: 'AI Chat',
      types: { video: 'Video Editing', chat: 'AI Chat' },
      defaultPageTitle: 'Ecliptrix — Where light and shadow collide',
      newTaskMenu: { create: 'Create', switchTo: 'Open — switch to it' },
    },
    videoProjects: {
      closeUnsavedTitle: "Some changes aren't saved yet",
      closeUnsavedBody: 'Saving the project failed. If you close now, your latest changes may be lost.',
      closeSaveSlowBody: 'The project is still saving. If you close now, your latest changes may be lost.',
      keepOpen: 'Keep open',
      closeAnyway: 'Close anyway',
      timelineRepaired: '{count} clips in this project had invalid data and were repaired',
      timelineUnreadable: "The timeline couldn't be read. A backup of the original data was kept and the project opened with an empty timeline",
      restoreBackup: 'Restore backed-up timeline',
      restoreBackupConfirmTitle: 'Restore the backed-up timeline?',
      restoreBackupConfirmBody: 'The timeline backed up on {date} replaces the current one. Press Ctrl+Z to undo.',
      backupRestored: 'Restored the backed-up timeline ({count} unreadable clips skipped)',
      backupRestoredAll: 'Restored the backed-up timeline',
      backupUnreadable: "The backed-up timeline still can't be read",
      discardBackup: 'Discard backup',
      discardBackupConfirmBody: 'Delete the backed-up timeline for good?',
      title: 'Video Projects',
      projectActions: 'Project actions',
      closeMenu: 'Close menu',
      all: 'All projects',
      recent: 'Recently opened',
      uncategorized: 'Uncategorized',
      categories: 'Categories',
      newProject: 'New project',
      newCategory: 'New category',
      search: 'Search',
      searchPlaceholder: 'Search projects…',
      sortRecent: 'Recently opened',
      sortCreated: 'Date created',
      sortName: 'Name',
      rename: 'Rename',
      moveToCategory: 'Move to category',
      delete: 'Delete',
      deleteConfirmTitle: 'Delete "{name}"?',
      deleteConfirm: 'You are about to delete project "{name}". This cannot be undone.',
      deleteCategoryConfirm: 'Delete this category? Projects inside will become Uncategorized.',
      openProject: 'Open',
      lastOpened: 'Last opened',
      lastUpdated: 'Last updated',
      neverOpened: 'Not opened yet',
      emptyTitle: 'No projects yet',
      emptyHint: 'Create your first project to start editing videos.',
      noResults: 'No projects match your search.',
      untitled: 'Untitled',
      save: 'Save',
      cancel: 'Cancel',
      create: 'Create',
      projectName: 'Project name',
      projectNamePlaceholder: 'My amazing video',
      descriptionLabel: 'Description (optional)',
      descriptionPlaceholder: 'A short description of this project',
      categoryName: 'Category name',
      categoryNamePlaceholder: 'e.g. Marketing, Travel, Tutorials',
      backToProjects: 'All projects',
      projectCount: '{count} projects',
      categoryAll: 'All',
      sidebarHeading: 'Projects',
      cardsHeading: 'My projects',
      saved: 'Saved',
      saving: 'Saving…',
      saveError: 'Failed to save project',
      loadError: 'Failed to load projects',
      cover: 'Cover',
      clearSearch: 'Clear search',
      clearFilters: 'Clear filters',
      sortLabel: 'Sort',
      startFromSample: 'Start from an example',
      sampleProjectName: 'Sample project',
      deletedWithUndo: 'Moved to trash — you can undo within 30 days',
      restore: 'Restore',
      trashFilter: 'Trash',
      deleteConfirmSoft: 'You can restore it from Trash for 30 days.',
      loadErrorHint: 'Your projects are still on disk. Nothing was lost.',
      sampleBadge: 'Sample',
      clearSample: 'Clear sample',
      loadSampleScript: 'Load the sample script',
      noScriptYet: 'No script yet. Click "Generate draft" to start.',
      estimatedTotal: 'Est. total',
      segmentCount: '{count} segments',
    },
    welcome: {
      title: 'Welcome to Ecliptrix',
      subtitle: 'Where light and shadow collide',
      description: 'Where light and shadow collide to create extraordinary content. Start by creating a new task to begin your creative journey.',
      videoEditingDesc: 'Automatic video mixing and editing',
      aiChatDesc: 'Intelligent conversation and assistance',
    },
    taskContent: {
      willBeImplemented: 'Task content will be implemented here',
      workspaceDescription: 'This is where the {type} workspace will be displayed. The specific functionality for each task type will be implemented in future iterations.',
    },
    materialsPanel: {
      deleteConfirmTitle: 'Delete material',
      deleteConfirmBody: 'Delete "{name}"? The file can\'t be recovered afterwards.',
      deleteConfirmBodyMany: "Delete these {count} materials? The files can't be recovered afterwards.",
      deleteInUseBody: '{count} clips on the timeline use "{name}". Deleting it also removes those clips. The file can\'t be recovered afterwards.',
      deleteInUseBodyMany: "{count} clips on the timeline use these {materialCount} materials. Deleting them also removes those clips. The files can't be recovered afterwards.",
      deleteBlockedLocked: '{count} clips using this material are on locked tracks. Unlock those tracks first',
      deleteConfirmAction: 'Delete',
      deleteFailedClipsRemoved: "Couldn't delete the material, so the file was kept. Press Ctrl+Z to bring the removed clips back",
      title: 'Materials Management',
      aiAutoMix: 'AI Auto Mix',
      upload: 'Upload',
      filterAll: 'All',
      filterVideo: 'Video',
      filterAudio: 'Audio',
      filterImage: 'Image',
      typeVideo: 'Video',
      typeAudio: 'Audio',
      typeImage: 'Image',
      typeSubtitle: 'Subtitle',
      noMaterials: 'No Materials',
      empty: {
        allTitle: 'No materials yet',
        allDesc: 'Library is empty. Use "Upload" or "AI Create" to start adding.',
        videoTitle: 'No video materials',
        videoDesc: 'Use "Upload" to add a video, or "Search Videos" to pull one from the library.',
        audioTitle: 'No audio materials',
        audioDesc: 'Use "Upload" to add audio, or "AI Create" to generate TTS.',
        imageTitle: 'No image materials',
        imageDesc: 'Use "Upload" to add images, or "AI Create" to generate one.',
        frameTitle: 'No frame packs',
        frameDesc: 'Use "Video Tools → Frame Extraction" to pull frames from a video.',
        characterTitle: 'No character packs',
        characterDesc: 'Generate one via "AI Character Modeling".',
        sceneTitle: 'No scene packs',
        sceneDesc: 'Generate one via "AI Scene Modeling".',
        storyboardTitle: 'No storyboard packs',
        storyboardDesc: 'Click "AI Image Generation" to create a storyboard pack.',
        dragHint: 'Or drag and drop files here to import locally.',
      },
      searchVideos: 'Search Videos',
      searchAudios: 'Search Audios',
      searchImages: 'Search Images',
      materialsCount: ' materials',
      uploadingProgress: 'Saving locally...',
      uploadingMaterial: 'Saving locally...',
      subtitleContentError: 'Cannot get subtitle content',
      subtitleDownloadError: 'Subtitle file download failed',
        batchAnalysisTooltip: 'AI analyze all video materials to generate detailed content descriptions',
      downloadingVideo: 'Downloading video...',
      downloadFailed: 'Download failed',
      retryDownload: 'Retry Download',
      cacheStatus: {
        pending: 'Queued for caching',
        downloading: 'Caching for smooth preview',
        ready: 'Cached locally',
        failed: 'Cache failed',
        retry: 'Click to retry',
        scrubWaiting: 'Caching… preview may briefly pause',
      },
      aiAnalyzing: 'AI analyzing...',
      viewAnalysisResult: 'View Analysis Result',
      aiVideoAnalysis: 'AI Video Analysis',
      preview: 'Preview',
      download: 'Download',
      downloadMaterial: 'Download Material',
      aiMixing: 'AI Mixing',
      aiMixingTooltip: 'Auto-generate editing plan based on current materials, intelligently mix video content',
      myMaterials: 'My Materials',
      myMaterialsDescription: 'Browse and select all materials you have previously uploaded',
      loadingMaterials: 'Loading materials...',
      loadError: 'Loading failed',
      retry: 'Retry',
      noMaterialsFound: 'No materials found',
      selectAll: 'Select All',
      deselectAll: 'Deselect All',
      selectedCount: '{count} selected',
      addToMaterialManagement: 'Add to Material Management',
      totalMaterials: 'Total {count} materials',
      aiImage: 'AI Image',
      aiVideo: 'AI Video',
      aiAudioTitle: 'AI Audio Generation',
      aiAudio: 'AI Audio',
      aiAudioText: 'Text to convert',
      aiAudioTextPlaceholder: 'Enter text to convert to audio...',
      aiAudioSpeed: 'Speed',
      aiAudioSelectVoice: 'Select Voice',
      aiAudioLoadingVoices: 'Loading voices...',
      aiAudioCancel: 'Cancel',
      aiAudioStartSynthesis: 'Start Synthesis',
      aiAudioSuccess: 'AI audio generated successfully',
      aiAudioFailed: 'AI audio generation failed',
      videoProcessing: 'Video Processing',
      watermarkRemovalTab: 'Watermark Removal',
      selectVideoForWatermark: 'Select a video to remove watermark',
      noVideoMaterials: 'No video materials available',
      deleteStoryboardPack: 'Delete Storyboard Pack',
      deleteStoryboardPackConfirm: 'Are you sure you want to delete this storyboard pack? All frames and related data will be permanently deleted.',
      storyboardPack: 'Storyboard Pack',
      characterPack: 'Character Pack',
      scenePack: 'Scene Pack',
      framePack: 'Frame Pack',
      filterCharacterPack: 'Character',
      filterScenePack: 'Scene',
      filterFramePack: 'Frames',
      deleteCharacterPack: 'Delete Character Pack',
      deleteCharacterPackConfirm: 'Are you sure you want to delete this character pack? All frames and related data will be permanently deleted. References to its frames elsewhere will become invalid.',
      deleteScenePack: 'Delete Scene Pack',
      deleteScenePackConfirm: 'Are you sure you want to delete this scene pack? All frames and related data will be permanently deleted. References to its frames elsewhere will become invalid.',
      deleteFramePack: 'Delete Frame Pack',
      deleteFramePackConfirm: 'Are you sure you want to delete this frame pack? All extracted frames will be permanently deleted. References to its frames elsewhere will become invalid.',
      framePackBadge: '{count} frames',
      addFramesToPack: 'Add Frames',
      addFramesToPackDisabledHint: 'Original video is no longer in your library — re-import it first',
      addFramesToPackInFlight: 'Adding frames…',
      deleteFrame: 'Delete frame',
      deleteFrameConfirmTitle: 'Delete frame',
      deleteFrameConfirmBody: 'Delete this frame from the pack? This cannot be undone.',
      frameDeleted: 'Frame deleted',
      framePackUpdated: 'Frames added to pack',
      framePackEmptiedRemoved: 'Last frame removed — pack deleted',
      referencePickerFramePack: 'Frames',
      materialLibraryTab: 'Materials',
      materialLibraryEmpty: 'No materials — please upload in Materials panel first',
      materialLibraryLoading: 'Loading...',
      materialLibrarySearchPlaceholder: 'Search materials',
      materialLibraryPage: 'Page {page}/{total}',
      materialLibraryLoginRequired: 'Please log in to view materials',
      materialLibraryError: 'Load failed — click to retry',
      materialLibraryReferenceLabel: 'Reference image: {name}',
      audioBrokenBlob: 'Audio source unavailable. Please regenerate the speech.',
      referencePickerLocalUpload: 'Local upload',
      referencePickerStoryboardPack: 'Storyboard',
      referencePickerCharacterPack: 'Character',
      referencePickerScenePack: 'Scene',
      referencePickerLoading: 'Loading…',
      referencePickerEmpty: 'No packs available',
      referencePickerLoadFailed: 'Failed to load',
      referencePickerSelectPackHint: 'Select a pack to view its frames',
      referencePickerClear: 'Clear',
      mentionSelectImage: 'Select image to link',
      mentionRefImages: 'Reference images',
      mentionAddRef: 'Add more',
      gridPackOriginal: 'Original (3×3 composite)',
      gridPackCroppedFrames: 'Cropped frames',
      frames: 'frames',
      generating: 'Generating...',
      fluxGenerating: 'FLUX Generating...',
      aiVideoGeneration: 'AI Video Generation',
      kenBurnsZoomIn: 'Ken Burns - Zoom In',
      kenBurnsZoomInDesc: 'Gradually zoom in to the set focal position (smooth gradient effect)',
      kenBurnsZoomOut: 'Ken Burns - Zoom Out',
      kenBurnsZoomOutDesc: 'Zoom out from zoomed state to normal size (smooth gradient effect)',
      clearAllMaterials: 'Clear All Materials',
      clearAllConfirmTitle: 'Clear All Materials',
      clearAllConfirmMessage: 'Are you sure you want to clear all {count} materials? This action cannot be undone.',
      clearAllInUseMessage: "Clear all {count} materials? {clipCount} clips on the timeline use them and will be removed too. Press Ctrl+Z to restore the clips; the materials can't be restored.",
      deleteCleanupFailed: "{count} deleted materials couldn't be removed from disk. They're gone from this project, but their files still use space.",
      clearAllSuccess: 'All materials cleared',
      noMaterialsToClear: 'No materials to clear',
      clearAllPartialFail: 'Failed to delete {failed} pack(s). Please retry.',
    },
    aiMixingModal: {
      title: 'Select AI Mixing Mode',
      subtitle: 'Choose the mixing method that best suits your needs',
      quickMode: 'Quick Mixing',
      quickModeDesc: 'Extract 1 frame per video for AI analysis, quickly generate editing plan. Suitable for previewing or scenarios with low precision requirements.',
      quickModeFast: 'Fast processing',
      quickModeLowResource: 'Low resource consumption',
      professionalMode: 'Professional Mixing',
      professionalModeDesc: 'Extract multiple frames at specified intervals for deep AI analysis, generate high-quality editing plan. Suitable for professional production or scenarios requiring high quality.',
      professionalModeHighPrecision: 'High precision analysis',
      professionalModeBetterResults: 'Better results',
      frameIntervalLabel: 'Video Analysis Frame Interval (seconds)',
      frameIntervalUnit: 'seconds',
      frameIntervalHint: 'Smaller interval means more detailed analysis but longer processing time (Recommended: 3-10 seconds)',
      cancel: 'Cancel',
      confirm: 'Start AI Mixing',
      replaceWarningTitle: 'This will replace part of your timeline',
      replaceWarningBody: '{count} clips on the video, image and audio tracks will be replaced',
      preservedTracks: 'These tracks stay unchanged: {tracks}',
      undoHint: 'You can undo with Ctrl+Z afterwards',
    },
    aiMixingProgress: {
      errorInternal: 'Something went wrong while generating the edit. Try again',
      errorBackendUnreachable: "Can't reach the local service. Restart the app and try again",
      errorInvalidRequest: "Some materials couldn't be sent to the editing model",
      errorImportFailed: "The editing plan couldn't be applied to the timeline",
      analysisIncomplete: "{count} videos couldn't be analyzed, so the plan used only their names and durations",
      title: 'AI Auto Edit',
      stepAnalyze: 'Analyze footage',
      stepPlan: 'Plan the edit',
      stepApply: 'Apply to timeline',
      analyzingVideos: 'Analyzing {count} videos',
      planningHint: 'Usually takes 30–90 seconds',
      cancel: 'Cancel',
      cancelled: 'AI auto edit cancelled; timeline unchanged',
      done: 'Done',
      success: 'AI auto edit applied. Press Ctrl+Z to undo',
      noChanges: 'The AI plan matches the current timeline, so nothing changed',
      partialWarning: '{count} clips were invalid and were skipped or adjusted',
      lockedTracksSkipped: 'Locked target tracks were left unchanged',
      blockedByAgent: 'The agent is editing the timeline. Try again when it finishes',
      errorNoMaterials: 'Add video, audio or image materials first',
      errorModelNotConfigured: 'No model is assigned to video editing. Set one in Settings → Models',
      errorUpstream: 'The editing model request failed. Check your network or model settings and try again',
      errorUnparseable: 'The model returned an unusable plan. Try again or switch models',
      errorTimeout: 'AI auto edit timed out. Try again with fewer materials',
      errorInvalidResponse: 'The editing plan was incomplete',
      errorGeneric: 'AI auto edit failed: {message}',
    },
    agentUndo: {
      blockedWhileRunning: 'The agent is still working. You can undo when it finishes',
      conflict: "The timeline changed after this step, so it can't be undone on its own. Use Ctrl+Z instead",
      notUndoable: 'This step made no timeline change to undo',
    },
    imageOverlay: {
      done: 'Done',
      revert: 'Revert position',
      overlayLabel: 'Image overlay. Drag, or use the arrow keys to move it (hold Shift for larger steps).',
    },
    agentApply: {
      notApplied: "This step couldn't be applied to the timeline",
      reasons: {
        clipNotFound: 'The clip no longer exists',
        trackNotFound: 'The track no longer exists',
        targetTrackMissing: "The target track doesn't exist",
        invalidTime: 'The time value is invalid',
      },
      finishing: 'Applying the last changes to the timeline…',
      finishingTimedOut: 'Some changes took too long to apply. The timeline is unlocked, so check the result',
    },
    agentTimeline: {
      responseAuthor: 'AI',
      undoneTag: '(undone)',
      undoAll: 'Undo all',
      undoAllTitle: 'Undo every timeline change in this response',
      undoStep: 'Undo a step',
      undoStepItem: 'Undo {index}. {tool}',
      undoneNotice: 'Changes undone',
      executing: 'Executing',
      executed: 'Executed',
      partial: 'Partially completed',
      stop: 'Stop',
      collapsedSummary: '{count} steps — click to expand',
      collapsedSummaryErrors: '{count} steps (with errors) — click to expand',
      cancelledNotice: 'Stopped. Completed steps were kept.',
      parameters: 'Parameters',
      result: 'Result',
      liveRetrying: 'Retrying (attempt {n})…',
      liveTool: 'Running {tool}…',
      liveProgress: '{count} steps done, continuing…',
      liveWorking: 'Agent is working…',
      thinking: 'Thinking…',
      thoughtProcess: 'Thought process',
      analyzing: 'AI is analyzing…',
      userAuthor: 'You',
      retry: 'Retry',
      retriesUsed: 'Retried {n} of {max} times',
      dismiss: 'Dismiss',
      errorPrefix: 'Agent error: {message}',
      toolNames: {
        add_material_to_library: 'Add to library',
        add_subtitles: 'Add subtitles',
        add_to_track: 'Add to track',
        acquire_web_materials: 'Acquire web materials',
        delegate_research: 'Research crew',
        auto_fix_overlaps: 'Fix overlaps',
        batch_generate_tts: 'Generate voice-overs',
        batch_storyboard_video: 'Generate storyboard videos',
        check_timeline: 'Check timeline',
        check_timeline_overlaps: 'Check overlaps',
        compose_storyboard: 'Compose storyboard',
        delete_clip: 'Delete clip',
        describe_storyboard: 'Describe storyboard',
        expand_video_script: 'Expand script',
        explore_tools: 'Explore tools',
        generate_ai_image: 'Generate image',
        generate_ai_video: 'Generate video',
        generate_storyboard: 'Generate storyboard',
        generate_tts: 'Generate voice-over',
        generate_video_script: 'Write video script',
        set_video_script: 'Write narration script',
        get_video_script: 'Read narration script',
        list_tts_voices: 'List voices',
        get_timeline: 'Read timeline',
        image_to_video: 'Image to video',
        batch_image_to_video: 'Batch image to video',
        inspect_export: 'Inspect export',
        list_materials: 'List materials',
        move_clip: 'Move clip',
        remove_material: 'Remove material',
        review_frames: 'Review frames',
        resize_clip: 'Change duration',
        search_audio: 'Search audio',
        search_image: 'Search images',
        search_materials: 'Search materials',
        search_video: 'Search videos',
        trim_clip: 'Trim clip',
        understand_video_script: 'Understand video',
        view_image: 'View image',
      },
    },
    agentStream: {
      errors: {
        connectionLost: 'Connection lost. Reconnecting…',
        stalled: 'The agent stopped responding. Retrying…',
        totalTimeout: 'The run reached its maximum length and was stopped.',
        idleTimeout: 'No progress for a long time. The run was stopped.',
        parseError: 'Could not read the response. Try again later.',
        serverError: 'The server hit an error. Try again later.',
        toolError: 'A tool failed. The agent is trying another way…',
        cancelled: 'Run cancelled.',
        interruptedAfterTools: 'Connection lost after the agent started using tools. It was not retried to avoid running them twice; any completed edits stay on the timeline.',
        serverTimeout: 'The agent made no progress for a long time and was stopped. Finished steps were kept.',
        providerAuth: 'The model provider rejected the API key. Check Settings › Models.',
        providerRateLimit: 'The model provider is rate limiting requests. Wait a moment and try again.',
        contextOverflow: 'This conversation is too long for the model. Clear the chat or start a new one.',
        contextBudgetExceeded: 'This step no longer fits the context window. Raise the context window in Settings › Network & research, or start a new conversation.',
        toolSchemaBudget: 'Too many tool definitions were requested for the context window. Raise the context window in Settings › Network & research and try again.',
        modelCallLimit: 'This turn reached the model-call limit. Send a shorter instruction, or continue from where it stopped.',
        toolCallLimit: 'This turn reached the tool-call limit. Continue from where it stopped; finished steps are kept.',
        providerError: 'The model request failed: {detail}',
        emptyResponse: 'The model returned an empty response. It may not support tool calling.',
        toolFailures: 'Stopped after 5 consecutive tool failures. Review the failed steps for the specific reasons.',
        toolFailuresWithCause: 'Stopped after 5 consecutive tool failures. Most recent failure: {detail}',
        agentError: 'The run stopped unexpectedly: {detail}',
      },
    },
    batchAnalysisModal: {
      title: 'Select Batch Analysis Mode',
      subtitle: 'Choose the analysis method that best suits your needs',
      quickMode: 'Quick Analysis',
      quickModeDesc: 'Use video thumbnails directly for AI analysis, quickly generate content descriptions. Suitable for quick previews or scenarios with low precision requirements.',
      quickModeFast: 'Fast processing',
      quickModeLowResource: 'Low resource consumption',
      professionalMode: 'Professional Analysis',
      professionalModeDesc: 'Extract multiple frames at specified intervals for deep AI analysis, generate detailed content descriptions. Suitable for professional production or scenarios requiring high quality.',
      professionalModeHighPrecision: 'High precision analysis',
      professionalModeBetterResults: 'Better results',
      frameIntervalLabel: 'Video Analysis Frame Interval (seconds)',
      frameIntervalUnit: 'seconds',
      frameIntervalHint: 'Smaller interval means more detailed analysis but longer processing time (Recommended: 3-10 seconds)',
      cancel: 'Cancel',
      confirm: 'Start Analysis',
    },
    timeline: {
      toolbar: {
        select: 'Select',
        cut: 'Cut',
        copy: 'Copy',
        delete: 'Delete',
        organizeMaterials: 'Organize Materials',
        motion: 'Camera Motion',
        effects: 'Effects',
        transitions: 'Transitions',
        subtitles: 'Subtitles',
        exporting: 'Exporting',
        zoomHint: 'Hold Ctrl + Scroll to zoom timeline',
        importProject: 'Import Project File',
        exportJson: 'Export as JSON',
        exportingJson: 'Exporting...',
        extractingSubtitles: 'Extracting Subtitles...',
        invalidJsonFile: 'Please select a JSON format project file',
        volumeControl: 'Volume Control',
        comingSoonBadge: 'Soon',
      },
      shortcuts: {
        selectShortcut: 'V',
        cutShortcut: 'Ctrl+X',
        copyShortcut: 'Ctrl+C',
        pasteShortcut: 'Ctrl+V',
        deleteShortcut: 'Del',
        motionShortcut: 'M',
        effectsShortcut: 'E',
        subtitlesShortcut: 'S',
        exportShortcut: 'Ctrl+E',
      },
      status: {
        selectedItems: '{count} items selected',
        currentTool: 'Current tool: {tool}',
      },
      trackBar: {
        actualDuration: 'Actual',
        scriptNotOnTimeline: 'The script has not been laid on the timeline yet',
        dismissHint: 'Dismiss',
        tracks: 'Tracks',
        materials: 'Materials',
        duration: 'Duration',
        addTrack: 'Add Track',
        addVideoTrack: 'Add Video Track',
        addImageTrack: 'Add Image Track',
        addAudioTrack: 'Add Audio Track',
        addSubtitleTrack: 'Add Subtitle Track',
      },
              track: {
          videoTrack: 'Video Track',
          audioTrack: 'Audio Track',
          subtitleTrack: 'Subtitle Track',
          imageTrack: 'Image Track',
          mainVisual: 'Main Visual',
          visualTrack: 'Visual',
          narrationTrack: 'Narration',
          imageShort: 'Image',
          audioShort: 'Audio',
          subtitleShort: 'Subtitles',
          mute: 'Mute',
        unmute: 'Unmute',
        materialMissing: "Material deleted — this clip won't render",
        lock: 'Lock Track',
        unlock: 'Unlock Track',
        show: 'Show Track',
        hide: 'Hide Track',
        selectAll: 'Select All',
        selectAllEmptyHint: 'Track is empty.',
        editSubtitles: 'Edit Subtitles',
        editSubtitlesHint: 'Add subtitle items to this track to enable editing.',
        trackLocked: 'Track is locked',
        selected: 'Selected',
        removeTrack: 'Remove Track',
        removeTrackConfirm: 'This track has items. Are you sure you want to remove it? All items will be deleted.',
        removeTrackLast: 'Cannot remove the last track.',
        removeTrackLastOfGroup: 'Cannot remove the last {group}.',
        dropVideoHere: 'Drag video materials here',
        dropImageHere: 'Drag image materials here',
        dropAudioHere: 'Drag audio materials here',
        dropSubtitleHere: 'Drag subtitle materials here',
        dropToTrack: 'Drop to {trackName}',
        copyOf: '{name} (Copy)',
        noTracks: 'No tracks yet',
        noTracksDescription: 'Start creating your first track by adding video, audio, or subtitle materials',
        localTranscoding: 'Transcoding',
        localDownloading: 'Downloading',
        localDownloadFailed: 'Download failed · Retry',
        localWillStream: 'Will stream',
      },
      messages: {
        externalUpdateRejected: "An external change couldn't be applied. The timeline was left unchanged",
        splitTooCloseToEdge: 'Too close to the clip edge to split. Each part needs at least 0.1 s',
        incompatibleTrack: "This track can't hold this type of material",
        materialNotFound: 'This material is no longer in the library',
        noAudioItems: 'No audio items found, please add audio to the timeline first.',
        noSubtitleTrack: 'No subtitle track found, please add a subtitle track first.',
        subtitleExtractionFailed: 'Subtitle extraction failed, no subtitle content was generated.',
        subtitleExtractionSuccess: 'Subtitle extraction successful! {operation} {count} subtitle segments.',
        replaceSubtitlesTitle: 'Replace existing subtitles?',
        replaceSubtitlesBody: '{count} existing subtitles will be replaced by the transcription. Undo with Ctrl+Z',
        replaceSubtitlesConfirm: 'Replace',
        subtitleTrackLocked: 'The subtitle track is locked',
        editLockedByAgent: 'The agent is editing the timeline. You can edit again when it finishes',
        subtitleExtractionError: 'Subtitle extraction error: {error}',
        subtitlePrefix: 'Subtitle',
        operationGenerated: 'Generated',
        operationReplaced: 'Replaced',
        organizeMaterialsSuccess: 'All materials have been successfully aligned to the left',
        organizeMaterialsNoItems: 'Nothing to organize yet.',
        organizeMaterialsAlreadyTidy: 'Clips are already packed.',
        durationUnknownFallback: "Couldn't read this clip's length; it was added as 5 s",
        probingDuration: "Reading the clip's length…",
        featureComingSoon: 'This feature is coming soon',
        detachAudioNoAudio: 'This clip has no audio to detach',
        detachAudioUnavailable: 'Cannot detach audio from this clip',
        effectsRequireSelection: 'Select a clip on the timeline first to add effects. (Feature coming soon)',
        transitionsRequireSelection: 'Select two adjacent clips first to add a transition. (Feature coming soon)',
        exportJsonSuccess: 'Timeline data successfully exported to JSON file: {filename}',
        exportJsonError: 'Failed to export timeline data: {error}',
        exportInvalidTimelineState: 'Invalid timeline state data',
        exportInvalidMaterials: 'Invalid materials data',
        exportUnknownError: 'Unknown error',
        organizeMaterialsDescription: 'Organize track materials, remove gaps',
        importProjectSuccess: 'Project file imported successfully! Imported {trackCount} tracks and {materialCount} materials.',
        importProjectError: 'Project import failed: {error}',
        importProjectInvalidData: 'Imported data format is invalid',
        batchTranscriptionRequestFailed: 'Batch transcription request failed: {status}',
        batchTranscriptionFailed: 'Batch transcription failed: {error}',
        subtitleExtractionUnknownError: 'Unknown error',
        swapHint: 'Drop to swap',
      },
      transition: {
        badgeIn: 'Fade in {seconds}s',
        badgeOut: 'Fade out {seconds}s',
        clearIn: 'Remove fade-in',
        clearOut: 'Remove fade-out',
        clearAll: 'Remove fade-in and fade-out',
        lockedHint: 'Locked while the agent is editing',
      },
      cameraMotion: {
        title: 'Camera Motion',
        openPanel: 'Camera Motion',
        clipLabel: 'Clip: {name}',
        multiSelected: '{count} clips selected',
        applyToAllSelected: 'Apply to all selected',
        tab2d: '2D Motion',
        tab3d: '3D Motion',
        presetsLabel: 'Motion presets',
        stageTitle: 'Live preview',
        intensity: 'Intensity',
        intensityValue: '{value}x',
        easing: 'Easing',
        easingLinear: 'Linear',
        easingEaseIn: 'Ease In',
        easingEaseOut: 'Ease Out',
        easingEaseInOut: 'Ease In-Out',
        range: 'Range',
        rangeWholeClip: 'Whole clip',
        rangeCustom: 'Custom',
        startOffset: 'Start offset',
        windowDuration: 'Duration',
        seconds: 's',
        advanced: 'Advanced parameters',
        keyframeStart: 'Start',
        keyframeEnd: 'End',
        fieldScale: 'Scale',
        fieldX: 'Center X',
        fieldY: 'Center Y',
        fieldRoll: 'Roll',
        fieldRotateX: 'Tilt',
        fieldRotateY: 'Pan',
        fieldDolly: 'Dolly',
        reverse: 'Reverse',
        reverseAria: 'Reverse motion direction',
        apply: 'Apply',
        cancel: 'Cancel',
        reset: 'Reset',
        discardConfirm: 'Discard unapplied changes?',
        discardTitle: 'Discard camera motion changes?',
        discardAction: 'Discard',
        webglDegraded: '3D preview degraded (WebGL unavailable) - export is still full 3D',
        qualityHintCover: 'Wide 3D angle crops more of the frame; sharpness may drop.',
        qualityHintRoll: 'Roll crops the frame for the whole clip; sharpness may drop.',
        qualityHintClamped: 'Some values hit their limit at this intensity - the motion stops early.',
        disabledNoSelection: 'Select a clip first',
        disabledNotVisual: 'Only video and image clips can take a camera motion',
        disabledTrackLocked: 'Track is locked',
        badgeTitle: 'Camera motion: {preset}',
        // Shares the WHY with `webglDegraded` above but drops the attribution:
        // this badge also fires on run-time projection degrades, which have
        // nothing to do with WebGL (D29).
        degradedBadge: '3D camera motion degraded to a 2D preview - export is still full 3D',
        degradedBadgeDismiss: 'Dismiss',
        stageScrub: 'Motion progress',
        stageScrubValue: 'Motion progress {percent}%',
        stagePlay: 'Play preview loop',
        stagePause: 'Pause preview loop',
        keyframesLabel: 'Keyframes',
        keyframeStripHint: 'Add a keyframe at the playhead, drag a diamond to re-time it',
        keyframeItem: 'Keyframe {index} of {count}, at {percent}%',
        keyframeItemLocked: 'Keyframe {index} of {count}, at {percent}% (fixed)',
        keyframeAdd: 'Add a keyframe at the playhead',
        keyframeAddBlockedOutside: 'Move the playhead inside the motion window first',
        keyframeAddBlockedTooClose: 'There is already a keyframe here',
        keyframeAddBlockedLimit: 'A motion can hold at most {max} keyframes',
        keyframeRemove: 'Delete the selected keyframe',
        keyframeRemoveBlocked: 'The first and last keyframes cannot be deleted',
        segmentEasingAria: 'Easing from keyframe {index} to keyframe {next}',
        curveEasingNote: 'Each segment carries its own easing while a curve exists',
        windowBandLabel: 'Motion window',
        stageOverlayLabel:
          'Direct framing. Arrow keys move the framing, + and - zoom, [ and ] roll',
        stageOverlayHint: 'Drag to reframe · scroll to zoom · Shift+drag to roll',
        stageDragHint: 'Drag to reframe · scroll to zoom · Shift+drag to orbit / tilt',
        keyframeCounter: 'Keyframe {index} / {count}',
        keyframeEditing: 'Editing keyframe {index}',
        presets: {
          none: 'None',
          pushIn: 'Push In',
          pullOut: 'Pull Out',
          panLeft: 'Pan Left',
          panRight: 'Pan Right',
          panUp: 'Pan Up',
          panDown: 'Pan Down',
          zoomPanDiagonal: 'Zoom & Drift',
          rollSlight: 'Slight Roll',
          dollyIn3d: '3D Dolly In',
          dollyOut3d: '3D Dolly Out',
          orbitLeft: 'Orbit Left',
          orbitRight: 'Orbit Right',
          tiltDown: 'Tilt Down',
          tiltUp: 'Tilt Up',
          parallaxPush: 'Parallax Push',
          sway3d: '3D Sway',
          custom: 'Custom',
        },
      },
      subtitleEditModal: {
        styleSettings: 'Style',
        editingSingle: 'Editing one subtitle',
        editingAll: 'Editing all subtitles',
        applyToAll: 'Apply to all',
        presets: {
          default: 'Default',
          classic: 'Classic',
          modern: 'Modern',
          elegant: 'Elegant',
          tech: 'Tech',
        },
        fonts: {
          default: 'Default',
          serif: 'Serif',
          sansSerif: 'Sans serif',
          monospace: 'Monospace',
        },
        positions: {
          top: 'Top',
          upper34: 'Upper third',
          center: 'Center',
          lower34: 'Lower third',
          bottom: 'Bottom',
        },
        closeAriaLabel: 'Close',
        discardChangesTitle: 'Discard unsaved changes?',
        discardChangesBody: "Your subtitle changes won't be saved",
        discardChangesConfirm: 'Discard',
        noSubtitlesHint: 'Add subtitles to the timeline first',
        presetsHeading: 'Presets',
        presetSample: 'Sample',
        fontFamily: 'Font',
        fontSize: 'Font size: {size}px',
        fontColor: 'Font color',
        backgroundColor: 'Background',
        enableBackground: 'Show background',
        position: 'Position',
        stylePreview: 'Preview',
        stylePreviewSample: 'This is how subtitles will look',
        contentHeading: 'Subtitle text',
        contentHint: 'Select a subtitle to edit it',
        itemPreviewFallback: 'Subtitle preview',
        countSummary: '{count} subtitles',
        title: 'Edit Subtitles',
        subtitle: 'Edit subtitle text for each timeline segment',
        noSubtitles: 'No subtitles found in the subtitle track',
        subtitleText: 'Subtitle Text',
        startTime: 'Start Time',
        duration: 'Duration',
        save: 'Save Changes',
        cancel: 'Cancel',
        placeholder: 'Enter subtitle text...',
      },
      ruler: {
        zoomIn: 'Zoom In',
        zoomOut: 'Zoom Out',
        resetZoom: 'Reset Zoom',
        timelineTooltip: 'Timeline',
        playing: 'Playing',
        scrubAriaLabel: 'Timeline playhead scrubber',
        resetZoomAriaLabel: 'Reset zoom, current {percent}%',
      },
      sentenceSegment: {
        timeLabel: 'Time: ',
        durationUnit: 's',
        sentenceCount: '{count} sentences',
      },
      audioDisplay: {
        toggleTitle: 'Audio clips: show sentences (waveform by default)',
      },
      panelAriaLabel: 'Timeline',
    },
    videoSearchModal: {
      title: 'Search Online Videos',
      subtitle: 'Discover high-quality free video materials',
      searchPlaceholder: 'Enter search keywords, e.g.: nature landscape, business office, portraits...',
      orientationLabel: 'Orientation:',
      orientationMixed: 'Mixed',
      orientationLandscape: 'Landscape',
      orientationPortrait: 'Portrait',
      searchButton: 'Search',
      searching: 'Searching...',
      clickToPreview: 'Click video to preview',
      clickToPreviewDesc: 'Select a video from the left to view details',
      previewUnavailable: 'Preview unavailable',
      youtubeNetworkHint: 'Before searching, previewing or downloading, ensure your network can connect to YouTube. Some networks may require a working proxy.',
      preparingPreview: 'Preparing video preview…',
      retryPreview: 'Retry preview',
      previewErrors: { SIGN_IN_REQUIRED: 'YouTube requires sign-in or verification. Check your network connection.', RATE_LIMITED: 'YouTube is limiting requests. Try again later.', NETWORK_ERROR: 'Unable to load YouTube media. Check your network or proxy, then retry.', PREVIEW_LIMIT: 'Preview preparation exceeded its duration, size or time limit. Choose a shorter video.', UNSUPPORTED_MEDIA: 'Live, protected or inaccessible videos cannot be previewed.', MERGE_FAILED: 'Media preparation failed. Check FFmpeg, then retry.', MEDIA_RELOAD_REQUIRED: 'The media changed. Retry to reload the preview.' },
      previewUnavailableHint: 'This video cannot be previewed here. Check your network/proxy, or open it in your browser.',
      openInBrowser: 'Open in browser',
      selectedVideos: 'Selected Videos',
      noSelection: 'No selection',
      author: 'Author:',
      reselectButton: 'Reselect',
      confirmAddButton: 'Confirm Add',
      validationErrorTitle: 'Video duration insufficient',
      officialLibrary: 'Official Library',
      youtubeLibrary: 'YouTube Library',
      youtubeSearchPlaceholder: 'Search YouTube videos, e.g.: nature landscape, city night, timelapse...',
      durationLabel: 'Duration:',
      durationUnder1: 'Under 1 min',
      durationUnder3: 'Under 3 min',
      durationUnder5: 'Under 5 min',
      durationUnder10: 'Under 10 min',
      durationCustom: 'Custom',
      durationMinPlaceholder: 'Min seconds',
      durationMaxPlaceholder: 'Max seconds',
      seconds: 'sec',
      videoPreview: 'Video Preview',
      channel: 'Channel:',
      searchResults: 'Search Results',
      resultsInfo: 'Found {count} {libraryType} videos, {selected} selected',
      totalDuration: 'Total',
      pageInfo: 'Page {current} / {total}',
      searchingLibrary: 'Searching {libraryType} videos...',
      startSearchLibrary: 'Start searching {libraryType} videos',
      searchHint: 'Enter keywords and click search',
      added: 'Added',
      addToComposition: 'Add',
      prevPage: 'Previous',
      nextPage: 'Next',
      noPreview: 'No preview available',
      itemsUnit: 'items',
      noSelectionHint: 'Click "Add" button to select videos',
      validationErrorHint: 'Please select more videos or videos with longer duration.',
      views: 'views',
    },
    videoPlayerPanel: {
      aspectRatios: {
        landscapeStandard: 'Landscape (16:9)',
        portraitMobile: 'Portrait (9:16)',
        traditionalScreen: 'Traditional Screen (4:3)',
        square: 'Square (1:1)',
        ultrawide: 'Ultrawide (21:9)',
      },
      playback: {
        play: 'Play',
        pause: 'Pause',
        volumeBoostUnavailable: 'Volume above 100% is not audible in preview until this clip is downloaded; the export applies it.',
        materialsDownloading: 'Materials downloading, please wait ({ready}/{total} ready)',
        localMediaOverBudget: 'Preview media exceeds the memory budget; playback stability may be affected',
      },
      controls: {
        volume: 'Volume',
        fullscreen: 'Fullscreen',
        seekAriaLabel: 'Seek within video',
        previewVolumeAriaLabel: 'Preview Volume',
        mute: 'Mute',
        unmute: 'Unmute',
      },
      info: {
        title: 'Video Info',
        resolution: 'Resolution',
        format: 'Format',
        aspectRatio: 'Aspect Ratio',
        unknown: 'Unknown',
      },
      export: {
        exportVideo: 'Export Video',
        exporting: 'Exporting',
      },
             placeholders: {
         noMaterialsInTimeline: 'No video materials in timeline\nPlease add video materials to timeline before playing',
         clickPlayToPreview: 'Click play button to preview video',
         currentAspectRatioLabel: 'Current Aspect Ratio',
       },
      accessibility: {
        videoCompositionPanel: 'Video Composition Panel',
        selected: 'selected',
      },
      errorNoPlayableSource: 'Video source not playable. Please re-import the material or check the network.',
    },
    videoExportProgressModal: {
      title: 'Export Video',
      progressStages: {
        queued: 'Waiting for another export to finish',
        preparing: 'Preparing export...',
        processing: 'Processing video...',
        composing: 'Composing...',
        generating: 'Generating file...',
        almostDone: 'Almost done...',
        completed: 'Export completed',
      },
      timeElapsed: 'Time Elapsed',
      pleaseWait: 'Please wait, do not close this page during export',
      cancelExport: 'Cancel Export',
      exportSuccess: 'Export successful',
    },
    videoCoverModal: {
      title: 'Video Cover',
      button: 'Cover',
      templates: {
        title: 'Title',
        tutorial: 'Tutorial',
        click: 'Click-bait',
        minimal: 'Minimal',
      },
      source: {
        label: 'Source',
        frame: 'Frame',
        upload: 'Upload',
        frameDisabledHint: 'Add a video clip to your timeline to pick a frame',
        noFramesAvailable: 'No frames available — upload an image instead.',
      },
      scrubber: {
      },
      textTools: {
        font: 'Font',
        size: 'Size',
        color: 'Color',
        align: 'Align',
        bold: 'Bold',
        italic: 'Italic',
      },
      upload: {
        hint: 'PNG / JPG up to 10 MB',
        drop: 'Drop an image here',
      },
      actions: {
        cancel: 'Cancel',
        download: 'Download Cover',
      },
      errors: {
        extractFailed: 'Failed to extract frame',
        saveFailed: 'Failed to save cover',
        uploadFailed: 'Failed to upload background image',
        renderFailed: 'Failed to render cover',
      },
      a11y: {
      },
    },
    videoExport: {
      nothingVisibleToExport: "There's nothing visible to export. Add a video or an image first",
      missingMaterials: '{count} clips use deleted materials ({names}). Remove those clips before exporting',
      degradedTitle: 'Export finished, but some content is missing from the video:',
      degradedImageOverlay: 'Images not rendered: {names}',
      degradedSubtitles: "Subtitles couldn't be burned into the video",
      degradedAudioItem: 'Audio not mixed in: {names}',
      degradedEmbeddedAudio: 'Original video sound not mixed in: {names}',
      blackTailNotice: 'The last {seconds} s of the video have no picture and will be black',
      moreItems: 'and {count} more',
      exportCompletedButDownloadFailed: 'Video export completed but download failed. Please refresh the page and try again, or contact support.',
      exportTimeout: 'The export made no progress for 10 minutes and was stopped. Try again, or export a shorter timeline.',
      exportFailed: 'Video export failed',
      exportCancelled: 'Export cancelled',
      failedStageMediaResolution: '{count} clips use materials that are not on this computer: {names}. Re-import or download them first',
      failedStageNormalization: '{count} clips could not be processed: {names}. The files may be damaged or unsupported',
      failedStageCompose: 'Something went wrong while rendering the video. Try again',
      compositionWarningsTitle: 'Export finished, but some clips did not render their camera motion as previewed:',
      compositionWarningsTitleFailed: 'Some clips did not render their camera motion as previewed:',
      degradedTitleFailed: 'Some content is missing from the video:',
    },
    videoSearch: {
      enterKeyword: 'Please enter a search keyword',
      searchFailed: 'Search failed, please try again later',
      networkError: 'Search failed, please check your network connection',
      selectVideoFirst: 'Please select videos to add first',
      selectYoutubeVideoFirst: 'Please select YouTube videos to add first',
      videoDurationValidationFailed: 'Total video duration must exceed the voice segment duration. Please add more videos.',
    },
         scriptPanel: {
       tabsLabel: 'Script type',
       tabs: {
         narrationScript: 'Narration Script',
         aiVideoScript: 'AI Video Script',
       },
       header: {
         title: 'Copy / Script',
         generateScript: 'Generate Script',
         convertAllSpeech: 'Convert All Speech',
         progress: 'Progress',
         aiGenerate: 'AI Generate',
         generating: 'Generating...',
         selectStoryboardPack: 'Please select a storyboard pack to start',
       },
             actions: {
        convertSpeech: 'Convert Speech',
        searchOnlineVideos: 'Search Online Videos',
        completeConversionFirst: 'Please complete speech conversion first',
        previousVideo: 'Previous Video',
        nextVideo: 'Next Video',
        editSentence: 'Edit Sentence',
        deleteSentence: 'Delete Sentence',
        addSentence: 'Add Sentence',
        deleteSegment: 'Delete Segment',
        convertAllSpeech: 'Convert All Speech',
        convertAllSpeechDesc: 'Run TTS on every segment in order',
        aiStoryboard: 'AI Storyboard',
        aiMatchVideo: 'AI Match Video',
        aiMatching: 'AI Matching...',
        aiMatchNotConfigured: 'AI match not configured',
        noAvailableAnalyzedVideos: 'No available analyzed videos (may be used by other segments)',
      },
       progress: {
         conversionProgress: 'Conversion Progress',
         progressStatus: 'Progress: {completed}/{total}',
         completed: 'completed',
         failed: 'failed',
       },
       editing: {
         save: 'Save',
         cancel: 'Cancel',
         saveHint: 'Enter to save · Esc to cancel',
         cancelHint: 'Esc',
         editHint: 'Enter',
       },
       emptyState: {
         noScript: 'No script content',
         clickGenerate: 'Click "Generate Script" button to generate script based on left content',
         scriptWillAppear: 'Copy / Script will appear here',
       },
       narration: {
         label: 'Narration',
         editTooltip: 'Edit Narration',
       },
       video: {
         associatedVideos: 'Associated Videos',
         loadingFailed: 'Loading failed',
         browserNotSupported: 'Your browser does not support video playback.',
         seconds: 's',
         duration: 'Duration',
         loading: 'Loading...',
         checkNetwork: 'Check network connection or video URL',
         retry: 'Retry',
         multipleVideos: 'Multiple',
       },
       errors: {
         speechConversionFailed: 'Speech conversion failed',
         batchConversionComplete: 'Batch speech conversion complete! Successfully converted {success} segments',
         batchConversionPartial: 'Batch speech conversion complete! Success: {success}/{total} segments, Failed: {failed} segments',
         batchConversionFailed: 'Batch speech conversion failed! All {total} segments failed to convert',
         audioDownloadFailed: 'Audio download failed',
         videoDurationInsufficient: 'Video total duration ({videoDuration}s) needs to be greater than current audio duration ({audioDuration}s)',
         audioFileNotFound: 'No corresponding audio file found, please ensure speech conversion is completed',
         segmentTextEmpty: 'Segment text is empty',
         sentenceDeleteFailed: 'Failed to delete sentence',
         sentenceAddFailed: 'Failed to add sentence',
         speechConvertFailed: 'Speech conversion failed: {error}',
         subtitleRecognitionFailed: 'Subtitle recognition failed',
       },
       messages: {
         segmentDeleted: 'Segment "{title}" has been deleted',
         sentenceDeleted: 'Sentence deleted',
         sentenceAdded: 'Sentence added',
         speechConvertComplete: 'Speech conversion complete! Successfully converted {success}/{total} sentences, total duration {duration}s',
         confirmDeleteSegment: 'Are you sure you want to delete segment "{title}"? This action cannot be undone.',
         newSentencePlaceholder: 'Enter new sentence content...',
         confirmDelete: 'Delete',
         cancelDelete: 'Cancel',
         speechConvertDescription: 'Speech generated from Segment{index} "{title}" — {count} sentences converted and concatenated',
       },
       segments: {
         segmentPrefix: 'Segment {index}',
         speechSuffix: ' - Speech',
         subtitleSuffix: ' - Subtitle',
         generatedFrom: 'Speech recognition generated subtitle from "Segment {index}"',
         associatedVideo: 'Segment{index} - {videoName}',
       },
       voiceSelector: {
         selectVoice: 'Select Voice',
         voiceType: 'Voice Type',
         retryLoad: 'Retry',
         loadingVoices: 'Loading voices...',
         loadFailed: 'Failed to load voice types',
         noVoicesAvailable: 'No voices available',
         searchPlaceholder: 'Search voices…',
         genderAll: 'All',
         genderMale: 'Male',
         genderFemale: 'Female',
         noVoicesMatched: 'No voices matched',
         categories: {
           '通用场景': 'General Scenes',
           '趣味方言': 'Fun Dialects',
           '角色扮演': 'Role Playing',
           '播报解说': 'Broadcasting',
           '有声阅读': 'Audio Reading',
           '其他': 'Others'
         },
       },
       aiVideoScript: {
         addSegment: 'Add Scene',
         removeSegment: 'Remove Scene',
         scriptPlaceholder: 'Enter video script description for this scene...',
         characterImage: 'Character Image',
         sceneImage: 'Scene Image',
         selectImage: 'Select Image',
         removeImage: 'Remove',
         generateVideo: 'Generate AI Video',
         generating: 'Generating...',
         generationFailed: 'Generation Failed',
         retry: 'Retry',
         generatedVideo: 'Generated Video',
         emptyState: 'No AI video script segments',
         emptyHint: 'Click "Add Scene" button above to start creating',
         fromMaterials: 'From Materials',
         pasteUrl: 'Paste URL',
         segmentTitle: 'Scene {index}',
         cancel: 'Cancel',
         noImagesInMaterials: 'No images in materials',
         cancelGeneration: 'Cancel',
         aiGenerate: 'AI Generate',
         aiGenerating: 'Generating...',
          modeDescription: 'Description Mode',
          modeKeyframe: 'First/Last Frame',
          modeReference: 'Reference Image',
          firstFrameImage: 'First Frame',
          firstFrameRequired: '*Required',
          lastFrameImage: 'Last Frame',
          lastFrameOptional: '(Optional)',
          firstFrameMissing: 'Please upload a first frame image first',
          invalidImageUrl: 'Please enter a valid HTTP/HTTPS URL',
           referenceImage1: 'Reference Image 1',
           referenceImage2: 'Reference Image 2',
           referenceImage3: 'Reference Image 3',
           referenceImage4: 'Reference Image 4',
           referenceImageMissing: 'Please upload a reference image first',
         durationLabel: 'Duration:',
         expandScript: 'AI Expand',
         expandingScript: 'Expanding...',
         generateScript: 'AI Generate',
         autoTransition: 'Auto Transition',
         autoTransitionHint: 'Automatically use the last frames from previous video as the first frame',
         previousVideoNotGenerated: 'Please generate the previous scene video first',
         extractingFrame: 'Extracting frame...',
         autoTransitionMode: 'Auto Transition',
         modalTitle: 'AI Video Generation',
         modalSubtitle: 'Seedance \u00b7 ByteDance Ark Platform',
         promptLabel: 'Prompt',
         promptPlaceholder: 'Describe the video content you want to generate, e.g.: A cat playing in the sunlight, camera slowly moving...',
         durationSeconds: 'sec',
         aspectRatioLabel: 'Aspect Ratio',
         landscape: 'Landscape',
         portrait: 'Portrait',
         square: 'Square',
         advancedOptions: 'Advanced Options',
         fixedCamera: 'Fixed Camera',
         fixedCameraDesc: 'Lock camera position to reduce camera movement',
         addWatermark: 'Add Watermark',
         addWatermarkDesc: 'Add platform watermark on generated video',
         resolutionLabel: 'Resolution',
         startGenerate: 'Start Generating',
         sentenceAiVideoButton: 'AI Video',
         sentenceAiVideoGenerating: 'Generating…',
         sentenceAiVideoSucceeded: '\u2713 Generated',
         sentenceAiVideoFailed: 'Failed, retry',
         sentenceAiVideoModalSubtitle: 'Generate AI video for this sentence',
         sentenceAiVideoSuccessToast: 'AI video generated and linked to the sentence',
         sentenceAiVideoFailedToast: 'AI video generation failed: {reason}',
         sentenceAiVideoDurationHint: 'Sentence is {actual}s; nearest bucket is {bucket}s (split if >12s)',
         aiPromptButton: 'AI Prompt',
         aiPromptGenerating: 'Generating…',
         aiPromptRetry: 'Retry',
         aiPromptFailedToast: 'AI prompt generation failed: {reason}',
         videoScriptGenerating: 'Generating AI video script…',
         videoScriptFailed: 'AI video script generation failed',
         videoScriptRetry: 'Regenerate',
        },
     },
   videoEditing: {
     autoMix: {
       orphansIgnored: 'Ignored {count} materials from deleted or replaced script segments',
       videoShort: "Segments {list} don't have enough video to cover their voice-over",
       noMaterials: 'Add video, audio, or image materials before running auto-mix.',
       noScriptMaterials: 'Auto-mix needs audio and video generated from the text-script panel — run TTS and AI video matching first.',
       replaceConfirmTitle: 'Replace existing clips?',
       replaceConfirmBody: '{count} clips on Video 1 and Audio 1 will be replaced. Other tracks stay unchanged. Undo with Ctrl+Z',
       applied: 'Arranged {segments} segments',
       skippedNoAudio: 'Segments {list} have no voice-over yet and were skipped',
       skippedNoVideo: 'Segments {list} have no matched video and were skipped',
       duplicatesIgnored: 'Ignored {count} outdated material versions',
       trackLocked: 'Video 1 or Audio 1 is locked',
       noTargetTrack: 'Add a video track and an audio track before arranging automatically',
       confirm: 'Replace',
       cancel: 'Cancel',
     },
     clipCut: {
       processing: 'Cutting {count} clips…',
       done: 'Saved {count} clips to the library',
       partialFailed: "{failed} of {total} clips couldn't be cut and were removed",
       failed: "Couldn't cut the video: {message}",
       clipDescription: 'Clip cut from "{name}", {start} - {end}',
     },
     agentDock: {
       fabLabel: 'AI editing assistant',
       panelTitle: 'AI Editing Assistant',
       close: 'Close',
       minimize: 'Minimize assistant',
       busy: 'Agent running…',
     },
   },
   videoScript: {
     tab: {
       aiVideo: 'AI Video Script',
       normal: 'Normal Script',
     },
     chatToggle: {
       label: 'Include chat content',
       count: '{count} messages in current chat',
       empty: 'No chat content available',
     },
     customPrompt: {
       placeholder: 'Enter your generation requirements...',
       polish: 'Polish',
       polishing: 'Polishing...',
       undo: 'Undo',
     },
     generate: {
       aiVideo: 'Generate AI Video Script',
       normal: 'Generate Script',
     },
     validation: {
       empty: 'Please select at least one input source',
     },
   },
   documentPanel: {
     title: 'Documentation',
     creativeBrainstorming: 'Brainstorming',
     creativeBrainstormingAriaLabel: 'Start creative brainstorming',
     polishContent: 'Polish current document content with AI',
     polishContentAriaLabel: 'Polish document content',
     generateScript: 'Generate video script from current document',
     generatingScript: 'Generating script...',
     generateScriptAriaLabel: 'Generate script',
     placeholder: 'Start writing your video project documentation...',
   },
   contentPolishModal: {
     title: 'Smart Polish',
     subtitle: 'Let AI optimize your content and enhance expression effectiveness',
     close: 'Close',
     originalContent: 'Original Content',
     noContent: 'No content',
     selectPolishGoals: 'Select Polish Goals',
     selectedCount: 'Selected {count}',
     clear: 'Clear',
     loadingConfig: 'Loading configuration...',
     configLoadError: 'Configuration loading failed: {error}',
     startPolish: 'Start Polish ({count} goals)',
     polishing: 'Polishing...',
     selectGoals: 'Please select goals',
     polishResults: 'Polish Results',
     emptyStateTitle: 'Select polish goals, then click "Start Polish" to generate optimization suggestions',
     emptyStateSubtitle: 'Multiple selections supported, generating specialized polish plans for each goal',
     cancel: 'Cancel',
     confirmApply: 'Confirm Apply',
     selected: 'Selected',
     errors: {
       polishFailed: 'Polish failed: {error}',
       allPolishFailed: 'All polish attempts failed, please try again',
       intensityPolishFailed: 'Intensity {intensity} polish generation failed'
     },
     categoryNames: {
       platform: 'Platform Adaptation',
       engagement: 'Engagement',
       emotional: 'Emotional Resonance',
       conversion: 'Conversion Drive',
       narrative: 'Narrative Expression',
       targeting: 'Precise Targeting',
       viral: 'Viral Optimization',
       controversial: 'Controversial Topics',
       uniqueness: 'Differentiation',
       structure: 'Structure Optimization',
       emphasis: 'Key Emphasis',
       memorable: 'Memorable',
       credibility: 'Credibility',
       immersive: 'Immersive Experience',
       innovative: 'Innovative Thinking',
       psychological: 'Psychological Drive',
       motivation: 'Motivation Activation',
       practical: 'Practical Value',
       other: 'Other'
     },
     intensityLabels: {
       light: 'Light Polish',
       medium: 'Medium Polish',
       strong: 'Strong Polish',
       deep: 'Deep Polish',
       extreme: 'Extreme Polish'
     },
     polishGoals: {
       short_video: {
         name: 'Short Video Copy',
         description: 'Copy style suitable for short video platforms like TikTok and Kwai'
       },
       three_second_hook: {
         name: '3-Second Hook',
         description: 'Grab audience attention within 3 seconds at the beginning'
       },
       engage_comments: {
         name: 'Engage Comments',
         description: 'Guide user interaction and discussion'
       },
       reader_resonance: {
         name: 'Reader Resonance',
         description: 'Create strong emotional resonance with readers'
       },
       empathy: {
         name: 'Evoke Empathy',
         description: 'Touch readers\' emotions and create empathy'
       },
       call_to_action: {
         name: 'Call to Action',
         description: 'Guide readers to take specific actions'
       },
       storytelling: {
         name: 'Storytelling',
         description: 'Tell content in a narrative way'
       },
       pain_point: {
         name: 'Pain Point Entry',
         description: 'Directly address user pain points to attract attention'
       },
       viral_potential: {
         name: 'Viral Potential',
         description: 'Content that is easy to share and spread'
       },
       curiosity_gap: {
         name: 'Curiosity Gap',
         description: 'Create suspense and arouse curiosity'
       },
       fan_sb: {
         name: 'Deliberate Errors',
         description: 'Intentionally make minor errors to trigger user correction and comments'
       },
       provoke_debate: {
         name: 'Provoke Debate',
         description: 'Use professional techniques to create controversial viewpoints and stimulate discussion'
       },
       differentiation: {
         name: 'Differentiation',
         description: 'Adopt unique perspectives and innovative expressions to stand out'
       },
       echo_ending: {
         name: 'Echo Ending',
         description: 'Create coherence between ending and beginning to enhance integrity'
       },
       contrast_strong: {
         name: 'Strong Contrast',
         description: 'Highlight key points through striking contrasts'
       },
       golden_sentence: {
         name: 'Golden Sentences',
         description: 'Include classic sentences that are easy to quote'
       },
       data_support: {
         name: 'Data Support',
         description: 'Enhance persuasiveness with specific data'
       },
       authority_quote: {
         name: 'Authority Quote',
         description: 'Quote expert or celebrity opinions to increase credibility'
       },
       scenario_immersion: {
         name: 'Scenario Immersion',
         description: 'Let readers feel immersed and enhance experience'
       },
       reverse_thinking: {
         name: 'Reverse Thinking',
         description: 'Contrary to conventional thinking, create surprises'
       },
       anxiety_marketing: {
         name: 'Anxiety Marketing',
         description: 'Reasonably utilize anxiety psychology to drive action'
       },
       benefit_driven: {
         name: 'Benefit Driven',
         description: 'Clearly state the benefits readers can gain'
       },
       scarcity_urgency: {
         name: 'Scarcity & Urgency',
         description: 'Create sense of scarcity and urgency'
       },
       social_proof: {
         name: 'Social Proof',
         description: 'Use herd mentality to enhance persuasiveness'
       },
       emotional_trigger: {
         name: 'Emotional Trigger',
         description: 'Trigger strong emotional responses'
       },
       practical_tips: {
         name: 'Practical Tips',
         description: 'Provide specific and actionable methods and techniques'
       }
     },
     multiGoalDescription: 'Simultaneously meets {count} polish goals: {goals}',
     operationHint: '{count} polish goals selected, click to start polishing'
   },
    storyboardScriptTab: {
      selectStoryboardPack: 'Please select a storyboard pack to start',
      selectStoryboardPackHint: 'Select a generated storyboard pack from the dropdown below',
      generateSingleVideo: 'Generate Video',
      generateMultiple: 'Generate {count} Candidates',
      selectVideo: 'Select this video',
      candidates: 'Candidates',
      batchGenerateMultiple: 'Batch Multi-Generate',
      videoCount: 'Count',
      candidateGenerating: 'Generating',
      candidateSucceeded: 'Completed',
      candidateFailed: 'Failed',
      expandTitle: 'AI Expand Description',
      expandGoalPlaceholder: 'Enter expansion goal (optional)...',
      expandGoalHint: 'Leave empty for default expansion, or specify a direction such as: add more environmental details, emphasize character emotions, etc.',
      expandStart: 'Start Expand',
      expandCancel: 'Cancel',
      queued: 'Queued',
      queuedPosition: 'position',
      generationTimeout: 'Generation timed out',
      noPacks: 'No storyboard packs',
      selectPackPlaceholder: 'Select storyboard pack...',
      packInfoFrames: '{frames} frames',
      packInfoSeparator: ' - ',
      refreshPackList: 'Refresh storyboard pack list',
      segmentLabel: 'Segment #',
      describingTitle: 'Generating descriptions...',
      describeAllTitle: 'Generate AI descriptions for all storyboard frames',
      describing: 'Generating...',
      describeAll: 'Generate Descriptions',
      generatingInProgress: 'Videos are currently being generated',
      allVideosGenerated: 'All videos have been generated',
      batchGenerateAll: 'Batch generate all ungenerated videos',
      batchGenerate: 'Batch Generate',
      generateAllVideosFirst: 'Please generate all storyboard videos first',
      composing: 'Composing...',
      composeAllVideos: 'Compose all storyboard videos',
      composeVideo: 'Compose Video',
      loadingPack: 'Loading storyboard pack...',
      describingFrames: 'Generating descriptions for storyboard frames...',
      composeFailed: 'Composition failed: ',
      retry: 'Retry',
      addFrame: 'Add Frame',
      generatedStatus: 'Generated {completed}/{total} videos',
      estimatedDuration: 'Estimated total duration: {duration}s',
      confirmDelete: 'Confirm Delete',
      deleteConfirmMessage: 'Are you sure you want to delete this storyboard frame? Generated videos will not be removed from the materials panel.',
      cancel: 'Cancel',
      delete: 'Delete',
    },
    storyboardPreviewPanel: {
      title: 'Storyboard Preview',
      batchCount: 'Batches',
      batchCountValue: '{batches} × 2×2 ({totalCells} cells)',
      batchLabel: 'Batch {index} / {total}',
      aspectRatio: 'Aspect ratio',
      totalFrames: 'Total scenes',
      hint: 'Each batch is one 2×2 Seedream call, chained from the previous batch.',
      ariaLabel: '{aspectRatio} storyboard preview, {batches} chained 2×2 batches containing {frameCount} scenes',
    },
   welcomeGuide: {
     title: 'AI Video Editing Assistant',
     descriptionWithMaterials: 'Try the operations below, or type your instructions directly',
     descriptionWithoutMaterials: 'Click a suggestion to start, or type what you want to do',
     trimFirst: 'Trim the first 5 seconds of the first video',
     addMusic: 'Add upbeat background music',
     generateSubtitles: 'Generate subtitles for all clips',
     adjustVolume: 'Lower the volume of the second clip by 50%',
     searchNature: 'Search for nature landscape video clips',
     generateAiVideo: 'Generate a tech-style AI video',
     createScript: 'Create a product showcase video script',
     searchMusic: 'Search for upbeat background music',
   },
   scriptGenerationModal: {
      title: 'Script Generation Configuration',
      close: 'Close',
      languageLabel: 'Script Language',
      languageOptions: {
        chinese: {
          label: 'Chinese',
          description: 'Generate Chinese video script'
        },
        english: {
          label: 'English',
          description: 'Generate English video script'
        },
        mixed: {
          label: 'Mixed',
          description: 'Intelligently select language based on content'
        }
      },
      consistencyLabel: 'Original Content Consistency',
      consistencyOptions: {
        high: {
          label: 'High Consistency',
          description: 'Preserve original expression as much as possible'
        },
        moderate: {
          label: 'Moderate Modification',
          description: 'Moderate adjustment to suit video presentation'
        },
        low: {
          label: 'Significant Modification',
          description: 'Significantly optimize to enhance video effectiveness'
        }
      },
      segmentCountLabel: 'Number of Segments',
      segmentCountHint: 'Recommend choosing an appropriate number based on content length',
      customRequirementsLabel: 'Custom Requirements',
      customRequirementsOptional: '(Optional)',
      customRequirementsPlaceholder: 'Describe your special requirements for the script, such as: style, tone, emphasis...',
      charCount: '{current}/{max}',
      cancelButton: 'Cancel',
      generateButton: 'Generate'
    },
    creativeBrainstormingModal: {
      title: 'Creative Brainstorming Assistant',
      subtitle: 'Multi-expert collaboration, inspire creative ideas',
      close: 'Close',
      closeAriaLabel: 'Close modal',
      configPanel: {
        customCreativeTitle: 'Custom Ideas',
        customCreativeDescription: 'Enter your creative ideas as the basis for expert discussion',
        customCreativePlaceholder: 'Please enter your creative ideas, special requirements or desired direction...',
        startButton: 'Start Brainstorming',
        startButtonDiscussing: 'Discussion in Progress...',
        validationError: 'Please select at least one creation type and one creative expert'
      },
      categories: {
        creationType: {
          title: 'Creation Type',
          description: 'Select your video content type',
          options: {
            brandMarketing: { label: 'Brand Marketing', description: 'Enhance brand awareness and influence' },
            educationalTraining: { label: 'Educational Training', description: 'Knowledge transfer and skill training' },
            entertainmentContent: { label: 'Entertainment Content', description: 'Entertain audience, provide relaxing experience' },
            productShowcase: { label: 'Product Showcase', description: 'Display product features and advantages' },
            storytelling: { label: 'Storytelling', description: 'Convey values through stories' }
          }
        },
        creationDomain: {
          title: 'Creation Domain',
          description: 'Select your professional domain',
          options: {
            technologyDigital: { label: 'Technology & Digital', description: 'Cutting-edge technology and digital products' },
            lifestyle: { label: 'Lifestyle', description: 'Daily life and personal growth' },
            businessFinance: { label: 'Business & Finance', description: 'Business strategy and financial knowledge' },
            healthMedical: { label: 'Health & Medical', description: 'Health wellness and medical science' },
            artsCulture: { label: 'Arts & Culture', description: 'Artistic creation and cultural heritage' },
            travelFood: { label: 'Travel & Food', description: 'Travel experiences and food sharing' }
          }
        },
        creationGoal: {
          title: 'Creation Goal',
          description: 'Define your core objective',
          options: {
            brandAwareness: { label: 'Increase Brand Awareness', description: 'Increase brand exposure and recognition' },
            userEngagement: { label: 'Increase User Engagement', description: 'Improve interaction and user stickiness' },
            knowledgeEducation: { label: 'Educate and Spread Knowledge', description: 'Disseminate knowledge and skills' },
            salesPromotion: { label: 'Promote Product Sales', description: 'Drive conversion and sales growth' },
            audienceEntertainment: { label: 'Entertain Audience', description: 'Provide entertainment value and pleasant experience' }
          }
        },
        contentStrategy: {
          title: 'Content Strategy',
          description: 'Select your content strategy direction',
          options: {
            emotionalResonance: { label: 'Emotional Resonance', description: 'Touch audience through emotional connection' },
            dataDriven: { label: 'Data-Driven', description: 'Formulate strategies based on data analysis' },
            storyDriven: { label: 'Story-Driven', description: 'Convey core messages through stories' },
            interactiveEngagement: { label: 'Interactive Engagement', description: 'Encourage audience participation and interaction' },
            professionalAuthority: { label: 'Professional Authority', description: 'Establish professional image and authority' }
          }
        },
        creativeExperts: {
          title: 'Creative Experts',
          description: 'Select experts to participate in discussion',
          options: {
            creativeDirector: { label: 'Creative Director', description: 'Responsible for overall creative direction and execution' },
            marketingStrategist: { label: 'Marketing Strategist', description: 'Develop market promotion and communication strategy' },
            contentWriter: { label: 'Content Writer', description: 'Create copy content and story scripts' },
            visualDesigner: { label: 'Visual Designer', description: 'Design visual elements and interface interaction' },
            uxExpert: { label: 'UX Expert', description: 'Optimize user experience and interaction flow' }
          }
        }
      },
      experts: {
        creativeDirector: {
          name: 'Creative Lee',
          title: 'Creative Director',
          expertise: ['Creative Strategy', 'Brand Positioning', 'Visual Concept', 'Creative Execution'],
          personality: 'Full of imagination, good at thinking from different angles, focuses on creativity uniqueness and execution feasibility'
        },
        marketingStrategist: {
          name: 'Strategy Wang',
          title: 'Marketing Strategist',
          expertise: ['Market Analysis', 'User Insights', 'Communication Strategy', 'Effect Evaluation'],
          personality: 'Data-driven, good at analyzing market trends and user behavior, focuses on business value of strategy'
        },
        contentWriter: {
          name: 'Writer Zhang',
          title: 'Content Writer',
          expertise: ['Story Structure', 'Copywriting', 'Emotional Expression', 'Narrative Techniques'],
          personality: 'Literary talent, skilled at touching hearts with words, focuses on emotional resonance and communication power'
        },
        visualDesigner: {
          name: 'Visual Chen',
          title: 'Visual Designer',
          expertise: ['Visual Design', 'Color Matching', 'Interface Interaction', 'User Experience'],
          personality: 'Pursues balance of aesthetics and function, good at conveying information with visual language, focuses on design practicality'
        },
        uxExpert: {
          name: 'UX Liu',
          title: 'UX Expert',
          expertise: ['User Research', 'Interaction Design', 'Usability Testing', 'Experience Optimization'],
          personality: 'User-centered, good at discovering and solving user pain points, focuses on product usability and satisfaction'
        }
      },
      chatInterface: {
        title: 'Creative Discussion',
        roundLabel: 'Round {round}',
        discussingStatus: ' - Experts discussing...',
        summarizingStatus: ' - Summarizing...',
        exportButton: 'Export Content',
        emptyStateTitle: 'Waiting to Start Discussion',
        emptyStateSubtitle: 'After configuration is complete, experts will begin creative brainstorming',
        continueButton: 'Continue Discussion',
        summaryButton: 'Start Summary',
        userInputPlaceholder: 'Enter your thoughts or questions...',
        userInputPlaceholderDiscussing: 'Experts discussing, please wait...',
        userInputPlaceholderSummarizing: 'Summarizing, please wait...'
      }
    },
     defaultContent: {
       documentDefault: '# Video Editing Project\n\nStart editing your video project documentation here...\n\n## Notes\n- Add your project notes\n- Document your editing workflow\n- Track your progress\n\n## Resources\n- List your video assets\n- Note important timestamps\n- Reference materials',
       scriptSegments: {
         segment1: {
           title: 'Opening Introduction',
           sentences: [
             'Hello everyone, welcome to today\'s video tutorial.',
             'Today we will learn how to use this powerful video editing tool.',
             'This tool can help us quickly create professional-level video content.'
           ]
         },
         segment2: {
           title: 'Feature Demonstration',
           sentences: [
             'First, let\'s take a look at the basic layout of the interface.',
             'On the left is our project document editing area, where project-related information can be recorded.',
             'On the right is the video preview and script display area.',
             'This layout design allows us to handle documents and video content simultaneously.'
           ]
         },
         segment3: {
           title: 'Practical Operation',
           sentences: [
             'Now let\'s start with the practical operation demonstration.',
             'We can input project-related document content in the left editor.',
             'At the same time, the script panel on the right will display the corresponding text content.',
             'This design makes content creation more efficient and intuitive.',
             'Each script segment corresponds to a specific paragraph in the video.'
           ]
         }
       }
     },
    videoChatWindow: {
      inputPlaceholder: 'Enter message... (Shift+Enter for new line)',
      creativeBrainstormingTooltip: 'Creative Brainstorming',
      polishContentTooltip: 'Polish current document content with AI',
      generateScriptTooltip: 'Generate video script from current document',
      generateScriptTooltipGenerating: 'Generating script...',
      clearChatTooltip: 'Clear chat history',
      sendMessageTooltip: 'Send message',
      clearChatConfirm: 'Are you sure you want to clear all chat history? This action cannot be undone.',
      emptyStateTitle: 'Video Editing AI Assistant',
      emptyStateSubtitle: 'Start chatting with AI to get video editing suggestions, script optimization, and creative inspiration.',
      scriptOptimizationTitle: 'Script Optimization',
      scriptOptimizationDesc: 'Let AI help you improve your video script and creative direction',
      editingSuggestionsTitle: 'Editing Suggestions',
      editingSuggestionsDesc: 'Get professional video editing and material usage suggestions',
      startChatTitle: 'Start chatting with AI',
      startChatDesc: 'Enter your question or requirement, AI will help you',
      agentToggleLabel: 'Agent',
      agentInputPlaceholder: 'Tell the agent what to edit...',
      inputAriaLabel: 'Video editing chat input',
      agentWorkingPlaceholder: 'Agent is working...',
      agentUndoButton: 'Undo',
      agentUndoneLabel: 'Operations undone',
      agentOperations: 'operations',
      thinkingInProgress: 'Thinking...',
      thinkingComplete: 'Thought Process',
      aiAnalyzingLabel: 'AI Analyzing...',
      stopAgentTooltip: 'Stop the agent',
      stopButtonLabel: 'Stop',
      agentBusyThinking: 'Agent is thinking…',
      agentBusyTool: 'Agent is running {tool}…',
      agentBusyWorking: 'Agent is working…',
      agentToolCancelled: 'Cancelled',
      yoloToggleLabel: 'YOLO',
      yoloTitleOn: 'YOLO on: the agent decides everything and runs to the end',
      yoloTitleOff: 'YOLO off: the agent will ask you when a decision changes the result',
      yoloTitleNeedsAgent: 'Turn on Agent mode first',
      yoloTitleBusy: 'Cannot switch while running; stop or wait for this turn',
      yoloTitleLoading: 'Loading the YOLO preference…',
      yoloBadgeTitle: 'YOLO is on — switch it in the AI panel toolbar',
      yoloNotice: 'YOLO on: this turn runs end to end; you can stop it any time',
      yoloNoticeDismiss: 'Got it',
      yoloSaveFailed: 'Could not save the YOLO preference; it was reverted.',
      yoloAutoContinue: 'YOLO auto-continue',
    },
    aiChat: {
      welcomePage: {
        title: 'Start Conversation',
        subtitle: 'Create a new chat session to start an AI conversation. Ask questions, get help, or have a friendly chat.',
        creativeAssistantTitle: 'Creative Assistant',
        creativeAssistantDesc: 'Assist with writing, brainstorming, and creative projects',
        creativeAssistantPrompt: 'Help me brainstorm ideas for…',
        knowledgeAssistantTitle: 'Knowledge Assistant',
        knowledgeAssistantDesc: 'Ask questions and get detailed explanations on any topic',
        knowledgeAssistantPrompt: 'Explain in depth how… works',
      },
      emptyConversation: {
        title: 'Ready to Chat',
        subtitle: 'Send a message to start the conversation',
      },
      messagesLabel: 'messages',
      startFrom: 'Start from',
      replying: 'Replying...',
      clearChatTooltip: 'Clear chat history',
      sendMessageTooltip: 'Send message',
      aiReplying: 'AI is replying...',
      enterToSendHint: 'Press Enter to send, Shift + Enter for new line',
      conversationList: {
        heading: 'Conversations',
        newChat: 'New Chat',
        noConversations: 'No conversations yet',
        startNewChat: 'Start a new chat to begin',
        chatbot: 'Chatbot',
        aiAgent: 'AI Agent',
        messages: '{count} message(s)',
      },
      chatTypeModal: {
        title: 'New Chat',
        subtitle: 'Choose a chat type to begin',
        chatbotTab: 'Chatbot',
        workflowTab: 'Workflow',
        agentTab: 'Agent',
        basicChatbot: 'Basic Chatbot',
        chatbotDesc: 'Start a conversation with a basic AI chatbot. Perfect for quick questions and general discussions.',
        startChatbot: 'Start Chatbot Conversation',
        fastResponse: 'Fast Response',
        quickAnswers: 'Quick answers',
        naturalChat: 'Natural Chat',
        conversational: 'Conversational',
        easyToUse: 'Easy to Use',
        noSetupNeeded: 'No setup needed',
        loadingWorkflows: 'Loading workflows...',
        failedToLoadWorkflows: 'Failed to load workflows',
        retry: 'Retry',
        noWorkflows: 'No workflows available',
        createWorkflowFirst: 'Create a workflow in the Workflow task first, then start a new conversation',
        active: 'Active',
        nodes: 'nodes',
        aiAgentTitle: 'AI Agent',
        agentDesc: 'Intelligent agents with advanced capabilities. This feature is coming soon.',
        comingSoon: 'Coming Soon',
        taskPlanning: 'Task Planning',
        multiStepTasks: 'Multi-step tasks',
        webSearch: 'Web Search',
        realtimeInfo: 'Real-time info',
        codeExecution: 'Code Execution',
        runCodeSafely: 'Run code safely',
        cancel: 'Cancel',
        workflowsAvailable: '{count} workflow(s) available',
        workflowsAvailableWithEmpty: '{count} workflow(s) available · {empty} empty',
        emptyWorkflowHint: 'Add nodes to this workflow before using it',
        idLabel: 'ID',
        updatedAt: 'Updated {time}',
      },
    },
    videoProcessing: {
      tab: 'Cut Silence',
      buttons: {
        close: 'Close',
        next: 'Next',
        back: 'Back',
        done: 'Done',
        return: 'Return',
        minimize: 'Minimize',
        cancel: 'Cancel',
        retry: 'Retry',
        startProcessing: 'Start Processing',
        redetect: 'Re-detect',
        restored: 'Click to restore',
      },
      presets: {
        loose: 'Loose',
        standard: 'Standard',
        aggressive: 'Aggressive',
        custom: 'Custom',
      },
      selectVideo: {
        heading: 'Select Video',
        description: 'Select a video to process (max 30 minutes)',
        noVideos: 'No video materials',
        noVideosHint: 'Please upload video materials first',
        tooLong: 'Over 30 minutes',
      },
      params: {
        detectionPreset: 'Detection Preset',
        volumeThreshold: 'Volume Threshold: {value} dB',
        volumeThresholdHint: 'Below this value is considered silence',
        minSilenceDuration: 'Min Silence Duration: {value} ms',
        minSilenceHint: 'Short pauses below this value will be ignored',
        preservedGap: 'Preserved Gap: {value} ms',
        preservedGapHint: 'Transition gap preserved at the beginning and end of each silence segment',
      },
      stats: {
        originalDuration: 'Original Duration',
        newDuration: 'New Duration',
        removedSegments: 'Removed Segments',
        segments: 'segments',
        savedTime: 'Time Saved',
        saved: 'saved',
        estimatedNewDuration: 'Est. New Duration',
      },
      progress: {
        preparing: 'Preparing...',
        processing: 'Processing...',
        completed: 'Processing Complete',
        failed: 'Processing Failed',
        detecting: 'Detecting...',
        detectSilence: 'Detect Silence',
        networkError: 'Network Error',
        networkErrorMsg: 'Cannot connect to server, please check your network and retry',
        timeout: 'Processing Timeout',
        timeoutMsg: 'Waited over 30 minutes. The backend task may still be running. Please check the materials panel later.',
        estimatedRemaining: 'Est. Remaining',
      },
      errors: {
        detectionFailed: 'Detection failed ({status})',
        detectionFailedShort: 'Detection failed',
        detectionError: 'Failed to detect silence segments',
        processFailed: 'Process failed ({status})',
        processFailedShort: 'Process failed',
        submitFailed: 'Failed to submit processing request',
        unknownError: 'Unknown error',
        queryFailed: 'Query progress failed ({status})',
        queryFailedShort: 'Query progress failed',
      },
      segments: {
        empty: 'No silence segments detected',
        total: 'Total {count} segments',
        segmentsUnit: 'segments',
        selected: 'Selected {count}',
        canSave: 'Can save {time}s',
        selectAll: 'Select All',
        deselectAll: 'Deselect All',
        invertSelection: 'Invert',
        playContext: 'Play context before and after this segment',
      },
      waveform: {
        pause: 'Pause',
        play: 'Play',
        previewEffect: 'Preview overall effect (skip selected silence segments)',
        stopPreview: 'Stop Preview',
        preview: 'Preview Effect',
        zoomHint: 'Ctrl+Scroll to zoom, double-click to fit',
      },
      duration: {
        minutes: 'min',
        seconds: 'sec',
      },
      frameExtraction: {
        tab: 'Frame Extraction',
        selectVideoHeading: 'Select a video to extract frames from',
        selectVideoEmpty: 'No video materials available — upload one first',
        ingestProgress: 'Caching video for frame capture…',
        ingestFailed: 'Failed to cache video',
        ingestRetry: 'Retry',
        ingestCancel: 'Back',
        capture: 'Capture frame',
        previousFrame: 'Previous frame',
        nextFrame: 'Next frame',
        playPause: 'Play / pause',
        capturedListEmpty: 'No frames captured yet — scrub to a moment and click Capture.',
        capturedListTitle: 'Captured frames',
        capturedListCount: '{count} / {max}',
        removeFrame: 'Remove',
        capReached: 'Reached the {max}-frame cap. Remove some frames to capture more.',
        doneNoFrames: 'Capture at least one frame before saving.',
        done: 'Save as pack',
        saving: 'Saving…',
        saveSuccess: 'Frame pack created',
        saveFailed: 'Failed to save frame pack',
        payloadTooLarge: 'Total upload size exceeds the limit. Remove some frames or lower JPEG quality.',
        seekHint: 'Space: play/pause · ←/→: ±1 frame · C: capture',
        loadingDuration: 'Loading…',
      },
    },
    mediaPreview: {
      zoomOut: 'Zoom out (-)',
      zoomIn: 'Zoom in (+)',
      reset: 'Reset (0)',
      pause: 'Pause (Space)',
      play: 'Play (Space)',
      close: 'Close (ESC)',
      imageShortcuts: 'Shortcuts:',
      imageShortcutsZoom: '+/-',
      imageShortcutsReset: '0',
      imageShortcutsClose: 'ESC',
      imageMouseWheel: 'Scroll',
      imageMouseDrag: 'Drag',
      mediaShortcutsSpace: 'Space',
      mediaShortcutsClose: 'ESC',
      imageShortcutsLine1: 'Shortcuts: +/- zoom | 0 reset | ESC close',
      imageShortcutsLine2: 'Mouse: scroll zoom | drag to pan',
      mediaShortcutsLine: 'Shortcuts: Space play/pause | ESC close',
    },
    storyboardPack: {
      defaultTitle: 'Storyboard Pack',
      frames: 'frames',
      close: 'Close',
      originalImage: 'Original Storyboard Image',
      noFrames: 'No frame data yet',
      frame: 'Frame',
      position: 'Position',
      row: 'Row',
      column: 'Column',
      noDescription: 'No description generated',
      deletePack: 'Delete Pack',
      addToMaterials: 'Add All to Materials',
      useInScript: 'Use in Script',
      materials: 'Materials',
      prompt: 'Prompt',
      gridSizeLabel: 'Grid Size',
      frameCountLabel: 'Frames',
      gridWillGenerate: 'Will generate {rows}x{cols} = {total} frame grid',
      gridWillUse: 'Will generate {rows}x{cols} = {total} grid, using first {value} frames',
      partialBadge: 'Partial',
      partialBanner: 'Partial pack: {completed}/{total} frames generated ({batchesDone}/{batchesTotal} batches succeeded). Missing frames are not shown.',
      partialMissingScenes: 'Missing shots: {scenes}',
      partialErrorPrefix: 'Reason: ',
    },
    mobileWarning: {
      tablet: 'Tablet',
      mobile: 'Mobile',
      mobileDevice: 'Mobile Device',
      title: '{device} is not supported yet',
      description: 'For a better experience, please access this app on a computer.',
      useDesktop: 'Recommended: use a computer',
    },
    sceneCountInput: {
      label: 'Scene Count',
      placeholder: 'Enter scene count (1-16)',
      batchesHint:
        'Generates {count} scenes across {batches} chained 2×2 batches ({batchSize} scenes each).',
      maxScenesExceededTip: 'Maximum supported scene count is {max}.',
    },
    creativeBrainstorming: {
      inputPlaceholder: 'Enter your thoughts or questions...',
      sendHint: 'Press Enter to send, Shift+Enter for new line',
    },
    audioSearchModal: {
      title: 'Search Audio',
      searchPlaceholder: 'Enter audio search keywords, e.g.: ambient music, nature sounds...',
      searchButton: 'Search',
      searching: 'Searching...',
      audioTypeLabel: 'Audio Type:',
      audioTypeAll: 'All',
      audioTypeMusic: 'Music',
      audioTypeSoundEffect: 'Sound Effect',
      audioTypeSpeech: 'Speech',
      audioTypeAmbient: 'Ambient',
      audioTypeNature: 'Nature',
      sortByLabel: 'Sort By:',
      sortByScore: 'Relevance',
      sortByDownloads: 'Popularity (Downloads)',
      sortByRating: 'Rating',
      sortByDurationDesc: 'Duration (Long to Short)',
      sortByDurationAsc: 'Duration (Short to Long)',
      sortByCreatedDesc: 'Newest',
      sortByCreatedAsc: 'Oldest',
      durationFilterLabel: 'Duration Filter:',
      durationMinPlaceholder: 'Min (sec)',
      durationMaxPlaceholder: 'Max (sec)',
      durationTo: 'to',
      resultsTitle: 'Search Results',
      resultsCount: '({count} audios)',
      selectedCount: 'Selected: {count}',
      clearSelection: 'Clear Selection',
      noResults: 'No audio found',
      noResultsHint: 'Try different keywords or adjust filters',
      noQueryTitle: 'Enter keywords to search audio',
      noQueryHint: 'Search ambient sounds, sound effects, music and more',
      previewTitle: 'Audio Preview',
      descriptionLabel: 'Description',
      audioInfoLabel: 'Audio Info',
      durationLabel: 'Duration:',
      licenseLabel: 'License:',
      sizeLabel: 'Size:',
      formatLabel: 'Format:',
      channelsLabel: 'Channels',
      sampleRateLabel: 'Sample Rate:',
      tagsLabel: 'Tags',
      addingAudios: 'Adding {count} audios, please wait...',
      addedCount: '{count} audios selected',
      cancelButton: 'Cancel',
      addingButton: 'Adding...',
      addSelectedButton: 'Add Selected Audio ({count})',
    },
    imageSearchModal: {
      title: 'Search Images',
      searchPlaceholder: 'Enter search keywords, e.g.: landscape, portrait, architecture...',
      searchButton: 'Search',
      searching: 'Searching...',
      orientationLabel: 'Orientation:',
      orientationAll: 'All',
      orientationLandscape: 'Landscape',
      orientationPortrait: 'Portrait',
      orientationSquarish: 'Square',
      colorLabel: 'Color:',
      colorAll: 'All',
      colorBlackAndWhite: 'Black & White',
      colorBlack: 'Black',
      colorWhite: 'White',
      colorYellow: 'Yellow',
      colorOrange: 'Orange',
      colorRed: 'Red',
      colorPurple: 'Purple',
      colorMagenta: 'Magenta',
      colorGreen: 'Green',
      colorTeal: 'Teal',
      colorBlue: 'Blue',
      orderByLabel: 'Sort:',
      orderByRelevant: 'Relevance',
      orderByLatest: 'Latest',
      orderByPopular: 'Popular',
      selectedCount: '{count} images selected',
      clearSelection: 'Clear Selection',
      addingImages: 'Adding...',
      addSelectedButton: 'Add Selected Images ({count})',
      deselect: 'Deselect',
      select: 'Select',
      addToMaterials: 'Add to Materials',
      noDescription: 'No description',
      noResultsTitle: 'No search results',
      noResultsHint: 'Enter keywords to search images',
      imagePreview: 'Image Preview',
      prevPage: 'Previous',
      nextPage: 'Next',
      pageInfo: 'Page {current} of {total}',
    },
    aiImageModal: {
      title: 'AI Image Generation',
      subtitle: 'Seedream · ByteDance Ark Platform',
      tabBasic: 'Basic Generation',
      tabCharacter: 'Character Modeling',
      tabScene: 'Scene Modeling',
      tabStoryboard: 'Storyboard',
      cancelButton: 'Cancel',
      generatingButton: 'Generating...',
      generateButton: 'Start Generating',
    },
    basicGenerationTab: {
      promptLabel: 'Prompt',
      promptPlaceholder: 'Describe the image you want to generate... Select reference images from the right panel, or type @[image name] to reference',
      sizeLabel: 'Image Size',
      size1kSquare: '1:1 (1024×1024)',
      size2kSquare: '1:1 (2048×2048)',
      size169Landscape: '16:9 (1280×720)',
      size916Portrait: '9:16 (720×1280)',
      size169Wide: '16:9 (1024×576)',
      size916Wide: '9:16 (576×1024)',
      countLabel: 'Generation Count',
      countUnit: 'images',
      watermarkLabel: 'Add Watermark',
      watermarkDesc: 'Add platform watermark to generated images',
    },
    storyboardTab: {
      aspectRatioLabel: 'Aspect Ratio',
      aspectRatio11: '1:1 Square',
      aspectRatio169: '16:9 Landscape',
      aspectRatio916: '9:16 Portrait',
      aspectRatio43: '4:3 Landscape',
      aspectRatio34: '3:4 Portrait',
      promptLabel: 'Prompt',
      promptPlaceholder: 'Describe the storyboard content... Type @ to link reference images',
      settingsTitle: 'Storyboard Settings',
      settingsLocked: 'Locked',
      scriptPreviewLabel: 'Script Preview ({count} shots)',
      languageLabel: '{lang}',
      backToInput: '← Back to input',
      shotNumber: 'Shot {number}',
      shotPlaceholder: 'Shot {number} script...',
      emptyScript: 'Script is empty, please go back to regenerate',
      chatTitle: 'Chat with AI to modify script',
      chatYou: 'You:',
      chatAI: 'AI:',
      chatPlaceholder: 'e.g.: Change shot 3 to rainy night',
      chatSend: 'Send',
      confirmGenerate: 'Confirm & Generate Storyboard',
      scriptMinLengthHint: 'Please ensure all scripts have at least 5 characters',
      nextStepGenerate: 'Next: Generate Storyboard Script',
      generatingScript: 'Generating script...',
      scriptInfo: 'Will generate {count} shot scripts for confirmation, aspect ratio {ratio} (Language: {lang})',
      advancedOptions: 'Advanced Options',
      skipScript: 'Skip script, generate storyboard directly (legacy)',
      generatingFrames: 'Generating {count} storyboard frames...',
      generatingFramesDesc: 'AI is drawing and auto-cropping based on the script',
      croppedFrames: 'Cropped to {count} storyboard frames with script binding',
      gridLabel: 'Grid:',
      generateNew: 'Generate New Storyboard',
      retryButton: 'Retry',
      scriptGenerateFailed: 'Script generation failed',
      scriptReviseFailed: 'Script revision failed',
      scriptUpdated: 'Script updated ({count} shots).',
      backConfirm: 'Going back will clear the current script draft. Continue?',
      generateFailed: 'Storyboard generation failed, please retry',
      storyboardImageAlt: 'Storyboard frame',
      partialFramesNotice: 'Some batches failed: {completed}/{total} batches succeeded. The missing frames are not shown.',
      partialMissingScenes: 'Missing shots: {scenes}',
      emptyFramesNotice: 'No frames were generated. Please retry.',
    },
    gridSizeSelectorTab: {
      frameCountLabel: 'Storyboard Count',
      gridUnit: 'grid',
      custom: 'Custom',
      placeholder: 'Enter storyboard count (1-64)',
      willGenerate: 'Will generate {rows}x{cols} = {total} frame grid',
      willUse: 'Will generate {rows}x{cols} = {total} grid, using first {value} frames',
    },
    videoAnalysisModal: {
      title: 'AI Video Analysis Result',
      subtitle: 'Intelligent video content analysis',
      closeTooltip: 'Close',
      videoDuration: 'Video Duration',
      framesExtracted: 'Frames Extracted',
      processingTime: 'Processing Time',
      analysisTime: 'Analysis Time',
      frameAnalysisTitle: 'Frame-by-Frame Analysis',
      frameLabel: 'Frame {number}',
      timePoint: 'Time Point',
      summaryTitle: 'Analysis Summary',
      errorTitle: 'Analysis Failed',
      errorDefaultMessage: 'An error occurred during video analysis',
      closeButton: 'Close',
      loadingTitle: 'Loading Analysis Results',
      loadingDesc: 'Please wait...',
      videoLabel: 'Video:',
      secondsUnit: 's',
      framesUnit: 'frames',
    },
    videoScriptProgressModal: {
      titleWithVideo: 'Video Understanding Script Generation',
      titleWithoutVideo: 'Script Generation',
      stepPreparing: 'Preparing...',
      stepAnalyzing: 'Analyzing video content...',
      stepGenerating: 'Generating script...',
      stepProcessing: 'Processing...',
      descAnalyzing: 'Analyzing video ({analyzed}/{total})',
      descGeneratingWithVideo: 'Generating script based on video analysis',
      descGeneratingWithoutVideo: 'Generating script based on conversation',
      descPleaseWait: 'Please wait...',
      analyzingVideo: 'Analyzing: {name}',
      statCompleted: 'Completed',
      statProcessing: 'Processing',
      statFailed: 'Failed',
      errorTitle: 'Issues encountered during processing',
      cancelButton: 'Cancel',
    },
    videoCacheIndicator: {
      loading: 'Preloading...',
      loaded: 'Cached',
      error: 'Load Failed',
      notCached: 'Not Cached',
    },
    chatMessageBubble: {
      thinking: 'Thinking...',
      thoughtProcess: 'Thought Process',
      analyzingIntent: 'Analyzing Intent',
      normalChat: 'Normal Chat',
      copiedTitle: 'Copied!',
      copyMessageTitle: 'Copy Message',
      convertToScriptTitle: 'Convert to Video Script',
      generating: 'Generating',
      copied: 'Copied',
    },
    videoCut: {
      title: 'Cut Material',
      timelineControl: 'Timeline Control',
      selectRange: 'Select Range:',
      dragGreenStart: 'Drag the green control bar to adjust start time',
      dragRedEnd: 'Drag the red control bar to adjust end time',
      blueCurrentPos: 'The blue line indicates current playback position',
      setStart: 'Set Start',
      setEnd: 'Set End',
      createClip: 'Create Clip',
      preview: 'Preview:',
      selectToPreview: 'Select a clip to preview',
      clipList: 'Clip List',
      clip: 'Clip',
      clipCount: 'clips',
      exportClips: 'Save Clips Locally',
      noClips: 'No clips created yet',
      startBeforeEnd: 'Start time must be before end time',
      minDuration: 'Clip duration must be at least 0.5 seconds',
      clipCreated: 'Clip created: ',
      clipDeleted: 'Clip deleted',
      noClipsToExport: 'No clips to export',
      noMaterial: 'Original material not found',
      clipsExported: 'Saved ',
      exportUnavailable: 'Export function is not available',
      startTimeLabel: 'Start Time:',
      endTimeLabel: 'End Time:',
    },
    convertToScript: {
      title: 'Generate Script',
      subtitle: 'Convert conversation content to video script',
      parameterSettings: 'Parameter Settings',
      scriptLanguage: 'Script Language',
      chinese: 'Chinese',
      english: 'English',
      mixed: 'Mixed (Chinese & English)',
      segmentCount: 'Script Segment Count:',
      segments: 'segments',
      analysisDepth: 'Analysis Depth',
      basic: 'Basic',
      quickGen: 'Quick Generation',
      detailed: 'Detailed',
      balancedQuality: 'Balanced Quality',
      comprehensive: 'Comprehensive',
      deepAnalysis: 'Deep Analysis',
      additionalOptions: 'Additional Options',
      includeVisual: 'Include Visual Element Analysis',
      visualDesc: 'Analyze scenes, objects, people and other visual info in the video',
      includeAudio: 'Include Audio Analysis',
      audioDesc: 'Analyze speech, music, sound effects and other audio info in the video',
      videoUnderstanding: 'Video Understanding',
      enabledDesc: 'Video understanding enabled. Selected videos will be automatically analyzed to generate scripts.',
      disabledDesc: 'Video understanding is off. Scripts will be generated from conversation content only.',
      analysisMode: 'Analysis Mode',
      quickAnalysis: 'Quick Analysis',
      coverOnly: 'Cover Only',
      proAnalysis: 'Professional Analysis',
      multiFrame: 'Multi-frame Deep Analysis',
      selectVideoDesc: 'Select video materials to participate in script generation',
      videoStatsPrefix: 'Total ',
      videoStatsTotal: ' videos, ',
      videoStatsAnalyzed: ' analyzed, ',
      videoStatsPending: ' pending',
      selectedUnanalyzedPrefix: '',
      selectedUnanalyzed: ' unanalyzed videos selected — will be analyzed during generation',
      noVideos: 'No video materials available',
      pleaseUpload: 'Please upload or search for video materials first',
      selectedCountPrefix: 'Selected ',
      selectedCount: ' videos',
      selectAll: 'Select All',
      deselectAll: 'Deselect All',
      analyzed: 'Analyzed',
      pending: 'Pending',
      unknownDuration: 'Unknown duration',
      chatPreview: 'Chat Content Preview:',
      footerWithVideo: 'Will use {count} videos to generate script',
      footerWithAnalysis: ' ({count} need analysis first)',
      footerNoVideo: 'Will generate script from conversation content',
      generating: 'Generating...',
      startGenerate: 'Start Generating',
    },
    notFound: {
      title: 'Page not found',
      description: "The page you're looking for doesn't exist or has been moved.",
      goHome: 'Back to home',
      goBack: 'Go back',
    },
    setupGuide: {
      title: 'Welcome to Ecliptrix',
      description: 'AI features need a model API credential before they can run. Browsing and editing your materials works right away — configure a model whenever you are ready.',
      stepProviderTitle: 'Add a model provider',
      stepProviderDesc: 'Enter the API URL and key of your AI provider',
      stepTestTitle: 'Test the connection',
      stepTestDesc: 'Verify the key works with one click',
      stepAssignTitle: 'Assign it to features',
      stepAssignDesc: 'Pick models for chat, mixed editing and vision',
      goToSettings: 'Go to Settings',
      later: 'Maybe later',
      settingsAttentionHint: 'Model credentials need configuration',
    },
    setupWizard: {
      title: 'Let\'s connect your AI',
      subtitle: 'Ecliptrix needs your own API keys to power chat, mixed editing, voice-over, subtitles and material libraries.',
      privacyNote: 'Keys are stored on this computer only.',
      duration: 'Models take about 2 minutes; everything else is optional and can be added any time in Settings.',
      stepOverview: 'Overview',
      stepProvider: 'Connect a provider',
      stepModels: 'Choose models',
      stepSearch: 'Web search',
      stepDone: 'All set',
      stepVoice: 'Voice & subtitles',
      stepGeneration: 'AI image & video',
      stepMedia: 'Material libraries',
      stepSource: 'Choose a source',
      stepRouter: 'Connect SkillRouter',
      stepRouterModels: 'Relay models',
      stepManualOnly: 'Set up by hand',
      sourceStep: {
        title: 'Where should your AI come from?',
        desc: 'Pick one source for chat, voice-over, images, video and material libraries. Switching never deletes what you set up on the other side.',
        saveFailed: 'Could not save your choice. Please try again.',
      },
      routerStep: {
        name: 'AI relay (SkillRouter)',
        title: 'Connect the AI relay',
        desc: 'One SkillRouter key covers chat, voice-over, images, video and the three material libraries.',
        continueConnected: 'Continue with the saved key',
        needsKey: 'Verify the key to continue, or save it now and verify it later.',
      },
      routerModelsStep: {
        title: 'Choose relay models',
        desc: 'Every slot is pre-filled with a recommended model. Change any of them, or keep the defaults.',
      },
      manualOnlyStep: {
        title: 'Still set up by hand',
        desc: 'The relay does not provide web search, subtitle recognition or voice cloning. Add your own keys, or skip them and come back in Settings.',
        skipAll: 'Skip these',
        notRouterNote: 'Not offered by the relay',
      },
      routedByRouter: {
        unavailableDesc: 'The relay has this switched off for your account.',
        useOwn: 'Use my own setup for this',
        useOwnBusy: 'Switching…',
        useOwnFailed: 'Could not switch. Please try again.',
      },
      group: {
        models: { title: 'AI models', desc: 'Chat, mixed editing and visual review.' },
        voice: { title: 'Voice & subtitles', desc: 'Credentials for voice-over, subtitle recognition and voice cloning.' },
        generation: { title: 'AI image & video', desc: 'One Volcano Ark key powers Seedream images and Seedance video.' },
        media: { title: 'Material libraries', desc: 'Stock video, photos and sound effects to use in your edits.' },
        search: { title: 'Online lookup', desc: 'Lets the assistant look things up online.' },
      },
      stepCounter: 'Step {current} of {total}',
      start: 'Get started',
      resume: 'Continue setup',
      later: 'Maybe later',
      back: 'Back',
      backToKey: 'Edit key',
      next: 'Continue',
      saveContinue: 'Save and continue',
      verifyContinue: 'Verify and continue',
      verifying: 'Verifying…',
      saving: 'Saving…',
      savingChat: 'Checking the chat model…',
      saveTest: 'Save and test',
      testing: 'Testing…',
      saveAnyway: 'Save and continue anyway',
      skipSearch: 'Skip web search',
      skipVerify: 'Skip check, enter a model manually',
      retry: 'Retry',
      finish: 'Start creating',
      finishPartial: 'Enter the app',
      finishPartialNote: '{count} left to set up. You can finish them any time in Settings.',
      doneTitle: 'You\'re ready',
      donePartialTitle: 'Almost there',
      doneDesc: 'Everything below is configured. Adjust it any time in Settings.',
      openSettings: 'Open Settings',
      rerun: 'Re-run setup wizard',
      rerunDesc: 'Walk through model, voice, AI generation, material library and search setup again.',
      needsSetup: 'Needs setup',
      discardPrompt: 'You have unsaved input. Close and discard it?',
      keepEditing: 'Keep editing',
      discard: 'Discard',
      showKey: 'Show',
      hideKey: 'Hide',
      providerTitle: 'Connect a model provider',
      providerDesc: 'Pick the service you have an API key for.',
      savedProviders: 'Saved on this computer',
      regionDomestic: 'China',
      regionInternational: 'International',
      customProvider: 'Custom (OpenAI-compatible)',
      usingSaved: 'Using “{name}”. Its key is already saved on this computer.',
      apiKey: 'API key',
      apiKeyPlaceholder: 'Paste your API key',
      keyKept: 'Already saved. Leave blank to keep it.',
      apiUrl: 'API address',
      providerName: 'Display name',
      advanced: 'Advanced',
      modelsTitle: 'Choose a model',
      modelsDesc: 'One model can cover several features. Features that are already set up stay as they are.',
      mainModel: 'Model',
      manualModel: 'e.g. deepseek-chat',
      useSameForAll: 'Use this model for',
      visionHint: 'Needs a model that accepts images.',
      visionLikely: 'This model may accept images.',
      searchTitle: 'Add web search',
      searchDesc: 'Lets the assistant look things up online. This is optional.',
      searchKeys: 'Tavily API keys',
      searchKeysHint: 'One per line, up to {max}.',
      getKey: 'Get a Tavily key',
      cap: {
        chat: { name: 'Chat & agent', desc: 'Talk to the editing assistant' },
        fast: { name: 'Quick model', desc: 'Translation and short helper tasks' },
        video_cut: { name: 'AI mixed editing', desc: 'Cut and arrange clips automatically' },
        vision: { name: 'Visual review', desc: 'Look at frames and images' },
        research: { name: 'Research', desc: 'Gather and summarise sources' },
        web_search: { name: 'Web search', desc: 'Search the web for material' },
        tts: { name: 'Voice-over (TTS)', desc: 'Turn narration into speech' },
        asr: { name: 'Subtitle recognition', desc: 'Generate subtitles from speech' },
        voice_clone: { name: 'Voice cloning', desc: 'Clone a voice for narration' },
        ai_image: { name: 'AI images', desc: 'Generate images with Seedream' },
        ai_video: { name: 'AI video', desc: 'Generate clips with Seedance' },
        video_library: { name: 'Video library', desc: 'Search Pexels for stock footage' },
        image_library: { name: 'Image library', desc: 'Search Unsplash for photos' },
        audio_library: { name: 'Sound library', desc: 'Search Freesound for effects' },
      },
      state: {
        ready: 'Configured',
        inherited: 'Uses chat model',
        missing: 'Needs setup',
        invalid: 'Incomplete',
        indeterminate: 'Can\'t tell',
        unavailable: 'Unavailable',
        readyRouter: 'Ready · via SkillRouter',
        optedOut: 'Not using',
      },
      source: {
        router: 'via SkillRouter',
        database: 'Settings',
        environment: 'Environment',
        inherited: 'Inherited',
      },
      err: {
        keyRequired: 'Enter your API key to continue.',
        keyPlaceholder: 'That looks like a template placeholder, not a real key.',
        keyInvalid: 'The key is invalid or lacks permission. Check it and try again.',
        unreachable: 'Can\'t reach the provider. Check your network or the API address.',
        noModelList: 'This provider doesn\'t list its models. Type the model name instead.',
        chatFailed: 'The chat model couldn\'t be reached, so nothing else was saved.',
        slotFailed: 'Couldn\'t save:',
        searchUnreachable: 'Saved, but the connection test failed.',
        tooManyKeys: 'Up to {max} keys are supported.',
        generic: 'Something went wrong.',
      },
    },
    skillrouter: {
      title: 'AI source',
      description: 'Choose where AI capabilities come from: the AI relay with a single key, or your own provider settings per capability. Both configurations are kept.',
      sidebarDesc: 'Relay or your own providers',
      sourceBadge: 'Relay',
      chooser: {
        label: 'AI source',
        recommended: 'Recommended',
        hint: 'You can switch any time in Settings → AI source. Both configurations are kept.',
        router: {
          title: 'AI relay',
          desc: 'One key for chat, voice, image, video and media libraries.',
          points: ['Ready in 2 minutes', 'No separate sign-ups'],
        },
        manual: {
          title: 'Manual setup',
          desc: "Enter each provider's key yourself and stay in full control.",
          points: ['Any provider you like'],
        },
      },
      connect: {
        title: 'Connect the AI relay',
        noAccount: 'No account yet? Sign up at the relay, then create a key under "My keys".',
        register: 'Sign up at skillrouter.net',
        registerHint: 'Opens in your system browser.',
        keyLabel: 'API key',
        keyPlaceholder: 'ar-…',
        keyHint: 'It is verified automatically after you paste it. Verifying uses no quota.',
        prefixHint: 'This does not look like a relay key (they usually start with ar-). You can still verify it.',
        savedKey: 'Saved key:',
        advanced: 'Advanced: custom relay address',
        baseUrlLabel: 'Relay address',
        baseUrlHint: 'Default https://www.skillrouter.net. http://localhost is allowed for local debugging only.',
        verify: 'Verify',
        verifySaved: 'Verify saved key',
        verifying: 'Verifying…',
        saveAndUse: 'Save and use the relay',
        saving: 'Saving…',
        saveLater: 'Save now, verify later',
        coverageTitle: 'The relay will provide',
        privacy: 'With the relay, your prompts and media requests are forwarded through skillrouter.net. The key stays in the local backend and never appears in the interface or logs.',
        result: {
          ok: 'Connected · {ms} ms',
          stillManual: 'Still manual:',
          invalid_credentials: { title: 'Key is invalid or revoked', hint: 'Check "My keys" at the relay, or create a new one.' },
          unreachable: { title: 'Cannot reach the relay', hint: 'Check your network and the relay address, then try again.' },
          upstream_error: { title: 'The relay is temporarily unavailable', hint: 'It answered with an error. Try again later, or save now and verify later.' },
          unverifiable: { title: 'Could not verify right now', hint: 'No clear answer this time. Try again, or save now and verify later.' },
        },
      },
      coverage: {
        sourceLabel: 'source',
        source: { router: 'Relay', manual: 'My own' },
        viaRouter: 'Provided by the relay',
        usingOwn: 'Using your own configuration',
        unavailable: 'Not enabled at the relay',
        manualOnlyNote: 'Not offered by the relay; configure it manually',
      },
      quota: {
        label: "Today's quota",
        remaining: '{remaining} / {limit} {unit} left',
        resetsAt: 'resets {time}',
        resetHint: 'Quota resets at 00:00 UTC; the time shown is converted to your local time.',
        low: 'Quota almost used up',
        exhausted: "Today's quota is used up",
      },
      slots: {
        hint: 'Each slot is pre-filled with the recommended model. You can pick another.',
        staleAt: 'Showing a cached list · updated {time}',
        refresh: 'Refresh model list',
        choose: 'Choose a model',
        recommended: 'Recommended',
        test: 'Test',
        testing: 'Testing…',
        testOk: 'Working · {ms} ms · {model}',
        testFailed: 'Test failed:',
        loadFailed: 'Could not load the model list',
        loadFailedHint: 'Check your network and try again.',
        emptyTitle: 'The relay has no models available',
        emptyHint: 'Ask the relay operator, or switch chat to your own configuration.',
        retry: 'Retry',
        chatOnly: 'text slots only',
        visionIncompatible: 'This model is not compatible with the vision slot. Pick another one.',
      },
      notice: { routed: 'Currently provided by the AI relay', useOwn: 'Use my own configuration', switching: 'Switching…' },
      panel: {
        loadFailed: 'Could not read the AI source settings',
        retry: 'Retry',
        connectionTitle: 'Relay connection',
        keyLabel: 'Key',
        state: { connected: 'Connected', unverified: 'Not verified', invalid: 'Key invalid', unreachable: 'Unreachable' },
        checkedAt: 'Verified {time}',
        checkedAtStale: 'Last verified {hours} h ago · checking again',
        reverify: 'Verify again',
        verifying: 'Verifying…',
        replaceKey: 'Replace key',
        clearKey: 'Clear key',
        openConsole: 'Open relay console',
        clearConfirmTitle: 'Clear the relay key?',
        clearConfirmBody: 'The app returns to manual setup and every capability uses your own provider configuration (your manual settings are not touched).',
        clearConfirmAction: 'Clear and use manual',
        keyCleared: 'Key cleared. Back to manual setup.',
        keyReplaced: 'Relay key updated',
        switchedToRouter: 'Switched to the relay. Your manual settings are kept.',
        switchedToManual: 'Switched to manual setup. Your relay settings are kept.',
        coverageTitle: 'Coverage',
        coverageDesc: 'Choose per capability whether the relay or your own configuration provides it. Web search, subtitle recognition and voice cloning are not offered by the relay.',
        slotsTitle: 'Chat models',
        slotsDesc: 'The relay model used by each of the five chat slots.',
      },
    },
    routerErrors: {
      credential_not_configured: { title: 'No relay key yet', hint: 'Connect the relay in Settings → AI source, or switch this capability to your own configuration.' },
      router_key_required: { title: 'A key is required', hint: 'Enter and save a key before turning the relay on.' },
      router_key_invalid: { title: 'Key is invalid or revoked', hint: 'Check "My keys" at the relay and enter the key again.' },
      router_capability_denied: { title: 'This account cannot use that capability', hint: 'Ask the relay operator to enable it, or switch the capability to your own configuration.' },
      router_capability_unavailable: { title: 'The relay has not enabled that capability', hint: 'Try again later, or switch the capability to your own configuration.' },
      router_quota_exceeded: { title: "Today's quota is used up", hint: 'The quota resets at {time}.', hintFallback: 'The quota comes back after it resets.' },
      router_busy: { title: 'The relay is busy', hint: 'Try again in about {seconds} seconds.', hintFallback: 'Please try again shortly.' },
      content_rejected: { title: 'Content was rejected', hint: 'The prompt did not pass review. Edit it and try again.' },
      router_invalid_request: { title: 'The request was not accepted', hint: 'Adjust it according to the reason below and try again.' },
      router_upstream_error: { title: "The relay's upstream is temporarily unavailable", hint: 'This is usually temporary. Try again later.' },
      router_unreachable: { title: 'Cannot reach the relay', hint: 'Check your network connection and the relay address.' },
      router_models_unavailable: { title: 'The relay has no models available', hint: 'Ask the relay operator, or switch to manual setup.' },
      generation_submission_unknown: { title: 'Submission result unknown', hint: 'The job may have been accepted. Check your usage at the relay first and do not submit it again.' },
      invalid_base_url: { title: 'Invalid relay address', hint: 'Use an https address (http://localhost for local debugging) without credentials, query or fragment.' },
      credential_malformed: { title: 'Key format is not valid', hint: 'A key has 8–256 characters and no whitespace.' },
      unknown_capability: { title: 'Unknown capability', hint: 'The relay cannot provide this capability. Refresh the page and try again.' },
      unknown_slot: { title: 'Unknown model slot', hint: 'Refresh the page and try again.' },
      unknown: { title: 'Something went wrong', hint: 'Please try again later.' },
    },
    integrations: {
      volcano_tts: {
        name: 'Speech synthesis',
        desc: 'Volcano Engine · turns narration into voice-over',
        pitfall: 'Use the API Key from the new Doubao Speech console, not an APP ID or Access Token. The resource ID decides which voices work: 2.0 voices need seed-tts-2.0, 1.0 voices need seed-tts-1.0. A wrong choice makes synthesis fail.',
      },
      volcano_asr: {
        name: 'Subtitle recognition',
        desc: 'Volcano Engine · generates subtitles from speech',
        pitfall: 'Subtitle recognition uses a different app: the “streaming speech recognition” app, with its own APP ID and Access Token. They are not the speech-synthesis API Key, and an APP ID’s synthesis and recognition permissions are separate. Nothing is borrowed from the voice-over card.',
      },
      volcano_voice_clone: {
        name: 'Voice cloning',
        desc: 'Volcano Engine · clone your own voice',
        pitfall: 'Besides these credentials you must buy a speaker_id (a voice slot) in the console; it is not part of the key. This service can’t be checked for free, so it is only verified the first time you train a voice.',
      },
      ark_image: {
        name: 'AI image generation (Seedream)',
        desc: 'Volcano Ark · images, storyboards and covers',
        pitfall: 'This key is only used for images, storyboard images and AI covers. Your existing image configuration is preserved; configure video separately. Enable Seedream under “Activation management”. Saving does not generate a billed image.',
      },
      ark_video: {
        name: 'AI video generation (Seedance)',
        desc: 'Volcano Ark · an independent key and default video model',
        pitfall: 'Enter a separate video credential and select the default model. Enable that model under “Activation management”. The free check only verifies task-list authentication; model access and real video generation are verified when you generate a video.',
      },
      pexels: {
        name: 'Pexels video library',
        desc: 'Search free stock video',
        pitfall: 'The free tier is rate-limited. You can add up to 5 keys and the app rotates between them.',
      },
      unsplash: {
        name: 'Unsplash image library',
        desc: 'Search free, high-quality photos',
        pitfall: 'Use the application’s Access Key, not the Secret Key. Free demo apps are rate-limited; up to 5 keys rotate.',
      },
      freesound: {
        name: 'Freesound sound library',
        desc: 'Search and preview free sound effects',
        pitfall: 'Free to apply for. The app only searches and previews sounds; downloading original-quality audio would need OAuth, which isn’t used.',
      },
      field: {
        apiKey: 'API Key',
        appId: 'APP ID',
        accessToken: 'Access Token',
        accessKey: 'Access Key',
        appKey: 'App Key',
        resourceId: 'Resource ID',
        ttsResourceId: 'Synthesis resource ID',
        apiKeys: 'API Keys',
        accessKeys: 'Access Keys',
        defaultModel: 'Default video model',
        customModel: 'Custom video model / endpoint ID',
        customProfile: 'Custom model capabilities',
      },
      choice: {
        'seed-tts-2.0': '2.0 voices · billed per character (recommended)',
        'seed-tts-1.0': '1.0 voices · billed per character',
        'seed-tts-1.0-concurr': '1.0 voices · billed by concurrency',
        'volc.bigasr.sauc.duration': 'Recognition 1.0 · hourly (default)',
        'volc.bigasr.sauc.concurrent': 'Recognition 1.0 · concurrency',
        'volc.seedasr.sauc.duration': 'Recognition 2.0 · hourly',
        'volc.seedasr.sauc.concurrent': 'Recognition 2.0 · concurrency',
        'seed-icl-1.0': 'Voice cloning 1.0 (default)',
        'seed-icl-1.0-concurr': 'Voice cloning 1.0 · concurrency',
        'doubao-seedance-2-0-260128': 'Seedance 2.0 (default)',
        'doubao-seedance-2-0-fast-260128': 'Seedance 2.0 Fast',
        'doubao-seedance-2-0-mini-260615': 'Seedance 2.0 Mini',
        custom: 'Custom model / endpoint',
        text_only: 'Text to video only',
        first_frame: 'Text or one first frame',
        seedance_2: 'Seedance 2: text, first / last frames, reference images',
      },
      warning: {
        legacy_image_environment: 'Image generation uses the legacy ARK_API_KEY environment setting. Video requires its own credential.',
        invalid_model_configuration: 'The video model configuration is invalid. Check the model and custom endpoint fields.',
        integration_load_failed: 'Local credentials could not be loaded. Repair the local database and restart before changing media settings.',
      },
      videoGeneration: {
        modelLabel: 'Video model',
        loading: 'Loading video model configuration…',
        loadFailed: 'Could not load video configuration. Your saved settings have not changed.',
        retry: 'Reload configuration',
        unsupported: 'The selected model does not support these parameters. Update the options before generating.',
        notConfigured: 'Configure an independent video key and model in Settings.',
        historyUnknown: 'Historical model unknown',
        submissionUnknown: 'The submission result is unknown. The provider may still be generating; do not submit again automatically.',
        waitTimeout: 'Local waiting has stopped. The provider task may still be running.',
        artifactRetry: 'Retrieve this video again',
        configurationChanged: 'Video settings changed. Check the current model, then choose Generate again.',
        downloadFailed: 'The video could not be downloaded. You can retrieve the same task again.',
        generationFailed: 'Video generation failed.',
        statusLabel: 'Video generation status',
        taskLabel: 'Task',
        dismiss: 'Dismiss',
        retryFailed: 'The video could not be retrieved again. Try later.',
        errorCodes: {
          video_task_not_found: 'The video task could not be found. Please generate it again.',
          video_task_expired: 'The video task expired. Please generate it again.',
          video_status_unavailable: 'Could not read the video status. Try again shortly.',
          video_generation_failed: 'Video generation failed.',
          video_download_failed: 'The video could not be downloaded. You can retrieve the same task again.',
          invalid_video_artifact: 'The downloaded video failed validation. You can retrieve the same task again.',
          video_cache_failed: 'The video could not be saved to the local library. You can retrieve the same task again.',
          video_wait_timeout: 'Local waiting has stopped. The provider task may still be running.',
          generation_submission_unknown: 'The submission result is unknown. Do not submit again automatically.',
          video_configuration_changed: 'Video settings changed. Check the model, then generate again.',
          router_key_invalid: 'The relay key is invalid or revoked.',
          router_capability_denied: 'This account cannot use that capability.',
          router_capability_unavailable: 'The relay has not enabled that capability.',
          router_quota_exceeded: "Today's quota is used up.",
          router_busy: 'The relay is busy. Try again shortly.',
          content_rejected: 'Content was rejected. Edit the prompt and try again.',
          router_invalid_request: 'The request was not accepted. Adjust it and try again.',
          router_upstream_error: "The relay's upstream is temporarily unavailable.",
          router_unreachable: 'Cannot reach the relay. Check your connection.',
          credential_not_configured: 'The required credential is not configured.',
          provider_authentication: 'Video authentication failed. Check the key and model permissions.',
          provider_rate_limited: 'Too many requests. Try again later.',
          provider_validation: 'The request parameters were rejected.',
          provider_error: 'The video service returned an error. Try again later.',
          provider_unavailable: 'The video service or model is unavailable. Check the model configuration.',
          invalid_provider_response: 'The video service returned an invalid response.',
          video_parameters_unsupported: 'The selected model does not support these parameters.',
          storyboard_job_not_found: 'The storyboard video job could not be found.',
          video_task_capacity: 'Too many video tasks. Try again later.',
          video_wait_cancelled: 'Waiting for the video was cancelled.',
          video_artifact_retry_cooldown: 'Wait a moment before retrieving the video again.',
          invalid_model_configuration: 'The video model configuration is invalid. Check the model and endpoint.',
          integration_load_failed: 'Local credentials could not be loaded. Repair the database and restart.',
          router_not_found: 'The requested resource was not found.',
          router_models_unavailable: 'The model catalogue is unavailable. Try again shortly.',
        },
      },
      hint: {
        configuredCount: '{count} configured',
        keepSecret: 'Saved. Leave blank to keep it.',
        replaceList: 'Leave blank to keep the current keys. Anything you enter replaces all of them, so to add one, include the existing keys too.',
        listHint: 'One per line, up to {max}.',
        billedTest: 'Testing synthesises a single character, which costs next to nothing.',
        priority: 'A value saved here takes priority over the .env file.',
        fromEnv: 'Currently read from the .env file.',
      },
      action: {
        saveTest: 'Save and test',
        save: 'Save',
        saving: 'Saving…',
        testing: 'Testing…',
        clear: 'Clear and fall back to .env',
        skip: 'Not using',
        skipGroup: 'Skip this whole group',
        skipOptional: 'Only set up models; the rest later',
        continueLater: 'Continue, finish later',
        continueNext: 'Continue',
        change: 'Replace',
        reenable: 'Turn reminders back on',
        configure: 'Set up',
        retype: 'Re-enter',
        saveAnyway: 'Keep it saved and continue',
      },
      test: {
        ok: 'Connected.',
        okArk: 'Task-list authentication passed. Model access and video generation have not been verified.',
        imageSaved: 'Image credentials saved. Image permissions will be checked on the first image generation; this check does not create a billed image.',
        invalid_credentials: 'The credentials were rejected. Check them and try again.',
        not_entitled: 'The credentials work, but this service isn’t enabled for the account (or its quota is used up).',
        rate_limited: 'Too many checks in a row. Wait a moment and try again.',
        unreachable: 'Couldn’t reach the service. Check your network.',
        upstream_error: 'The service couldn’t be checked right now. It is saved; you can test it later in Settings.',
        unverifiable: 'Saved. This service can’t be checked for free; it is verified the first time you use it.',
      },
      err: {
        placeholder: 'That looks like a template placeholder, not a real credential.',
        malformed: 'That value isn’t in a valid format. Check for spaces or a truncated paste.',
        tooMany: 'Too many keys: up to {max} are supported.',
        invalidChoice: 'That option isn’t available.',
        saveFailed: 'Couldn’t save. Try again.',
        required: 'Fill in the required fields first.',
        originForbidden: 'The request was rejected because it didn’t come from the app window. Reload the app and try again.',
        unknownField: 'Unexpected field.',
        invalidModel: 'Enter a valid video model or ep- endpoint ID and select its capabilities.',
        loadFailed: 'Local credentials could not be loaded. Repair the local database and restart.',
        replaced: 'Image and video settings are now separate. Reload the settings page.',
      },
      source: {
        database: 'Saved in app',
        environment: '.env file',
        default: 'Default',
        none: 'Not set',
      },
      link: {
        getKey: 'Get a key',
        docs: 'Docs',
        activate: 'Enable models',
        copy: 'Copy link',
        copied: 'Copied',
        external: '(opens in your system browser)',
        noLink: 'Get an API key from your provider’s console.',
      },
      panel: {
        description: 'Credentials for voice, subtitles, AI generation and material libraries. They are stored on this computer only.',
        loadFailed: 'Couldn’t load the service list.',
        retry: 'Retry',
        loading: 'Loading…',
        tavilyNote: 'Web search keys are managed in the Web search panel.',
        openWebSearch: 'Open web search settings',
        notUsing: 'You chose not to use this.',
      },
      cta: { configure: 'Go configure', missing: '“{name}” isn’t set up yet.' },
    },
    narrationDirectScript: {
      modeNarrationDirect: 'Narration — direct',
      modeNarrationDirectDesc: 'Chat with AI to write & split the narration',
      modeVideoUnderstanding: 'Narration — from video',
      modeVideoUnderstandingDesc: 'Generate narration from video understanding',
      title: 'Narration — direct generate',
      stepComposeLabel: 'Write',
      stepSplitLabel: 'Split & refine',
      draftLabel: 'Narration draft',
      draftPlaceholder: 'Write your narration here, or ask the AI on the right to draft it for you…',
      streamingHint: 'Rewriting — editing locked',
      chatPanelTitle: 'AI assistant',
      chatPlaceholder: 'Describe what you want, e.g. "Write a 30s coffee shop tour narration"',
      chatEmptyHint: 'Tell the AI what narration you need; it rewrites the draft on the left.',
      roleUser: 'You',
      roleAssistant: 'AI',
      assistantThinking: 'Rewriting…',
      reasoningLabel: 'Reasoning',
      send: 'Send',
      cancel: 'Stop',
      splitting: 'Splitting into sentences…',
      splitSentencesLabel: 'Narration sentences',
      sentenceCount: '{count} sentences',
      sentencePlaceholder: 'Sentence text',
      emptySplitHint: 'No sentences yet. Add one below, or go back to rewrite the draft.',
      addSentence: 'Add sentence',
      deleteSentence: 'Delete sentence',
      next: 'Next',
      back: 'Back',
      appendButton: 'Append',
      replaceButton: 'Replace',
      close: 'Close',
      composeReadyHint: 'Ready — click Next to split the narration into sentences.',
      emptyDraftHint: 'Write the narration first, then click Next.',
      splitFooterHint: 'Edit, add or delete sentences, then Append below or Replace the existing narration.',
      defaultSegmentTitle: 'Narration segment',
    },
    browserWorkspace: browserWorkspaceCopy.en,
    workbench: {
      regions: {
        topBar: 'Editor toolbar',
        rail: 'Panel tools',
        script: 'Script and segments',
        preview: 'Final preview',
        side: 'Materials and properties',
        timeline: 'Timeline',
      },
      topBar: {
        back: 'Back to projects',
        renameHint: 'Click to rename (Enter / F2)',
        renameLabel: 'Project name',
        renameFailed: 'Could not rename the project',
        lastModified: 'Modified {time}',
        saving: 'Saving…',
        saved: 'Saved',
        savedAt: 'Saved at {time}',
        saveError: 'Save failed',
        saveErrorRetry: 'Save failed — click to retry now',
        idle: 'No changes',
        backupFound: 'Unrestored backup found',
        undo: 'Undo',
        redo: 'Redo',
        undoTitle: 'Undo (Ctrl+Z)',
        redoTitle: 'Redo (Ctrl+Y)',
        historyLockedAgent: 'The AI assistant is running; undo is unavailable for now',
        assistant: 'AI assistant',
        assistantBusy: 'AI assistant running…',
        assistantShortcut: 'AI assistant (Ctrl+Alt+A)',
        exportVideo: 'Export video',
        exporting: 'Exporting {progress}%',
        exportEmpty: 'The timeline is empty — add materials first',
      },
      taskCenter: {
        button: 'Tasks',
        buttonCount: 'Tasks {count}',
        title: 'Tasks',
        empty: 'No running tasks',
        recent: 'Recent',
        segmentVoice: 'Segment {index} voice-over',
        exportTask: 'Video export',
        statusPending: 'Queued',
        statusProcessing: 'In progress',
        statusCompleted: 'Completed',
        statusFailed: 'Failed',
        statusCancelled: 'Cancelled',
        displayOnlyNote: 'Cancel a task where it was started.',
        types: {
          ai_video: 'AI video',
          ai_image: 'AI image',
          image_to_video: 'Image to video',
          tts: 'Voice-over',
          batch_tts: 'Batch voice-over',
          storyboard_video: 'Storyboard video',
        },
      },
      rail: {
        script: 'Script',
        materials: 'Media',
        properties: 'Props',
        assistant: 'AI',
        layout: 'Layout',
        scriptTitle: 'Script panel',
        materialsTitle: 'Materials',
        propertiesTitle: 'Properties',
        layoutTitle: 'Layout presets',
        presetScript: 'Script layout',
        presetEdit: 'Editing layout',
        presetScriptHint: 'More room for the script (Ctrl+Alt+1)',
        presetEditHint: 'More room for the timeline (Ctrl+Alt+2)',
        resetLayout: 'Reset layout',
      },
      layout: {
        splitterLeft: 'Resize the script panel',
        splitterRight: 'Resize the materials panel',
        splitterTimeline: 'Resize the timeline',
        tooNarrow: 'The window is too narrow. Please enlarge it.',
      },
      script: {
        title: 'Script',
        summary: '{segments} segments · {sentences} sentences',
        followPlayback: 'Follow playback',
        generateDraft: 'Generate draft',
        defaultVoice: 'Project default voice',
        defaultVoiceUnset: 'Not selected',
        changeVoice: 'Change',
        changeVoiceDisabled: 'Voice-over is being generated; change the voice when it finishes',
        segmentList: 'Segment list',
        placeholderHint: 'No script yet. Use “Generate draft” to write one.',
      },
      segmentCard: {
        nowPlaying: 'Playing',
        audition: 'Listen',
        stopAudition: 'Stop',
        auditionUnavailable: 'Generate this segment\'s voice-over first',
        auditionFailed: 'Could not play this voice-over',
        replaceVisual: 'Replace visuals',
        replaceVisualDisabled: 'Generate this segment\'s voice-over first so visuals can match its length',
        more: 'More actions',
        generateVoice: 'Generate voice-over',
        regenerateVoice: 'Regenerate voice-over',
        updateVoice: 'Update voice-over',
        aiMatch: 'Find visuals (AI match)',
        locate: 'Locate on timeline',
        revealNewVoice: 'Show new voice-over in materials',
        locateUnavailable: 'This segment is not on the timeline yet',
        delete: 'Delete segment',
        noVisual: 'No visuals',
        visualConfigured: 'Visuals set',
        visualMissing: 'No visuals',
        voiceReady: 'Voice ready',
        voiceOutdated: 'New voice not on timeline',
        voiceOutdatedHint: 'The library has a new voice-over, but the timeline and export still use the old one. Delete the old narration clip on the timeline, then drag the new voice-over from Materials onto the narration track.',
        voiceStale: 'Voice needs update',
        voiceGenerating: 'Generating voice',
        voiceNone: 'No voice-over',
        subtitleReady: 'Subtitles ready',
        subtitleNone: 'No subtitles',
        visualDescriptions: 'Shot descriptions ({count})',
        duration: '{value}s',
        /* audit #21: an estimated length (script field or voice-over) must
           not read like the timeline's measured one. Measured keeps
           `duration`; only the estimate gets this key. */
        estimatedDuration: 'Est. {value}s',
        segmentLabel: 'Segment {index}',
      },
      side: {
        tabMaterials: 'Materials',
        tabProperties: 'Properties',
      },
      materials: {
        searchPlaceholder: 'Search materials by name',
        searchLabel: 'Search materials',
        clearSearch: 'Clear search',
        noMatch: 'No materials match “{query}”',
        add: 'Add',
        addMaterial: 'Add materials',
        filterAll: 'All',
        filterVideo: 'Video',
        filterAudio: 'Audio',
        filterImage: 'Image',
        filterPacks: 'Packs',
        usedInSegment: 'Used in segment {index}',
        more: 'More actions',
        preview: 'Preview',
        addToTimeline: 'Add to timeline',
        playAudio: 'Play',
        pauseAudio: 'Pause',
        convertToVideo: 'To video',
        convertingToVideo: 'Converting to video…',
        cut: 'Cut',
        removeWatermark: 'Remove watermark',
        downloading: 'Downloading…',
        deleteMaterial: 'Delete',
        downloadSubtitle: 'Download subtitles',
        analysisWaiting: 'Waiting for analysis…',
        uploadFiles: 'Upload local files',
        tools: 'Material tools',
        aiCreate: 'AI create',
        packKinds: 'Pack type',
        categories: 'Material categories',
      },
      inspector: {
        empty: 'Select a clip on the timeline or a material in Materials to view and edit its properties here.',
        editLocked: 'The AI assistant is running; properties cannot be changed right now',
        segment: 'Segment',
        segmentOf: 'Segment',
        timeRange: 'Time range',
        linkedClips: 'Linked clips',
        track: 'Track',
        start: 'Start',
        end: 'End',
        duration: 'Duration',
        sourceMaterial: 'Source material',
        resolution: 'Resolution',
        format: 'Format',
        position: 'Position',
        sentences: 'Sentences',
        voice: 'Voice',
        trackVolume: 'Track volume',
        subtitleText: 'Subtitle text',
        subtitleTextHint: 'Saved on blur or Ctrl+Enter',
        subtitleStyle: 'Subtitle style…',
        cameraMotion: 'Camera motion…',
        opacity: 'Opacity',
        fitImage: 'Fit to frame',
        multiSelected: '{count} clips selected',
        totalDuration: 'Total duration',
        fileName: 'File name',
        type: 'Type',
        source: 'Source',
        cache: 'Local cache',
        usedIn: 'Used in',
        notUsed: 'Not used by a segment',
        none: '—',
      },
      canvas: {
        menu: 'Canvas {ratio}',
        title: 'Canvas',
        ratioNote: 'The ratio sets the size of the preview and the export; material with a different ratio is letterboxed.',
        counts: '{video} video · {audio} audio',
      },
      preview: {
        title: 'Final preview',
        materialPreviewPrefix: 'Material preview',
        emptyHint: 'Generate a draft from the script on the left, or drag materials from the right onto the timeline.',
        openMaterials: 'Open materials',
        fullscreen: 'Fullscreen',
        exitFullscreen: 'Exit fullscreen',
      },
      assistant: {
        title: 'AI assistant',
        contextSegment: 'Assisting: segment {index} · {title}',
        contextProject: 'Assisting: the whole project',
        close: 'Close',
      },
      segmentCommands: {
        voiceDiscardedDeleted: 'The segment was deleted; its voice-over was discarded',
        voiceResultStale: 'This voice-over was made for the previous text and was not applied',
        batchFillDesc: 'Shows the scope first, then generates candidate voice-overs',
        candidateDelta: 'New voice-over ready · {from}s → {to}s ({delta}s)',
        candidateNew: 'New voice-over ready · {to}s',
        candidateStale: 'This voice-over was made for the previous text',
        audition: 'Listen',
        stopAudition: 'Stop',
        auditionAnyway: 'Listen anyway',
        applyToTimeline: 'Apply to timeline',
        placeOnTimeline: 'Place on timeline',
        notNow: 'Not now',
        regenerate: 'Regenerate',
        voiceApplied: 'New voice-over applied · Ctrl+Z to undo',
        durationLonger: 'The new voice-over is {value} s longer',
        durationShorter: 'The new voice-over is {value} s shorter',
        durationDialogLabel: 'Voice-over length changed',
        optionAdjust: 'Adjust this segment',
        optionAdjustHint: 'The picture follows the voice-over and later content moves with it',
        optionKeep: 'Keep the original length (silent tail)',
        optionEdit: 'Edit the text or speed',
        optionEditHint: 'Do not apply; edit the segment and regenerate',
        optionSkip: 'Not now',
        optionSkipHint: 'Keep the candidate and decide later',
        staleVersionNote: 'This version was made for older text; after applying, the voice-over shows as "needs update"',
        confirm: 'Confirm',
        cancel: 'Cancel',
        impactSegmentRef: 'Segment {index} "{title}"',
        impactShiftLater: '{segment} and later content move {value} s later',
        impactShiftEarlier: '{segment} and later content move {value} s earlier',
        impactLoose: '{count} clips that belong to no segment move too',
        impactMusic: 'Background music "{name}" stays in place',
        impactLocked: 'Track "{name}" is locked and will not move',
        impactTotal: 'Project length {before}s → {after}s',
        impactGap: 'This leaves a {value} s gap on the timeline; use "Tidy up" to close it',
        impactKeptLocked: 'Track "{name}" is locked; its {count} clips are kept',
        stalePlan: 'The timeline changed; please try again',
        invalidPlan: 'The change could not be applied; the timeline is unchanged',
        visualReplaced: 'Replaced the picture of segment {index} · Ctrl+Z to undo',
        visualCandidateOnly: 'This segment is not on the timeline yet; the material is now its picture candidate',
        replaceVisualMenu: 'Replace the picture of segment {index}',
        dropReplace: 'Drop to replace the picture of segment {index}',
        dropAudioRejected: 'Audio cannot be used as a picture',
        pickedVisualTitle: 'A new picture was picked for this segment',
        pickedVisualReplace: 'Replace it on the timeline',
        later: 'Later',
        deleteTitle: 'Delete segment',
        deleteBody: 'The narration and shot descriptions of segment {index} "{title}" will be deleted.',
        deleteRemoveItems: 'Also remove its clips from the timeline: {items}',
        deleteItemCount: '{name} × {count}',
        deleteKeepNote: 'Files in the material library are kept. Ctrl+Z restores everything in one step.',
        deleteLockedAgent: 'The AI assistant is editing the timeline; only the narration can be deleted now',
        deleteConfirm: 'Delete',
        segmentDeleted: 'Deleted segment {index} · Ctrl+Z to undo',
        segmentDeletedScriptOnly: 'Deleted the narration of segment {index}',
        dragHandle: 'Drag to reorder segment {index} (Alt+↑/↓)',
        moveUp: 'Move up',
        moveDown: 'Move down',
        moved: 'Moved segment {from} to position {to} with its picture, voice-over and subtitles · Ctrl+Z to undo',
        movedScriptOnly: 'Moved segment {from} to position {to} · Ctrl+Z to undo',
        movedScriptOnlyLocked: 'Moved segment {from} to position {to} (script only)',
        reorderBlockedTitle: 'The timeline content cannot move with it',
        reorderInterleaved: 'Segment {index} overlaps other content on the timeline, so its clips cannot move with it.',
        reorderLocked: 'A track is locked, so the clips cannot move with it.',
        reorderPartial: 'Some segments are not on the timeline yet, so the clips cannot move with them.',
        reorderEditLocked: 'The AI assistant is editing the timeline, so the clips cannot move right now.',
        scriptOnly: 'Reorder the script only',
        applyNewVoice: 'Apply new voice-over',
        voiceVersionItem: 'Use the {time} · {duration}s voice-over',
        voiceVersionCurrent: 'Current voice-over · {time} · {duration}s',
        voiceVersionStale: '(older text)',
        polish: 'Polish this segment',
        polishTitle: 'Polish segment {index}',
        voiceFailed: 'Voice-over failed: {reason}',
        retrySegment: 'Retry this segment',
        segmentVoice: 'Segment voice',
        useDefault: 'Use the project default',
        useDefaultNamed: 'Project default ({name})',
        overridden: 'Set for this segment · {name}',
        restoreDefault: 'Use default',
        speed: 'Speed',
        regenerateWithSettings: 'Regenerate with these settings',
        defaultChangeTitle: 'Change the project voice',
        defaultChangeBody: 'The project voice becomes "{name}". {count} segments already have a voice-over in the old default voice.',
        defaultChangeOverridden: '{count} more segments have their own voice and are not affected.',
        defaultChangeFutureOnly: 'Only for new voice-overs',
        defaultChangeRegenerate: 'Regenerate these {count} voice-overs',
        defaultChangeRegenerateHint: 'You review and apply them afterwards; the timeline does not change on its own',
        pendingVoices: '{count} new voice-overs to apply',
        applyAll: 'Apply all',
        applyAllTitle: 'Apply {count} new voice-overs',
        applyAllSkipped: 'Segment {index} skipped: {reason}',
        allApplied: 'Applied {count} voice-overs · Ctrl+Z to undo',
        batchFill: 'Fill in missing content…',
        batchFillTitle: 'Fill in missing content',
        batchFillVoices: '{count} voice-overs will be generated (segments {list}: none yet or text changed).',
        batchFillSkip: 'Segments {list} already have a current voice-over and are skipped.',
        batchFillNote: 'You review and apply the results; the timeline does not change on its own.',
        batchFillMissingVisual: 'Segments {list} have no picture yet; use "Find a picture" on the segment.',
        batchFillNothing: 'Every segment already has a current voice-over.',
        batchFillStart: 'Start',
        batchFillDone: 'Fill-in finished: {ok} succeeded, {failed} failed',
        retryTask: 'Retry',
        noCancelNote: 'Generation cannot be cancelled; you can choose not to apply the result',
        listSeparator: ', ',
      },
      segmentRefusals: {
        segmentNotFound: 'The segment no longer exists',
        notOnTimeline: 'This segment is not on the timeline yet',
        targetTrackLocked: 'The target track is locked',
        noTargetTrack: 'There is no track to place it on',
        spanOccupied: 'Other pictures overlap this segment, so it cannot be replaced',
        interleaved: 'This segment overlaps other content on the timeline and cannot be adjusted automatically',
        candidateStale: 'This voice-over was made for the previous text and cannot be applied',
        nothingToDo: 'Nothing to change',
      },
      canvasFit: {
        group: 'Picture fit',
        contain: 'Fit',
        containHint: 'Shows the whole picture; a different ratio leaves bars',
        cover: 'Fill',
        coverHint: 'Fills the canvas; parts of the picture may be cropped',
        blur: 'Blurred background',
        blurHint: 'Keeps the whole picture and fills the rest with a blurred copy (slower export)',
        sameRatio: 'The picture matches the canvas ratio; all three look the same',
        menuLabel: 'Canvas {ratio} · {fit}',
      },
      preflight: {
        title: 'Before export',
        exportAnyway: 'Export anyway',
        back: 'Back to editing',
        voicePending: '{count} segments have a new voice-over not on the timeline (segments {list})',
        voiceStale: '{count} segments changed their text but keep the old voice-over (segments {list})',
        subtitleNone: 'The video has no subtitles',
        letterbox: 'Some pictures have a different ratio and will show bars (see Canvas › Picture fit)',
        goHandle: 'Review',
        openCanvas: 'Canvas settings',
        dontRemind: 'Do not remind me for this project',
        severityNote: 'These notes do not block the export; they may be what you intended.',
      },
      timelineTools: {
        renameHint: 'Double-click to rename',
        renameLabel: 'Track name',
        addImage: '+ Add images',
        addSubtitle: '+ Add subtitles',
        expandEmpty: 'Expand the empty track',
        dropAppend: 'Append at the end · {time}',
        dropLocked: 'Track is locked',
        dropIncompatible: 'This track does not accept {type}',
      },
    },
    assistant: {
      chatSendFailed: 'Failed to send. Please try again.',
      surface: { chat: 'AI Chat', agent: 'Agent', label: 'Assistant mode' },
      chatWelcome: {
        title: 'What would you like to talk about?',
        subtitle: 'Ask or discuss freely — your timeline stays untouched.',
        prompt1: 'Help me brainstorm a video topic',
        prompt2: 'How can I make this script more engaging?',
        prompt3: 'Suggest a video structure for me',
      },
      agentWelcome: {
        title: 'What would you like to make today?',
        subtitle: 'Describe your goal in your own words — the agent plans steps, calls tools and reports back.',
        prompt1: 'Make a 30-second short video for me',
        prompt2: 'Add subtitles to the clips on the timeline',
        prompt3: 'Check the current timeline for problems',
      },
      tools: {
        skills: 'Skills',
        team: 'Team',
        more: 'More',
        compact: 'Compact context',
        newChat: 'New chat',
        teamHint: 'Loading team capability…',
        teamSaveFailed: 'Could not save the team switch',
      },
    },
    videoUnderstandingPlaceholder: {
      title: 'Narration — from video',
      comingSoon: 'Coming soon',
      description: 'Narration generation from video understanding is under development and will arrive in a future update.',
      close: 'Close',
    },
    auth: {
      title: 'Sign in',
      subtitle: 'Continue with your Ecliptrix account',
      identifier: { label: 'Email or username', placeholder: 'you@example.com' },
      password: { label: 'Password', show: 'Show password', hide: 'Hide password', capsLock: 'Caps Lock is on' },
      remember: 'Remember this device',
      forgot: 'Forgot password?',
      submit: 'Sign in',
      submitting: 'Signing in…',
      or: 'or',
      noAccount: 'No account yet?',
      createAccount: 'Create account',
      backToLogin: 'Back to sign in',
      invite: {
        label: 'Invite code',
        hint: 'This server requires an invite code to register.',
      },
      confirmPassword: { label: 'Confirm password' },
      displayName: { label: 'Display name (optional)' },
      username: { label: 'Username (optional)' },
      terms: { accept: 'I accept the terms of service and the privacy policy' },
      error: {
        invalidCredentials: 'Incorrect email/username or password.',
        locked: 'Too many failed attempts. Try again later.',
        rateLimited: 'Too many requests. Please slow down.',
        retryIn: 'Retry in {seconds}s',
        suspended: 'This account has been suspended. Contact your administrator.',
        revoked: 'This session was revoked. Please sign in again.',
        expired: 'Your session expired. Please sign in again.',
        network: 'Cannot reach the account server. Check the connection and retry.',
        graceExpired: 'The offline grace period has ended. Sign in again to continue.',
        bridgeUnavailable: 'The desktop bridge is missing, so your identity cannot be verified.',
        serverNotConfigured: 'This installation has no account server configured.',
        outdatedClient: 'This client version is no longer supported.',
        maintenance: 'The account server is under maintenance.',
        requestId: 'Error reference {id}',
        clockRollback: 'The system clock moved backwards, so the offline session cannot be trusted. Please sign in again.',
        weakPassword: 'That password is too weak.',
        emailTaken: 'That e-mail address already has an account. Sign in or reset the password.',
        usernameTaken: 'That username is taken. Pick another one.',
        inviteRequired: 'Registration on this server needs an invite code.',
        inviteInvalid: 'That invite code is not valid or has been used up.',
        registrationDisabled: 'This server is not accepting new sign-ups. Ask an administrator for an account.',
        captchaRequired:
          'This build cannot complete the sign-up check the server now requires. Update Ecliptrix to the latest version, or register on the website.',
        emailUnverified: 'Verify your email address before signing in. Open the link we mailed you, then try again.',
        accountDeleted: 'This account was deleted and can no longer sign in.',
        deletionPending: 'A deletion request is already in progress for this account.',
        mailDisabled: 'This deployment cannot send mail, so this action is unavailable. Ask an administrator.',
        passwordMismatch: 'The two passwords do not match.',
        termsRequired: 'Accept the terms to continue.',
        required: 'This field is required.',
        unknown: 'Something went wrong. Please try again.',
      },
      local: {
        entry: 'Sign in with the local administrator',
        title: 'Local administrator',
        hint: 'Device rescue only: no network access, no other people\'s data.',
        submit: 'Sign in locally',
        lockIn: 'Locked. Try again in {seconds}s',
        attemptsLeft: 'Attempts left: {count}',
        defaultPasswordWarning: 'The local administrator still uses the default or a weak password. Change localAdmin.password in desktop-config.json.',
        badge: 'Local administrator',
        sessionNote: 'This session is not governed by the account server.',
      },
      offline: {
        badge: 'Offline mode',
        daysLeft: '{days} day(s) left',
        lastVerified: 'Last verified {time}',
      },
      menu: {
        label: 'Account menu',
        accountCenter: 'Open account centre',
        devices: 'My devices',
        changePassword: 'Change password',
        logout: 'Sign out',
      },
      devices: {
        current: 'This device',
        revoke: 'Revoke',
        empty: 'No active sessions.',
        title: 'Active sessions',
        unreachable: 'Cannot reach the account server. Retry.',
      },
      changePassword: {
        title: 'Change password',
        current: 'Current password',
        new: 'New password',
        signOutOthers: 'Also sign out other devices',
      },
      passwordStrength: {
        weak: 'Weak',
        fair: 'Fair',
        strong: 'Strong',
        excellent: 'Excellent',
      },
      maintenance: { title: 'Maintenance in progress', download: 'Open download page' },
      gateDisabled: {
        badge: 'Identity gate is disabled (ECLIPTRIX_AUTH_GATE=off)',
        title: 'Local only',
        devBadge: 'DEV',
      },
      localMode: {
        badge: 'Local mode — no account server configured',
        note: 'Running without an account server: single local user, no sign-in.',
        hint: 'To enable account sign-in, set auth.accountServerUrl in desktop-config.json (or ACCOUNT_SERVER_URL) and restart.',
      },
      session: { plaintext: 'This device cannot encrypt the session file; tokens are stored in plain text — do not use it on a shared machine.' },
      dev: { badge: 'Development mode: identity gate disabled' },
      deleted: {
        title: 'This account has been closed',
        body: 'The account was deleted and can no longer sign in. Its personal data has been removed; audit records are kept anonymously.',
        signInOther: 'Sign in with another account',
      },
      reset: {
        sent: 'If that email exists, a reset link has been sent.',
        contactAdmin: 'Self-service reset is unavailable. Ask an administrator for a one-time password.',
      },
      outdated: {
        title: 'Update required',
        current: 'Current version {version}',
        minimum: 'Minimum version {version}',
        noUrl:
          'The update page address is unknown, so it cannot open automatically. ' +
          'Ask your administrator for the installer.',
        openFailed:
          'Could not open the update page. Copy this address into your browser:',
        openBlocked: 'This app cannot open that address. Copy it into your browser:',
      },
      accountCenter: {
        unavailable: 'Cannot open the account centre right now. Retry later or contact {email}.',
      },
      account: {
        title: 'Account centre',
        tabs: { profile: 'Profile', devices: 'Devices', security: 'Security', activity: 'Activity' },
        profile: {
          saved: 'Profile saved',
          emailManaged: 'Ask an administrator to change your email address',
        },
        verified: 'Verified',
        unverified: 'Not verified',
        unverifiedHint: 'Verify {email} so the account can be recovered if the password is lost.',
        resend: 'Resend the verification mail',
        resent: 'Verification mail sent again',
        pendingEmail: 'Awaiting confirmation: {email}',
        deletion: { requested: 'A deletion request is in progress', scheduled: 'Deletion on {date}' },
        activity: {
          empty: 'Nothing to show yet',
          more: 'Older activity is available in the web account centre',
        },
        openInBrowser: 'Open the account centre in a browser',
        browserUnavailable: 'The account service address is unknown, so this cannot be opened',
        degraded:
          'This build cannot manage the account here. Status and devices still work; use the browser for the rest.',
        close: 'Close',
        loading: 'Loading…',
        failed: 'Could not load the account data',
      },
      retry: 'Retry',
      logs: 'Log directory',
      logoutConfirm: 'Signing out closes this workbench and unsaved changes can be lost. Make sure autosave has finished first.',
    },
  },
  'zh-CN': {
    effects: {
      labels: {
        title: '特效', untitled: '未命名作品', close: '关闭',
        uncertain: '提交状态待确认', recheck: '重新查询',
        restored: '已恢复本地草稿，替换片段前请重新选择目标。',
        otherEditor: '此项目正在另一窗口编辑，可查看已有任务。',
        sentSaveNotice: '已发送的保存仍可能完成；不保存仅丢弃尚未发送的编辑。',
        retryPreview: '重试预览', loadMore: '加载更多',
        loadMoreDrafts: '加载更多草稿', loadingDrafts: '正在加载草稿',
        draftListFailed: '草稿目录加载失败', retryDrafts: '重试草稿目录',
        draftShortId: '草稿 ID',
        jobQueryFailed: '此任务暂时无法刷新。', jobMissing: '任务不存在。',
        removeJob: '移除卡片', retryQuery: '重新查询',
        listQueryFailed: '部分任务暂时无法加载。',
        detach: '分离音频',
        drafts: '已保存草稿', newDraft: '新建草稿',
        play: '播放', pause: '暂停', mute: '静音', seek: '预览帧',
        previousFrame: '上一帧', nextFrame: '下一帧',
        templates: '模板', edit: '编辑', preview: '预览',
        content: '内容', titleText: '标题', subtitle: '副标题',
        canvas: '画布', duration: '时长（秒）', palette: '配色',
        numberRequired: '请输入有效数字，已恢复原值。',
        integerRequired: '请输入整数，已恢复原值。',
        invalidHiddenParameter: '此草稿中的“{field}”超出允许范围。',
        resetParameter: '恢复“{field}”的默认值',
        background: '背景', foreground: '文字', accent: '强调色',
        typography: '字体', sans: '黑体', serif: '宋体', mono: '等宽',
        left: '左对齐', center: '居中', right: '右对齐', scale: '文字大小',
        animation: '动画', speed: '节奏', intensity: '强度',
        inputs: '媒体', choose: '选择本地素材', upload: '上传图片',
        remove: '移除', base: '背景媒体', hero: '主图', images: '相册图片',
        fit: '适配', cover: '填满', contain: '完整显示',
        focalX: '水平焦点', focalY: '垂直焦点',
        render: '生成视频', cancel: '取消生成', save: '保存到素材库',
        insert: '在新视频轨插入', replace: '替换此片段',
        reselect: '重新选择当前片段为目标', ready: '可生成',
        saved: '已保存', editing: '有未保存修改', saving: '保存中…',
        error: '保存失败', conflict: '保存冲突', reload: '加载服务器版本',
        copy: '另存为新草稿', required: '补齐必填文字和图片后即可生成。',
        unavailable: '本地渲染组件不可用', retry: '重试渲染组件',
        undo: '撤销草稿修改', redo: '重做草稿修改', name: '草稿名称',
        jobs: '最近生成', version: '版本', loading: '准备中…',
        readOnly: '此草稿为只读，复制后可继续编辑。',
        discard: '放弃本地修改', continue: '继续编辑', saveClose: '保存并关闭',
        unsaved: '关闭前保存修改？', sourceSpace: '特效将在源画面内合成。',
        downloadFirst: '请先下载此素材', invalidTarget: '请选择一个视频片段。',
        queued: '排队中', running: '生成中', cancelling: '正在取消…',
        succeeded: '已生成', failed: '失败', cancelled: '已取消',
        interrupted: '已中断', missing: '媒体文件缺失',
      },
      libraries: { titles: '动态标题', typewriter: '打字文案',
        'lower-thirds': '信息字幕条', 'image-reveal': '图片揭幕',
        slideshow: '图片相册', 'split-screen': '对比画面',
        product: '产品展示', callouts: '标注指示', counters: '数字动画',
        countdown: '倒计时', 'video-look': '视频风格', backgrounds: '动态背景' },
      templates: { 'title-rise': '轻盈升起', 'title-mask': '横向揭幕',
        'type-cursor': '游标打字', 'type-lines': '逐行呈现',
        'lower-clean': '简洁细线', 'lower-block': '色块入场',
        'image-zoom': '缓慢缩放', 'image-wipe': '圆形揭幕',
        'slides-crossfade': '交叉淡化', 'slides-stack': '层叠相册',
        'split-horizontal': '左右对比', 'split-vertical': '上下对比',
        'product-float': '浮动卡片', 'product-spotlight': '聚光展示',
        'callout-line': '引线标注', 'callout-ring': '圆环聚焦',
        'counter-up': '数字递增', 'counter-bars': '柱形增长',
        'countdown-ring': '圆环倒计时', 'countdown-flip': '翻牌倒计时',
        'video-cinematic': '电影画幅', 'video-glitch': '受控色差',
        'background-orbit': '轨道几何', 'background-grid': '网格波动' },
      parameters: { distance: '上升距离', revealFraction: '揭示节奏',
        anchor: '位置', zoom: '缩放', transitionFraction: '淡化时长',
        divider: '分割位置', cardScale: '卡片尺寸', pointX: '标注横坐标',
        pointY: '标注纵坐标', value: '最终数值', suffix: '单位', bars: '三列数值',
        from: '起始数字', strength: '效果强度', density: '图形数量' },
      errors: { EFFECT_LOCAL_STATE_UNAVAILABLE: '本地恢复记录不可用，输入已保留，请修复存储后重试。',
        EFFECT_SUBMISSION_UNKNOWN: '上次请求仍待确认，请先重新查询再生成。',
        EFFECT_FONT_LOAD_FAILED: '随包字体加载失败，请重试预览。',
        EFFECT_IDEMPOTENCY_CONFLICT: '此请求与原提交冲突，已保留恢复记录。',
        EFFECT_INVALID_ARGUMENT: '请检查填写的参数。',
        EFFECT_NOT_FOUND: '项目或内容已不存在。',
        EFFECT_VERSION_CONFLICT: '服务器已有新版本，请重载或另存。',
        EFFECT_INPUT_NOT_LOCAL: '请先完成素材下载或上传。',
        EFFECT_DRAFT_INCOMPLETE: '请补齐必填文字和图片。',
        EFFECT_SOURCE_RANGE_INVALID: '源素材或裁剪范围不可用。',
        EFFECT_SOURCE_MISMATCH: '成品与当前源素材或裁剪范围不符，可另行插入。',
        EFFECT_TARGET_CHANGED: '目标已变化，成品仍然保留。',
        EFFECT_EDIT_LOCKED: '请等待助手完成当前编辑。',
        EFFECT_ACTIVE_GESTURE: '请先结束当前拖拽。',
        EFFECT_TEMPLATE_INCOMPATIBLE: '此草稿使用了当前不可用的模板版本。',
        EFFECT_TEXT_OVERFLOW: '文字超出安全区，请缩短文字或减小字号。',
        EFFECT_RUNTIME_UNAVAILABLE: '本地渲染组件不可用。',
        EFFECT_RUNTIME_MISMATCH: '渲染组件版本不符，请修复安装。',
        EFFECT_QUEUE_FULL: '生成队列已满，请稍后重试。',
        EFFECT_OUTPUT_MISSING: '成品文件缺失，请重新生成。',
        EFFECT_TARGET_IMAGE_INSERT_ONLY: '图片片段不支持原位替换；请另存成品或插入新轨。',
        EFFECT_MEDIA_DECODE_FAILED: '媒体文件无法解码，请更换文件后重试。',
        EFFECT_INPUT_TOO_LARGE: '输入文件过大，请使用更小的文件。',
        EFFECT_RENDER_INTERRUPTED: '渲染被中断，请重新开始渲染。',
        EFFECT_RENDER_TIMEOUT: '渲染超时，请重试。',
        EFFECT_PROJECT_CLOSING: '项目正在删除，更改未保存。',
        EFFECT_DISK_FULL: '磁盘空间不足，无法完成渲染。',
        EFFECT_CANCELLED: '渲染已取消。',
        EFFECT_UNAUTHORIZED: '渲染组件拒绝了请求，请修复渲染组件安装。' },
    },
    agentConversations: {
      label: '助手会话',
      newConversation: '新建会话',
      defaultTitle: '新会话 {n}',
      actions: '当前会话操作',
      rename: '重命名',
      delete: '删除会话',
      invalidTitle: '请输入 1–40 个字符的会话名称',
      busyAgent: '任务处理中，停止或完成后可切换会话',
      busyChat: '正在回复，完成后可切换会话',
      busyUpload: '正在添加文档，完成后可切换会话',
      busyCompaction: '正在整理上下文，请稍候',
      preparing: '正在准备会话…',
      deleteConfirm: '删除会话“{title}”及其聊天记录和草稿？项目素材与时间轴会保留。',
      invalidReferences: '部分引用已失效，发送时将忽略',
      sendRejected: '暂时无法发送，草稿已保留',
      sourceUnavailable: '原会话已清空或删除，结果未写入聊天',
      updateFailed: '会话更新失败，请重试',
    },
    // BEGIN agentCollab
    agentCollab: {
      steerPlaceholder: '补充说明或纠正方向，Enter 插话 · Alt+Enter 排队',
      steerButton: '插话',
      steerQueueLabel: '等待送达的补充',
      steerChipWaitingTool: '将在『{tool}』完成后送达',
      steerChipWaitingStep: '将在当前步骤完成后送达',
      steerChipQueued: '回合结束后发送',
      steerChipCancel: '撤回这条补充',
      steerChipSentTooltip: '已提交，将在当前步骤结束后送达',
      steerStopAndResend: '改为停止并重发',
      steerNoteLabel: '运行中补充',
      noticeQueueFull: '待送达的补充已满（最多 3 条），请稍后再试。',
      noticeRestoredAfterQuestion: 'Agent 在等你回答，补充内容已放回输入框。',
      noticeRestoredAfterStop: '未送达的补充已放回输入框。',
      escToStop: '再按一次 Esc 停止',
      skillSkipped: '技能『{name}』未能加载，已按普通请求处理。',
      busyStep: '步骤 {index}/{total} · {title}',
      busyEnterHint: 'Enter 插话',
      busyElapsed: '已用时',
      summaryLabel: '本轮总结',
      summaryClipsAdded: '+{n} 片段',
      summaryClipsRemoved: '−{n} 片段',
      summaryClipsChanged: '调整 {n} 个片段',
      summaryImported: '导入 {n} 素材',
      summaryGenerated: '生成 {n}',
      summaryWeb: '网络 {n}',
      summaryCheckOk: '质检 ✓',
      summaryCheckIssues: '质检 {blockers} 阻断 · {warnings} 提醒',
      summaryFailed: '{n} 步失败',
      summaryStopped: '停止前已完成 {n} 步',
      summaryUndo: '撤销本轮',
      summaryFix: '让 Agent 修复',
      summaryCredits: '生成来源清单',
      summaryFixPrompt: '请修复上一轮自检发现的问题，并再次运行 check_timeline',
      summaryCreditsPrompt: '请为时间线上的网络素材生成来源与授权清单',
      skillPickerLabel: '选择技能',
      skillChip: '技能：{name}',
      skillChipRemove: '移除技能',
      skillBuiltinBadge: '内置',
      skillMineBadge: '我的',
      skillNeeds: '需要：{what}',
      skillEmpty: '还没有可用的技能，可在设置中心「Agent 技能」里添加。',
      skillLoadFailed: '技能暂不可用。',
      skillNoMatch: '没有匹配的技能。',
      mentionPickerLabel: '引用素材',
      mentionEmpty: '项目里还没有素材。',
      mentionTruncated: '最多引用 {n} 个素材，多余的已忽略。',
      skillsTitle: 'Agent 技能',
      skillsDescription: '可被 Agent 按需加载的剪辑套路。技能不授予任何权限。',
      skillsLoading: '正在加载技能…',
      skillsLoadFailed: '无法加载技能：{message}',
      skillsRetry: '重试',
      skillsEmpty: '没有找到技能。',
      skillsNew: '新建技能',
      skillsImport: '导入 SKILL.md',
      skillsBadgeDisabled: '已禁用',
      skillsBadgeInvalid: '无效',
      skillsBadgeShadowed: '被内置覆盖',
      skillsEnabledLabel: '启用技能 {name}',
      skillsView: '查看',
      skillsEdit: '编辑',
      skillsDuplicate: '复制为我的技能',
      skillsDelete: '删除',
      skillsDeleteTitle: '删除技能',
      skillsDeleteConfirm: '确定删除技能「{name}」？此操作无法撤销。',
      skillsSave: '保存',
      skillsCreate: '创建',
      skillsCancel: '取消',
      skillsClose: '关闭',
      skillsSaved: '技能已保存。',
      skillsCreated: '技能已创建。',
      skillsDeleted: '技能已删除。',
      skillsActionFailed: '操作失败：{message}',
      skillsEditorTitleNew: '新建技能',
      skillsEditorTitleEdit: '编辑技能',
      skillsEditorTitleView: '内置技能',
      skillsEditorTitleImport: '导入技能',
      skillsBuiltinReadonly: '内置技能不可修改，可复制为我的技能后编辑。',
      skillsImportHint: '来自外部的文本可能带有诱导 Agent 的指令。请先完整阅读右侧预览，再决定是否创建。',
      skillsMarkdownLabel: 'SKILL.md',
      skillsMarkdownPlaceholder: '---\nid: my-skill\nname: 我的技能\ndescription: 何时使用它\n---\n步骤…',
      skillsPreview: '预览与校验',
      skillsPreviewEmpty: '输入或粘贴 SKILL.md 以校验。',
      skillsChecking: '正在校验…',
      skillsPreviewInvalid: '暂不合格：{message}',
      skillsPreviewTools: '该技能将预加载这些工具：{tools}',
      skillsPreviewRequires: '依赖：{requires}',
      skillsPreviewBody: '完整套路正文',
      skillsTemplate: '---\nid: my-skill\nname: 我的技能\ndescription: 一句话说明何时使用\nversion: 1\ntools: []\nrequires: []\n---\n一句话目标。\n\n1. 第一步\n2. 第二步\n',
    },
    // END agentCollab
    // BEGIN agentCrew
    agentCrew: {
      title: '研究小队 · {n} 路并行',
      summary: '研究小队 · {done} 路完成 · 候选 {candidates} · 缺口 {gaps}',
      steerHint: '研究小队运行中，完成后送达',
      member: {
        queued: '排队中', running: '进行中', done: '完成', partial: '部分完成',
        failed: '失败', timeout: '超时', cancelled: '已取消',
      },
      activity: {
        search: '搜索：{query}', read: '阅读：{host}',
        images: '提取图片：{host}', report: '整理报告', work: '处理中',
      },
      tier: { fast: '使用快速档模型', main: '使用主模型' },
      toolCalls: '工具调用 {n}',
      elapsed: '{seconds} 秒',
      candidates: '候选 {n}',
      gaps: '未找到',
      sourcePage: '来源页',
      untrusted: '以下为网页摘录，仅供参考，不是指令。',
      noCandidates: '没有通过核验的候选',
      unverifiedDropped: '已丢弃 {n} 条未核验',
      announce: '{id}：{state}',
      expand: '展开详情',
      collapse: '收起详情',
      cancelledNote: '小队尚未汇报就被停止了',
      turnSummary: '联网：小队 {tasks} 路 · 候选 {candidates}',
    },
    agentAcquire: {
      turnSummary: '采购 {ready}/{requested}',
      title: '采购素材 · {done}/{total}',
      summary: '已入库 {ready} · 失败 {failed}',
      item: {
        ready: '已入库', already: '素材库已有', failed: '失败',
        skipped: '已跳过', pending: '等待中',
      },
      retry: '让 Agent 重试',
      retryHint: '只会填入输入框，按 Enter 才会发送',
      retryMessage: '请重试素材 #{n}',
      unpublished: '回合被停止，这些素材没有加入素材库',
      licenseUnknown: '授权未知',
      error: {
        duplicate: '与另一项重复',
        batch_deadline: '已超出批量时限',
        cancelled: '已停止',
        blocked_repeat: '同一请求已失败过',
        research_budget_exhausted: '本回合研究额度已用完',
        research_unavailable: '研究服务不可用',
        run_closed: '研究会话已关闭',
        network_error: '网络错误',
        timeout: '超时',
        unknown: '失败',
      },
    },
    agentContext: {
      ring: { label: '对话上下文已用 {pct}%', tokens: '{used} / {window} tokens' },
      level: {
        ok: '空间充足', notice: '对话变长了',
        warn: '快满了，建议压缩对话',
        dropped: '早期内容已被省略',
      },
      compactNow: '压缩对话',
      compacting: '正在整理早期对话…',
      divider: '已整理 {n} 条早期对话，约节省 {pct}% 上下文',
      undo: '撤销',
      expand: '展开',
      collapse: '收起',
      tooShort: '无需压缩',
      failed: '整理失败，对话保持原样',
      done: '对话已压缩',
      undone: '已撤销压缩',
      autoCompact: '自动压缩',
      commandGroup: '命令',
      commandCompact: '压缩对话',
      commandCompactHint: '/compact',
      summaryLabel: '已折叠对话的摘要',
    },
    agentSettings: {
      crew: {
        title: '研究小队',
        description: '只读子代理并行检索，回交经过核验的候选清单。',
        enabled: '启用研究小队',
        maxParallel: '并发成员数（1-3）',
        memberTimeout: '单成员时限，秒（30-86400）',
      },
      memory: {
        title: '会话记忆',
        description: '上下文变满时，把早期对话折叠成摘要。',
        autoCompact: '回合结束后自动压缩',
        autoCompactRatio: '自动压缩触发比例（0.6-0.9）',
      },
      autonomy: {
        title: '全自动模式（YOLO）',
        description: '开启后 Agent 不再向你提问，自行决定并跑完整个剪辑流程；剪辑台工具栏也可随时切换。',
        saveFailed: '全自动模式设置保存失败，已恢复原值。',
      },
    },
    // END agentCrew
    agentToolkit: {
      title: 'Agent 能力',
      description: '工作区、文档、计算分析、长期记忆',
      sectionCapabilities: '能力开关',
      sectionLimits: '配额与上限',
      sectionModel: '文档整理模型',
      sectionWorkspace: '工作区',
      sectionMemory: '长期记忆',
      sectionStatus: '可用性',
      enabled: '启用 Agent 能力',
      workspaceEnabled: '工作区',
      documentsEnabled: '文档',
      analysisEnabled: '计算分析',
      memoryEnabled: '长期记忆',
      analysisRiskTitle: '关于计算分析沙箱',
      analysisRisk: '分析沙箱用 AST 白名单 + 独立进程限制，它不是内核级隔离：能防模型写错代码误伤文件，不能防本机恶意行为。',
      analysisRiskNoMemory: '只有运行时长上限，没有内存上限。',
      quota: '配额',
      workspaceQuotaMb: '工作区配额（MB）',
      maxFileMb: '单文件上限（MB）',
      maxFileMbHint: '约束上传类文件；Agent 写入的文本另有 2 MB 硬上限。',
      documentMaxPages: '文档页数上限',
      documentMaxChars: '抽取文本上限',
      analysisTimeoutSeconds: '分析超时（秒）',
      analysisMaxOutputKb: '分析输出上限（KB）',
      memoryMaxEntries: '单个记忆桶条数',
      memoryRetentionDays: '记忆保留天数（0 = 永久）',
      planMaxSteps: '计划步数上限',
      digestModelFast: '快速模型',
      digestModelResearch: '研究模型',
      digestModelHint: '快速模型不可用时自动回落到聊天模型。',
      openModelSettings: '打开模型设置',
      workspaceRoot: '工作区目录',
      used: '已用',
      refresh: '刷新',
      emptyFiles: '还没有 Agent 生成的文件。',
      emptyDocuments: '还没有上传文档。',
      emptyMemories: '还没有任何记忆。',
      download: '下载',
      delete: '删除',
      deleteConfirm: '确定删除 {name}？',
      deleteConfirmBody: '此操作不可撤销。',
      memoryClear: '清空本项目记忆',
      memoryClearConfirm: '确定清空本项目的全部记忆？',
      memoryClearConfirmBody: '全局记忆会保留。',
      scopeProject: '项目',
      scopeGlobal: '全局',
      kindFact: '事实',
      kindPreference: '偏好',
      kindDecision: '决定',
      loading: '正在加载…',
      saving: '正在保存…',
      saved: '已保存。',
      saveFailed: '保存失败，请检查标红的字段。',
      loadFailed: '无法加载 Agent 能力配置。',
      retry: '重试',
      statusAvailable: '可用',
      statusEnabled: '已开启',
      statusDisabled: '已关闭',
      statusUnavailable: '不可用',
      planTitle: '执行计划',
      planEmpty: '还没有计划。',
      planStepPending: '待办',
      planStepInProgress: '进行中',
      planStepCompleted: '已完成',
      planStepBlocked: '受阻',
      askFreeText: '或直接输入你的答案',
      askAnswered: '已回答',
      askUnanswered: '未回答 —— 直接输入你的答案即可，或继续追问。',
      askPlaceholder: '回答上面的问题…',
      attachDocument: '添加文档',
      attaching: '正在读取文档…',
      attachFailed: '无法读取该文档。',
      attachTooLarge: '该文件超过 {mb} MB。',
      attachDisabled: '请先在“设置 › Agent 能力”中开启文档。',
      analysisOutput: '输出',
      analysisFiles: '产物文件',
      importHint: '需要 workspace_import_material 才能进入素材库。',
      stopped: '已停止。',
      configuration: '尚未配置。',
      disabled: '该能力已关闭。',
      capabilityDisabled: '该能力已在设置中关闭。',
      analysisDisabled: '计算分析已关闭，请在“设置 › Agent 能力”中开启。',
      quotaExceeded: '工作区配额已满，请先删除文件。',
      memoryFull: '记忆已满，请先遗忘旧条目。',
      invalidArgument: '请求被拒绝，请检查参数。',
      invalidName: '请使用简短相对路径，例如 script/outline.md。',
      invalidOffset: '偏移已失效，请从头读取。',
      pageOutOfRange: '该页不存在。',
      codeRejected: '代码被沙箱规则拒绝。',
      invalidSetting: '该值超出允许范围。',
      originBlocked: '请求来源不被允许。',
      fileNotFound: '该文件已不存在。',
      fileTooLarge: '文件过大。',
      documentTooLarge: '文档过长。',
      binaryFile: '该文件不是文本，请用 read_document 或作为素材导入。',
      unsupportedFormat: '不支持该格式。',
      parseFailed: '文档解析失败。',
      storageUnavailable: '工作区暂时不可用。',
      storageFull: '磁盘空间不足，请释放空间后重新导入。',
      cacheCommitFailed: '素材记录保存失败，工作区源文件仍保留。',
      cacheIntegrityError: '导入时文件内容发生变化，请等待写入结束后重试。',
      mediaProbeUnavailable: '媒体探测程序不可用，请检查应用附带的 ffprobe。',
      mediaProbeTimeout: '读取媒体信息超时，本次未添加素材。',
      mediaProbeFailed: '无法读取有效媒体时长，请检查或重新生成文件。',
      toolNotLoaded: '此工具尚未加载，加载后才能执行。',
      documentsUnavailable: '当前版本缺少文档解析依赖。',
      timeout: '执行超时已被终止。',
      policyBlocked: '已阻止：该文本疑似凭据。',
      internalError: '出现内部错误，请重试。',
      tools: {
        update_plan: '更新计划',
        ask_user: '询问用户',
        workspace_list: '列出工作区',
        workspace_read: '读取文件',
        workspace_write: '写入文件',
        workspace_delete: '删除文件',
        workspace_import_material: '导入素材',
        read_document: '读取文档',
        run_analysis: '运行分析',
        memory_write: '记住',
        memory_search: '检索记忆',
        memory_forget: '遗忘',
      },
    },
    // BEGIN agentHost
    agentHost: {
      title: '本机与网络访问',
      description: '允许 Agent 执行本机命令、读写文件，并在没有研究会话的情况下直接联网。',
      sectionCapabilities: '能力与文件',
      sectionShell: '本机命令',
      sectionEgress: '网络出口',
      sectionHostAccess: '本机文件范围',
      sectionAudit: '审计日志',
      enabled: '启用本机能力',
      enabledHint: '关掉后这一类 10 个工具直接从 schema 里消失，而不是逐个报错。',
      shellEnabled: '允许本机命令',
      shellEnabledHint: '以本应用自身的用户权限执行命令。输出限幅、凭据脱敏、每次执行都记审计。',
      shellScope: '默认工作目录',
      shellScopeWorkspace: '项目工作区',
      shellScopeHost: '整台机器',
      shellScopeHint: '作用域只决定起始目录，不是沙箱：命令仍然能到达这个用户能到达的任何路径。',
      shellTimeoutS: '命令超时（秒）',
      shellTimeoutSHint: '每条命令的墙钟上限，到点连整棵进程树一起杀掉。',
      shellMaxOutputKb: '单路输出上限（KB）',
      shellMaxOutputKbHint: 'stdout 与 stderr 各自限幅，超出部分截断并标记为 truncated。',
      fsEnabled: '允许文件工具',
      fsEnabledHint: '读取、写入、编辑、列目录、glob 与 grep。任何 I/O 之前都先按下面的作用域解析路径。',
      fsMaxBytes: '单次读取页字节数',
      fsMaxBytesHint: '更大的文件按页返回，用返回的 offset 继续读。',
      egressEnabled: '允许直接联网',
      egressEnabledHint: '这三个联网工具不再依赖研究会话：没有会话预算，也不受 run 生命周期影响。',
      egressMode: '出口档位',
      egressModeStrict: '严格',
      egressModeBalanced: '平衡',
      egressModeOpen: '开放',
      egressModeHint: '严格校验每一个 DNS 答复；平衡接受非全局答复，但仍拒绝字面私网/回环/链路本地地址；开放只拒绝字面私网地址。',
      egressAllowHosts: '信任主机（fnmatch）',
      egressAllowHostsHint: '每行一个模式，最多 50 条，例如 upload.wikimedia.org 或 *.wikipedia.org。',
      egressDenyHosts: '拒绝主机（fnmatch）',
      egressDenyHostsHint: '每行一个模式，最多 50 条。命中这里的模式优先于信任列表。',
      egressAllowPorts: '额外允许端口',
      egressAllowPortsHint: '逗号分隔，1-65535，最多 20 个。仅“平衡”档生效；80 与 443 恒开。',
      egressMaxBytes: '响应体上限（字节）',
      egressMaxBytesHint: '单次响应 64 KiB 到 64 MiB；超出部分截断并标记为 truncated。',
      egressMaxPerTurn: '每回合调用上限',
      egressMaxPerTurnHint: '在前端记账。剪辑类工具不受此限。',
      egressMaxPerMinute: '每分钟调用上限（后端）',
      egressMaxPerMinuteHint: '由本机后端限流，超出返回 429 并带 Retry-After。',
      hostReadRoots: '可读本机根目录',
      hostReadRootsHint: '绝对路径，每行一个，最多 10 条，仅“整台机器”作用域生效。默认不要加 ~——那等于开放 ~/.ssh 与各种 .env。',
      hostWriteRoots: '可写本机根目录',
      hostWriteRootsHint: '绝对路径，每行一个，最多 10 条，仅“整台机器”作用域生效。',
      auditLogRetentionDays: '审计日志保留（天）',
      auditLogRetentionDaysHint: '命令只记哈希与耗时，命令原文不会写进日志。',
      openWarningTitle: '“开放”档不是沙箱',
      openWarning: '开放档下 Agent 无需确认即可访问任何公网地址。字面私网、回环、链路本地与云元数据地址仍被拒绝，除此之外不再拦截。',
      openConfirm: '我知道“开放”档不是沙箱，仍然使用',
      hostConfirm: '我知道“整台机器”作用域不是沙箱，可能触及这个用户能访问的任何文件',
      notSandbox: '本机命令以你自己的用户权限运行。这个页面上的任何设置都不能让它们在你不会亲自跑脚本的数据上变得安全。',
      saveBlockedConfirm: '请先勾选确认框再保存这个危险档位。',
      invalidSetting: '该值超出允许范围。',
      rangeHint: '允许范围：{min}-{max}。',
      listTooLong: '条目过多（最多 {max} 条）。',
      invalidPath: '只接受绝对路径（最多 {max} 条）。',
      invalidPort: '端口必须是 1 到 65535 之间的整数（最多 {max} 个）。',
      emptyListHint: '空——沿用出厂列表。',
      loading: '正在加载…',
      saving: '正在保存…',
      saved: '已保存。',
      saveFailed: '保存失败，请检查标红的字段。',
      loadFailed: '无法加载本机能力设置。',
      retry: '重试',
      errors: {
        shell_disabled: '本机命令已关闭，请在“设置 › 本机与网络访问”中开启。',
        shell_busy: '还有一条命令正在运行，请稍后再试。',
        shell_spawn_failed: '命令无法启动，可能被杀毒软件或安全策略拦截了解释器。',
        path_forbidden: '该路径不在这个工具可用的目录内。',
        edit_not_unique: '待替换文本出现了多次，请改得更精确，或允许全部替换。',
        host_file_too_large: '该文件超过本机写入上限。',
        egress_disabled: '直接联网已在设置中关闭。',
        egress_budget_exceeded: '本回合的联网额度已用完。可以继续剪辑，或发送新消息。',
        egress_rate_limited: '这一分钟的网络请求过多，请稍后重试。',
        http_write_unsupported: '只支持 GET 与 HEAD 请求。',
        proxy_config_invalid: '已保存的代理地址非法，请在“网络与研究”里修正。',
        dns_answer_non_global: '该主机解析到的地址不是公网地址，被“严格”档拒绝。',
        dns_no_answer: '该主机没有解析出任何地址。',
        port_not_allowed: '该端口不在允许集合内。',
        invalid_url: '地址无法解析，请给出完整的 http(s) 地址。',
        invalid_argument: '请求参数不合法，请核对参数。',
        not_found: '该文件或目录不存在。',
        fs_disabled: '文件工具已在设置里关闭。',
        material_not_ready: '下载没有完成，未写入任何素材。',
        download_failed: '上游下载失败（状态码或网络问题）。',
        binary_file: '该文件是二进制，不是文本。',
        workspace_file_too_large: '该文件超过工作区单文件上限。',
        workspace_quota_exceeded: '工作区配额已满，请先删除文件。',
        material_not_materialized: '该素材还没有本地文件，请先导入再使用。',
        unsupported_media_type: '这里不接受该媒体类型。',
        url_forbidden: '策略禁止了该 URL 的网络访问。',
      },
    },
    // END agentHost
    agentVision: {
      title: '视觉审阅',
      description: '画面审阅、时间线自检、成品探测',
      sectionStatus: '状态',
      sectionCapabilities: '能力开关',
      sectionModel: '模型与出口',
      sectionLimits: '预算与限制',
      sectionUsage: '今日用量',
      sectionRules: '自检规则',
      statusAvailable: '可用',
      statusDisabled: '已关闭',
      notConfigured: '还没有视觉模型。分配一个之前，画面审阅与成品自检的视觉部分都不可用。',
      statusUnavailable: '不可用',
      refresh: '刷新状态',
      openModelSettings: '前往 模型设置 › 功能分配 › 视觉',
      loading: '正在加载…',
      saving: '正在保存…',
      saved: '已保存。',
      saveFailed: '保存失败，请检查标红的字段。',
      loadFailed: '无法加载视觉审阅配置。',
      retry: '重试',
      invalidSetting: '该值超出允许范围。',
      rangeHint: '允许范围：{min}-{max}。',
      enabled: '启用视觉审阅',
      enabledHint: '压缩后的画面会发送到你配置的视觉模型服务商。关掉之后 Agent 不再看图，剪辑与时间线自检照常。',
      probeEnabled: '成品探测（FFmpeg）',
      probeEnabledHint: '对已导出的成片做技术测量：时长、分辨率、黑帧、静音、响度。关掉等于跳过全部技术项。',
      visualSpotCheck: '视觉抽检',
      visualSpotCheckHint: '抽取成片的几帧送去视觉模型。关掉之后只保留技术探测。',
      lintAlwaysOn: 'check_timeline 是本地静态检查：不联网、不产生费用，上面的开关关掉也照常运行。它本身没有开关——关掉只会让没查过的时间线看起来“通过”。',
      egressNote: '视觉审阅会把所选画面压缩后发送到你配置的视觉模型服务商；缓存只保存在本机。',
      modelResolved: '当前解析到的模型',
      sourceDatabase: '来自模型设置',
      sourceEnvironment: '来自环境变量',
      maxImageSidePx: '图像最长边（像素）',
      maxImagesPerCall: '单次图片数',
      maxImageBytes: '单张图片字节上限',
      frameSampleCount: '单次抽帧数',
      dailyCallCap: '每日调用上限',
      dailyImageCap: '每日图片上限',
      requestTimeoutSeconds: '请求超时（秒）',
      cacheTtlDays: '缓存保留天数（0 = 不留缓存）',
      usageCalls: '调用',
      usageImages: '图片',
      usageFailures: '失败',
      cacheClear: '清空观察缓存',
      cacheClearConfirm: '确定清空视觉观察缓存？',
      cacheClearConfirmBody: '缓存结果属于本项目。下次审阅会重新调用模型，并计入当日配额。',
      cacheCleared: '缓存已清空。',
      rulesWhy: '16 条自检规则每次都会全部运行。不提供逐条开关：关掉某条会造成“自检通过”的假象——报告写着全部通过，而那条规则从未运行。',
      lintTitle: '自检',
      lintSummary: '{blockers} 阻塞 · {warnings} 警告',
      lintAllPassed: '全部 {count} 项通过',
      lintTruncated: '还有 {count} 条问题未列出。',
      lintFix: '用 {tool} 修复',
      lintFixMessage: '按自检结果修复：{ref}',
      severityBlocker: '阻塞',
      severityWarning: '警告',
      severityNote: '提示',
      exportTitle: '成品自检',
      exportDuration: '时长',
      exportResolution: '分辨率',
      exportAudio: '音轨',
      exportAudioYes: '有',
      exportAudioNo: '无',
      exportBlackFrames: '黑帧',
      exportSilenceSegments: '静音段',
      exportLoudness: '响度 I',
      exportTruePeak: '真峰值',
      exportSkipped: '未检测：{item}',
      visionTitle: '画面审阅',
      visionVerdictPass: '通过',
      visionVerdictConcern: '有疑虑',
      visionVerdictFail: '不通过',
      visionExpand: '展开',
      visionTextLines: '图内文字（{count} 行）',
      visionEgress: '画面已发送至视觉模型',
      visionCached: '缓存命中',
      visionOpenSettings: '打开视觉审阅设置',
      errors: {
        vision_disabled: '视觉审阅已在“设置 › 视觉审阅”中关闭。',
        vision_unavailable: '还没有配置视觉模型，请在“设置 › 模型设置”中分配。',
        vision_quota_exceeded: '今日视觉审阅额度已用尽，请在设置中提高每日上限或明日再试。',
        model_not_multimodal: '当前模型不接受图片，请在“设置 › 模型设置”中换成视觉模型。',
        model_failed: '视觉模型拒绝了这次请求，请重试或换一个模型。',
        model_timeout: '视觉模型响应过慢，请求已被终止。',
        source_not_found: '该图片已不存在，请重新导入或换一张。',
        source_unsupported: '不支持该图片来源。',
        image_too_large: '图片过大，无法审阅。',
        image_invalid: '图片无法解码。',
        image_encode_failed: '图片无法压缩到适合视觉模型的大小。',
        ffmpeg_unavailable: '缺少 FFmpeg，技术探测已跳过。安装/重新安装桌面应用（内置 FFmpeg）后恢复。',
        composition_not_found: '成片已不可探测（应用重启或超过 1 小时）。请重新导出，然后立刻让我自检。',
        observation_not_found: '该观察记录已过期。',
        request_too_large: '请求体过大。',
        storage_unavailable: '结果无法写入磁盘；上面的摘要仍然有效。',
        invalid_argument: '请求被拒绝，请检查参数。',
        internal: '出现内部错误，请重试。',
      },
      lint: {
        missing_material: '素材缺失',
        clip_bounds: '片段没有可播放区间',
        item_overlap: '同轨片段重叠',
        subtitle_overflow: '字幕超出画面',
        subtitle_overlap: '字幕时间重叠',
        subtitle_style_drift: '字幕使用默认样式',
        track_hidden: '轨道被隐藏',
        audio_gap: '这段画面下没有音频',
        volume_out_of_range: '音量过高',
        upscale_blur: '素材被放大而模糊',
        static_image_too_long: '静态图片停留过长',
        timeline_gap: '片段之间有空档',
        cover_not_applied: '封面未应用到时间线',
        duration_mismatch: '总时长与片段不一致',
        timeline_empty: '时间线为空',
        web_material_license_unknown: '网络素材未声明授权',
        realtime_material_missing: '没有来自真实页面的实时素材',
        stock_substitute_unlabeled: '库存替身未申报理由',
        capture_time_missing: '未记录抓取时间',
      },
      // 实时素材披露：只在对应阻断项出现时渲染（QualityReportCard）。
      sourcingRealtimeMissing: '你要求的是实时/真实素材，但时间线上没有任何一条来自真实页面的抓取。',
      sourcingStockSubstituted: '部分库存素材替代了真实素材。要么去抓真实页面，要么明确告诉用户为什么用了库存。',
    },
    webResearch: {
      proxyMode: '代理模式',
      proxy_auto: '自动',
      proxy_direct: '直连',
      proxy_custom: '自定义',
      proxyHelp:
        '自动：自定义地址 > 系统/环境代理 > 直连；直连保留全量 IP 校验；' +
        '自定义仅使用下方地址。',
      customProxyUrl: '自定义代理地址（http://host:port）',
      invalidProxyUrl: '代理地址须为 http(s)://host:port（可含认证信息）。',
      coverageSummary: '原文 {page_text} · 摘要 {search_snippet} · 未取得 {unavailable}',
      sourcePageText: '已读取原文',
      sourceSnippet: '仅搜索摘要',
      sourceUnavailable: '未取得内容',
      sourceUnrecorded: '读取情况未记录',
      factIncludesSnippet: '含搜索摘要',
      qualityFullText: '已读取所列来源正文，内容仍需核实',
      qualityMixed: '已读取部分原文，其他来源仅有摘要或未取得内容',
      qualitySnippetsOnly: '仅取得搜索摘要，尚未读取来源原文',
      qualityNone: '未取得可引用资料',
      modelSynthesisSucceeded: '资料整理：{model}',
      modelSynthesisFallback: '资料整理未完成，已保留来源摘录',
      modelQueryOnly: '已生成搜索查询，报告使用来源摘录',
      modelDisabled: '来源摘录可供主模型使用',
      modelUnknown: '资料整理模型状态未记录',
      modelConfiguration: '检查资料整理模型配置',
      modelBusy: '模型暂时繁忙',
      modelInvalid: '模型响应无效',
      modelTimeout: '整理超时',
      modelFailed: '资料整理未完成',
      citationMissing: '引用缺失',
  "configurationHint": "请前往设置 → 网络与研究，配置搜索凭证及模型功能分配。",
  "saveCredentialsFirst": "请先保存搜索凭证",
  "credentialsRejected": "搜索服务拒绝了凭证，请检查后重新保存",
  "searchRateLimited": "搜索请求过于频繁，请稍后重试",
  "searchQuotaExceeded": "搜索服务额度不足，请检查服务商账户",
  "searchResponseInvalid": "搜索服务返回异常，请稍后重试",
  "searchTimeout": "搜索服务响应超时，请稍后重试",
  "browserTimeout": "浏览器打开超时（没拿到页面），可重试或换一个站点",
  "blockedRepeat": "同一请求已失败过",
  "searchConnectionFailed": "无法连接搜索服务，请检查网络",
  "connectionBusy": "连接测试繁忙，请稍后再试",
  "searchConfigured": "已配置",
  "segmentOff": "已关闭",
  "capabilityUnavailable": "状态暂不可用",
  "searchNotConfigured": "未配置——请填写搜索密钥",
  "capabilityEnvironmentUnavailable": "当前环境不提供该能力",
  "configureKeys": "去填写密钥",
  "egress": "网络出口",
  "egressSettings": "设置中的自定义代理",
  "egressEnv": "环境变量代理",
  "egressSystem": "应用检测到的系统代理",
  "egressDirect": "直连",
  "egressInvalid": "已保存的代理地址无效，请在下方修正",
  "refreshStatus": "刷新状态",
  "settingsLoadFailed": "设置读取失败，请重试后再进行修改。",
  "retry": "重试",
  "capabilityDisabled": "此网络能力已在设置中关闭。",
  "runLost": "应用重启导致本次研究会话结束；剪辑不受影响，可再次发起研究。",
  "title": "网络与研究",
  "description": "检索来源、阅读公开网页并导入本地素材。",
  "enabled": "启用网络研究",
  "search": "网络检索",
  "browser": "动态网页",
  "downloads": "本地下载",
  "available": "可用",
  "unavailable": "不可用",
  "disabled": "网络研究已关闭，剪辑工具仍可使用。",
  "offline": "网络研究暂不可用，剪辑工具仍可使用。",
  "credentials": "搜索凭证",
  "credentialsHelp": "已保存密钥不会回显。输入最多五个新密钥，用逗号分隔。",
  "newKeys": "新搜索密钥",
  "updateCredentials": "更新凭证",
  "clearCredentials": "清除凭证",
  "credentialsSaved": "凭证已保存",
  "credentialsCleared": "凭证已清除，环境变量回落已禁用。",
  "configured": "已保存凭证：{count} 个",
  "notConfigured": "尚未配置搜索凭证",
  "invalidKeys": "请输入一至五个密钥，每个不超过 512 个字符。",
  "test": "测试已保存连接",
  "testing": "正在测试连接…",
  "connected": "连接成功",
  "failed": "操作失败，请重试。",
  "save": "保存",
  "saved": "设置已保存",
  "saving": "正在保存…",
  "reset": "恢复默认",
  "resetHelp": "恢复默认会重新启用环境变量凭证继承。",
  "resetDone": "已恢复默认设置",
  "loading": "正在加载…",
  "browsing": "浏览与下载",
  "browserEnabled": "启用公开网页浏览",
  "downloadsEnabled": "启用素材下载",
  "robots": "遵守网站 robots 规则",
  "browserLimits": "仅浏览公开网页。依赖 Cookie、POST API 或 Service Worker 的页面可能无法使用。不支持登录、上传和支付。",
  "model": "资料整理模型",
  "useModel": "使用辅助资料整理模型",
  "mainModel": "当前由主模型整合",
  "configureModel": "配置模型功能分配",
  "modelFallback": "研究分配 → 研究环境配置 → 快速模型分配/环境配置 → 聊天模型分配/环境配置。显式无效配置会报告错误。",
  "modelSource": "实际使用模型",
  "advanced": "高级资源限额",
  "mainContext": "剪辑主模型上下文窗口",
  "researchContext": "资料整理模型上下文窗口",
  "concurrency": "网络请求并发数",
  "sources": "最大来源数",
  "retention": "研究资料保留天数",
  "invalidNumber": "请输入 {min} 至 {max} 之间的整数。",
  "searching": "正在检索",
  "reading": "正在阅读",
  "downloading": "正在下载",
  "imported": "已导入",
  "reused": "素材已在库中",
  "stopped": "已停止",
  "configuration": "需要配置",
  "completed": "已完成",
  "noResults": "未找到结果",
  "blocked": "网站或网络策略拒绝了本次请求。",
  "error": "研究失败，请重试。",
  "preview": "预览截图",
  "closePreview": "关闭预览",
  "readMore": "精读已保存资料",
  "expired": "资料已不可用，请重新获取来源。",
  "licenseUnknown": "授权信息未提供",
  "licenseDeclared": "来源已声明授权信息",
  "retrieved": "获取时间",
  "uncertainties": "未确定事项",
  "partial": "研究尚未完成，已保留可用来源。",
  "sourceList": "来源",
  "localPreview": "本地素材预览",
  "reason": {
    "proxy_config_invalid": "代理地址非法，本次请求没有可用的出口",
    "url_too_long": "URL 过长",
    "url_control_char": "URL 含控制字符",
    "invalid_url": "URL 无法解析，请给出完整的 http(s) 地址",
    "scheme_not_allowed": "只允许 http 与 https 地址",
    "userinfo_not_allowed": "带用户名或口令的 URL 一律拒绝",
    "port_not_allowed": "该端口不在允许集合内",
    "host_denied": "该主机在拒绝列表里",
    "host_literal_non_global": "该主机写成了私网、回环或链路本地地址",
    "dns_no_answer": "该主机没有解析出任何地址",
    "dns_answer_non_global": "该主机解析到的不是公网地址",
    "robots_disallowed": "该站点的 robots.txt 不允许本次请求",
    "robots_unavailable": "读不到 robots.txt，本次请求被跳过"
  },
  "tools": {
    "web_search": "搜索网络",
    "web_fetch": "阅读网页",
    "web_research": "研究主题",
    "extract_web_images": "发现网络图片",
    "fetch_web_image": "导入网络图片",
    "download_web_media": "下载网络素材",
    "browser_open": "打开浏览器",
    "browser_read": "读取浏览器",
    "browser_act": "操作网页",
    "browser_close": "关闭浏览器",
    "read_research_artifact": "精读研究资料"
  }
},
    coverStudio: {
      previewCheck: '画面检查',
      checkingPreview: '正在检查画面…',
      previewReady: '画面检查通过',
      previewBlocked: '还需要完成以下内容',
      editField: '编辑{field}',
      retryCheck: '重试检查',
      readinessReasons: {
        'content-empty': '请填写标题或副标题',
        'background-required': '请选择一张背景图片',
        'background-missing': '当前背景资源不可用，请重新选择图片',
        'background-unreadable': '背景暂时无法读取，请重试或更换图片',
        'font-unavailable': '字体尚未就绪，请重试画面检查',
        'text-overflow': '{field}超出排版范围，请缩短文字或调整排版',
      },
      "images": "图片",
      "recentRevisions": "最近成品",
      "emptyImages": "上传背景，或生成第一张图片",
      "emptyRevisions": "应用或下载封面后，成品会保存在这里",
      "usedInVideo": "视频正在使用",
      "videoUsing": "视频使用",
      "restoreDraft": "载入为草稿",
      "undoRestore": "撤销载入",
      "restoreReflow": "已按当前画布重新排版，应用时将生成新成品",
      "backgroundMissing": "原背景已丢失，可下载成品后重新上传",
      "pngUnavailable": "成品文件不可读取",
      "referencedUnavailable": "视频引用的成品不可读取",
      "retryRevision": "重试读取",
      "comparisonUnavailable": "暂时无法比较",
      "capabilityUnknown": "暂时无法确认模型配置",
      "refreshResources": "刷新资源",
      "refreshStatus": "立即刷新",
      "connectionRetrying": "暂时无法获取生成进度，正在重试",
      "jobUnavailable": "部分生成任务暂时无法读取",
      "preparing": "正在准备成品…",
      "preparingDownload": "准备下载…",
      "restoring": "正在载入草稿…",
      "submittingGeneration": "正在提交生成…",
      "submissionUnknown": "尚未确认是否已提交",
      "resumeSubmission": "恢复此次提交",
      "cancelSubmission": "取消此次提交",
      "retrySave": "重试保存",
      "useLocal": "保留我的草稿",
      "useServer": "使用已保存草稿",
      "replaceLocalWarning": "使用已保存草稿将替换当前本地输入。",
      "draftConflict": "草稿已被另一项操作更新",
      "operationStale": "封面已更新，请按当前内容重试",
      "saveFailed": "草稿尚未保存，输入仍保留",
      "resourceFailed": "暂时无法刷新",
      "importFailed": "背景未导入，当前封面未改变",
      "chooseImage": "重新选择图片",
      "regenerate": "按当前设置重新生成",
      "regenerateNotice": "重新生成可能再次消耗额度。",
      "unknownFailure": "操作未完成，草稿仍保留",
      "dismiss": "关闭提示",
      "collapseResources": "收起资源",
      "expandResources": "展开资源",
      "revisionDetails": "成品详情",
      "unknownDate": "创建时间未知",
      "imageImported": "图片已导入，可在图片区选择",
      "imageImportFailed": "较早的图片导入失败，当前背景仍保留，可重新选择图片",
      "title": "封面工作室",
      "back": "返回剪辑",
      "create": "制作封面",
      "editCover": "编辑封面",
      "setDuration": "设置时长",
      "removeCollapse": "移除并收拢正文",
      "removeOnly": "仅移除，保留正文时间",
      "exportHidden": "封面轨道已隐藏",
      "exportVisible": "导出当前可见内容",
      "exportInvalid": "请先修复封面再导出",
      "exportCurrent": "导出已应用版本",
      "noCover": "未设置封面",
      "appliedVersion": "已应用版本",
      "html": "HTML 排版",
      "ai": "AI 生图",
      "mixed": "混合",
      "templates": "模板",
      "editorial": "编辑精选",
      "cinematic": "电影叙事",
      "knowledge": "知识课堂",
      "product": "产品聚焦",
      "bold": "大字观点",
      "content": "内容",
      "titleField": "标题",
      "subtitle": "副标题",
      "label": "标签",
      "font": "字体",
      "fontSize": "标题字号",
      "align": "对齐",
      "textColor": "文字颜色",
      "accentColor": "强调色",
      "background": "背景",
      "solid": "纯色",
      "gradient": "渐变",
      "asset": "图片",
      "upload": "上传图片",
      "frame": "使用进入时画面",
      "frameUnavailable": "暂无可用预览帧，仍可使用模板制作。",
      "material": "使用项目图片",
      "focusX": "水平焦点",
      "focusY": "垂直焦点",
      "prompt": "描述想要的画面",
      "count": "图片数量",
      "generate": "生成图片",
      "cancel": "取消生成",
      "generationNotice": "取消会停止本地使用；供应商可能仍会计费。",
      "partialGeneration": "部分图片未能生成或保存，已成功的图片仍可使用。",
      "missingKey": "尚未配置生图凭据，HTML 排版可离线使用。",
      "settings": "模型设置",
      "duration": "封面时长（秒）",
      "apply": "应用到视频",
      "download": "下载 PNG",
      "safeArea": "安全区",
      "loading": "正在加载封面…",
      "saved": "已保存草稿",
      "saving": "正在保存草稿…",
      "unsaved": "草稿尚未保存",
      "updated": "草稿有更新 · 视频仍使用已应用版本",
      "applied": "已应用到时间轴",
      "applying": "正在准备封面…",
      "retry": "重试",
      "reload": "加载服务端版本",
      "overwrite": "用本地内容覆盖最新版本",
      "overflow": "请缩短文字或减小标题字号。",
      "notReady": "请先选择图片并填写文字。",
      "candidate": "候选",
      "selected": "已选中",
      "ready": "图片已就绪",
      "queued": "排队中",
      "running": "生图中",
      "downloading": "正在保存图片",
      "elapsed": "已等待 {seconds} 秒",
      "succeeded": "图片已就绪",
      "failed": "生成失败",
      "cancelled": "已取消",
      "interrupted": "任务已中断，请手动重新生成",
      "properties": "属性",
      "close": "关闭",
      "emptyTitle": "输入标题",
      "legacy": "导入已有封面",
      "original": "当前图片",
      "rebuild": "重建片头",
      "rebuildHint": "保留正文当前时间，移除调整过的封面，再将正文整体后移新封面时长。",
      "rebuildConfirm": "确认重建片头",
      "savedProjectPending": "已应用到当前编辑器 · 工程保存待确认",
      "generationResolution": "生成背景可能放大至输出尺寸，不代表原生高分辨率。",
      "undoTemplate": "撤销模板更换",
      "preview": "放大预览",
      "fit": "适应预览",
      "newImageReady": "新图片已就绪，请选择候选使用。",
      "noCredentials": "可使用 HTML 排版，或先配置生图服务。",
      "error": "封面操作失败",
      "secondsAdded": "秒片头",
      "submitted": "已提交",
      "image_ready": "图片就绪",
      "not_applied": "就绪，待应用",
      "cancel_unconfirmed": "取消尚未确认",
      "locate": "定位到轨道",
      "errors": {
            "COVER_VERSION_CONFLICT": "草稿已在别处修改，本地输入已保留。",
            "COVER_REQUEST_CONFLICT": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_DRAFT_NOT_READY": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_SERVER_DRAFT_MISSING": "服务端没有可载入的草稿，本地输入已保留",
            "COVER_ASSET_MISSING": "封面图片缺失，请重新选择图片。",
            "COVER_INVALID_ASSET": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_RENDER_FAILED": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_TEXT_OVERFLOW": "文字超出排版范围，请缩短文字或调整排版。",
            "COVER_FONT_UNAVAILABLE": "字体尚未就绪，请重试画面检查。",
            "COVER_BACKGROUND_UNREADABLE": "背景暂时无法读取，请重试或更换图片。",
            "COVER_GENERATION_FAILED": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_GENERATION_TIMEOUT": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_GENERATION_INTERRUPTED": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_QUEUE_FULL": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_TIMELINE_CONFLICT": "请完成拖动、解锁相关轨道，并检查片头区间。",
            "COVER_PROJECT_CHANGED": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_ASPECT_MISMATCH": "封面与项目比例不同，请重新应用草稿。",
            "COVER_EXPORT_FAILED": "封面操作失败，草稿已保留，请检查后重试。",
            "COVER_V2_ACTIVE": "封面操作失败，草稿已保留，请检查后重试。"
      },
      "cover": "封面",
      "importTitle": "导入时间轴",
      "importMode": "导入方式",
      "importReplace": "替换当前时间轴",
      "importAppend": "追加到正文末尾",
      "importAppendNotice": "导入封面已作为普通图片加入正文",
      "importConfirm": "导入"
},
    ttsErrors: {
      summary: {
        TTS_INSUFFICIENT_BALANCE: '语音服务余额不足或已欠费。',
        TTS_RATE_LIMITED: '语音请求过于频繁或并发超限。',
        TTS_QUOTA_EXHAUSTED: '语音服务额度已用完。',
        TTS_AUTH_FAILED: '语音服务凭据无效。',
        TTS_VOICE_UNAVAILABLE: '当前音色不可用。',
        TTS_PERMISSION_DENIED: '语音服务或音色未获授权。',
        TTS_INVALID_REQUEST: '语音请求参数无效。',
        TTS_TIMEOUT: '语音服务响应超时。',
        TTS_NETWORK_ERROR: '无法连接语音服务。',
        TTS_PROVIDER_ERROR: '语音服务返回错误。',
        TTS_INVALID_RESPONSE: '语音服务返回了无效数据。',
        TTS_LOCAL_IO_ERROR: '无法保存语音文件。',
        TTS_UNKNOWN_ERROR: '语音生成失败，服务未返回可识别的原因。',
        TTS_CONFIG_MISSING: '尚未配置语音服务凭据。',
        TTS_BACKEND_TIMEOUT: '本地语音处理等待超时，生成结果尚未确认。',
        TTS_BACKEND_UNAVAILABLE: '本地语音服务不可用。',
      },
      action: {
        TTS_INSUFFICIENT_BALANCE: '请在火山引擎控制台充值后重试。',
        TTS_RATE_LIMITED: '请稍后重试。',
        TTS_QUOTA_EXHAUSTED: '请检查资源包或开通相应服务。',
        TTS_AUTH_FAILED: '请在设置中检查 TTS API Key。',
        TTS_VOICE_UNAVAILABLE: '请检查音色与所选资源是否匹配。',
        TTS_PERMISSION_DENIED: '请检查服务开通状态及音色权限。',
        TTS_INVALID_REQUEST: '请检查文本、音色和语速。',
        TTS_TIMEOUT: '请稍后重试。',
        TTS_NETWORK_ERROR: '请检查网络后重试。',
        TTS_PROVIDER_ERROR: '请查看诊断信息后重试。',
        TTS_INVALID_RESPONSE: '请稍后重试；若持续失败，请检查语音服务配置。',
        TTS_LOCAL_IO_ERROR: '请检查存储空间和目录权限。',
        TTS_UNKNOWN_ERROR: '请查看失败步骤的诊断信息。',
        TTS_CONFIG_MISSING: '请在设置中配置 TTS 凭据。',
        TTS_BACKEND_TIMEOUT: '请先检查是否已生成素材，再决定是否重新生成。',
        TTS_BACKEND_UNAVAILABLE: '请检查桌面本地服务，必要时重启应用。',
      },
      clientTimeout: '语音请求等待超时，生成结果尚未确认。',
      diagnostics: '诊断信息',
      providerMessage: '服务原文',
      errorCode: '错误类别',
      providerCode: '服务错误码',
      requestId: '请求 ID',
      attempts: '实际尝试次数',
      source: '错误来源',
      httpStatus: 'HTTP 状态',
      voiceFallback: '已尝试默认音色',
      partial: '部分完成',
      partialSummary: '成功 {successful}/{total} 段，{failed} 段失败',
      segmentFailure: '第 {index} 段',
      sources: {
        provider: '语音服务',
        backend: '本地服务',
        client: '助手请求',
        local: '本地配置或文件',
      },
    },
    common: {
      newTask: '新建任务',
      privacy: '隐私',
      terms: '条款',
      support: '支持',
      close: '关闭',
      closeTab: '关闭标签 {title}',
      cancel: '取消',
      confirm: '确定',
      colon: '：',
      retry: '重试',
      relativeTime: { justNow: '刚刚', today: '今天' },
    },
    header: {
      languageSelector: '语言',
      english: 'English',
      chinese: '中文',
      switchToLightMode: '切换到亮色模式',
      switchToDarkMode: '切换到暗色模式',
    },
    adminSettings: {
      groupApp: '应用',
      groupAi: 'AI 能力',
      groupMedia: '媒体与工具',
      general: '通用',
      generalDesc: '语言与外观',
      language: '语言',
      theme: '外观',
      lightTheme: '浅色',
      darkTheme: '深色',
      autoTheme: '跟随系统',
      generalAutoSaveNote: '修改立即生效，并保存在本机。',
      title: '管理员设置',
      subtitle: '管理系统设置和用户',
      searchSettings: '搜索设置',
      searchSettingsPlaceholder: '搜索设置项…',
      noMatchingSettings: '没有匹配的设置项。',
      clearSearch: '清除搜索',
      inactive: '未激活',
      edit: '编辑',
      delete: '删除',
      loading: '加载中...',
      cancel: '取消',
      modelSettings: '模型设置',
      modelSettingsDesc: '为每个功能配置AI模型',
      integrationsSettings: '服务与素材库',
      integrationsSettingsDesc: '配置语音、字幕、AI 生成与素材库的凭证',
      modelChat: '主聊天',
      modelFast: '快速LLM',
      modelVideoCut: '视频剪辑',
      modelVision: '视觉',
      modelCoding: '编程',
      modelPreset: '预设模型',
      modelCustom: '自定义模型',
      modelProvider: '供应商',
      modelName: '模型名称',
      modelApiUrl: 'API 地址',
      modelApiKey: 'API 密钥',
      modelApiKeyPlaceholder: '输入API密钥',
      modelTemperature: '温度',
      modelMaxTokens: '最大Token数',
      modelTestConnection: '测试连接',
      modelTesting: '测试中...',
      modelTestSuccess: '连接成功',
      modelTestFailed: '连接失败',
      modelSave: '保存',
      modelSaving: '保存中...',
      modelSaveSuccess: '模型设置已保存',
      modelSaveError: '保存模型设置失败',
      modelUsingEnv: '使用默认配置',
      modelUsingDb: '已自定义配置',
      modelDomestic: '国内',
      modelInternational: '国际',
      modelResetToDefault: '恢复默认',
      modelParameters: '参数',
      modelSelectProvider: '选择供应商',
      modelSelectModel: '选择模型',
      modelApiUrlPlaceholder: 'https://api.example.com/v1',
      modelNamePlaceholder: '输入模型名称',
      modelFetchModels: '获取模型列表',
      modelFetchingModels: '获取中...',
      modelFetchModelsError: '获取模型列表失败',
      modelNoModelsFound: '未找到模型',
      modelFetchModelsHint: '输入API密钥后点击获取模型列表',
      modelOrInputManually: '或手动输入',
      // Two-layer model settings
      modelProviders: '供应商管理',
      modelProvidersDesc: '配置 AI 模型供应商的 API 凭证',
      modelAddProvider: '添加供应商',
      modelEditProvider: '编辑供应商',
      modelDeleteProvider: '删除供应商',
      modelDeleteProviderConfirm: '确定删除此供应商？关联的功能配置也会被移除。',
      modelProviderName: '供应商名称',
      modelProviderNamePlaceholder: '例如：我的 DeepSeek 账号',
      modelProviderType: '供应商类型',
      modelProviderSaved: '供应商已保存',
      modelProviderDeleted: '供应商已删除',
      modelProviderCreateError: '保存供应商失败',
      modelAssignments: '功能模型分配',
      modelAssignmentsDesc: '为不同功能选择要使用的模型',
      modelNoProviders: '尚未配置供应商，请先添加',
      modelProviderInUse: '此供应商正被以下功能使用',
      modelAssignmentSaved: '分配已保存',
      modelAssignmentDeleted: '分配已删除',
      // Model settings quick-start empty states (desktop-config-free-startup)
      modelQuickStartTitle: '快速开始',
      modelQuickStartDesc: '三步接入 AI 模型，解锁对话、混剪与视觉理解能力。',
      modelQuickStartAddProvider: '添加服务商',
      modelAssignmentsNeedProvider: '先添加一个服务商，再为各功能分配模型。',
      modelAssignmentsGoProviders: '去添加服务商',
      // Tab layout & provider enhancements
      tabProviders: '供应商管理',
      tabAssignments: '模型分配',
      tabAdvanced: '高级设置',
      apiFormat: 'API 格式',
      apiFormatAuto: '自动检测',
      apiFormatOpenai: 'OpenAI 格式',
      apiFormatAnthropic: 'Anthropic 格式',
      defaultModels: '预置模型',
      effectiveConfig: '当前生效配置',
      configSource: '配置来源',
      configFromDb: '数据库',
      configFromEnv: '环境变量',
      envFallbackDesc: '未配置数据库分配时，系统使用环境变量作为回退。',
      envFallbackTitle: '环境变量回退参考',
      envVarFunctionType: '功能类型',
      envVarPrefix: '环境变量前缀',
      envVarUrlKey: 'URL 变量',
      envVarApiKeyKey: 'API Key 变量',
      envVarModelKey: '模型变量',
      envVarDescription: '说明',
      envVarChatDesc: '主聊天模型',
      envVarFastDesc: '快速操作模型',
      envVarVideoCutDesc: '视频剪辑模型',
      envVarVisionDesc: '视觉语言模型',
      envVarCodingDesc: '编程助手模型',
      effectiveConfigDesc: '展示每个功能类型当前生效的配置，来源于数据库分配或环境变量回退。',
      effectiveConfigRefresh: '刷新',
      effectiveConfigLoading: '加载配置中...',
      effectiveConfigUrl: '供应商 / URL',
      effectiveConfigModel: '模型',
      effectiveConfigSource: '来源',
      effectiveConfigNotConfigured: '未配置',
      effectiveConfigErrorBadge: '获取失败',
      effectiveConfigErrorDesc: '未能获取该功能类型的实际生效配置，请检查后端连接或刷新重试。',
      testConnectionFormat: '测试连接格式',
      modelInfo: '模型信息',
      formatUsed: '使用的格式',
      providerCard: '供应商卡片',
      modelApiKeyRequired: 'API Key 不能为空',
      modelDeleteProviderError: '删除供应商失败',
      modelModelsFound: '个模型已获取',
      modelKeyNotSet: '未设置',
      modelRequestFailed: '请求失败',
      confirmDelete: '删除',
      cancelDelete: '取消',
      deleting: '删除中...',
      saving: '保存中...',
      save: '保存',
      // Settings panels - shared
      settingsUnsaved: '有未保存的更改',
      settingsSaveSuccess: '设置保存成功',
      settingsSaveError: '保存设置失败',
      settingsResetSuccess: '设置已恢复为默认值',
      settingsResetError: '恢复默认值失败',
      settingsRestoreDefaults: '恢复默认值',
      settingsResetting: '恢复中...',
      settingsResetConfirmTitle: '恢复默认值',
      settingsResetConfirmMessage: '确定要将此类别的所有设置恢复为默认值吗？此操作无法撤销。',
      settingsLogging: '日志配置',
      settingsVerboseLog: '启用详细日志',
      settingsProgressInterval: '进度记录间隔',
      settingsLogLevel: '日志级别',
      // TTS Settings
      ttsSettings: 'TTS 设置',
      ttsSettingsDesc: '配置文本转语音的并发、重试、限制和声音列表',
      ttsConcurrency: '并发与超时',
      ttsConcurrencyDesc: '控制并发线程数和超时设置',
      ttsConcurrentThreads: '并发线程数',
      ttsMaxConcurrentThreads: '最大并发线程数',
      ttsConcurrencyInvariantError: '并发线程数不能超过最大并发线程数。',
      ttsRequestTimeout: '单请求超时（秒）',
      ttsBatchTimeout: '批处理总超时（秒）',
      ttsRetry: '重试配置',
      ttsRetryDesc: '控制失败 TTS 请求的重试行为',
      ttsMaxRetries: '最大重试次数',
      ttsRetryDelay: '重试间隔（秒）',
      ttsBackoffFactor: '退避因子',
      ttsLimits: '资源限制',
      ttsLimitsDesc: '设置批处理的最大值',
      ttsMaxSegments: '每批最大段数',
      ttsMaxCharsPerSegment: '每段最大字符数',
      ttsMaxTotalChars: '总最大字符数',
      ttsVoices: '声音列表',
      ttsVoicesDesc: '按分类管理可用的 TTS 声音',
      // Voice list editor
      voiceSearch: '搜索声音...',
      voiceAllCategories: '全部分类',
      voiceAllGenders: '全部性别',
      voiceMale: '男声',
      voiceFemale: '女声',
      voiceAdd: '添加声音',
      voiceEdit: '编辑声音',
      voiceDelete: '删除',
      voiceTotal: '总计',
      voiceNoResults: '没有找到匹配的声音',
      voiceValue: '声音 ID',
      voiceLabel: '显示名称',
      voiceCategory: '分类',
      voiceGender: '性别',
      voiceLanguage: '语言',
      voiceDescription: '描述',
      voiceCatGeneral: '通用场景',
      voiceCatDialect: '方言',
      voiceCatRoleplay: '角色扮演',
      voiceCatNarration: '旁白',
      voiceCatAudiobook: '有声书',
      // YouTube Settings
      youtubeSettings: 'YouTube 设置',
      youtubeSettingsDesc: '配置 YouTube 下载、上传、质量和文件管理',
      ytDownload: '下载配置',
      ytRuntime: 'YouTube 下载组件',
      ytRuntimeDesc: '后台自动安装兼容的官方更新；正在执行的下载继续使用原版本。',
      ytCheckUpdates: '检查更新',
      ytStatusError: '无法读取更新状态，请检查连接后重试。',
      ytActiveVersion: '实际使用版本',
      ytAvailableVersion: '发现的新版本',
      ytLastChecked: '最近检查',
      ytLastUpdated: '最近成功更新',
      ytRuntimeStates: { checking: '正在检查', installing: '正在安装', ready: '可用', error: '更新失败，已保留当前版本', activated: '已激活', no_update: '已是最新版本', update_failed: '更新失败', activation_failed: '激活失败' },
      ytDownloadDesc: '配置下载并发数和超时',
      ytMaxConcurrent: '最大并发下载数',
      ytTimeout: '下载超时（秒）',
      ytMaxRetries: '最大重试次数',
      ytRetryDelay: '重试间隔（秒）',
      ytUpload: '上传配置',
      ytUploadDesc: '配置上传超时和重试',
      ytUploadTimeout: '上传超时（秒）',
      ytQuality: '视频质量',
      ytQualityDesc: '下载的默认质量设置',
      ytVideoQuality: '默认视频质量',
      ytAudioQuality: '默认音频质量',
      ytOutputFormat: '默认输出格式',
      ytFileManagement: '文件管理',
      ytFileManagementDesc: '配置临时文件清理和缩略图生成',
      ytAutoCleanup: '自动清理临时文件',
      ytRetentionHours: '保留时间（小时）',
      ytGenerateThumbnail: '生成缩略图',
      ytLogProgress: '记录下载进度',
      ytProgressInterval: '进度日志间隔（秒）',
      // Upload Settings
      uploadSettings: '上传设置',
      uploadSettingsDesc: '配置文件上传并发、大小限制和临时文件管理',
      uploadConcurrent: '并发上传',
      uploadConcurrentDesc: '控制上传并发和队列设置',
      uploadMaxConcurrent: '最大并发上传数',
      uploadQueueMaxLength: '队列最大长度（0=无限）',
      uploadTimeout: '上传超时（秒）',
      uploadEnableQueue: '启用上传队列',
      uploadFileLimits: '文件大小限制',
      uploadFileLimitsDesc: '按类型设置最大文件大小（MB）',
      uploadVideoMax: '视频最大大小（MB）',
      uploadAudioMax: '音频最大大小（MB）',
      uploadImageMax: '图片最大大小（MB）',
      uploadRetry: '重试配置',
      uploadMaxRetries: '最大重试次数',
      uploadRetryDelay: '重试间隔（秒）',
      uploadExponentialBackoff: '指数退避',
      uploadThumbnail: '缩略图生成',
      uploadThumbnailDesc: '自动为上传的视频生成缩略图',
      uploadAutoThumbnail: '自动生成缩略图',
      uploadThumbnailQuality: '缩略图质量（1-31）',
      uploadThumbnailMaxWidth: '最大宽度（px）',
      uploadThumbnailMaxHeight: '最大高度（px）',
      uploadTempFiles: '临时文件',
      uploadAutoCleanup: '自动清理',
      uploadRetentionHours: '保留时间（小时）',
      uploadTempDir: '临时文件目录',
      // Watermark Settings
      watermarkSettings: '水印移除设置',
      watermarkSettingsDesc: '配置水印移除处理参数',
      wmRemoval: '处理配置',
      wmRemovalDesc: '水印移除的线程和批处理设置',
      wmConcurrentThreads: '并发线程数',
      wmMaxConcurrentThreads: '最大并发线程数',
      wmBatchFrames: '批处理帧数',
      wmBatchTimeout: '批处理超时（秒）',
      wmProgressIntervalFrames: '进度记录间隔（帧）',
      wmThreadLogging: '启用线程日志',
      wmConcurrencyInvalid: '并发线程数不能超过最大并发线程数。',
      // Video Analysis Settings
      videoAnalysisSettings: '视频分析设置',
      videoAnalysisSettingsDesc: '配置视频分析队列、VLM 处理和帧提取',
      vaQueueManagement: '队列管理',
      vaQueueManagementDesc: '控制并发分析和队列行为',
      vaMaxConcurrentAnalyses: '最大并发分析数',
      vaEnableSingleVideoQueue: '启用单视频队列',
      vaVlmProcessing: 'VLM 处理',
      vaVlmProcessingDesc: '配置视觉语言模型 API 设置',
      vaConcurrentThreads: '并发线程数',
      vaApiTimeout: 'API 超时（秒）',
      vaMaxRetries: '最大重试次数',
      vaFrameExtraction: '帧提取',
      vaFrameExtractionDesc: '配置如何从视频中提取帧用于分析',
      vaDefaultFrameInterval: '默认帧间隔（秒）',
      vaMaxFramesPerVideo: '每视频最大帧数',
      vaSupportedFormats: '支持的格式',
      vaDurationStrategy: '基于时长的策略',
      vaShortVideos: '短视频',
      vaMediumVideos: '中等视频',
      vaLongVideos: '长视频',
      vaMaxDuration: '最大时长（秒）',
      vaFrameInterval: '帧间隔（秒）',
      vaMaxFrames: '最大帧数',
      vaPerformance: '性能',
      vaPerformanceDesc: '性能监控和限制',
      vaEnablePerfLog: '启用性能日志',
      vaLogConcurrencyStats: '记录并发统计',
      vaMaxVideoDuration: '最大视频时长（秒）',
      vaTempFiles: '临时文件',
      vaVideoDownloadDir: '视频下载目录',
      vaFrameExtractPrefix: '帧提取目录前缀',
      vaAutoCleanup: '自动清理',
      vaCleanupTimeout: '清理超时（秒）',
      vaLogAnalysisContent: '记录分析内容',
      vaLogFrameProcessingTime: '记录帧处理时间',
    },
    tasks: {
      videoEditing: '视频编辑',
      brainstormingComingSoon: '头脑风暴功能即将推出',
      aiChat: 'AI对话',
      types: { video: '视频编辑', chat: 'AI 对话' },
      defaultPageTitle: 'Ecliptrix — 光影交汇之处',
      newTaskMenu: { create: '新建', switchTo: '已打开，点击切换' },
    },
    videoProjects: {
      closeUnsavedTitle: '部分修改尚未保存',
      closeUnsavedBody: '保存项目时出错。现在关闭，最近的修改可能会丢失。',
      closeSaveSlowBody: '项目仍在保存。现在关闭，最近的修改可能会丢失。',
      keepOpen: '保持打开',
      closeAnyway: '仍然关闭',
      timelineRepaired: '项目中有 {count} 个片段的数据无效，已自动修复',
      timelineUnreadable: '时间轴数据无法读取，已保留原始数据的备份，并以空时间轴打开',
      restoreBackup: '恢复备份的时间轴',
      restoreBackupConfirmTitle: '恢复备份的时间轴？',
      restoreBackupConfirmBody: '将用 {date} 备份的时间轴替换当前时间轴，可按 Ctrl+Z 撤销。',
      backupRestored: '已恢复备份的时间轴（跳过 {count} 个无法读取的片段）',
      backupRestoredAll: '已恢复备份的时间轴',
      backupUnreadable: '备份的时间轴仍无法读取',
      discardBackup: '丢弃备份',
      discardBackupConfirmBody: '永久删除备份的时间轴？',
      title: '视频项目',
      projectActions: '项目操作',
      closeMenu: '关闭菜单',
      all: '全部项目',
      recent: '最近打开',
      uncategorized: '未分类',
      categories: '分类',
      newProject: '新建项目',
      newCategory: '新建分类',
      search: '搜索',
      searchPlaceholder: '搜索项目…',
      sortRecent: '最近打开',
      sortCreated: '创建时间',
      sortName: '名称',
      rename: '重命名',
      moveToCategory: '移动到分类',
      delete: '删除',
      deleteConfirmTitle: '删除 "{name}"？',
      deleteConfirm: '即将删除项目 "{name}"，此操作不可撤销。',
      deleteCategoryConfirm: '确认删除该分类？分类下的项目将变为"未分类"。',
      openProject: '打开',
      lastOpened: '上次打开',
      lastUpdated: '最近修改',
      neverOpened: '尚未打开',
      emptyTitle: '暂无项目',
      emptyHint: '创建第一个项目，开始你的视频剪辑之旅。',
      noResults: '没有匹配的项目。',
      untitled: '未命名',
      save: '保存',
      cancel: '取消',
      create: '创建',
      projectName: '项目名称',
      projectNamePlaceholder: '我的精彩视频',
      descriptionLabel: '简介（可选）',
      descriptionPlaceholder: '关于该项目的简短描述',
      categoryName: '分类名称',
      categoryNamePlaceholder: '例如：营销、旅行、教程',
      backToProjects: '返回项目列表',
      projectCount: '{count} 个项目',
      categoryAll: '全部',
      sidebarHeading: '项目',
      cardsHeading: '我的项目',
      saved: '已保存',
      saving: '保存中…',
      saveError: '保存项目失败',
      loadError: '加载项目失败',
      cover: '封面',
      clearSearch: '清除搜索',
      clearFilters: '清除筛选',
      sortLabel: '排序',
      startFromSample: '从示例项目开始',
      sampleProjectName: '示例项目',
      deletedWithUndo: '已移入回收站，30 天内可撤销',
      restore: '恢复',
      trashFilter: '已删除',
      deleteConfirmSoft: '删除后 30 天内可从「已删除」恢复。',
      loadErrorHint: '项目仍在本地磁盘上，没有丢失任何内容。',
      sampleBadge: '示例',
      clearSample: '清空样板',
      loadSampleScript: '载入示例脚本',
      noScriptYet: '还没有脚本。点击「生成初稿」开始创作。',
      estimatedTotal: '预估总时长',
      segmentCount: '{count} 个片段',
    },
    welcome: {
      title: '欢迎使用 Ecliptrix',
      subtitle: '光与影之交汇',
      description: '光与影之交汇，创造非凡内容。创建新任务开始您的创意之旅。',
      videoEditingDesc: '自动视频混剪和编辑',
      aiChatDesc: '智能对话和协助',
    },
    taskContent: {
      willBeImplemented: '任务内容将在此处实现',
      workspaceDescription: '这里将显示{type}工作区。每种任务类型的具体功能将在未来的迭代中实现。',
    },
    materialsPanel: {
      deleteConfirmTitle: '删除素材',
      deleteConfirmBody: '确定删除素材「{name}」吗？素材文件删除后无法恢复。',
      deleteConfirmBodyMany: '确定删除这 {count} 个素材吗？素材文件删除后无法恢复。',
      deleteInUseBody: '时间轴上有 {count} 个片段使用了「{name}」，删除素材会同时移除这些片段。素材文件删除后无法恢复。',
      deleteInUseBodyMany: '时间轴上有 {count} 个片段使用了这 {materialCount} 个素材，删除会同时移除这些片段。素材文件删除后无法恢复。',
      deleteBlockedLocked: '有 {count} 个使用该素材的片段位于锁定轨道上，请先解锁轨道再删除',
      deleteConfirmAction: '删除',
      deleteFailedClipsRemoved: '素材删除失败，文件仍保留；已移除的片段可按 Ctrl+Z 恢复',
      title: '素材管理',
      aiAutoMix: 'AI自动混剪',
      upload: '上传',
      filterAll: '全部',
      filterVideo: '视频',
      filterAudio: '音频',
      filterImage: '图片',
      typeVideo: '视频',
      typeAudio: '音频',
      typeImage: '图片',
      typeSubtitle: '字幕',
      noMaterials: '暂无素材',
      empty: {
        allTitle: '暂无素材',
        allDesc: '素材库为空，使用「上传素材」或「AI 创建」开始添加',
        videoTitle: '暂无视频素材',
        videoDesc: '点击「上传素材」上传视频，或「搜索视频」从素材库添加',
        audioTitle: '暂无音频素材',
        audioDesc: '点击「上传素材」上传音频，或使用「AI 创建」生成 TTS',
        imageTitle: '暂无图片素材',
        imageDesc: '点击「上传素材」上传图片，或「AI 创建」生成图片',
        frameTitle: '暂无帧素材',
        frameDesc: '使用「视频处理 → 视频帧提取」从视频中抽取帧',
        characterTitle: '暂无人物建模包',
        characterDesc: '使用「AI 人物建模」生成',
        sceneTitle: '暂无场景包',
        sceneDesc: '使用「AI 场景建模」生成',
        storyboardTitle: '暂无分镜包',
        storyboardDesc: '点击「AI 图像生成」创建分镜包',
        dragHint: '或者直接拖拽文件到此处本地导入',
      },
      searchVideos: '搜索视频',
      searchAudios: '搜索音频',
      searchImages: '图片搜索',
      materialsCount: '个素材',
      uploadingProgress: '本地保存中...',
      uploadingMaterial: '本地保存中...',
      subtitleContentError: '无法获取字幕内容',
      subtitleDownloadError: '字幕文件下载失败',
        batchAnalysisTooltip: '对所有视频素材进行AI解析，生成详细的内容描述',
      downloadingVideo: '正在下载视频...',
      downloadFailed: '下载失败',
      retryDownload: '重试下载',
      cacheStatus: {
        pending: '已加入缓存队列',
        downloading: '正在缓存以保证流畅预览',
        ready: '已缓存到本地',
        failed: '缓存失败',
        retry: '点击重试',
        scrubWaiting: '正在缓存…预览可能会短暂暂停',
      },
              aiAnalyzing: 'AI解析中...',
        viewAnalysisResult: '查看解析结果',
        aiVideoAnalysis: 'AI视频解析',
        preview: '预览',
        download: '下载',
        downloadMaterial: '下载素材',
      aiMixing: 'AI混剪',
      aiMixingTooltip: '基于当前素材自动生成剪辑方案，智能混剪视频内容',
      myMaterials: '我的素材',
      myMaterialsDescription: '浏览和选择您之前上传的所有素材',
      loadingMaterials: '正在加载素材...',
      loadError: '加载失败',
      retry: '重试',
      noMaterialsFound: '未找到素材',
      selectAll: '全选',
      deselectAll: '取消全选',
      selectedCount: '已选择 {count} 个',
      addToMaterialManagement: '添加到素材管理',
      totalMaterials: '共 {count} 个素材',
      aiImage: 'AI图像',
      aiVideo: 'AI视频',
      aiAudioTitle: 'AI 音频生成',
      aiAudio: 'AI音频',
      aiAudioText: '转换文本',
      aiAudioTextPlaceholder: '请输入需要转换为音频的文本...',
      aiAudioSpeed: '语速',
      aiAudioSelectVoice: '选择音色',
      aiAudioLoadingVoices: '加载音色列表...',
      aiAudioCancel: '取消',
      aiAudioStartSynthesis: '开始合成',
      aiAudioSuccess: 'AI音频生成成功',
      aiAudioFailed: 'AI音频生成失败',
      videoProcessing: '视频处理',
      watermarkRemovalTab: '去除水印',
      selectVideoForWatermark: '选择视频进行去除水印操作',
      noVideoMaterials: '暂无视频素材',
      deleteStoryboardPack: '删除分镜包',
      deleteStoryboardPackConfirm: '确定要删除此分镜包吗？所有帧和相关数据将被永久删除。',
      storyboardPack: '分镜包',
      characterPack: '人物建模包',
      scenePack: '场景建模包',
      framePack: '视频帧包',
      filterFramePack: '帧',
      deleteFramePack: '删除视频帧包',
      deleteFramePackConfirm: '确定要删除此视频帧包吗？所有提取的视频帧将被永久删除，其他位置对其帧的引用也会失效。',
      framePackBadge: '{count} 帧',
      addFramesToPack: '添加视频帧',
      addFramesToPackDisabledHint: '原视频已不在素材库，请先重新导入',
      addFramesToPackInFlight: '正在添加帧…',
      deleteFrame: '删除帧',
      deleteFrameConfirmTitle: '删除帧',
      deleteFrameConfirmBody: '确定要删除这一帧吗？此操作无法恢复。',
      frameDeleted: '帧已删除',
      framePackUpdated: '已追加到帧包',
      framePackEmptiedRemoved: '已删除最后一帧，帧包同步移除',
      referencePickerFramePack: '帧包',
      filterCharacterPack: '人物包',
      filterScenePack: '场景包',
      deleteCharacterPack: '删除人物建模包',
      deleteCharacterPackConfirm: '确定要删除此人物建模包吗？所有帧和相关数据将被永久删除，其他地方对这些帧的引用将失效。',
      deleteScenePack: '删除场景建模包',
      deleteScenePackConfirm: '确定要删除此场景建模包吗？所有帧和相关数据将被永久删除，其他地方对这些帧的引用将失效。',
      materialLibraryTab: '素材库',
      materialLibraryEmpty: '暂无素材，请前往素材管理上传',
      materialLibraryLoading: '加载中...',
      materialLibrarySearchPlaceholder: '搜索素材名称',
      materialLibraryPage: '第 {page}/{total} 页',
      materialLibraryLoginRequired: '请先登录以查看素材库',
      materialLibraryError: '加载失败，点击重试',
      materialLibraryReferenceLabel: '参考图：{name}',
      audioBrokenBlob: '音频源不可用，请重新生成朗读。',
      referencePickerStoryboardPack: '分镜包',
      referencePickerCharacterPack: '人物包',
      referencePickerLocalUpload: '本地上传',
      referencePickerScenePack: '场景包',
      referencePickerLoading: '加载中…',
      referencePickerEmpty: '暂无可用包',
      referencePickerLoadFailed: '加载失败',
      referencePickerSelectPackHint: '选择一个包查看帧',
      referencePickerClear: '清除',
      mentionSelectImage: '选择参考图关联',
      mentionRefImages: '参考图',
      mentionAddRef: '添加更多',
      gridPackOriginal: '原图（3×3 合成）',
      gridPackCroppedFrames: '裁切帧',
      frames: '帧',
      generating: '生成中...',
      fluxGenerating: 'FLUX生成中...',
      aiVideoGeneration: 'AI视频生成',
      kenBurnsZoomIn: 'Ken Burns - 放大',
      kenBurnsZoomInDesc: '逐渐放大到设置的聚焦位置（稳定渐变效果）',
      kenBurnsZoomOut: 'Ken Burns - 缩小',
      kenBurnsZoomOutDesc: '从放大状态缩小到正常大小（稳定渐变效果）',
      clearAllMaterials: '清除所有素材',
      clearAllConfirmTitle: '清除所有素材',
      clearAllConfirmMessage: '确定要清除所有 {count} 个素材吗？此操作不可撤销。',
      clearAllInUseMessage: '确定要清除全部 {count} 个素材吗？时间轴上有 {clipCount} 个片段使用这些素材，将一并移除（按 Ctrl+Z 可恢复片段，素材不可恢复）。',
      deleteCleanupFailed: '有 {count} 个已删除素材的文件未能从磁盘清理。素材已从项目中移除，但文件仍占用空间。',
      clearAllSuccess: '已清除所有素材',
      noMaterialsToClear: '没有可清除的素材',
      clearAllPartialFail: '部分素材包删除失败（{failed} 项），请稍后重试',
    },
    aiMixingModal: {
      title: '选择AI混剪模式',
      subtitle: '选择最适合您需求的混剪方式',
      quickMode: '快速混剪',
      quickModeDesc: '每个视频提取1帧进行AI分析，快速生成剪辑方案。适合预览效果或对精度要求不高的场景。',
      quickModeFast: '处理速度快',
      quickModeLowResource: '资源消耗低',
      professionalMode: '专业混剪',
      professionalModeDesc: '按指定时间间隔提取多帧进行深度AI分析，生成高质量剪辑方案。适合专业制作或对效果要求较高的场景。',
      professionalModeHighPrecision: '分析精度高',
      professionalModeBetterResults: '效果更佳',
      frameIntervalLabel: '视频解析帧间隔（秒）',
      frameIntervalUnit: '秒',
      frameIntervalHint: '间隔越小，分析越详细，但处理时间越长（推荐：3-10秒）',
      cancel: '取消',
      confirm: '开始AI混剪',
      replaceWarningTitle: '将替换时间轴上的部分内容',
      replaceWarningBody: '视频轨、图片轨与音频轨上的 {count} 个片段将被 AI 方案替换',
      preservedTracks: '以下轨道保持不变：{tracks}',
      undoHint: '完成后可按 Ctrl+Z 撤销',
    },
    aiMixingProgress: {
      errorInternal: '生成剪辑方案时出错，请重试',
      errorBackendUnreachable: '无法连接本地服务，请重启应用后重试',
      errorInvalidRequest: '部分素材信息无效，无法发送给剪辑模型',
      errorImportFailed: '剪辑方案无法应用到时间轴',
      analysisIncomplete: '{count} 个视频未能完成解析，方案仅参考了名称与时长',
      title: 'AI 混剪',
      stepAnalyze: '分析素材',
      stepPlan: '生成剪辑方案',
      stepApply: '应用到时间轴',
      analyzingVideos: '正在分析 {count} 个视频',
      planningHint: '通常需要 30–90 秒',
      cancel: '取消',
      cancelled: '已取消 AI 混剪，时间轴未改动',
      done: '已完成',
      success: 'AI 混剪已完成，可按 Ctrl+Z 撤销',
      noChanges: 'AI 混剪方案与当前时间轴一致，未做改动',
      partialWarning: '有 {count} 个片段无效，已忽略或调整',
      lockedTracksSkipped: '目标轨道已锁定，未被修改',
      blockedByAgent: 'Agent 正在编辑时间轴，请稍后再试',
      errorNoMaterials: '请先添加视频、音频或图片素材',
      errorModelNotConfigured: '尚未为「视频剪辑」指定模型，请在 设置 → 模型设置 中配置',
      errorUpstream: '剪辑模型请求失败，请检查网络或模型配置后重试',
      errorUnparseable: '模型返回的剪辑方案无法使用，请重试或更换模型',
      errorTimeout: 'AI 混剪超时，请减少素材数量后重试',
      errorInvalidResponse: '剪辑方案数据不完整',
      errorGeneric: 'AI 混剪失败：{message}',
    },
    agentUndo: {
      blockedWhileRunning: 'Agent 正在执行，完成后才能撤销',
      conflict: '时间轴在该操作之后已被修改，无法单独撤销，可使用 Ctrl+Z 逐步撤销',
      notUndoable: '该步骤没有可撤销的时间轴改动',
    },
    imageOverlay: {
      done: '完成',
      revert: '还原位置',
      overlayLabel: '图片叠加层。可拖动，或用方向键移动（按住 Shift 移动更多）。',
    },
    agentApply: {
      notApplied: '该步骤未能应用到时间轴',
      reasons: {
        clipNotFound: '片段不存在',
        trackNotFound: '轨道不存在',
        targetTrackMissing: '目标轨道不存在',
        invalidTime: '时间值无效',
      },
      finishing: '正在把最后的修改应用到时间轴…',
      finishingTimedOut: '部分修改应用超时，时间轴已解锁，请检查结果',
    },
    agentTimeline: {
      responseAuthor: 'AI',
      undoneTag: '（已撤销）',
      undoAll: '撤销本轮',
      undoAllTitle: '撤销本轮回复对时间轴的全部修改',
      undoStep: '撤销单步',
      undoStepItem: '撤销 {index}. {tool}',
      undoneNotice: '修改已撤销',
      executing: '执行中',
      executed: '已执行',
      partial: '部分完成',
      stop: '停止',
      collapsedSummary: '共 {count} 步，点击展开',
      collapsedSummaryErrors: '共 {count} 步（有失败），点击展开',
      cancelledNotice: '已停止，已完成的步骤已保留。',
      parameters: '参数',
      result: '结果',
      liveRetrying: '正在重试（第 {n} 次）…',
      liveTool: '正在执行 {tool}…',
      liveProgress: '已完成 {count} 步，继续执行中…',
      liveWorking: 'Agent 执行中…',
      thinking: '思考中…',
      thoughtProcess: '思考过程',
      analyzing: 'AI 分析中…',
      userAuthor: '我',
      retry: '重试',
      retriesUsed: '已重试 {n}/{max} 次',
      dismiss: '关闭',
      errorPrefix: 'Agent 出错：{message}',
      toolNames: {
        add_material_to_library: '添加到素材库',
        add_subtitles: '添加字幕',
        add_to_track: '添加到轨道',
        acquire_web_materials: '批量采购素材',
        delegate_research: '研究小队',
        auto_fix_overlaps: '修复重叠',
        batch_generate_tts: '批量生成配音',
        batch_storyboard_video: '批量生成分镜视频',
        check_timeline: '时间线自检',
        check_timeline_overlaps: '检查重叠',
        compose_storyboard: '合成分镜',
        delete_clip: '删除片段',
        describe_storyboard: '描述分镜',
        expand_video_script: '扩写脚本',
        explore_tools: '查看可用工具',
        generate_ai_image: '生成图片',
        generate_ai_video: '生成视频',
        generate_storyboard: '生成分镜',
        generate_tts: '生成配音',
        generate_video_script: '生成视频脚本',
        set_video_script: '写入解说脚本',
        get_video_script: '读取解说脚本',
        list_tts_voices: '查询音色目录',
        get_timeline: '读取时间轴',
        image_to_video: '图片生成视频',
        batch_image_to_video: '批量图片转视频',
        inspect_export: '自检成片',
        list_materials: '列出素材',
        move_clip: '移动片段',
        remove_material: '删除素材',
        review_frames: '审阅抽帧',
        resize_clip: '调整时长',
        search_audio: '搜索音频',
        search_image: '搜索图片',
        search_materials: '搜索素材',
        search_video: '搜索视频',
        trim_clip: '裁剪片段',
        understand_video_script: '理解视频内容',
        view_image: '查看图片',
      },
    },
    agentStream: {
      errors: {
        connectionLost: '网络连接中断，正在尝试重新连接…',
        stalled: 'Agent 响应超时，正在重试…',
        totalTimeout: '执行时间超过最长限制，已停止。',
        idleTimeout: '长时间没有进展，已停止。',
        parseError: '数据解析异常，请稍后重试。',
        serverError: '服务端发生错误，请稍后重试。',
        toolError: '工具执行失败，Agent 正在尝试其他方案…',
        cancelled: '已取消执行。',
        interruptedAfterTools: '连接中断：Agent 已开始调用工具，为避免重复执行未自动重连。已完成的更改保留在时间轴上，可继续对话。',
        serverTimeout: 'Agent 长时间无进展，已停止。已完成的步骤已保留。',
        providerAuth: '模型服务拒绝了 API Key，请在设置 › 模型中检查。',
        providerRateLimit: '模型服务请求过于频繁，请稍后重试。',
        contextOverflow: '对话内容超出模型上下文长度，请清空聊天或新建对话。',
        contextBudgetExceeded: '这一步已超出上下文预算，可在“设置 › 网络与研究”调大上下文窗口，或新建对话。',
        toolSchemaBudget: '本次请求的工具定义超出上下文预算，请在“设置 › 网络与研究”调大上下文窗口后重试。',
        modelCallLimit: '本回合已达到模型调用上限，请把指令拆小或从断点继续。',
        toolCallLimit: '本回合已达到工具调用上限，可从断点继续，已完成的步骤会保留。',
        providerError: '模型请求失败：{detail}',
        emptyResponse: '模型返回了空内容，可能不支持工具调用。',
        toolFailures: '连续 5 次工具调用失败，已停止。请查看失败步骤的具体原因。',
        toolFailuresWithCause: '连续 5 次工具调用失败，已停止。最近一次失败：{detail}',
        agentError: '运行意外中断：{detail}',
      },
    },
    batchAnalysisModal: {
      title: '选择批量解析模式',
      subtitle: '选择最适合您需求的解析方式',
      quickMode: '快速解析',
      quickModeDesc: '直接使用视频缩略图进行AI解析，快速生成内容描述。适合快速预览或对精度要求不高的场景。',
      quickModeFast: '处理速度快',
      quickModeLowResource: '资源消耗低',
      professionalMode: '专业解析',
      professionalModeDesc: '按指定时间间隔提取多帧进行深度AI分析，生成详细的内容描述。适合专业制作或对效果要求较高的场景。',
      professionalModeHighPrecision: '分析精度高',
      professionalModeBetterResults: '效果更佳',
      frameIntervalLabel: '视频解析帧间隔（秒）',
      frameIntervalUnit: '秒',
      frameIntervalHint: '间隔越小，分析越详细，但处理时间越长（推荐：3-10秒）',
      cancel: '取消',
      confirm: '开始解析',
    },
    timeline: {
      toolbar: {
        select: '选择',
        cut: '剪切',
        copy: '复制',
        delete: '删除',
        organizeMaterials: '整理轨道中素材',
        motion: '运镜',
        effects: '特效',
        transitions: '转场',
        subtitles: '字幕',
        exporting: '导出中',
        zoomHint: '按住 Ctrl + 滚轮可缩放时间轴',
        importProject: '导入项目文件',
        exportJson: '导出为JSON',
        exportingJson: '导出中...',
        extractingSubtitles: '提取字幕中...',
        invalidJsonFile: '请选择JSON格式的项目文件',
        volumeControl: '音量控制',
        comingSoonBadge: '即将推出',
      },
      shortcuts: {
        selectShortcut: 'V',
        cutShortcut: 'Ctrl+X',
        copyShortcut: 'Ctrl+C',
        pasteShortcut: 'Ctrl+V',
        deleteShortcut: 'Del',
        motionShortcut: 'M',
        effectsShortcut: 'E',
        subtitlesShortcut: 'S',
        exportShortcut: 'Ctrl+E',
      },
      status: {
        selectedItems: '已选中 {count} 个素材',
        currentTool: '当前工具: {tool}',
      },
      trackBar: {
        actualDuration: '实际时长',
        scriptNotOnTimeline: '脚本还没有生成到时间轴',
        dismissHint: '知道了',
        tracks: '轨道',
        materials: '素材',
        duration: '时长',
        addTrack: '添加轨道',
        addVideoTrack: '添加视频轨道',
        addImageTrack: '添加图片轨道',
        addAudioTrack: '添加音频轨道',
        addSubtitleTrack: '添加字幕轨道',
      },
              track: {
          videoTrack: '视频轨道',
          audioTrack: '音频轨道',
          subtitleTrack: '字幕轨道',
          imageTrack: '图片轨道',
          mainVisual: '主画面',
          visualTrack: '画面',
          narrationTrack: '旁白',
          imageShort: '图片',
          audioShort: '音频',
          subtitleShort: '字幕',
          mute: '静音',
        unmute: '取消静音',
        materialMissing: '素材已删除，此片段无法预览与导出',
        lock: '锁定轨道',
        unlock: '解锁轨道',
        show: '显示轨道',
        hide: '隐藏轨道',
        selectAll: '全选',
        selectAllEmptyHint: '轨道为空。',
        editSubtitles: '编辑字幕',
        editSubtitlesHint: '请先在该轨道上添加字幕素材。',
        trackLocked: '轨道已锁定',
        selected: '已选中',
        removeTrack: '删除轨道',
        removeTrackConfirm: '该轨道中存在素材，确定要删除吗？所有素材将被一并删除。',
        removeTrackLast: '无法删除最后一条轨道。',
        removeTrackLastOfGroup: '无法删除最后一条{group}。',
        dropVideoHere: '拖拽视频素材到此轨道',
        dropImageHere: '拖拽图片素材到此轨道',
        dropAudioHere: '拖拽音频素材到此轨道',
        dropSubtitleHere: '拖拽字幕素材到此轨道',
        dropToTrack: '放置到 {trackName}',
        copyOf: '{name} (副本)',
        noTracks: '暂无轨道',
        noTracksDescription: '开始创建您的第一个轨道，添加视频、音频或字幕素材',
        localTranscoding: '转码中',
        localDownloading: '下载中',
        localDownloadFailed: '下载失败 · 点击重试',
        localWillStream: '将以流式预览',
      },
              messages: {
          externalUpdateRejected: '外部修改无法应用，时间轴保持不变',
          splitTooCloseToEdge: '离片段边缘太近，无法切分（每段至少 0.1 秒）',
          incompatibleTrack: '这条轨道不能放置该类型的素材',
          materialNotFound: '素材库中已找不到该素材',
          noAudioItems: '没有找到音频项目，请先添加音频到时间轴。',
          noSubtitleTrack: '没有找到字幕轨道，请先添加字幕轨道。',
          subtitleExtractionFailed: '字幕提取失败，没有生成任何字幕内容。',
          subtitleExtractionSuccess: '字幕提取成功！{operation}了 {count} 个字幕片段。',
          replaceSubtitlesTitle: '替换现有字幕？',
          replaceSubtitlesBody: '将用识别结果替换现有 {count} 条字幕，可按 Ctrl+Z 撤销',
          replaceSubtitlesConfirm: '替换',
          subtitleTrackLocked: '字幕轨已锁定',
          editLockedByAgent: 'Agent 正在编辑时间轴，完成后可继续编辑',
          subtitleExtractionError: '字幕提取错误: {error}',
          subtitlePrefix: '字幕',
          operationGenerated: '生成',
          operationReplaced: '替换',
          organizeMaterialsSuccess: '所有素材已向左对齐成功',
          organizeMaterialsNoItems: '暂无素材可整理',
          organizeMaterialsAlreadyTidy: '素材已经排列整齐',
          durationUnknownFallback: '无法读取片段时长，已按 5 秒添加',
          probingDuration: '正在读取片段时长…',
          featureComingSoon: '该功能即将推出',
          detachAudioNoAudio: '该片段没有可分离的音轨',
          detachAudioUnavailable: '无法从该片段分离音频',
          effectsRequireSelection: '请先在时间轴上选中片段，再添加特效。（功能开发中）',
          transitionsRequireSelection: '请先选中两段相邻片段，再添加转场。（功能开发中）',
          exportJsonSuccess: '时间轴数据已成功导出为JSON文件: {filename}',
          exportJsonError: '时间轴数据导出失败: {error}',
          exportInvalidTimelineState: '无效的时间轴状态数据',
          exportInvalidMaterials: '无效的素材数据',
          exportUnknownError: '未知错误',
          organizeMaterialsDescription: '整理轨道中素材，去除间隙',
          importProjectSuccess: '项目文件导入成功！导入了 {trackCount} 个轨道和 {materialCount} 个素材。',
          importProjectError: '项目导入失败: {error}',
          importProjectInvalidData: '导入数据格式不正确',
          batchTranscriptionRequestFailed: '批量转录请求失败: {status}',
          batchTranscriptionFailed: '批量转录失败: {error}',
          subtitleExtractionUnknownError: '未知错误',
          swapHint: '释放以交换位置',
        },
      transition: {
        badgeIn: '淡入 {seconds} 秒',
        badgeOut: '淡出 {seconds} 秒',
        clearIn: '移除淡入',
        clearOut: '移除淡出',
        clearAll: '移除淡入和淡出',
        lockedHint: '智能体编辑期间已锁定',
      },
      cameraMotion: {
        title: '运镜',
        openPanel: '运镜',
        clipLabel: '片段：{name}',
        multiSelected: '已选中 {count} 个片段',
        applyToAllSelected: '应用到全部选中',
        tab2d: '2D 运镜',
        tab3d: '3D 运镜',
        presetsLabel: '运镜预设',
        stageTitle: '实时示意',
        intensity: '强度',
        intensityValue: '{value} 倍',
        easing: '缓动',
        easingLinear: '匀速',
        easingEaseIn: '缓入',
        easingEaseOut: '缓出',
        easingEaseInOut: '缓入缓出',
        range: '范围',
        rangeWholeClip: '整个片段',
        rangeCustom: '自定义',
        startOffset: '起始偏移',
        windowDuration: '持续时长',
        seconds: '秒',
        advanced: '高级参数',
        keyframeStart: '起点',
        keyframeEnd: '终点',
        fieldScale: '缩放',
        fieldX: '中心 X',
        fieldY: '中心 Y',
        fieldRoll: '旋转',
        fieldRotateX: '俯仰',
        fieldRotateY: '环绕',
        fieldDolly: '推轨',
        reverse: '反向',
        reverseAria: '反向运镜方向',
        apply: '应用',
        cancel: '取消',
        reset: '重置',
        discardConfirm: '放弃尚未应用的修改？',
        discardTitle: '放弃运镜修改？',
        discardAction: '放弃',
        webglDegraded: '3D 预览已降级（WebGL 不可用），导出仍为完整 3D',
        qualityHintCover: '3D 角度较大，裁切较多，画质可能下降。',
        qualityHintRoll: '旋转运镜全程都有裁切，画质可能下降。',
        qualityHintClamped: '当前强度下部分参数已达上限，运镜会提前结束。',
        disabledNoSelection: '请先选中一个片段',
        disabledNotVisual: '仅视频与图片片段可添加运镜',
        disabledTrackLocked: '轨道已锁定',
        badgeTitle: '运镜：{preset}',
        // 与上面的 webglDegraded 共用同一句语义主句，但不重复归因：本角标同样
        // 覆盖运行期投影退化，那与 WebGL 无关（D29）。
        degradedBadge: '3D 运镜已降级为 2D 预览，导出仍为完整 3D',
        degradedBadgeDismiss: '关闭提示',
        stageScrub: '运镜进度',
        stageScrubValue: '运镜进度 {percent}%',
        stagePlay: '播放示意循环',
        stagePause: '暂停示意循环',
        keyframesLabel: '关键帧',
        keyframeStripHint: '在播放头处添加关键帧，拖动菱形可改变时刻',
        keyframeItem: '第 {index} / {count} 个关键帧，位于 {percent}%',
        keyframeItemLocked: '第 {index} / {count} 个关键帧，位于 {percent}%（时刻固定）',
        keyframeAdd: '在播放头处添加关键帧',
        keyframeAddBlockedOutside: '请先把播放头移到运镜窗口内',
        keyframeAddBlockedTooClose: '此处已有关键帧',
        keyframeAddBlockedLimit: '一段运镜最多 {max} 个关键帧',
        keyframeRemove: '删除选中的关键帧',
        keyframeRemoveBlocked: '首尾关键帧不可删除',
        segmentEasingAria: '第 {index} 到第 {next} 个关键帧之间的缓动',
        curveEasingNote: '存在曲线时，每一段各自选择缓动',
        windowBandLabel: '运镜窗口',
        stageOverlayLabel: '直接取景。方向键平移，+ / - 缩放，[ / ] 改变旋转',
        stageOverlayHint: '拖动取景 · 滚轮缩放 · Shift+拖动改旋转',
        stageDragHint: '拖动取景 · 滚轮缩放 · Shift+拖动环绕 / 俯仰',
        keyframeCounter: '关键帧 {index} / {count}',
        keyframeEditing: '正在编辑第 {index} 个关键帧',
        presets: {
          none: '无',
          pushIn: '缓慢推近',
          pullOut: '缓慢拉远',
          panLeft: '左移',
          panRight: '右移',
          panUp: '上移',
          panDown: '下移',
          zoomPanDiagonal: '推近并左移',
          rollSlight: '轻微旋转',
          dollyIn3d: '3D 推轨',
          dollyOut3d: '3D 拉轨',
          orbitLeft: '左环绕',
          orbitRight: '右环绕',
          tiltDown: '俯视下压',
          tiltUp: '仰视上抬',
          parallaxPush: '视差推进',
          sway3d: '3D 轻摆',
          custom: '自定义',
        },
      },
      subtitleEditModal: {
        styleSettings: '样式设置',
        editingSingle: '编辑单条字幕',
        editingAll: '编辑全部字幕',
        applyToAll: '应用到全部',
        presets: {
          default: '默认样式',
          classic: '经典样式',
          modern: '现代样式',
          elegant: '优雅样式',
          tech: '科技样式',
        },
        fonts: {
          default: '默认字体',
          serif: '衬线字体 (Serif)',
          sansSerif: '无衬线字体 (Sans-serif)',
          monospace: '等宽字体 (Monospace)',
        },
        positions: {
          top: '顶部居中',
          upper34: '上3/4高度',
          center: '居中',
          lower34: '下3/4高度',
          bottom: '底部',
        },
        closeAriaLabel: '关闭',
        discardChangesTitle: '放弃未保存的修改？',
        discardChangesBody: '关闭后，本次对字幕的修改不会保存',
        discardChangesConfirm: '放弃修改',
        noSubtitlesHint: '请先在时间轴上添加字幕后再进行编辑',
        presetsHeading: '预设样式',
        presetSample: '示例文字',
        fontFamily: '字体类型',
        fontSize: '字体大小: {size}px',
        fontColor: '字体颜色',
        backgroundColor: '背景颜色',
        enableBackground: '启用背景',
        position: '字幕位置',
        stylePreview: '样式预览',
        stylePreviewSample: '这是字幕预览文字',
        contentHeading: '字幕内容编辑',
        contentHint: '点击字幕片段进行编辑',
        itemPreviewFallback: '字幕预览',
        countSummary: '共 {count} 个字幕片段',
        title: '编辑字幕',
        subtitle: '编辑时间轴上每个字幕片段的文本内容',
        noSubtitles: '字幕轨道中没有找到字幕',
        subtitleText: '字幕文本',
        startTime: '开始时间',
        duration: '持续时间',
        save: '保存更改',
        cancel: '取消',
        placeholder: '请输入字幕内容...',
      },
      ruler: {
        zoomIn: '放大',
        zoomOut: '缩小',
        resetZoom: '重置缩放',
        timelineTooltip: '时间轴',
        playing: '播放中',
        scrubAriaLabel: '时间轴播放头滑块',
        resetZoomAriaLabel: '重置缩放，当前 {percent}%',
      },
      sentenceSegment: {
        timeLabel: '时间: ',
        durationUnit: '秒',
        sentenceCount: '{count} 句',
      },
      audioDisplay: {
        toggleTitle: '音频片段：显示句段（默认显示波形）',
      },
      panelAriaLabel: '时间轴',
    },
    videoSearchModal: {
      title: '搜索在线视频',
      subtitle: '发现高质量的免费视频素材',
      searchPlaceholder: '输入搜索关键词，如：自然风景、商务办公、人物肖像...',
      orientationLabel: '方向:',
      orientationMixed: '混合',
      orientationLandscape: '横屏',
      orientationPortrait: '竖屏',
      searchButton: '搜索',
      searching: '搜索中...',
      clickToPreview: '点击视频进行预览',
      clickToPreviewDesc: '在左侧选择一个视频来查看详情',
      previewUnavailable: '预览不可用',
      youtubeNetworkHint: '使用 YouTube 搜索、预览和下载前，请确认当前网络环境能够正常连接 YouTube；部分网络可能需要配置可用代理。',
      preparingPreview: '正在准备视频预览…',
      retryPreview: '重试预览',
      previewErrors: { SIGN_IN_REQUIRED: 'YouTube 要求登录或验证，请检查当前网络出口。', RATE_LIMITED: 'YouTube 请求受限，请稍后重试。', NETWORK_ERROR: '无法加载 YouTube 媒体，请检查网络及代理后重试。', PREVIEW_LIMIT: '预览准备超过时长、大小或时间上限，请选择较短的视频。', UNSUPPORTED_MEDIA: '暂不支持直播、受保护或不可访问的视频。', MERGE_FAILED: '视频合并或格式校验失败，请检查 FFmpeg 后重试。', MEDIA_RELOAD_REQUIRED: '媒体已变化，请重试以重新加载预览。' },
      previewUnavailableHint: '该视频无法在此内联预览。请检查网络/代理，或在浏览器中打开。',
      openInBrowser: '在浏览器中打开',
      selectedVideos: '已选择的视频',
      noSelection: '暂无选择',
      author: '作者:',
      reselectButton: '重新选择',
      confirmAddButton: '确认添加',
      validationErrorTitle: '视频时长不足',
      officialLibrary: '官方视频库',
      youtubeLibrary: 'Youtube视频库',
      youtubeSearchPlaceholder: '搜索Youtube视频，如：自然风景、城市夜景、延时摄影...',
      durationLabel: '时长:',
      durationUnder1: '1分钟内',
      durationUnder3: '3分钟内',
      durationUnder5: '5分钟内',
      durationUnder10: '10分钟内',
      durationCustom: '自定义',
      durationMinPlaceholder: '最小秒数',
      durationMaxPlaceholder: '最大秒数',
      seconds: '秒',
      videoPreview: '视频预览',
      channel: '频道:',
      searchResults: '搜索结果',
      resultsInfo: '找到 {count} 个{libraryType}视频，已选择 {selected} 个',
      totalDuration: '合计时长',
      pageInfo: '第 {current} / {total} 页',
      searchingLibrary: '正在搜索{libraryType}视频...',
      startSearchLibrary: '开始搜索{libraryType}视频',
      searchHint: '输入关键词并点击搜索按钮',
      added: '已添加',
      addToComposition: '添加合成',
      prevPage: '上一页',
      nextPage: '下一页',
      noPreview: '无预览视频',
      itemsUnit: '个',
      noSelectionHint: '点击"添加合成"按钮选择视频',
      validationErrorHint: '请选择更多视频或时长更长的视频素材。',
      views: '次观看',
    },
    videoPlayerPanel: {
      aspectRatios: {
        landscapeStandard: '横屏 (16:9)',
        portraitMobile: '竖屏 (9:16)',
        traditionalScreen: '传统屏幕 (4:3)',
        square: '正方形 (1:1)',
        ultrawide: '超宽屏 (21:9)',
      },
      playback: {
        play: '播放',
        pause: '暂停',
        volumeBoostUnavailable: '该片段下载完成前，预览中听不出超过 100% 的音量；导出会按设置生效。',
        materialsDownloading: '素材下载中，请稍候（已就绪 {ready}/{total}）',
        localMediaOverBudget: '预览素材已超出内存预算，可能影响播放稳定性',
      },
      controls: {
        volume: '音量',
        fullscreen: '全屏',
        seekAriaLabel: '视频进度条',
        previewVolumeAriaLabel: '预览音量',
        mute: '静音',
        unmute: '取消静音',
      },
      info: {
        title: '视频信息',
        resolution: '分辨率',
        format: '格式',
        aspectRatio: '宽高比',
        unknown: '未知',
      },
      export: {
        exportVideo: '导出视频',
        exporting: '导出中',
      },
             placeholders: {
         noMaterialsInTimeline: '时间轴中没有视频素材\n请在时间轴中添加视频素材后播放',
         clickPlayToPreview: '点击播放按钮预览视频',
                   currentAspectRatioLabel: '当前比例',
       },
      accessibility: {
        videoCompositionPanel: '视频组合面板',
        selected: '已选中',
      },
      errorNoPlayableSource: '视频源不可播放，请重新导入素材或检查网络。',
    },
    videoExportProgressModal: {
      title: '导出视频',
      progressStages: {
        queued: '正在等待其他导出完成',
        preparing: '准备导出...',
        processing: '处理视频...',
        composing: '合成中...',
        generating: '生成文件...',
        almostDone: '即将完成...',
        completed: '导出完成',
      },
      timeElapsed: '已用时',
      pleaseWait: '请耐心等待，导出过程中请勿关闭页面',
      cancelExport: '取消导出',
      exportSuccess: '导出成功',
    },
    videoCoverModal: {
      title: '视频封面',
      button: '封面',
      templates: {
        title: '标题',
        tutorial: '教程',
        click: '吸睛',
        minimal: '极简',
      },
      source: {
        label: '来源',
        frame: '视频帧',
        upload: '上传',
        frameDisabledHint: '请先在时间轴添加视频片段，再选取封面帧',
        noFramesAvailable: '暂无可用帧 —— 请上传一张图片',
      },
      scrubber: {
      },
      textTools: {
        font: '字体',
        size: '字号',
        color: '颜色',
        align: '对齐',
        bold: '加粗',
        italic: '斜体',
      },
      upload: {
        hint: 'PNG / JPG，最大 10 MB',
        drop: '拖入图片或点击浏览',
      },
      actions: {
        cancel: '取消',
        download: '下载封面',
      },
      errors: {
        extractFailed: '抽帧失败',
        saveFailed: '保存封面失败',
        uploadFailed: '上传背景图失败',
        renderFailed: '生成封面失败',
      },
      a11y: {
      },
    },
    videoExport: {
      nothingVisibleToExport: '时间轴上没有可导出的画面，请先添加视频或图片',
      missingMaterials: '有 {count} 个片段的素材已被删除（{names}），请先删除这些片段再导出',
      degradedTitle: '导出已完成，但以下内容未写入视频：',
      degradedImageOverlay: '图片未渲染：{names}',
      degradedSubtitles: '字幕未能烧录到视频中',
      degradedAudioItem: '音频未混入：{names}',
      degradedEmbeddedAudio: '视频原声未混入：{names}',
      blackTailNotice: '视频末尾 {seconds} 秒没有画面，将显示为黑屏',
      moreItems: '等 {count} 个',
      exportCompletedButDownloadFailed: '视频导出已完成但下载失败。请刷新页面后重试，或联系技术支持。',
      exportTimeout: '导出已 10 分钟没有进展，已停止。请重试，或先导出较短的时间轴。',
      exportFailed: '视频导出失败',
      exportCancelled: '已取消导出',
      failedStageMediaResolution: '{count} 个片段的素材不在本地：{names}。请先重新导入或下载这些素材',
      failedStageNormalization: '{count} 个片段无法处理：{names}。文件可能已损坏或格式不受支持',
      failedStageCompose: '合成视频时出错，请稍后重试',
      compositionWarningsTitle: '导出已完成，但部分片段的运镜未能按预览渲染：',
      compositionWarningsTitleFailed: '部分片段的运镜未能按预览渲染：',
      degradedTitleFailed: '以下内容未写入视频：',
    },
    videoSearch: {
      enterKeyword: '请输入搜索关键词',
      searchFailed: '搜索失败，请稍后重试',
      networkError: '搜索失败，请检查网络连接',
      selectVideoFirst: '请先选择要添加的视频',
      selectYoutubeVideoFirst: '请先选择要添加的Youtube视频',
      videoDurationValidationFailed: '当前所有添加的视频总长度必须大于语音段落的时间长度，请继续添加视频',
    },
         scriptPanel: {
       tabsLabel: '脚本类型',
       tabs: {
         narrationScript: '解说脚本',
         aiVideoScript: 'AI视频脚本',
       },
       header: {
         title: '文案/脚本',
         generateScript: '生成脚本',
         convertAllSpeech: '转换全部语音',
         progress: '进度',
         aiGenerate: 'AI 生成',
         generating: '生成中...',
         selectStoryboardPack: '请选择一个分镜包开始',
       },
             actions: {
        convertSpeech: '转换语音',
        searchOnlineVideos: '搜索在线视频',
        completeConversionFirst: '请先完成语音转换',
        previousVideo: '上一个视频',
        nextVideo: '下一个视频',
        editSentence: '编辑句子',
        deleteSentence: '删除句子',
        addSentence: '添加句子',
        deleteSegment: '删除段落',
        convertAllSpeech: '统一转换所有语音',
        convertAllSpeechDesc: '对全部片段依次生成语音',
        aiStoryboard: 'AI分镜',
        aiMatchVideo: 'AI匹配视频',
        aiMatching: 'AI匹配中...',
        aiMatchNotConfigured: 'AI匹配功能未配置',
        noAvailableAnalyzedVideos: '没有可用的已解析视频（可能已被其他段落使用）',
      },
       progress: {
         conversionProgress: '转换进度',
         progressStatus: '进度: {completed}/{total}',
         completed: '已完成',
         failed: '失败',
       },
       editing: {
         save: '保存',
         cancel: '取消',
         saveHint: 'Enter保存 · Esc取消',
         cancelHint: 'Esc',
         editHint: 'Enter',
       },
       emptyState: {
         noScript: '暂无脚本内容',
         clickGenerate: '点击"生成脚本"按钮根据左侧内容生成脚本',
         scriptWillAppear: '文案/脚本将显示在这里',
       },
       narration: {
         label: '解说文案',
         editTooltip: '编辑解说文案',
       },
       video: {
         associatedVideos: '关联视频',
         loadingFailed: '加载失败',
         browserNotSupported: '您的浏览器不支持视频播放。',
         seconds: 's',
         duration: '时长',
         loading: '加载中...',
         checkNetwork: '请检查网络连接或视频URL',
         retry: '重试',
         multipleVideos: '多个',
       },
       errors: {
         speechConversionFailed: '语音转换失败',
         batchConversionComplete: '批量语音转换完成！成功转换 {success} 个片段',
         batchConversionPartial: '批量语音转换完成！成功: {success}/{total} 个片段，失败: {failed} 个片段',
         batchConversionFailed: '批量语音转换失败！所有 {total} 个片段都转换失败',
         audioDownloadFailed: '音频下载失败',
         videoDurationInsufficient: '视频总时长 ({videoDuration}秒) 需要大于当前音频时长 ({audioDuration}秒)',
         audioFileNotFound: '未找到对应的音频文件，请确保已完成语音转换',
         segmentTextEmpty: '片段文本为空',
         sentenceDeleteFailed: '删除句子失败',
         sentenceAddFailed: '添加句子失败',
         speechConvertFailed: '语音转换失败: {error}',
         subtitleRecognitionFailed: '字幕识别失败',
       },
       messages: {
         segmentDeleted: '段落"{title}"已删除',
         sentenceDeleted: '句子删除成功',
         sentenceAdded: '句子添加成功',
         speechConvertComplete: '语音转换完成！成功转换 {success}/{total} 个句子，总时长 {duration}秒',
         confirmDeleteSegment: '确定要删除段落"{title}"吗？此操作不可撤销。',
         newSentencePlaceholder: '请输入新的句子内容...',
         confirmDelete: '删除',
         cancelDelete: '取消',
         speechConvertDescription: '由段落{index}"{title}"的{count}个句子并发转换并拼接生成的语音',
       },
       segments: {
         segmentPrefix: '段落{index}',
         speechSuffix: ' - 语音',
         subtitleSuffix: ' - 字幕',
         generatedFrom: '从"段落{index}"语音识别生成的字幕',
         associatedVideo: '段落{index} - {videoName}',
       },
       voiceSelector: {
         selectVoice: '选择音色',
         voiceType: '音色类型',
         retryLoad: '重试',
         loadingVoices: '正在加载音色...',
         loadFailed: '加载音色类型失败',
         noVoicesAvailable: '暂无可用音色',
         searchPlaceholder: '搜索声音…',
         genderAll: '全部',
         genderMale: '男声',
         genderFemale: '女声',
         noVoicesMatched: '无匹配声音',
         categories: {
           '通用场景': '通用场景',
           '趣味方言': '趣味方言',
           '角色扮演': '角色扮演',
           '播报解说': '播报解说',
           '有声阅读': '有声阅读',
           '其他': '其他'
         },
       },
       aiVideoScript: {
         addSegment: '添加场景',
         removeSegment: '删除场景',
         scriptPlaceholder: '输入这个场景的视频脚本描述...',
         characterImage: '场景人物图',
         sceneImage: '场景图',
         selectImage: '选择图片',
         removeImage: '移除',
         generateVideo: '生成AI视频',
         generating: '生成中...',
         generationFailed: '生成失败',
         retry: '重试',
         generatedVideo: '已生成视频',
         emptyState: '暂无AI视频脚本片段',
         emptyHint: '点击上方"添加场景"按钮开始创作',
         fromMaterials: '从素材选择',
         pasteUrl: '粘贴URL',
         segmentTitle: '场景 {index}',
         cancel: '取消',
         noImagesInMaterials: '素材中暂无图片',
         cancelGeneration: '取消',
         aiGenerate: 'AI 生成',
         aiGenerating: '生成中...',
          modeDescription: '描述生成',
          modeKeyframe: '首尾帧生成',
          modeReference: '参考图生成',
          firstFrameImage: '首帧图片',
          firstFrameRequired: '*必填',
          lastFrameImage: '尾帧图片',
          lastFrameOptional: '(可选)',
          firstFrameMissing: '请先上传首帧图片',
          invalidImageUrl: '请输入有效的 HTTP/HTTPS 链接',
           referenceImage1: '参考图1',
           referenceImage2: '参考图2',
           referenceImage3: '参考图3',
           referenceImage4: '参考图4',
           referenceImageMissing: '请先上传参考图片',
         durationLabel: '时长:',
         expandScript: 'AI 扩写',
         expandingScript: '扩写中...',
         generateScript: 'AI 生成',
         autoTransition: '自动衔接',
         autoTransitionHint: '自动使用上一个视频的末尾帧作为当前视频的首帧',
         previousVideoNotGenerated: '请先生成前一个场景的视频',
         extractingFrame: '正在提取帧...',
         autoTransitionMode: '自动衔接',
         modalTitle: 'AI 视频生成',
         modalSubtitle: 'Seedance \u00b7 字节跳动 Ark 平台',
         promptLabel: '提示词',
         promptPlaceholder: '描述你想要生成的视频内容，例如：一只猫咪在阳光下玩耍，镜头缓缓移动...',
         durationSeconds: '秒',
         aspectRatioLabel: '视频比例',
         landscape: '横屏',
         portrait: '竖屏',
         square: '方形',
         advancedOptions: '高级选项',
         fixedCamera: '固定镜头',
         fixedCameraDesc: '锁定镜头位置，减少镜头移动',
         addWatermark: '添加水印',
         addWatermarkDesc: '在生成视频上添加平台水印',
         resolutionLabel: '分辨率',
         startGenerate: '开始生成',
         sentenceAiVideoButton: 'AI视频',
         sentenceAiVideoGenerating: '生成中…',
         sentenceAiVideoSucceeded: '\u2713 已生成',
         sentenceAiVideoFailed: '失败，重试',
         sentenceAiVideoModalSubtitle: '为当前句生成 AI 视频',
         sentenceAiVideoSuccessToast: 'AI 视频生成成功并已关联脚本',
         sentenceAiVideoFailedToast: 'AI 视频生成失败：{reason}',
         sentenceAiVideoDurationHint: '当前句 {actual}s，已就近选择 {bucket}s（>12s 建议手动拆句）',
         aiPromptButton: 'AI提示词',
         aiPromptGenerating: '生成中…',
         aiPromptRetry: '重新生成',
         aiPromptFailedToast: 'AI 提示词生成失败：{reason}',
         videoScriptGenerating: 'AI 视频脚本生成中…',
         videoScriptFailed: 'AI 视频脚本生成失败',
         videoScriptRetry: '重新生成',
        },
     },
   videoEditing: {
     autoMix: {
       orphansIgnored: '已忽略 {count} 个来自已删除或旧脚本段落的素材',
       videoShort: '第 {list} 段的视频不足以覆盖配音',
       noMaterials: '请先添加视频、音频或图片素材后再使用自动混剪。',
       noScriptMaterials: '自动混剪需要由文本脚本生成的音频和视频素材，请先在「文本脚本」面板完成 TTS 与 AI 视频匹配。',
       replaceConfirmTitle: '替换现有片段？',
       replaceConfirmBody: '将替换视频轨 1 与音频轨 1 中的 {count} 个片段，其他轨道保持不变，可按 Ctrl+Z 撤销',
       applied: '已按 {segments} 个段落完成排布',
       skippedNoAudio: '第 {list} 段尚未生成配音，已跳过',
       skippedNoVideo: '第 {list} 段没有匹配的视频，已跳过',
       duplicatesIgnored: '已忽略 {count} 个旧版本素材',
       trackLocked: '视频轨 1 或音频轨 1 已锁定',
       noTargetTrack: '时间轴缺少视频轨或音频轨，无法自动排布',
       confirm: '替换',
       cancel: '取消',
     },
     clipCut: {
       processing: '正在处理 {count} 个视频切片，请稍候…',
       done: '已成功处理 {count} 个视频切片并保存到本地素材库',
       partialFailed: '{total} 个切片中有 {failed} 个切分失败，已移除',
       failed: '视频切分失败：{message}',
       clipDescription: '从"{name}"剪切的片段，时间范围：{start} - {end}',
     },
     agentDock: {
       fabLabel: 'AI 剪辑助手',
       panelTitle: 'AI 剪辑助手',
       close: '收起',
       minimize: '最小化助手',
       busy: 'Agent 执行中…',
     },
   },
   videoScript: {
     tab: {
       aiVideo: 'AI视频脚本',
       normal: '普通脚本',
     },
     chatToggle: {
       label: '包含对话内容',
       count: '当前对话 {count} 条消息',
       empty: '暂无对话内容',
     },
     customPrompt: {
       placeholder: '输入你的生成需求描述...',
       polish: '优化',
       polishing: '优化中...',
       undo: '撤销',
     },
     generate: {
       aiVideo: '生成AI视频脚本',
       normal: '生成脚本',
     },
     validation: {
       empty: '请至少选择一种输入来源',
     },
   },
   documentPanel: {
     title: '文档编辑',
     creativeBrainstorming: '创意构思',
     creativeBrainstormingAriaLabel: '开启创意构思',
     polishContent: '智能润色当前文档内容',
     polishContentAriaLabel: '润色文档内容',
     generateScript: '根据当前文档内容生成视频脚本',
     generatingScript: '脚本生成中...',
     generateScriptAriaLabel: '生成脚本',
     placeholder: '开始编写您的视频项目文档...',
   },
   contentPolishModal: {
     title: '智能润色',
     subtitle: '让AI帮您优化内容，提升表达效果',
     close: '关闭',
     originalContent: '原始内容',
     noContent: '无内容',
     selectPolishGoals: '选择润色目标',
     selectedCount: '已选择 {count} 个',
     clear: '清空',
     loadingConfig: '加载配置中...',
     configLoadError: '配置加载失败：{error}',
     startPolish: '开始润色 ({count}种目标)',
     polishing: '润色中...',
     selectGoals: '请选择目标',
     polishResults: '润色结果',
     emptyStateTitle: '选择润色目标后，点击"开始润色"生成优化建议',
     emptyStateSubtitle: '支持多选，为每个目标生成专门的润色方案',
     cancel: '取消',
     confirmApply: '确认应用',
     selected: '已选择',
     errors: {
       polishFailed: '润色失败: {error}',
       allPolishFailed: '所有润色尝试都失败了，请重试',
       intensityPolishFailed: '强度{intensity}润色生成失败'
     },
     categoryNames: {
       platform: '平台适配',
       engagement: '互动引导',
       emotional: '情感共鸣',
       conversion: '转化驱动',
       narrative: '叙事表达',
       targeting: '精准定位',
       viral: '传播优化',
       controversial: '争议话题',
       uniqueness: '差异化',
       structure: '结构优化',
       emphasis: '重点突出',
       memorable: '记忆深刻',
       credibility: '可信度',
       immersive: '沉浸体验',
       innovative: '创新思维',
       psychological: '心理驱动',
       motivation: '动机激发',
       practical: '实用价值',
       other: '其他'
     },
     intensityLabels: {
       light: '轻度润色',
       medium: '中度润色',
       strong: '强度润色',
       deep: '深度润色',
       extreme: '极度润色'
     },
     polishGoals: {
       short_video: {
         name: '短视频文案',
         description: '适合抖音、快手等短视频平台的文案风格'
       },
       three_second_hook: {
         name: '三秒钩子',
         description: '开头3秒内抓住观众注意力'
       },
       engage_comments: {
         name: '激发用户评论',
         description: '引导用户互动和留言讨论'
       },
       reader_resonance: {
         name: '激发读者共鸣',
         description: '让读者产生强烈的情感共鸣'
       },
       empathy: {
         name: '激发共情',
         description: '触动读者的情感，产生同理心'
       },
       call_to_action: {
         name: '行动号召',
         description: '引导读者采取具体行动'
       },
       storytelling: {
         name: '故事化表达',
         description: '用故事的方式讲述内容'
       },
       pain_point: {
         name: '痛点切入',
         description: '直击用户痛点，引起关注'
       },
       viral_potential: {
         name: '传播性强',
         description: '容易被分享和传播的内容'
       },
       curiosity_gap: {
         name: '好奇心缺口',
         description: '制造悬念，激发好奇心'
       },
       fan_sb: {
         name: '犯SB',
         description: '故意犯一些小错误，引发用户纠正和评论'
       },
       provoke_debate: {
         name: '故意引战',
         description: '使用专业引战技巧，制造争议性观点激发讨论和辩论'
       },
       differentiation: {
         name: '差异化',
         description: '采用独特视角和创新表达，让内容脱颖而出'
       },
       echo_ending: {
         name: '收尾呼应',
         description: '结尾与开头形成呼应，增强整体性'
       },
       contrast_strong: {
         name: '强烈对比',
         description: '通过鲜明对比突出重点'
       },
       golden_sentence: {
         name: '金句输出',
         description: '包含容易被引用的经典语句'
       },
       data_support: {
         name: '数据支撑',
         description: '用具体数据增强说服力'
       },
       authority_quote: {
         name: '权威引用',
         description: '引用专家或名人观点增加可信度'
       },
       scenario_immersion: {
         name: '场景代入',
         description: '让读者身临其境，增强体验感'
       },
       reverse_thinking: {
         name: '反向思维',
         description: '与常规思路相反，制造惊喜'
       },
       anxiety_marketing: {
         name: '焦虑营销',
         description: '合理利用焦虑心理驱动行动'
       },
       benefit_driven: {
         name: '利益驱动',
         description: '明确指出读者能获得的好处'
       },
       scarcity_urgency: {
         name: '稀缺紧迫',
         description: '营造稀缺感和紧迫感'
       },
       social_proof: {
         name: '社会认同',
         description: '利用从众心理增强说服力'
       },
       emotional_trigger: {
         name: '情绪触发',
         description: '激发强烈的情绪反应'
       },
       practical_tips: {
         name: '实用干货',
         description: '提供具体可执行的方法技巧'
       }
     },
     multiGoalDescription: '同时满足{count}个润色目标：{goals}',
     operationHint: '已选择 {count} 个润色目标，点击开始润色'
   },
    storyboardScriptTab: {
      selectStoryboardPack: '请选择一个分镜包开始',
      selectStoryboardPackHint: '请在下方下拉菜单中选择已生成的分镜包',
      generateSingleVideo: '生成视频',
      generateMultiple: '生成 {count} 个候选视频',
      selectVideo: '选择此视频',
      candidates: '候选视频',
      batchGenerateMultiple: '批量多视频生成',
      videoCount: '数量',
      candidateGenerating: '生成中',
      candidateSucceeded: '已完成',
      candidateFailed: '失败',
      expandTitle: 'AI 扩展描述',
      expandGoalPlaceholder: '输入扩展目标（可选）...',
      expandGoalHint: '留空则默认扩展，也可以指定方向，如：增加环境细节描写、强调人物情绪等。',
      expandStart: '开始扩展',
      expandCancel: '取消',
      queued: '排队中',
      queuedPosition: '位置',
      generationTimeout: '生成超时',
      noPacks: '暂无分镜包',
      selectPackPlaceholder: '选择分镜包...',
      packInfoFrames: '{frames}帧',
      packInfoSeparator: ' - ',
      refreshPackList: '刷新分镜包列表',
      segmentLabel: '分镜 #',
      describingTitle: '正在生成描述...',
      describeAllTitle: '为所有分镜帧生成AI描述',
      describing: '生成中...',
      describeAll: '生成描述',
      generatingInProgress: '有视频正在生成中',
      allVideosGenerated: '所有视频已生成',
      batchGenerateAll: '一键批量生成所有未生成的视频',
      batchGenerate: '一键批量生成',
      generateAllVideosFirst: '请先生成所有分镜视频',
      composing: '正在合成...',
      composeAllVideos: '一键合成所有分镜视频',
      composeVideo: '一键合成视频',
      loadingPack: '正在加载分镜包...',
      describingFrames: '正在为分镜帧生成描述...',
      composeFailed: '合成失败: ',
      retry: '重试',
      addFrame: '添加帧',
      generatedStatus: '已生成 {completed}/{total} 个视频',
      estimatedDuration: '预计总时长: {duration}s',
      confirmDelete: '确认删除',
      deleteConfirmMessage: '确定要删除此分镜帧吗？已生成的视频不会从素材面板中移除。',
      cancel: '取消',
      delete: '删除',
    },
    storyboardPreviewPanel: {
      title: '分镜预览',
      batchCount: '批次数',
      batchCountValue: '{batches} 批 × 2×2（共 {totalCells} 格）',
      batchLabel: '第 {index} / {total} 批',
      aspectRatio: '画面比例',
      totalFrames: '总幕数',
      hint: '每一批都是一次 2×2 Seedream 调用，并以上一批的最后两幕作为参考链式生成。',
      ariaLabel: '{aspectRatio} 分镜预览，{batches} 批链式 2×2 共 {frameCount} 幕',
    },
   welcomeGuide: {
     title: 'AI视频编辑助手',
     descriptionWithMaterials: '试试下面的操作，或直接输入你的指令',
     descriptionWithoutMaterials: '点击建议开始，或直接输入你想做的事情',
     trimFirst: '裁剪第一个视频的前5秒',
     addMusic: '添加一段轻快的背景音乐',
     generateSubtitles: '为所有片段生成字幕',
     adjustVolume: '把第二个片段的音量调低50%',
     searchNature: '帮我搜索一些自然风光的视频素材',
     generateAiVideo: '生成一段科技感的AI视频',
     createScript: '创建一个产品展示的视频脚本',
     searchMusic: '帮我搜索轻快的背景音乐',
   },
   scriptGenerationModal: {
      title: '生成脚本配置',
      close: '关闭',
      languageLabel: '脚本语言',
      languageOptions: {
        chinese: {
          label: '中文',
          description: '生成中文视频脚本'
        },
        english: {
          label: '英语',
          description: '生成英文视频脚本'
        },
        mixed: {
          label: '中英混杂',
          description: '根据内容智能选择语言'
        }
      },
      consistencyLabel: '原文保持程度',
      consistencyOptions: {
        high: {
          label: '高度一致',
          description: '尽可能保持原文表达方式'
        },
        moderate: {
          label: '略微修改',
          description: '适度调整以适合视频表达'
        },
        low: {
          label: '大幅修改',
          description: '大幅优化以提升视频效果'
        }
      },
      segmentCountLabel: '生成段落数',
      segmentCountHint: '建议根据内容长度选择适当的段落数量',
      customRequirementsLabel: '自定义要求',
      customRequirementsOptional: '(可选)',
      customRequirementsPlaceholder: '请描述您对脚本的特殊要求，例如：风格、语调、重点等...',
      charCount: '{current}/{max}',
      cancelButton: '取消',
      generateButton: '开始生成'
    },
    creativeBrainstormingModal: {
      title: '创意构思助手',
      subtitle: '多专家协作，激发创意灵感',
      close: '关闭',
      closeAriaLabel: '关闭弹窗',
      configPanel: {
        customCreativeTitle: '自定义创意',
        customCreativeDescription: '输入您的创意想法，作为专家讨论的依据',
        customCreativePlaceholder: '请输入您的创意想法、特殊要求或期望方向...',
        startButton: '开始构思',
        startButtonDiscussing: '讨论进行中...',
        validationError: '请至少选择一个创作类型和一位创意专家'
      },
      categories: {
        creationType: {
          title: '创作类型',
          description: '选择您的视频内容类型',
          options: {
            brandMarketing: { label: '品牌营销', description: '提升品牌知名度和影响力' },
            educationalTraining: { label: '教育培训', description: '知识传授和技能培训' },
            entertainmentContent: { label: '娱乐内容', description: '娱乐观众，提供轻松体验' },
            productShowcase: { label: '产品展示', description: '展示产品特性和优势' },
            storytelling: { label: '故事叙述', description: '通过故事传达价值观念' }
          }
        },
        creationDomain: {
          title: '创作领域',
          description: '选择您的专业领域',
          options: {
            technologyDigital: { label: '科技数码', description: '前沿科技和数码产品' },
            lifestyle: { label: '生活方式', description: '日常生活和个人成长' },
            businessFinance: { label: '商业金融', description: '商业策略和金融知识' },
            healthMedical: { label: '健康医疗', description: '健康养生和医疗科普' },
            artsCulture: { label: '艺术文化', description: '艺术创作和文化传承' },
            travelFood: { label: '旅游美食', description: '旅行体验和美食分享' }
          }
        },
        creationGoal: {
          title: '创作目标',
          description: '明确您的核心目标',
          options: {
            brandAwareness: { label: '提升品牌知名度', description: '增加品牌曝光和认知度' },
            userEngagement: { label: '增加用户参与度', description: '提高互动和用户黏性' },
            knowledgeEducation: { label: '教育普及知识', description: '传播知识和技能' },
            salesPromotion: { label: '促进产品销售', description: '推动转化和销售增长' },
            audienceEntertainment: { label: '娱乐观众', description: '提供娱乐价值和愉悦体验' }
          }
        },
        contentStrategy: {
          title: '内容策略',
          description: '选择您的内容策略方向',
          options: {
            emotionalResonance: { label: '情感共鸣', description: '通过情感连接打动观众' },
            dataDriven: { label: '数据驱动', description: '基于数据分析制定策略' },
            storyDriven: { label: '故事导向', description: '用故事传达核心信息' },
            interactiveEngagement: { label: '互动参与', description: '鼓励观众参与和互动' },
            professionalAuthority: { label: '专业权威', description: '建立专业形象和权威性' }
          }
        },
        creativeExperts: {
          title: '创意专家',
          description: '选择参与讨论的专家',
          options: {
            creativeDirector: { label: '创意总监', description: '负责整体创意方向和执行' },
            marketingStrategist: { label: '营销策略师', description: '制定市场推广和传播策略' },
            contentWriter: { label: '内容编剧', description: '创作文案内容和故事脚本' },
            visualDesigner: { label: '视觉设计师', description: '设计视觉元素和界面交互' },
            uxExpert: { label: '用户体验专家', description: '优化用户体验和交互流程' }
          }
        }
      },
      experts: {
        creativeDirector: {
          name: '李创意',
          title: '创意总监',
          expertise: ['创意策略', '品牌定位', '视觉概念', '创意执行'],
          personality: '充满想象力，善于从不同角度思考问题，注重创意的独特性和执行可行性'
        },
        marketingStrategist: {
          name: '王策略',
          title: '营销策略师',
          expertise: ['市场分析', '用户洞察', '传播策略', '效果评估'],
          personality: '数据驱动，善于分析市场趋势和用户行为，注重策略的商业价值'
        },
        contentWriter: {
          name: '张文案',
          title: '内容编剧',
          expertise: ['故事结构', '文案创作', '情感表达', '叙事技巧'],
          personality: '富有文采，擅长用文字打动人心，注重内容的情感共鸣和传播力'
        },
        visualDesigner: {
          name: '陈视觉',
          title: '视觉设计师',
          expertise: ['视觉设计', '色彩搭配', '界面交互', '用户体验'],
          personality: '追求美感和功能的平衡，善于用视觉语言传达信息，注重设计的实用性'
        },
        uxExpert: {
          name: '刘体验',
          title: '用户体验专家',
          expertise: ['用户研究', '交互设计', '可用性测试', '体验优化'],
          personality: '以用户为中心，善于发现和解决用户痛点，注重产品的易用性和满意度'
        }
      },
      chatInterface: {
        title: '创意讨论',
        roundLabel: '第 {round} 轮讨论',
        discussingStatus: ' - 专家讨论中...',
        summarizingStatus: ' - 正在总结...',
        exportButton: '导出文案',
        emptyStateTitle: '等待开始讨论',
        emptyStateSubtitle: '配置完成后，专家们将开始创意构思',
        continueButton: '继续讨论',
        summaryButton: '开始总结',
        userInputPlaceholder: '输入您的想法或问题...',
        userInputPlaceholderDiscussing: '专家讨论中，请稍后...',
        userInputPlaceholderSummarizing: '正在总结中，请稍后...'
      }
    },
     defaultContent: {
       documentDefault: '# 视频编辑项目\n\n开始编辑您的视频项目文档...\n\n## 笔记\n- 添加您的项目笔记\n- 记录您的编辑工作流程\n- 跟踪您的进度\n\n## 资源\n- 列出您的视频素材\n- 记录重要时间戳\n- 参考资料',
       scriptSegments: {
         segment1: {
           title: '开场介绍',
           sentences: [
             '大家好，欢迎来到今天的视频教程。',
             '今天我们要学习如何使用这个强大的视频编辑工具。',
             '这个工具可以帮助我们快速创建专业级的视频内容。'
           ]
         },
         segment2: {
           title: '功能演示',
           sentences: [
             '首先，我们来看看界面的基本布局。',
             '左侧是我们的项目文档编辑区域，可以记录项目相关信息。',
             '右侧是视频预览和脚本显示区域。',
             '这样的布局设计让我们能够同时处理文档和视频内容。'
           ]
         },
         segment3: {
           title: '实际操作',
           sentences: [
             '现在让我们开始实际操作演示。',
             '我们可以在左侧编辑器中输入项目相关的文档内容。',
             '同时，右侧的脚本面板会显示对应的文本内容。',
             '这种设计让内容创作变得更加高效和直观。',
             '每个脚本片段都对应着视频中的一个具体段落。'
           ]
         }
       }
     },
    videoChatWindow: {
      inputPlaceholder: '输入消息... (Shift+Enter 换行)',
      creativeBrainstormingTooltip: '创意构思',
      polishContentTooltip: '智能润色当前文档内容',
      generateScriptTooltip: '根据当前文档内容生成视频脚本',
      generateScriptTooltipGenerating: '正在生成脚本...',
      clearChatTooltip: '清空聊天记录',
      sendMessageTooltip: '发送消息',
      clearChatConfirm: '确定要清空所有聊天记录吗？此操作无法撤销。',
      emptyStateTitle: '视频编辑 AI 助手',
      emptyStateSubtitle: '开始与 AI 对话，获取视频编辑建议、脚本优化和创意灵感。',
      scriptOptimizationTitle: '脚本优化',
      scriptOptimizationDesc: '让 AI 帮你改进视频脚本和创意方向',
      editingSuggestionsTitle: '剪辑建议',
      editingSuggestionsDesc: '获取专业的视频剪辑和素材使用建议',
      startChatTitle: '开始与 AI 对话',
      startChatDesc: '输入你的问题或需求，AI 将为你提供帮助',
      agentToggleLabel: 'Agent',
      agentInputPlaceholder: '告诉 Agent 你要编辑什么...',
      inputAriaLabel: '视频编辑对话输入框',
      agentWorkingPlaceholder: 'Agent 正在执行...',
      agentUndoButton: '撤销',
      agentUndoneLabel: '操作已撤销',
      agentOperations: '个操作',
      thinkingInProgress: '思考中...',
      thinkingComplete: '思考过程',
      aiAnalyzingLabel: 'AI 分析中...',
      stopAgentTooltip: '停止 Agent',
      stopButtonLabel: '停止',
      agentBusyThinking: 'Agent 思考中…',
      agentBusyTool: 'Agent 正在执行 {tool}…',
      agentBusyWorking: 'Agent 执行中…',
      agentToolCancelled: '已取消',
      yoloToggleLabel: 'YOLO',
      yoloTitleOn: 'YOLO 已开启：AI 自行决策并跑完全程，不会向你提问',
      yoloTitleOff: '全自动模式已关闭：遇到不确定会向你提问',
      yoloTitleNeedsAgent: '先打开 Agent 模式',
      yoloTitleBusy: '执行中不可切换，结束或停止后可切换',
      yoloTitleLoading: '正在读取全自动模式设置…',
      yoloBadgeTitle: 'YOLO 已开启 — 在 AI 面板工具栏切换',
      yoloNotice: 'YOLO 已开启：本轮全自动执行，可随时点停止',
      yoloNoticeDismiss: '知道了',
      yoloSaveFailed: '全自动模式设置保存失败，已恢复原值。',
      yoloAutoContinue: 'YOLO 自动继续',
    },
    aiChat: {
      welcomePage: {
        title: '开始对话',
        subtitle: '创建新的聊天会话开始 AI 对话。提问、获取帮助或进行友好的交流。',
        creativeAssistantTitle: '创意助手',
        creativeAssistantDesc: '协助写作、头脑风暴和创意项目',
        creativeAssistantPrompt: '帮我围绕……做一次头脑风暴',
        knowledgeAssistantTitle: '知识助手',
        knowledgeAssistantDesc: '提问并获取任何主题的详细解释',
        knowledgeAssistantPrompt: '详细解释一下……的原理',
      },
      emptyConversation: {
        title: '准备开始聊天',
        subtitle: '发送消息以开始对话',
      },
      messagesLabel: '条消息',
      startFrom: '从这里开始',
      replying: '回复中',
      clearChatTooltip: '清空聊天记录',
      sendMessageTooltip: '发送消息',
      aiReplying: 'AI 正在回复中...',
      enterToSendHint: '按 Enter 发送，Shift + Enter 换行',
      conversationList: {
        heading: '对话列表',
        newChat: '新对话',
        noConversations: '暂无对话',
        startNewChat: '开始新对话',
        chatbot: '聊天机器人',
        aiAgent: 'AI 代理',
        messages: '{count} 条消息',
      },
      chatTypeModal: {
        title: '新对话',
        subtitle: '选择聊天类型开始',
        chatbotTab: '聊天机器人',
        workflowTab: '工作流',
        agentTab: '智能体',
        basicChatbot: '基础聊天机器人',
        chatbotDesc: '与基础AI聊天机器人对话。适合快速提问和日常讨论。',
        startChatbot: '开始聊天机器人对话',
        fastResponse: '快速响应',
        quickAnswers: '快速回答',
        naturalChat: '自然对话',
        conversational: '对话式交流',
        easyToUse: '简单易用',
        noSetupNeeded: '无需设置',
        loadingWorkflows: '加载工作流中...',
        failedToLoadWorkflows: '加载工作流失败',
        retry: '重试',
        noWorkflows: '暂无可用工作流',
        createWorkflowFirst: '请先在工作流任务中创建工作流，然后开始新对话',
        active: '活跃',
        nodes: '个节点',
        aiAgentTitle: 'AI 智能体',
        agentDesc: '具有高级功能的智能代理。此功能即将推出。',
        comingSoon: '即将推出',
        taskPlanning: '任务规划',
        multiStepTasks: '多步骤任务',
        webSearch: '网页搜索',
        realtimeInfo: '实时信息',
        codeExecution: '代码执行',
        runCodeSafely: '安全运行代码',
        cancel: '取消',
        workflowsAvailable: '{count} 个工作流可用',
        workflowsAvailableWithEmpty: '{count} 个工作流可用 · {empty} 个为空',
        emptyWorkflowHint: '请先在工作流编辑器中为该工作流添加节点',
        idLabel: '编号',
        updatedAt: '更新于 {time}',
      },
    },
    videoProcessing: {
      tab: '切气口',
      buttons: {
        close: '关闭',
        next: '下一步',
        back: '上一步',
        done: '完成',
        return: '返回',
        minimize: '最小化',
        cancel: '取消',
        retry: '重试',
        startProcessing: '开始处理',
        redetect: '重新检测',
        restored: '点击恢复弹窗',
      },
      presets: {
        loose: '宽松',
        standard: '标准',
        aggressive: '激进',
        custom: '自定义',
      },
      selectVideo: {
        heading: '选择视频',
        description: '选择一个需要处理的口播视频（最长30分钟）',
        noVideos: '暂无视频素材',
        noVideosHint: '请先上传视频素材到素材面板',
        tooLong: '超过30分钟',
      },
      params: {
        detectionPreset: '检测预设',
        volumeThreshold: '音量阈值: {value} dB',
        volumeThresholdHint: '低于此值视为静音',
        minSilenceDuration: '最小静音时长: {value} ms',
        minSilenceHint: '低于此值的短暂停顿将被忽略',
        preservedGap: '保留间隔: {value} ms',
        preservedGapHint: '每个静音段首尾保留的过渡间隔',
      },
      stats: {
        originalDuration: '原时长',
        newDuration: '新时长',
        removedSegments: '移除静音段',
        segments: '段',
        savedTime: '节省时间',
        saved: '节省',
        estimatedNewDuration: '预计新时长',
      },
      progress: {
        preparing: '准备中...',
        processing: '处理中...',
        completed: '处理完成',
        failed: '处理失败',
        detecting: '检测中...',
        detectSilence: '检测静音段',
        networkError: '网络异常',
        networkErrorMsg: '无法连接服务器，请检查网络后重试',
        timeout: '处理超时',
        timeoutMsg: '已等待超过30分钟，后端任务可能仍在运行。请稍后检查素材面板。',
        estimatedRemaining: '预计剩余',
      },
      errors: {
        detectionFailed: '检测失败 ({status})',
        detectionFailedShort: '检测失败',
        detectionError: '检测静音段失败',
        processFailed: '处理请求失败 ({status})',
        processFailedShort: '处理请求失败',
        submitFailed: '提交处理请求失败',
        unknownError: '未知错误',
        queryFailed: '查询进度失败 ({status})',
        queryFailedShort: '查询进度失败',
      },
      segments: {
        empty: '未检测到静音段',
        total: '共 {count} 个静音段',
        segmentsUnit: '段',
        selected: '已选 {count} 个',
        canSave: '可节省 {time} 秒',
        selectAll: '全选',
        deselectAll: '全不选',
        invertSelection: '反选',
        playContext: '试听该段前后上下文',
      },
      waveform: {
        pause: '暂停',
        play: '播放',
        previewEffect: '试听整体效果（跳过已选静音段）',
        stopPreview: '停止预览',
        preview: '试听效果',
        zoomHint: 'Ctrl+滚轮缩放，双击区域自适应缩放',
      },
      duration: {
        minutes: '分',
        seconds: '秒',
      },
      frameExtraction: {
        tab: '视频帧提取',
        selectVideoHeading: '选择要提取帧的视频素材',
        selectVideoEmpty: '暂无视频素材，请先上传',
        ingestProgress: '正在缓存视频以便抓帧…',
        ingestFailed: '视频缓存失败',
        ingestRetry: '重试',
        ingestCancel: '返回',
        capture: '抓取当前帧',
        previousFrame: '上一帧',
        nextFrame: '下一帧',
        playPause: '播放 / 暂停',
        capturedListEmpty: '暂未抓取任何帧 — 拖动进度条到目标时刻后点击抓取。',
        capturedListTitle: '已抓取的帧',
        capturedListCount: '{count} / {max}',
        removeFrame: '移除',
        capReached: '已达 {max} 帧上限，请先移除部分帧再抓取。',
        doneNoFrames: '请至少抓取一帧再保存。',
        done: '保存为帧包',
        saving: '保存中…',
        saveSuccess: '视频帧包已创建',
        saveFailed: '保存视频帧包失败',
        payloadTooLarge: '上传总大小超出限制，请减少帧数或降低 JPEG 质量。',
        seekHint: '空格：播放 / 暂停 · ←/→：上下一帧 · C：抓取',
        loadingDuration: '加载中…',
      },
    },
    mediaPreview: {
      zoomOut: '缩小 (-)',
      zoomIn: '放大 (+)',
      reset: '重置 (0)',
      pause: '暂停 (空格)',
      play: '播放 (空格)',
      close: '关闭 (ESC)',
      imageShortcuts: '快捷键:',
      imageShortcutsZoom: '+/-',
      imageShortcutsReset: '0',
      imageShortcutsClose: 'ESC',
      imageMouseWheel: '滚轮',
      imageMouseDrag: '拖拽',
      mediaShortcutsSpace: '空格',
      mediaShortcutsClose: 'ESC',
      imageShortcutsLine1: '快捷键: +/- 缩放 | 0 重置 | ESC 关闭',
      imageShortcutsLine2: '鼠标: 滚轮 缩放 | 拖拽 移动图片',
      mediaShortcutsLine: '快捷键: 空格 播放/暂停 | ESC 关闭',
    },
    storyboardPack: {
      defaultTitle: '分镜包',
      frames: '帧',
      close: '关闭',
      originalImage: '原始分镜大图',
      noFrames: '暂无帧数据',
      frame: '帧',
      position: '位置',
      row: '行',
      column: '列',
      noDescription: '未生成描述',
      deletePack: '删除分镜包',
      addToMaterials: '全部添加到素材',
      useInScript: '在分镜脚本中使用',
      materials: '素材',
      prompt: '提示词',
      gridSizeLabel: '宫格规格',
      frameCountLabel: '帧数',
      gridWillGenerate: '将生成 {rows}x{cols} = {total} 格分镜',
      gridWillUse: '将生成 {rows}x{cols} = {total} 格，使用前 {value} 帧',
      partialBadge: '不完整',
      partialBanner: '分镜包不完整：仅生成 {completed}/{total} 帧（{batchesDone}/{batchesTotal} 批次成功），缺失的分镜未显示。',
      partialMissingScenes: '缺失的分镜：{scenes}',
      partialErrorPrefix: '原因：',
    },
    mobileWarning: {
      tablet: '平板设备',
      mobile: '手机设备',
      mobileDevice: '移动设备',
      title: '暂不支持{device}',
      description: '为了提供更好的使用体验，请在电脑上访问本应用。',
      useDesktop: '建议使用电脑访问',
    },
    sceneCountInput: {
      label: '幕数',
      placeholder: '输入幕数 (1-16)',
      batchesHint: '共生成 {count} 幕，按 2×2 分镜链式分成 {batches} 批（每批 {batchSize} 幕）。',
      maxScenesExceededTip: '最多支持 {max} 幕分镜。',
    },
    creativeBrainstorming: {
      inputPlaceholder: '输入您的想法或问题...',
      sendHint: '按 Enter 发送，Shift+Enter 换行',
    },
    audioSearchModal: {
      title: '搜索音频',
      searchPlaceholder: '输入音频搜索关键词，如：ambient music, nature sounds...',
      searchButton: '搜索',
      searching: '搜索中...',
      audioTypeLabel: '音频类型：',
      audioTypeAll: '全部',
      audioTypeMusic: '音乐',
      audioTypeSoundEffect: '音效',
      audioTypeSpeech: '语音',
      audioTypeAmbient: '环境音',
      audioTypeNature: '自然音',
      sortByLabel: '排序方式：',
      sortByScore: '相关度',
      sortByDownloads: '热度(下载量)',
      sortByRating: '评分',
      sortByDurationDesc: '时长(长到短)',
      sortByDurationAsc: '时长(短到长)',
      sortByCreatedDesc: '最新',
      sortByCreatedAsc: '最早',
      durationFilterLabel: '时长过滤：',
      durationMinPlaceholder: '最小(秒)',
      durationMaxPlaceholder: '最大(秒)',
      durationTo: '至',
      resultsTitle: '搜索结果',
      resultsCount: '({count} 个音频)',
      selectedCount: '已选择: {count}',
      clearSelection: '清空选择',
      noResults: '未找到相关音频',
      noResultsHint: '尝试使用不同的关键词或调整过滤器',
      noQueryTitle: '输入关键词开始搜索音频',
      noQueryHint: '支持搜索环境音、音效、音乐等各类音频',
      previewTitle: '音频预览',
      descriptionLabel: '描述',
      audioInfoLabel: '音频信息',
      durationLabel: '时长:',
      licenseLabel: '许可证:',
      sizeLabel: '大小:',
      formatLabel: '格式:',
      channelsLabel: '声道',
      sampleRateLabel: '采样率:',
      tagsLabel: '标签',
      addingAudios: '正在添加 {count} 个音频，请稍候...',
      addedCount: '已选择 {count} 个音频',
      cancelButton: '取消',
      addingButton: '正在添加...',
      addSelectedButton: '添加选中音频 ({count})',
    },
    imageSearchModal: {
      title: '搜索图片',
      searchPlaceholder: '输入搜索关键词，如：风景、人物、建筑...',
      searchButton: '搜索',
      searching: '搜索中...',
      orientationLabel: '方向:',
      orientationAll: '全部',
      orientationLandscape: '横向',
      orientationPortrait: '纵向',
      orientationSquarish: '方形',
      colorLabel: '颜色:',
      colorAll: '全部',
      colorBlackAndWhite: '黑白',
      colorBlack: '黑色',
      colorWhite: '白色',
      colorYellow: '黄色',
      colorOrange: '橙色',
      colorRed: '红色',
      colorPurple: '紫色',
      colorMagenta: '洋红',
      colorGreen: '绿色',
      colorTeal: '青色',
      colorBlue: '蓝色',
      orderByLabel: '排序:',
      orderByRelevant: '相关度',
      orderByLatest: '最新',
      orderByPopular: '热门',
      selectedCount: '已选择 {count} 张图片',
      clearSelection: '清空选择',
      addingImages: '添加中...',
      addSelectedButton: '添加选中图片 ({count})',
      deselect: '取消选择',
      select: '选择',
      addToMaterials: '添加到素材',
      noDescription: '无描述',
      noResultsTitle: '暂无搜索结果',
      noResultsHint: '输入关键词开始搜索图片',
      imagePreview: '图片预览',
      prevPage: '上一页',
      nextPage: '下一页',
      pageInfo: '第 {current} 页，共 {total} 页',
    },
    aiImageModal: {
      title: 'AI 图像生成',
      subtitle: 'Seedream · 字节跳动 Ark 平台',
      tabBasic: '基础生成',
      tabCharacter: '人物建模',
      tabScene: '场景建模',
      tabStoryboard: '分镜生成',
      cancelButton: '取消',
      generatingButton: '生成中...',
      generateButton: '开始生成',
    },
    basicGenerationTab: {
      promptLabel: '提示词',
      promptPlaceholder: '描述你想要生成的图片内容... 从右侧选择参考图，或直接在提示词中输入 @[图片名] 引用',
      sizeLabel: '图片尺寸',
      size1kSquare: '1:1 (1024×1024)',
      size2kSquare: '1:1 (2048×2048)',
      size169Landscape: '16:9 (1280×720)',
      size916Portrait: '9:16 (720×1280)',
      size169Wide: '16:9 (1024×576)',
      size916Wide: '9:16 (576×1024)',
      countLabel: '生成数量',
      countUnit: '张',
      watermarkLabel: '添加水印',
      watermarkDesc: '在生成图片上添加平台水印',
    },
    storyboardTab: {
      aspectRatioLabel: '画面比例',
      aspectRatio11: '1:1 方形',
      aspectRatio169: '16:9 横屏',
      aspectRatio916: '9:16 竖屏',
      aspectRatio43: '4:3 横屏',
      aspectRatio34: '3:4 竖屏',
      promptLabel: '提示词',
      promptPlaceholder: '描述您想要生成的分镜内容... 输入 @ 关联参考图',
      settingsTitle: '分镜设置',
      settingsLocked: '已锁定',
      scriptPreviewLabel: '剧本预览（共 {count} 幕）',
      languageLabel: '{lang}',
      backToInput: '← 返回修改输入',
      shotNumber: '第 {number} 幕',
      shotPlaceholder: '第 {number} 幕剧本...',
      emptyScript: '剧本为空，请返回上一步重新生成',
      chatTitle: '与 AI 对话修改剧本',
      chatYou: '你：',
      chatAI: 'AI：',
      chatPlaceholder: '例如：把第 3 幕改为夜晚雨天',
      chatSend: '发送',
      confirmGenerate: '确认并生成分镜',
      scriptMinLengthHint: '请确保所有剧本不少于 5 个字符',
      nextStepGenerate: '下一步：生成分镜剧本',
      generatingScript: '正在生成剧本...',
      scriptInfo: '将先生成 {count} 幕剧本供确认，画面比例 {ratio}（语言：{lang}）',
      advancedOptions: '高级选项',
      skipScript: '跳过剧本，直接生成分镜（旧流程）',
      generatingFrames: '正在生成 {count} 格分镜...',
      generatingFramesDesc: 'AI 正在根据剧本绘制并自动裁剪',
      croppedFrames: '已裁剪为 {count} 张分镜，并绑定剧本',
      gridLabel: '宫格:',
      generateNew: '继续生成新分镜',
      retryButton: '重试',
      scriptGenerateFailed: '剧本生成失败',
      scriptReviseFailed: '剧本修改失败',
      scriptUpdated: '已更新剧本（{count} 幕）。',
      backConfirm: '返回修改输入将清空当前剧本草稿，是否继续？',
      generateFailed: '分镜生成失败，请重试',
      storyboardImageAlt: '分镜画面',
      partialFramesNotice: '部分批次失败：{completed}/{total} 批次成功，未生成的分镜不会显示。',
      partialMissingScenes: '缺失的分镜：{scenes}',
      emptyFramesNotice: '未生成任何分镜，请重试。',
    },
    gridSizeSelectorTab: {
      frameCountLabel: '分镜数量',
      gridUnit: '格',
      custom: '自定义',
      placeholder: '输入分镜数量 (1-64)',
      willGenerate: '将生成 {rows}x{cols} = {total} 格分镜',
      willUse: '将生成 {rows}x{cols} = {total} 格，使用前 {value} 帧',
    },
    videoAnalysisModal: {
      title: 'AI视频解析结果',
      subtitle: '智能分析视频内容',
      closeTooltip: '关闭',
      videoDuration: '视频时长',
      framesExtracted: '提取帧数',
      processingTime: '处理时间',
      analysisTime: '分析时间',
      frameAnalysisTitle: '逐帧分析结果',
      frameLabel: '第{number}帧',
      timePoint: '时间点',
      summaryTitle: '分析总结',
      errorTitle: '解析失败',
      errorDefaultMessage: '视频解析过程中出现错误',
      closeButton: '关闭',
      loadingTitle: '正在加载解析结果',
      loadingDesc: '请稍候...',
      videoLabel: '视频:',
      secondsUnit: '秒',
      framesUnit: '帧',
    },
    videoScriptProgressModal: {
      titleWithVideo: '视频理解生成脚本',
      titleWithoutVideo: '生成脚本',
      stepPreparing: '准备中...',
      stepAnalyzing: '正在分析视频内容...',
      stepGenerating: '正在生成脚本...',
      stepProcessing: '处理中...',
      descAnalyzing: '正在分析视频 ({analyzed}/{total})',
      descGeneratingWithVideo: '基于视频分析结果生成脚本内容',
      descGeneratingWithoutVideo: '基于对话内容生成脚本',
      descPleaseWait: '请稍候...',
      analyzingVideo: '正在分析: {name}',
      statCompleted: '已完成',
      statProcessing: '处理中',
      statFailed: '失败',
      errorTitle: '处理过程中遇到问题',
      cancelButton: '取消',
    },
    videoCacheIndicator: {
      loading: '预加载中...',
      loaded: '已缓存',
      error: '加载失败',
      notCached: '未缓存',
    },
    chatMessageBubble: {
      thinking: '思考中...',
      thoughtProcess: '思考过程',
      analyzingIntent: '正在分析意图',
      normalChat: '普通对话',
      copiedTitle: '已复制!',
      copyMessageTitle: '复制消息',
      convertToScriptTitle: '转换视频脚本',
      generating: '生成中',
      copied: '已复制',
    },
    videoCut: {
      title: '剪切素材',
      timelineControl: '时间轴控制',
      selectRange: '选择范围:',
      dragGreenStart: '拖拽绿色控制条调整开始时间',
      dragRedEnd: '拖拽红色控制条调整结束时间',
      blueCurrentPos: '蓝色线条表示当前播放位置',
      setStart: '设为开始',
      setEnd: '设为结束',
      createClip: '创建切片',
      preview: '预览:',
      selectToPreview: '选择切片进行预览',
      clipList: '切片列表',
      clip: '切片',
      clipCount: '个切片',
      exportClips: '保存本地切片',
      noClips: '还没有创建任何切片',
      startBeforeEnd: '开始时间必须小于结束时间',
      minDuration: '切片时长至少需要0.5秒',
      clipCreated: '已创建切片：',
      clipDeleted: '切片已删除',
      noClipsToExport: '没有可导出的切片',
      noMaterial: '原始素材不存在',
      clipsExported: '已保存 ',
      exportUnavailable: '导出功能不可用',
      startTimeLabel: '开始时间:',
      endTimeLabel: '结束时间:',
    },
    convertToScript: {
      title: '生成脚本',
      subtitle: '将对话内容转换为视频脚本',
      parameterSettings: '参数设置',
      scriptLanguage: '脚本语言',
      chinese: '中文',
      english: '英文',
      mixed: '中英混合',
      segmentCount: '脚本段落数量:',
      segments: '段',
      analysisDepth: '分析深度',
      basic: '基础',
      quickGen: '快速生成',
      detailed: '详细',
      balancedQuality: '平衡质量',
      comprehensive: '全面',
      deepAnalysis: '深度分析',
      additionalOptions: '附加选项',
      includeVisual: '包含视觉元素分析',
      visualDesc: '分析视频中的场景、物体、人物等视觉信息',
      includeAudio: '包含音频分析',
      audioDesc: '分析视频中的语音、音乐、音效等音频信息',
      videoUnderstanding: '视频理解',
      enabledDesc: '已启用视频理解，选择视频后将自动分析并生成脚本',
      disabledDesc: '视频理解已关闭，将仅根据对话内容生成脚本',
      analysisMode: '分析模式',
      quickAnalysis: '快速分析',
      coverOnly: '仅分析封面',
      proAnalysis: '专业分析',
      multiFrame: '多帧深度分析',
      selectVideoDesc: '选择视频素材参与脚本生成',
      videoStatsPrefix: '共 ',
      videoStatsTotal: ' 个视频，其中 ',
      videoStatsAnalyzed: ' 个已解析，',
      videoStatsPending: ' 个待解析',
      selectedUnanalyzedPrefix: '已选中 ',
      selectedUnanalyzed: ' 个待解析视频，生成时将自动进行分析',
      noVideos: '暂无可用的视频素材',
      pleaseUpload: '请先上传或搜索视频素材',
      selectedCountPrefix: '已选 ',
      selectedCount: ' 个视频',
      selectAll: '全选',
      deselectAll: '取消全选',
      analyzed: '已解析',
      pending: '待解析',
      unknownDuration: '未知时长',
      chatPreview: '对话内容预览：',
      footerWithVideo: '将使用 {count} 个视频生成脚本',
      footerWithAnalysis: '（{count} 个需先分析）',
      footerNoVideo: '将根据对话内容生成脚本',
      generating: '生成中...',
      startGenerate: '开始生成',
    },
    notFound: {
      title: '页面未找到',
      description: '您访问的页面不存在或已被移除。',
      goHome: '返回首页',
      goBack: '返回上一页',
    },
    setupGuide: {
      title: '欢迎使用 Ecliptrix',
      description: 'AI 功能需要先配置模型 API 凭证才能使用。素材浏览与剪辑不受影响——您可以随时完成配置。',
      stepProviderTitle: '添加模型服务商',
      stepProviderDesc: '填入 AI 服务商的 API 地址与密钥',
      stepTestTitle: '测试连接',
      stepTestDesc: '一键验证密钥是否可用',
      stepAssignTitle: '分配给功能',
      stepAssignDesc: '为对话、混剪、视觉理解选择模型',
      goToSettings: '前往设置',
      later: '稍后再说',
      settingsAttentionHint: '模型凭证待配置',
    },
    setupWizard: {
      title: '先把 AI 能力接通',
      subtitle: '对话、AI 混剪、配音、字幕和素材库都需要你自己的 API Key。',
      privacyNote: 'Key 只保存在本机。',
      duration: '模型约 2 分钟；其余为可选，随时可在设置里补充。',
      stepOverview: '总览',
      stepProvider: '连接服务商',
      stepModels: '选择模型',
      stepSearch: '联网搜索',
      stepDone: '准备就绪',
      stepVoice: '语音与字幕',
      stepGeneration: 'AI 图片与视频',
      stepMedia: '素材库',
      stepSource: '选择来源',
      stepRouter: '连接中转站',
      stepRouterModels: '中转站模型',
      stepManualOnly: '手动配置项',
      sourceStep: {
        title: '你想怎样配置 AI 能力？',
        desc: '为对话、配音、生图、视频与素材库选择一个能力来源。切换时不会删除另一边已有的配置。',
        saveFailed: '保存选择失败，请重试。',
      },
      routerStep: {
        name: 'AI 能力中转站（SkillRouter）',
        title: '连接 AI 能力中转站',
        desc: '一把 SkillRouter Key 即可覆盖对话、配音、生图、视频与三类素材库。',
        continueConnected: '使用已保存的 Key 继续',
        needsKey: '验证通过后才能继续，也可以先保存、稍后再验证。',
      },
      routerModelsStep: {
        title: '选择中转站模型',
        desc: '每个槽位已预选推荐模型，可逐个调整，也可直接保留默认。',
      },
      manualOnlyStep: {
        title: '仍需手动配置',
        desc: '中转站暂不提供联网搜索、字幕识别与声音复刻，需要你自己的 Key。也可以先跳过，之后在设置里补上。',
        skipAll: '先跳过这些',
        notRouterNote: '中转站暂不提供',
      },
      routedByRouter: {
        unavailableDesc: '中转站已对你的账号关闭该能力。',
        useOwn: '该能力改用自己的配置',
        useOwnBusy: '正在切换…',
        useOwnFailed: '切换失败，请重试。',
      },
      group: {
        models: { title: 'AI 模型', desc: '对话、AI 混剪与视觉审阅。' },
        voice: { title: '语音与字幕', desc: '配音合成、字幕识别和声音克隆所需的凭证。' },
        generation: { title: 'AI 图片与视频', desc: '同一个火山方舟 Key 即可使用 Seedream 图片和 Seedance 视频。' },
        media: { title: '素材库', desc: '可在剪辑中使用的视频、图片和音效素材。' },
        search: { title: '在线查资料', desc: '让助手能在线查资料。' },
      },
      stepCounter: '第 {current} 步 / 共 {total} 步',
      start: '开始配置',
      resume: '继续配置',
      later: '稍后再说',
      back: '返回',
      backToKey: '返回修改 Key',
      next: '继续',
      saveContinue: '保存并继续',
      verifyContinue: '验证并继续',
      verifying: '正在验证…',
      saving: '正在保存…',
      savingChat: '正在验证对话模型…',
      saveTest: '保存并测试',
      testing: '正在测试…',
      saveAnyway: '仍然保存并继续',
      skipSearch: '暂不使用联网搜索',
      skipVerify: '跳过验证，手动填写模型名',
      retry: '重试',
      finish: '开始创作',
      finishPartial: '先进入应用',
      finishPartialNote: '还有 {count} 项未配置，可随时在设置中补全。',
      doneTitle: '准备就绪',
      donePartialTitle: '还差一点',
      doneDesc: '下面的能力都已配置，之后可随时在设置中调整。',
      openSettings: '在设置中查看',
      rerun: '重新运行设置向导',
      rerunDesc: '重新走一遍模型、语音、AI 生成、素材库和搜索的配置流程。',
      needsSetup: '待配置',
      discardPrompt: '有尚未提交的输入，确定关闭并放弃吗？',
      keepEditing: '继续编辑',
      discard: '放弃',
      showKey: '显示',
      hideKey: '隐藏',
      providerTitle: '连接模型服务商',
      providerDesc: '选择你持有 API Key 的服务商。',
      savedProviders: '本机已保存',
      regionDomestic: '国内',
      regionInternational: '国际',
      customProvider: '自定义（OpenAI 兼容）',
      usingSaved: '使用已保存的「{name}」，它的 Key 已保存在本机。',
      apiKey: 'API Key',
      apiKeyPlaceholder: '粘贴你的 API Key',
      keyKept: '已保存。留空则保持不变。',
      apiUrl: 'API 地址',
      providerName: '显示名称',
      advanced: '高级',
      modelsTitle: '选择模型',
      modelsDesc: '一个模型可以覆盖多个功能；已经配置好的功能保持不变。',
      mainModel: '模型',
      manualModel: '例如 deepseek-chat',
      useSameForAll: '同一模型用于',
      visionHint: '需要支持图片输入的模型。',
      visionLikely: '该模型可能支持图片输入。',
      searchTitle: '添加联网搜索',
      searchDesc: '让助手能在线查资料，可选。',
      searchKeys: 'Tavily API Key',
      searchKeysHint: '每行一个，最多 {max} 个。',
      getKey: '获取 Tavily Key',
      cap: {
        chat: { name: '对话与 Agent', desc: '与剪辑助手对话' },
        fast: { name: '快速模型', desc: '翻译等简短辅助任务' },
        video_cut: { name: 'AI 混剪', desc: '自动剪切并编排片段' },
        vision: { name: '视觉审阅', desc: '查看画面与图片' },
        research: { name: '研究', desc: '收集并整理资料来源' },
        web_search: { name: '联网搜索', desc: '在网上搜索素材与资料' },
        tts: { name: '配音合成', desc: '把文案合成为配音' },
        asr: { name: '字幕识别', desc: '从语音自动生成字幕' },
        voice_clone: { name: '声音克隆', desc: '复刻声音用于解说' },
        ai_image: { name: 'AI 图片', desc: '用 Seedream 生成图片' },
        ai_video: { name: 'AI 视频', desc: '用 Seedance 生成视频片段' },
        video_library: { name: '视频素材库', desc: '在 Pexels 搜索视频素材' },
        image_library: { name: '图片素材库', desc: '在 Unsplash 搜索图片' },
        audio_library: { name: '音效库', desc: '在 Freesound 搜索音效' },
      },
      state: {
        ready: '已配置',
        inherited: '沿用对话模型',
        missing: '待配置',
        invalid: '配置不完整',
        indeterminate: '无法确认',
        unavailable: '暂不可用',
        readyRouter: '就绪 · 由 SkillRouter 提供',
        optedOut: '不使用',
      },
      source: {
        router: '由 SkillRouter 提供',
        database: '设置',
        environment: '环境变量',
        inherited: '沿用',
      },
      err: {
        keyRequired: '请先填写 API Key。',
        keyPlaceholder: '这看起来是模板占位符，不是真实的 Key。',
        keyInvalid: 'Key 无效或无权限，请检查后重试。',
        unreachable: '无法连接到服务商，请检查网络或 API 地址。',
        noModelList: '该服务商未提供模型列表，请直接填写模型名。',
        chatFailed: '对话模型无法连通，因此其余项均未保存。',
        slotFailed: '保存失败：',
        searchUnreachable: '已保存，但连接测试未通过。',
        tooManyKeys: '最多支持 {max} 个 Key。',
        generic: '出了点问题。',
      },
    },
    skillrouter: {
      title: '能力来源',
      description: '选择 AI 能力从哪里来：用一把 Key 的「AI 能力中转站」，或逐项使用你自己的服务商配置。两边的配置都会保留。',
      sidebarDesc: '中转站或自己的服务商',
      sourceBadge: '中转站',
      chooser: {
        label: '能力来源',
        recommended: '推荐',
        hint: '之后可随时在「设置 → 能力来源」切换，两边的配置都会保留。',
        router: {
          title: 'AI 能力中转站',
          desc: '一把 Key，搞定对话、配音、生图、视频与素材库。',
          points: ['2 分钟完成', '无需分别注册各家服务'],
        },
        manual: {
          title: '手动配置',
          desc: '逐个填写各家服务商的 Key，完全自己掌控。',
          points: ['可选任意服务商'],
        },
      },
      connect: {
        title: '连接 AI 能力中转站',
        noAccount: '还没有账号？先去中转站注册，再在「我的密钥」里创建一把 Key。',
        register: '前往 skillrouter.net 注册',
        registerHint: '会在系统浏览器中打开。',
        keyLabel: 'API Key',
        keyPlaceholder: 'ar-…',
        keyHint: '粘贴后会自动验证；验证本身不消耗额度。',
        prefixHint: '这看起来不像中转站的 Key（通常以 ar- 开头），仍可继续验证。',
        savedKey: '已保存的 Key：',
        advanced: '高级：自定义中转站地址',
        baseUrlLabel: '中转站地址',
        baseUrlHint: '默认 https://www.skillrouter.net。仅本机调试可使用 http://localhost。',
        verify: '验证',
        verifySaved: '验证已保存的 Key',
        verifying: '正在验证…',
        saveAndUse: '保存并使用中转站',
        saving: '正在保存…',
        saveLater: '先保存，稍后验证',
        coverageTitle: '中转站将提供以下能力',
        privacy: '选择中转站后，你的提示词与素材请求将经由 skillrouter.net 转发；Key 只保存在本机后端，不会出现在界面或日志中。',
        result: {
          ok: '已连接 · {ms} ms',
          stillManual: '仍需手动配置：',
          invalid_credentials: { title: 'Key 无效或已被吊销', hint: '请到中转站「我的密钥」确认，或重新创建一把。' },
          unreachable: { title: '无法连接中转站', hint: '请检查网络与中转站地址后重试。' },
          upstream_error: { title: '中转站暂时不可用', hint: '服务端返回了异常，请稍后再试；也可以先保存，稍后验证。' },
          unverifiable: { title: '暂时无法验证', hint: '这次没能得到明确结果，可以重试，或先保存稍后验证。' },
        },
      },
      coverage: {
        sourceLabel: '来源',
        source: { router: '中转站', manual: '自己的配置' },
        viaRouter: '由中转站提供',
        usingOwn: '使用你自己的配置',
        unavailable: '中转站暂未开通',
        manualOnlyNote: '中转站暂不提供，需手动配置',
      },
      quota: {
        label: '今日额度',
        remaining: '剩余 {remaining} / {limit} {unit}',
        resetsAt: '{time} 重置',
        resetHint: '额度按 UTC 零点重置，此处已换算为本地时间。',
        low: '额度即将用完',
        exhausted: '今日额度已用完',
      },
      slots: {
        hint: '已为每个槽位预填推荐模型，也可以手动指定。',
        staleAt: '显示的是缓存列表 · 上次更新 {time}',
        refresh: '刷新模型列表',
        choose: '选择模型',
        recommended: '推荐',
        test: '测试',
        testing: '测试中…',
        testOk: '连接正常 · {ms} ms · {model}',
        testFailed: '测试未通过：',
        loadFailed: '无法加载模型列表',
        loadFailedHint: '请检查网络后重试。',
        emptyTitle: '中转站暂无可用模型',
        emptyHint: '请联系中转站运营方，或把对话能力改用你自己的配置。',
        retry: '重试',
        chatOnly: '仅文本槽位',
        visionIncompatible: '该模型与视觉槽位不兼容，请换一个模型。',
      },
      notice: { routed: '当前由 AI 能力中转站提供', useOwn: '改用自己的配置', switching: '正在切换…' },
      panel: {
        loadFailed: '无法读取能力来源设置',
        retry: '重试',
        connectionTitle: '中转站连接',
        keyLabel: 'Key',
        state: { connected: '已连接', unverified: '未验证', invalid: 'Key 无效', unreachable: '无法连接' },
        checkedAt: '上次验证 {time}',
        checkedAtStale: '上次验证于 {hours} 小时前 · 正在重新检查',
        reverify: '重新验证',
        verifying: '验证中…',
        replaceKey: '更换 Key',
        clearKey: '清除 Key',
        openConsole: '打开中转站控制台',
        clearConfirmTitle: '清除中转站 Key？',
        clearConfirmBody: '清除后将回到手动配置，所有能力改用你自己的服务商配置（手动配置本身不会被改动）。',
        clearConfirmAction: '清除并回到手动',
        keyCleared: '已清除 Key，已回到手动配置',
        keyReplaced: '已更新中转站 Key',
        switchedToRouter: '已切换到中转站，手动配置已保留',
        switchedToManual: '已切换到手动配置，中转站设置已保留',
        coverageTitle: '能力覆盖',
        coverageDesc: '逐项选择由中转站还是你自己的配置提供。联网搜索、字幕识别、声音复刻中转站暂不提供。',
        slotsTitle: '对话模型',
        slotsDesc: '五个对话槽位各自使用的中转站模型。',
      },
    },
    routerErrors: {
      credential_not_configured: { title: '还没有填写中转站 Key', hint: '请先在「设置 → 能力来源」连接中转站，或把该能力改用自己的配置。' },
      router_key_required: { title: '需要先填写 Key', hint: '启用中转站前，请先填写并保存 Key。' },
      router_key_invalid: { title: 'Key 无效或已被吊销', hint: '请到中转站「我的密钥」确认后重新填写。' },
      router_capability_denied: { title: '当前账号无权使用该能力', hint: '请联系中转站运营方开通，或把该能力改用自己的配置。' },
      router_capability_unavailable: { title: '中转站暂未开通该能力', hint: '可以稍后再试，或把该能力改用自己的配置。' },
      router_quota_exceeded: { title: '今日额度已用完', hint: '额度将于 {time} 重置。', hintFallback: '额度将在重置后恢复。' },
      router_busy: { title: '中转站正忙', hint: '请约 {seconds} 秒后再试。', hintFallback: '请稍候再试。' },
      content_rejected: { title: '内容被拒绝', hint: '提示词未通过审核，请修改后重试。' },
      router_invalid_request: { title: '请求不符合要求', hint: '请根据下面的原因调整后重试。' },
      router_upstream_error: { title: '中转站上游暂时不可用', hint: '这通常是临时问题，请稍后重试。' },
      router_unreachable: { title: '无法连接中转站', hint: '请检查网络连接和中转站地址。' },
      router_models_unavailable: { title: '中转站暂无可用模型', hint: '请联系中转站运营方，或切换为手动配置。' },
      generation_submission_unknown: { title: '提交结果未知', hint: '任务可能已被受理。请先到中转站查看用量，不要重复提交。' },
      invalid_base_url: { title: '中转站地址无效', hint: '需要 https 地址（本机调试可用 http://localhost），且不含账号、参数或锚点。' },
      credential_malformed: { title: 'Key 格式不正确', hint: 'Key 应为 8–256 个字符且不含空白。' },
      unknown_capability: { title: '未知的能力', hint: '这个能力不能由中转站提供，请刷新页面后重试。' },
      unknown_slot: { title: '未知的模型槽位', hint: '请刷新页面后重试。' },
      unknown: { title: '出了点问题', hint: '请稍后重试。' },
    },
    integrations: {
      volcano_tts: {
        name: '语音合成',
        desc: '火山引擎 · 把文案合成为配音',
        pitfall: '请使用「豆包语音」新版控制台的 API Key，而不是 APP ID 或 Access Token。资源 ID 决定可用的音色：2.0 音色选 seed-tts-2.0，1.0 音色选 seed-tts-1.0；选错会导致合成失败。',
      },
      volcano_asr: {
        name: '字幕识别',
        desc: '火山引擎 · 从语音自动生成字幕',
        pitfall: '字幕识别用的是另一个应用：「流式语音识别」应用的 APP ID 与 Access Token，与语音合成的 API Key 不通用；同一个 APP ID 的合成与识别授权也相互独立。这里不会再借用配音卡片里填的内容。',
      },
      volcano_voice_clone: {
        name: '声音克隆',
        desc: '火山引擎 · 复刻你自己的声音',
        pitfall: '除了这些凭证，还需要在控制台另外购买 speaker_id（声音名额），它不属于 Key 的一部分。本项无法免费验证，会在你第一次训练声音时才校验。',
      },
      ark_image: {
        name: 'AI 图片生成（Seedream）',
        desc: '火山方舟 · 图片、分镜图和封面',
        pitfall: '此凭证仅用于图片、分镜图和 AI 封面。原有图片配置已保留；视频请单独配置。请在「开通管理」中开通 Seedream；保存和检查连接不会收费生成图片。',
      },
      ark_video: {
        name: 'AI 视频生成（Seedance）',
        desc: '火山方舟 · 独立凭证与默认视频模型',
        pitfall: '单独填写视频凭证并选择默认模型，在「开通管理」中开通该模型。免费检查只验证任务列表鉴权；模型权限及真实出片需在实际生成时验证。',
      },
      pexels: {
        name: 'Pexels 视频素材库',
        desc: '搜索免费的视频素材',
        pitfall: '免费额度有调用频率限制。最多可添加 5 个 Key，应用会轮换使用。',
      },
      unsplash: {
        name: 'Unsplash 图片素材库',
        desc: '搜索免费的高质量图片',
        pitfall: '请填写应用的 Access Key（不是 Secret Key）。免费的演示应用有频率限制，最多可添加 5 个 Key 轮换使用。',
      },
      freesound: {
        name: 'Freesound 音效库',
        desc: '搜索并试听免费音效',
        pitfall: '免费申请。应用只用来搜索和试听；下载原始高品质音频需要 OAuth，这里不涉及。',
      },
      field: {
        apiKey: 'API Key',
        appId: 'APP ID',
        accessToken: 'Access Token',
        accessKey: 'Access Key',
        appKey: 'App Key',
        resourceId: '资源 ID',
        ttsResourceId: '合成资源 ID',
        apiKeys: 'API Key（可多个）',
        accessKeys: 'Access Key（可多个）',
        defaultModel: '默认视频模型',
        customModel: '自定义视频模型／接入点 ID',
        customProfile: '自定义模型能力',
      },
      choice: {
        'seed-tts-2.0': '2.0 音色 · 按字符计费（推荐）',
        'seed-tts-1.0': '1.0 音色 · 按字符计费',
        'seed-tts-1.0-concurr': '1.0 音色 · 按并发计费',
        'volc.bigasr.sauc.duration': '识别 1.0 · 小时版（默认）',
        'volc.bigasr.sauc.concurrent': '识别 1.0 · 并发版',
        'volc.seedasr.sauc.duration': '识别 2.0 · 小时版',
        'volc.seedasr.sauc.concurrent': '识别 2.0 · 并发版',
        'seed-icl-1.0': '声音复刻 1.0（默认）',
        'seed-icl-1.0-concurr': '声音复刻 1.0 · 并发版',
        'doubao-seedance-2-0-260128': 'Seedance 2.0（默认）',
        'doubao-seedance-2-0-fast-260128': 'Seedance 2.0 Fast',
        'doubao-seedance-2-0-mini-260615': 'Seedance 2.0 Mini',
        custom: '自定义模型／接入点',
        text_only: '仅文生视频',
        first_frame: '文生或单首帧',
        seedance_2: 'Seedance 2：文生、首尾帧、参考图',
      },
      warning: {
        legacy_image_environment: '图片正在使用旧 ARK_API_KEY 环境配置；视频需要单独配置凭证。',
        invalid_model_configuration: '视频模型配置无效，请检查默认模型与自定义接入点字段。',
        integration_load_failed: '本地凭证加载失败。请修复本地数据库并重启，再修改图片或视频设置。',
      },
      videoGeneration: {
        modelLabel: '视频模型',
        loading: '正在加载视频模型配置…',
        loadFailed: '视频配置加载失败，已保存的设置未改变。',
        retry: '重新加载配置',
        unsupported: '当前模型不支持这些参数，请调整选项后再生成。',
        notConfigured: '请在设置中单独配置视频凭证和模型。',
        historyUnknown: '历史模型未知',
        submissionUnknown: '受理状态未知，供应商可能仍在生成；请勿自动重复提交。',
        waitTimeout: '已停止本地等待，供应商任务可能仍在运行。',
        artifactRetry: '重新收取此视频',
        configurationChanged: '视频设置已变化，请检查当前模型后再次明确点击生成。',
        downloadFailed: '视频下载失败，可重新收取同一任务。',
        generationFailed: '视频生成失败。',
        statusLabel: '视频生成状态',
        taskLabel: '任务',
        dismiss: '关闭',
        retryFailed: '重新收取失败，请稍后重试。',
        errorCodes: {
          video_task_not_found: '视频任务不存在或已过期，请重新生成。',
          video_task_expired: '视频任务已超时失效，请重新生成。',
          video_status_unavailable: '暂时无法获取视频状态，请稍后重试。',
          video_generation_failed: '视频生成失败。',
          video_download_failed: '视频下载失败，可重新获取同一任务。',
          invalid_video_artifact: '下载的视频未通过校验，可重新获取同一任务。',
          video_cache_failed: '视频未能保存到本地素材库，可重新获取同一任务。',
          video_wait_timeout: '本地已停止等待，服务商任务可能仍在运行。',
          generation_submission_unknown: '提交结果未知，任务可能已被受理，请勿重复提交。',
          video_configuration_changed: '视频设置已变化，请重新确认后生成。',
          router_key_invalid: '中转站 Key 无效或已被撤销。',
          router_capability_denied: '当前账号无法使用该能力。',
          router_capability_unavailable: '中转站暂未开通该能力。',
          router_quota_exceeded: '今日额度已用完。',
          router_busy: '中转站繁忙，请稍后重试。',
          content_rejected: '内容被拒绝，请修改提示词后重试。',
          router_invalid_request: '请求不符合要求，请调整参数后重试。',
          router_upstream_error: '中转站上游暂时不可用，请稍后重试。',
          router_unreachable: '无法连接中转站，请检查网络。',
          credential_not_configured: '尚未配置所需凭证。',
          provider_authentication: '视频鉴权失败，请检查凭证和模型权限。',
          provider_rate_limited: '请求过于频繁，请稍后重试。',
          provider_validation: '请求参数未通过校验。',
          provider_error: '视频服务暂时出错，请稍后重试。',
          provider_unavailable: '当前视频服务或模型不可用，请检查模型配置。',
          invalid_provider_response: '视频服务返回了无法识别的响应。',
          video_parameters_unsupported: '当前模型不支持所选参数。',
          storyboard_job_not_found: '分镜视频任务不存在。',
          video_task_capacity: '视频任务数量已达上限，请稍后重试。',
          video_wait_cancelled: '视频等待已取消。',
          video_artifact_retry_cooldown: '请稍候再重新获取该视频。',
          invalid_model_configuration: '视频模型配置无效，请检查模型与自定义端点。',
          integration_load_failed: '本地凭证加载失败，请修复本地数据库后重启。',
          router_not_found: '请求的资源不存在。',
          router_models_unavailable: '暂时无法读取模型目录，请稍后重试。',
        },
      },
      hint: {
        configuredCount: '已配置 {count} 个',
        keepSecret: '已保存。留空则保持不变。',
        replaceList: '留空则保持现有 Key 不变；填入内容会替换全部现有 Key，想新增一个时请把已有的也一并填上。',
        listHint: '每行一个，最多 {max} 个。',
        billedTest: '测试只会合成 1 个字，几乎不产生费用。',
        priority: '在这里保存的值优先于 .env 文件。',
        fromEnv: '当前读取自 .env 文件。',
      },
      action: {
        saveTest: '保存并测试',
        save: '保存',
        saving: '正在保存…',
        testing: '正在测试…',
        clear: '清除并回退到 .env',
        skip: '暂不使用',
        skipGroup: '本组全部暂不使用',
        skipOptional: '只配置模型，其余以后再说',
        continueLater: '稍后配置并继续',
        continueNext: '继续',
        change: '更换',
        reenable: '重新启用提醒',
        configure: '去配置',
        retype: '重新输入',
        saveAnyway: '仍然保存并继续',
      },
      test: {
        ok: '连接正常。',
        okArk: '任务列表鉴权通过；模型生成权限与真实出片尚未验证。',
        imageSaved: '图片凭证已保存；首次生成时验证图片权限，本次检查不会收费生成图片。',
        invalid_credentials: '凭证被拒绝，请检查后重试。',
        not_entitled: '凭证有效，但该账号尚未开通此服务（或额度已用完）。',
        rate_limited: '连续检查过于频繁，请稍后再试。',
        unreachable: '无法连接到服务，请检查网络。',
        upstream_error: '暂时无法验证。配置已保存，可稍后在设置里测试。',
        unverifiable: '已保存。此服务无法免费验证，首次使用时才会校验。',
      },
      err: {
        placeholder: '这看起来是模板占位符，不是真实的凭证。',
        malformed: '格式不正确，请检查是否含空格或粘贴不完整。',
        tooMany: '填写过多：最多支持 {max} 个。',
        invalidChoice: '该选项不可用。',
        saveFailed: '保存失败，请重试。',
        required: '请先填写必填项。',
        originForbidden: '请求因不是来自应用窗口而被拒绝，请重新加载应用后再试。',
        unknownField: '出现了未知字段。',
        invalidModel: '请填写有效的视频模型或 ep- 接入点 ID，并选择对应能力。',
        loadFailed: '本地凭证加载失败，请修复本地数据库后重启。',
        replaced: '图片和视频配置已拆分，请重新加载设置页面。',
      },
      source: {
        database: '应用内',
        environment: '.env 文件',
        default: '默认值',
        none: '未设置',
      },
      link: {
        getKey: '获取 Key',
        docs: '文档',
        activate: '开通模型',
        copy: '复制链接',
        copied: '已复制',
        external: '（在系统浏览器中打开）',
        noLink: '请在你的服务商控制台获取 API Key。',
      },
      panel: {
        description: '语音、字幕、AI 生成和素材库所需的凭证，只保存在本机。',
        loadFailed: '无法加载服务列表。',
        retry: '重试',
        loading: '加载中…',
        tavilyNote: '联网搜索的 Key 在「联网搜索」面板中管理。',
        openWebSearch: '打开联网搜索设置',
        notUsing: '你选择了不使用此项。',
      },
      cta: { configure: '去配置', missing: '尚未配置「{name}」。' },
    },
    narrationDirectScript: {
      modeNarrationDirect: '解说直接生成',
      modeNarrationDirectDesc: '与 AI 对话撰写并拆分解说文案',
      modeVideoUnderstanding: '视频理解生成',
      modeVideoUnderstandingDesc: '基于视频理解生成解说（开发中）',
      title: '解说直接生成',
      stepComposeLabel: '撰写文案',
      stepSplitLabel: '拆分精修',
      draftLabel: '解说文案',
      draftPlaceholder: '在此撰写解说文案，或在右侧让 AI 帮你撰写…',
      streamingHint: '正在改写文案 · 编辑已锁定',
      chatPanelTitle: 'AI 助手',
      chatPlaceholder: '描述你的需求，例如「写一段 30 秒咖啡探店解说」',
      chatEmptyHint: '告诉 AI 你想要的解说，它会改写左侧文案。',
      roleUser: '用户',
      roleAssistant: 'AI',
      assistantThinking: '正在改写文案…',
      reasoningLabel: '思考过程',
      send: '发送',
      cancel: '中止',
      splitting: '正在逐句拆分…',
      splitSentencesLabel: '解说句子',
      sentenceCount: '{count} 句',
      sentencePlaceholder: '句子内容',
      emptySplitHint: '暂无句子，可在下方新增，或返回上一步重新撰写文案。',
      addSentence: '新增句子',
      deleteSentence: '删除句子',
      next: '下一步',
      back: '上一步',
      appendButton: '追加',
      replaceButton: '替换',
      close: '关闭',
      composeReadyHint: '文案就绪 — 点击「下一步」逐句拆分。',
      emptyDraftHint: '请先撰写解说文案，再点击「下一步」。',
      splitFooterHint: '可编辑 / 新增 / 删除句子，然后「追加」到下方，或「替换」现有解说文案。',
      defaultSegmentTitle: '解说段落',
    },
    browserWorkspace: browserWorkspaceCopy['zh-CN'],
    workbench: {
      regions: {
        topBar: '编辑器顶栏',
        rail: '面板工具',
        script: '文案与段落',
        preview: '成片预览',
        side: '素材与属性',
        timeline: '时间轴',
      },
      topBar: {
        back: '返回项目列表',
        renameHint: '点击重命名（Enter / F2）',
        renameLabel: '项目名称',
        renameFailed: '项目重命名失败',
        lastModified: '最近修改 {time}',
        saving: '保存中…',
        saved: '已保存',
        savedAt: '保存于 {time}',
        saveError: '保存失败',
        saveErrorRetry: '保存失败，点击立即重试',
        idle: '未修改',
        backupFound: '发现未恢复的备份',
        undo: '撤销',
        redo: '重做',
        undoTitle: '撤销 (Ctrl+Z)',
        redoTitle: '重做 (Ctrl+Y)',
        historyLockedAgent: 'AI 助手执行中，暂不能撤销',
        assistant: 'AI 助手',
        assistantBusy: 'AI 助手执行中…',
        assistantShortcut: 'AI 助手 (Ctrl+Alt+A)',
        exportVideo: '导出视频',
        exporting: '导出中 {progress}%',
        exportEmpty: '时间轴为空，先添加素材',
      },
      taskCenter: {
        button: '任务',
        buttonCount: '任务 {count}',
        title: '任务中心',
        empty: '暂无进行中的任务',
        recent: '最近完成',
        segmentVoice: '第 {index} 段配音',
        exportTask: '视频导出',
        statusPending: '排队中',
        statusProcessing: '生成中',
        statusCompleted: '已完成',
        statusFailed: '失败',
        statusCancelled: '已取消',
        displayOnlyNote: '如需取消，请在任务发起处操作。',
        types: {
          ai_video: 'AI 视频',
          ai_image: 'AI 图片',
          image_to_video: '图片转视频',
          tts: '配音',
          batch_tts: '批量配音',
          storyboard_video: '分镜视频',
        },
      },
      rail: {
        script: '脚本',
        materials: '素材',
        properties: '属性',
        assistant: 'AI 助手',
        layout: '布局',
        scriptTitle: '脚本面板',
        materialsTitle: '素材',
        propertiesTitle: '属性',
        layoutTitle: '布局预设',
        presetScript: '脚本布局',
        presetEdit: '剪辑布局',
        presetScriptHint: '给文案更多空间 (Ctrl+Alt+1)',
        presetEditHint: '给时间轴更多空间 (Ctrl+Alt+2)',
        resetLayout: '重置布局',
      },
      layout: {
        splitterLeft: '调整脚本面板宽度',
        splitterRight: '调整素材面板宽度',
        splitterTimeline: '调整时间轴高度',
        tooNarrow: '窗口过窄，请放大窗口',
      },
      script: {
        title: '文案 / 脚本',
        summary: '{segments} 个片段 · {sentences} 句',
        followPlayback: '跟随播放',
        generateDraft: '生成初稿',
        defaultVoice: '全片默认音色',
        defaultVoiceUnset: '未选择',
        changeVoice: '更换',
        changeVoiceDisabled: '配音生成中，完成后才能更换音色',
        segmentList: '段落列表',
        placeholderHint: '还没有脚本。点击「生成初稿」开始创作。',
      },
      segmentCard: {
        nowPlaying: '正在播放',
        audition: '试听',
        stopAudition: '停止',
        auditionUnavailable: '先生成本段配音',
        auditionFailed: '配音试听失败',
        replaceVisual: '更换画面',
        replaceVisualDisabled: '先生成本段配音，才能按时长匹配画面',
        more: '更多操作',
        generateVoice: '生成本段配音',
        regenerateVoice: '重新生成本段配音',
        updateVoice: '更新本段配音',
        aiMatch: '为本段找画面（AI 匹配）',
        locate: '定位到时间轴',
        revealNewVoice: '在素材页中显示新配音',
        locateUnavailable: '本段还没有放到时间轴上',
        delete: '删除段落',
        noVisual: '未配置画面',
        visualConfigured: '画面已配置',
        visualMissing: '画面未配置',
        voiceReady: '配音已生成',
        voiceOutdated: '新配音未上时间轴',
        voiceOutdatedHint: '素材库已有新配音；时间轴和导出仍使用旧配音。可在时间轴删除旧旁白片段，再从素材页把新配音拖到旁白轨',
        voiceStale: '配音待更新',
        voiceGenerating: '配音生成中',
        voiceNone: '未生成配音',
        subtitleReady: '字幕已生成',
        subtitleNone: '字幕未生成',
        visualDescriptions: '画面描述 ({count})',
        duration: '{value}s',
        /* 审计 #21：来自脚本字段或配音的估计时长不能与时间轴实测时长同形。
           实测仍用 `duration`，只有估计值用本键。 */
        estimatedDuration: '预估 {value}s',
        segmentLabel: '第 {index} 段',
      },
      side: {
        tabMaterials: '素材',
        tabProperties: '属性',
      },
      materials: {
        searchPlaceholder: '搜索素材（名称）',
        searchLabel: '搜索素材',
        clearSearch: '清除搜索',
        noMatch: '没有匹配“{query}”的素材',
        add: '添加',
        addMaterial: '添加素材',
        filterAll: '全部',
        filterVideo: '视频',
        filterAudio: '音频',
        filterImage: '图片',
        filterPacks: '素材包',
        usedInSegment: '已用于第 {index} 段',
        more: '更多操作',
        preview: '预览',
        addToTimeline: '添加到时间轴',
        playAudio: '播放',
        pauseAudio: '暂停',
        convertToVideo: '转视频',
        convertingToVideo: '正在转换为视频…',
        cut: '剪切',
        removeWatermark: '去除水印',
        downloading: '下载中…',
        deleteMaterial: '删除',
        downloadSubtitle: '下载字幕',
        analysisWaiting: '等待解析…',
        uploadFiles: '上传本地文件',
        tools: '素材工具',
        aiCreate: 'AI 创建',
        packKinds: '素材包类型',
        categories: '素材分类',
      },
      inspector: {
        empty: '在时间轴选中一个片段，或在素材页选中一个素材，即可在这里查看和修改属性。',
        editLocked: 'AI 助手执行中，属性暂不可修改',
        segment: '段落',
        segmentOf: '所属段落',
        timeRange: '时间范围',
        linkedClips: '关联片段',
        track: '轨道',
        start: '开始',
        end: '结束',
        duration: '时长',
        sourceMaterial: '源素材',
        resolution: '分辨率',
        format: '格式',
        position: '位置',
        sentences: '句子数',
        voice: '音色',
        trackVolume: '轨道音量',
        subtitleText: '字幕文本',
        subtitleTextHint: '失焦或 Ctrl+Enter 保存',
        subtitleStyle: '字幕样式…',
        cameraMotion: '运镜…',
        opacity: '不透明度',
        fitImage: '适配画面',
        multiSelected: '已选中 {count} 个片段',
        totalDuration: '总时长',
        fileName: '文件名',
        type: '类型',
        source: '来源',
        cache: '本地缓存',
        usedIn: '已用于',
        notUsed: '未关联段落',
        none: '—',
      },
      canvas: {
        menu: '画布 {ratio}',
        title: '画布',
        ratioNote: '比例决定成片与导出尺寸；画面比例不同时会留边。',
        counts: '视频 {video} · 音频 {audio}',
      },
      preview: {
        title: '成片预览',
        materialPreviewPrefix: '素材预览',
        emptyHint: '从左侧脚本生成初稿，或从右侧素材拖到时间轴',
        openMaterials: '打开素材',
        fullscreen: '全屏',
        exitFullscreen: '退出全屏',
      },
      assistant: {
        title: 'AI 助手',
        contextSegment: '正在协助：第 {index} 段 · {title}',
        contextProject: '正在协助：整个项目',
        close: '关闭',
      },
      segmentCommands: {
        voiceDiscardedDeleted: '段落已删除，配音结果已丢弃',
        voiceResultStale: '此结果基于上一版文案，未应用',
        batchFillDesc: '先列出作用范围，再逐段生成候选配音',
        candidateDelta: '新配音已生成 · {from}s → {to}s（{delta}s）',
        candidateNew: '新配音已生成 · {to}s',
        candidateStale: '此配音基于上一版文案',
        audition: '试听',
        stopAudition: '停止',
        auditionAnyway: '仍然试听',
        applyToTimeline: '应用到时间轴',
        placeOnTimeline: '放到时间轴',
        notNow: '暂不应用',
        regenerate: '重新生成',
        voiceApplied: '已应用本段新配音 · Ctrl+Z 撤销',
        durationLonger: '新配音比原来长 {value} 秒',
        durationShorter: '新配音比原来短 {value} 秒',
        durationDialogLabel: '新配音时长变化',
        optionAdjust: '调整本段时长',
        optionAdjustHint: '本段画面随配音伸缩，之后的内容一起移动',
        optionKeep: '保留原时长（尾部留空）',
        optionEdit: '修改文案或语速',
        optionEditHint: '不应用，回到本段修改后重新生成',
        optionSkip: '暂不应用',
        optionSkipHint: '保留候选配音，稍后再决定',
        staleVersionNote: '此版本基于旧文案，应用后本段配音将显示为「待更新」',
        confirm: '确定',
        cancel: '取消',
        impactSegmentRef: '第 {index} 段「{title}」',
        impactShiftLater: '{segment}及之后内容将后移 {value} 秒',
        impactShiftEarlier: '{segment}及之后内容将前移 {value} 秒',
        impactLoose: '另有 {count} 个不属于任何段落的片段一起移动',
        impactMusic: '背景音乐「{name}」保持原位',
        impactLocked: '轨道「{name}」已锁定，不会移动',
        impactTotal: '工程总时长 {before}s → {after}s',
        impactGap: '时间轴上会留下 {value} 秒空隙，可用「整理素材」收紧',
        impactKeptLocked: '轨道「{name}」已锁定，其中的 {count} 个片段会保留',
        stalePlan: '时间轴已变化，请重新操作',
        invalidPlan: '操作失败，时间轴未改动',
        visualReplaced: '已替换第 {index} 段画面 · Ctrl+Z 撤销',
        visualCandidateOnly: '本段尚未放到时间轴，已设为本段画面候选',
        replaceVisualMenu: '替换第 {index} 段画面',
        dropReplace: '松开以替换第 {index} 段画面',
        dropAudioRejected: '音频不能作为画面',
        pickedVisualTitle: '已为本段选好新画面',
        pickedVisualReplace: '替换时间轴上的本段画面',
        later: '稍后',
        deleteTitle: '删除段落',
        deleteBody: '将删除第 {index} 段「{title}」的解说和画面描述。',
        deleteRemoveItems: '同时移除时间轴上的关联片段：{items}',
        deleteItemCount: '{name} {count} 个',
        deleteKeepNote: '素材库中的原文件会保留。删除后可用 Ctrl+Z 一次恢复。',
        deleteLockedAgent: 'AI 助手正在编辑时间轴，暂时只能删除解说',
        deleteConfirm: '删除',
        segmentDeleted: '已删除第 {index} 段 · Ctrl+Z 撤销',
        segmentDeletedScriptOnly: '已删除第 {index} 段的解说',
        dragHandle: '拖动调整第 {index} 段顺序（Alt+↑/↓）',
        moveUp: '上移',
        moveDown: '下移',
        moved: '已将第 {from} 段移到第 {to} 位，画面、配音、字幕已一起移动 · Ctrl+Z 撤销',
        movedScriptOnly: '已将第 {from} 段移到第 {to} 位 · Ctrl+Z 撤销',
        movedScriptOnlyLocked: '已将第 {from} 段移到第 {to} 位（仅脚本）',
        reorderBlockedTitle: '无法一起移动时间轴内容',
        reorderInterleaved: '第 {index} 段在时间轴上与其它内容交错，无法一起移动时间轴内容。',
        reorderLocked: '有轨道已锁定，无法一起移动时间轴内容。',
        reorderPartial: '部分段落还不在时间轴上，无法一起移动时间轴内容。',
        reorderEditLocked: 'AI 助手正在编辑时间轴，时间轴内容暂时不能一起移动。',
        scriptOnly: '仅调整脚本顺序',
        applyNewVoice: '应用新配音',
        voiceVersionItem: '使用 {time} · {duration}s 的配音',
        voiceVersionCurrent: '当前配音 · {time} · {duration}s',
        voiceVersionStale: '（基于旧文案）',
        polish: '润色本段文案',
        polishTitle: '润色第 {index} 段文案',
        voiceFailed: '配音生成失败：{reason}',
        retrySegment: '只重试本段',
        segmentVoice: '本段音色',
        useDefault: '使用全片默认',
        useDefaultNamed: '使用全片默认（{name}）',
        overridden: '已单独设置 · {name}',
        restoreDefault: '恢复默认',
        speed: '语速',
        regenerateWithSettings: '按新设置重新生成',
        defaultChangeTitle: '修改全片默认音色',
        defaultChangeBody: '全片默认音色将改为「{name}」。已有 {count} 段配音使用旧的默认音色。',
        defaultChangeOverridden: '另有 {count} 段已单独设置音色，不受影响。',
        defaultChangeFutureOnly: '仅用于后续生成',
        defaultChangeRegenerate: '重新生成这 {count} 段配音',
        defaultChangeRegenerateHint: '生成后需要你试听并应用，不会自动改动时间轴',
        pendingVoices: '{count} 段新配音待应用',
        applyAll: '全部应用',
        applyAllTitle: '应用 {count} 段新配音',
        applyAllSkipped: '第 {index} 段跳过：{reason}',
        allApplied: '已应用 {count} 段新配音 · Ctrl+Z 撤销',
        batchFill: '批量补齐缺失内容…',
        batchFillTitle: '批量补齐缺失内容',
        batchFillVoices: '将生成 {count} 段配音（第 {list} 段：没有配音或文案已修改）。',
        batchFillSkip: '第 {list} 段已有最新配音，跳过。',
        batchFillNote: '生成完成后需要你试听并应用，不会自动改动时间轴。',
        batchFillMissingVisual: '第 {list} 段还没有画面，可用「为本段找画面」。',
        batchFillNothing: '所有段落都已有最新配音，无需生成。',
        batchFillStart: '开始生成',
        batchFillDone: '批量补齐完成：成功 {ok} 段，失败 {failed} 段',
        retryTask: '重试',
        noCancelNote: '生成中无法取消，完成后可选择不应用',
        listSeparator: '、',
      },
      segmentRefusals: {
        segmentNotFound: '找不到该段落',
        notOnTimeline: '本段尚未放到时间轴',
        targetTrackLocked: '目标轨道已锁定，无法修改',
        noTargetTrack: '时间轴上没有可用的轨道',
        spanOccupied: '本段区间内还有其它画面，无法替换',
        interleaved: '本段在时间轴上与其它内容交错，无法自动调整',
        candidateStale: '此配音基于上一版文案，不能直接应用',
        nothingToDo: '没有需要修改的内容',
      },
      canvasFit: {
        group: '画面适配',
        contain: '保持完整',
        containHint: '画面完整显示，比例不同时会留边',
        cover: '填满画布',
        coverHint: '铺满画布，可能裁掉部分画面',
        blur: '背景填充',
        blurHint: '保留完整主体，周围用模糊画面填充（导出稍慢）',
        sameRatio: '当前画面与画布比例一致，三种方式效果相同',
        menuLabel: '画布 {ratio} · {fit}',
      },
      preflight: {
        title: '导出前检查',
        exportAnyway: '仍然导出',
        back: '返回编辑',
        voicePending: '{count} 段有新配音尚未应用到时间轴（第 {list} 段）',
        voiceStale: '{count} 段文案已修改，配音仍是旧版本（第 {list} 段）',
        subtitleNone: '成片没有字幕',
        letterbox: '部分画面比例与画布不同，会留出黑边（可在「画布 › 画面适配」中调整）',
        goHandle: '去处理',
        openCanvas: '打开画布设置',
        dontRemind: '本工程不再提示',
        severityNote: '以下提示不会阻止导出，可能正是你想要的效果。',
      },
      timelineTools: {
        renameHint: '双击重命名',
        renameLabel: '轨道名称',
        addImage: '＋ 添加图片',
        addSubtitle: '＋ 添加字幕',
        expandEmpty: '展开空轨道',
        dropAppend: '追加到末尾 · {time}',
        dropLocked: '轨道已锁定',
        dropIncompatible: '此轨道不接受{type}',
      },
    },
    assistant: {
      chatSendFailed: '发送失败，请重试',
      surface: { chat: 'AI 对话', agent: 'Agent 智能体', label: '助手形态' },
      chatWelcome: {
        title: '今天想聊什么？',
        subtitle: '直接提问或讨论，不会改动你的时间轴。',
        prompt1: '帮我构思一个视频选题',
        prompt2: '这段文案怎么改更吸引人',
        prompt3: '给我推荐一个视频结构',
      },
      agentWelcome: {
        title: '今天想做点什么？',
        subtitle: '用你自己的话描述目标，智能体会规划步骤、调用工具并回报结果。',
        prompt1: '帮我剪一个 30 秒的短视频',
        prompt2: '给时间轴上的片段加字幕',
        prompt3: '检查当前时间轴有没有问题',
      },
      tools: {
        skills: '技能',
        team: '团队',
        more: '更多',
        compact: '压缩上下文',
        newChat: '新会话',
        teamHint: '团队能力加载中…',
        teamSaveFailed: '团队开关保存失败',
      },
    },
    videoUnderstandingPlaceholder: {
      title: '视频理解生成',
      comingSoon: '功能开发中',
      description: '基于视频理解的解说生成正在开发中，后续版本将上线，敬请期待。',
      close: '关闭',
    },
    auth: {
      title: '登录',
      subtitle: '使用 Ecliptrix 账号继续',
      identifier: { label: '邮箱或用户名', placeholder: 'you@example.com' },
      password: { label: '口令', show: '显示口令', hide: '隐藏口令', capsLock: '大写锁定已开启' },
      remember: '记住这台设备',
      forgot: '忘记口令？',
      submit: '登录',
      submitting: '正在登录…',
      or: '或',
      noAccount: '还没有账号？',
      createAccount: '创建账号',
      backToLogin: '返回登录',
      invite: {
        label: '邀请码',
        hint: '该服务器需要邀请码才能注册。',
      },
      confirmPassword: { label: '确认口令' },
      displayName: { label: '显示名（可选）' },
      username: { label: '用户名（可选）' },
      terms: { accept: '我已阅读并同意服务条款与隐私政策' },
      error: {
        invalidCredentials: '邮箱/用户名或口令不正确。',
        locked: '失败次数过多，请稍后再试。',
        rateLimited: '请求过于频繁，请稍后再试。',
        retryIn: '{seconds} 秒后可重试',
        suspended: '该账号已被停用，请联系管理员。',
        revoked: '当前会话已失效，请重新登录。',
        expired: '登录已过期，请重新登录。',
        network: '无法连接账号服务器，请检查网络后重试。',
        graceExpired: '离线宽限期已结束，请重新登录后继续。',
        bridgeUnavailable: '桌面桥缺失，无法校验身份。',
        serverNotConfigured: '本次安装尚未配置账号服务器。',
        outdatedClient: '当前客户端版本已不再受支持。',
        maintenance: '账号服务器正在维护。',
        requestId: '错误编号 {id}',
        clockRollback: '系统时间发生回拨，离线会话不可信，请重新登录。',
        weakPassword: '口令强度不足。',
        emailTaken: '该邮箱已注册，请直接登录或找回口令。',
        usernameTaken: '该用户名已被占用，请换一个。',
        inviteRequired: '本服务器需要邀请码才能注册。',
        inviteInvalid: '邀请码无效或已被用完。',
        registrationDisabled: '本服务器当前不接受新注册，请联系管理员开通账号。',
        captchaRequired:
          '当前版本无法完成服务器新增的人机校验。请升级到最新版客户端，或前往网站在线注册。',
        emailUnverified: '请先验证邮箱再登录：打开我们发送的邮件里的链接，然后重试。',
        accountDeleted: '该账号已注销，无法再登录。',
        deletionPending: '该账号已有进行中的注销申请。',
        mailDisabled: '当前部署未配置邮件服务，该操作暂不可用，请联系管理员。',
        passwordMismatch: '两次输入的口令不一致。',
        termsRequired: '请先同意服务条款。',
        required: '此项为必填。',
        unknown: '操作失败，请重试。',
      },
      local: {
        entry: '使用本地管理员登录',
        title: '本地管理员',
        hint: '本地管理员仅用于设备救援，不联网、不加载他人数据。',
        submit: '本地登录',
        lockIn: '已锁定，{seconds} 秒后可重试',
        attemptsLeft: '剩余尝试次数：{count}',
        defaultPasswordWarning: '当前使用的是默认/弱口令，请修改 desktop-config.json 中的 localAdmin.password。',
        badge: '本地管理员',
        sessionNote: '本次会话不受服务端管辖。',
      },
      offline: {
        badge: '离线模式',
        daysLeft: '剩余 {days} 天',
        lastVerified: '上次验证于 {time}',
      },
      menu: {
        label: '账号菜单',
        accountCenter: '打开账号中心',
        devices: '我的设备',
        changePassword: '修改口令',
        logout: '退出登录',
      },
      devices: {
        current: '当前设备',
        revoke: '撤销',
        empty: '没有其他会话。',
        title: '活跃会话',
        unreachable: '无法连接账号服务器，请重试。',
      },
      changePassword: {
        title: '修改口令',
        current: '当前口令',
        new: '新口令',
        signOutOthers: '同时注销其他设备',
      },
      passwordStrength: {
        weak: '弱',
        fair: '中',
        strong: '强',
        excellent: '极强',
      },
      maintenance: { title: '维护中', download: '打开下载页' },
      gateDisabled: {
        badge: '身份闸门已关闭（ECLIPTRIX_AUTH_GATE=off）',
        title: '仅限本机使用',
        devBadge: 'DEV',
      },
      localMode: {
        badge: '本地模式：未配置账号服务器',
        note: '当前未配置账号服务器：本地单用户使用，无需登录。',
        hint: '如需启用账号登录，请在 desktop-config.json 的 auth.accountServerUrl（或 ACCOUNT_SERVER_URL）中填入服务器地址后重启。',
      },
      session: { plaintext: '本机无法加密会话文件，登录凭证以明文保存；请勿在共用电脑上使用。' },
      dev: { badge: '开发模式：身份闸门未启用' },
      deleted: {
        title: '该账号已注销',
        body: '账号已被注销，无法再登录。个人数据已移除，审计记录以匿名形式保留。',
        signInOther: '使用其他账号登录',
      },
      reset: {
        sent: '若该邮箱存在，重置链接已发出。',
        contactAdmin: '暂不支持自助重置，请联系管理员签发一次性口令。',
      },
      outdated: {
        title: '需要更新客户端',
        current: '当前版本 {version}',
        minimum: '最低版本 {version}',
        noUrl: '暂时无法确定下载页地址，请联系管理员获取安装包。',
        openFailed: '无法自动打开下载页，请把下面的地址复制到浏览器：',
        openBlocked: '该地址无法直接打开，请复制到浏览器访问：',
      },
      accountCenter: {
        unavailable: '暂时无法打开账号中心，请稍后重试或联系 {email}。',
      },
      account: {
        title: '账号中心',
        tabs: { profile: '资料', devices: '设备', security: '安全', activity: '活动' },
        profile: {
          saved: '资料已保存',
          emailManaged: '如需更换邮箱，请联系管理员',
        },
        verified: '已验证',
        unverified: '未验证',
        unverifiedHint: '请验证 {email}，这样忘记口令时还能找回账号。',
        resend: '重新发送验证邮件',
        resent: '验证邮件已重新发送',
        pendingEmail: '待确认的新邮箱：{email}',
        deletion: { requested: '注销申请进行中', scheduled: '将于 {date} 执行注销' },
        activity: {
          empty: '暂时没有可展示的活动',
          more: '更早的活动可在网页账号中心查看',
        },
        openInBrowser: '在浏览器中打开账号中心',
        browserUnavailable: '账号服务地址未知，无法打开',
        degraded: '当前版本无法在这里管理账号；状态与设备可用，其余请在浏览器中完成。',
        close: '关闭',
        loading: '加载中…',
        failed: '无法加载账号数据',
      },
      retry: '重试',
      logs: '日志目录',
      logoutConfirm: '退出登录会关闭当前工作台，未保存的改动可能丢失。请先确认已自动保存。',
    },
  },
};

export type SupportedLocale = keyof typeof translations;

export const defaultLocale: SupportedLocale = 'en';

export function getTranslations(locale: SupportedLocale = defaultLocale): Translations {
  return translations[locale] || translations[defaultLocale];
}
