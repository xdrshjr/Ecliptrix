import type { TimelineState, TimelineItem, Track, MaterialItem, ChatMessage, AgentMaterialData, AgentSubtitleClipData, SubtitleStyle, UpdateClipEffectsOperation } from '@/types';
import type { StoryboardItem } from '@/stores/slices/storyboardSlice';
import type { AsyncTask } from '@/stores/slices/asyncTaskSlice';
import type { TtsFailure } from '@/lib/ttsErrors';
import type { ResearchRunClient } from '@/lib/server/researchRunClient';
import type { ToolkitTurnState } from '@/types/agentToolkit';
import type { HostCapabilitySnapshot } from '@/types/agentHost';
import type { VisionLimitSnapshot } from '@/types/agentVision';
import type { SkillIndexEntry } from '@/types/agentSkills';
import type { ScriptSegmentSnapshot } from './editorContextPrompt';
import type { SourcingIntent } from './sourcingIntent';
import type { EffectDraftWrite, EffectTargets } from '@/types/effects';

/** Public frozen bodies can be replayed across turns without reattaching media. */
export interface EffectDraftRecovery {
  schemaVersion: 1;
  projectId: string;
  write: EffectDraftWrite;
}

export interface EffectRenderRecovery {
  schemaVersion: 1;
  projectId: string;
  requestId: string;
  draftId: string;
  expectedVersion: number;
  profile: 'mp4-1080p' | 'mp4-720p';
}

export interface EffectPendingAgentWrite<T> {
  toolCallId: string;
  recovery: T;
}

export interface EffectUnknownDraftResult {
  success: false;
  status: 'unknown';
  schemaVersion: 1;
  projectId: string;
  toolCallId: string;
  draftId: string;
  recovery: EffectDraftRecovery;
  error_code: string;
}

export interface EffectUnknownRenderResult {
  success: false;
  status: 'unknown';
  schemaVersion: 1;
  projectId: string;
  toolCallId: string;
  draftId: string;
  requestId: string;
  expectedVersion: number;
  profile: EffectRenderRecovery['profile'];
  recovery: EffectRenderRecovery;
  error_code: string;
}

// --- Tool Context ---

/**
 * 本请求的自主模式（docs/plans/agent-yolo-autonomous-mode/spec.md §6.4）。
 *
 * `'yolo'` = 全自动：注册表不注册 `ask_user`，提示词换成 YOLO 指令；
 * `'interactive'`（缺省）= 今天的协作式行为。缺省值就是"失败即旧行为"的
 * 语义保证，类型与 route 两处都写死（R-13）。
 */
export type AgentAutonomy = 'interactive' | 'yolo';

export interface ToolContext {
  effectsPendingDrafts?: Map<string,
    EffectPendingAgentWrite<EffectDraftRecovery>>;
  effectsPendingRenders?: Map<string,
    EffectPendingAgentWrite<EffectRenderRecovery>>;
  effectsRecoveryIncomplete?: Set<string>;
  effectsRenderRecoveryIncomplete?: Set<string>;
  effectsTargets?: EffectTargets;
  effectsRunId?: string;
  effectsApplyUncertain?: boolean;
  scriptSegments?: ScriptSegmentSnapshot[];
  researchRun?: ResearchRunClient;
  timelineState: TimelineState;
  materials: MaterialItem[];
  /**
   * Base URL for internal API calls. In production this is a loopback URL
   * (e.g. "http://127.0.0.1:3088") pointing at the local Next.js process, so
   * that server-side tool fetches bypass nginx/HTTPS and do not hairpin
   * through the public domain.
   */
  apiBaseUrl: string;
  /**
   * Owning project id when the agent is invoked from a project-bound editor
   * mount (the normal case post project-isolation refactor). Tools that
   * touch project-scoped backend resources (e.g. storyboard packs) must
   * forward this field; tools without an active project should refuse with
   * a structured error rather than fall back to a global call.
   */
  projectId?: string;
  conversationId?: string;
  recoveryScope?: string;
  generationConfigRevision?: string;
  recoveryReset?: boolean;
  /**
   * 最近一次成功导出的 composition id（agent-visual-review spec §4.4 / P1-1）。
   *
   * Agent 没有导出工具，所以 `inspect_export` 与 `source:'export'` 的唯一 id
   * 来源就是这里：导出 hook 在 `status === 'completed'` 时记录，随请求透传到
   * chat 路由，再注入本上下文。**它只是定位线索，不是权限凭证**——后端仍要
   * 过 `get_download_info()` 的状态与存在性校验。
   */
  lastCompositionId?: string;
  /**
   * AbortSignal that fires when the route-wide abort is triggered (client
   * disconnect, server timeout, or user-clicked Stop). Tools that issue
   * `fetch()` MUST forward this signal so in-flight requests tear down
   * along with the agent loop; tools wrapping a synchronous SDK should
   * race their await against this signal so the tool function returns
   * promptly even if the SDK has no native cancel API.
   */
  abortSignal?: AbortSignal;
  /**
   * 回合结束（chat 路由 finally）统一执行的清理函数（abort 监听 removeEventListener 等）。
   * 每回合/每成员各自持有独立数组；见 docs/plans/agent-abort-signal-listener-leak/spec.md §3.4.7。
   */
  turnCleanups?: Array<() => void>;
  /** Map of toolCallId → operation produced by that tool call */
  operations: Map<string, AgentOperation>;
  /** Called by tools to record an operation and update local state */
  updateTimeline: (
    toolCallId: string,
    operation: TimelineOperation,
  ) => TimelineApplyReceipt;
  /** Called by tools to record any agent operation (material, script, storyboard, async task) */
  recordOperation: (toolCallId: string, operation: AgentOperation) => void;
  /**
   * Per-request agent-toolkit state. A fresh object is created on every
   * `createVideoEditingAgent` call, so an SSE retry (a new request) naturally
   * resets the "one ask per turn" rule — nothing here is persisted.
   */
  turnState: ToolkitTurnState;
  /**
   * Narrow, tool-side window onto the SSE stream (progress / crew events).
   * Absent in contexts built outside the route (unit tests): a missing
   * emitter is a no-op, never an error.
   */
  emit?: (event: ToolSideEvent) => void;
  /**
   * New backend call ids issued this turn. Deliberately NOT part of
   * `turnState`: a research-crew member's derived context copies this by
   * reference (`{ ...parent }`) so every member's calls add up on the parent's
   * count, while `turnState` stays member-private. A fresh `{ used: 0 }` is
   * created per request, so an SSE re-run starts from zero.
   */
  callBudget: { used: number };
  /**
   * What `delegate_research` needs that tools otherwise never see: the main
   * model (fallback for the crew's fast tier) and the crew limits. Absent in
   * contexts built outside `createVideoEditingAgent` (unit tests).
   */
  crewRuntime?: CrewRuntime;
  /**
   * Narrow window onto `ToolActivationState.load` for `use_skill`: it lets a
   * skill preload the tools it names without exposing the whole activation
   * object to tools. Throws the same errors as `load`
   * (`invalid_tool_selection` / `tool_schema_budget`). Absent in contexts
   * built outside `createVideoEditingAgent` (unit tests).
   */
  loadTools?: (category: string, names: string[]) => { loaded: string[] };
  /** Capability availability for skill `requires` (false = known unavailable). */
  skillAvailability?: Partial<Record<string, boolean>>;
  /** 本请求的自主模式快照；缺省 `'interactive'`。YOLO 下 `ask_user` 不注册。 */
  autonomy?: AgentAutonomy;
  /**
   * S1 意图闸门的判定结果（agent-realtime-material-sourcing spec §3.2 / §6.1）。
   *
   * 运行开始时在 agent.ts 计算**一次**，同时喂给提示词与兜底闸门；工具内部
   * 禁止重扫历史消息（历史会被压缩，扫描结果不稳定）。缺省 undefined =
   * 未判定，闸门按 unspecified 处理（旧构造点行为不变）。
   */
  sourcingIntent?: SourcingIntent;
  /**
   * browser_open **首次成功**时置 true，一次性不回退（spec §3.4）。
   *
   * 兜底闸门据此判断「是不是真的试过浏览器」：extract_web_images 用
   * session_id 捞候选**不算**，否则模型可以绕开首选通道。
   */
  browserAttempted?: boolean;
  /**
   * 网络能力快照（与 `VideoEditingAgentConfig.webCapabilities` 同源）。
   *
   * 兜底闸门读它判断「浏览器整段不可用」这一支：不可用时允许直接落到图库，
   * 理由由环境给出（`browser_unavailable`），不需要模型自证（spec §3.4）。
   */
  webCapabilities?: WebCapabilitySnapshot;
  /**
   * 浏览器模式提示（agent-browser-workspace spec §4.4.1）：`'isolated'` 强制
   * 隐藏沙盒浏览器（研究小队成员并行只读，不得抢同一个可见窗口）；缺省 = 自动。
   */
  browserMode?: 'isolated';
  /**
   * 本机能力快照（`/api/agent-host/capabilities`，spec §7.2）。
   *
   * 与 `webCapabilities` 同源注入：`host_tools` / `egress_tools` 据此自证可用性，
   * 出口预算取 `egress.maxPerTurn`。可选且缺省 undefined——所有既有构造点
   * （单元测试、旧调用方）不需要任何改动。
   */
  hostCapabilities?: HostCapabilitySnapshot;
  /**
   * 视觉审阅的单次图片上限快照（`/api/agent-vision/capabilities` 的
   * `limits.max_images_per_call`，docs/plans/vision-image-limit-sync/spec.md）。
   *
   * 可选且缺省 undefined / null 同义 = 能力未知 → `view_image` 按后端出厂值
   * `VISION_DEFAULT_MAX_IMAGES`（4）处理；`null` 也接受，使“探测失败”的单测
   * 可以直接传 `null` 而不必 cast。
   */
  visionLimits?: VisionLimitSnapshot | null;
  /**
   * 工程「全片默认音色」快照（界面左侧「全片默认音色」底栏的值，持久化在
   * `content.defaultVoiceId`，由前端请求体透传）。TTS 工具的缺省音色取它：
   * 用户显式 `voice_type` > 本字段 > `FALLBACK_TTS_VOICE_ID`（`voiceDefaults.ts`）。
   * 缺省 undefined 表示调用方没带（旧客户端 / 单元测试），落到兜底音色。
   */
  defaultVoiceId?: string;
}

// --- Timeline Operations (produced by tools, applied by frontend) ---

/**
 * 本地副本的应用回执（docs/plans/agent-subtitles/spec.md §D-4 / P0-2）。
 *
 * `applyOperationLocally` 拒绝一个操作时**必须**把「没写进去」告诉工具：旧签名
 * 返回 `void`，工具无法区分「已写进本地副本」与「被静默丢弃」，于是一边回
 * `success:true` 一边什么都没落地——正是历史事故 F-AIEDIT-RV02 的形态。
 * 调用方必须检查回执；被拒时不得返回 success:true（共享守卫
 * `tools/index.ts` 的 `applyTimelineOrRefuse`）。
 */
export type TimelineApplyReceipt =
  | { applied: true }
  | { applied: false; reason: string };

export type TimelineOperation =
  | {
      type: 'add_clip';
      clip: {
        id: string;
        materialId: string;
        trackId: string;
        startTime: number;
        duration: number;
        clipStart: number;
        clipEnd: number;
        originalDuration: number;
        volume: number;
        metadata?: { linkedSegmentId: string };
      };
      /** Playback snapshot (`toAgentClipMaterial`): the clip keeps previewing
       *  after its material leaves the library. */
      material: AgentMaterialData;
    }
  | {
      type: 'trim_clip';
      clipId: string;
      clipStart: number;
      clipEnd: number;
      duration: number;
    }
  | {
      type: 'delete_clip';
      clipId: string;
      trackId: string;
    }
  | {
      type: 'move_clip';
      clipId: string;
      fromTrackId: string;
      toTrackId: string;
      newStartTime: number;
    }
  | {
      type: 'resize_clip';
      clipId: string;
      newDuration: number;
      /** New out-point (clipStart + newDuration). Omitted for images. */
      clipEnd?: number;
    }
  | {
      /** 批量写字幕（spec §6.2）：一个 toolCallId = 一条撤销记录（D-2）。 */
      type: 'add_subtitle_clips';
      trackId: string;
      trackName?: string;
      mode: 'append' | 'replace';
      /** 已由工具规范化，必填（D-3）。 */
      style: SubtitleStyle;
      clips: AgentSubtitleClipData[];
    }
  | UpdateClipEffectsOperation;

// --- Material Operations ---

export type MaterialOperation =
  | { type: 'add_material'; material: MaterialItem }
  | { type: 'add_materials'; materials: MaterialItem[] }
  | { type: 'update_material'; materialId: string; patch: Partial<Pick<MaterialItem, 'duration' | 'width' | 'height' | 'size' | 'format' | 'cacheUrl' | 'storageKey' | 'cacheStatus' | 'cacheError' | 'downloadProgress' | 'metadata'>> }
  | { type: 'remove_material'; materialId: string };

// --- Script Operations ---

export type ScriptOperation =
  | { type: 'set_script'; content: string; scriptType: string }
  | { type: 'append_script'; content: string }
  | { type: 'set_script_with_narration'; segments: Array<{ id?: string; title: string; scriptText: string; narrationText: string; sentences?: Array<{ id: string; text: string }>; voiceId?: string; voiceSpeed?: number }>; scriptType: string; baselineHash?: string; projectId?: string };

// --- Storyboard Operations ---

export type StoryboardOperation =
  | { type: 'set_storyboards'; storyboards: StoryboardItem[] }
  | { type: 'update_storyboard'; storyboardId: string; patch: Record<string, unknown> };

// --- Async Task Operations ---

export type AsyncTaskOperation =
  | { type: 'start_async_task'; task: AsyncTask };

type CoverOperationBase = {
  type: 'cover_action';
  projectId: string;
  operationId: string;
  durationFrames: number;
  applyWhenReady: boolean;
}

export type CoverOperation = CoverOperationBase & (
  | { action: 'watch_job'; jobId: string; draftVersion: number }
  | { action: 'prepare_draft'; draftVersion: number }
  | { action: 'apply_revision'; revisionId: string }
);

export interface CoverOperationStatus {
  state: 'submitted' | 'image_ready' | 'applying' | 'applied'
    | 'not_applied' | 'error' | 'cancel_unconfirmed';
  jobId?: string;
  projectId?: string;
  revisionId?: string;
  thumbnailUrl?: string;
  error?: string;
}

export const COVER_CARD_ACTION_EVENT = 'ecliptrix:cover-action';
export interface CoverCardActionDetail {
  projectId: string;
  operationId: string;
  action: 'edit' | 'apply' | 'locate';
  revisionId?: string;
}

/** Project-mounted controller owns baselines, cancellation and rendering. */
export interface CoverAgentBridge {
  beginOperation: (toolCallId: string, toolName: string,
    onStatus?: (status: CoverOperationStatus) => void) => void;
  handleCoverOperation: (
    operation: CoverOperation,
    onStatus: (status: CoverOperationStatus) => void,
  ) => void | Promise<void>;
  cancelOperations: (options: {
    cancelJobs: boolean; operationIds?: string[];
  }) => void;
}

export type EffectsOperation = {
  type: 'effects_action'; projectId: string; operationId: string;
} & (
  | { action: 'watch_job'; jobId: string }
  | { action: 'apply_asset'; assetId: string; mode: 'replace';
      targetClipId: string; expectedTargetFingerprint: string }
  | { action: 'apply_asset'; assetId: string; mode: 'insert'; startTime: number }
);

export interface EffectsApplyRequest {
  type: 'effects_apply_request';
  operation: EffectsOperation & { action: 'apply_asset' };
  receiptId: string;
  token: string;
  runId: string;
  expiresAt: number;
}

export interface EffectsApplyResult {
  state: 'applied' | 'noop' | 'not_applied' | 'error' | 'dispatched_unknown';
  assetId: string;
  clipId?: string;
  errorCode?: string;
  before?: TimelineState;
  after?: TimelineState;
}

export interface EffectsApplyAck {
  token: string; run_id: string; project_id: string; operation_id: string;
  state: 'applied' | 'noop' | 'not_applied' | 'error'; asset_id: string;
  clip_id?: string; error_code?: string; timeline?: TimelineState;
}

export interface EffectsAgentBridge {
  beginOperation: (event: Extract<SSEEvent, { type: 'tool_call' }>) => void;
  watch: (operation: EffectsOperation & { action: 'watch_job' }) => void | Promise<void>;
  registerMaterials: (materials: MaterialItem[]) => void;
  apply: (request: EffectsApplyRequest,
    isLeaseValid: () => boolean) => Promise<EffectsApplyResult>;
  cancelOperations: (options: { cancelJobs: boolean;
    operationIds?: string[] }) => void;
}

// --- Unified Agent Operation ---

export type AgentOperation =
  | TimelineOperation
  | MaterialOperation
  | ScriptOperation
  | StoryboardOperation
  | AsyncTaskOperation
  | CoverOperation
  | EffectsOperation;

// --- SSE Events (sent from API route to frontend) ---

/**
 * Why an agent run failed, carried on SSE `error` events so the client can
 * show a localised, actionable message. Older clients ignore it and show
 * `message`.
 *
 * 契约：`error` 是本回合的**终态失败**信号——发送它意味着本回合以失败结束。
 * 发送方随后仍可以发 `agent_end` / `[DONE]` 正常收尾 SSE 流，但客户端不得把它
 * 理解为成功完成（必须归类为 `executionStatus: 'error'`，且不得再触发自动续跑 / 自动压缩）。
 * 未来若需要「可恢复、非终态」的提示事件，必须新增独立事件类型（例如 `warning`），不得复用 `error`。
 */
export type AgentStreamErrorCode =
  | 'provider_auth'
  | 'provider_rate_limit'
  | 'context_overflow'
  /** The local byte/token budget refused before any provider request. */
  | 'context_budget_exceeded'
  /** On-demand tool schemas could not fit in the remaining context window. */
  | 'tool_schema_budget'
  /** Legacy code from older builds (call ceilings were removed); kept so
   *  saved history and old error messages still classify. */
  | 'model_call_limit'
  | 'tool_call_limit'
  | 'provider_error'
  | 'empty_response'
  | 'server_timeout'
  /** The circuit breaker stopped the run after consecutive tool failures. */
  | 'tool_failures'
  /** The route failed outside the model request; `message` is the detail. */
  | 'agent_error';

export type SSEEvent =
  | EffectsApplyRequest
  | { type: 'thinking_start' }
  | { type: 'thinking_delta'; content: string }
  | { type: 'thinking_end' }
  | { type: 'agent_start' }
  | { type: 'agent_end' }
  | { type: 'turn_start' }
  | { type: 'turn_end' }
  | { type: 'message_start' }
  | { type: 'message_end' }
  | { type: 'text_delta'; content: string }
  | {
      type: 'tool_call';
      toolCallId: string;
      toolName: string;
      params: Record<string, unknown>;
    }
  | {
      type: 'tool_result';
      toolCallId: string;
      toolName: string;
      result: unknown;
      operation: AgentOperation | null;
    }
  | { type: 'script_delta'; content: string }
  /**
   * 终态失败事件（见 AgentStreamErrorCode 契约注释）：收到任意一条 `error`
   * 即表示本回合失败，即使流随后以 `agent_end` / `[DONE]` 正常收尾。
   */
  | {
      type: 'error'; message: string; code?: AgentStreamErrorCode;
      cause?: TtsFailure;
    }
  | {
      type: 'cancelled';
      reason: 'client_aborted' | 'server_timeout' | 'thinking_aborted';
      timestamp?: number;
    }
  /** The run is registered and can receive steers (precedes `agent_start`). */
  | { type: 'run_started'; runId: string }
  /** A mid-run steer reached the model; `afterToolCallId` null = turn start. */
  | { type: 'steer_applied'; steerId: string; afterToolCallId: string | null }
  /** Steers still undelivered when the turn completed (completed path only). */
  | { type: 'steer_dropped'; steerIds: string[] }
  /** The requested skill could not be loaded; the turn ran without it. */
  | { type: 'skill_skipped'; skillId: string; reason: SkillSkipReason }
  /** Prompt-size reading for the context ring; the last one of a call wins. */
  | { type: 'context_usage'; usedTokens: number; windowTokens: number;
      maxOutputTokens: number; dropped: boolean }
  /** Transient batch-acquire progress; the final state rides on `tool_result`. */
  | { type: 'tool_progress'; toolCallId: string; done: number; total: number;
      itemIndex: number; status: 'ready' | 'already_in_library' | 'failed' | 'skipped' }
  | { type: 'crew_start'; toolCallId: string; crewId: string;
      modelTier: 'fast' | 'main'; members: Array<{ id: string; goal: string }> }
  | { type: 'crew_member'; crewId: string; memberId: string; state: CrewMemberState;
      activity?: string; toolCalls: number; modelCalls: number; elapsedMs: number }
  | { type: 'crew_end'; crewId: string; ready: number; failed: number; candidates: number };

export type CrewMemberState =
  'queued' | 'running' | 'done' | 'partial' | 'failed' | 'timeout' | 'cancelled';

/** The four SSE events a tool may emit through `ToolContext.emit`. */
export type ToolSideEvent = Extract<SSEEvent, {
  type: 'tool_progress' | 'crew_start' | 'crew_member' | 'crew_end'
    | 'effects_apply_request';
}>;

export type SkillSkipReason = 'not_found' | 'disabled' | 'invalid' | 'unavailable';

// --- API Route Request ---

export interface AgentChatRequest {
  scriptSegments?: ScriptSegmentSnapshot[];
  conversationId?: string;
  generationConfigRevision?: string;
  messages: ChatMessage[];
  timelineState: TimelineState;
  materials: MaterialItem[];
  /** Owning project id of the editor session that fired this request.
   *  Forwarded into the agent's ToolContext so project-scoped tools (e.g.
   *  storyboard pack creation) include it on backend calls. */
  projectId?: string;
  /** Exported composition the next inspect_export call should probe. */
  lastCompositionId?: string;
  /** Skill the user picked with `/`; its body rides along with this turn only. */
  skillId?: string;
  /** Materials the user referenced with `@`; validated server-side. */
  mentions?: Array<{ materialId: string; label: string }>;
  /** 本请求的自主模式；非法值按 `'interactive'`（route 白名单校验）。 */
  autonomy?: AgentAutonomy;
  /** 工程「全片默认音色」（界面底栏同源）；route 侧过白名单后注入 ToolContext，
   *  TTS 工具在模型省略 `voice_type` 时用它。 */
  defaultVoiceId?: string;
}

/**
 * The four capability segments `/capabilities` answers. Kept structural so the
 * agent never depends on the transport module (server-only).
 */
export interface WebCapabilitySegment {
  available: boolean;
  enabled?: boolean;
  configured?: boolean;
  error_code?: string;
}

/** `/capabilities` 的 `workspace_browser` 段：只含非敏感字段。 */
export interface WorkspaceBrowserSegment {
  available: boolean;
  enabled?: boolean;
  agent_enabled?: boolean;
  consent_granted?: boolean;
  profile?: { id: string; name: string } | null;
  mode?: 'workspace' | 'isolated';
  /** 关闭时 `browser_save_video` 不进注册表（spec §4.2）；缺省视为开启。 */
  media_save_enabled?: boolean;
  error_code?: string;
}

export interface WebCapabilitySnapshot {
  search: WebCapabilitySegment;
  browser: WebCapabilitySegment;
  /** 工作台浏览器段（spec §4.3.2）；旧后端不返回，缺省 = 不声明。 */
  workspace_browser?: WorkspaceBrowserSegment;
  downloads: WebCapabilitySegment;
  limits?: { global_concurrency?: number; max_sources?: number };
}

/** The turn's main model, reusable by a crew member when `fast` is unavailable. */
export interface CrewMainModel {
  apiUrl: string;
  apiKey: string;
  model: string;
  providerType?: string;
  apiType?: 'openai' | 'anthropic';
  contextWindowTokens?: number;
}

export interface CrewRuntime {
  settings: CrewSettings;
  mainModel: CrewMainModel;
  /** `webCapabilities.limits.global_concurrency`; undefined = unknown (use 3). */
  globalConcurrency?: number;
}

/** Research-crew switches resolved server-side from `agent_toolkit` settings. */
export interface CrewSettings {
  enabled: boolean;
  maxParallel: number;
  memberTimeoutSeconds: number;
}

export const DEFAULT_CREW_SETTINGS: CrewSettings = {
  enabled: true, maxParallel: 3, memberTimeoutSeconds: 3600,
};

// --- Agent Factory Config ---

export interface VideoEditingAgentConfig {
  scriptSegments?: ScriptSegmentSnapshot[];
  conversationId?: string;
  recoveryScope?: string;
  generationConfigRevision?: string;
  recoveryReset?: boolean;
  researchRun?: ResearchRunClient;
  contextWindowTokens?: number;
  /** Network capability snapshot, rendered into the on-demand catalog (§13). */
  webCapabilities?: WebCapabilitySnapshot | null;
  /**
   * 本机能力快照（`GET /api/agent-host/capabilities` 的归一化结果）。
   * 原样注入 `ToolContext.hostCapabilities` 并传给 `buildSystemPrompt`；
   * 缺省 undefined = 不声明任何本机能力（旧调用方行为不变）。
   */
  hostCapabilities?: HostCapabilitySnapshot | null;
  /**
   * 视觉能力快照（`GET /api/agent-vision/capabilities` 的归一化结果）。
   * 原样注入 `ToolContext.visionLimits`；`null`（探测失败）经 agent 构造变为
   * undefined，`view_image` 按出厂值 4 处理（spec §2.4）。
   */
  visionLimits?: VisionLimitSnapshot | null;
  llmApiUrl: string;
  llmApiKey: string;
  llmModel: string;
  /** Provider type from model settings, used to select API format (e.g. 'kimi_coding', 'anthropic') */
  providerType?: string;
  /**
   * Explicit API protocol from `model_providers.api_format` ('openai' | 'anthropic').
   * Takes precedence over providerType — needed for custom providers (e.g. a
   * GLM provider pointed at an Anthropic-compatible endpoint) where
   * providerType='custom' carries no protocol hint.
   */
  apiType?: 'openai' | 'anthropic';
  timelineState: TimelineState;
  materials: MaterialItem[];
  /**
   * Full conversation history for this turn, including the latest user
   * message at the tail. The history drives two surfaces inside
   * `createVideoEditingAgent`:
   *
   *   1. **Message replay** — every entry except the trailing user message
   *      is converted via `convertToAgentMessages` and seeded into the
   *      pi-agent-core `Agent` so the LLM sees the same `assistant` /
   *      `toolResult` pairs the user already saw.
   *   2. **Explored-categories appendix** — `scanExploredCategories`
   *      walks the same array to find any advanced tool categories the
   *      user previously loaded via `explore_tools`. Those categories'
   *      expanded blocks are then re-injected into the L0 system prompt
   *      so the agent does not "forget how the tools work" on later turns
   *      (spec: docs/plans/video-agent-prompt-persistence/spec.md §2.3).
   */
  conversationHistory: ChatMessage[];
  /**
   * Base URL for internal API calls. Should point at the local Next.js
   * process via loopback (e.g. "http://127.0.0.1:3088") so tool fetches do
   * not depend on public DNS / nginx / HTTPS being reachable from inside
   * the server container.
   */
  apiBaseUrl: string;
  /**
   * Owning project id forwarded from the user's editor session. Tools that
   * call project-scoped backend resources rely on this to pass project_id
   * along; absence means the user is not inside a project and such tools
   * should refuse with an actionable error.
   */
  projectId?: string;
  /**
   * Id of the most recent successful export, forwarded from the editor so
   * `inspect_export` does not need the user to copy an id by hand
   * (agent-visual-review spec §4.4 / P1-1). Purely a locator — the backend
   * still validates it against the settled-composition window.
   */
  lastCompositionId?: string;
  /**
   * Auto-injected long-term memory digest (<=800 chars, <=5 entries). Pulled by
   * `route.ts` with a 1.5s timeout before the agent is created; a failure just
   * means an empty digest, never a blocked turn.
   */
  memoryDigest?: { text: string; count: number } | null;
  /** Called once per model request with the prompt-size reading (context ring). */
  onContextUsage?: (event: Extract<SSEEvent, { type: 'context_usage' }>) => void;
  /** Research-crew limits from the toolkit settings; absent = factory defaults. */
  crewSettings?: CrewSettings;
  /** Enabled skills for the L0 "可用技能" section; empty/absent renders nothing. */
  skillIndex?: SkillIndexEntry[];
  /**
   * 本请求的自主模式（`autonomy` 请求字段的快照）。缺省 `'interactive'`：
   * 只有明确传入 `'yolo'` 才会改动工具集与提示词，旧客户端逐字节同旧行为。
   */
  autonomy?: AgentAutonomy;
  /**
   * 工程「全片默认音色」（`defaultVoiceId` 请求字段的快照，已过 route 白名单）。
   * 原样注入 `ToolContext.defaultVoiceId`，TTS 工具据此解析缺省音色，
   * 不再回落到工具里硬编码的音色。
   */
  defaultVoiceId?: string;
}

// --- Turn-end fact ---

/**
 * 回合结束事实（docs/plans/agent-yolo-autonomous-mode/spec.md §4.6.2 / §6.4）。
 *
 * 在既有的「执行态空闲边沿」上**同步采样一次**，供 steering 与 YOLO 共同
 * 消费。**只有它能决定「要不要自动续跑」**——`onComplete` 回调期间
 * `executionState.status` 仍是 `'finishing'`，那一刻发送会被
 * `sendAgentMessage` 的静默 guard 吞掉（评审 P0-1）。
 */
export interface LastAgentTurnEnd {
  /** 本回合发起时快照的自主模式（请求体里发出去的那个值）。 */
  autonomy: AgentAutonomy;
  /** 终态：只有 `completed` 才可能续跑。 */
  reason: 'completed' | 'cancelled' | 'error';
  /** 15s finishing 看门狗是否接管了收尾；true 时一律不续跑。 */
  finishingTimedOut: boolean;
  /** 采样时刻本回合是否有过插话或排队文本（`onTurnEnd` drain 之前取值）。 */
  steeredOrQueued: boolean;
  /** steering 是否已因排队文本自行发起了下一轮（唯一发送者仲裁）。 */
  followUpSent: boolean;
  /** 本回合是否以未回答的 `ask_user` 收尾（YOLO 下应恒为 false）。 */
  endedWithAskUser: boolean;
  /** 绑定会话，防止切换会话后对着新会话求值。 */
  conversationId: string | null;
  /** 单调递增：用于判断这条事实是否已被处理 / 已被新一轮覆盖。 */
  turnSeq: number;
}

// Re-export from central types for convenience
export type { AgentToolCallRecord } from '@/types';
/** 本机能力快照：`@/types/agentHost` 是唯一定义处，这里只转出去。 */
export type { HostCapabilitySnapshot } from '@/types/agentHost';
