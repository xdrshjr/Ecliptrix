import type { MaterialItem } from '@/types';
import type { TimelineItemData } from '../domain/types';
import type { DetachAudioMaterialInfo } from '../store/actions/detachAudio';

/** Read the live material's audio-stream signal; undefined = never probed. */
export function readMaterialHasAudio(
  material?: MaterialItem | null,
): boolean | undefined {
  const m = material?.metadata as Record<string, unknown> | undefined;
  if (typeof m?.hasAudio === 'boolean') return m.hasAudio;
  if (typeof m?.has_audio === 'boolean') return m.has_audio;
  const raw = m?.storageMetadata as Record<string, unknown> | undefined;
  if (typeof raw?.has_audio === 'boolean') return raw.has_audio;
  return undefined;
}

export interface DetachAudioTarget {
  itemId: string;
  material: DetachAudioMaterialInfo;
}

/**
 * Resolve a clip id to its action input using the live stores:
 * item must be a real video clip (not an image-derived still) and the live
 * material must exist and be a video material. Any miss → null (no action).
 */
export function resolveDetachAudioTarget(
  tracks: ReadonlyArray<{ items: ReadonlyArray<TimelineItemData> }>,
  materials: ReadonlyArray<MaterialItem>,
  itemId: string,
): DetachAudioTarget | null {
  const item = tracks.flatMap(track => track.items)
    .find(candidate => candidate.id === itemId);
  if (
    !item ||
    item.type !== 'video' ||
    item.originalMaterialType === 'image'
  ) {
    return null;
  }
  if (!item.materialId) return null;
  const material = materials.find(
    candidate => candidate.id === item.materialId,
  );
  if (!material || material.type !== 'video') return null;
  return {
    itemId,
    material: { type: 'video', hasAudio: readMaterialHasAudio(material) },
  };
}
