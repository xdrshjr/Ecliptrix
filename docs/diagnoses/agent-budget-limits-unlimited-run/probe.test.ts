// @vitest-environment node
/** 探针 4：验证「48 KiB 硬门可被真实注册表触发」的最优组合。 */
import { describe, it } from 'vitest';
import { createVideoEditingAgent } from '@/lib/video-editing-agent/agent';
import { createDefaultAgentTimelineState } from '@/lib/video-editing-agent/defaultTimeline';
import { createToolRegistry, buildAllAgentTools } from '@/lib/video-editing-agent/tools';
import { ToolActivationState } from '@/lib/video-editing-agent/registry/ToolActivationState';
import { budgetModelContext } from '@/lib/video-editing-agent/modelContextBudget';

const bytes = (tools: unknown) => new TextEncoder().encode(JSON.stringify(tools)).length;
const wire = (tools: Array<{ name: string; description: string; parameters: unknown }>) =>
  tools.map(({ name, description, parameters }) => ({ name, description, parameters }));

const CORE_NAMES = (registry: ReturnType<typeof createToolRegistry>) => [
  ...registry.getAlwaysAvailableTools().map(t => t.name),
  'update_plan', 'ask_user', 'check_timeline', 'use_skill', 'search_video',
  'materialize_video', 'search_image', 'search_audio', 'generate_ai_image',
  'generate_ai_video', 'generate_tts', 'batch_generate_tts',
  'generate_video_script', 'expand_video_script', 'generate_storyboard',
  'describe_storyboard', 'batch_storyboard_video', 'compose_storyboard',
  'add_material_to_library', 'bash', 'read_file', 'write_file',
  'http_request', 'download_url', 'diagnose_url', 'explore_tools',
];

describe('probe4', () => {
  it('packs 12 on-demand tools near 48 KiB, then explore_tools pushes request over the hard gate', () => {
    const { toolContext } = createVideoEditingAgent({
      llmApiUrl: 'https://example.com', llmApiKey: 'fake', llmModel: 'fake',
      apiBaseUrl: 'http://127.0.0.1:9', materials: [],
      timelineState: createDefaultAgentTimelineState(), conversationHistory: [],
    });
    const registry = createToolRegistry(toolContext);
    const coreNames = CORE_NAMES(registry);
    const state = new ToolActivationState(registry, coreNames);
    state.setSchemaBudget(48 * 1024);
    const tools = buildAllAgentTools(registry, state);
    const exploreTool = tools.find(t => t.name === 'explore_tools')!;
    // 选 4 个：update_effect_draft 6730 + create_effect_draft 6517 + view_image 2394 + batch_image_to_video 1974 = 17615
    const attempts: Array<[string, string[]]> = [
      ['effects_tools', ['update_effect_draft', 'create_effect_draft']],
      ['review_tools', ['view_image']],
      ['still_tools', ['batch_image_to_video']],
    ];
    for (const [cat, names] of attempts) {
      const r = state.load(cat, names);
      console.log(`[probe4] loaded ${names.join(',')} evicted=${r.evicted.join(',') ?? '(none)'}`);
    }
    const offered = state.offer();
    const reqTools = wire([...offered, exploreTool as never]);
    const offeredBytes = bytes(wire(offered));
    const requestBytes = bytes(reqTools);
    console.log(`[probe4] offered=${offered.length} offeredBytes=${offeredBytes} requestBytes=${requestBytes} >48KiB=${requestBytes > 48 * 1024}`);
    const ctx = {
      systemPrompt: 'safe', messages: [{ role: 'user' as const, content: 'hi', timestamp: 1 }],
      tools: reqTools,
    };
    try {
      budgetModelContext(ctx as never, 128000);
      console.log('[probe4] budgetModelContext PASSED');
    } catch (e) {
      console.log('[probe4] budgetModelContext THROW:', (e as Error).message);
    }
  });
});
