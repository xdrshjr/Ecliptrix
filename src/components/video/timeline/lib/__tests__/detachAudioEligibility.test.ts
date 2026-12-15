import { describe, expect, it } from 'vitest';
import type { MaterialItem } from '@/types';
import type { TimelineItemData } from '../../domain/types';
import { readMaterialHasAudio, resolveDetachAudioTarget } from '../detachAudioEligibility';

function material(id: string, patch: Partial<MaterialItem> = {}): MaterialItem {
  return {
    id,
    name: 'clip.mp4',
    type: 'video',
    format: 'mp4',
    size: 100,
    url: '/api/storage/files/video/clip.mp4',
    createdAt: new Date(),
    ...patch,
  } as MaterialItem;
}

function videoItem(id: string, patch: Partial<TimelineItemData> = {}): TimelineItemData {
  return {
    id,
    name: 'clip',
    type: 'video',
    startTime: 0,
    duration: 4,
    trackId: 'video-track-1',
    color: '#4A90D9',
    materialId: 'mat-1',
    ...patch,
  } as TimelineItemData;
}

describe('readMaterialHasAudio', () => {
  it('prefers metadata.hasAudio over the other shapes', () => {
    const m = material('m', {
      metadata: { hasAudio: true, has_audio: false, storageMetadata: { has_audio: false } } as MaterialItem['metadata'],
    });
    expect(readMaterialHasAudio(m)).toBe(true);
  });

  it('falls back to metadata.has_audio', () => {
    const m = material('m', {
      metadata: { has_audio: false } as MaterialItem['metadata'],
    });
    expect(readMaterialHasAudio(m)).toBe(false);
  });

  it('falls back to metadata.storageMetadata.has_audio', () => {
    const m = material('m', {
      metadata: { storageMetadata: { has_audio: true } } as MaterialItem['metadata'],
    });
    expect(readMaterialHasAudio(m)).toBe(true);
  });

  it('returns undefined when no signal exists', () => {
    expect(readMaterialHasAudio(material('m'))).toBeUndefined();
    expect(readMaterialHasAudio(material('m', { metadata: {} as MaterialItem['metadata'] }))).toBeUndefined();
    expect(readMaterialHasAudio(null)).toBeUndefined();
  });
});

describe('resolveDetachAudioTarget', () => {
  const tracks = [{ items: [videoItem('clip-1')] }];

  it('maps a video item and live video material into the action input', () => {
    const target = resolveDetachAudioTarget(
      tracks,
      [material('mat-1', { metadata: { hasAudio: true } as MaterialItem['metadata'] })],
      'clip-1',
    );
    expect(target).toEqual({ itemId: 'clip-1', material: { type: 'video', hasAudio: true } });
  });

  it('returns null when the material is missing', () => {
    expect(resolveDetachAudioTarget(tracks, [], 'clip-1')).toBeNull();
  });

  it('returns null when the material is an image', () => {
    expect(resolveDetachAudioTarget(tracks, [material('mat-1', { type: 'image' })], 'clip-1')).toBeNull();
  });

  it('returns null for an image-derived video clip', () => {
    const imageClip = [{ items: [videoItem('clip-1', { originalMaterialType: 'image' })] }];
    expect(resolveDetachAudioTarget(imageClip, [material('mat-1')], 'clip-1')).toBeNull();
  });

  it('returns null for a non-video clip', () => {
    const audioClip = [{ items: [videoItem('clip-1', { type: 'audio' })] }];
    expect(resolveDetachAudioTarget(audioClip, [material('mat-1')], 'clip-1')).toBeNull();
  });

  it('returns null when the item is not found', () => {
    expect(resolveDetachAudioTarget(tracks, [material('mat-1')], 'missing')).toBeNull();
  });
});
