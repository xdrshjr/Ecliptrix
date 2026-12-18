import { describe, expect, it } from 'vitest';
import { EFFECT_CATALOG, createEffectDocument } from '../catalog';
import { translations } from '@/lib/i18n';
import { validateEffectDocument } from '../validation';
import { getMotionProgress } from '../compositions/layout';

describe('内置特效目录', () => {
  it('最慢节奏的完整内容仍停留至少半个片段', () => {
    for (const frames of [15, 150, 1800]) {
      const readable = Array.from({ length: frames }, (_, frame) =>
        getMotionProgress({ frame, durationFrames: frames, speed: 0.5 }))
        .filter(timing => timing.enter === 1 && timing.exit === 1);
      expect(readable.length).toBeGreaterThanOrEqual(Math.floor(frames / 2));
    }
  });
  it('提供十二个库和二十四个可验证的默认模板', () => {
    expect(EFFECT_CATALOG.libraries).toHaveLength(12);
    expect(EFFECT_CATALOG.templates).toHaveLength(24);
    const ids = EFFECT_CATALOG.templates.map(template => template.id);
    expect(new Set(ids).size).toBe(24);
    for (const library of EFFECT_CATALOG.libraries) {
      expect(EFFECT_CATALOG.templates.filter(template =>
        template.libraryId === library.id)).toHaveLength(2);
    }
    for (const id of ids) {
      expect(validateEffectDocument(createEffectDocument(id)).templateId)
        .toBe(id);
    }
  });

  it('每个模板与库都带中英文显示名，且与 i18n 文案逐字一致', () => {
    const en = (translations.en as unknown as {
      effects: { libraries: Record<string, string>;
        templates: Record<string, string> } }).effects;
    const zh = (translations['zh-CN'] as unknown as {
      effects: { libraries: Record<string, string>;
        templates: Record<string, string> } }).effects;
    for (const template of EFFECT_CATALOG.templates) {
      const names = (template as unknown as {
        displayNames?: Record<string, string> }).displayNames ?? {};
      expect(names.en, `${template.id} en`).toBe(en.templates[template.id]);
      expect(names['zh-CN'], `${template.id} zh-CN`)
        .toBe(zh.templates[template.id]);
      expect(names.en.length).toBeGreaterThan(0);
      expect(names['zh-CN'].length).toBeGreaterThan(0);
      expect(names.en).not.toBe(names['zh-CN']);
    }
    for (const library of EFFECT_CATALOG.libraries) {
      const names = (library as unknown as {
        displayNames?: Record<string, string> }).displayNames ?? {};
      expect(names.en, `${library.id} en`).toBe(en.libraries[library.id]);
      expect(names['zh-CN'], `${library.id} zh-CN`)
        .toBe(zh.libraries[library.id]);
      expect(names.en.length).toBeGreaterThan(0);
      expect(names['zh-CN'].length).toBeGreaterThan(0);
    }
    expect(new Set(Object.keys(en.templates)).size)
      .toBe(EFFECT_CATALOG.templates.length);
    expect(new Set(Object.keys(zh.templates)).size)
      .toBe(EFFECT_CATALOG.templates.length);
    expect(new Set(Object.keys(en.libraries)).size)
      .toBe(EFFECT_CATALOG.libraries.length);
    expect(new Set(Object.keys(zh.libraries)).size)
      .toBe(EFFECT_CATALOG.libraries.length);
  });
});
