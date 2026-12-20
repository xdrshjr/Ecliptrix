// 诊断复现（修复后版本）：段级 TTS 尾部静音垫（0.35s）让每段旁白自带停顿。
// 修复后，旁白 audio.duration 已含尾垫，planScriptAutoMix 以它为时间脊柱：
// 两轨仍严格对齐（S8 固定点），但每段旁白语音结束点比下一段起点早 0.35s。
import { describe, it, expect } from 'vitest';
import type { MaterialItem, Track } from '@/types';
import type { TimelineData } from '@/components/video/timeline/domain';
import { planScriptAutoMix } from '@/components/video/lib/aiMix/planScriptAutoMix';
import { packFlushTrack } from '@/lib/video-editing-agent/reconcile';
import { findOrganizeDrift } from '@/test/organizeFixedPoint';

function scriptAudio(id: string, segment: number, duration: number): MaterialItem {
  return {
    id,
    name: id,
    type: 'audio',
    format: 'mp3',
    size: 1,
    duration,
    url: `/api/storage/files/${id}`,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    metadata: { segment_id: `segment-${segment}`, segment_number: segment },
  };
}

function scriptVideo(id: string, segment: number, duration: number): MaterialItem {
  return {
    id,
    name: id,
    type: 'video',
    format: 'mp4',
    size: 1,
    duration,
    url: `/api/storage/files/${id}`,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    metadata: { segment_id: `segment-${segment}`, segment_number: segment },
  };
}

// 段级 TTS 返回的时长已含 0.35s 尾垫：语音 2.8s → 旁白素材 3.15s。
const TAIL_PAD = 0.35;

describe('[REPRO 修复后] 旁白切换有 0.35s 尾静音缓冲（S8 固定点保持）', () => {
  it('planScriptAutoMix：旁白素材时长含尾垫，两轨首尾相连且段尾有 0.35s 停顿', () => {
    const plan = planScriptAutoMix([
      scriptAudio('tts-1', 1, 2.8 + TAIL_PAD),
      scriptVideo('video-1', 1, 10),
      scriptAudio('tts-2', 2, 2.0 + TAIL_PAD),
      scriptVideo('video-2', 2, 10),
    ]);

    const audio = plan.placements.filter((p) => p.lane === 'audio');
    const video = plan.placements.filter((p) => p.lane === 'video');

    // 两轨仍严格按段对齐：段长 = 含尾垫的旁白时长（3.15 / 2.35）
    expect(audio.map((p) => [p.material.id, p.startTime, p.duration]))
      .toEqual([['tts-1', 0, 3.15], ['tts-2', 3.15, 2.35]]);
    expect(video.map((p) => [p.material.id, p.startTime, p.duration]))
      .toEqual([['video-1', 0, 3.15], ['video-2', 3.15, 2.35]]);

    // 每段语音在段内提前 0.35s 结束 → 到下一段开始之间有 0.35s 缓冲
    const firstVoiceEnd = audio[0].startTime + audio[0].duration - TAIL_PAD;
    expect(audio[1].startTime - firstVoiceEnd).toBeCloseTo(0.35, 6);
  });

  it('S8：两轨各自 organizeVideoAudioTracks 后是固定点（findOrganizeDrift 为空）', () => {
    const plan = planScriptAutoMix([
      scriptAudio('tts-1', 1, 2.8 + TAIL_PAD),
      scriptVideo('video-1', 1, 10),
      scriptAudio('tts-2', 2, 2.0 + TAIL_PAD),
      scriptVideo('video-2', 2, 10),
    ]);

    const tracks = [
      {
        id: 'video-track-1', name: 'Video', type: 'video', height: 80,
        isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 0,
        items: plan.placements
          .filter((p) => p.lane === 'video')
          .map((p, i) => ({
            id: `v-${i}`, name: p.material.id, type: 'video',
            startTime: p.startTime, duration: p.duration,
            trackId: 'video-track-1', volume: 1,
          })),
      },
      {
        id: 'audio-track-1', name: 'Audio', type: 'audio', height: 60,
        isLocked: false, isMuted: false, isVisible: true, volume: 100, order: 1,
        items: plan.placements
          .filter((p) => p.lane === 'audio')
          .map((p, i) => ({
            id: `a-${i}`, name: p.material.id, type: 'audio',
            startTime: p.startTime, duration: p.duration,
            trackId: 'audio-track-1', volume: 1,
          })),
      },
    ] as unknown as Track[];

    const data = {
      currentTime: 0, totalDuration: 5.5, zoomLevel: 1, playbackRate: 1,
      isPlaying: false, snapToGrid: false, gridSize: 0.1, scrollLeft: 0,
      tracks,
    } as unknown as TimelineData;

    expect(findOrganizeDrift(data)).toEqual([]);
  });

  it('packFlushTrack：音频/视频轨仍首尾相连（间隙 0），但段内有 0.35s 静音尾垫', () => {
    const track = {
      id: 'audio-track-1',
      name: 'Audio',
      type: 'audio',
      height: 60,
      isLocked: false,
      isMuted: false,
      isVisible: true,
      volume: 100,
      order: 0,
      items: [
        { id: 'tts-1', name: 'a', type: 'audio', startTime: 0, duration: 3.15, trackId: 'audio-track-1', volume: 1 },
        { id: 'tts-2', name: 'b', type: 'audio', startTime: 3.15, duration: 2.35, trackId: 'audio-track-1', volume: 1 },
      ],
    } as unknown as Track;

    const ops = packFlushTrack(track, 1e-6);

    expect(ops).toEqual([]);
    expect(track.items.map((item) => [item.id, item.startTime]))
      .toEqual([['tts-1', 0], ['tts-2', 3.15]]);
  });
});
