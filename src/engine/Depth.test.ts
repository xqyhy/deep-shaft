import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../data/enemies';
import { MAP_CONFIG, MAX_FLOORS } from '../engine/types';
import { chestStyleFor, createEnemyEntity, generateSafeRoomOptions, scaleHpByDepth } from '../engine/LevelPopulator';

/* 本轮六项改动的契约。 */
describe('Depth & progression', () => {
  it('MAX_FLOORS comes from MAP_CONFIG (single source)', () => {
    expect(MAX_FLOORS).toBe(MAP_CONFIG.layerCount);
    expect(MAX_FLOORS).toBeGreaterThanOrEqual(1);
  });

  it('every enemy declares a valid depth window', () => {
    for (const e of Object.values(ENEMIES)) {
      expect(e.formTags.length).toBeGreaterThan(0);
      expect(e.minDepth).toBeGreaterThanOrEqual(1);
      expect(e.maxDepth).toBeLessThanOrEqual(MAX_FLOORS);
      expect(e.minDepth).toBeLessThanOrEqual(e.maxDepth);
      expect(e.depthScaleB).toBeGreaterThanOrEqual(1);
    }
  });

  it('bosses do not scale with depth', () => {
    for (const e of Object.values(ENEMIES)) {
      if (!e.isBoss) continue;
      expect(e.depthScaleA).toBe(0);
      expect(scaleHpByDepth(e.maxHp, 6, e.depthScaleA, e.depthScaleB)).toBe(e.maxHp);
    }
  });

  it('HP scales linearly and is clamped by depthScaleB', () => {
    /* base 100, A=0.2 -> 层 1 = 100, 层 3 = 140, 层 6 = 200 */
    expect(scaleHpByDepth(100, 1, 0.2, 5)).toBe(100);
    expect(scaleHpByDepth(100, 3, 0.2, 5)).toBe(140);
    expect(scaleHpByDepth(100, 6, 0.2, 5)).toBe(200);
    /* B=2 时封顶 200，层 10 也不会超过 */
    expect(scaleHpByDepth(100, 10, 0.2, 2)).toBe(200);
    /* A=0 不缩放 */
    expect(scaleHpByDepth(100, 6, 0, 3)).toBe(100);
  });

  it('createEnemyEntity applies depth scaling to hp and maxHp', () => {
    const shallow = createEnemyEntity(1, 'slime', 0, 0, 1);
    const deep = createEnemyEntity(2, 'slime', 0, 0, 6);
    expect(deep.maxHp).toBeGreaterThan(shallow.maxHp);
    expect(deep.hp).toBe(deep.maxHp);
  });

  it('chest style switches at floor 3', () => {
    expect(chestStyleFor(1)).toBe('ruined');
    expect(chestStyleFor(2)).toBe('ruined');
    expect(chestStyleFor(3)).toBe('ornate');
    expect(chestStyleFor(6)).toBe('ornate');
  });

  it('safe room offers a mana crystal as the fourth option', () => {
    const opts = generateSafeRoomOptions(1234, 2, []);
    const mana = opts.filter((o) => o.kind === 'mana');
    expect(mana.length).toBe(1);
    expect(mana[0].id).toBe('opt_mana_upgrade');
    expect(mana[0].subtitle).toContain('+20');
  });

  it('ranged-heavy kinds respect their minDepth', () => {
    /* 炮台声明 minDepth 3，所以 1~2 层的池子里不该出现它 */
    expect(ENEMIES.turret.minDepth).toBeGreaterThanOrEqual(3);
    expect(ENEMIES.burrower.minDepth).toBeGreaterThanOrEqual(4);
    expect(ENEMIES.sentinel.minDepth).toBeGreaterThanOrEqual(4);
    /* 史莱姆是开场怪 */
    expect(ENEMIES.slime.minDepth).toBe(1);
  });
});

import { GridWorld } from '../engine/GridWorld';
import { populateFloor } from '../engine/LevelPopulator';
import { CELL_SIZE } from '../engine/types';

/* 交互点保护区：井梯（传送门）与密室门是每层仅有的两个必经交互点，
   散落道具压上去会把 E 抢走（实测第 2/3/4/5 层都发生过，最近只差 9px）。
   这条测试用真实生成路径跑 6 层 × 3 个种子，断言没有任何实体落在 78px 圈内。 */
describe('Interactive keep-out zones', () => {
  /* 52（井梯判定）+ 44（宝箱判定）= 96，60（密室门）+ 44 = 104，取 108。 */
  const KEEP_OUT = 108;
  const seeds = [1, 777, 20260101];

  for (const floor of [1, 2, 3, 4, 5, 6]) {
    for (const seed of seeds) {
      it(`floor ${floor} seed ${seed}: no prop blocks portal or vault door`, () => {
        const world = new GridWorld();
        world.generate(seed, floor);
        const populated = populateFloor(world, floor, seed, { value: 1 });
        const portal = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
        const vault = world.gridToWorldCenter(world.vaultEntryCell.x, world.vaultEntryCell.y);
        const offenders: string[] = [];
        for (const p of populated.props) {
          const cx = p.x + p.width * 0.5;
          const cy = p.y + p.height * 0.5;
          const dp = Math.hypot(cx - portal.x, cy - portal.y);
          const dv = Math.hypot(cx - vault.x, cy - vault.y);
          if (dp < KEEP_OUT) offenders.push(`${p.kind} portal@${Math.round(dp)}`);
          if (dv < KEEP_OUT) offenders.push(`${p.kind} vault@${Math.round(dv)}`);
        }
        expect(offenders).toEqual([]);
        /* 保护区不能把道具挤没：每层至少要留 12 个可交互物 */
        expect(populated.props.length).toBeGreaterThanOrEqual(12);
        void CELL_SIZE;
      });
    }
  }
});
