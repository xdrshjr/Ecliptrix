/**
 * @vitest-environment node
 *
 * WatermarkRemovalModal 空格键播放/暂停 + 元素事件同步。
 *
 * 仓库对大型视频组件沿用 TSX 源码级断言（见 VideoCutModal.localPreview.test.tsx）。
 * 本文件守卫：键盘监听 effect 必须声明 handlePlayPause 依赖（避免 isPlaying 旧闭包），
 * 且必须定义在 handlePlayPause 之后（避免 TDZ），<video> 需有 onPlay/onPause 同步状态。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve(__dirname, '..', 'WatermarkRemovalModal.tsx');
const src = readFileSync(FILE, 'utf-8');

describe('WatermarkRemovalModal — 空格键切换播放/暂停', () => {
  it('键盘监听 effect 依赖 handlePlayPause 并在其后定义', () => {
    const keyEffect = src.match(/useEffect\(\(\) => \{[\s\S]*?handleKeyDown[\s\S]*?\}, \[[^\]]*\]\);/);
    expect(keyEffect).not.toBeNull();
    expect(keyEffect![0]).toMatch(/\[isOpen,\s*isProcessing,\s*handlePlayPause,\s*onClose\]/);
    const playIdx = src.indexOf('const handlePlayPause = useCallback(');
    const effectIdx = src.indexOf('// 处理键盘事件');
    expect(playIdx).toBeGreaterThan(-1);
    expect(effectIdx).toBeGreaterThan(playIdx);
  });

  it('<video> 通过 onPlay/onPause 同步 isPlaying', () => {
    expect(src).toMatch(/onPlay=\{\(\) => setIsPlaying\(true\)\}/);
    expect(src).toMatch(/onPause=\{\(\) => setIsPlaying\(false\)\}/);
  });
});
