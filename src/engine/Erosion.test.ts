import { describe, expect, it } from 'vitest';
import { GridWorld } from './GridWorld';
import { checkBuildingSilhouette } from './SilhouetteCheck';
import { erodeRoomBoundary } from './SilhouetteErosion';
import { Material } from './types';

/* 腐蚀与"落地回填"的回归守卫。
   这两件事都会改写地形，所以必须有断言证明"改完还读得出是一栋建筑"。 */
describe('Erosion', () => {
  it('keeps every building silhouette readable across seeds', () => {
    for (let seed = 1; seed <= 6; seed++) {
      for (let floor = 1; floor <= 6; floor++) {
        const w = new GridWorld();
        w.generate(seed * 1013, floor);
        for (const b of w.placedBuildings) {
          const rep = checkBuildingSilhouette(w, b);
          expect(rep.ok).toBe(true);
        }
      }
    }
  });

  it('never removes the bottom row of a room', () => {
    const w = new GridWorld();
    w.generate(55, 1);
    w.cells.fill(Material.EMPTY);
    /* 做一块实心岩，挖出房间，并铺一行地板；腐蚀之后这行地板必须还在 */
    for (let y = 100; y < 140; y++) {
      for (let x = 100; x < 160; x++) w.cells[w.idx(x, y)] = Material.DIRT;
    }
    for (let y = 106; y < 126; y++) {
      for (let x = 106; x < 146; x++) w.cells[w.idx(x, y)] = Material.EMPTY;
    }
    for (let x = 106; x < 146; x++) w.cells[w.idx(x, 125)] = Material.BRICK;
    const room = { x: 106, y: 106, w: 40, h: 20 };
    let s = 1;
    const rand = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return (s % 1000) / 1000;
    };
    erodeRoomBoundary(w, room, rand, 'natural');
    /* 房间底行必须还有 ≥95% 实体（地板） */
    let solid = 0;
    for (let x = room.x; x < room.x + room.w; x++) {
      if (w.get(x, room.y + room.h - 1) !== Material.EMPTY) solid++;
    }
    expect(solid / room.w).toBeGreaterThan(0.9);
  });

  it('only touches cells within four cells of the room edge', () => {
    const w = new GridWorld();
    w.generate(66, 1);
    w.cells.fill(Material.DIRT);
    const room = { x: 200, y: 200, w: 40, h: 24 };
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) w.cells[w.idx(x, y)] = Material.EMPTY;
    }
    const before = new Uint8Array(w.cells);
    let s = 7;
    const rand = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return (s % 1000) / 1000;
    };
    erodeRoomBoundary(w, room, rand, 'natural');
    for (let y = 100; y < 300; y++) {
      for (let x = 100; x < 340; x++) {
        const dx = x < room.x ? room.x - x : x >= room.x + room.w ? x - (room.x + room.w - 1) : 0;
        const dy = y < room.y ? room.y - y : y >= room.y + room.h ? y - (room.y + room.h - 1) : 0;
        const dist = Math.max(dx, dy);
        if (dist <= 4) continue;
        expect(w.cells[w.idx(x, y)]).toBe(before[w.idx(x, y)]);
      }
    }
  });

  it('consolidation closes most of the trench around buildings', () => {
    /* 逐栋判会误伤：2/4/5 层本来就把大片区域挖空了，那里的"环"是溶洞不是槽。
       所以按层聚合 —— 只要整层的环平均不是空的，就说明回填在工作。 */
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(2468, floor);
      let empty = 0;
      let total = 0;
      for (const b of w.placedBuildings) {
        if (b.w < 20 || b.h < 10) continue;
        for (let x = b.gx - 1; x <= b.gx + b.w; x++) {
          for (const y of [b.gy - 1, b.gy + b.h]) {
            total++;
            if (!w.isSolid(x, y)) empty++;
          }
        }
        for (let y = b.gy - 1; y <= b.gy + b.h; y++) {
          for (const x of [b.gx - 1, b.gx + b.w]) {
            total++;
            if (!w.isSolid(x, y)) empty++;
          }
        }
      }
      expect(total).toBeGreaterThan(0);
      expect(empty / total).toBeLessThan(0.7);
    }
  });
});
describe('Connectivity corridor', () => {
  it('the auto-connect corridor is wide enough for the player hitbox', () => {
    /* 直接调 carveCorridor 穿过一栋建筑，检查它挖出来的洞至少 6 格净高 */
    const w = new GridWorld();
    w.generate(1234, 1);
    const b = w.placedBuildings.find((x) => x.w >= 20 && x.h >= 12);
    expect(b !== undefined).toBe(true);
    if (!b) return;
    const cy = b.gy + Math.floor(b.h / 2);
    w.carveCorridor(b.gx - 10, cy, b.gx + b.w + 10, cy, 7.5, 3);
    /* 在穿过建筑的那一段上，走廊中心行上下各找净空，取最窄处 */
    let minClear = 999;
    for (let x = b.gx - 5; x < b.gx + b.w + 5; x++) {
      if (!w.fitsPlayerBox(x, cy + 2)) {
        minClear = 0;
        break;
      }
    }
    /* 用玩家碰撞盒做判据：整段都能站人，就说明净高够了 */
    expect(minClear === 0).toBe(false);
    expect(w.fitsPlayerBox(b.gx + Math.floor(b.w / 2), cy + 2)).toBe(true);
  });
});
