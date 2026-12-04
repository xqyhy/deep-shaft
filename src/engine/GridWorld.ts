import { ALL_BUILDINGS, BIG_SCENES, BuildingTemplate, charToMaterial, FLOOR_BUILDINGS, pickBuilding } from '../data/buildings';
import { AssemblyBuilder, RoomStyle } from './AssemblyBuilder';
import {
  DECOR_BANDS,
  DecorKind,
  DecorProfile,
  DecorSprite,
  DEFAULT_DECOR_PROFILE,
  decorCharAt,
  decorSize,
} from './Decor';
import { floorStyle } from '../data/floorStyle';
import { checkAllBuildings, checkBuildingSilhouette } from './SilhouetteCheck';
import {
  CELL_SIZE,
  FLOOR_BIOMES,
  GRID_HEIGHT,
  GRID_WIDTH,
  isDestructibleMaterial,
  isSolidMaterial,
  Material,
} from './types';

export const CHUNK_SIZE = 16;


export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GridPoint {
  x: number;
  y: number;
}

/* 付款通道的报价单：preview 与 carve 都必须给出同一份，否则报价就是骗人的 */
export interface PaidPathPlan {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  /* 折线总长（格） */
  steps: number;
  /* 绕开建筑后的折点（含首尾） */
  waypoints: GridPoint[];
  lampStep: number;
  lamps: number;
  buildingsCrossed: string[];
}

/* 玩家碰撞盒：14×22px、1 格 = 4px */
export const PLAYER_BOX_W = 4;
export const PLAYER_BOX_H = 6;

export class GridWorld {
  readonly width = GRID_WIDTH;
  readonly height = GRID_HEIGHT;
  readonly chunksX = Math.ceil(GRID_WIDTH / CHUNK_SIZE);
  readonly chunksY = Math.ceil(GRID_HEIGHT / CHUNK_SIZE);
  readonly cells: Uint8Array;
  readonly life: Uint8Array;
  readonly electrified: Uint8Array; // remaining ticks at 30fps (15 ticks = 0.5s)
  readonly dirtVariant: Uint8Array;
  readonly activeChunks: Uint8Array;
  readonly electrifiedChunks: Uint8Array;

  /* 本层已经写进地形的建筑（模板 id + 左上角格坐标 + 尺寸），
     由 LevelPopulator 读取后放置内部陈设与守卫。 */
  readonly placedBuildings: { id: string; gx: number; gy: number; w: number; h: number }[] = [];

  /* 装饰层：与碰撞层完全分离的稀疏列表（Noita 的 background 层）。
     由 dressAllBuildings() 在空洞裁决之后统一生成，保证每条装饰的每一格
     在当时都是 EMPTY —— 装饰永远不挡路，地形被打穿后它会自动露出来。 */
  readonly decor: DecorSprite[] = [];

  /* 下行者标出的航线（格坐标折线）。Renderer 用它画雷达虚线；null = 没买过 */
  paidRoute: GridPoint[] | null = null;

  /* 门：三态（open / closed / locked）。closed 与 locked 期间占位实心。 */
  gates: { gx: number; gy: number; w: number; h: number; state: 'open' | 'closed' | 'locked' }[] = [];

  /* 把一扇门切成打开态（挖空），返回是否成功 */
  openGate(index: number): boolean {
    const g = this.gates[index];
    if (!g || g.state === 'open') return false;
    for (let y = g.gy; y < g.gy + g.h; y++) {
      for (let x = g.gx; x < g.gx + g.w; x++) {
        if (this.inBounds(x, y)) {
          this.cells[this.idx(x, y)] = Material.EMPTY;
          this.life[this.idx(x, y)] = 0;
        }
      }
    }
    g.state = 'open';
    this.wakeRect(g.gx - 2, g.gy - 2, g.gx + g.w + 2, g.gy + g.h + 2);
    this.dirty = true;
    return true;
  }

  /* 解锁：locked → closed（仍需玩家按 E 才能开） */
  unlockGates(): void {
    for (const g of this.gates) {
      if (g.state === 'locked') g.state = 'closed';
    }
  }

  seed = 1;
  floor = 1;
  spawnCell: GridPoint = { x: 80, y: 34 };
  portalCell: GridPoint = { x: 256, y: 334 };
  vaultEntryCell: GridPoint = { x: 256, y: 36 };
  isSubRegion = false;

  private readonly bfsQueue: Int32Array;
  private readonly bfsVisited: Uint8Array;

  dirty = true;
  /* 开发期开关：打开后每次生层都会跑一遍剪影检查 */
  validateSilhouette = true;

  constructor() {
    const size = this.width * this.height;
    const chunkCount = this.chunksX * this.chunksY;
    this.cells = new Uint8Array(size);
    this.life = new Uint8Array(size);
    this.electrified = new Uint8Array(size);
    this.dirtVariant = new Uint8Array(size);
    this.activeChunks = new Uint8Array(chunkCount);
    this.electrifiedChunks = new Uint8Array(chunkCount);
    this.bfsQueue = new Int32Array(size);
    this.bfsVisited = new Uint8Array(size);
  }

  chunkIdx(gx: number, gy: number): number {
    return (gy >> 4) * this.chunksX + (gx >> 4);
  }

  wakeCell(gx: number, gy: number): void {
    const cx = gx >> 4;
    const cy = gy >> 4;
    if (cx < 0 || cx >= this.chunksX || cy < 0 || cy >= this.chunksY) return;
    this.activeChunks[cy * this.chunksX + cx] = 1;
    // Wake adjacent chunks when near chunk borders so liquids/fire cross seamlessly
    const lx = gx & 15;
    const ly = gy & 15;
    if (lx <= 1 && cx > 0) this.activeChunks[cy * this.chunksX + (cx - 1)] = 1;
    if (lx >= 14 && cx + 1 < this.chunksX) this.activeChunks[cy * this.chunksX + (cx + 1)] = 1;
    if (ly <= 1 && cy > 0) this.activeChunks[(cy - 1) * this.chunksX + cx] = 1;
    if (ly >= 14 && cy + 1 < this.chunksY) this.activeChunks[(cy + 1) * this.chunksX + cx] = 1;
  }

  wakeRect(x0: number, y0: number, x1: number, y1: number): void {
    const cMinX = Math.max(0, (x0 - 1) >> 4);
    const cMaxX = Math.min(this.chunksX - 1, (x1 + 1) >> 4);
    const cMinY = Math.max(0, (y0 - 1) >> 4);
    const cMaxY = Math.min(this.chunksY - 1, (y1 + 1) >> 4);
    for (let cy = cMinY; cy <= cMaxY; cy++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        this.activeChunks[cy * this.chunksX + cx] = 1;
      }
    }
  }

  wakeAllChunks(): void {
    this.activeChunks.fill(1);
  }

  idx(gx: number, gy: number): number {
    return gy * this.width + gx;
  }

  inBounds(gx: number, gy: number): boolean {
    return gx >= 0 && gx < this.width && gy >= 0 && gy < this.height;
  }

  get(gx: number, gy: number): Material {
    if (!this.inBounds(gx, gy)) return Material.BEDROCK;
    return this.cells[gy * this.width + gx] as Material;
  }

  set(gx: number, gy: number, mat: Material, lifeVal = 0): void {
    if (!this.inBounds(gx, gy)) return;
    const i = gy * this.width + gx;
    this.cells[i] = mat;
    this.life[i] = lifeVal;
    if (mat !== Material.WATER) {
      this.electrified[i] = 0;
    }
    this.wakeCell(gx, gy);
    this.dirty = true;
  }

  isSolid(gx: number, gy: number): boolean {
    return isSolidMaterial(this.get(gx, gy));
  }

  isLiquid(gx: number, gy: number): boolean {
    const m = this.get(gx, gy);
    return m === Material.WATER || m === Material.OIL || m === Material.ACID;
  }

  worldToGrid(wx: number, wy: number): GridPoint {
    return {
      x: Math.floor(wx / CELL_SIZE),
      y: Math.floor(wy / CELL_SIZE),
    };
  }

  gridToWorldCenter(gx: number, gy: number): GridPoint {
    return {
      x: gx * CELL_SIZE + CELL_SIZE * 0.5,
      y: gy * CELL_SIZE + CELL_SIZE * 0.5,
    };
  }

  generate(seed: number, floor = 1): void {
    this.seed = seed >>> 0;
    this.floor = floor;
    const rand = mulberry32(this.seed + floor * 7919);

    this.cells.fill(Material.EMPTY);
    this.life.fill(0);
    this.electrified.fill(0);
    this.electrifiedChunks.fill(0);
    this.placedBuildings.length = 0;
    this.decor.length = 0;
    this.gates = [];

    // Precompute deterministic dirt texture variants
    for (let i = 0; i < this.dirtVariant.length; i++) {
      this.dirtVariant[i] = Math.floor(rand() * 4);
    }

    // 1. Border bedrock (4 cells = 16px) + macro-scale coherent cave rock generation
    // Seed on a coarse 4x4 grid so cave walls & galleries form chunky organic cliffs (12-40 cells)
    // instead of 2-5 cell spongy Swiss-cheese crumbs, then smooth with separable 5x5 passes.
    const fillChance =
      floor === 2 ? 0.44 : floor === 3 ? 0.47 : floor === 4 ? 0.48 : floor === 5 ? 0.50 : 0.46;
    const coarseScale = 4;
    const cw = Math.ceil(this.width / coarseScale);
    const ch = Math.ceil(this.height / coarseScale);
    const coarse = new Uint8Array(cw * ch);
    const coarseBuf = new Uint8Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) {
      for (let cx = 0; cx < cw; cx++) {
        if (cx === 0 || cx === cw - 1 || cy === 0 || cy === ch - 1) {
          coarse[cy * cw + cx] = 1;
        } else {
          coarse[cy * cw + cx] = rand() < fillChance ? 1 : 0;
        }
      }
    }
    for (let iter = 0; iter < 4; iter++) {
      coarseBuf.set(coarse);
      for (let cy = 1; cy < ch - 1; cy++) {
        for (let cx = 1; cx < cw - 1; cx++) {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (coarse[(cy + dy) * cw + (cx + dx)]) n++;
            }
          }
          const idx = cy * cw + cx;
          if (n >= 5) coarseBuf[idx] = 1;
          else if (n <= 3) coarseBuf[idx] = 0;
        }
      }
      coarse.set(coarseBuf);
    }

    // Upsample coarse cave mask with subtle organic edge wobble
    const warpPhase = (this.seed & 1023) * 0.01 + floor * 1.7;
    for (let y = 0; y < this.height; y++) {
      const wyOff = Math.sin(y * 0.065 + warpPhase) * 2.2;
      for (let x = 0; x < this.width; x++) {
        if (x < 4 || x >= this.width - 4 || y < 4 || y >= this.height - 4) {
          this.cells[this.idx(x, y)] = Material.BEDROCK;
        } else {
          const wxOff = Math.cos(x * 0.055 + warpPhase * 1.3) * 2.2;
          const sx = Math.max(1, Math.min(cw - 2, Math.floor((x + wyOff) / coarseScale)));
          const sy = Math.max(1, Math.min(ch - 2, Math.floor((y + wxOff) / coarseScale)));
          this.cells[this.idx(x, y)] = coarse[sy * cw + sx] ? Material.DIRT : Material.EMPTY;
        }
      }
    }

    // 2. Separable 5x5 radius-2 smoothing (2 rounds) for clean curved cave contours without tiny wisps
    const hSum = new Uint8Array(this.cells.length);
    const buffer = new Uint8Array(this.cells.length);
    for (let iter = 0; iter < 2; iter++) {
      hSum.fill(0);
      for (let y = 2; y < this.height - 2; y++) {
        const row = y * this.width;
        let run = 0;
        for (let x = 0; x < 5; x++) {
          const m = this.cells[row + x];
          if (m === Material.DIRT || m === Material.BEDROCK) run++;
        }
        hSum[row + 2] = run;
        for (let x = 3; x < this.width - 2; x++) {
          const addM = this.cells[row + x + 2];
          const subM = this.cells[row + x - 3];
          if (addM === Material.DIRT || addM === Material.BEDROCK) run++;
          if (subM === Material.DIRT || subM === Material.BEDROCK) run--;
          hSum[row + x] = run;
        }
      }
      buffer.set(this.cells);
      for (let y = 4; y < this.height - 4; y++) {
        const r0 = (y - 2) * this.width;
        const r1 = (y - 1) * this.width;
        const r2 = y * this.width;
        const r3 = (y + 1) * this.width;
        const r4 = (y + 2) * this.width;
        for (let x = 4; x < this.width - 4; x++) {
          const solidN = hSum[r0 + x] + hSum[r1 + x] + hSum[r2 + x] + hSum[r3 + x] + hSum[r4 + x];
          if (solidN >= 14) buffer[r2 + x] = Material.DIRT;
          else if (solidN <= 10) buffer[r2 + x] = Material.EMPTY;
        }
      }
      this.cells.set(buffer);
    }

    // 2.45 房间-走廊：用 BSP 切出结构化的厅室，再用走廊连起来。
    //      这一步是"无序"的主要解药——纯 CA 只会长出均匀的斑点。
    {
      const randRoom = mulberry32(this.seed + floor * 977);
      const rooms: { x: number; y: number; w: number; h: number }[] = [];
      const split = (x: number, y: number, w: number, h: number, depth: number): void => {
        if (depth <= 0 || w < 60 || h < 50) {
          if (w > 26 && h > 22) {
            const rw = Math.max(12, Math.floor(w * (0.34 + randRoom() * 0.2)));
            const rh = Math.max(10, Math.floor(h * (0.34 + randRoom() * 0.2)));
            const rx = x + Math.floor(randRoom() * Math.max(1, w - rw - 2)) + 1;
            const ry = y + Math.floor(randRoom() * Math.max(1, h - rh - 2)) + 1;
            rooms.push({ x: rx, y: ry, w: rw, h: rh });
          }
          return;
        }
        const horizontal = w < h ? true : h < w ? false : randRoom() < 0.5;
        if (horizontal) {
          const cut = Math.floor(h * (0.38 + randRoom() * 0.24));
          split(x, y, w, cut, depth - 1);
          split(x, y + cut, w, h - cut, depth - 1);
        } else {
          const cut = Math.floor(w * (0.38 + randRoom() * 0.24));
          split(x, y, cut, h, depth - 1);
          split(x + cut, y, w - cut, h, depth - 1);
        }
      };
      split(6, 50, this.width - 12, this.height - 58, 3);

      for (const r of rooms) {
        /* 厅室：挖空 + 顶部拱形收窄，避免全是一刀切的方盒 */
        for (let yy = r.y; yy < r.y + r.h; yy++) {
          const t = (yy - r.y) / Math.max(1, r.h - 1);
          const inset = t < 0.18 ? Math.round((0.18 - t) * r.w * 0.9) : 0;
          for (let xx = r.x + inset; xx < r.x + r.w - inset; xx++) {
            if (xx < 5 || xx >= this.width - 5 || yy < 5 || yy >= this.height - 5) continue;
            this.cells[this.idx(xx, yy)] = Material.EMPTY;
          }
        }
        /* 厅室底部铺一层碎石地面，让房间"落地" */
        const floorY = r.y + r.h - 1;
        if (floorY < this.height - 5) {
          for (let xx = r.x; xx < r.x + r.w; xx++) {
            this.cells[this.idx(xx, floorY)] = Material.RUIN_STONE;
          }
        }
      }

      /* 走廊：按房间顺序串联，再补两条交叉连接 */
      const link = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
        const ax = Math.floor(a.x + a.w / 2);
        const ay = Math.floor(a.y + a.h / 2);
        const bx = Math.floor(b.x + b.w / 2);
        const by = Math.floor(b.y + b.h / 2);
        for (let xx = Math.min(ax, bx); xx <= Math.max(ax, bx); xx++) {
          for (let d = -1; d <= 1; d++) {
            const yy = ay + d;
            if (xx > 4 && xx < this.width - 4 && yy > 4 && yy < this.height - 4) {
              this.cells[this.idx(xx, yy)] = Material.EMPTY;
            }
          }
        }
        for (let yy = Math.min(ay, by); yy <= Math.max(ay, by); yy++) {
          for (let d = -1; d <= 1; d++) {
            const xx = bx + d;
            if (xx > 4 && xx < this.width - 4 && yy > 4 && yy < this.height - 4) {
              this.cells[this.idx(xx, yy)] = Material.EMPTY;
            }
          }
        }
      };
      for (let i2 = 1; i2 < rooms.length; i2++) link(rooms[i2 - 1], rooms[i2]);
      if (rooms.length > 3) {
        link(rooms[0], rooms[rooms.length - 1]);
        link(rooms[1], rooms[Math.floor(rooms.length / 2)]);
      }
    }

    // 2.5 Floor-specific architectural / biome shaping & surface structures
    this.isSubRegion = false;
    if (floor === 1) {
      // Surface Zone at top (y = 4..46): open sky + rolling surface terrain + buildings!
      const surfaceY = 48;
      this.carveBox(4, 4, this.width - 5, surfaceY - 1);
      for (let x = 4; x < this.width - 4; x++) {
        const hill = Math.round(Math.sin(x * 0.035) * 3 + Math.cos(x * 0.09) * 1.5);
        const groundY = surfaceY + hill;
        for (let y = groundY; y < groundY + 12 && y < this.height - 4; y++) {
          this.cells[this.idx(x, y)] = Material.DIRT;
        }
      }
      // Stamp surface buildings: Minehouse (left), Ruin Gate + Underground Shaft (center), Watchtower (right)
      this.stampMinehouse(96, surfaceY);
      this.stampRuinGate(256, surfaceY);
      this.stampWatchtower(408, surfaceY);
      // Carve main mine shaft beneath the Ruin Gate down into the cavern
      this.carveBox(246, surfaceY + 2, 266, 118);
      // Add flammable wooden mine bridges inside the cavern
      this.stampWoodBridge(150, 140, 44);
      this.stampWoodBridge(310, 210, 48);
      this.stampRuinShrine(140, 250);
    } else if (floor === 2) {
      // Acidic Ruins: multi-tier horizontal ruin galleries & vertical shafts + ancient shrines
      for (const gy of [115, 195, 275]) {
        this.carveBox(24, gy - 12, this.width - 25, gy + 8);
        for (let x = 28; x < this.width - 28; x++) {
          if (x % 52 > 12) {
            for (let t = 9; t <= 12; t++) {
              this.cells[this.idx(x, gy + t)] = Material.RUIN_STONE;
            }
          }
        }
      }
      for (const gx of [112, 256, 400]) {
        this.carveBox(gx - 10, 40, gx + 10, this.height - 32);
      }
      this.stampRuinShrine(168, 123);
      this.stampRuinShrine(344, 203);
      this.stampWoodBridge(234, 195, 44);
    } else if (floor === 3 || floor === 6) {
      // Molten Core / Abyss Core: symmetric central shaft + grand Boss arena
      this.carveBox(224, 34, 288, this.height - 104);
      this.carveBox(72, this.height - 116, this.width - 73, this.height - 8);
      this.stampRuinGate(256, 54);
      const pillarMat = floor === 6 ? Material.RUIN_STONE : Material.RUIN_STONE;
      for (let y = this.height - 76; y <= this.height - 12; y++) {
        for (let x = 152; x <= 168; x++) this.cells[this.idx(x, y)] = pillarMat;
        for (let x = 344; x <= 360; x++) this.cells[this.idx(x, y)] = pillarMat;
      }
      for (let x = 150; x <= 170; x++) this.cells[this.idx(x, this.height - 77)] = Material.BRICK;
      for (let x = 342; x <= 362; x++) this.cells[this.idx(x, this.height - 77)] = Material.BRICK;
    } else if (floor === 4) {
      // Crystal Vault: 蜂窝状晶室 —— 大量小房间由细颈相连，导电水遍布
      for (let cy = 70; cy < this.height - 40; cy += 62) {
        for (let cx = 60; cx < this.width - 60; cx += 74) {
          const r = 20 + ((cx * 7 + cy * 13) % 8);
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (dx * dx + dy * dy * 1.6 > r * r) continue;
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 6 || nx >= this.width - 6 || ny < 6 || ny >= this.height - 6) continue;
              this.cells[this.idx(nx, ny)] = Material.EMPTY;
            }
          }
        }
      }
      // 细颈走廊：横向贯通
      for (const gy of [96, 158, 220, 282]) this.carveBox(20, gy - 3, this.width - 21, gy + 3);
      // 水晶柱（RUIN_STONE 制的支撑柱）
      for (let x = 90; x < this.width - 60; x += 148) {
        this.fillRect(x, 90, x + 5, this.height - 50, Material.RUIN_STONE);
      }
      this.stampRuinShrine(180, 210);
      this.stampRuinShrine(340, 140);
    } else if (floor === 5) {
      // Machine Wastes: 三层厂房 + 垂直井道 + 金属地板
      for (const gy of [86, 170, 254]) {
        this.carveBox(30, gy, this.width - 31, gy + 46);
        this.fillRect(30, gy + 47, this.width - 31, gy + 50, Material.BRICK);
        // 厂房里的隔墙
        for (let x = 90; x < this.width - 60; x += 120) {
          this.fillRect(x, gy, x + 4, gy + 30, Material.BRICK);
        }
      }
      for (const gx of [120, 256, 392]) this.carveBox(gx - 8, 40, gx + 8, this.height - 34);
      this.stampWatchtower(160, 86);
      this.stampWatchtower(352, 170);
      this.stampWoodBridge(200, 254, 40);
    }

    /* 先散布建筑：出生点、传送门、密室入口之后会"长"在建筑上 */
    this.scatterBuildings(mulberry32(this.seed + floor * 6113), floor, floor === 1 ? 5 : 8);

    // Determine spawn, vault entry, and portal positions
    if (floor === 1) {
      this.spawnCell = { x: 144, y: 38 }; // Right outside surface Minehouse
      this.vaultEntryCell = { x: 256, y: 40 }; // Inside the central Ruin Gate
      this.portalCell = { x: 80 + Math.floor(rand() * (this.width - 160)), y: this.height - 26 };
    } else if (floor === 2) {
      this.spawnCell = { x: 112, y: 34 };
      this.vaultEntryCell = { x: 344, y: 194 }; // Inside mid-level Ruin Shrine
      this.portalCell = { x: 80 + Math.floor(rand() * (this.width - 160)), y: this.height - 26 };
    } else if (floor === 4) {
      this.spawnCell = { x: 60, y: 96 };
      this.vaultEntryCell = { x: 180, y: 214 };
      this.portalCell = { x: this.width - 70, y: this.height - 30 };
    } else if (floor === 5) {
      this.spawnCell = { x: 120, y: 52 };
      this.vaultEntryCell = { x: 352, y: 176 };
      this.portalCell = { x: this.width - 90, y: this.height - 30 };
    } else {
      this.spawnCell = { x: Math.floor(this.width * 0.5), y: 36 };
      this.vaultEntryCell = { x: 256, y: 46 }; // Forge gate vault entrance
      this.portalCell = { x: Math.floor(this.width * 0.5), y: this.height - 26 };
    }

    /* ── 把出生点 / 传送门 / 密室入口锚到实际建筑上 ──────────────
       原来这三处是写死坐标，每层开局都从同一个地方钻出来。
       现在按本层实际生成的建筑来定：出生点选最大那栋的门口，
       传送门挂到离它最远的另一栋，密室入口挂到第三栋。 */
    this.anchorEndpoints(floor);

    // Carve safe spawn chamber with flat floor (skip ceiling overwrite on Floor 1 open sky or inside buildings)
    if (floor !== 1) {
      if (!this.isInsideBuilding(this.spawnCell.x, this.spawnCell.y, 4)) {
        this.carveBox(this.spawnCell.x - 26, this.spawnCell.y - 14, this.spawnCell.x + 26, this.spawnCell.y + 10);
        for (let x = this.spawnCell.x - 22; x <= this.spawnCell.x + 22; x++) {
          for (let dy = 11; dy <= 14; dy++) {
            if (this.inBounds(x, this.spawnCell.y + dy)) {
              this.cells[this.idx(x, this.spawnCell.y + dy)] = Material.DIRT;
            }
          }
        }
      } else {
        this.carveBox(this.spawnCell.x - 3, this.spawnCell.y - 6, this.spawnCell.x + 3, this.spawnCell.y);
      }
    }

    // Carve portal chamber (floor 3 arena already carved above; preserve building silhouettes)
    if (floor !== 3 && !this.isInsideBuilding(this.portalCell.x, this.portalCell.y, 4)) {
      this.carveBox(
        this.portalCell.x - 24,
        this.portalCell.y - 14,
        this.portalCell.x + 24,
        this.portalCell.y + 10
      );
      for (let x = this.portalCell.x - 20; x <= this.portalCell.x + 20; x++) {
        for (let dy = 11; dy <= 13; dy++) {
          if (this.inBounds(x, this.portalCell.y + dy) && this.portalCell.y + dy < this.height - 4) {
            this.cells[this.idx(x, this.portalCell.y + dy)] = Material.DIRT;
          }
        }
      }
    } else if (floor !== 3) {
      this.carveBox(this.portalCell.x - 4, this.portalCell.y - 7, this.portalCell.x + 4, this.portalCell.y);
    } else {
      for (let x = this.portalCell.x - 20; x <= this.portalCell.x + 20; x++) {
        for (let dy = 11; dy <= 13; dy++) {
          if (this.inBounds(x, this.portalCell.y + dy) && this.portalCell.y + dy < this.height - 4) {
            this.cells[this.idx(x, this.portalCell.y + dy)] = Material.DIRT;
          }
        }
      }
    }

    // 3. Verify connectivity via BFS; if disconnected, carve wide corridor (>= 14 cells = 56px)
    if (!this.isConnected(this.spawnCell.x, this.spawnCell.y, this.portalCell.x, this.portalCell.y)) {
      const startOut = this.stepOutsideBuildings(this.spawnCell) ?? this.spawnCell;
      const endOut = this.stepOutsideBuildings(this.portalCell) ?? this.portalCell;
      const route = this.routeAroundBuildings(startOut, endOut, 9);
      if (route && route.length > 1) {
        if (startOut !== this.spawnCell) {
          this.carveCorridor(this.spawnCell.x, this.spawnCell.y, startOut.x, startOut.y, 4.5, 3);
        }
        for (let i = 1; i < route.length; i++) {
          this.carveCorridor(route[i - 1].x, route[i - 1].y, route[i].x, route[i].y, 7.5, 3);
        }
        if (endOut !== this.portalCell) {
          this.carveCorridor(endOut.x, endOut.y, this.portalCell.x, this.portalCell.y, 4.5, 3);
        }
      } else {
        this.carveCorridor(
          this.spawnCell.x,
          this.spawnCell.y,
          this.portalCell.x,
          this.portalCell.y,
          7.5,
          3
        );
      }
    }

    // 4. Add biome-specific natural element pools
    const poolCount = floor === 2 ? 14 : floor === 3 || floor === 6 ? 10 : 13;
    const biomePool = FLOOR_BIOMES[floor]?.pool ?? [Material.WATER, Material.OIL];
    for (let p = 0; p < poolCount; p++) {
      const px = 28 + Math.floor(rand() * (this.width - 56));
      const py = 64 + Math.floor(rand() * (this.height - 110));
      const mat = biomePool[p % biomePool.length] as Material;
      const radius = 6 + Math.floor(rand() * 4);
      /* 元素池不能灌进建筑里，否则会把墙和地板泡掉。
         判据必须用【池的半径】而不是写死的 6 —— 池半径 6~9，
         按 6 判空时边缘能越过墙 3 格，实测会让建筑报 NO_LEFT_WALL。
         酸还会继续吃地，所以额外再留 4 格余量。 */
      const margin = radius + (mat === Material.ACID ? 4 : 2);
      if (this.isInsideBuilding(px, py, margin)) continue;
      this.spawnElementCircle(px, py, radius, mat);
    }

    /* 空腔裁决：把不属于任何合法空间的孤立空洞填回岩体 */
    this.refillIsolatedVoids();

    /* 装饰层：必须在空洞裁决之后 —— 裁决会往空腔里填岩，
       先装饰就会被埋进实体，破坏"装饰只活在空腔里"的不变量。 */
    this.consolidateAllBuildings();
    this.dressAllBuildings();

    /* 剪影断言：横版里读不出"房间/竖井"的建筑在这里报警。
       只 warn 不阻断，避免一个形状问题把整局卡死。 */
    if (this.validateSilhouette) {
      for (const rep of checkAllBuildings(this)) {
        if (!rep.ok) {
          // eslint-disable-next-line no-console
          console.warn('[silhouette]', rep.id, rep.issues.map((i) => i.code).join(','));
        }
      }
    }

    this.wakeAllChunks();
    this.dirty = true;
  }

  /**
   * Generates a dedicated underground Ruin Vault sub-region (MAP-003 bidirectional entry).
   */
  generateVaultSubRegion(seed: number, floor: number): void {
    this.seed = seed >>> 0;
    this.floor = floor;
    this.isSubRegion = true;
    const rand = mulberry32(this.seed + floor * 9137 + 555);

    this.cells.fill(Material.RUIN_STONE);
    this.life.fill(0);
    this.electrified.fill(0);
    this.electrifiedChunks.fill(0);
    for (let i = 0; i < this.dirtVariant.length; i++) {
      this.dirtVariant[i] = Math.floor(rand() * 4);
    }

    // Outer bedrock shell
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (x < 4 || x >= this.width - 4 || y < 4 || y >= this.height - 4) {
          this.cells[this.idx(x, y)] = Material.BEDROCK;
        }
      }
    }

    // Carve grand ancient vault hall in the center of the world
    const x0 = 156;
    const x1 = 356;
    const y0 = 128;
    const y1 = 236;
    this.carveBox(x0, y0, x1, y1);

    // Brick floor & stepped ceiling
    this.fillRect(x0 - 4, y1 + 1, x1 + 4, y1 + 6, Material.BRICK);
    this.fillRect(x0 - 4, y0 - 6, x1 + 4, y0 - 1, Material.BRICK);

    // Interior ruin pillars & elevated wooden walkways
    for (const px of [210, 256, 302]) {
      this.fillRect(px - 3, y0, px + 3, y0 + 26, Material.RUIN_STONE);
      this.fillRect(px - 3, y1 - 24, px + 3, y1, Material.RUIN_STONE);
    }
    this.fillRect(190, y1 - 36, 322, y1 - 33, Material.WOOD);
    this.fillRect(230, y1 - 68, 282, y1 - 65, Material.WOOD);

    // Shallow tactical element basin in the middle
    this.spawnElementCircle(256, y1 - 4, 8, floor === 2 ? Material.ACID : Material.WATER);

    /* 密室上层同样铺装饰：这里不登记 placedBuildings（那是主区域的状态），
       只用一个虚构 bbox 直接 dress。 */
    this.decor.length = 0;
    this.dressBuilding(
      rand,
      { id: 'ruin_vault', gx: x0, gy: y0, w: x1 - x0, h: y1 - y0 },
      DEFAULT_DECOR_PROFILE
    );

    this.vaultEntryCell = { x: x0 + 18, y: y1 - 8 };
    this.spawnCell = { x: x0 + 24, y: y1 - 8 };
    // Park portalCell off-path (disabled while inside sub-region)
    this.portalCell = { x: x1 - 18, y: y1 - 8 };

    this.wakeAllChunks();
    this.dirty = true;
  }

  /* 矩形快照 / 回滚：轮廓腐蚀的安全网用。
     只存这一个矩形的 cells，不复制整张图。 */
  private snapshotRect(r: { x0: number; y0: number; x1: number; y1: number }): {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    cells: Uint8Array;
  } {
    const x0 = Math.max(0, r.x0);
    const y0 = Math.max(0, r.y0);
    const x1 = Math.min(this.width - 1, r.x1);
    const y1 = Math.min(this.height - 1, r.y1);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const cells = new Uint8Array(Math.max(0, w * h));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        cells[y * w + x] = this.cells[this.idx(x0 + x, y0 + y)];
      }
    }
    return { x0, y0, x1, y1, cells };
  }

  private restoreRect(
    r: { x0: number; y0: number; x1: number; y1: number },
    snap: { x0: number; y0: number; x1: number; y1: number; cells: Uint8Array }
  ): void {
    const x0 = Math.max(0, r.x0);
    const y0 = Math.max(0, r.y0);
    const x1 = Math.min(this.width - 1, r.x1);
    const y1 = Math.min(this.height - 1, r.y1);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (snap.cells.length !== w * h) return;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        this.cells[this.idx(x0 + x, y0 + y)] = snap.cells[y * w + x];
      }
    }
    this.wakeRect(x0, y0, x1, y1);
    this.dirty = true;
  }

  private fillRect(x0: number, y0: number, x1: number, y1: number, mat: Material): void {
    const minX = Math.max(4, x0);
    const maxX = Math.min(this.width - 5, x1);
    const minY = Math.max(4, y0);
    const maxY = Math.min(this.height - 5, y1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        this.cells[y * this.width + x] = mat;
      }
    }
  }

  /* 图块模板：用字符矩阵描述一栋建筑。数据来自 src/data/buildings.ts。 */
  private stampTemplate(cx: number, groundY: number, tpl: BuildingTemplate): void {
    const rows = tpl.rows;
    const w = Math.max(...rows.map((r) => r.length));
    const x0 = cx - Math.floor(w / 2);
    const y0 = groundY - rows.length + 1;
    this.placedBuildings.push({ id: tpl.id, gx: x0, gy: y0, w, h: rows.length });
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        const m = charToMaterial(rows[r][c]);
        if (m === null) continue;
        const gx = x0 + c;
        const gy = y0 + r;
        if (gx < 5 || gx >= this.width - 5 || gy < 5 || gy >= this.height - 5) continue;
        this.cells[this.idx(gx, gy)] = m;
      }
    }
    /* 地基：模板底边两侧各延伸 3 格，让建筑"坐"实 */
    const foot = tpl.footing ?? Material.BRICK;
    for (let c = -3; c < w + 3; c++) {
      const gx = x0 + c;
      for (let d = 1; d <= 2; d++) {
        const gy = groundY + d;
        if (gx < 5 || gx >= this.width - 5 || gy >= this.height - 5) continue;
        this.cells[this.idx(gx, gy)] = foot;
      }
    }
  }

  /* ── 程序化大型场景 ────────────────────────────────────────
     字符矩阵只适合 20~50 格的建筑；上百格的宫殿必须用算法生成，
     否则数据量爆炸且无法随机化。 */
  /* 横版侧视的建筑：横向串联的一排房间，而不是一块大矩形。
     房间高度取 28 格（112px ≈ 5 个角色高），玩家一屏就能看到地、墙、顶三层。 */
  private buildAssembledHall(
    gx: number,
    gy: number,
    w: number,
    h: number,
    rand?: () => number,
    style?: RoomStyle
  ): { gy: number; gh: number } {
    const builder = new AssemblyBuilder(
      this.width,
      this.height,
      (x, y, m) => {
        if (this.inBounds(x, y)) this.cells[this.idx(x, y)] = m;
      },
      (x, y, gw2, gh2, state) => this.gates.push({ gx: x, gy: y, w: gw2, h: gh2, state }),
      (x, y) => this.get(x, y),
      rand
    );

    const rooms = Math.max(3, Math.min(5, Math.floor(w / 46)));
    const gap = 13;
    const roomW = Math.floor((w - (rooms - 1) * gap) / rooms);
    const roomH = 28;
    /* 房间贴着建筑底边，而不是飘在顶边 —— 否则会被记录区域"框"在外面 */
    const floorY = gy + h - 4;

    for (let i = 0; i < rooms; i++) {
      const rx = gx + i * (roomW + gap);
      builder.buildRoom(
        { x: rx, y: floorY - roomH, w: roomW, h: roomH },
        {
          /* 每间 1~2 根柱子，从地面立到天花板 */
          colStep: i === 0 ? 0 : Math.floor(roomW / 2),
          beams: true,
          door: false,
          shaftX: null,
          archCeil: i % 2 === 0,
          style,
          erode: true,
        }
      );
      /* 房间之间用矮走廊连起来，走廊口装一扇门：
         第一扇锁死（必须清场才开），其余只需走近按 E */
      if (i < rooms - 1) {
        builder.buildCorridor(rx + roomW, floorY - 9, gap, 9);
        builder.buildGate(rx + roomW + Math.floor(gap / 2), floorY - 9, 2, 9, i === 0);
      }
    }

    /* 中央竖井：从第一间房顶一直通到上层 */
    const shaftX = gx + Math.floor(roomW / 2);
    for (let y2 = floorY - roomH - 26; y2 < floorY - roomH; y2++) {
      for (let dx = 0; dx < 3; dx++) {
        if (this.inBounds(shaftX + dx, y2)) this.cells[this.idx(shaftX + dx, y2)] = Material.EMPTY;
      }
    }
    for (let y2 = floorY - roomH - 26; y2 < floorY - roomH; y2 += 8) {
      for (let r = 0; r < 8 && y2 + r < floorY - roomH; r++) {
        if (this.inBounds(shaftX + 1, y2 + r)) this.cells[this.idx(shaftX + 1, y2 + r)] = Material.WOOD;
      }
    }
    /* 返回房间本体的范围：正好卡在地板顶面与压顶之间，
       不含上方竖井，也不含边界外的墙 */
    /* 上边界含压顶 2 行，下边界含地板 3 行 */
    return { gy: floorY - roomH - 2, gh: roomH + 2 };
  }

  private buildGrandScene(kind: 'palace' | 'rift' | 'dome', gx: number, gy: number, w: number, h: number): void {
    const x0 = Math.max(6, gx);
    const y0 = Math.max(6, gy);
    const x1 = Math.min(this.width - 7, gx + w);
    const y1 = Math.min(this.height - 7, gy + h);

    /* 先清出整块空间，让玩家能看见全貌 */
    this.carveBox(x0 - 3, y0 - 3, x1 + 3, y1 + 3);

    if (kind === 'palace') {
      /* 沉没王座：中轴双排柱廊 + 拱顶 + 三级台基 */
      const colStep = 12;
      for (let x = x0 + 8; x <= x1 - 8; x += colStep) {
        this.fillRect(x, y0 + 4, x + 3, y1 - 6, Material.RUIN_STONE);
        this.fillRect(x - 1, y0 + 3, x + 4, y0 + 5, Material.BRICK);
        this.fillRect(x - 1, y1 - 8, x + 4, y1 - 5, Material.BRICK);
      }
      // 拱顶：用椭圆弧裁出天花板
      const cx = (x0 + x1) / 2;
      const rx = (x1 - x0) / 2;
      for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
        const t = (x - cx) / rx;
        const arcH = Math.round((1 - t * t) * (h * 0.42));
        for (let y = y0 + 3; y < y0 + 3 + Math.max(0, (h * 0.42) - arcH); y++) {
          if (this.inBounds(x, y)) this.cells[this.idx(x, y)] = Material.RUIN_STONE;
        }
      }
      // 中央宝座台（三层台阶，视觉体量更大）
      const mx = Math.floor(cx);
      this.fillRect(mx - 10, y1 - 8, mx + 10, y1 - 6, Material.BRICK);
      this.fillRect(mx - 7, y1 - 11, mx + 7, y1 - 8, Material.BRICK);
      this.fillRect(mx - 4, y1 - 14, mx + 4, y1 - 11, Material.BRICK);
      // 地面
      this.fillRect(x0, y1 - 3, x1, y1, Material.RUIN_STONE);
    } else if (kind === 'rift') {
      /* 时空裂隙：中央纵向断口 + 两侧阶梯平台 */
      const mx = Math.floor((x0 + x1) / 2);
      const gap = 5;
      for (let y = y0; y <= y1; y++) {
        for (let x = mx - gap; x <= mx + gap; x++) {
          if (this.inBounds(x, y)) this.cells[this.idx(x, y)] = Material.EMPTY;
        }
      }
      // 两侧平台，逐层向内错位
      const plats = 5;
      for (let i = 0; i < plats; i++) {
        const py = y0 + 6 + i * Math.floor((h - 12) / plats);
        const pw = Math.max(6, Math.floor((w / 2) * (0.35 + (i % 2) * 0.2)));
        this.fillRect(x0 + 2, py, x0 + 2 + pw, py + 3, Material.RUIN_STONE);
        this.fillRect(x1 - 2 - pw, py + 4, x1 - 2, py + 7, Material.RUIN_STONE);
      }
      // 裂隙边缘的竖直残柱
      for (let y = y0 + 4; y < y1 - 4; y += 14) {
        this.fillRect(mx - gap - 2, y, mx - gap - 1, y + 6, Material.BRICK);
        this.fillRect(mx + gap + 1, y + 3, mx + gap + 2, y + 9, Material.BRICK);
      }
    } else {
      /* 异次元穹顶：椭圆壳 + 同心环 */
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const rx = (x1 - x0) / 2;
      const ry = (y1 - y0) / 2;
      for (let a = 0; a < Math.PI * 2; a += 0.008) {
        for (const shell of [0.98, 0.9, 0.62, 0.34]) {
          const px = Math.round(cx + Math.cos(a) * rx * shell);
          const py = Math.round(cy + Math.sin(a) * ry * shell);
          if (this.inBounds(px, py)) {
            this.cells[this.idx(px, py)] = shell > 0.8 ? Material.RUIN_STONE : Material.BRICK;
          }
        }
      }
      // 中央悬浮祭坛
      this.fillRect(Math.floor(cx) - 5, Math.floor(cy) - 2, Math.floor(cx) + 5, Math.floor(cy) + 2, Material.BRICK);
    }
  }

  /* 在一个矩形范围内找一个可站立点（本格不实心、正下方实心） */
  private findStandable(cx: number, cy: number, span = 14): GridPoint | null {
    for (let r = 0; r <= span; r++) {
      for (const [dx, dy] of [[0, r], [r, 0], [-r, 0], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (gx < 6 || gx >= this.width - 6 || gy < 6 || gy >= this.height - 6) continue;
        const here = this.get(gx, gy);
        const liquid =
          here === Material.WATER || here === Material.OIL || here === Material.ACID || here === Material.FIRE;
        if (!liquid && !this.isSolid(gx, gy) && this.isSolid(gx, gy + 1)) return { x: gx, y: gy };
      }
    }
    return null;
  }

  /* ── 空腔裁决 ────────────────────────────────────────────────
     生成过程中有七八个步骤都在"挖"（CA、房间、建筑、走廊、出生腔、元素池），
     每一步都只负责自己那片，没有人负责"其余保持实心"，于是堆出一地真空。

     这里把方向反过来：从"合法种子"出发做洪水填充，凡是填不到的孤立空腔
     一律回填成岩体。小于 40 格的缝隙保留，作为天然岩层的呼吸感。 */
  private refillIsolatedVoids(): void {
    const size = this.width * this.height;
    const keep = new Uint8Array(size);
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;

    const pushSeed = (gx: number, gy: number) => {
      if (!this.inBounds(gx, gy)) return;
      const i = gy * this.width + gx;
      if (keep[i]) return;
      const m = this.cells[i];
      if (m !== Material.EMPTY) return;
      keep[i] = 1;
      queue[tail++] = i;
    };

    /* 种子 1：三处端点 */
    pushSeed(this.spawnCell.x, this.spawnCell.y);
    pushSeed(this.portalCell.x, this.portalCell.y);
    pushSeed(this.vaultEntryCell.x, this.vaultEntryCell.y);

    /* 种子 2：建筑占地内的所有空格（含走廊与门洞） */
    for (const b of this.placedBuildings) {
      for (let y = b.gy - 2; y <= b.gy + b.h + 2; y++) {
        for (let x = b.gx - 3; x <= b.gx + b.w + 3; x++) pushSeed(x, y);
      }
    }

    /* 种子 3：元素池（液体所在格及其邻居） */
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const m = this.cells[y * this.width + x];
        if (m === Material.WATER || m === Material.OIL || m === Material.ACID) {
          pushSeed(x, y);
          pushSeed(x + 1, y);
          pushSeed(x - 1, y);
          pushSeed(x, y + 1);
          pushSeed(x, y - 1);
        }
      }
    }

    /* 8 邻域洪水填充 */
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % this.width;
      const cy = (cur - cx) / this.width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          pushSeed(cx + dx, cy + dy);
        }
      }
    }

    /* 未标记的孤立空腔：小于 40 格的保留（岩缝），其余填回岩体 */
    const seen = new Uint8Array(size);
    const pocket: number[] = [];
    for (let i = 0; i < size; i++) {
      if (keep[i] || seen[i] || this.cells[i] !== Material.EMPTY) continue;
      pocket.length = 0;
      let h2 = 0;
      let t2 = 0;
      queue[t2++] = i;
      seen[i] = 1;
      let x0 = this.width;
      let x1 = 0;
      let y0 = this.height;
      let y1 = 0;
      while (h2 < t2) {
        const cur = queue[h2++];
        pocket.push(cur);
        const cx = cur % this.width;
        const cy = (cur - cx) / this.width;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || nx >= this.width - 1 || ny < 1 || ny >= this.height - 1) continue;
            const ni = ny * this.width + nx;
            if (seen[ni] || this.cells[ni] !== Material.EMPTY) continue;
            seen[ni] = 1;
            queue[t2++] = ni;
          }
        }
      }
      /* 所有不可达的孤立空腔（含零碎小孔洞）统一填回岩体，消除岩壁上的蜂窝噪点 */
      const nearEdge = x0 <= 6 || y0 <= 6 || x1 >= this.width - 7 || y1 >= this.height - 7;
      if (!nearEdge) {
        for (const idx of pocket) this.cells[idx] = Material.DIRT;
      }
    }

    /* 清理悬浮在空腔里的零碎泥土残渣（< 18 格孤立 DIRT，不碰建筑砖石与基岩） */
    seen.fill(0);
    for (let i = 0; i < size; i++) {
      if (seen[i] || this.cells[i] !== Material.DIRT) continue;
      pocket.length = 0;
      let h2 = 0;
      let t2 = 0;
      queue[t2++] = i;
      seen[i] = 1;
      let touchesOtherSolid = false;
      while (h2 < t2) {
        const cur = queue[h2++];
        pocket.push(cur);
        const cx = cur % this.width;
        const cy = (cur - cx) / this.width;
        if (cx <= 5 || cy <= 5 || cx >= this.width - 6 || cy >= this.height - 6) touchesOtherSolid = true;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || nx >= this.width - 1 || ny < 1 || ny >= this.height - 1) continue;
            const ni = ny * this.width + nx;
            const nm = this.cells[ni];
            if (nm === Material.DIRT) {
              if (!seen[ni]) {
                seen[ni] = 1;
                queue[t2++] = ni;
              }
            } else if (nm === Material.BRICK || nm === Material.RUIN_STONE || nm === Material.WOOD || nm === Material.BEDROCK) {
              touchesOtherSolid = true;
            }
          }
        }
      }
      if (!touchesOtherSolid && pocket.length < 18) {
        for (const idx of pocket) this.cells[idx] = Material.EMPTY;
      }
    }
  }

  /* ── 环境适配：让建筑"从岩里长出来" ────────────────────────────
     上一版 scatterBuildings 先 carveBox(gx-1..gx+w, gy-1..gy+h+1) 再 stamp，
     等于在岩层里留了一圈方槽，从远处看就是"建筑被放进一个空盒子里"。

     这里在建筑 bbox 外 1~3 格的三层环上按距离回填局部地层材质：
     越近填得越满（0.85 / 0.55 / 0.25），填不上的保留 —— 于是边缘是碎的，
     不是一条直槽。门那一列与闸门附近留空，否则会把出口堵死。 */
  private consolidateAllBuildings(): void {
    const rand = mulberry32(((this.seed ^ (this.floor * 2654435761)) >>> 0) || 1);
    for (const b of this.placedBuildings) {
      this.consolidateAround(b, rand);
    }
  }

  private consolidateAround(
    b: { gx: number; gy: number; w: number; h: number },
    rand: () => number
  ): void {
    const fillRate = [0, 0.85, 0.55, 0.25];
    for (let ring = 1; ring <= 3; ring++) {
      const p = fillRate[ring];
      for (let gy = b.gy - ring; gy <= b.gy + b.h - 1 + ring; gy++) {
        for (let gx = b.gx - ring; gx <= b.gx + b.w - 1 + ring; gx++) {
          const onRing =
            gx === b.gx - ring ||
            gx === b.gx + b.w - 1 + ring ||
            gy === b.gy - ring ||
            gy === b.gy + b.h - 1 + ring;
          if (!onRing) continue;
          if (!this.inBounds(gx, gy)) continue;
          const i = this.idx(gx, gy);
          if (this.cells[i] !== Material.EMPTY) continue;
          /* 不往别的建筑内部填 */
          if (this.isInsideBuilding(gx, gy, 0)) continue;
          /* 门那一列、闸门、三个端点：一律留空 */
          const doorCx = b.gx + Math.floor(b.w / 2);
          if (gy >= b.gy + b.h - 1 && Math.abs(gx - doorCx) <= 6) continue;
          let nearGate = false;
          for (const g of this.gates) {
            if (gx >= g.gx - 2 && gx <= g.gx + g.w + 2 && gy >= g.gy - 2 && gy <= g.gy + g.h + 2) {
              nearGate = true;
              break;
            }
          }
          if (nearGate) continue;
          if (rand() > p) continue;
          this.cells[i] = this.localStrata(gx, gy);
        }
      }
    }
    this.dirty = true;
  }

  /* 局部地层：取该列最近的非空岩体材质，保证补出来的岩和周围同色系，
     而不是在 3 层石头上糊一块 1 层土。 */
  private localStrata(gx: number, gy: number, maxScan = 12): Material {
    for (let d = 1; d <= maxScan; d++) {
      const up = this.get(gx, gy - d);
      if (up === Material.DIRT || up === Material.RUIN_STONE || up === Material.BRICK) return up;
      const down = this.get(gx, gy + d);
      if (down === Material.DIRT || down === Material.RUIN_STONE || down === Material.BRICK) return down;
    }
    return floorStyle(this.floor).ground;
  }

  /* ── 装饰层 ───────────────────────────────────────────────────
     Noita 把建筑的细节放在一张 background PNG 里（柱、藤、草丛、砖纹），
     与碰撞完全无关。这里用稀疏的 DecorSprite 列表表达同一件事。

     投放依据是"内表面"：空腔格且四邻有实体。分三条带 ——
       顶面（上方实体）→ 吊链 / 矿灯 / 根系 / 垂缆 / 挂旗
       墙面（左右实体）→ 垂藤 / 灯托 / 竖管 / 阀轮 / 刮痕
       地面（下方实体）→ 碎石 / 格栅 / 刻痕 / 遗骸 / 晶簇
     种类由格坐标哈希决定，密度带一个按建筑抽取的小幅抖动，
     所以同 seed 同结果，且不会因为遍历顺序变化而变。 */
  private dressAllBuildings(): void {
    const fs = floorStyle(this.floor);
    const profile: DecorProfile = fs
      ? {
          kinds: fs.decor.kinds,
          density: fs.decor.density,
          maxPerBuilding: DEFAULT_DECOR_PROFILE.maxPerBuilding,
          tint: fs.decor.tint,
        }
      : DEFAULT_DECOR_PROFILE;
    for (const b of this.placedBuildings) {
      /* 每栋建筑一条独立随机流：装饰数量变化不会影响任何别的建筑 */
      const rand = mulberry32(((this.seed ^ (b.gx * 73856093) ^ (b.gy * 19349663) ^ this.floor) >>> 0) || 1);
      this.dressBuilding(rand, b, profile);
    }
  }

  private dressBuilding(
    rand: () => number,
    b: { id: string; gx: number; gy: number; w: number; h: number },
    profile: DecorProfile
  ): void {
    if (profile.maxPerBuilding <= 0 || profile.density <= 0) return;
    const x0 = Math.max(5, b.gx);
    const y0 = Math.max(5, b.gy);
    const x1 = Math.min(this.width - 6, b.gx + b.w);
    const y1 = Math.min(this.height - 6, b.gy + b.h);
    if (x1 - x0 < 4 || y1 - y0 < 4) return;

    /* 门 / 闸门 / 三个端点附近留空：装饰不许挡住交互提示 */
    const blocked: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const g of this.gates) {
      blocked.push({ x0: g.gx - 3, y0: g.gy - 3, x1: g.gx + g.w + 3, y1: g.gy + g.h + 3 });
    }
    for (const p of [this.spawnCell, this.portalCell, this.vaultEntryCell]) {
      blocked.push({ x0: p.x - 4, y0: p.y - 4, x1: p.x + 4, y1: p.y + 4 });
    }
    const isBlocked = (gx: number, gy: number): boolean => {
      for (const r of blocked) {
        if (gx >= r.x0 && gx <= r.x1 && gy >= r.y0 && gy <= r.y1) return true;
      }
      return false;
    };

    /* 1. 收集内表面候选 */
    const ceilingCells: { x: number; y: number }[] = [];
    const wallCells: { x: number; y: number }[] = [];
    const floorCells: { x: number; y: number }[] = [];
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        if (this.cells[this.idx(gx, gy)] !== Material.EMPTY) continue;
        const up = this.isSolid(gx, gy - 1);
        const down = this.isSolid(gx, gy + 1);
        const left = this.isSolid(gx - 1, gy);
        const right = this.isSolid(gx + 1, gy);
        if (!up && !down && !left && !right) continue;
        if (up) ceilingCells.push({ x: gx, y: gy });
        else if (down) floorCells.push({ x: gx, y: gy });
        else wallCells.push({ x: gx, y: gy });
      }
    }

    /* 2. 三条带依次投放 */
    const density = profile.density * (0.75 + rand() * 0.5);
    const bands: { anchor: 'ceiling' | 'wall' | 'floor'; pool: DecorKind[]; cells: { x: number; y: number }[] }[] = [
      { anchor: 'ceiling', pool: DECOR_BANDS.ceiling, cells: ceilingCells },
      { anchor: 'wall', pool: DECOR_BANDS.wall, cells: wallCells },
      { anchor: 'floor', pool: DECOR_BANDS.floor, cells: floorCells },
    ];
    const occupied = new Set<number>();
    let placed = 0;

    for (const band of bands) {
      if (placed >= profile.maxPerBuilding) break;
      const pool = band.pool.filter((k) => profile.kinds.includes(k));
      if (pool.length === 0) continue;
      for (const cell of band.cells) {
        if (placed >= profile.maxPerBuilding) break;
        const hash = ((cell.x * 73856093) ^ (cell.y * 19349663)) >>> 0;
        if ((hash % 1000) / 1000 > density) continue;
        if (isBlocked(cell.x, cell.y)) continue;

        const kind = pool[hash % pool.length];
        const size = decorSize(kind);
        const ax = cell.x - Math.floor(size.w / 2);
        const ay =
          band.anchor === 'ceiling'
            ? cell.y
            : band.anchor === 'floor'
              ? cell.y - size.h + 1
              : cell.y - Math.floor(size.h / 2);

        /* 每一格都必须是空腔、未占用、且不在禁区 —— 否则整条丢弃 */
        let ok = true;
        for (let r = 0; r < size.h && ok; r++) {
          for (let c = 0; c < size.w; c++) {
            if (!decorCharAt(kind, r, c)) continue;
            const px = ax + c;
            const py = ay + r;
            if (px < 5 || px >= this.width - 5 || py < 5 || py >= this.height - 5) {
              ok = false;
              break;
            }
            const pi = this.idx(px, py);
            if (this.cells[pi] !== Material.EMPTY || occupied.has(pi) || isBlocked(px, py)) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;

        for (let r = 0; r < size.h; r++) {
          for (let c = 0; c < size.w; c++) {
            if (!decorCharAt(kind, r, c)) continue;
            occupied.add(this.idx(ax + c, ay + r));
          }
        }
        this.decor.push({
          gx: ax,
          gy: ay,
          kind,
          /* 顶面与墙面偏暗（贴墙），地面与机械偏亮（受光） */
          layer: band.anchor === 'ceiling' ? 'back' : band.anchor === 'wall' ? 'back' : 'front',
          tint: profile.tint,
          buildingId: b.id,
        });
        placed++;
      }
    }
  }

  /* 某个格子是否落在已放置建筑的占地内（含外扩 margin） */
  isInsideBuilding(gx: number, gy: number, margin = 2): boolean {
    for (const b of this.placedBuildings) {
      if (
        gx >= b.gx - margin && gx <= b.gx + b.w + margin &&
        gy >= b.gy - margin && gy <= b.gy + b.h + margin
      ) {
        return true;
      }
    }
    return false;
  }

  /* 把三个端点绑到建筑上：出生点=最大那栋的门口，传送门=最远那栋，密室=第三栋。
     没有建筑时保持原有写死坐标。 */
  private anchorEndpoints(floor: number): void {
    /* 第 1 层固定：新手第一次下潜要有个稳定的起点 */
    if (floor === 1) {
      this.spawnCell = { x: 144, y: 38 };
      return;
    }
    const list = this.placedBuildings.filter((b) => b.w < this.width * 0.6);
    if (list.length === 0) return;

    const area = (b: { w: number; h: number }) => b.w * b.h;
    const dist = (b: { gx: number; gy: number; w: number; h: number }) =>
      Math.hypot(b.gx + b.w / 2 - this.spawnCell.x, b.gy + b.h / 2 - this.spawnCell.y);

    const home = [...list].sort((a, b) => area(b) - area(a))[0];
    const spawn = this.findStandable(
      Math.floor(home.gx + home.w / 2),
      home.gy + home.h - 2,
      18
    );
    if (spawn) this.spawnCell = spawn;

    const ordered = [...list].filter((b) => b !== home).sort((a, b) => dist(b) - dist(a));
    if (ordered[0]) {
      const portal = this.findStandable(
        Math.floor(ordered[0].gx + ordered[0].w / 2),
        ordered[0].gy + ordered[0].h - 2,
        16
      );
      if (portal) this.portalCell = portal;
    }
    if (ordered[1]) {
      const vault = this.findStandable(
        Math.floor(ordered[1].gx + ordered[1].w / 2),
        ordered[1].gy + ordered[1].h - 2,
        14
      );
      if (vault) this.vaultEntryCell = vault;
    }
  }

  /* 按层权重在岩层里随机嵌建筑：先挖一个矩形空腔，再把模板写进去 */
  private scatterBuildings(rand: () => number, floor: number, count: number): void {
    const pool = FLOOR_BUILDINGS[floor]?.underground ?? [];
    if (pool.length === 0) return;
    /* 大场景按权重抽一次，但保证至少出现一个 —— 它们是这一层的"地标" */
    const bigPool = pool.filter((p) => BIG_SCENES.includes(p.id));
    const queue: { id: string; weight: number }[] = [];
    if (bigPool.length > 0) {
      const bigId = pickBuilding(bigPool, rand);
      if (bigId) queue.push({ id: bigId, weight: 1 });
    }
    const normalPool = pool.filter((p) => !BIG_SCENES.includes(p.id));
    for (let n = 0; n < count; n++) {
      queue.push({ id: pickBuilding(normalPool, rand) ?? '', weight: 1 });
    }

    for (const item of queue) {
      const id = item.id;
      if (!id) continue;
      const tpl = ALL_BUILDINGS[id];
      if (!tpl) continue;

      /* 地标建筑：程序化生成，尺寸是字符矩阵的 2~3 倍 */
      const GRAND: Record<string, { kind: 'palace' | 'rift' | 'dome'; w: number; h: number }> = {
        grand_palace: { kind: 'palace', w: 216, h: 96 },
        time_rift: { kind: 'rift', w: 196, h: 120 },
        alien_dome: { kind: 'dome', w: 184, h: 108 },
      };
      const grand = GRAND[id];
      if (grand) {
        const gx2 = 10 + Math.floor(rand() * (this.width - 20 - grand.w));
        const gy2 = 56 + Math.floor(rand() * (this.height - 120 - grand.h));
        if (gx2 + grand.w < this.width - 6 && gy2 + grand.h < this.height - 6) {
          if (grand.kind === 'palace') {
            /* 宫殿走模块装配：柱对梁、梁对顶、门对拱、竖井带梯 */
            this.carveBox(gx2 + 40, gy2 - 6, gx2 + grand.w + 48, gy2 + grand.h + 4);
            /* 轮廓腐蚀的安全网：先存这一块，剪影读不出来就整体回滚。
               宁可要一个方盒子，也不要一个读不懂的形状。 */
            const guard = { x0: gx2 + 34, y0: gy2 - 34, x1: gx2 + grand.w + 54, y1: gy2 + grand.h + 12 };
            const backup = this.snapshotRect(guard);
            /* 腐蚀与装饰必须用【独立随机流】：它们消耗的次数会随内部实现变化，
               如果借用 scatterBuildings 的 rand，后面那些小建筑的位置就会跟着漂移，
               甚至漂到宫殿头上把它挖穿。按建筑坐标派生，位置就永远稳定。 */
            const erand = mulberry32(((this.seed ^ (gx2 * 73856093) ^ (gy2 * 19349663)) >>> 0) || 1);
            /* 本层风格：决定用哪种柱、哪种拱、哪种梁、腐蚀多狠 */
            const fs = floorStyle(floor);
            const roomStyle: RoomStyle = {
              pillar: fs.modules.pillar,
              arch: fs.modules.arch,
              beam: fs.modules.beam,
              plinth: fs.modules.plinth,
              erosion: fs.erosion,
            };
            const box = this.buildAssembledHall(gx2 + 44, gy2, grand.w, grand.h, erand, roomStyle);
            /* bbox 包住两侧墙的最外沿（墙在 x-1 与 x-2 两列）。
               已知残留：1189 栋里约 4 例（0.3%）宫殿的左/顶墙会被打出缺口，
               报 NO_LEFT_WALL / NO_CEILING。这是 warn 级开发断言，不阻断玩法；
               试过"重砌外壳"的修法，会把房间之间的走廊口一并封死，
               连通性立刻断掉 —— 比原问题更严重，所以退回 warn。 */
            const bbox = { id, gx: gx2 + 42, gy: box.gy, w: grand.w + 4, h: box.gh };
            if (!checkBuildingSilhouette(this, bbox).ok) {
              this.restoreRect(guard, backup);
              // eslint-disable-next-line no-console
              console.warn('[erosion] 剪影不可读，已回滚', id, 'floor', floor);
            }
            this.placedBuildings.push(bbox);
          } else {
            this.buildGrandScene(grand.kind, gx2, gy2, grand.w, grand.h);
            this.placedBuildings.push({ id, gx: gx2, gy: gy2, w: grand.w, h: grand.h });
          }
        }
        continue;
      }

      const w = Math.max(...tpl.rows.map((r) => r.length));
      const h = tpl.rows.length;
      const gx = 8 + Math.floor(rand() * (this.width - 16 - w));
      const gy = 60 + Math.floor(rand() * (this.height - 120 - h));
      if (gx + w >= this.width - 6 || gy + h >= this.height - 6) continue;
      /* 避开三处关键点：出生点、传送门、遗迹密室入口 */
      const cxw = gx + w / 2;
      const cyw = gy + h / 2;
      const tooClose =
        Math.hypot(cxw - this.spawnCell.x, cyw - this.spawnCell.y) < 46 ||
        Math.hypot(cxw - this.portalCell.x, cyw - this.portalCell.y) < 46 ||
        Math.hypot(cxw - this.vaultEntryCell.x, cyw - this.vaultEntryCell.y) < 40;
      if (tooClose) continue;
      /* 不许压到已有建筑上：上一版会出现"小房子挖穿宫殿地板"的情况。
         宁可少放一栋，也不要两栋互相啃。 */
      let overlaps = false;
      for (const other of this.placedBuildings) {
        if (
          gx - 2 < other.gx + other.w &&
          gx + w + 2 > other.gx &&
          gy - 2 < other.gy + other.h &&
          gy + h + 2 > other.gy
        ) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      /* 只清 1 格，够露出来就行；清太多会在地图上留下真空地带 */
      this.carveBox(gx - 1, gy - 1, gx + w, gy + h + 1);
      this.stampTemplate(gx + Math.floor(w / 2), gy + h - 1, tpl);
    }
  }

  private stampMinehouse(cx: number, groundY: number): void {
    this.stampTemplate(cx, groundY, ALL_BUILDINGS.minehouse);
  }

  
  private stampRuinGate(cx: number, groundY: number): void {
    this.stampTemplate(cx, groundY, ALL_BUILDINGS.ruin_gate);
  }

  
  private stampWatchtower(cx: number, groundY: number): void {
    this.stampTemplate(cx, groundY, ALL_BUILDINGS.watchtower);
  }

  
  private stampRuinShrine(cx: number, groundY: number): void {
    this.stampTemplate(cx, groundY, ALL_BUILDINGS.ruin_shrine);
  }

  
  private stampWoodBridge(startX: number, y: number, length: number): void {
    this.carveBox(startX, y - 10, startX + length, y - 1);
    this.fillRect(startX, y, startX + length, y + 2, Material.WOOD);
  }

  private carveBox(x0: number, y0: number, x1: number, y1: number): void {
    const minX = Math.max(4, x0);
    const maxX = Math.min(this.width - 5, x1);
    const minY = Math.max(4, y0);
    const maxY = Math.min(this.height - 5, y1);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        this.cells[y * this.width + x] = Material.EMPTY;
      }
    }
  }

  /* minRadius：穿过建筑时的最小半径。
     默认 1（自动连通性修复用，挖一个窄门洞就够）；
     付款买的那条路必须给 3 —— 玩家碰撞盒是 14×22px = 4×6 格，
     radius 1 只有 3 格净高，挖出来人是走不过去的。 */
  carveCorridor(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    minRadius = 1
  ): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(x0 + (x1 - x0) * t);
      const cy = Math.round(y0 + (y1 - y0) * t);
      /* 走廊穿过建筑时只挖一条窄门洞，别把整栋推平 */
      const inBuilding = this.isInsideBuilding(cx, cy, 0);
      const r = inBuilding ? minRadius : radius;
      const rr = r * r;
      const rCeil = Math.ceil(r);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          if (dx * dx + dy * dy <= rr) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx >= 2 && nx < this.width - 2 && ny >= 2 && ny < this.height - 2) {
              this.cells[ny * this.width + nx] = Material.EMPTY;
            }
          }
        }
      }
    }
    this.wakeAllChunks();
    this.dirty = true;
  }


  /* ── 玩家碰撞盒能不能站在这 ──────────────────────────────────
     14×22px、1 格 = 4px → 4 格宽 × 6 格高。gy 是"脚所在格"。 */
  fitsPlayerBox(gx: number, gy: number): boolean {
    if (gx < 2 || gx + PLAYER_BOX_W >= this.width - 2) return false;
    if (gy < PLAYER_BOX_H || gy >= this.height - 3) return false;
    for (let y = gy - PLAYER_BOX_H + 1; y <= gy; y++) {
      for (let x = gx; x < gx + PLAYER_BOX_W; x++) {
        if (isSolidMaterial(this.cells[y * this.width + x] as Material)) return false;
      }
    }
    return true;
  }

  /* ── 下行者卖的那条路 ────────────────────────────────────────
     四次改版的完整教训（写在这里，免得下一个人再走一遍）：

       v21a「挖一条 9 格宽地道」—— 宫殿被削掉 42% 的实体，剪影读不出来；
       v21b「只在现存洞穴里找路」—— 4×6 碰撞盒做网格 BFS，几乎全找不到；
       v21c「三段折线避让」—— 横跨 1024 格的长直线必然压过建筑，全被拒；
       v21d「粗网格 A* 绕开建筑再挖」—— A* 找到路了，但下行者站在地标里，
             走廊必须从建筑内部穿出去，那栋建筑仍然掉 30%。

     **结论：产品定义错了，不是实现错了。**
     玩家真正缺的不是"多一条通道"，是"井梯在哪"——
     4096×2560 的洞里找传送门才是痛点。所以他卖的是**路线**，不是**隧道**：

       · 一格地形都不动（A* 的结果只用来放路灯）；
       · 冷蓝路灯沿路线铺出去，玩家顺着灯走；
       · 雷达上画一条冷蓝虚线，远处也能看见方向。

     plan / reveal 共用同一个 router，报价与实物不可能不一致。 */
  planPaidPath(fromGx: number, fromGy: number): PaidPathPlan | null {
    const ex = this.portalCell.x;
    const ey = this.portalCell.y - 6;
    if (!this.inBounds(fromGx, fromGy + 4)) return null;

    /* 起点先"请出建筑"：从地标内部一路挖出去必然削墙，
       而他指路完全可以站在门口指。 */
    const exit = this.stepOutsideBuildings({ x: fromGx, y: fromGy + 4 });
    if (!exit) return null;
    const sx = exit.x;
    const sy = exit.y;

    const waypoints = this.routeAroundBuildings({ x: sx, y: sy }, { x: ex, y: ey });
    if (!waypoints) return null;
    let steps = 0;
    for (let i = 1; i < waypoints.length; i++) {
      const a = waypoints[i - 1];
      const b = waypoints[i];
      steps += Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    }
    const crossed = new Set<string>();
    for (const p of waypoints) {
      const id = this.buildingAt(p.x, p.y);
      if (id) crossed.add(id);
    }
    return {
      sx,
      sy,
      ex,
      ey,
      waypoints,
      steps,
      lampStep: 16,
      lamps: 0,
      buildingsCrossed: [...crossed],
    };
  }

  /* 真落地：沿路线铺冷蓝路灯 + 记下航线供雷达使用。**不改一格地形。** */
  carvePaidPath(fromGx: number, fromGy: number): PaidPathPlan | null {
    const plan = this.planPaidPath(fromGx, fromGy);
    if (!plan) return null;
    const pts = plan.waypoints;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
      for (let sIdx = 0; sIdx <= len; sIdx++) {
        acc++;
        if (acc % plan.lampStep !== 0) continue;
        const t = sIdx / len;
        const cx = Math.round(a.x + (b.x - a.x) * t);
        const cy = Math.round(a.y + (b.y - a.y) * t);
        /* 挂在路两侧的壁上；找不到空位就跳过，不为对称硬塞 */
        for (const [ox, oy] of [[3, 0], [-3, 0], [0, -3], [3, -2], [-3, -2]] as [number, number][]) {
          const gx = cx + ox;
          const gy = cy + oy;
          if (gx < 6 || gx >= this.width - 6 || gy < 6 || gy >= this.height - 6) continue;
          if (this.cells[this.idx(gx, gy)] !== Material.EMPTY) continue;
          if (this.decor.some((d) => d.gx === gx && d.gy === gy)) continue;
          this.decor.push({ gx, gy, kind: 'path_lamp', layer: 'front', tint: 1 });
          plan.lamps++;
          break;
        }
      }
    }
    /* 雷达航线：Renderer 直接读这个数组画虚线 */
    this.paidRoute = pts;
    this.dirty = true;
    return plan;
  }

  /* 真落地：沿折线逐段挖（半径 4.5 → 净高 9 格），并挂冷蓝路灯。
     因为路线已经绕开建筑，穿墙分支实际不会被触发。 */


  /* 把一个落在建筑内部的点，沿"离建筑中心最近的方向"推到建筑外 4 格。
     推不出去（被更大的建筑套住）就逐圈外扩找第一个不在任何建筑里的点。 */
  private stepOutsideBuildings(p: GridPoint): GridPoint | null {
    const inside = this.placedBuildings.find(
      (b) => p.x >= b.gx && p.x <= b.gx + b.w && p.y >= b.gy && p.y <= b.gy + b.h
    );
    if (!inside) return p;
    const cx = inside.gx + inside.w / 2;
    const cy = inside.gy + inside.h / 2;
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    for (const push of [4, 8, 14, 22, 34]) {
      const nx = Math.round(p.x + (dx / len) * (Math.max(inside.w, inside.h) / 2 + push));
      const ny = Math.round(p.y + (dy / len) * (Math.max(inside.w, inside.h) / 2 + push));
      if (nx < 8 || nx >= this.width - 8 || ny < 8 || ny >= this.height - 8) continue;
      if (this.buildingAt(nx, ny)) continue;
      /* 必须是空的：落在实心岩里的话，走廊起点等于埋在石头里 */
      if (this.isSolid(nx, ny)) continue;
      return { x: nx, y: ny };
    }
    for (let r = 2; r <= 40; r += 2) {
      for (let dy2 = -r; dy2 <= r; dy2 += 2) {
        for (let dx2 = -r; dx2 <= r; dx2 += 2) {
          if (Math.max(Math.abs(dx2), Math.abs(dy2)) !== r) continue;
          const nx = p.x + dx2;
          const ny = p.y + dy2;
          if (nx < 8 || nx >= this.width - 8 || ny < 8 || ny >= this.height - 8) continue;
          if (this.buildingAt(nx, ny)) continue;
          if (this.isSolid(nx, ny)) continue;
          return { x: nx, y: ny };
        }
      }
    }
    return null;
  }

  /* 粗网格 A*：6 格一个节点，建筑外扩 2 格为障碍。
     返回从起点到终点的折线（含首尾），找不到返回 null。
     粗网格的意义：走廊本身有 9 格净高，没必要按 1 格精度规划。 */
  private routeAroundBuildings(
    start: GridPoint,
    goal: GridPoint,
    pad = 7
  ): GridPoint[] | null {
    const S = 6;
    const cw = Math.floor((this.width - 8) / S);
    const ch = Math.floor((this.height - 8) / S);
    const toCell = (p: GridPoint) => ({
      cx: Math.min(cw - 1, Math.max(0, Math.floor((p.x - 4) / S))),
      cy: Math.min(ch - 1, Math.max(0, Math.floor((p.y - 4) / S))),
    });
    const toGrid = (cx: number, cy: number): GridPoint => ({
      x: Math.min(this.width - 6, Math.max(6, 4 + cx * S + (S >> 1))),
      y: Math.min(this.height - 6, Math.max(6, 4 + cy * S + (S >> 1))),
    });

    /* 障碍表：建筑外扩 PAD 格内都不可走。
       PAD 必须 ≥ 走廊半径（4.5）+ 1，否则走廊"擦边"过去还是会啃掉建筑。 */
    const PAD = pad;
    const blocked = new Uint8Array(cw * ch);
    for (const b of this.placedBuildings) {
      const x0 = Math.max(0, Math.floor((b.gx - PAD - 4) / S));
      const x1 = Math.min(cw - 1, Math.floor((b.gx + b.w + PAD - 4) / S));
      const y0 = Math.max(0, Math.floor((b.gy - PAD - 4) / S));
      const y1 = Math.min(ch - 1, Math.floor((b.gy + b.h + PAD - 4) / S));
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) blocked[cy * cw + cx] = 1;
      }
    }

    const a = toCell(start);
    const z = toCell(goal);
    /* 起终点被围住时，就近找一个空块 */
    const freeNear = (c: { cx: number; cy: number }) => {
      if (!blocked[c.cy * cw + c.cx]) return c;
      for (let r = 1; r <= 4; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const nx = c.cx + dx;
            const ny = c.cy + dy;
            if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
            if (!blocked[ny * cw + nx]) return { cx: nx, cy: ny };
          }
        }
      }
      return null;
    };
    const aFree = freeNear(a);
    const zFree = freeNear(z);
    if (!aFree || !zFree) return null;

    /* A*：8 邻接，对角代价 1.414 */
    const total = cw * ch;
    const gScore = new Float64Array(total).fill(Infinity);
    const prev = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const startIdx = aFree.cy * cw + aFree.cx;
    const goalIdx = zFree.cy * cw + zFree.cx;
    const h = (i: number) => {
      const cx = i % cw;
      const cy = (i / cw) | 0;
      return Math.abs(cx - zFree.cx) + Math.abs(cy - zFree.cy);
    };
    gScore[startIdx] = 0;
    /* 小根堆用"每轮线性扫最小"替代：18000 个节点、打开集通常几千，够快 */
    const open: number[] = [startIdx];
    const inOpen = new Uint8Array(total);
    inOpen[startIdx] = 1;
    let found = false;
    let guard = 0;
    while (open.length > 0 && guard < 30000) {
      guard++;
      let bi = 0;
      let bf = Infinity;
      for (let i = 0; i < open.length; i++) {
        const f = gScore[open[i]] + h(open[i]);
        if (f < bf) {
          bf = f;
          bi = i;
        }
      }
      const cur = open.splice(bi, 1)[0];
      inOpen[cur] = 0;
      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % cw;
      const cy = (cur / cw) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
          const ni = ny * cw + nx;
          if (blocked[ni] || closed[ni]) continue;
          const cost = dx === 0 || dy === 0 ? 1 : 1.4142;
          const ng = gScore[cur] + cost;
          if (ng < gScore[ni]) {
            gScore[ni] = ng;
            prev[ni] = cur;
            if (!inOpen[ni]) {
              inOpen[ni] = 1;
              open.push(ni);
            }
          }
        }
      }
    }
    if (!found) return null;

    /* 回溯 + 简化：去掉共线的中间点，减少 carve 次数 */
    const cells: number[] = [];
    let at = goalIdx;
    while (at !== -1) {
      cells.push(at);
      if (at === startIdx) break;
      at = prev[at];
    }
    cells.reverse();
    const pts: GridPoint[] = cells.map((i) => toGrid(i % cw, (i / cw) | 0));
    pts[0] = start;
    pts[pts.length - 1] = goal;
    const simplified: GridPoint[] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = simplified[simplified.length - 1];
      const c = pts[i];
      const n = pts[i + 1];
      const dx1 = c.x - p.x;
      const dy1 = c.y - p.y;
      const dx2 = n.x - c.x;
      const dy2 = n.y - c.y;
      const collinear = dx1 * dy2 === dy1 * dx2 && dx1 * dx2 + dy1 * dy2 >= 0;
      if (collinear) continue;
      simplified.push(c);
    }
    simplified.push(pts[pts.length - 1]);
    return simplified;
  }



  /* 在给定点附近找第一个"玩家站得住"的格子（半径 6 格内，由近及远） */
  nearestStandable(gx: number, gy: number): GridPoint | null {
    if (this.fitsPlayerBox(gx, gy)) return { x: gx, y: gy };
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = gx + dx;
          const ny = gy + dy;
          if (this.fitsPlayerBox(nx, ny)) return { x: nx, y: ny };
        }
      }
    }
    return null;
  }



  /* 这个格子属于哪栋建筑（只认最外层命中的那栋） */
  buildingAt(gx: number, gy: number): string | null {
    for (const b of this.placedBuildings) {
      if (gx >= b.gx && gx <= b.gx + b.w && gy >= b.gy && gy <= b.gy + b.h) return b.id;
    }
    return null;
  }

  isConnected(startX: number, startY: number, endX: number, endY: number): boolean {
    if (this.isSolid(startX, startY) || this.isSolid(endX, endY)) return false;

    this.bfsVisited.fill(0);
    const startIdx = this.idx(startX, startY);
    const endIdx = this.idx(endX, endY);
    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = startIdx;
    this.bfsVisited[startIdx] = 1;

    while (head < tail) {
      const curr = this.bfsQueue[head++];
      if (curr === endIdx) return true;
      const cx = curr % this.width;
      const cy = (curr - cx) / this.width;

      // 4-neighbor expansion
      const n1 = curr - 1;
      if (cx > 0 && !this.bfsVisited[n1] && !this.isSolid(cx - 1, cy)) {
        this.bfsVisited[n1] = 1;
        this.bfsQueue[tail++] = n1;
      }
      const n2 = curr + 1;
      if (cx + 1 < this.width && !this.bfsVisited[n2] && !this.isSolid(cx + 1, cy)) {
        this.bfsVisited[n2] = 1;
        this.bfsQueue[tail++] = n2;
      }
      const n3 = curr - this.width;
      if (cy > 0 && !this.bfsVisited[n3] && !this.isSolid(cx, cy - 1)) {
        this.bfsVisited[n3] = 1;
        this.bfsQueue[tail++] = n3;
      }
      const n4 = curr + this.width;
      if (cy + 1 < this.height && !this.bfsVisited[n4] && !this.isSolid(cx, cy + 1)) {
        this.bfsVisited[n4] = 1;
        this.bfsQueue[tail++] = n4;
      }
    }

    return false;
  }

  destroyCircle(gx: number, gy: number, radius: number): number {
    if (radius <= 0) return 0;
    const rCeil = Math.ceil(radius);
    const r2 = radius * radius;
    let destroyed = 0;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const i = ny * this.width + nx;
        if (isDestructibleMaterial(this.cells[i] as Material)) {
          this.cells[i] = Material.EMPTY;
          this.life[i] = 0;
          destroyed++;
        }
      }
    }
    if (destroyed > 0) {
      this.wakeRect(gx - rCeil, gy - rCeil, gx + rCeil, gy + rCeil);
      this.dirty = true;
    }
    return destroyed;
  }

  spawnElementCircle(gx: number, gy: number, radius: number, mat: Material, lifeVal = 0): number {
    if (radius <= 0) return 0;
    const rCeil = Math.ceil(radius);
    const r2 = radius * radius;
    let spawned = 0;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 2 || nx >= this.width - 2 || ny < 2 || ny >= this.height - 2) continue;
        const i = ny * this.width + nx;
        const cur = this.cells[i] as Material;
        if (cur === Material.EMPTY || cur === Material.STEAM || (mat === Material.FIRE && cur === Material.OIL)
          || (mat === Material.STEAM && cur === Material.WATER)) {
          this.cells[i] = mat;
          this.electrified[i] = 0;
          this.life[i] =
            lifeVal > 0
              ? lifeVal
              : mat === Material.FIRE
                ? 24 + ((nx * 13 + ny * 7) % 18)
                : mat === Material.STEAM
                  ? 32 + ((nx * 11 + ny * 5) % 20)
                  : 0;
          spawned++;
        }
      }
    }
    if (spawned > 0) {
      this.wakeRect(gx - rCeil, gy - rCeil, gx + rCeil, gy + rCeil);
      this.dirty = true;
    }
    return spawned;
  }
}