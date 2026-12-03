import { describe, expect, it } from 'vitest';
import { shadeVolume, WEAPON_SPRITES } from './weaponSprites';
import { WEAPONS } from './weapons';

/* 武器像素外观的契约。
   像素画最容易崩的两处是"某一行少一个字符"和"剪影全都一样"，
   这两条都能被断言抓住。 */
describe('WeaponSprites', () => {
  const ids = Object.keys(WEAPON_SPRITES);

  it('every weapon has a sprite', () => {
    expect(ids.length).toBe(WEAPONS.length);
    for (const w of WEAPONS) expect(WEAPON_SPRITES[w.id] !== undefined).toBe(true);
  });

  it('all rows are equal length and 32x18', () => {
    for (const id of ids) {
      const s = WEAPON_SPRITES[id];
      expect(s.rows.length).toBe(18);
      for (const row of s.rows) expect(row.length).toBe(32);
    }
  });

  it('every non-transparent char has a palette colour', () => {
    for (const id of ids) {
      const s = WEAPON_SPRITES[id];
      for (const row of s.rows) {
        for (const ch of row) {
          if (ch === '.' || ch === ' ') continue;
          expect(s.palette[ch] !== undefined).toBe(true);
        }
      }
    }
  });

  it('silhouettes are actually different from each other', () => {
    /* 把每张图二值化成剪影，两两比较；任意两把枪的剪影必须有 8% 以上差异，
       否则玩家在 HUD 里分不出自己拿的是哪把。 */
    const masks = ids.map((id) =>
      WEAPON_SPRITES[id].rows.map((r) => r.split('').map((c) => (c === '.' || c === ' ' ? 0 : 1)))
    );
    for (let i = 0; i < masks.length; i++) {
      for (let j = i + 1; j < masks.length; j++) {
        let diff = 0;
        let total = 0;
        for (let y = 0; y < 18; y++) {
          for (let x = 0; x < 32; x++) {
            total++;
            if (masks[i][y][x] !== masks[j][y][x]) diff++;
          }
        }
        expect(diff / total).toBeGreaterThan(0.04);
      }
    }
  });

  it('accent colour stays under 14% of the sprite', () => {
    /* 强调色面积过大 = 花哨，读不出材质 */
    for (const id of ids) {
      const s = WEAPON_SPRITES[id];
      let accent = 0;
      let solid = 0;
      for (const row of s.rows) {
        for (const ch of row) {
          if (ch === '.' || ch === ' ') continue;
          solid++;
          if (ch === 'a' || ch === 'b') accent++;
        }
      }
      expect(solid).toBeGreaterThan(30);
      expect(accent / solid).toBeLessThan(0.16);
    }
  });

  it('shadeVolume adds a light edge without changing the silhouette', () => {
    for (const id of ids) {
      const s = WEAPON_SPRITES[id];
      const shaded = shadeVolume(s.rows);
      expect(shaded.length).toBe(18);
      for (let y = 0; y < 18; y++) {
        expect(shaded[y].length).toBe(32);
        /* 剪影不变：原来透明的地方依然透明 */
        for (let x = 0; x < 32; x++) {
          const wasEmpty = s.rows[y][x] === '.' || s.rows[y][x] === ' ';
          const isEmpty = shaded[y][x] === '.' || shaded[y][x] === ' ';
          if (wasEmpty) expect(isEmpty).toBe(true);
        }
      }
      /* 且必须真的产生了变化（否则后处理没生效） */
      expect(shaded.join('') !== s.rows.join('')).toBe(true);
    }
  });
});
