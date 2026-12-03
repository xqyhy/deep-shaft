import { describe, expect, it } from 'vitest';
import { HINTS, QUESTS, TRAPS } from './tips';

/* 提示系统的契约：文案必须短、必须可执行、必须不重复。 */
describe('Tips', () => {
  it('every hint is short enough to actually be read', () => {
    const all = [...HINTS, ...TRAPS];
    for (const t of all) {
      expect(t.body.length).toBeLessThanOrEqual(34);
      expect(t.title.length).toBeLessThanOrEqual(14);
    }
  });

  it('hints have unique de-duplication keys', () => {
    const keys = HINTS.map((h) => h.key).filter((k): k is string => !!k);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(HINTS.length);
  });

  it('every trap names a floor, and all six floors are covered', () => {
    const floors = new Set<number>();
    for (const t of TRAPS) {
      expect(t.floors !== undefined).toBe(true);
      for (const f of t.floors!) floors.add(f);
    }
    for (let f = 1; f <= 6; f++) expect(floors.has(f)).toBe(true);
  });

  it('quests are measurable and have a reward', () => {
    expect(QUESTS.length).toBeGreaterThanOrEqual(4);
    for (const q of QUESTS) {
      expect(q.target).toBeGreaterThanOrEqual(1);
      expect(q.title.length).toBeGreaterThan(2);
      expect(q.reward.length).toBeGreaterThan(0);
    }
  });

  it('tip ids are globally unique', () => {
    const ids = [...HINTS, ...TRAPS, ...QUESTS].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every tip has a valid hex colour', () => {
    for (const t of [...HINTS, ...TRAPS]) {
      expect(/^#[0-9a-f]{6}$/i.test(t.color)).toBe(true);
    }
  });
});
