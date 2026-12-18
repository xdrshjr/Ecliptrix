import { describe, expect, it } from 'vitest';
import { buildAllAgentTools, createToolRegistry } from '../tools';
import { ToolActivationState } from '../registry/ToolActivationState';
import { ON_DEMAND_CATEGORY_IDS } from '../registry';
import { getCategoryUsageHints } from '../promptParts';
import { formatToolOverview } from '../systemPrompt';
import type { ToolContext } from '../types';

/**
 * 特效能力的渐进式披露（评审 R-6）：L0 只多两行目录，工具 schema 要 explore 之后
 * 才进上下文，用法流程随 explore 当轮返回。
 */

const bytes = (text: string) => new TextEncoder().encode(text).length;
const registryOf = () => createToolRegistry({} as ToolContext);
const summaryOf = (id: string) => registryOf().getCategorySummaries().find(c => c.id === id)!;

describe('L0 目录', () => {
  it('特效两行：任务导向且在预算内，clip_effects 紧邻 effects_tools', () => {
    const effects = summaryOf('effects_tools');
    const clip = summaryOf('clip_effects');
    expect(bytes(effects.description)).toBeLessThanOrEqual(100);
    expect(bytes(clip.description)).toBeLessThanOrEqual(90);
    // 防止再被缩成 "Remotion FX." 这样的一句话：模型要靠这一行知道何时去 explore。
    expect(effects.description).toMatch(/render/i);
    expect(effects.description).toMatch(/apply/i);
    expect(clip.description).toMatch(/camera/i);
    expect(clip.description).toMatch(/fade|dissolve/i);
  expect(clip.description).toMatch(/no render/i);
    expect(clip.description).toMatch(/opacity/i);
    const ids = ON_DEMAND_CATEGORY_IDS as string[];
    expect(ids.indexOf('clip_effects')).toBe(ids.indexOf('effects_tools') + 1);
  });

  it('每个按需类别都出现在渲染后的目录里（整体 2400B 截断不得挤掉末尾类别）', () => {
    const text = formatToolOverview(registryOf().getCategorySummaries());
    for (const id of ON_DEMAND_CATEGORY_IDS) {
      expect(text, `${id} 被目录截断`).toContain(`- ${id}:`);
    }
    // 目录最后一行必须是完整的一行，而不是被切在半行。
    const lines = text.split('\n');
    const lastLine = lines[lines.length - 1];
    const onDemand = registryOf().getCategorySummaries().filter(c => !c.alwaysAvailable);
    const lastCategory = onDemand[onDemand.length - 1];
    expect(lastLine.startsWith(`- ${lastCategory.id}:`)).toBe(true);
  });
});

describe('按需加载', () => {
  it('首轮看不到 clip_effects 工具；explore 后仅下一轮可执行', () => {
    const registry = registryOf();
    const state = new ToolActivationState(registry, ['explore_tools']);
    expect(state.offer().some(tool => tool.name === 'set_camera_motion')).toBe(false);
    const loaded = state.load('clip_effects');
    expect(loaded.loaded).toEqual(['set_camera_motion', 'set_clip_transition', 'set_clip_opacity']);
    expect(state.canExecute('set_camera_motion')).toBe(false);
    state.offer();
    expect(state.canExecute('set_camera_motion')).toBe(true);
    expect(state.canExecute('set_clip_transition')).toBe(true);
    expect(state.canExecute('set_clip_opacity')).toBe(true);
  });

  it('3 个工具的 schema 合计 < 4 KiB（含关键帧高级参数）', () => {
    const info = registryOf().getCategoryToolInfo('clip_effects')!;
    expect(info.tools).toHaveLength(3);
    const size = bytes(JSON.stringify(info.tools.map(tool => tool.parametersSchema)));
    expect(size).toBeLessThan(4096);
  });

  it('explore_tools 激活分支当轮返回 usage_hints（特效流程与成本）', async () => {
    const registry = registryOf();
    const state = new ToolActivationState(registry, ['explore_tools']);
    state.offer();
    const explore = buildAllAgentTools(registry, state).find(tool => tool.name === 'explore_tools')!;
    const effects = (await explore.execute('e1', { category: 'effects_tools' })).details as
      { usage_hints: string; loaded: string[] };
    expect(bytes(effects.usage_hints)).toBeLessThanOrEqual(800);
    expect(effects.usage_hints).toContain('render_effect');
    expect(effects.usage_hints).toContain('apply_effect');
    expect(effects.usage_hints).toContain('tool_names');
    const clip = (await explore.execute('e2', { category: 'clip_effects' })).details as
      { usage_hints: string; loaded: string[] };
    expect(clip.loaded).toEqual(['set_camera_motion', 'set_clip_transition', 'set_clip_opacity']);
    expect(clip.usage_hints).toContain('set_camera_motion');
    expect(clip.usage_hints).toContain('no render');
  });

  it('用法提示写明先 apply_effect、再设运镜/转场（指纹会随片段变化）', () => {
    expect(getCategoryUsageHints('effects_tools')).toMatch(/AFTER apply_effect/);
    expect(bytes(getCategoryUsageHints('effects_tools'))).toBeLessThanOrEqual(800);
    expect(bytes(getCategoryUsageHints('clip_effects'))).toBeLessThanOrEqual(800);
  });

  it('用法提示显式给出两组 explore_tools 加载串（首轮 4 项 + 草稿 3 项）', () => {
    const hint = getCategoryUsageHints('effects_tools');
    expect(hint).toContain('list_effect_drafts');
    expect(hint).toContain('get_effect_draft');
    expect(hint).toContain('delete_effect_draft');
    expect(hint).toContain(
      'explore_tools(effects_tools, tool_names:[list_effect_drafts,get_effect_draft,delete_effect_draft])');
    expect(hint).toContain(
      'explore_tools(effects_tools, tool_names:[render_effect,get_effect_job,get_effect_target,apply_effect])');
  });

  it('转场用法提示写明批量 clipIds，并声明 fade/dissolve 都不是两个片段间的交叉溶解', () => {
    const hint = getCategoryUsageHints('clip_effects');
    expect(hint).toContain('set_clip_transition(clipIds<=12');
    expect(hint).not.toContain('set_clip_transition(clipId,');
    expect(hint).toContain('NOT a cross-dissolve');
    const tool = registryOf().getCategoryToolInfo('clip_effects')!.tools
      .find(item => item.name === 'set_clip_transition')!;
    expect(tool.description).toContain('NOT a cross-dissolve');
  });

  it('clip_effects 用法提示：793 字节 ≤ 800，含窗口/关键帧/透明度锚点', () => {
    const hint = getCategoryUsageHints('clip_effects');
    expect(bytes(hint)).toBeLessThanOrEqual(800);
    expect(bytes(hint)).toBe(793);
    expect(hint).toContain('startOffset');
    expect(hint).toContain('keyframes');
    expect(hint).toContain('set_clip_opacity');
    expect(hint).toContain('set_camera_motion');
    expect(hint).toContain('set_clip_transition(clipIds<=12');
    expect(hint).toContain('NOT a cross-dissolve');
    expect(hint).toContain('transitionIn?/transitionOut?');
    expect(hint).not.toContain('set_clip_transition(clipId,');
    expect(hint).not.toContain('in?/out?');
  });

  it('set_camera_motion schema 含关键帧高级参数，每个 stop 仅 at 必填', () => {
    const tool = registryOf().getCategoryToolInfo('clip_effects')!.tools
      .find(item => item.name === 'set_camera_motion')!;
    const schema = tool.parametersSchema as {
      properties?: Record<string, { items?: { required?: string[]; properties?: Record<string, unknown> } }>;
    };
    const props = schema.properties ?? {};
    expect(props).toHaveProperty('keyframes');
    expect(props).toHaveProperty('startOffset');
    expect(props).toHaveProperty('duration');
    expect(props).toHaveProperty('mode');
    const stopSchema = props.keyframes.items!;
    expect(stopSchema.required).toEqual(['at']);
    expect(Object.keys(stopSchema.properties ?? {})).toEqual(
      expect.arrayContaining(['at', 'easing', 'scale', 'x', 'y', 'roll', 'rotateX', 'rotateY', 'dolly']));
    expect(JSON.stringify(schema)).toContain('"custom"');
  });

  it('set_clip_opacity schema 含 clipIds/opacity 且 additionalProperties=false', () => {
    const tool = registryOf().getCategoryToolInfo('clip_effects')!.tools
      .find(item => item.name === 'set_clip_opacity')!;
    const schema = tool.parametersSchema as {
      properties?: Record<string, unknown>; required?: string[]; additionalProperties?: unknown;
    };
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining(['clipIds', 'opacity']));
    expect(schema.required).toEqual(expect.arrayContaining(['clipIds', 'opacity']));
    expect(schema.additionalProperties).toBe(false);
  });

  it('转场用法提示的字段名与 set_clip_transition 的实际 schema 一致', () => {
    const hint = getCategoryUsageHints('clip_effects');
    expect(hint).toContain('transitionIn?/transitionOut?');
    expect(hint).not.toContain('in?/out?');
    const tool = registryOf().getCategoryToolInfo('clip_effects')!.tools
      .find(item => item.name === 'set_clip_transition')!;
    const schema = tool.parametersSchema as {
      properties?: Record<string, unknown>; additionalProperties?: unknown };
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining(['clipIds', 'transitionIn', 'transitionOut']));
    expect(schema.properties).not.toHaveProperty('in');
    expect(schema.properties).not.toHaveProperty('out');
    expect(schema.additionalProperties).toBe(false);
  });
});
