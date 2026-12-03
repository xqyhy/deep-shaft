import { MODULES, moduleCharToMaterial, ModuleSpec } from '../data/modules';
import { ErosionProfile, erodeRoomBoundary, ErosionSurface } from './SilhouetteErosion';
import { Material } from './types';

/* ===========================================================================
   房间装配器
   ---------------------------------------------------------------------------
   按知识块第 3、4 步：先定负空间（房间矩形），再用模块把它"撑住"——
   地面、压顶、两侧墙、柱、梁、拱、门，全部从模块库里取，不手画。

   这样加一种结构元素只需要往 modules.ts 加一条，所有建筑同时受益。
   =========================================================================== */

export interface RoomRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomOptions {
  /* 柱间距（格），0 表示不立柱 */
  colStep?: number;
  /* 是否在柱间架梁 */
  beams?: boolean;
  /* 门开在底边正中 */
  door?: boolean;
  /* 竖井位置（相对房间左边界的格数），null 表示没有 */
  shaftX?: number | null;
  /* 指定某一种柱，优先于 style */
  pillarId?: string;
  /* 顶是平顶还是拱 */
  archCeil?: boolean;
  /* 本层选件偏好（来自 FLOOR_STYLE.modules）。缺省时退回原来的固定模块 */
  style?: RoomStyle;
  /* 轮廓腐蚀：需要同时提供 rand 才生效 */
  erode?: boolean;
}

/* 结构选件的窄接口 —— 只包含 AssemblyBuilder 真正用到的字段，
   于是 floorStyle.ts 可以直接传进来，不需要反向依赖。 */
export interface RoomStyle {
  pillar?: string[];
  arch?: string[];
  beam?: string[];
  plinth?: string[];
  erosion?: ErosionProfile;
}

export class AssemblyBuilder {
  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly setCell: (gx: number, gy: number, m: Material) => void,
    private readonly pushGate?: (gx: number, gy: number, w: number, h: number, state: 'closed' | 'locked') => void,
    private readonly getCell?: (gx: number, gy: number) => Material,
    private readonly rand?: () => number
  ) {}

  private inBounds(gx: number, gy: number): boolean {
    return gx >= 4 && gx < this.width - 4 && gy >= 4 && gy < this.height - 4;
  }

  /* 从候选池里按权重抽一个存在的模块 id；池空或全非法则用 fallback。
     没有 rand 时取池中第一个 —— 保证测试环境可复现。 */
  private pickModule(pool: string[] | undefined, fallback: string): string {
    if (!pool || pool.length === 0) return fallback;
    const valid = pool.filter((id) => MODULES[id]);
    if (valid.length === 0) return fallback;
    if (!this.rand) return valid[0];
    return valid[Math.min(valid.length - 1, Math.floor(this.rand() * valid.length))];
  }

  /* 把房间自身的轮廓交给腐蚀器；没有 getCell 就整体跳过（只写不读的用法）。 */
  private erode(room: RoomRect, profile: ErosionProfile): void {
    if (!this.getCell || !this.rand) return;
    const surface: ErosionSurface = {
      width: this.width,
      height: this.height,
      get: (gx, gy) => this.getCell!(gx, gy),
      set: (gx, gy, m) => this.setCell(gx, gy, m),
    };
    erodeRoomBoundary(surface, room, this.rand, profile);
  }

  private putModule(spec: ModuleSpec, gx: number, gy: number): void {
    for (let r = 0; r < spec.rows.length; r++) {
      for (let c = 0; c < spec.rows[r].length; c++) {
        const m = moduleCharToMaterial(spec.rows[r][c]);
        if (m === null) continue;
        const px = gx + c;
        const py = gy + r;
        if (!this.inBounds(px, py)) continue;
        this.setCell(px, py, m);
      }
    }
  }

  /* 平铺一个模块：沿 x 或 y 重复填满给定长度 */
  private tileModule(spec: ModuleSpec, gx: number, gy: number, length: number): void {
    const size = spec.tile === 'x' ? spec.rows[0].length : spec.rows.length;
    if (size <= 0) return;
    const count = Math.ceil(length / size);
    for (let i = 0; i < count; i++) {
      if (spec.tile === 'x') this.putModule(spec, gx + i * size, gy);
      else this.putModule(spec, gx, gy + i * size);
    }
  }

  /* 装配一个房间 */
  buildRoom(room: RoomRect, opts: RoomOptions = {}): void {
    const { x, y, w, h } = room;
    const colStep = opts.colStep ?? 10;
    const pillar = MODULES[opts.pillarId ?? this.pickModule(opts.style?.pillar, 'pillar_brick')];
    const plinthId = this.pickModule(opts.style?.plinth, '');
    const plinth = plinthId ? MODULES[plinthId] : null;

    /* 1. 负空间：先挖空 */
    for (let gy = y; gy < y + h; gy++) {
      for (let gx = x; gx < x + w; gx++) {
        if (this.inBounds(gx, gy)) this.setCell(gx, gy, Material.EMPTY);
      }
    }

    /* 2. 地面：地板模块沿底边平铺（顶面受光由渲染层的剖面明暗负责） */
    const floorSpec = MODULES.floor_slab;
    const floorTop = y + h - floorSpec.rows.length;
    this.tileModule(floorSpec, x - 2, floorTop, w + 4);
    /* 地层再加厚一行，让"地板"有厚度 */
    for (let gx = x - 2; gx < x + w + 2; gx++) {
      if (this.inBounds(gx, floorTop + floorSpec.rows.length)) {
        this.setCell(gx, floorTop + floorSpec.rows.length, Material.RUIN_STONE);
      }
    }

    /* 3. 压顶 */
    const ceilSpec = opts.archCeil
      ? MODULES[this.pickModule(opts.style?.arch, 'arch_brick')] ?? MODULES.arch_brick
      : MODULES.ceiling_flat;
    this.tileModule(ceilSpec, x - 2, y - ceilSpec.rows.length, w + 4);
    /* 压顶再加一层岩体 */
    for (let gx = x - 2; gx < x + w + 2; gx++) {
      if (this.inBounds(gx, y - ceilSpec.rows.length - 1)) {
        this.setCell(gx, y - ceilSpec.rows.length - 1, Material.RUIN_STONE);
      }
    }

    /* 4. 两侧墙：2 格厚砖壁，内层亮、外层暗（由渲染层剖面明暗自动区分） */
    for (let gy = y; gy < y + h; gy++) {
      for (const wx of [x - 1, x - 2]) {
        if (this.inBounds(wx, gy)) this.setCell(wx, gy, Material.BRICK);
      }
      for (const wx of [x + w, x + w + 1]) {
        if (this.inBounds(wx, gy)) this.setCell(wx, gy, Material.BRICK);
      }
    }

    /* 5. 柱与梁：柱落在网格线上，梁跨在柱顶之间 */
    if (colStep > 0) {
      const pillars: number[] = [];
      for (let gx = x + colStep; gx < x + w - 2; gx += colStep) {
        pillars.push(gx);
        const ph = pillar.rows.length;
        /* 柱高留出压顶与梁的两行，让"柱对梁、梁对顶"读得出来 */
        const steps = Math.max(1, Math.floor((h - 6) / ph));
        for (let s = 0; s < steps; s++) {
          this.putModule(pillar, gx - Math.floor(pillar.rows[0].length / 2), y + s * ph);
        }
        /* 柱脚：柱基座落在离地板 1 格的位置，让柱子"站"实而不是插进地砖 */
        if (plinth) {
          const px = gx - Math.floor(plinth.rows[0].length / 2);
          const py = y + h - floorSpec.rows.length - plinth.rows.length;
          this.putModule(plinth, px, py);
        }
      }
      /* 梁：柱顶一行，横向连到下一根柱 */
      if (opts.beams !== false && pillars.length > 1) {
        for (let i = 0; i < pillars.length - 1; i++) {
          const from = pillars[i] + 3;
          const to = pillars[i + 1] - 3;
          if (to > from) {
            const beam = MODULES[this.pickModule(opts.style?.beam, 'beam_stone')] ?? MODULES.beam_stone;
            this.tileModule(beam, from, y + 1, to - from);
          }
        }
      }
    }

    /* 6. 门：底边正中，带门框 */
    if (opts.door !== false) {
      const door = MODULES.door_frame;
      const dx = x + Math.floor(w / 2) - Math.floor(door.rows[0].length / 2);
      const dy = y + h - door.rows.length;
      this.putModule(door, dx, dy);
    }

    /* 7. 竖井：贯穿天花板的通道，壁上挂梯子 */
    if (opts.shaftX !== null && opts.shaftX !== undefined) {
      const sx = x + opts.shaftX;
      for (let gy = y - 20; gy < y; gy++) {
        for (let dx = 0; dx < 3; dx++) {
          if (this.inBounds(sx + dx, gy)) this.setCell(sx + dx, gy, Material.EMPTY);
        }
      }
      for (let gy = y - 20; gy < y; gy += MODULES.ladder_wood.rows.length) {
        this.putModule(MODULES.ladder_wood, sx + 1, gy);
      }
    }

    /* 8. 轮廓腐蚀：只在外侧第 3~4 格环上做加减法，内部只垂钟乳、堆碎石。
          墙是 2 格厚，所以这一步永远不会把房间打穿。 */
    if (opts.erode) {
      this.erode(room, opts.style?.erosion ?? 'ruined');
    }
  }

  /* 一条走廊：只做地面、压顶、两侧墙 */
  buildCorridor(x: number, y: number, w: number, h = 8): void {
    this.buildRoom({ x, y, w, h }, { colStep: 0, door: false, beams: false });
  }

  /* 在走廊口装一扇门：用砖砌满，登记成 closed / locked */
  buildGate(x: number, y: number, w: number, h: number, locked: boolean): void {
    for (let gy = y; gy < y + h; gy++) {
      for (let gx = x; gx < x + w; gx++) {
        if (this.inBounds(gx, gy)) this.setCell(gx, gy, Material.BRICK);
      }
    }
    this.pushGate?.(x, y, w, h, locked ? 'locked' : 'closed');
  }
}
