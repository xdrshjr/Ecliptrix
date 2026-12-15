// 诊断复现（已翻转为期望行为）：重载恢复应把三种落盘 generating 都处置为 failed。
import { describe, expect, it } from 'vitest';
import { recoverSentenceVideoGeneration } from '@/components/video/projects/recoverSentenceVideoGeneration';
import { shouldAutoGeneratePrompt } from '@/lib/api/sentenceAiVideoPrompt';

describe('recoverSentenceVideoGeneration — 三种落盘 generating 状态的恢复', () => {
  it('把 aiVideoStatus / videoScriptStatus / aiVideoPromptStatus 的 generating 都处置为 failed', () => {
    const saved = {
      scriptSegments: [{
        id: 'segment',
        sentences: [
          {
            id: 'ai-video',
            text: '纸船',
            aiVideoStatus: 'generating',
          },
          {
            id: 'video-script',
            text: '纸船',
            narration: '纸船',
            videoScriptStatus: 'generating',
          },
          {
            id: 'ai-prompt',
            text: '纸船',
            aiVideoPromptStatus: 'generating',
          },
        ],
      }],
    };

    const restored = recoverSentenceVideoGeneration(saved);
    const sentences = restored.scriptSegments[0].sentences;

    expect(sentences[0]).toEqual({ ...saved.scriptSegments[0].sentences[0], aiVideoStatus: 'failed' });
    expect(sentences[1]).toEqual({ ...saved.scriptSegments[0].sentences[1], videoScriptStatus: 'failed' });
    expect(sentences[2]).toEqual({ ...saved.scriptSegments[0].sentences[2], aiVideoPromptStatus: 'failed' });
    // 原输入不可变
    expect(saved.scriptSegments[0].sentences[1].videoScriptStatus).toBe('generating');
    expect(saved.scriptSegments[0].sentences[2].aiVideoPromptStatus).toBe('generating');
  });

  it('恢复后 aiVideoPromptStatus 不再是 generating，shouldAutoGeneratePrompt 不再跳过重试', () => {
    const saved = {
      scriptSegments: [{
        id: 'segment',
        sentences: [{
          id: 'ai-prompt',
          text: '纸船',
          aiVideoPromptStatus: 'generating' as const,
        }],
      }],
    };
    const restored = recoverSentenceVideoGeneration(saved);
    const recovered = restored.scriptSegments[0].sentences[0] as {
      id: string;
      text: string;
      aiVideoPromptStatus: string;
    };
    expect(recovered.aiVideoPromptStatus).toBe('failed');
    expect(shouldAutoGeneratePrompt(recovered as never)).toBe(true);
  });
});
