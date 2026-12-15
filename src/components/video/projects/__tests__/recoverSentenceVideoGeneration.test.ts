import { expect, it } from 'vitest';
import {
  recoverSentenceVideoGeneration,
} from '../recoverSentenceVideoGeneration';

it('重新打开项目后终止无本地任务的逐句生成状态，保留脚本、已生成素材和备份', () => {
  const saved = {
    timelineRecoveryBackup: { savedAt: '2026-11-05', timeline: { tracks: [] } },
    materials: [{ id: 'video', url: '/api/storage/files/video.mp4' }],
    scriptSegments: [{ id: 'segment', sentences: [
      {
        id: 'pending',
        text: '纸船',
        aiVideoStatus: 'generating',
        aiVideoPrompt: '水面的纸船',
      },
      {
        id: 'complete',
        aiVideoStatus: 'succeeded',
        linkedMaterialId: 'video',
      },
    ] }],
  };
  const restored = recoverSentenceVideoGeneration(saved);
  const sentences = restored.scriptSegments[0].sentences;
  expect(sentences[0]).toEqual({
    ...saved.scriptSegments[0].sentences[0], aiVideoStatus: 'failed',
  });
  expect(sentences[1]).toBe(saved.scriptSegments[0].sentences[1]);
  expect(restored.materials).toBe(saved.materials);
  expect(restored.timelineRecoveryBackup).toBe(saved.timelineRecoveryBackup);
  expect(saved.scriptSegments[0].sentences[0].aiVideoStatus).toBe('generating');
});

it('同时恢复 videoScriptStatus 与 aiVideoPromptStatus 的 generating', () => {
  const saved = {
    scriptSegments: [{ id: 'segment', sentences: [
      { id: 'video-script', text: '纸船', videoScriptStatus: 'generating' },
      { id: 'ai-prompt', text: '纸船', aiVideoPromptStatus: 'generating' },
      {
        id: 'multi',
        text: '纸船',
        aiVideoStatus: 'generating',
        videoScriptStatus: 'generating',
        aiVideoPromptStatus: 'generating',
      },
    ] }],
  };
  const restored = recoverSentenceVideoGeneration(saved);
  const sentences = restored.scriptSegments[0].sentences;
  const originals = saved.scriptSegments[0].sentences;
  expect(sentences[0]).toEqual({
    ...originals[0], videoScriptStatus: 'failed',
  });
  expect(sentences[1]).toEqual({
    ...originals[1], aiVideoPromptStatus: 'failed',
  });
  expect(sentences[2]).toEqual({
    ...originals[2],
    aiVideoStatus: 'failed',
    videoScriptStatus: 'failed',
    aiVideoPromptStatus: 'failed',
  });
  expect(originals[0].videoScriptStatus).toBe('generating');
  expect(originals[1].aiVideoPromptStatus).toBe('generating');
  expect(originals[2].aiVideoStatus).toBe('generating');
});

it('非 generating 状态原样保留，缺失字段不凭空新增', () => {
  const saved = {
    scriptSegments: [{ id: 'segment', sentences: [
      { id: 'plain', text: '纸船' },
      { id: 'idle', videoScriptStatus: 'idle' },
      { id: 'succeeded', aiVideoPromptStatus: 'succeeded' },
      { id: 'failed', aiVideoStatus: 'failed' },
    ] }],
  };
  const restored = recoverSentenceVideoGeneration(saved);
  const sentences = restored.scriptSegments[0].sentences;
  const originals = saved.scriptSegments[0].sentences;
  expect(sentences[0]).toBe(originals[0]);
  expect('videoScriptStatus' in sentences[0]).toBe(false);
  expect('aiVideoPromptStatus' in sentences[0]).toBe(false);
  expect(sentences[1]).toBe(originals[1]);
  expect(sentences[2]).toBe(originals[2]);
  expect(sentences[3]).toBe(originals[3]);
});

it('没有中断生成的项目保持原引用', () => {
  const saved = {
    scriptSegments: [{
      id: 's',
      sentences: [{ id: 'v', aiVideoStatus: 'succeeded' }],
    }],
  };
  expect(recoverSentenceVideoGeneration(saved)).toBe(saved);
  expect(recoverSentenceVideoGeneration({})).toEqual({});
});
