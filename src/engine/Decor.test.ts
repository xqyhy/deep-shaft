import { describe, expect, it } from 'vitest';
import {
  DECOR_KINDS,
  DECOR_PALETTE,
  DECOR_SPRITES,
  decorCharAt,
  decorSize,
  LIGHT_DECOR,
} from './Decor';
import { GridWorld } from './GridWorld';

/* 装饰层的不变量 —— 这些断言守住的是"装饰永远不挡路"这条契约。 */
describe('Decor', () => {
  it('every sprite matrix has equal-length rows', () => {
    for (const kind of DECOR_KINDS) {
      const rows = DECOR_SPRITES[kind];
      expect(rows.length).toBeGreaterThan(2);
      const w = rows[0].length;
      for (const row of rows) expect(row.length).toBe(w);
    }
  });

  it('every non-dot char maps to a colour', () => {
    for (const kind of DECOR_KINDS) {
      const size = decorSize(kind);
      for (let r = 0; r < size.h; r++) {
        for (let c = 0; c < size.w; c++) {
          const ch = decorCharAt(kind, r, c);
          if (ch === null) continue;
          expect(DECOR_PALETTE[ch] !== undefined).toBe(true);
        }
      }
    }
  });

  it('light decor is a subset of all kinds', () => {
    for (const k of LIGHT_DECOR) expect(DECOR_KINDS.includes(k)).toBe(true);
  });

  it('decor never occupies a solid cell', () => {
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(4242, floor);
      for (const d of w.decor) {
        const size = decorSize(d.kind);
        for (let r = 0; r < size.h; r++) {
          for (let c = 0; c < size.w; c++) {
            if (!decorCharAt(d.kind, r, c)) continue;
            expect(w.isSolid(d.gx + c, d.gy + r)).toBe(false);
          }
        }
      }
    }
  });

  it('decor list is identical for the same seed', () => {
    const a = new GridWorld();
    a.generate(777, 3);
    const b = new GridWorld();
    b.generate(777, 3);
    expect(a.decor.length).toBe(b.decor.length);
    expect(JSON.stringify(a.decor)).toBe(JSON.stringify(b.decor));
  });

  it('every building gets decor but stays under the cap', () => {
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(31337, floor);
      expect(w.placedBuildings.length).toBeGreaterThan(0);
      for (const b of w.placedBuildings) {
        const mine = w.decor.filter((d) => d.buildingId === b.id && d.gx >= b.gx && d.gx <= b.gx + b.w);
        expect(mine.length).toBeLessThan(27);
        if (b.w >= 20 && b.h >= 10) expect(mine.length).toBeGreaterThan(0);
      }
    }
  });

  it('no decor sits on a gate', () => {
    const w = new GridWorld();
    w.generate(9001, 1);
    for (const d of w.decor) {
      for (const g of w.gates) {
        const inside =
          d.gx >= g.gx - 2 && d.gx <= g.gx + g.w + 2 && d.gy >= g.gy - 2 && d.gy <= g.gy + g.h + 2;
        expect(inside).toBe(false);
      }
    }
  });
});
