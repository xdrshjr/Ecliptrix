/**
 * @vitest-environment node
 *
 * `sseTextStream` 纯模块行为测试（AC-R2-04 / AC-R2-05 / AC-R2-07）。
 */
import { describe, expect, it, vi } from 'vitest';
import { createSseTextParser, pumpSseText } from '../sseTextStream';

const enc = (s: string) => new TextEncoder().encode(s);
const line = (content: string) => enc(`data: ${JSON.stringify({ content })}\n`);

function parseAll(chunks: Uint8Array[]): string[] {
  const parser = createSseTextParser();
  const out: string[] = [];
  for (const chunk of chunks) out.push(...parser.push(chunk));
  out.push(...parser.flush());
  return out;
}

function fakeReader(chunks: Uint8Array[]) {
  let index = 0;
  const read = vi.fn(async () => {
    if (index >= chunks.length) return { done: true as const, value: undefined };
    return { done: false as const, value: chunks[index++] };
  });
  const cancel = vi.fn(async () => {});
  return { reader: { read, cancel } as unknown as ReadableStreamDefaultReader<Uint8Array>,
    read, cancel };
}

describe('createSseTextParser（AC-R2-04 / AC-R2-05）', () => {
  it('3 字节汉字拆成 3 个 chunk 仍还原', () => {
    const bytes = enc('data: {"content":"你"}\n');
    // 找到「你」的 3 个字节逐一拆块
    const idx = new TextEncoder().encode('你');
    const start = bytes.length - 7 - idx.length - 2;
    const chunks = [
      bytes.slice(0, start + 1),
      bytes.slice(start + 1, start + 2),
      bytes.slice(start + 2, start + 3),
      bytes.slice(start + 3),
    ];
    expect(parseAll(chunks)).toEqual(['你']);
  });

  it('一行 data 被拆成两半跨块仍拼出内容', () => {
    const full = enc('data: {"content":"a"}\n');
    const mid = Math.floor(full.length / 2);
    expect(parseAll([full.slice(0, mid), full.slice(mid)])).toEqual(['a']);
  });

  it('[DONE] 置位后 done===true，同块后续行不再解析，push 返回空', () => {
    const parser = createSseTextParser();
    const chunk = enc(
      'data: {"content":"before"}\n' +
      'data: [DONE]\n' +
      'data: {"content":"after"}\n');
    expect(parser.push(chunk)).toEqual(['before']);
    expect(parser.done).toBe(true);
    expect(parser.push(line('more'))).toEqual([]);
    expect(parser.flush()).toEqual([]);
  });

  it('[DONE] 之后同块残留的无换行末行也不被 flush 解析', () => {
    const parser = createSseTextParser();
    expect(parser.push(enc('data: [DONE]\ndata: {"content":"after"}'))).toEqual([]);
    expect(parser.done).toBe(true);
    expect(parser.flush()).toEqual([]);
  });

  it('忽略 `: stream-start` 注释行与空行', () => {
    const parser = createSseTextParser();
    expect(parser.push(enc(': stream-start\n\n'))).toEqual([]);
    expect(parser.push(line('ok'))).toEqual(['ok']);
  });

  it('坏 JSON 不抛且不返回', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const parser = createSseTextParser();
    expect(parser.push(enc('data: {not json\n'))).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('flush() 吐出无换行结尾的最后一行（不得 pop 丢弃）', () => {
    const parser = createSseTextParser();
    expect(parser.push(enc('data: {"content":"tail"}'))).toEqual([]);
    expect(parser.flush()).toEqual(['tail']);
  });

  it('兼容 data:{...} 无空格与空 content 不返回', () => {
    const parser = createSseTextParser();
    expect(parser.push(enc('data:{"content":"x"}\n'))).toEqual(['x']);
    expect(parser.push(enc('data: {"content":""}\n'))).toEqual([]);
  });

  it('分片输入与整块输入结果一致；单块多条 data 行按顺序返回', () => {
    const text = ': stream-start\n\n' +
      'data: {"content":"你"}\n' +
      'data: {"content":"好"}\n' +
      'data: {"content":"！"}\n' +
      'data: [DONE]\n';
    const whole = parseAll([enc(text)]);
    const bytes = enc(text);
    const piecemeal: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += 1) piecemeal.push(bytes.slice(i, i + 1));
    expect(parseAll(piecemeal)).toEqual(whole);
    expect(whole).toEqual(['你', '好', '！']);
  });
});

describe('pumpSseText（AC-R2-07）', () => {
  it('两块 + [DONE]：onPieces 累积 === 你好，且 finally 调用 cancel', async () => {
    const { reader, cancel } = fakeReader([
      enc('data: {"content":"你"}\n'),
      enc('data: {"content":"好"}\n'),
      enc('data: [DONE]\n'),
    ]);
    let acc = '';
    const calls: string[][] = [];
    await pumpSseText(reader, pieces => {
      calls.push(pieces);
      acc += pieces.join('');
      return true;
    });
    expect(acc).toBe('你好');
    expect(calls).toEqual([['你'], ['好']]);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('onPieces 返回 false 后 read 不再被调用，cancel 被调用', async () => {
    const { reader, read, cancel } = fakeReader([
      enc('data: {"content":"首"}\n'),
      enc('data: {"content":"次"}\n'),
    ]);
    const seen: string[] = [];
    await pumpSseText(reader, pieces => {
      seen.push(...pieces);
      return false;
    });
    expect(seen).toEqual(['首']);
    expect(read).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('正常读完（无 [DONE]）也调用 cancel，并吐出无换行末行', async () => {
    const { reader, cancel } = fakeReader([enc('data: {"content":"tail"}')]);
    let acc = '';
    await pumpSseText(reader, pieces => { acc += pieces.join(''); });
    expect(acc).toBe('tail');
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
