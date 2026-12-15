/** 句子级落盘状态中，会在项目重新载入后悬空的三个生成字段。 */
const SENTENCE_GENERATING_FIELDS = [
  'aiVideoStatus',
  'videoScriptStatus',
  'aiVideoPromptStatus',
] as const;

/**
 * 项目重新载入时，本地逐句生成的回调与轮询已不再存在。
 * 三种落盘状态（aiVideoStatus / videoScriptStatus /
 * aiVideoPromptStatus）若仍为 'generating'，各自独立收敛为 'failed'，
 * 避免界面永久悬挂。
 */
export function recoverSentenceVideoGeneration<
  T extends Record<string, unknown>,
>(saved: T): T {
  if (!Array.isArray(saved.scriptSegments)) return saved;
  let changed = false;
  const scriptSegments = saved.scriptSegments.map(segment => {
    if (!segment || !Array.isArray(segment.sentences)) return segment;
    let interrupted = false;
    const sentences = segment.sentences.map((sentence: unknown) => {
      if (!sentence || typeof sentence !== 'object') return sentence;
      const record = sentence as Record<string, unknown>;
      const patch: Record<string, 'failed'> = {};
      for (const field of SENTENCE_GENERATING_FIELDS) {
        if (record[field] === 'generating') patch[field] = 'failed';
      }
      if (Object.keys(patch).length === 0) return sentence;
      interrupted = true;
      return { ...record, ...patch };
    });
    changed ||= interrupted;
    return interrupted ? { ...segment, sentences } : segment;
  });
  return changed ? { ...saved, scriptSegments } : saved;
}
