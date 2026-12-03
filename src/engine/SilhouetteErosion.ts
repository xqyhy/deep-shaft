import { Material } from './types';

/* ===========================================================================
   剪影腐蚀 · SILHOUETTE EROSION
   ---------------------------------------------------------------------------
   问题：buildRoom() 挖的是一个严格矩形，配同样的柱梁，所以每栋建筑读起来
   都是"一个方盒子"。Noita 的建筑轮廓是不规则的 —— 顶板垂着钟乳，地板堆着
   碎石，外壁一圈是塌落的岩块。

   这里的做法刻意保守，保证不会破坏 SilhouetteCheck 的六条几何断言：

     1. 减法只发生在房间矩形【外侧第 3~4 格】的环上 ——
        墙是 2 格厚（x-1, x-2），所以不动墙本身，房间永远封闭；
     2. 房间内部只做【加法】：顶板垂钟乳、地板堆碎石；
     3. 底部 1 行与 BEDROCK 一律跳过；
     4. 门 / 闸门 ±3 格不动，避免把门洞打歪。

   于是"轮廓变毛"和"结构仍然可读"这两件事不再冲突。
   =========================================================================== */

export type ErosionProfile = 'worked' | 'ruined' | 'natural';

export interface ErosionRoom {
  x: number;
  y: number;
  w: number;
  h: number;
}

/* 只需要这几个方法，不 import GridWorld —— 避免 GridWorld ⇄ Erosion 循环依赖 */
export interface ErosionSurface {
  readonly width: number;
  readonly height: number;
  get(gx: number, gy: number): Material;
  set(gx: number, gy: number, mat: Material, life?: number): void;
}

interface ProfileParams {
  /* 外环实心格被敲掉的概率 */
  remove: number;
  /* 外环空格被补一块岩的概率 */
  add: number;
  /* 每 40 列最多几根钟乳石 */
  stalactites: number;
  /* 每 40 列最多几堆碎石 */
  rubble: number;
  /* 钟乳石最长几格 */
  maxDrip: number;
}

const PARAMS: Record<ErosionProfile, ProfileParams> = {
  /* 人工修过的结构：轮廓整齐，只有地上一层落石 */
  worked: { remove: 0, add: 0, stalactites: 0, rubble: 2, maxDrip: 0 },
  /* 半塌：外壁掉块、顶板滴水、地上有碎石 */
  ruined: { remove: 0.14, add: 0.1, stalactites: 4, rubble: 4, maxDrip: 5 },
  /* 天然溶洞：轮廓最毛 */
  natural: { remove: 0.2, add: 0.14, stalactites: 5, rubble: 3, maxDrip: 6 },
};

/* 局部地层材质：取该列最近的非空实体，保证补出来的岩和周围是同一层 */
function localRock(surface: ErosionSurface, gx: number, gy: number, maxScan = 14): Material {
  for (let d = 1; d <= maxScan; d++) {
    const up = surface.get(gx, gy - d);
    if (up === Material.DIRT || up === Material.RUIN_STONE || up === Material.BRICK) return up;
    const down = surface.get(gx, gy + d);
    if (down === Material.DIRT || down === Material.RUIN_STONE || down === Material.BRICK) return down;
  }
  return Material.DIRT;
}

function inBounds(surface: ErosionSurface, gx: number, gy: number): boolean {
  return gx >= 5 && gx < surface.width - 5 && gy >= 5 && gy < surface.height - 5;
}

export interface ErosionResult {
  removed: number;
  added: number;
}

export function erodeRoomBoundary(
  surface: ErosionSurface,
  room: ErosionRoom,
  rand: () => number,
  profile: ErosionProfile,
  blocked?: (gx: number, gy: number) => boolean
): ErosionResult {
  const p = PARAMS[profile];
  const result: ErosionResult = { removed: 0, added: 0 };
  const { x, y, w, h } = room;
  if (w < 8 || h < 8) return result;

  /* ── 1. 外环：距离 3~4 的环带，只碰实体（不碰 BEDROCK），允许补岩 ── */
  if (p.remove > 0 || p.add > 0) {
    for (let gy = y - 4; gy <= y + h + 4; gy++) {
      for (let gx = x - 4; gx <= x + w + 4; gx++) {
        if (!inBounds(surface, gx, gy)) continue;
        /* 到矩形边界的有符号距离：负=在外，0..w-1=在内 */
        const dx = gx < x ? x - gx : gx >= x + w ? gx - (x + w - 1) : 0;
        const dy = gy < y ? y - gy : gy >= y + h ? gy - (y + h - 1) : 0;
        const dist = Math.max(dx, dy);
        if (dist < 3 || dist > 4) continue;
        if (blocked?.(gx, gy)) continue;

        const cur = surface.get(gx, gy);
        if (cur === Material.BEDROCK) continue;
        const solid = cur !== Material.EMPTY;

        if (solid) {
          if (rand() < p.remove) {
            surface.set(gx, gy, Material.EMPTY);
            result.removed++;
          }
        } else if (rand() < p.add) {
          /* 只在"本来就被岩体包着"的位置补岩：8 邻里至少 5 个实体。
             否则会在天然通道里长出石块，把 spawn→portal 的连通性堵死，
             进而触发 carveCorridor 横穿建筑 —— 那是浓度更高的灾难。 */
          let solidN = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              if (ox === 0 && oy === 0) continue;
              if (surface.get(gx + ox, gy + oy) !== Material.EMPTY) solidN++;
            }
          }
          if (solidN < 5) continue;
          surface.set(gx, gy, localRock(surface, gx, gy));
          result.added++;
        }
      }
    }
  }

  /* ── 2. 内部加法：顶板垂钟乳 ────────────────────────────────
     从顶板往下长，长度 2..maxDrip；只填空地，不覆盖已有实体。 */
  const columns = Math.max(1, Math.ceil(w / 40));
  for (let i = 0; i < p.stalactites * columns; i++) {
    const gx = x + 2 + Math.floor(rand() * Math.max(1, w - 4));
    /* 找这一列的天花板：从顶部往下第一个实体 */
    let top = -1;
    for (let gy = y; gy < y + Math.floor(h / 2); gy++) {
      if (surface.get(gx, gy) !== Material.EMPTY) {
        top = gy;
        break;
      }
    }
    if (top < 0) continue;
    const drip = 2 + Math.floor(rand() * Math.max(1, p.maxDrip - 1));
    for (let d = 1; d <= drip; d++) {
      const gy = top + d;
      if (gy >= y + h - 4) break;
      if (surface.get(gx, gy) !== Material.EMPTY) break;
      if (blocked?.(gx, gy)) break;
      surface.set(gx, gy, localRock(surface, gx, gy));
      result.added++;
    }
  }

  /* ── 3. 内部加法：地板堆碎石 ────────────────────────────────
     落在地板上，1~2 格高，横向 1~3 格，不封住通行高度。 */
  for (let i = 0; i < p.rubble * columns; i++) {
    const gx = x + 2 + Math.floor(rand() * Math.max(1, w - 4));
    /* 找这一列的地板：从底部往上第一个实体 */
    let bottom = -1;
    for (let gy = y + h - 1; gy > y + Math.floor(h / 2); gy--) {
      if (surface.get(gx, gy) !== Material.EMPTY) {
        bottom = gy;
        break;
      }
    }
    if (bottom < 0) continue;
    const pileH = 1 + Math.floor(rand() * 2);
    const pileW = 1 + Math.floor(rand() * 3);
    for (let c = 0; c < pileW; c++) {
      for (let r = 1; r <= pileH; r++) {
        const px = gx + c;
        const py = bottom - r;
        if (px >= x + w - 1) break;
        if (!inBounds(surface, px, py)) break;
        if (surface.get(px, py) !== Material.EMPTY) continue;
        if (blocked?.(px, py)) continue;
        surface.set(px, py, localRock(surface, px, py));
        result.added++;
      }
    }
  }

  return result;
}
