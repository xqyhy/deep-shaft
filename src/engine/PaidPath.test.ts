import { describe, expect, it } from 'vitest';
import { populateFloor } from './LevelPopulator';
import { GridWorld } from './GridWorld';
import { checkBuildingSilhouette } from './SilhouetteCheck';

/* 第四版的产品定义：他卖的是【路线】，不是【隧道】。
   所以契约只剩三条，但每一条都必须死守：

     1. 一格地形都不改 —— 前三版全栽在这里（挖地道把宫殿削掉 42%，
        绕开建筑再挖仍然削掉 30%，因为他就站在地标里）；
     2. 路灯必须落在空腔里，而且真的沿着路线铺开；
     3. 报价（plan）与实物（carve）同源，plan 本身是纯函数。 */

function descenderOn(w: GridWorld, floor: number, seed: number) {
  const res = populateFloor(w, floor, seed, { value: 1 });
  return res.props.find((p) => p.kind === 'descender') ?? null;
}

describe('Paid route', () => {
  it('never changes terrain and never damages a building', () => {
    for (const seed of [31415, 2718]) {
      for (let floor = 1; floor <= 6; floor++) {
        const w = new GridWorld();
        w.generate(seed, floor);
        const d = descenderOn(w, floor, seed);
        if (!d) continue;
        const from = w.worldToGrid(d.x, d.y);
        const before = new Uint8Array(w.cells);
        const plan = w.carvePaidPath(from.x, from.y);
        let changed = 0;
        for (let i = 0; i < w.cells.length; i++) if (w.cells[i] !== before[i]) changed++;
        expect(changed).toBe(0);
        if (!plan) continue;
        for (const b of w.placedBuildings) expect(checkBuildingSilhouette(w, b).ok).toBe(true);
      }
    }
  });

  it('lays lamps along the route, all in open cells', () => {
    const w = new GridWorld();
    w.generate(2718, 2);
    const d = descenderOn(w, 2, 2718);
    expect(d !== null).toBe(true);
    if (!d) return;
    const from = w.worldToGrid(d.x, d.y);
    const plan = w.carvePaidPath(from.x, from.y);
    expect(plan !== null).toBe(true);
    if (!plan) return;
    const lamps = w.decor.filter((x) => x.kind === 'path_lamp');
    expect(lamps.length).toBeGreaterThan(3);
    expect(lamps.length).toBe(plan.lamps);
    for (const l of lamps) expect(w.isSolid(l.gx, l.gy)).toBe(false);
    /* 灯要沿路线分布，不是全挤在起点 */
    const xs = lamps.map((l) => l.gx);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(60);
  });

  it('records the route for the radar and keeps it inside the world', () => {
    const w = new GridWorld();
    w.generate(2718, 3);
    const d = descenderOn(w, 3, 2718);
    if (!d) return;
    const from = w.worldToGrid(d.x, d.y);
    const plan = w.carvePaidPath(from.x, from.y);
    if (!plan) return;
    expect(w.paidRoute !== null).toBe(true);
    const route = w.paidRoute!;
    expect(route.length).toBeGreaterThan(1);
    for (const p of route) {
      expect(p.x).toBeGreaterThan(4);
      expect(p.x).toBeLessThan(w.width - 4);
      expect(p.y).toBeGreaterThan(4);
      expect(p.y).toBeLessThan(w.height - 4);
    }
    /* 终点必须是井梯（±4 格） */
    const end = route[route.length - 1];
    expect(Math.abs(end.x - w.portalCell.x) <= 4).toBe(true);
  });

  it('plan is pure and matches the carve', () => {
    const w = new GridWorld();
    w.generate(31415, 1);
    const d = descenderOn(w, 1, 31415);
    if (!d) return;
    const from = w.worldToGrid(d.x, d.y);
    const before = new Uint8Array(w.cells);
    const plan = w.planPaidPath(from.x, from.y);
    let changed = 0;
    for (let i = 0; i < w.cells.length; i++) if (w.cells[i] !== before[i]) changed++;
    expect(changed).toBe(0);
    expect(w.paidRoute).toBe(null);
    if (!plan) return;
    const carved = w.carvePaidPath(from.x, from.y);
    expect(carved !== null).toBe(true);
    if (!carved) return;
    expect(carved.steps).toBe(plan.steps);
    expect(carved.waypoints.length).toBe(plan.waypoints.length);
  });

  it('is offered for most floors, so the feature is not dead weight', () => {
    let offered = 0;
    let total = 0;
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(31415, floor);
      const d = descenderOn(w, floor, 31415);
      if (!d) continue;
      total++;
      const from = w.worldToGrid(d.x, d.y);
      if (w.planPaidPath(from.x, from.y)) offered++;
    }
    expect(total).toBeGreaterThan(0);
    /* 至少一半的层能给出路线 */
    expect(offered / total).toBeGreaterThan(0.5);
  });
});
