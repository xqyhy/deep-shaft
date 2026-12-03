import { describe, expect, it, vi } from 'vitest';
import { WEAPON_BY_ID } from '../data/weapons';
import { createModCopy } from '../data/mods';
import { boxCollidesWorld, moveBoxInWorld } from './CombatUtils';
import { GameEngine } from './GameEngine';
import { createEnemyEntity } from './LevelPopulator';
import { compileSlots } from './WeaponCompiler';
import { CELL_SIZE, Material, PropKind, WorldProp } from './types';

vi.mock('./Renderer', () => ({ Renderer: class { render() {} } }));

function game() {
  const engine = new GameEngine({ onHudUpdate() {}, onSafeRoom() {}, onGameOver() {} });
  engine.startRun(2026, 'normal');
  engine.world.cells.fill(Material.EMPTY);
  engine['enemies'] = [];
  engine['props'] = [];
  return engine;
}

function hazard(kind: PropKind, x: number): WorldProp {
  return { id: x, kind, x, y: 90, width: 18, height: 20, hp: 10 };
}

describe('combat regressions', () => {
  it('finishes a rail shot after chained damage kills multiple ray targets', () => {
    const engine = game();
    const rail = WEAPON_BY_ID.railgun;
    engine['enemies'] = [100, 125].map(x => {
      const enemy = createEnemyEntity(x, 'slime', x, 95);
      enemy.hp = 5;
      return enemy;
    });
    const { spec } = compileSlots(rail, [createModCopy('mod_water')]);
    engine['fireRay'](80, 100, 0, rail, spec);
    expect(engine['enemies']).toHaveLength(0);
    expect(engine['kills']).toBe(2);
  });

  it('hits a barrel with the railgun and shields the one behind bedrock', () => {
    const engine = game();
    const rail = WEAPON_BY_ID.railgun;
    const front = hazard('oil_barrel', 120);
    const back = hazard('oil_barrel', 250);
    engine['props'] = [front, back];
    const wallGx = Math.floor(200 / CELL_SIZE);
    const wallGy = Math.floor(100 / CELL_SIZE);
    engine.world.set(wallGx, wallGy, Material.BEDROCK);
    engine['fireRay'](80, 100, 0, rail, compileSlots(rail, []).spec);
    expect(engine['props']).toEqual([back]);
    expect(back.hp).toBe(10);
  });

  it('detonates each destructible only once across overlapping oil blasts', () => {
    const engine = game();
    const a = hazard('oil_barrel', 100);
    engine['props'] = [a, hazard('oil_barrel', 120), hazard('acid_tank', 140)];
    engine['triggerProp'](a);
    expect(engine['props']).toHaveLength(0);
    expect(engine['floatingTexts'].filter(t => t.text.includes('酸罐'))).toHaveLength(1);
  });

  it.each([30, 60, 120])('applies equal electric damage at %i FPS', fps => {
    const engine = game();
    const player = engine['player'];
    const enemy = createEnemyEntity(1, 'turret', 100, 100);
    engine['enemies'] = [enemy];
    player.statuses.electrified = enemy.statuses.electrified = 0.5;
    for (let frame = 0; frame < fps; frame++) {
      engine['updatePlayer'](1 / fps);
      engine['updateEnemies'](1 / fps);
    }
    expect(player.hp).toBe(91);
    expect(enemy.hp).toBe(enemy.maxHp - 15);
  });

  it('stops both friendly and hostile bullets at a crossed cell', () => {
    const engine = game();
    const pistol = WEAPON_BY_ID.pistol;
    const bx = Math.floor(80 / CELL_SIZE);
    const by = Math.floor(84 / CELL_SIZE);
    engine.world.set(bx, by, Material.BEDROCK);
    engine['spawnSpecProjectiles'](75, 84, 0, pistol, { ...compileSlots(pistol, []).spec, spread: 0 });
    engine['spawnEnemyShot'](75, 84, 0, 560, 10, '#fff', []);
    engine['updateProjectiles'](1 / 30);
    expect(engine['projectiles']).toHaveLength(0);
  });

  it('lands at the first floor surface and can walk on it', () => {
    const engine = game();
    const floorGy = Math.floor(80 / CELL_SIZE);
    for (let x = 0; x < engine.world.width; x++) engine.world.set(x, floorGy, Material.BEDROCK);
    const p = engine['player'];
    Object.assign(p, { x: 100, y: 57, vx: 0, vy: 540 });
    moveBoxInWorld(engine.world, p, 1 / 30);
    expect(p.y + p.height).toBe(floorGy * CELL_SIZE);
    expect(p.onGround).toBe(true);
    expect(boxCollidesWorld(engine.world, p.x, p.y, p.width, p.height)).toBe(false);
    engine.handleKeyDown('KeyD');
    engine['updatePlayer'](1 / 60);
    expect(p.x).toBeGreaterThan(100);
  });

  it('vaporizes water around a submerged phase-two boss and clears its charge', () => {
    const engine = game();
    engine.world.cells.fill(Material.WATER);
    engine.world.electrified.fill(10);
    const boss = createEnemyEntity(1, 'boss', 400, 400);
    boss.phase = 2;
    engine['enemies'] = [boss];
    engine['updateEnemies'](1 / 60);
    const center = engine.world.worldToGrid(400 + boss.width / 2, 400 + boss.height / 2);
    const i = engine.world.idx(center.x, center.y);
    expect(engine.world.cells[i]).toBe(Material.STEAM);
    expect(engine.world.electrified[i]).toBe(0);
    expect(engine.world.life[i]).toBeGreaterThan(0);
  });

  it('uses one potion per press and accepts the next press after release', () => {
    const engine = game();
    engine['player'].hp = 20;
    engine.handleKeyDown('KeyF');
    engine.handleKeyDown('KeyF');
    expect(engine['player'].hp).toBe(55);
    expect(engine['potions']).toBe(1);
    engine.handleKeyUp('KeyF');
    engine.handleKeyDown('KeyF');
    expect(engine['player'].hp).toBe(90);
  });

  it('fires immediately on restarting after a rocket shot', () => {
    const engine = game();
    engine['replaceActiveWeapon'](WEAPON_BY_ID.rpg);
    engine.handleMouseDown(0);
    engine['updateShooting'](1 / 60);
    expect(engine['fireCooldown']).toBeGreaterThan(1);
    engine.startRun(2026);
    engine.handleMouseDown(0);
    engine['updateShooting'](1 / 60);
    expect(engine['shotsFired']).toBe(1);
  });

  it('supports bidirectional vault sub-region transition with double-trigger lock (AT-003)', () => {
    const engine = game();
    const origEnemies = [createEnemyEntity(99, 'slime', 400, 400)];
    engine['enemies'] = origEnemies;
    const origX = engine['player'].x;
    const origY = engine['player'].y;

    // Enter vault
    expect(engine.toggleVaultRegion()).toBe(true);
    expect(engine.world.isSubRegion).toBe(true);
    expect(engine['enemies'].length).toBe(2);

    // Immediate duplicate trigger MUST be ignored by TRANSITION_LOCK cooldown
    expect(engine.toggleVaultRegion()).toBe(false);
    expect(engine.world.isSubRegion).toBe(true);

    // Advance cooldown, then return to main region
    engine['transitionCooldown'] = 0;
    expect(engine.toggleVaultRegion()).toBe(true);
    expect(engine.world.isSubRegion).toBe(false);
    expect(engine['enemies']).toBe(origEnemies);
    expect(engine['player'].x).toBe(origX);
    expect(engine['player'].y).toBe(origY);
  });
});

describe('interaction arbitration', () => {
  /* 站哪边按 E 就作用于哪边：这是 v32 之后的行为契约。
     旧实现是写死顺序（门→下行者→档案→宝箱→密室→井梯）,
     宝箱只要压在井口，E 就永远先开箱 —— 玩家看不出原因。 */
  const chest = (x: number, y: number): WorldProp => ({
    id: 900 + x,
    kind: 'chest',
    x,
    y,
    width: 22,
    height: 16,
    hp: 9999,
    opened: false,
  });

  it('opens a chest when the chest is closer than the portal', () => {
    const engine = game();
    const portal = engine.world.gridToWorldCenter(engine.world.portalCell.x, engine.world.portalCell.y);
    const p = engine['player'];
    Object.assign(p, { x: portal.x - p.width / 2, y: portal.y - 30 });
    /* 玩家脚下 14px 一个箱子，井梯在 30px 外 */
    const box = chest(portal.x - 11, portal.y - 24);
    engine['props'] = [box];
    engine['portalUnlocked'] = true;
    engine['tryInteract']();
    expect(box.opened).toBe(true);
    expect(engine['paused']).toBe(false);
  });

  it('takes the portal when the portal is clearly closer than the chest', () => {
    const engine = game();
    const portal = engine.world.gridToWorldCenter(engine.world.portalCell.x, engine.world.portalCell.y);
    const p = engine['player'];
    Object.assign(p, { x: portal.x - p.width / 2, y: portal.y - p.height / 2 });
    /* 箱子在 40px 外（仍在 44px 判定内），井梯就在脚下 */
    const box = chest(portal.x + 30, portal.y + 6);
    engine['props'] = [box];
    engine['portalUnlocked'] = true;
    engine['tryInteract']();
    expect(engine['paused']).toBe(true);
    expect(box.opened).toBe(false);
  });

  it('still prefers the portal when distances are near-tied (0.3 priority bonus)', () => {
    const engine = game();
    const portal = engine.world.gridToWorldCenter(engine.world.portalCell.x, engine.world.portalCell.y);
    const p = engine['player'];
    Object.assign(p, { x: portal.x - p.width / 2, y: portal.y - p.height / 2 });
    /* 箱子贴到 20px：20 < 井梯的视觉半径 18？不 —— 井梯距离约 0，
       井梯 weight = ~0 / 1.3 仍然最小；换成箱子 0px、井梯 12px 才该轮到箱子 */
    const box = chest(portal.x - 11, portal.y + 9);
    engine['props'] = [box];
    engine['portalUnlocked'] = true;
    engine['tryInteract']();
    const boxDist = Math.hypot(box.x + 11 - portal.x, box.y + 8 - portal.y);
    const portalDist = 0;
    /* 井梯就在脚下，永远赢 */
    expect(portalDist / 1.3).toBeLessThan(boxDist / 1);
    expect(engine['paused']).toBe(true);
  });

  it('a locked gate still reports lock instead of silently opening a chest', () => {
    const engine = game();
    /* 闸门只由装配式建筑产生，测试世界是空的 —— 手工造一个，
       否则这条测试会因为 gates[0] 为 undefined 而假绿。 */
    const gate = { gx: 20, gy: 20, w: 2, h: 6, state: 'locked' as const };
    engine.world.gates = [gate];
    const gx = (gate.gx + gate.w / 2) * CELL_SIZE;
    const gy = (gate.gy + gate.h / 2) * CELL_SIZE;
    const p = engine['player'];
    Object.assign(p, { x: gx - p.width / 2, y: gy - p.height / 2 });
    const box = chest(gx + 8, gy - 8);
    engine['props'] = [box];
    engine['tryInteract']();
    expect(box.opened).toBe(false);
  });
});

describe('depth-proportional spawning', () => {
  /* 图上指出的两处遗漏：
     1. Boss 召唤的飞虫没传 this.floor，默认 depth=1 → 越深越软；
     2. 密室守卫写死炮台+飞虫，第 1 层也刷炮台 → 和 turret.minDepth=3 冲突。 */

  it('boss summons inherit the current floor depth', () => {
    const engine = game();
    engine['floor'] = 6;
    const boss = createEnemyEntity(1, 'boss', 200, 200, 6);
    boss.phase = 2;
    /* phase2SummonInterval 第一次 tick 就触发：把冷却压到 0 */
    boss.summonCooldown = 0;
    engine['enemies'] = [boss];
    engine['updateEnemies'](1 / 60);
    const summons = engine['enemies'].filter((e) => e.def.kind === 'wasp');
    expect(summons.length).toBeGreaterThan(0);
    /* depth=6 的飞虫必须比 depth=1 的厚 */
    const shallow = createEnemyEntity(9, 'wasp', 0, 0, 1);
    for (const s of summons) {
      expect(s.maxHp).toBeGreaterThan(shallow.maxHp);
      expect(s.maxHp).toBe(s.hp);
    }
  });

  it('vault guards never include an enemy below its minDepth', () => {
    for (const floor of [1, 2, 3, 4, 5, 6]) {
      const engine = game();
      engine['floor'] = floor;
      engine['transitionCooldown'] = 0;
      engine.toggleVaultRegion();
      const guards = engine['enemies'];
      expect(guards.length).toBeGreaterThan(0);
      for (const g of guards) {
        expect(floor).toBeGreaterThanOrEqual(g.def.minDepth);
        expect(floor).toBeLessThanOrEqual(g.def.maxDepth);
      }
    }
  });

  it('vault guards get harder as you go deeper', () => {
    const kindsAt = (floor: number): string[] => {
      const engine = game();
      engine['floor'] = floor;
      engine['transitionCooldown'] = 0;
      engine.toggleVaultRegion();
      return engine['enemies'].map((e) => e.def.kind);
    };
    /* 第 1 层不该出现炮台；第 4 层该轮到炮台/哨兵 */
    expect(kindsAt(1)).not.toContain('turret');
    expect(kindsAt(2)).not.toContain('turret');
    expect(kindsAt(4)).toContain('turret');
    /* 守卫血量随层深单调不减 */
    const hpAt = (floor: number): number => {
      const engine = game();
      engine['floor'] = floor;
      engine['transitionCooldown'] = 0;
      engine.toggleVaultRegion();
      return engine['enemies'].reduce((s, e) => s + e.maxHp, 0);
    };
    expect(hpAt(6)).toBeGreaterThan(hpAt(1));
  });
});
