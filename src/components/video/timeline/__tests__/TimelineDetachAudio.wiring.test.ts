/**
 * @vitest-environment node
 *
 * Source-level wiring for 音画分离 (timeline-detach-audio-entry):
 * TrackContainer/TimelinePanel forward onDetachAudio, handleDetachAudio sits
 * after handleAddTransition (R-06), and every failure reason has visible feedback.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const trackSrc = readFileSync(resolve(__dirname, '..', 'Track.tsx'), 'utf-8');
const containerSrc = readFileSync(resolve(__dirname, '..', 'TrackContainer.tsx'), 'utf-8');
const panelSrc = readFileSync(resolve(__dirname, '..', 'TimelinePanel.tsx'), 'utf-8');

describe('onDetachAudio wiring (source-level)', () => {
  it('Track declares and renders onDetachAudio', () => {
    expect(trackSrc).toContain('onDetachAudio?: (itemId: string) => void;');
    expect(trackSrc).toContain('onDetachAudio={onDetachAudio}');
  });

  it('TrackContainer declares and forwards onDetachAudio to Track', () => {
    expect(containerSrc).toContain('onDetachAudio?: (itemId: string) => void;');
    expect(containerSrc).toContain('onDetachAudio={onDetachAudio}');
  });

  it('TimelinePanel wires handleDetachAudio after handleAddTransition', () => {
    expect(panelSrc).toContain('const handleDetachAudio = useCallback(');
    expect(panelSrc).toContain('resolveDetachAudioTarget(');
    expect(panelSrc).toContain('detachAudioAction(');
    expect(panelSrc).not.toContain('toDetachAudioMaterialInfo');
    expect(panelSrc).toContain('onDetachAudio={handleDetachAudio}');
    expect(panelSrc.indexOf('const handleDetachAudio')).toBeGreaterThan(
      panelSrc.indexOf('const handleAddTransition'),
    );
    const effectToTransition = panelSrc.slice(
      panelSrc.indexOf('const handleAddEffect ='),
      panelSrc.indexOf('const handleAddTransition'),
    );
    expect(effectToTransition).not.toContain('handleDetachAudio');
  });

  it('handleDetachAudio reports every failure reason visibly', () => {
    const body = panelSrc.slice(panelSrc.indexOf('const handleDetachAudio'));
    expect(body).toContain('detachAudioNoAudio');
    expect(body).toContain('detachAudioUnavailable');
    expect(body).toContain('editLockedByAgent');
    expect(body).toContain('trackLocked');
  });
});
