import { describe, expect, it } from 'vitest';
import { DECOR_KINDS } from '../engine/Decor';
import { MODULES } from './modules';
import { FLOOR_STYLE, floorStyle } from './floorStyle';

describe('FloorStyle', () => {
  it('covers all six floors', () => {
    for (let f = 1; f <= 6; f++) {
      expect(FLOOR_STYLE[f] !== undefined).toBe(true);
      expect(FLOOR_STYLE[f].floor).toBe(f);
    }
  });

  it('only references modules that exist', () => {
    for (let f = 1; f <= 6; f++) {
      const m = floorStyle(f).modules;
      for (const id of [...m.pillar, ...m.arch, ...m.beam, ...(m.plinth ?? [])]) {
        expect(MODULES[id] !== undefined).toBe(true);
      }
    }
  });

  it('only references decor kinds that exist', () => {
    for (let f = 1; f <= 6; f++) {
      for (const k of floorStyle(f).decor.kinds) expect(DECOR_KINDS.includes(k)).toBe(true);
    }
  });

  it('adjacent floors never share a surface family', () => {
    for (let f = 1; f < 6; f++) {
      expect(floorStyle(f).surface !== floorStyle(f + 1).surface).toBe(true);
    }
  });

  it('lamp colours are valid hex and density is sane', () => {
    for (let f = 1; f <= 6; f++) {
      const st = floorStyle(f);
      expect(/^#[0-9a-f]{6}$/i.test(st.ambient.lamp)).toBe(true);
      expect(st.decor.density).toBeGreaterThan(0.1);
      expect(st.decor.density).toBeLessThan(0.6);
      expect(st.decor.tint).toBeGreaterThanOrEqual(0);
      expect(st.decor.tint).toBeLessThanOrEqual(1);
    }
  });
});
