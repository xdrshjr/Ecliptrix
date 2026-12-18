/**
 * SSE 文本流解析纯模块（AI 对话面 `/api/video-editing-chat`）。
 *
 * 只做两件事：
 *  - `createSseTextParser()`：单 TextDecoder + `{ stream: true }` 跨块解码、
 *    跨块行缓冲、`data:` 行解析、`[DONE]` 置位、注释行忽略、坏 JSON 不抛。
 *  - `pumpSseText(reader, onPieces)`：把 ReadableStreamDefaultReader 抽干，
 *    把每块解析出的 content 片段交给调用方；`onPieces` 返回 false 立即停止；
 *    `finally` 里统一 `reader.cancel()`（正常结束 / `[DONE]` / 取消三条路径）。
 *
 * 设计依据：docs/plans/assistant-dual-surface-and-taskbar-cleanup/spec.md
 * §2.2（D-R2-02 / 评审 RV3-02、RV3-03、RV3-07、RV3-09）。
 */

export interface SseTextParser {
  /** 追加一块字节，返回本块能解析出的 content 片段（可能为空数组）。 */
  push(chunk: Uint8Array): string[];
  /** 流结束时调用：flush decoder 的残余字节 + 处理余下的整行。 */
  flush(): string[];
  /** 已读到 `data: [DONE]`。 */
  readonly done: boolean;
}

export function createSseTextParser(): SseTextParser {
  // 只建一次 decoder：跨块的多字节 UTF-8 才能被正确拼回。
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let done = false;

  const parseLine = (line: string): string | null => {
    const trimmed = line.trim();
    // 空行与注释行（route.ts 发的 `: stream-start`）忽略。
    if (!trimmed || trimmed.startsWith(':')) return null;
    if (!trimmed.startsWith('data:')) return null;
    const data = trimmed.slice(5).trimStart();
    if (data === '[DONE]') {
      done = true;
      return null;
    }
    try {
      const parsed = JSON.parse(data) as { content?: unknown };
      return typeof parsed.content === 'string' && parsed.content.length
        ? parsed.content : null;
    } catch {
      console.warn('[sseTextStream] 忽略无法解析的 SSE 行', data.slice(0, 80));
      return null;
    }
  };

  return {
    push(chunk: Uint8Array): string[] {
      if (done) return [];
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      const pieces: string[] = [];
      for (const line of lines) {
        const piece = parseLine(line);
        if (piece !== null) pieces.push(piece);
        if (done) break;
      }
      return pieces;
    },
    flush(): string[] {
      // `[DONE]` 之后残留的未终止末行不再解析（RV3-09 同一条停止语义）。
      if (done) return [];
      buffer += decoder.decode();
      if (buffer) {
        // 最后一段可能是不带 `\n` 结尾的整行，不得 pop 丢弃（评审 RV3-02）。
        const lines = buffer.split('\n');
        buffer = '';
        const pieces: string[] = [];
        for (const line of lines) {
          const piece = parseLine(line);
          if (piece !== null) pieces.push(piece);
          if (done) break;
        }
        return pieces;
      }
      return [];
    },
    get done() {
      return done;
    },
  };
}

/**
 * 把 ReadableStreamDefaultReader 抽干成文本片段（评审 RV3-03 / RV3-07）。
 * onPieces 返回 false 表示调用方不再接收（scope 失效），立即停止并取消 reader；
 * 正常结束 / [DONE] / 取消三条路径都在 finally 里 void reader.cancel().catch(() => {})。
 */
export async function pumpSseText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onPieces: (pieces: string[]) => boolean | void,
): Promise<void> {
  const parser = createSseTextParser();
  try {
    while (!parser.done) {
      const { done: streamDone, value } = await reader.read();
      if (streamDone) break;
      if (!value) continue;
      const pieces = parser.push(value);
      if (pieces.length === 0) continue;
      if (onPieces(pieces) === false) return;
    }
    const tail = parser.flush();
    if (tail.length > 0) onPieces(tail);
  } finally {
    void reader.cancel().catch(() => {});
  }
}
