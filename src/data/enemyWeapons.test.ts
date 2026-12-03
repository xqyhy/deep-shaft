import { describe, expect, it } from 'vitest';
import { ENEMIES } from './enemies';

/* "按敌人类型分配带有模组的武器"——这条需求的可检验部分：
   每个会远程攻击的兵种都必须有自己的武器模组，而且模组之间要有区别，
   否则就只是换了个名字，玩家感受不到"这个敌人开的枪不一样"。 */
describe('Enemy weapon mods', () => {
  const ranged = Object.values(ENEMIES).filter((e) => (e.shotElements?.length ?? 0) > 0);

  it('every ranged enemy carries at least one weapon mod', () => {
    expect(ranged.length).toBeGreaterThanOrEqual(4);
    for (const e of ranged) {
      expect(e.weaponMods !== undefined).toBe(true);
      expect((e.weaponMods ?? []).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('mods are mechanically distinct across enemy types', () => {
    const shapes = new Set<string>();
    for (const e of ranged) {
      const m = e.weaponMods![0];
      shapes.add(m.pellets + 'x' + m.spread.toFixed(2) + '/' + m.speedMult.toFixed(2));
    }
    /* 至少三种不同的弹道形态 */
    expect(shapes.size).toBeGreaterThanOrEqual(3);
  });

  it('mod ids are unique and labels non-empty', () => {
    const ids = new Set<string>();
    for (const e of Object.values(ENEMIES)) {
      for (const m of e.weaponMods ?? []) {
        expect(ids.has(m.id)).toBe(false);
        ids.add(m.id);
        expect(m.label.length).toBeGreaterThan(0);
        expect(/^#[0-9a-f]{6}$/i.test(m.color)).toBe(true);
      }
    }
  });

  it('multi-pellet mods split damage so they are not a strict upgrade', () => {
    /* 齐射数越多，单发伤害必须越低；否则 5 连发就是纯加强 */
    for (const e of Object.values(ENEMIES)) {
      const m = e.weaponMods?.[0];
      if (!m) continue;
      if (m.pellets <= 1) continue;
      /* 与 fireEnemyWeapon 的分摊公式保持一致 */
      const perShot = Math.round(e.damage / Math.max(1, m.pellets * 0.75));
      expect(perShot).toBeLessThan(e.damage);
    }
  });
});
