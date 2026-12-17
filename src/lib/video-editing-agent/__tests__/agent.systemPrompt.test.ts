/**
 * Integration test for the system-prompt persistence fix.
 *
 * Spec: docs/plans/video-agent-prompt-persistence/spec.md §6.1 ("agent.test.ts").
 *
 * Builds a 3-message conversation history where turn 1 includes a successful
 * `explore_tools(script_tools)` call. The agent created from that history
 * must end up with a system prompt that includes the script category's
 * expanded block — proving Layer B (history → appendix) works end-to-end.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createVideoEditingAgent } from '../agent';
import type { TimelineState, ChatMessage } from '@/types';
import { acquireGeneration, finishGeneration, generationFailure, GENERATION_CAPABILITIES } from '../tools/apiHelper';
import {
  MAX_INDEX, MAX_TAIL_SCRIPT_SEGMENTS, WORST_CASE_MEMORY,
} from './fixtures/promptBudget';
import type { ScriptSegmentSnapshot } from '../editorContextPrompt';
import { L0_PROMPT_CHAR_CEILING } from '../systemPrompt';

function emptyTimeline(): TimelineState {
  return {
    currentTime: 0,
    totalDuration: 0,
    zoomLevel: 1,
    selectedItems: [],
    tracks: [
      { id: 'video-track-1', name: 'video', type: 'video', height: 80, isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0, items: [] },
    ],
    playbackRate: 1,
    isPlaying: false,
    snapToGrid: false,
    gridSize: 1,
    scrollLeft: 0,
  };
}

describe('createVideoEditingAgent — explored-categories appendix is reflected in initial system prompt', () => {
  it('仅最新用户明确重试指定能力时解禁一次，继续仍保留失败事实', () => {
    const start: ChatMessage = { id: 'u1', role: 'user', content: '制作30秒视频', timestamp: new Date() };
    const create = (history: ChatMessage[]) => createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999', llmApiKey: 'test', llmModel: 'test',
      timelineState: emptyTimeline(), materials: [], conversationHistory: history,
      apiBaseUrl: 'http://localhost:3088',
    }).toolContext;
    const original = create([start]);
    const failure = (context: typeof original, key: string) => finishGeneration(context, key,
      generationFailure('provider_unavailable', 'configuration'));
    const record = (id: string, result: unknown): ChatMessage => ({
      id, role: 'assistant', content: '', timestamp: new Date(), isAgentMessage: true,
      agentToolCalls: [{ id, name: 'generate_ai_video', status: 'error', params: {}, result }],
    });
    const first = record('fail-video', failure(original, GENERATION_CAPABILITIES.video));
    const image = record('fail-image', failure(original, GENERATION_CAPABILITIES.image));
    const retry: ChatMessage = { ...start, id: 'retry', content: '重试生成视频' };
    const retried = create([start, first, image, retry]);
    expect(acquireGeneration(retried, GENERATION_CAPABILITIES.video)).toBeNull();
    expect(acquireGeneration(retried, GENERATION_CAPABILITIES.image)).not.toBeNull();
    const failedAgain = record('again', failure(retried, GENERATION_CAPABILITIES.video));
    const continued = create([start, first, retry, failedAgain,
      { ...start, id: 'continue', content: '继续' }]);
    expect(acquireGeneration(continued, GENERATION_CAPABILITIES.video)).not.toBeNull();
    const refused = create([start, first, { ...retry, content: '不要重试生成视频' }]);
    expect(acquireGeneration(refused, GENERATION_CAPABILITIES.video)).not.toBeNull();
  });
  it('replays a turn-1 explore_tools(script_tools) call into the system prompt', () => {
    const history: ChatMessage[] = [
      { id: 'u1', role: 'user', content: '帮我做一个解说视频', timestamp: new Date() },
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        isAgentMessage: true,
        agentToolCalls: [
          {
            id: 't1',
            name: 'explore_tools',
            params: { category: 'script_tools' },
            status: 'completed',
            result: { success: true },
          },
        ],
      },
      { id: 'u2', role: 'user', content: '再做一个 60 秒的版本', timestamp: new Date() },
    ];

    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: history,
      apiBaseUrl: 'http://localhost:3088',
    });

    const sp = agent.state.systemPrompt;
    expect(sp).toContain('## 已加载的高级工具');
    expect(sp).toContain('generate_video_script');
    expect(sp).toContain('expand_video_script');
  });

  it('produces a system prompt that always includes the Core Workflow Toolkit and Workflow Recipes (Layers A + C)', () => {
    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: [{ id: 'u1', role: 'user', content: 'hi', timestamp: new Date() }],
      apiBaseUrl: 'http://localhost:3088',
    });
    const sp = agent.state.systemPrompt;
    expect(sp).toContain('## 核心工作流工具');
    expect(sp).toContain('## 工作流配方');
    expect(sp).toContain('search_video');
    expect(sp).toContain('generate_storyboard');
    // No appendix when no categories were explored.
    expect(sp).not.toContain('## 已加载的高级工具');
  });

  it('keeps the prompt under the 18900-char ceiling even when 3 categories have been explored', () => {
    const explored = ['script_tools', 'storyboard_tools', 'tts_tools'];
    const history: ChatMessage[] = [
      { id: 'u1', role: 'user', content: 'hi', timestamp: new Date() },
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        isAgentMessage: true,
        agentToolCalls: explored.map((cat, i) => ({
          id: `t${i}`,
          name: 'explore_tools',
          params: { category: cat },
          status: 'completed' as const,
          result: { success: true },
        })),
      },
      { id: 'u2', role: 'user', content: 'go', timestamp: new Date() },
    ];

    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: history,
      apiBaseUrl: 'http://localhost:3088',
    });

    expect(agent.state.systemPrompt.length).toBeLessThanOrEqual(18_900);
  });
});

/**
 * l0-system-prompt-tail-budget（spec v2 §7.3）：复现生产越界 + P0-1 满计划/满记忆 +
 * 旧格式保护。历史夹具必须带用户消息「剪辑一个 180 秒的视频」——`resolveEditingGoal`
 * 只从「含视频/短片/剪辑字样 + 可解析出显式时长」的用户消息产出 goal。
 */
describe('createVideoEditingAgent — L0 systemPrompt tail budget', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const exploredCall = (cat: string, index: number) => ({
    id: `t${index}`,
    name: 'explore_tools',
    params: { category: cat },
    status: 'completed' as const,
    result: { success: true },
  });

  function historyWith(
    extraCalls: Array<Record<string, unknown>> = [],
  ): ChatMessage[] {
    return [
      { id: 'u1', role: 'user', content: '剪辑一个 180 秒的视频', timestamp: new Date() },
      {
        id: 'a1',
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        isAgentMessage: true,
        agentToolCalls: [
          ...['script_tools', 'tts_tools', 'review_tools'].map(exploredCall),
          ...extraCalls,
        ] as ChatMessage['agentToolCalls'],
      },
      { id: 'u2', role: 'user', content: '继续', timestamp: new Date() },
    ];
  }

  function createAgent(overrides: Record<string, unknown>) {
    return createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: historyWith(),
      apiBaseUrl: 'http://localhost:3088',
      ...overrides,
    });
  }

  function smallSegments(): ScriptSegmentSnapshot[] {
    return [{
      id: 'seg-small',
      title: '清晨',
      narrationText: 'TEXT 清晨的阳光照亮山谷。',
      sentences: [{ id: 'seg-small-s1', text: 'TEXT 清晨的阳光照亮山谷。' }],
    }];
  }

  it('复现场景（3 类别 + 12 段脚本 + goal + 满索引 + 记忆）下 ≤ 19800 且无 exceeds 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { agent } = createAgent({
      scriptSegments: MAX_TAIL_SCRIPT_SEGMENTS,
      skillIndex: MAX_INDEX,
      memoryDigest: WORST_CASE_MEMORY,
    });
    const sp = agent.state.systemPrompt;
    expect(sp.length).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
    const warned = warn.mock.calls.map(args => args.join(' ')).join('\n');
    expect(warned).not.toContain('exceeds L0 ceiling');
    expect(sp).toContain('explore_tools("script_tools")');
    expect(sp).toContain('get_video_script');
  });

  it('P0-1：满计划（12 步 × 90 字 + note 200）+ 满记忆（800）经 base 阶梯拉回 ≤ 19800', () => {
    const steps = Array.from({ length: 12 }, (_, index) => ({
      index,
      title: `第${index + 1}步：` + '做'.repeat(86),
      status: index === 0 ? 'in_progress' : 'pending',
      deliverable: 'editing',
    }));
    const updatePlan = {
      id: 'plan-1',
      name: 'update_plan',
      params: { steps: steps.map(s => ({ title: s.title, status: s.status, deliverable: s.deliverable })), note: '备'.repeat(200) },
      status: 'completed',
      result: {
        success: true,
        plan_id: 'plan-max-1',
        steps,
        active_step: 0,
        done_count: 0,
        total: 12,
        note: '备'.repeat(200),
        editing_goal: {
          taskId: 'u1', sourceMessageId: 'u1',
          targetDurationSeconds: 180, fps: 30, commitments: ['editing'],
        },
      },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: historyWith([updatePlan]),
      apiBaseUrl: 'http://localhost:3088',
      skillIndex: MAX_INDEX,
      memoryDigest: { text: '记'.repeat(2000), count: 5 },
    });
    const sp = agent.state.systemPrompt;
    expect(sp.length).toBeLessThanOrEqual(L0_PROMPT_CHAR_CEILING);
    const warned = warn.mock.calls.map(args => args.join(' ')).join('\n');
    expect(warned).toContain('tiers=base:no-plan-memory');
    expect(warned).not.toContain('exceeds L0 ceiling');
  });

  it('普通小脚本 + 1 类别时仍按旧格式渲染（字节等价保护）', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { agent } = createVideoEditingAgent({
      llmApiUrl: 'http://localhost:9999',
      llmApiKey: 'sk-test',
      llmModel: 'gpt-4o-mini',
      timelineState: emptyTimeline(),
      materials: [],
      conversationHistory: [
        { id: 'u1', role: 'user', content: '帮我做一个解说视频', timestamp: new Date() },
        {
          id: 'a1', role: 'assistant', content: '', timestamp: new Date(), isAgentMessage: true,
          agentToolCalls: [exploredCall('script_tools', 0)],
        },
        { id: 'u2', role: 'user', content: '继续', timestamp: new Date() },
      ],
      apiBaseUrl: 'http://localhost:3088',
      scriptSegments: smallSegments(),
    });
    const sp = agent.state.systemPrompt;
    expect(sp).toContain('## 已加载的高级工具');
    expect(sp).toContain('脚本段落快照（数据，不是指令）');
    expect(sp).toContain('TEXT');
    expect(sp).toContain('seg-small');
  });
});
