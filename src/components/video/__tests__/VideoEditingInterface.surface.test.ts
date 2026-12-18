/**
 * @vitest-environment node
 *
 * AC-8：VideoEditingInterface 的 assistantSurface 状态接线（源码级断言，沿用
 * 本仓库对无法在 Vitest 挂载的编辑器外壳的约定，见 clipCut.test.ts）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(
  resolve(__dirname, '..', 'VideoEditingInterface.tsx'), 'utf-8');

describe('VideoEditingInterface — AI 助手双形态接线 (AC-8)', () => {
  it('assistantSurface 同步初始化：旧 agentMode:false 的项目落在 chat 面', () => {
    expect(src).toMatch(
      /const \[assistantSurface, setAssistantSurface\] = useState<AssistantSurface>\(\(\) =>\s*content\?\.uiState\?\.assistantSurface\s*\?\? \(content\?\.uiState\?\.agentMode === false \? 'chat' : 'agent'\)\);/,
    );
  });

  it('agentMode 保留为派生值，setAgentMode 仍是稳定回调', () => {
    expect(src).toMatch(/const agentMode = assistantSurface === 'agent';/);
    expect(src).toMatch(
      /const setAgentMode = useCallback\(\(enabled: boolean\) =>\s*setAssistantSurface\(enabled \? 'agent' : 'chat'\), \[\]\);/,
    );
  });

  it('持久化重建 uiState 时双写 assistantSurface 与旧 agentMode，并让 hasStateChanged 覆盖它', () => {
    expect(src).toMatch(/agentMode,\s*assistantSurface,\s*hasAutoChatInitialized/);
    expect(src).toMatch(
      /content\.uiState\?\.assistantSurface !== assistantSurface/,
    );
  });

  it('useVideoChatSessions 传入当前 surface，chatProps 透传 surface 四个新 prop', () => {
    expect(src).toMatch(/labels: t\.agentConversations, surface: assistantSurface \}\);/);
    expect(src).toMatch(/surface: assistantSurface,/);
    expect(src).toMatch(/onSurfaceChange: handleSurfaceChange,/);
    expect(src).toMatch(/surfaceSwitchDisabled: !canStartRequest\(\) \|\| agent\.isConversationBusy\(\),/);
    expect(src).toMatch(/onNewConversation: \(\) => \{ sessions\.createConversation\(\); \},/);
  });

  it('形态切换先原子切会话再 setAssistantSurface，且忙碌时拒绝', () => {
    expect(src).toMatch(
      /const result = sessions\.switchSurface\(next\);\s*if \(result\.ok\) setAssistantSurface\(next\);/,
    );
    expect(src).toMatch(/if \(!canStartRequest\(\) \|\| agent\.isConversationBusy\(\) \|\|\s*chatBusyRef\.current \|\| next === assistantSurface\) return;/);
  });
});
