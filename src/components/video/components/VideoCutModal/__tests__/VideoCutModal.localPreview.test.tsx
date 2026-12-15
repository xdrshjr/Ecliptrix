/**
 * @vitest-environment node
 *
 * VideoCutModal local preview wiring.
 *
 * The project keeps TSX source-level tests for large video components. This
 * guards the important contract: both original and clip-preview videos use the
 * shared resolver output, not `material.url` directly.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve(__dirname, '..', 'VideoCutModal.tsx');
const src = readFileSync(FILE, 'utf-8');

describe('VideoCutModal — local preview source', () => {
  it('imports and calls resolveSequencePlaybackUrl', () => {
    expect(src).toMatch(/import\s*\{\s*resolveSequencePlaybackUrl\s*\}/);
    expect(src).toMatch(/resolveSequencePlaybackUrl\(/);
    expect(src).toMatch(/preferLocalProxy:\s*true/);
    expect(src).toMatch(/preferPreviewProxy:\s*true/);
  });

  it('assigns both video elements from the resolved videoSource', () => {
    const srcAssignments = Array.from(src.matchAll(/src=\{videoSource\}/g));
    expect(srcAssignments).toHaveLength(2);
    expect(src).not.toMatch(/src=\{material\.url\}/);
  });

  it('never writes the preview source back into metadata.localResolvedUrl when exporting clips', () => {
    // 缺陷2：预览用的 videoSource（blob:/480p 预览代理）不得写入导出素材的
    // localResolvedUrl；导出回调原样传 material，选源交给 selectPlaybackUrl(export)。
    expect(src).not.toMatch(/localResolvedUrl:\s*videoSource/);
    expect(src).toMatch(/onExportClips\(clips,\s*material\)/);
    expect(src).toMatch(/resolvedSourceKind:\s*resolvedPlayback\?\.source/);
  });

  it('re-registers the space/Escape key listener whenever handlePlayPause changes', () => {
    // 缺陷1：键盘监听 effect 必须声明 handlePlayPause（及其 onClose）依赖，
    // 否则空格第二次按键仍持有 isPlaying=false 的旧闭包。
    const keyEffect = src.match(/useEffect\(\(\) => \{[\s\S]*?handleKeyDown[\s\S]*?\}, \[[^\]]*\]\);/);
    expect(keyEffect).not.toBeNull();
    expect(keyEffect![0]).toMatch(/\[isOpen,\s*handlePlayPause,\s*onClose\]/);
    // 且必须定义在 handlePlayPause 之后（避免 TDZ ReferenceError）。
    const playIdx = src.indexOf('const handlePlayPause = useCallback(');
    const effectIdx = src.indexOf('// 处理键盘事件');
    expect(playIdx).toBeGreaterThan(-1);
    expect(effectIdx).toBeGreaterThan(playIdx);
  });

  it('loops clip preview by range instead of playing through the full source', () => {
    expect(src).toMatch(/currentTime\s*>=\s*previewClip\.endTime/);
    expect(src).toMatch(/currentTime\s*=\s*previewClip\.startTime/);
  });
});
