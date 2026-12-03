import { describe, expect, it } from 'vitest';
import { ENEMY_SPRITES, enemySprite, PROCEDURAL_ENEMIES, SPRITE_SCALE } from './enemySprites';
import { ENEMIES } from './enemies';

/* 矩阵敌人的不变量。像素画的常见崩坏是"某一行少一个字符"，
   渲染出来就是整行错位 —— 这种 bug 靠肉眼极难发现，必须断言。 */
describe('EnemySprites', () => {
  const kinds = Object.keys(ENEMY_SPRITES);

  it('covers every non-procedural enemy kind', () => {
    for (const kind of Object.keys(ENEMIES)) {
      if (PROCEDURAL_ENEMIES.has(kind)) continue;
      expect(enemySprite(kind) !== null).toBe(true);
    }
    expect(kinds.length).toBeGreaterThanOrEqual(7);
  });

  it('every frame has equal-length rows matching declared w', () => {
    for (const kind of kinds) {
      const s = ENEMY_SPRITES[kind]!;
      for (const frame of s.frames) {
        expect(frame.length).toBe(s.h);
        for (const row of frame) expect(row.length).toBe(s.w);
      }
    }
  });

  it('all frames of a kind share the same size', () => {
    for (const kind of kinds) {
      const s = ENEMY_SPRITES[kind]!;
      const w0 = s.frames[0][0].length;
      const h0 = s.frames[0].length;
      for (const f of s.frames) {
        expect(f.length).toBe(h0);
        expect(f[0].length).toBe(w0);
      }
      expect(s.w).toBe(w0);
      expect(s.h).toBe(h0);
    }
  });

  it('every non-transparent char has a palette colour', () => {
    for (const kind of kinds) {
      const s = ENEMY_SPRITES[kind]!;
      for (const frame of s.frames) {
        for (const row of frame) {
          for (const ch of row) {
            if (ch === '.' || ch === ' ') continue;
            expect(s.palette[ch] !== undefined).toBe(true);
          }
        }
      }
    }
  });

  it('every sprite fits its enemy hitbox at 2x scale', () => {
    for (const kind of kinds) {
      const s = ENEMY_SPRITES[kind]!;
      const def = ENEMIES[kind as keyof typeof ENEMIES];
      if (!def) continue;
      /* 允许最多 1.6 倍溢出，超过就说明 sprite 画太大了 */
      expect(s.w * SPRITE_SCALE).toBeLessThan(def.width * 1.6);
      expect(s.h * SPRITE_SCALE).toBeLessThan(def.height * 1.6);
    }
  });

  it('bosses stay procedural', () => {
    expect(PROCEDURAL_ENEMIES.has('boss')).toBe(true);
    expect(PROCEDURAL_ENEMIES.has('abyss')).toBe(true);
    expect(enemySprite('boss')).toBe(null);
  });
});
