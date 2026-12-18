/**
 * @vitest-environment node
 *
 * AC-R2-06：VideoEditingInterface 的 AI 对话面流式链路源码断言
 * （评审 RV3-07；沿用本仓库对无法在 Vitest 挂载的编辑器外壳的源码级断言约定）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(
  resolve(__dirname, '..', 'VideoEditingInterface.tsx'), 'utf-8');
const sseSrc = readFileSync(
  resolve(__dirname, '../../..', 'lib', 'video-editing-chat', 'sseTextStream.ts'), 'utf-8');

describe('VideoEditingInterface — AI 对话面流式稳健性 (AC-R2-06)', () => {
  it('普通分支改用 pumpSseText；旧的逐块解码与 split 循环已删除', () => {
    expect(src).toContain('pumpSseText');
    expect(src).not.toContain('new TextDecoder().decode(value)');
    expect(src).not.toContain("chunk.split('\\n')");
  });

  it('sseTextStream 内是单 decoder + { stream: true }', () => {
    expect(sseSrc).toContain("new TextDecoder('utf-8')");
    expect(sseSrc).toContain('decoder.decode(chunk, { stream: true })');
  });

  it('错误回滚不再用过期闭包 activeConversation.messages.concat', () => {
    expect(src).not.toContain('activeConversation.messages.concat(');
    expect(src).toContain('showError(t.assistant.chatSendFailed)');
    expect(src).not.toContain('聊天失败');
  });

  it('loading 复位不再被 isScopeValid 包住，而是挂载守卫', () => {
    expect(src).not.toContain('if (sessions.isScopeValid(scope)) setIsChatLoading(false)');
    expect(src).toContain('setChatLoadingSafe(false)');
    expect(src).toContain('const setChatLoadingSafe = useCallback((value: boolean) => {');
  });

  it('reader.cancel() 只在 sseTextStream.ts 的 pumpSseText finally 内', () => {
    expect(sseSrc).toContain('void reader.cancel().catch(() => {})');
    expect(src).not.toContain('parser.done && !abandoned');
  });
});
