/**
 * @vitest-environment node
 *
 * audit-261202-time-dialect-closure §6.2 T-FE-20 — D-7's guard.
 *
 * `segmentLinks.readIsoTime` decides whether a freshly generated voice-over is
 * NEWER than the one the user last applied. It used to be
 * `value ? Date.parse(value) : NaN`, so an offset-less `appliedVoiceAt` (the
 * backend wrote those before RH-1) was read as LOCAL time and the comparison
 * shifted by a whole timezone — either hiding a genuinely newer voice or
 * offering one that is not newer (audit #2).
 *
 * `readIsoTime` is module-private, so these cases pin it through the only
 * behaviour that consumes it: `deriveSegmentStatus().candidate`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { MaterialItem, ScriptSegment } from '@/types';
import { segmentTextHash } from '../../aiMix/segmentTextHash';
import { deriveSegmentStatus, type LinkableItem, type LinkableTrack } from '../segmentLinks';

const segment: ScriptSegment = {
  id: 'seg-2',
  title: '活泼天性',
  sentences: [{ id: 's1', text: '它总是精力充沛。' }],
};

const hash = segmentTextHash(segment);

function voice(id: string, assignedAt: number): MaterialItem {
  return {
    id, name: id, type: 'audio', format: 'mp3', size: 1, url: `/f/${id}`,
    createdAt: new Date(0), duration: 4,
    metadata: { segment_id: 'seg-2', segment_assigned_at: assignedAt, segment_text_hash: hash },
  };
}

function track(id: string, type: string, items: LinkableItem[]): LinkableTrack {
  return { id, type, items };
}

const appliedOld = track('audio-track-1', 'audio', [
  { id: 'a', type: 'audio', startTime: 0, duration: 3, materialId: 'old' },
]);

/**
 * A voice generated strictly between the two readings of the SAME offset-less
 * wall clock (`…T02:16:54`): later than the UTC+8 reading, earlier than the UTC
 * one. Which side it lands on therefore reveals how the value was parsed.
 */
const BETWEEN_THE_TWO_READINGS = Date.parse('2026-12-03T02:16:54+08:00') + 3_600_000;

function candidateFor(appliedVoiceAt: string): string | null {
  const status = deriveSegmentStatus({
    segment: { ...segment, appliedVoiceMaterialId: 'old', appliedVoiceAt },
    materials: [voice('old', 1), voice('new', BETWEEN_THE_TWO_READINGS)],
    tracks: [appliedOld],
    isConverting: false,
  });
  return status.candidate?.materialId ?? null;
}

describe('segmentLinks reads applied times as UTC (T-FE-20)', () => {
  it('treats an offset-less applied time exactly like the same instant with Z', () => {
    // Both must suppress the candidate: the newer voice (BETWEEN) is earlier
    // than the applied instant. Reading the offset-less form as LOCAL would
    // have offered it instead, so this asserts one epoch, not two.
    expect(candidateFor('2026-12-03T02:16:54')).toBe(candidateFor('2026-12-03T02:16:54Z'));
    expect(candidateFor('2026-12-03T02:16:54')).toBeNull();
  });

  it('still offers a voice generated after the applied instant', () => {
    // Applied strictly BEFORE the newer voice → the candidate must surface
    // (the mirror case of the suppression asserted above).
    const earlier = new Date(BETWEEN_THE_TWO_READINGS - 3_600_000).toISOString();
    expect(candidateFor(earlier)).toBe('new');
  });

  it('treats a missing or unparseable applied time as -Infinity (offer everything)', () => {
    // -Infinity means "nothing was applied yet", so the newest voice is offered
    // rather than being hidden by a NaN comparison.
    expect(candidateFor('')).toBe('new');
    expect(candidateFor('not-a-time')).toBe('new');
  });

  it('has no bare Date.parse left in the derivation', () => {
    const source = readFileSync('src/components/video/lib/segments/segmentLinks.ts', 'utf8');
    expect(source).not.toMatch(/Date\.parse\(/);
    expect(source).toContain('parseApiTimestamp(');
  });
});
