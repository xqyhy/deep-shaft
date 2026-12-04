import { enemySprite, PROCEDURAL_ENEMIES, SPRITE_SCALE } from '../data/enemySprites';
import { drawWeaponSprite, WEAPON_SPRITES } from '../data/weaponSprites';
import { DECOR_PALETTE, DecorSprite, decorCharAt, decorSize, LIGHT_DECOR } from './Decor';
import { GridWorld } from './GridWorld';
import {
  BeamEffect,
  CELL_SIZE,
  ElementType,
  EnemyDef,
  FloatingText,
  HealthOrb,
  Material,
  Particle,
  StatusEffects,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WORLD_HEIGHT,
  WORLD_VIEW_HEIGHT,
  WORLD_VIEW_WIDTH,
  WORLD_WIDTH,
  WORLD_ZOOM,
  WorldProp,
} from './types';

export interface RenderPlayer {
  x: number;
  y: number;
  width: number;
  height: number;
  aimAngle: number;
  weaponColor: string;
  weaponId: string;
  jetpackActive: boolean;
  invulnTimer: number;
  statuses: StatusEffects;
}

export interface RenderEnemy {
  id: number;
  def: EnemyDef;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  hitFlash: number;
  statuses: StatusEffects;
  shieldHp: number;
  buried: boolean;
}

export interface RenderProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy: boolean;
  elements: ElementType[];
  radius: number;
  color: string;
}

export interface RenderState {
  world: GridWorld;
  player: RenderPlayer;
  enemies: RenderEnemy[];
  props: WorldProp[];
  healthOrbs: HealthOrb[];
  projectiles: RenderProjectile[];
  beams: BeamEffect[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  portalUnlocked: boolean;
  aimX: number;
  aimY: number;
  camera: { x: number; y: number };
  shakeOffset: { x: number; y: number };
  hurtFlash: number;
  time: number;
}

interface BiomeVisual {
  bgGrad: [string, string, string];
  farSil: string;
  midSil: string;
  ambientLight: [number, number, number];
  /* 6 阶岩体色带：[0]受光表壳 [1]上层岩 [2]主岩层 [3]暗部岩 [4]深核 [5]最暗外轮廓 */
  rockPal: readonly [number, number, number][];
  crustAccent: [number, number, number];
  oreColor: [number, number, number];
  brickHi: [number, number, number];
  brickMid: [number, number, number];
  brickLo: [number, number, number];
  brickMortar: [number, number, number];
  backWall: [number, number, number];
  backWallHi: [number, number, number];
  backWallLo: [number, number, number];
  alcoveBg: [number, number, number];
  timberHi: [number, number, number];
  timberMid: [number, number, number];
  timberLo: [number, number, number];
  lampRgb: [number, number, number];
  lampHex: string;
  shaftRgb: [number, number, number];
  bannerColor: string;
  bannerTrim: string;
  moteColor: string;
}

/* ── 六层地貌统一美术色表 ─────────────────────────────────────────
   全部按 2px 统一像素美术精度设计：岩层色阶 + 顶面风化壳 + 嵌入式矿脉 +
   斜角砌体砖 + 室内暗砖背墙 + 2D 动态光影环境底色。 */
const BIOME_VISUALS: Record<number, BiomeVisual> = {
  // 1 渗水油矿：暖褐砂岩 + 潮苔表壳 + 黄铁矿脉 + 暖木矿构
  1: {
    bgGrad: ['#08101d', '#101826', '#1c1510'],
    farSil: '#141d2b',
    midSil: '#1c2330',
    ambientLight: [148, 156, 176],
    rockPal: [
      [178, 138, 94],
      [146, 108, 72],
      [114, 82, 56],
      [86, 62, 46],
      [60, 44, 38],
      [28, 22, 24],
    ],
    crustAccent: [108, 132, 74],
    oreColor: [242, 188, 80],
    brickHi: [192, 152, 114],
    brickMid: [148, 112, 82],
    brickLo: [104, 76, 56],
    brickMortar: [52, 38, 32],
    backWall: [36, 32, 36],
    backWallHi: [48, 42, 46],
    backWallLo: [22, 19, 24],
    alcoveBg: [13, 15, 22],
    timberHi: [148, 100, 58],
    timberMid: [110, 72, 42],
    timberLo: [64, 42, 26],
    lampRgb: [255, 180, 66],
    lampHex: '#ffb442',
    shaftRgb: [255, 206, 114],
    bannerColor: '#8c2d2d',
    bannerTrim: '#d99b38',
    moteColor: 'rgba(255, 198, 104, 0.36)',
  },
  // 2 腐蚀毒沼：苔绿青岩 + 荧光苔藓 + 酸晶矿脉 + 湿冷古砖
  2: {
    bgGrad: ['#061312', '#0b1e17', '#102419'],
    farSil: '#0f251d',
    midSil: '#153125',
    ambientLight: [134, 162, 148],
    rockPal: [
      [116, 156, 118],
      [88, 124, 94],
      [66, 94, 74],
      [48, 70, 56],
      [34, 50, 44],
      [16, 24, 22],
    ],
    crustAccent: [132, 212, 92],
    oreColor: [148, 245, 102],
    brickHi: [132, 156, 132],
    brickMid: [96, 116, 98],
    brickLo: [64, 82, 68],
    brickMortar: [30, 42, 34],
    backWall: [24, 36, 32],
    backWallHi: [34, 48, 42],
    backWallLo: [15, 22, 20],
    alcoveBg: [10, 18, 16],
    timberHi: [118, 108, 76],
    timberMid: [86, 78, 54],
    timberLo: [50, 46, 34],
    lampRgb: [184, 242, 118],
    lampHex: '#b8f276',
    shaftRgb: [156, 232, 138],
    bannerColor: '#2d5c40',
    bannerTrim: '#a3e635',
    moteColor: 'rgba(138, 232, 114, 0.36)',
  },
  // 3 熔岩地心：玄武岩 + 灼热矿渣表壳 + 橙红余烬矿脉
  3: {
    bgGrad: ['#16080b', '#260e0e', '#38130c'],
    farSil: '#240f12',
    midSil: '#311515',
    ambientLight: [162, 124, 126],
    rockPal: [
      [172, 98, 78],
      [138, 76, 64],
      [104, 58, 54],
      [78, 44, 46],
      [56, 32, 36],
      [24, 14, 18],
    ],
    crustAccent: [226, 102, 52],
    oreColor: [255, 142, 54],
    brickHi: [176, 112, 88],
    brickMid: [132, 80, 66],
    brickLo: [92, 54, 48],
    brickMortar: [46, 26, 26],
    backWall: [40, 24, 26],
    backWallHi: [54, 32, 34],
    backWallLo: [24, 14, 16],
    alcoveBg: [18, 9, 12],
    timberHi: [136, 78, 54],
    timberMid: [96, 54, 40],
    timberLo: [58, 30, 24],
    lampRgb: [255, 122, 56],
    lampHex: '#ff7a38',
    shaftRgb: [255, 146, 76],
    bannerColor: '#662028',
    bannerTrim: '#f59e0b',
    moteColor: 'rgba(255, 128, 62, 0.42)',
  },
  // 4 水晶穹顶：冷青板岩 + 冰霜晶壳 + 冰青晶脉
  4: {
    bgGrad: ['#061320', '#0a1e2e', '#102838'],
    farSil: '#0e2536',
    midSil: '#143246',
    ambientLight: [134, 160, 178],
    rockPal: [
      [140, 170, 186],
      [108, 136, 152],
      [80, 104, 120],
      [58, 78, 92],
      [40, 56, 68],
      [18, 26, 36],
    ],
    crustAccent: [118, 224, 242],
    oreColor: [110, 238, 255],
    brickHi: [148, 182, 198],
    brickMid: [108, 138, 154],
    brickLo: [74, 98, 114],
    brickMortar: [30, 44, 54],
    backWall: [22, 36, 46],
    backWallHi: [32, 50, 62],
    backWallLo: [14, 24, 32],
    alcoveBg: [9, 18, 26],
    timberHi: [112, 128, 138],
    timberMid: [82, 94, 104],
    timberLo: [48, 56, 66],
    lampRgb: [106, 232, 248],
    lampHex: '#6ae8f8',
    shaftRgb: [128, 228, 246],
    bannerColor: '#1d4d68',
    bannerTrim: '#67e8f9',
    moteColor: 'rgba(104, 226, 245, 0.36)',
  },
  // 5 机械废都：氧化钢灰岩 + 铁锈壳 + 铜铆钉与工业钢板
  5: {
    bgGrad: ['#0a0f16', '#121a24', '#19202a'],
    farSil: '#16202c',
    midSil: '#202c3a',
    ambientLight: [146, 154, 168],
    rockPal: [
      [154, 158, 166],
      [120, 124, 134],
      [90, 94, 104],
      [68, 72, 82],
      [48, 52, 60],
      [22, 24, 30],
    ],
    crustAccent: [164, 92, 52],
    oreColor: [232, 174, 86],
    brickHi: [158, 170, 184],
    brickMid: [118, 128, 142],
    brickLo: [80, 88, 100],
    brickMortar: [34, 40, 48],
    backWall: [28, 34, 42],
    backWallHi: [40, 48, 58],
    backWallLo: [18, 22, 28],
    alcoveBg: [12, 16, 22],
    timberHi: [132, 114, 92],
    timberMid: [96, 82, 66],
    timberLo: [58, 48, 40],
    lampRgb: [255, 208, 116],
    lampHex: '#ffd074',
    shaftRgb: [224, 236, 248],
    bannerColor: '#6e3428',
    bannerTrim: '#eab308',
    moteColor: 'rgba(196, 212, 228, 0.30)',
  },
  // 6 深渊核心：深紫曜石 + 虚空晶壳 + 紫晶脉 + 秘法冷光
  6: {
    bgGrad: ['#090614', '#130d24', '#1d1233'],
    farSil: '#161028',
    midSil: '#1f1636',
    ambientLight: [142, 130, 178],
    rockPal: [
      [158, 132, 188],
      [124, 102, 154],
      [94, 76, 118],
      [70, 56, 90],
      [50, 40, 68],
      [22, 16, 34],
    ],
    crustAccent: [112, 216, 236],
    oreColor: [188, 142, 255],
    brickHi: [148, 128, 178],
    brickMid: [108, 90, 136],
    brickLo: [74, 60, 98],
    brickMortar: [36, 28, 50],
    backWall: [28, 23, 42],
    backWallHi: [40, 33, 58],
    backWallLo: [18, 14, 28],
    alcoveBg: [11, 8, 20],
    timberHi: [110, 98, 134],
    timberMid: [78, 68, 98],
    timberLo: [46, 40, 62],
    lampRgb: [174, 136, 255],
    lampHex: '#ae88ff',
    shaftRgb: [136, 202, 255],
    bannerColor: '#3f1e6c',
    bannerTrim: '#67e8f9',
    moteColor: 'rgba(182, 146, 255, 0.38)',
  },
};

/* 4×4 Bayer 像素抖动矩阵：岩体深浅分层产生手绘像素过渡，无平涂断层 */
const BAYER4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/* 精雕矿工外骨骼主角像素矩阵（12×14 像素，原生朝左；向右瞄准时水平翻转） */
const EXO_MINER_ROWS: readonly string[] = [
  '...444444...',
  '..4yyyyyy4..',
  '.4w4y44yy4..',
  '.44bbbb4y4..',
  '..4bbbb444..',
  '..44444444..',
  '.40222220a4.',
  '.4022a220a4.',
  '.4022222004.',
  '..41111144..',
  '..4114114...',
  '..4114114...',
  '..4004004...',
  '..444.444...',
];
const EXO_MINER_PAL: Record<string, string> = {
  '4': '#090c12',
  y: '#eab308',
  w: '#fef9c3',
  b: '#38bdf8',
  '2': '#cbd5e1',
  '0': '#64748b',
  '1': '#475569',
  a: '#f97316',
};
const EXO_MINER_HURT_PAL: Record<string, string> = {
  '4': '#2a080c',
  y: '#fca5a5',
  w: '#ffffff',
  b: '#fecaca',
  '2': '#f87171',
  '0': '#dc2626',
  '1': '#991b1b',
  a: '#fef08a',
};

/* 精雕下行者像素矩阵（12×16） */
const DESCENDER_ROWS: readonly string[] = [
  '....4444....',
  '...411114...',
  '..4c100114..',
  '..4c0bb014..',
  '..4c100114..',
  '.44cc221144.',
  '.4c11221104.',
  '.4c11111004.',
  '.4c11111004.',
  '.4c11011004.',
  '.4c11011004.',
  '.4c11011004.',
  '.4110011004.',
  '.411001104..',
  '..410.4104..',
  '..44...44...',
];
const DESCENDER_PAL: Record<string, string> = {
  '4': '#070a10',
  '0': '#0f172a',
  '1': '#1e293b',
  '2': '#334155',
  c: '#38bdf8',
  b: '#7dd3fc',
};

/* 精雕宝箱像素矩阵（14×9） */
const CHEST_ROWS: readonly string[] = [
  '..4444444444..',
  '.4gg2gggg2gg4.',
  '4g22gggggg22g4',
  '444444yy444444',
  '412211yy112214',
  '41221144112214',
  '40220000002204',
  '40220000002204',
  '.444444444444.',
];

interface HiDpiBadge {
  wx: number;
  wy: number;
  keyText: string;
  label: string;
  borderColor: string;
  keyColor: string;
}

const ART_SUB = 2; // 每 4px 物理格细分为 2×2 精雕像素（即 2px 统一像素粒度）

function hash2(x: number, y: number): number {
  return (((x * 374761393) ^ (y * 668265263)) >>> 0) / 4294967296;
}

export class Renderer {
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly imageData: ImageData;
  private readonly lightCanvas: HTMLCanvasElement;
  private readonly lightCtx: CanvasRenderingContext2D;
  private readonly viewCellsW: number;
  private readonly viewCellsH: number;
  private readonly artW: number;
  private readonly artH: number;
  private readonly lightW: number;
  private readonly lightH: number;
  /* 无 DOM（node 测试环境）时整体降级为 no-op */
  private readonly hasDom: boolean;
  private clutterCamX = -9999;
  private clutterCamY = -9999;

  /* 地形缓存同步状态：镜头与地形未变化时直接复用离屏画布 */
  private lastSyncKey = '';
  private lastStartGx = -9999;
  private lastStartGy = -9999;
  private lastSyncFlicker = -1;
  private viewportHasAnimated = false;

  /* 静态值噪声表（128×128） */
  private static readonly NOISE_LUT: Float32Array = (() => {
    const N = 128;
    const a = new Float32Array(N * N);
    let s = 0x9e3779b9;
    for (let i = 0; i < a.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      a[i] = s / 4294967296;
    }
    return a;
  })();

  /* 无缝 64×64 像素岩层裂纹与嵌入式矿脉遮罩：-1 裂纹阴影 / +1 裂纹亮边 / 2 矿脉闪点 */
  private static readonly CRACK_MASK: Int8Array = (() => {
    const mask = new Int8Array(64 * 64);
    let s = 88123 >>> 0;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let k = 0; k < 14; k++) {
      let x = Math.floor(rand() * 64);
      let y = Math.floor(rand() * 64);
      const steps = 6 + Math.floor(rand() * 10);
      const dirX = rand() < 0.5 ? 1 : -1;
      for (let st = 0; st < steps; st++) {
        const xx = ((x % 64) + 64) & 63;
        const yy = ((y % 64) + 64) & 63;
        mask[(yy << 6) + xx] = -1;
        const by = (yy + 1) & 63;
        if (mask[(by << 6) + xx] === 0) mask[(by << 6) + xx] = 1;
        if (rand() < 0.65) x += dirX;
        if (rand() < 0.55) y += 1;
      }
    }
    for (let k = 0; k < 16; k++) {
      const ox = Math.floor(rand() * 64);
      const oy = Math.floor(rand() * 64);
      mask[(oy << 6) + ox] = 2;
      if (rand() < 0.7) mask[(oy << 6) + ((ox + 1) & 63)] = 2;
      if (rand() < 0.45) mask[(((oy + 1) & 63) << 6) + ox] = 2;
    }
    return mask;
  })();

  /* 地形噪声场缓存 & 建筑室内背墙掩码缓存（换层/换种子才重建） */
  private fieldCache: { key: string; data: Float32Array } | null = null;
  private interiorCache: { key: string; mask: Uint8Array } | null = null;

  /* 雷达索敌回声表 */
  private readonly radarSeen = new Map<number, number>();
  private readonly RADAR_RANGE = 420;
  private readonly RADAR_DECAY = 1.4;

  /* 收集需要以原生 HiDPI 清晰绘制的交互提示标签 */
  private readonly pendingBadges: HiDpiBadge[] = [];

  constructor() {
    this.viewCellsW = Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE) + 2;
    this.viewCellsH = Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE) + 2;
    this.artW = this.viewCellsW * ART_SUB;
    this.artH = this.viewCellsH * ART_SUB;
    this.lightW = Math.max(120, Math.ceil(WORLD_VIEW_WIDTH / 4));
    this.lightH = Math.max(80, Math.ceil(WORLD_VIEW_HEIGHT / 4));
    this.hasDom = typeof document !== 'undefined' && typeof document.createElement === 'function';
    if (!this.hasDom) {
      this.offscreen = null as unknown as HTMLCanvasElement;
      this.offCtx = null as unknown as CanvasRenderingContext2D;
      this.imageData = null as unknown as ImageData;
      this.lightCanvas = null as unknown as HTMLCanvasElement;
      this.lightCtx = null as unknown as CanvasRenderingContext2D;
      return;
    }
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = this.artW;
    this.offscreen.height = this.artH;
    const ctx = this.offscreen.getContext('2d');
    if (!ctx) throw new Error('Failed to create offscreen 2D context');
    this.offCtx = ctx;
    this.imageData = ctx.createImageData(this.artW, this.artH);

    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = this.lightW;
    this.lightCanvas.height = this.lightH;
    const lCtx = this.lightCanvas.getContext('2d');
    if (!lCtx) throw new Error('Failed to create lightmap 2D context');
    this.lightCtx = lCtx;
  }

  render(ctx: CanvasRenderingContext2D, state: RenderState): void {
    if (!this.hasDom) return;
    const { world, camera, shakeOffset, time } = state;
    const bm = BIOME_VISUALS[world.floor] ?? BIOME_VISUALS[1];

    /* 适配 HiDPI 物理像素画布：所有逻辑坐标维持 1280×800，但文字/雷达/像素以原生硬件分辨率输出 */
    const dprScaleX = ctx.canvas && ctx.canvas.width > 0 ? ctx.canvas.width / VIEWPORT_WIDTH : 1;
    const dprScaleY = ctx.canvas && ctx.canvas.height > 0 ? ctx.canvas.height / VIEWPORT_HEIGHT : 1;

    this.pendingBadges.length = 0;

    ctx.save();
    ctx.setTransform(dprScaleX, 0, 0, dprScaleY, 0, 0);

    const camDrawX = Math.round(camera.x - shakeOffset.x);
    const camDrawY = Math.round(camera.y - shakeOffset.y);
    this.clutterCamX = camDrawX;
    this.clutterCamY = camDrawY;

    /* ── A. 世界空间（1.5× 镜头拉近，统一 2px 精雕像素粒度） ─────────── */
    ctx.save();
    ctx.scale(WORLD_ZOOM, WORLD_ZOOM);

    // 0. 3-Layer Atmospheric Parallax Background (Far megastructures, Mid scaffolding & cables, Near motes)
    this.drawParallaxBackground(ctx, world.floor, bm, camDrawX, camDrawY, time);

    ctx.save();
    ctx.translate(-camDrawX, -camDrawY);

    // 1. 2px Sub-Cell Sculpted Terrain + Recessed Building Back-Wall + Shimmering Liquids
    const startGx = Math.max(0, Math.floor(camDrawX / CELL_SIZE));
    const startGy = Math.max(0, Math.floor(camDrawY / CELL_SIZE));
    this.syncWorldViewport(world, startGx, startGy, time, bm);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.offscreen,
      startGx * CELL_SIZE,
      startGy * CELL_SIZE,
      this.viewCellsW * CELL_SIZE,
      this.viewCellsH * CELL_SIZE
    );

    // 1.25 建筑内部木桁架/斜撑/内置吊灯（只画在空腔格内，被炸穿自动让位）
    this.drawBuildingDetails(ctx, world, bm, camDrawX, camDrawY, time);

    // 1.35 精雕装饰层（吊灯、链条、管道、碎石、晶簇）
    this.drawDecorLayer(ctx, world, bm, camDrawX, camDrawY, time);

    // 1.4 叙事细节：贴地碎石、骸骨与微痕
    this.drawGroundClutter(ctx, world, time);
    this.drawNarrativeProps(ctx, world, camDrawX, camDrawY);

    // 1.6 闸门边框
    for (const g of world.gates) {
      if (g.state === 'open') continue;
      const gx = (g.gx + g.w / 2) * CELL_SIZE;
      const gy = (g.gy + g.h / 2) * CELL_SIZE;
      const locked = g.state === 'locked';
      ctx.save();
      const glow = 0.5 + Math.sin(time * 3) * 0.2;
      ctx.strokeStyle = locked ? `rgba(255, 77, 90, ${glow})` : `rgba(124, 252, 79, ${glow})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect((g.gx - 0.5) * CELL_SIZE, g.gy * CELL_SIZE, (g.w + 1) * CELL_SIZE, g.h * CELL_SIZE);
      ctx.restore();
      if (locked && gx >= camDrawX - 40 && gx <= camDrawX + WORLD_VIEW_WIDTH + 40 && gy >= camDrawY - 40 && gy <= camDrawY + WORLD_VIEW_HEIGHT + 40) {
        this.pendingBadges.push({
          wx: gx,
          wy: gy,
          keyText: 'LOCK',
          label: '清敌解锁',
          borderColor: 'rgba(255, 77, 90, 0.8)',
          keyColor: '#ff4d5a',
        });
      }
    }

    // 2. Portal & Ruin Vault Doorway
    if (!world.isSubRegion) {
      this.drawPortal(ctx, world, state.portalUnlocked, time);
    }
    this.drawVaultDoorway(ctx, world, time);

    // 3. Props & Health Orbs
    for (const prop of state.props) {
      this.drawProp(ctx, prop, time);
    }
    for (const orb of state.healthOrbs) {
      this.drawHealthOrb(ctx, orb, time);
    }

    // 4. Enemies
    for (const enemy of state.enemies) {
      this.drawEnemy(ctx, enemy, state.player, time);
    }

    // 5. Player (+ subtle portal guide arrow)
    this.drawPlayer(ctx, state.player, state.hurtFlash, time);
    if (!world.isSubRegion && state.portalUnlocked) {
      this.drawPortalGuideArrow(ctx, world, state.player, time);
    }

    ctx.restore(); // end camera translate

    // 6. Real 2D Dynamic Multiply Lightmap Pass (Ambient Cavern Depth + Lamps + Directional Headlamp + Fire/Combat Glow)
    this.applyDynamicLighting(ctx, state, bm, camDrawX, camDrawY);

    // 7. Post-Lighting Crisp Additive Effects (Volumetric Landmark Shafts, Headlamp Beam Haze, Lamp Cores, Projectiles, Beams, Particles)
    ctx.save();
    ctx.translate(-camDrawX, -camDrawY);

    this.drawLandmarkBeacons(ctx, world, bm, camDrawX, camDrawY, time);
    this.drawHeadlampBeamHaze(ctx, state.player);
    this.drawLampCoreGlows(ctx, world, bm, camDrawX, camDrawY, time);

    for (const proj of state.projectiles) {
      this.drawProjectile(ctx, proj);
    }

    for (const beam of state.beams) {
      const alpha = Math.max(0, beam.life / beam.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - p.size * 0.5), Math.round(p.y - p.size * 0.5), Math.max(1, Math.round(p.size)), Math.max(1, Math.round(p.size)));
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end post-lighting camera translate
    ctx.restore(); // end WORLD_ZOOM

    /* ── B. 原生 HiDPI 屏幕空间层（零模糊文字、交互标签、准星、雷达） ── */

    // 8. Crisp HiDPI Interactive Badges ([E] 宝箱 / 下行者 / 传送门 / 密室)
    this.drawHiDpiBadges(ctx, camDrawX, camDrawY);

    // 9. Crisp HiDPI Floating Damage / Status Texts
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of state.floatingTexts) {
      const sx = (ft.x - camDrawX) * WORLD_ZOOM;
      const sy = (ft.y - camDrawY) * WORLD_ZOOM;
      if (sx < -80 || sx > VIEWPORT_WIDTH + 80 || sy < -40 || sy > VIEWPORT_HEIGHT + 40) continue;
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.globalAlpha = alpha;
      const fontSize = Math.max(12, Math.round(13 * ft.scale));
      ctx.font = `700 ${fontSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
      ctx.fillStyle = 'rgba(6, 8, 12, 0.9)';
      ctx.fillText(ft.text, Math.round(sx) + 1.5, Math.round(sy) + 1.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(sx), Math.round(sy));
    }
    ctx.restore();

    // 10. Crisp HiDPI Aim Crosshair
    this.drawCrosshair(
      ctx,
      (state.aimX - camDrawX) * WORLD_ZOOM,
      (state.aimY - camDrawY) * WORLD_ZOOM
    );

    // 11. Screen-space Minimap (top-right)
    this.drawMinimap(ctx, state);

    // 12. Screen-space Hurt Vignette Flash
    if (state.hurtFlash > 0.01) {
      const a = Math.min(0.6, state.hurtFlash * 0.5);
      const grad = ctx.createRadialGradient(
        VIEWPORT_WIDTH * 0.5,
        VIEWPORT_HEIGHT * 0.5,
        VIEWPORT_HEIGHT * 0.25,
        VIEWPORT_WIDTH * 0.5,
        VIEWPORT_HEIGHT * 0.5,
        VIEWPORT_WIDTH * 0.6
      );
      grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      grad.addColorStop(1, `rgba(239, 68, 68, ${a})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

      ctx.strokeStyle = `rgba(248, 113, 113, ${Math.min(0.88, state.hurtFlash * 0.8)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIEWPORT_WIDTH - 6, VIEWPORT_HEIGHT - 6);
    }

    ctx.restore();
  }

  /* ── 3 层巨构矿井视差背景 ─────────────────────────────────────── */
  private drawParallaxBackground(
    ctx: CanvasRenderingContext2D,
    floor: number,
    bm: BiomeVisual,
    camX: number,
    camY: number,
    time: number
  ): void {
    const W = WORLD_VIEW_WIDTH;
    const H = WORLD_VIEW_HEIGHT;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (floor === 1 && camY < 200) {
      bgGrad.addColorStop(0, '#0d1d3a');
      bgGrad.addColorStop(0.32, '#1f365a');
      bgGrad.addColorStop(0.58, bm.bgGrad[0]);
      bgGrad.addColorStop(1, bm.bgGrad[2]);
    } else {
      bgGrad.addColorStop(0, bm.bgGrad[0]);
      bgGrad.addColorStop(0.55, bm.bgGrad[1]);
      bgGrad.addColorStop(1, bm.bgGrad[2]);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 1 层地表星空
    if (floor === 1 && camY < 200) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
      for (let s = 0; s < 32; s++) {
        const sx = (s * 137 + 29) % Math.floor(W);
        const sy = ((s * 53 + 11) % 150) - camY * 0.25;
        if (sy > 2 && sy < 175) {
          ctx.fillRect(sx, Math.round(sy), s % 4 === 0 ? 2 : 1, s % 4 === 0 ? 2 : 1);
        }
      }
    }

    ctx.save();
    // Layer 1 (Far, 0.14x): Colossal underground elevator shafts, cathedral arches & distant ridges
    const farShiftX = -(((camX * 0.14) % 200) + 200) % 200;
    const farShiftY = Math.max(-50, Math.min(50, -camY * 0.06));
    ctx.fillStyle = bm.farSil;
    ctx.strokeStyle = bm.farSil;
    for (let x = farShiftX - 200; x <= W + 220; x += 200) {
      const rx = Math.round(x);
      // Giant vertical mine shaft column
      ctx.fillRect(rx + 28, 0, 22, H);
      for (let y = 20; y < H; y += 44) {
        ctx.fillRect(rx + 20, Math.round(y + farShiftY * 0.5), 38, 5);
      }
      // Huge vaulted arch spanning between shafts
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(rx + 128, Math.round(125 + farShiftY), 76, Math.PI, 0);
      ctx.stroke();

      // Distant twinkling work lamp deep in the background abyss
      const blink = 0.45 + 0.55 * Math.sin(time * 2.1 + rx * 0.03);
      ctx.fillStyle = `rgba(${bm.lampRgb[0]},${bm.lampRgb[1]},${bm.lampRgb[2]},${(0.55 * blink).toFixed(2)})`;
      ctx.fillRect(rx + 38, Math.round(58 + farShiftY * 0.5), 3, 3);
      ctx.fillStyle = bm.farSil;
    }

    // Distant jagged cavern horizon silhouette
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = farShiftX - 200; x <= W + 220; x += 100) {
      const peakH = 120 + ((Math.abs(Math.round(x)) * 17) % 68);
      ctx.lineTo(x, H - peakH + farShiftY);
      ctx.lineTo(x + 50, H - peakH * 0.72 + farShiftY);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Layer 2 (Mid, 0.30x): Mine scaffolding girders & hanging catenary power cables
    const midShiftX = -(((camX * 0.3) % 180) + 180) % 180;
    const midShiftY = -(((camY * 0.18) % 210) + 210) % 210;
    ctx.fillStyle = bm.midSil;
    ctx.globalAlpha = 0.7;
    for (let x = midShiftX - 180; x <= W + 200; x += 180) {
      const rx = Math.round(x);
      ctx.fillRect(rx + 24, 0, 10, H);
      ctx.fillRect(rx + 18, Math.round(80 + midShiftY), 22, 6);
      ctx.fillRect(rx + 18, Math.round(290 + midShiftY), 22, 6);
      ctx.fillRect(rx + 24, Math.round(115 + midShiftY), 104, 5);
    }
    // Draped catenary cables
    ctx.strokeStyle = bm.midSil;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = midShiftX - 180; x <= W + 200; x += 180) {
      const cy = Math.round(62 + midShiftY * 0.5);
      ctx.moveTo(x + 29, cy);
      ctx.quadraticCurveTo(x + 119, cy + 38, x + 209, cy);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Layer 3 (Near, 0.55x): Subtle drifting dust specks / embers
    ctx.fillStyle = bm.moteColor;
    for (let i = 0; i < 24; i++) {
      const mx = (((i * 97 + time * 10 * ((i % 3) + 1) - camX * 0.55) % W) + W) % W;
      const my = (((i * 61 - time * (floor === 3 ? 16 : 5) - camY * 0.55) % H) + H) % H;
      ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
    }
    ctx.restore();
  }

  /* ── 建筑室内背墙掩码（每层生成一次） ──────────────────────────── */
  private getInteriorMask(world: GridWorld): Uint8Array {
    const key = `${world.seed}:${world.floor}:${world.isSubRegion ? 1 : 0}:${world.placedBuildings.length}`;
    if (this.interiorCache && this.interiorCache.key === key) return this.interiorCache.mask;

    const W = world.width;
    const H = world.height;
    const mask = new Uint8Array(W * H);

    for (const b of world.placedBuildings) {
      // 开放地景（裂隙/穹顶）不铺封闭室背墙
      if (b.id === 'time_rift' || b.id === 'alien_dome' || b.id === 'crystal_pillar') continue;
      const x0 = Math.max(4, b.gx + 1);
      const x1 = Math.min(W - 5, b.gx + b.w - 2);
      const y0 = Math.max(4, b.gy + 1);
      const y1 = Math.min(H - 5, b.gy + b.h - 2);
      for (let gy = y0; gy <= y1; gy++) {
        const row = gy * W;
        for (let gx = x0; gx <= x1; gx++) {
          mask[row + gx] = 1;
        }
      }
    }

    if (world.isSubRegion) {
      // 遗迹密室中央大厅背墙
      for (let gy = 128; gy <= 236; gy++) {
        const row = gy * W;
        for (let gx = 156; gx <= 356; gx++) {
          mask[row + gx] = 1;
        }
      }
    }

    this.interiorCache = { key, mask };
    return mask;
  }

  /* ── 地形噪声场缓存（每层生成一次） ────────────────────────────── */
  private getTerrainField(world: GridWorld): Float32Array {
    const key = `${world.seed}:${world.floor}:${world.isSubRegion ? 1 : 0}`;
    if (this.fieldCache && this.fieldCache.key === key) return this.fieldCache.data;

    const W = world.width;
    const H = world.height;
    const out = new Float32Array(W * H * 2);
    const N = Renderer.NOISE_LUT;
    const phase = (world.floor * 53 + (world.seed >>> 3)) & 127;

    const sample = (x: number, y: number, cell: number, ch: number): number => {
      const fx = x / cell;
      const fy = y / cell;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      let tx = fx - ix;
      let ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const o = ch * 37;
      const x0 = (ix + o + phase) & 127;
      const x1 = (ix + 1 + o + phase) & 127;
      const y0 = (iy + o) & 127;
      const y1 = (iy + 1 + o) & 127;
      const a00 = N[(y0 << 7) + x0];
      const a10 = N[(y0 << 7) + x1];
      const a01 = N[(y1 << 7) + x0];
      const a11 = N[(y1 << 7) + x1];
      const top = a00 + (a10 - a00) * tx;
      const bot = a01 + (a11 - a01) * tx;
      return top + (bot - top) * ty;
    };

    for (let gy = 0; gy < H; gy++) {
      const row = gy * W;
      for (let gx = 0; gx < W; gx++) {
        const i2 = (row + gx) * 2;
        out[i2] = sample(gx, gy, 32, 0) * 0.7 + sample(gx, gy, 12, 0) * 0.3; // macro
        out[i2 + 1] = sample(gx, gy, 24, 1); // strata warp
      }
    }

    this.fieldCache = { key, data: out };
    return out;
  }

  /* ── 2px 统一子像素精雕地形同步 ───────────────────────────────────
     每个 4px 物理格写入 2×2 个精雕像素：
       · 暴露 90° 外角自动倒角，消除方块乐高感；
       · 实时检测 1~4 格内岩体深度，爆炸挖坑立刻生成新外轮廓与表层风化壳；
       · Bayer 4×4 像素抖动分层 + 64×64 无缝像素裂纹与嵌入式矿脉；
       · 砖墙采用 9×4 立体斜角砌体块，建筑内空腔自动铺暗砖背墙与拱形壁龛；
       · 洞穴外空腔完全透明（alpha=0），彻底消除灰黑电视雪花并透出 3 层视差远景。 */
  private syncWorldViewport(
    world: GridWorld,
    startGx: number,
    startGy: number,
    time: number,
    bm: BiomeVisual
  ): void {
    const syncKey = `${world.seed}:${world.floor}:${world.isSubRegion ? 1 : 0}`;
    const flicker = Math.floor(time * 12);

    if (
      !world.dirty &&
      syncKey === this.lastSyncKey &&
      startGx === this.lastStartGx &&
      startGy === this.lastStartGy &&
      (!this.viewportHasAnimated || flicker === this.lastSyncFlicker)
    ) {
      return;
    }

    const data = this.imageData.data;
    const { width, height, cells, electrified, life } = world;
    const field = this.getTerrainField(world);
    const interiorMask = this.getInteriorMask(world);
    const cracks = Renderer.CRACK_MASK;
    const artW = this.artW;
    const waveTick = Math.floor(time * 14);
    let hasAnimated = false;

    const isAirOrFluid = (m: number): boolean =>
      m === Material.EMPTY ||
      m === Material.WATER ||
      m === Material.OIL ||
      m === Material.ACID ||
      m === Material.FIRE ||
      m === Material.STEAM;

    for (let ly = 0; ly < this.viewCellsH; ly++) {
      const gy = startGy + ly;
      const pyBase = ly * ART_SUB;
      if (gy < 0 || gy >= height) {
        for (let sy = 0; sy < ART_SUB; sy++) {
          const rowOff = (pyBase + sy) * artW * 4;
          for (let lx = 0; lx < artW; lx++) data[rowOff + lx * 4 + 3] = 0;
        }
        continue;
      }

      const worldRow = gy * width;
      for (let lx = 0; lx < this.viewCellsW; lx++) {
        const gx = startGx + lx;
        const pxBase = lx * ART_SUB;
        if (gx < 0 || gx >= width) {
          for (let sy = 0; sy < ART_SUB; sy++) {
            const p0 = ((pyBase + sy) * artW + pxBase) * 4;
            data[p0 + 3] = 0;
            data[p0 + 7] = 0;
          }
          continue;
        }

        const i = worldRow + gx;
        const mat = cells[i] as Material;

        /* ── 1. EMPTY：室外全透明透视差；建筑室内铺立体暗砖背墙 + 拱形壁龛 ── */
        if (mat === Material.EMPTY) {
          if (interiorMask[i] === 0) {
            const p0 = (pyBase * artW + pxBase) * 4;
            const p1 = ((pyBase + 1) * artW + pxBase) * 4;
            data[p0 + 3] = 0;
            data[p0 + 7] = 0;
            data[p1 + 3] = 0;
            data[p1 + 7] = 0;
            continue;
          }

          // 室内靠墙/靠顶环境遮蔽 AO
          const nearTop = gy > 1 && !isAirOrFluid(cells[i - width]) ? 0.72 : gy > 2 && !isAirOrFluid(cells[i - width * 2]) ? 0.85 : 1;
          const nearSide =
            (gx > 0 && !isAirOrFluid(cells[i - 1])) || (gx < width - 1 && !isAirOrFluid(cells[i + 1])) ? 0.82 : 1;
          const nearBot = gy < height - 1 && !isAirOrFluid(cells[i + width]) ? 0.84 : 1;
          const ao = nearTop * nearSide * nearBot;

          for (let sy = 0; sy < ART_SUB; sy++) {
            const py = gy * ART_SUB + sy;
            const rowOff = (pyBase + sy) * artW + pxBase;
            for (let sx = 0; sx < ART_SUB; sx++) {
              const px = gx * ART_SUB + sx;
              const p = (rowOff + sx) * 4;

              // 周期性拱形壁龛（每 56 像素宽一座微暗壁龛，形成室内纵深感）
              const cellX = ((px % 56) + 56) % 56;
              const cellY = ((py % 42) + 42) % 42;
              const dxA = cellX - 28;
              const dyA = cellY - 16;
              let inAlcove = false;
              let alcoveRim = false;
              if (Math.abs(dxA) <= 10 && cellY >= 16 && cellY <= 34) {
                inAlcove = true;
                if (Math.abs(dxA) === 10 || cellY === 34) alcoveRim = true;
              } else if (cellY >= 6 && cellY < 16) {
                const r2 = dxA * dxA + (dyA * 1.1) * (dyA * 1.1);
                if (r2 <= 100) {
                  inAlcove = true;
                  if (r2 >= 76) alcoveRim = true;
                }
              }

              if (inAlcove) {
                const c = alcoveRim ? bm.backWallHi : bm.alcoveBg;
                const slat = !alcoveRim && py % 6 === 0 ? 0.8 : 1;
                data[p] = Math.round(c[0] * slat * ao);
                data[p + 1] = Math.round(c[1] * slat * ao);
                data[p + 2] = Math.round(c[2] * slat * ao);
                data[p + 3] = 232;
              } else {
                const rowH = 6;
                const bRow = (py / rowH) | 0;
                const bx = (px + (bRow & 1) * 6) % 12;
                const by = py % rowH;
                const isMortar = by === 0 || bx === 0;
                const isHi = by === 1 && bx > 0;
                const bTone = isMortar ? 1 : 0.9 + hash2(((px + (bRow & 1) * 6) / 12) | 0, bRow) * 0.18;
                const base = isMortar ? bm.backWallLo : isHi ? bm.backWallHi : bm.backWall;
                data[p] = Math.round(base[0] * bTone * ao);
                data[p + 1] = Math.round(base[1] * bTone * ao);
                data[p + 2] = Math.round(base[2] * bTone * ao);
                data[p + 3] = 226;
              }
            }
          }
          continue;
        }

        const upE = gy > 0 ? isAirOrFluid(cells[i - width]) : false;
        const dnE = gy < height - 1 ? isAirOrFluid(cells[i + width]) : false;
        const lfE = gx > 0 ? isAirOrFluid(cells[i - 1]) : false;
        const rtE = gx < width - 1 ? isAirOrFluid(cells[i + 1]) : false;

        /* ── 2. DIRT：2px 精雕倒角岩壁 + 顶面风化壳 + Bayer 分层 + 裂纹矿脉 ── */
        if (mat === Material.DIRT) {
          // O(1) 动态深度采样（1..4 格），爆炸开洞时立刻实时重算外轮廓和深核压暗
          let dCell = 4;
          if (upE || dnE || lfE || rtE) {
            dCell = 0;
          } else if (
            (gy > 1 && isAirOrFluid(cells[i - width * 2])) ||
            (gy < height - 2 && isAirOrFluid(cells[i + width * 2])) ||
            (gx > 1 && isAirOrFluid(cells[i - 2])) ||
            (gx < width - 2 && isAirOrFluid(cells[i + 2]))
          ) {
            dCell = 1;
          } else if (
            (gy > 2 && isAirOrFluid(cells[i - width * 3])) ||
            (gy < height - 3 && isAirOrFluid(cells[i + width * 3])) ||
            (gx > 2 && isAirOrFluid(cells[i - 3])) ||
            (gx < width - 3 && isAirOrFluid(cells[i + 3]))
          ) {
            dCell = 2;
          } else if (
            (gy > 3 && isAirOrFluid(cells[i - width * 4])) ||
            (gy < height - 4 && isAirOrFluid(cells[i + width * 4])) ||
            (gx > 3 && isAirOrFluid(cells[i - 4])) ||
            (gx < width - 4 && isAirOrFluid(cells[i + 4]))
          ) {
            dCell = 3;
          }

          const macro = field[i * 2];
          const warp = field[i * 2 + 1] * 10;

          for (let sy = 0; sy < ART_SUB; sy++) {
            const py = gy * ART_SUB + sy;
            const rowOff = (pyBase + sy) * artW + pxBase;
            const subUpE = sy === 0 && upE;
            const subDnE = sy === 1 && dnE;
            for (let sx = 0; sx < ART_SUB; sx++) {
              const px = gx * ART_SUB + sx;
              const p = (rowOff + sx) * 4;
              const subLfE = sx === 0 && lfE;
              const subRtE = sx === 1 && rtE;

              // 外凸 90° 岩角切 1px 倒角，轮廓有机圆润
              if ((subUpE && subLfE) || (subUpE && subRtE) || (subDnE && subLfE) || (subDnE && subRtE)) {
                data[p + 3] = 0;
                continue;
              }

              // 下边与侧边 1px 深色剪影描边
              if ((subDnE || subLfE || subRtE) && !upE) {
                const oc = bm.rockPal[5];
                data[p] = oc[0];
                data[p + 1] = oc[1];
                data[p + 2] = oc[2];
                data[p + 3] = 255;
                continue;
              }

              // 顶面 2px 受光风化表壳 + 苔藓/矿渣/晶霜点缀
              if (upE) {
                const useAccent = sy === 0 && ((macro > 0.56 && ((px + py) & 3) !== 0) || hash2(px >> 1, py) > 0.78);
                const cc = useAccent ? bm.crustAccent : bm.rockPal[0];
                const k = sy === 0 ? 1.0 : 0.91;
                const jit = (hash2(px, py) - 0.5) * 12;
                data[p] = Math.max(0, Math.min(255, Math.round(cc[0] * k + jit)));
                data[p + 1] = Math.max(0, Math.min(255, Math.round(cc[1] * k + jit)));
                data[p + 2] = Math.max(0, Math.min(255, Math.round(cc[2] * k + jit)));
                data[p + 3] = 255;
                continue;
              }

              // 主岩体：波浪岩层 + Bayer 4×4 抖动分级 + 64×64 手绘裂纹与矿脉
              const bayer = BAYER4[py & 3][px & 3] * 0.0625;
              const strata = Math.sin((py + warp) * 0.34) * 0.5 + 0.5;
              const depthBand = Math.min(3.7, dCell * 0.85 + (1 - strata) * 0.75 + (1 - macro) * 0.65);
              const palIdx = Math.max(1, Math.min(4, Math.floor(depthBand + (bayer - 0.5) * 0.85) + 1));
              let r = bm.rockPal[palIdx][0];
              let g2 = bm.rockPal[palIdx][1];
              let b = bm.rockPal[palIdx][2];

              const cm = cracks[((py & 63) << 6) + (px & 63)];
              if (cm === -1 && dCell >= 1 && dCell <= 3) {
                r = Math.round(r * 0.6);
                g2 = Math.round(g2 * 0.6);
                b = Math.round(b * 0.66);
              } else if (cm === 1 && dCell >= 1 && dCell <= 3) {
                r = Math.min(255, Math.round(r * 1.18 + 6));
                g2 = Math.min(255, Math.round(g2 * 1.15 + 4));
                b = Math.min(255, Math.round(b * 1.1 + 2));
              } else if (cm === 2 && dCell >= 1 && dCell <= 3 && macro > 0.44) {
                r = bm.oreColor[0];
                g2 = bm.oreColor[1];
                b = bm.oreColor[2];
              }

              data[p] = r;
              data[p + 1] = g2;
              data[p + 2] = b;
              data[p + 3] = 255;
            }
          }
          continue;
        }

        /* ── 3. BRICK / RUIN_STONE：立体斜角砌体块 ──────────────────── */
        if (mat === Material.BRICK || mat === Material.RUIN_STONE) {
          const stoneScale = mat === Material.RUIN_STONE ? 0.7 : 1.0;
          for (let sy = 0; sy < ART_SUB; sy++) {
            const py = gy * ART_SUB + sy;
            const rowOff = (pyBase + sy) * artW + pxBase;
            const subDnE = sy === 1 && dnE;
            const subUpE = sy === 0 && upE;
            for (let sx = 0; sx < ART_SUB; sx++) {
              const px = gx * ART_SUB + sx;
              const p = (rowOff + sx) * 4;
              if (subDnE && !upE) {
                data[p] = 18;
                data[p + 1] = 16;
                data[p + 2] = 20;
                data[p + 3] = 255;
                continue;
              }
              const bh = 4;
              const bw = 9;
              const row = (py / bh) | 0;
              const bxx = (px + (row & 1) * 4) % bw;
              const byy = py % bh;
              const isMortar = byy === 0 || bxx === 0;
              const isHi = (byy === 1 && bxx > 0) || (bxx === 1 && byy > 0);
              const isLo = byy === bh - 1 || bxx === bw - 1;
              const bVar = 0.92 + hash2(((px + (row & 1) * 4) / bw) | 0, row) * 0.16;
              const c = isMortar ? bm.brickMortar : isHi ? bm.brickHi : isLo ? bm.brickLo : bm.brickMid;

              let r = c[0] * bVar * stoneScale;
              let g2 = c[1] * bVar * stoneScale;
              let b = c[2] * bVar * stoneScale;
              if (subUpE) {
                if (hash2(px >> 1, py) > 0.76) {
                  r = bm.crustAccent[0];
                  g2 = bm.crustAccent[1];
                  b = bm.crustAccent[2];
                } else {
                  r = Math.min(255, r * 1.2 + 12);
                  g2 = Math.min(255, g2 * 1.18 + 10);
                  b = Math.min(255, b * 1.12 + 6);
                }
              }
              data[p] = Math.max(0, Math.min(255, Math.round(r)));
              data[p + 1] = Math.max(0, Math.min(255, Math.round(g2)));
              data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
              data[p + 3] = 255;
            }
          }
          continue;
        }

        /* ── 4. WOOD：横木纹 + 暗缝 + 铆钉 ────────────────────────── */
        if (mat === Material.WOOD) {
          for (let sy = 0; sy < ART_SUB; sy++) {
            const py = gy * ART_SUB + sy;
            const rowOff = (pyBase + sy) * artW + pxBase;
            for (let sx = 0; sx < ART_SUB; sx++) {
              const px = gx * ART_SUB + sx;
              const p = (rowOff + sx) * 4;
              const isSeam = py % 4 === 0;
              const isHi = py % 4 === 1 || (sy === 0 && upE);
              const isNail = py % 4 === 2 && px % 11 === 0;
              const c = isNail ? ([150, 160, 172] as const) : isSeam ? bm.timberLo : isHi ? bm.timberHi : bm.timberMid;
              data[p] = c[0];
              data[p + 1] = c[1];
              data[p + 2] = c[2];
              data[p + 3] = 255;
            }
          }
          continue;
        }

        /* ── 5. BEDROCK：深色铆接重岩基座 ─────────────────────────── */
        if (mat === Material.BEDROCK) {
          for (let sy = 0; sy < ART_SUB; sy++) {
            const py = gy * ART_SUB + sy;
            const rowOff = (pyBase + sy) * artW + pxBase;
            for (let sx = 0; sx < ART_SUB; sx++) {
              const px = gx * ART_SUB + sx;
              const p = (rowOff + sx) * 4;
              const seam = px % 8 === 0 || py % 8 === 0;
              const rivet = px % 8 === 2 && py % 8 === 2;
              const base = seam ? 18 : rivet ? 52 : 28 + ((px + py) & 7);
              data[p] = base;
              data[p + 1] = base + 3;
              data[p + 2] = base + 10;
              data[p + 3] = 255;
            }
          }
          continue;
        }

        /* ── 6. 液体与动态元素：水面波纹高光、油膜反光、酸液冒泡、火焰核心 ── */
        hasAnimated = true;
        const surfEmpty = gy > 0 && cells[i - width] === Material.EMPTY;

        for (let sy = 0; sy < ART_SUB; sy++) {
          const py = gy * ART_SUB + sy;
          const rowOff = (pyBase + sy) * artW + pxBase;
          for (let sx = 0; sx < ART_SUB; sx++) {
            const px = gx * ART_SUB + sx;
            const p = (rowOff + sx) * 4;

            if (mat === Material.WATER) {
              if (electrified[i] > 0 && ((px + py + flicker) & 3) === 0) {
                data[p] = 255; data[p + 1] = 238; data[p + 2] = 136; data[p + 3] = 248;
              } else if (surfEmpty && sy === 0) {
                const glint = ((px + waveTick) % 14) < 3;
                data[p] = glint ? 224 : 112;
                data[p + 1] = glint ? 246 : 206;
                data[p + 2] = 255;
                data[p + 3] = 238;
              } else {
                const shimmer = ((px + py + waveTick) % 19) === 0 ? 18 : 0;
                data[p] = 44 + shimmer;
                data[p + 1] = 136 + shimmer;
                data[p + 2] = 228;
                data[p + 3] = 215;
              }
            } else if (mat === Material.OIL) {
              if (surfEmpty && sy === 0) {
                const sheen = ((px + waveTick) % 12) < 3;
                data[p] = sheen ? 206 : 152;
                data[p + 1] = sheen ? 132 : 82;
                data[p + 2] = sheen ? 255 : 226;
                data[p + 3] = 246;
              } else {
                data[p] = 72 + ((px + py) & 7);
                data[p + 1] = 32;
                data[p + 2] = 122 + ((px + py) & 7);
                data[p + 3] = 242;
              }
            } else if (mat === Material.ACID) {
              if (surfEmpty && sy === 0) {
                const bub = ((px + waveTick) % 10) < 2;
                data[p] = bub ? 228 : 152;
                data[p + 1] = 255;
                data[p + 2] = bub ? 186 : 104;
                data[p + 3] = 244;
              } else {
                data[p] = 88;
                data[p + 1] = 222;
                data[p + 2] = 64;
                data[p + 3] = 232;
              }
            } else if (mat === Material.FIRE) {
              const hot = (life[i] + px + py + flicker) % 3 === 0;
              data[p] = 255;
              data[p + 1] = hot ? 226 : 112;
              data[p + 2] = hot ? 118 : 42;
              data[p + 3] = 250;
            } else if (mat === Material.STEAM) {
              data[p] = 206;
              data[p + 1] = 224;
              data[p + 2] = 240;
              data[p + 3] = 126;
            }
          }
        }
      }
    }

    this.offCtx.putImageData(this.imageData, 0, 0);
    this.lastSyncKey = syncKey;
    this.lastStartGx = startGx;
    this.lastStartGy = startGy;
    this.lastSyncFlicker = flicker;
    this.viewportHasAnimated = hasAnimated;
    world.dirty = false;
  }

  /* ── 建筑内部结构细节：顶梁、斜撑与各层统一的隔间铁艺吊灯 ──────── */
  private drawBuildingDetails(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    bm: BiomeVisual,
    camX: number,
    camY: number,
    time: number
  ): void {
    const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;
    const viewRight = camX + WORLD_VIEW_WIDTH + 60;
    const viewBot = camY + WORLD_VIEW_HEIGHT + 60;
    const viewLeft = camX - 60;
    const viewTop = camY - 60;

    ctx.save();
    for (const b of world.placedBuildings) {
      if (b.w < 20 || b.h < 12) continue;
      if (b.id === 'time_rift' || b.id === 'alien_dome' || b.id === 'crystal_pillar') continue;
      const bx = b.gx * CELL_SIZE;
      const by = b.gy * CELL_SIZE;
      const bw = b.w * CELL_SIZE;
      const bh = b.h * CELL_SIZE;
      if (bx + bw < viewLeft || bx > viewRight || by + bh < viewTop || by > viewBot) continue;

      // 寻找顶板正下方的空腔行，铺设精致木/钢横梁 + 斜撑角架
      const beamGy = b.gy + 2;
      if (beamGy < 5 || beamGy >= world.height - 5) continue;
      for (let gx = b.gx + 2; gx < b.gx + b.w - 2; gx++) {
        if (world.isSolid(gx, beamGy)) continue;
        if (!world.isSolid(gx, beamGy - 1) && !world.isSolid(gx, beamGy - 2)) continue;
        const wx = gx * CELL_SIZE;
        const wy = beamGy * CELL_SIZE;
        ctx.fillStyle = rgb(bm.timberLo);
        ctx.fillRect(wx, wy, CELL_SIZE, 4);
        ctx.fillStyle = rgb(bm.timberMid);
        ctx.fillRect(wx, wy, CELL_SIZE, 2);
        ctx.fillStyle = rgb(bm.timberHi);
        ctx.fillRect(wx, wy, CELL_SIZE, 1);

        const leftWall = world.isSolid(gx - 1, beamGy);
        const rightWall = world.isSolid(gx + 1, beamGy);
        if (leftWall && !world.isSolid(gx, beamGy + 1)) {
          ctx.fillStyle = rgb(bm.timberLo);
          ctx.fillRect(wx, wy + 4, 4, 4);
          ctx.fillStyle = rgb(bm.timberHi);
          ctx.fillRect(wx + 2, wy + 4, 2, 2);
        }
        if (rightWall && !world.isSolid(gx, beamGy + 1)) {
          ctx.fillStyle = rgb(bm.timberLo);
          ctx.fillRect(wx, wy + 4, 4, 4);
          ctx.fillStyle = rgb(bm.timberHi);
          ctx.fillRect(wx, wy + 4, 2, 2);
        }
      }

      // 每隔约 34 格在建筑顶梁下垂挂一盏铁艺吊灯（保证全 6 层大厅都明亮立体）
      const lampGy = b.gy + 4;
      if (lampGy + 4 < world.height - 5) {
        const span = Math.max(1, b.w - 16);
        const count = Math.max(1, Math.min(6, Math.round(span / 36)));
        for (let k = 0; k < count; k++) {
          const lgx = Math.round(b.gx + 8 + ((k + 0.5) / count) * span);
          if (world.isSolid(lgx, lampGy) || world.isSolid(lgx, lampGy + 1) || world.isSolid(lgx, lampGy + 2)) continue;
          const cx = lgx * CELL_SIZE + 2;
          const cy = lampGy * CELL_SIZE;
          const flick = (Math.floor(time * 7 + lgx * 0.4) & 1) * 1;
          ctx.fillStyle = '#0e131b';
          ctx.fillRect(cx - 1, cy - 4, 2, 6);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(cx - 1, cy - 3, 2, 2);
          ctx.fillStyle = '#0b0e14';
          ctx.fillRect(cx - 4, cy + 2, 8, 10);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(cx - 4, cy + 2, 8, 2);
          ctx.fillRect(cx - 4, cy + 10, 8, 2);
          ctx.fillStyle = bm.lampHex;
          ctx.fillRect(cx - 2, cy + 4, 4, 6);
          ctx.fillStyle = '#fffbeb';
          ctx.fillRect(cx - 1, cy + 5 + flick, 2, 3);
        }
      }
    }
    ctx.restore();
  }

  /* ── 精雕装饰层：2px 铁艺吊灯、细铁链、管道、挂旗与晶簇 ─────────── */
  private drawDecorLayer(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    bm: BiomeVisual,
    camX: number,
    camY: number,
    time: number
  ): void {
    const startGx = Math.floor(camX / CELL_SIZE) - 10;
    const startGy = Math.floor(camY / CELL_SIZE) - 10;
    const endGx = startGx + Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE) + 20;
    const endGy = startGy + Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE) + 20;

    ctx.save();
    for (const d of world.decor) {
      if (d.gx > endGx || d.gy > endGy || d.gx + 10 < startGx || d.gy + 10 < startGy) continue;
      this.paintDecor(ctx, world, bm, d, time);
    }
    ctx.restore();
  }

  private paintDecor(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    bm: BiomeVisual,
    d: DecorSprite,
    time: number
  ): void {
    const wx = d.gx * CELL_SIZE;
    const wy = d.gy * CELL_SIZE;

    /* 发光类与高频棋盘类装饰替换为精雕 2px 像素件（依然严格检查空腔，地形破坏自动隐藏） */
    if (d.kind === 'lamp' || d.kind === 'sconce' || d.kind === 'path_lamp') {
      if (world.isSolid(d.gx + 1, d.gy + 1)) return;
      const cx = wx + 6;
      const cy = wy + 4;
      const isPath = d.kind === 'path_lamp';
      const flameCol = isPath ? '#3da5ff' : bm.lampHex;
      const coreCol = isPath ? '#e0f2fe' : '#fffbeb';
      const flick = (Math.floor(time * 7 + d.gx * 0.5) & 1) * 2;
      ctx.globalAlpha = 1;
      // 细吊链
      if (d.kind === 'lamp') {
        ctx.fillStyle = '#0e131b';
        ctx.fillRect(cx - 1, wy, 2, 4);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(cx - 1, wy + 1, 2, 2);
      }
      // 铁艺灯笼框
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(cx - 4, cy, 8, 12);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(cx - 4, cy, 8, 2);
      ctx.fillRect(cx - 4, cy + 10, 8, 2);
      // 灯芯火焰
      ctx.fillStyle = flameCol;
      ctx.fillRect(cx - 2, cy + 2, 4, 8);
      ctx.fillStyle = coreCol;
      ctx.fillRect(cx - 1, cy + 3 + flick * 0.5, 2, 4);
      return;
    }

    if (d.kind === 'chain') {
      if (world.isSolid(d.gx + 1, d.gy)) return;
      ctx.globalAlpha = 0.85;
      const cx = wx + 5;
      for (let r = 0; r < 5; r++) {
        if (world.isSolid(d.gx + 1, d.gy + r)) break;
        ctx.fillStyle = '#0e131b';
        ctx.fillRect(cx - 1, wy + r * 4, 4, 4);
        ctx.fillStyle = r % 2 === 0 ? '#64748b' : '#94a3b8';
        ctx.fillRect(cx, wy + r * 4 + 1, 2, 2);
      }
      return;
    }

    if (d.kind === 'banner') {
      if (world.isSolid(d.gx + 1, d.gy + 1)) return;
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = '#0d1016';
      ctx.fillRect(wx, wy, 14, 22);
      ctx.fillStyle = bm.bannerTrim;
      ctx.fillRect(wx, wy, 14, 3);
      ctx.fillStyle = bm.bannerColor;
      ctx.fillRect(wx + 2, wy + 3, 10, 15);
      ctx.fillRect(wx + 2, wy + 18, 4, 4);
      ctx.fillRect(wx + 8, wy + 18, 4, 3);
      ctx.fillStyle = bm.bannerTrim;
      ctx.fillRect(wx + 6, wy + 6, 2, 8);
      ctx.fillRect(wx + 4, wy + 9, 6, 2);
      return;
    }

    if (d.kind === 'crystal_shard') {
      if (world.isSolid(d.gx + 1, d.gy + 2)) return;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b1420';
      ctx.fillRect(wx + 2, wy + 2, 8, 16);
      ctx.fillStyle = '#0891b2';
      ctx.fillRect(wx + 4, wy + 4, 4, 12);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(wx + 5, wy + 3, 2, 10);
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(wx + 5, wy + 5, 2, 4);
      return;
    }

    // 其余装饰按紧凑像素绘制并降低高频刺眼度
    const size = decorSize(d.kind);
    ctx.globalAlpha = d.layer === 'back' ? 0.68 : 0.92;
    for (let r = 0; r < size.h; r++) {
      for (let c = 0; c < size.w; c++) {
        const ch = decorCharAt(d.kind, r, c);
        if (!ch) continue;
        const gx = d.gx + c;
        const gy = d.gy + r;
        if (world.isSolid(gx, gy)) continue;
        const col = DECOR_PALETTE[ch];
        if (!col) continue;
        // 格栅/齿轮/刻痕按 2px 精细线绘制，避免变成大块马赛克
        if (d.kind === 'grate' || d.kind === 'tally' || d.kind === 'gear') {
          ctx.fillStyle = '#0e131a';
          ctx.fillRect(gx * CELL_SIZE, gy * CELL_SIZE, CELL_SIZE, CELL_SIZE);
          ctx.fillStyle = col;
          ctx.fillRect(gx * CELL_SIZE + 1, gy * CELL_SIZE + 1, 2, 2);
        } else {
          ctx.fillStyle = col;
          ctx.fillRect(gx * CELL_SIZE, gy * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        }
      }
    }
  }

  /* ── 2D 动态 Multiply 光照贴图 ─────────────────────────────────── */
  private applyDynamicLighting(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    bm: BiomeVisual,
    camX: number,
    camY: number
  ): void {
    const { world, player, props, enemies, projectiles, beams, time } = state;
    const lCtx = this.lightCtx;
    const lw = this.lightW;
    const lh = this.lightH;
    const sx = lw / WORLD_VIEW_WIDTH;
    const sy = lh / WORLD_VIEW_HEIGHT;

    // 1. 环境基础光（1 层地表开阔天光自动提亮，地下保持冷暖氛围且保证清晰可读）
    let ar = bm.ambientLight[0];
    let ag = bm.ambientLight[1];
    let ab = bm.ambientLight[2];
    if (world.floor === 1 && !world.isSubRegion && camY < 220) {
      const skyT = Math.max(0, Math.min(1, 1 - camY / 220));
      ar = Math.round(ar + (205 - ar) * skyT);
      ag = Math.round(ag + (212 - ag) * skyT);
      ab = Math.round(ab + (228 - ab) * skyT);
    }

    lCtx.globalCompositeOperation = 'source-over';
    lCtx.fillStyle = `rgb(${ar},${ag},${ab})`;
    lCtx.fillRect(0, 0, lw, lh);

    lCtx.globalCompositeOperation = 'lighter';

    const addLight = (wx: number, wy: number, radiusWorld: number, rgb: readonly [number, number, number], str: number) => {
      const lx = (wx - camX) * sx;
      const ly = (wy - camY) * sy;
      const r = radiusWorld * sx;
      if (lx + r < 0 || lx - r > lw || ly + r < 0 || ly - r > lh) return;
      const g = lCtx.createRadialGradient(lx, ly, 0.5, lx, ly, r);
      g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${str.toFixed(3)})`);
      g.addColorStop(0.5, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(str * 0.42).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      lCtx.fillStyle = g;
      lCtx.fillRect(lx - r, ly - r, r * 2, r * 2);
    };

    // 2. 主角个人视野光晕 + 360° 精准定向头灯光锥
    const pcx = player.x + player.width * 0.5;
    const pcy = player.y + player.height * 0.5;
    addLight(pcx, pcy, 155, [218, 228, 245], 0.72);

    const facing = Math.cos(player.aimAngle) >= 0 ? 1 : -1;
    const hlWx = pcx + facing * 5;
    const hlWy = player.y + 4;
    const hlx = (hlWx - camX) * sx;
    const hly = (hlWy - camY) * sy;
    const beamLen = 175 * sx;
    const tipX = hlx + Math.cos(player.aimAngle) * beamLen;
    const tipY = hly + Math.sin(player.aimAngle) * beamLen;
    const coneG = lCtx.createLinearGradient(hlx, hly, tipX, tipY);
    coneG.addColorStop(0, 'rgba(255, 244, 206, 0.85)');
    coneG.addColorStop(0.6, 'rgba(255, 228, 164, 0.34)');
    coneG.addColorStop(1, 'rgba(255, 224, 152, 0)');
    lCtx.fillStyle = coneG;
    lCtx.beginPath();
    lCtx.moveTo(hlx, hly);
    lCtx.lineTo(hlx + Math.cos(player.aimAngle - 0.32) * beamLen, hly + Math.sin(player.aimAngle - 0.32) * beamLen);
    lCtx.lineTo(hlx + Math.cos(player.aimAngle + 0.32) * beamLen, hly + Math.sin(player.aimAngle + 0.32) * beamLen);
    lCtx.closePath();
    lCtx.fill();

    if (player.jetpackActive) {
      addLight(pcx, player.y + player.height + 4, 65, [255, 138, 48], 0.75);
    }

    // 3. 建筑内吊灯/壁灯/路灯/晶簇 + 内置大厅吊灯（让全 6 层建筑都拥有温暖光池）
    let lampCount = 0;
    const startGx = Math.floor(camX / CELL_SIZE) - 24;
    const startGy = Math.floor(camY / CELL_SIZE) - 24;
    const endGx = startGx + Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE) + 48;
    const endGy = startGy + Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE) + 48;

    for (const b of world.placedBuildings) {
      if (b.w < 20 || b.h < 12) continue;
      if (b.id === 'time_rift' || b.id === 'alien_dome' || b.id === 'crystal_pillar') continue;
      if (b.gx + b.w < startGx || b.gx > endGx || b.gy + b.h < startGy || b.gy > endGy) continue;
      const lampGy = b.gy + 5;
      const span = Math.max(1, b.w - 16);
      const count = Math.max(1, Math.min(6, Math.round(span / 36)));
      for (let k = 0; k < count; k++) {
        const lgx = Math.round(b.gx + 8 + ((k + 0.5) / count) * span);
        if (world.isSolid(lgx, lampGy)) continue;
        const flick = 0.9 + Math.sin(time * 3.6 + lgx * 0.27) * 0.1;
        addLight(lgx * CELL_SIZE + 2, lampGy * CELL_SIZE + 4, 128, bm.lampRgb, 0.96 * flick);
      }
    }

    for (const d of world.decor) {
      if (lampCount >= 24) break;
      if (!LIGHT_DECOR.has(d.kind)) continue;
      if (d.gx < startGx || d.gx > endGx || d.gy < startGy || d.gy > endGy) continue;
      if (world.isSolid(d.gx, d.gy)) continue;
      const flick = 0.88 + Math.sin(time * 3.8 + d.gx * 0.31 + d.gy * 0.13) * 0.12;
      const col: readonly [number, number, number] =
        d.kind === 'path_lamp' ? [74, 184, 255] : d.kind === 'crystal_shard' ? [104, 236, 248] : bm.lampRgb;
      addLight(d.gx * CELL_SIZE + 6, d.gy * CELL_SIZE + 8, d.kind === 'crystal_shard' ? 78 : 112, col, 0.92 * flick);
      lampCount++;
    }

    // 4. 交互物件光源（宝箱、下行者、未读档案、元素晶簇、传送门、密室门）
    for (const prop of props) {
      const cx = prop.x + prop.width * 0.5;
      const cy = prop.y + prop.height * 0.5;
      if (prop.kind === 'chest' && !prop.opened) {
        addLight(cx, cy, 74, [255, 208, 102], 0.65);
      } else if (prop.kind === 'descender') {
        addLight(cx, cy, 92, [74, 184, 255], 0.82);
      } else if (prop.kind === 'archive' && !prop.opened) {
        addLight(cx, cy, 56, [255, 184, 68], 0.58);
      } else if (prop.kind === 'geode_ion') {
        addLight(cx, cy, 62, [102, 232, 249], 0.62);
      } else if (prop.kind === 'geode_acid') {
        addLight(cx, cy, 62, [154, 242, 86], 0.58);
      }
    }

    if (!world.isSubRegion) {
      const portal = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
      addLight(portal.x, portal.y, 110, state.portalUnlocked ? [74, 198, 255] : [140, 160, 190], state.portalUnlocked ? 0.88 : 0.42);
    }
    const vault = world.gridToWorldCenter(world.vaultEntryCell.x, world.vaultEntryCell.y);
    addLight(vault.x, vault.y, 92, world.isSubRegion ? [74, 198, 255] : [255, 184, 68], 0.72);

    // 5. 战斗光源：弹幕、激光、燃烧敌人与 Boss
    for (let i = 0; i < Math.min(projectiles.length, 20); i++) {
      const pr = projectiles[i];
      addLight(pr.x, pr.y, 44, this.hexToRgb(pr.color, [255, 210, 120]), 0.65);
    }
    for (const beam of beams) {
      addLight((beam.x1 + beam.x2) * 0.5, (beam.y1 + beam.y2) * 0.5, 95, this.hexToRgb(beam.color, [120, 220, 255]), 0.75);
    }
    for (const e of enemies) {
      if (e.def.isBoss || e.statuses.burning > 0 || e.statuses.electrified > 0) {
        const cx = e.x + e.def.width * 0.5;
        const cy = e.y + e.def.height * 0.5;
        const col: readonly [number, number, number] =
          e.statuses.electrified > 0 ? [255, 234, 118] : e.def.kind === 'abyss' ? [184, 132, 255] : [255, 116, 56];
        addLight(cx, cy, e.def.isBoss ? 128 : 54, col, e.def.isBoss ? 0.86 : 0.55);
      }
    }

    // 6. 粗采样视口内的火焰 / 强酸 / 带电水塘，让元素反应真实照亮周围岩壁
    let envLights = 0;
    const gx0 = Math.max(4, Math.floor(camX / CELL_SIZE));
    const gy0 = Math.max(4, Math.floor(camY / CELL_SIZE));
    const gx1 = Math.min(world.width - 5, gx0 + Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE));
    const gy1 = Math.min(world.height - 5, gy0 + Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE));
    for (let gy = gy0; gy < gy1 && envLights < 18; gy += 8) {
      const row = gy * world.width;
      for (let gx = gx0; gx < gx1 && envLights < 18; gx += 8) {
        const idx = row + gx;
        const m = world.cells[idx] as Material;
        if (m === Material.FIRE) {
          addLight(gx * CELL_SIZE, gy * CELL_SIZE, 86, [255, 124, 48], 0.85);
          envLights++;
        } else if (m === Material.ACID) {
          addLight(gx * CELL_SIZE, gy * CELL_SIZE, 64, [132, 245, 86], 0.5);
          envLights++;
        } else if (m === Material.WATER && world.electrified[idx] > 0) {
          addLight(gx * CELL_SIZE, gy * CELL_SIZE, 74, [255, 236, 128], 0.72);
          envLights++;
        }
      }
    }

    // 7. Multiply 叠合到世界画面
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas, 0, 0, WORLD_VIEW_WIDTH, WORLD_VIEW_HEIGHT);
    ctx.restore();
  }

  /* ── 极克制的头灯体积微光束 ────────────────────────────────────── */
  private drawHeadlampBeamHaze(ctx: CanvasRenderingContext2D, player: RenderPlayer): void {
    const pcx = player.x + player.width * 0.5;
    const facing = Math.cos(player.aimAngle) >= 0 ? 1 : -1;
    const hlx = pcx + facing * 5;
    const hly = player.y + 4;
    const len = 120;
    const grad = ctx.createLinearGradient(hlx, hly, hlx + Math.cos(player.aimAngle) * len, hly + Math.sin(player.aimAngle) * len);
    grad.addColorStop(0, 'rgba(255, 242, 198, 0.14)');
    grad.addColorStop(0.55, 'rgba(255, 232, 176, 0.05)');
    grad.addColorStop(1, 'rgba(255, 224, 152, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(hlx, hly);
    ctx.lineTo(hlx + Math.cos(player.aimAngle - 0.24) * len, hly + Math.sin(player.aimAngle - 0.24) * len);
    ctx.lineTo(hlx + Math.cos(player.aimAngle + 0.24) * len, hly + Math.sin(player.aimAngle + 0.24) * len);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ── 紧凑灯芯微光（替代原版超大雾团，不糊墙面也不盖字） ────────── */
  private drawLampCoreGlows(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    bm: BiomeVisual,
    camX: number,
    camY: number,
    time: number
  ): void {
    const startGx = Math.floor(camX / CELL_SIZE) - 10;
    const startGy = Math.floor(camY / CELL_SIZE) - 10;
    const endGx = startGx + Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE) + 20;
    const endGy = startGy + Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE) + 20;
    let drawn = 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of world.placedBuildings) {
      if (b.w < 20 || b.h < 12) continue;
      if (b.id === 'time_rift' || b.id === 'alien_dome' || b.id === 'crystal_pillar') continue;
      if (b.gx + b.w < startGx || b.gx > endGx || b.gy + b.h < startGy || b.gy > endGy) continue;
      const lampGy = b.gy + 4;
      const span = Math.max(1, b.w - 16);
      const count = Math.max(1, Math.min(6, Math.round(span / 36)));
      for (let k = 0; k < count; k++) {
        const lgx = Math.round(b.gx + 8 + ((k + 0.5) / count) * span);
        if (world.isSolid(lgx, lampGy + 1)) continue;
        const cx = lgx * CELL_SIZE + 2;
        const cy = lampGy * CELL_SIZE + 7;
        const flick = 0.88 + Math.sin(time * 3.6 + lgx * 0.27) * 0.12;
        const r = 22;
        const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        grad.addColorStop(0, `rgba(${bm.lampRgb[0]},${bm.lampRgb[1]},${bm.lampRgb[2]},${(0.32 * flick).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${bm.lampRgb[0]},${bm.lampRgb[1]},${bm.lampRgb[2]},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
    for (const d of world.decor) {
      if (drawn >= 16) break;
      if (!LIGHT_DECOR.has(d.kind)) continue;
      if (d.gx < startGx || d.gx > endGx || d.gy < startGy || d.gy > endGy) continue;
      if (world.isSolid(d.gx, d.gy)) continue;
      const cx = d.gx * CELL_SIZE + 6;
      const cy = d.gy * CELL_SIZE + 9;
      const flick = 0.85 + Math.sin(time * 3.4 + d.gx * 0.31) * 0.15;
      const col = d.kind === 'path_lamp' ? [61, 165, 255] : d.kind === 'crystal_shard' ? [103, 232, 249] : bm.lampRgb;
      const r = 20;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
      grad.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${(0.32 * flick).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      drawn++;
    }
    ctx.restore();
  }

  /* ── 地标光束：干净的体积天窗光柱 + 漂浮像素星火 ────────────────── */
  private drawLandmarkBeacons(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    bm: BiomeVisual,
    camX: number,
    camY: number,
    time: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const b of world.placedBuildings) {
      const cx = (b.gx + b.w / 2) * CELL_SIZE;
      const top = b.gy * CELL_SIZE;
      if (cx < camX - 120 || cx > camX + WORLD_VIEW_WIDTH + 120 || top < camY - 160 || top > camY + WORLD_VIEW_HEIGHT + 160) {
        continue;
      }

      if (b.w < 90) {
        // 小型建筑：门楣暖色像素星点
        const flick = 0.65 + Math.sin(time * 3.2 + b.gx * 0.07) * 0.2;
        const g = ctx.createRadialGradient(cx, top + 14, 1, cx, top + 14, 22);
        g.addColorStop(0, `rgba(${bm.lampRgb[0]},${bm.lampRgb[1]},${bm.lampRgb[2]},${(0.28 * flick).toFixed(3)})`);
        g.addColorStop(1, `rgba(${bm.lampRgb[0]},${bm.lampRgb[1]},${bm.lampRgb[2]},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(cx - 22, top - 8, 44, 44);
        continue;
      }

      // 大型地标：柔和体积光柱 + 上升像素微尘
      const shaftH = 128;
      const grad = ctx.createLinearGradient(cx, top - shaftH, cx, top + 36);
      grad.addColorStop(0, `rgba(${bm.shaftRgb[0]},${bm.shaftRgb[1]},${bm.shaftRgb[2]},0)`);
      grad.addColorStop(0.5, `rgba(${bm.shaftRgb[0]},${bm.shaftRgb[1]},${bm.shaftRgb[2]},0.14)`);
      grad.addColorStop(1, `rgba(${bm.shaftRgb[0]},${bm.shaftRgb[1]},${bm.shaftRgb[2]},0.04)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - 14, top - shaftH);
      ctx.lineTo(cx + 14, top - shaftH);
      ctx.lineTo(cx + 30, top + 36);
      ctx.lineTo(cx - 30, top + 36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(${bm.shaftRgb[0]},${bm.shaftRgb[1]},${bm.shaftRgb[2]},0.72)`;
      for (let k = 0; k < 5; k++) {
        const sy = top + 16 - ((time * 24 + k * 27) % (shaftH + 10));
        const sx = cx - 12 + k * 6 + Math.sin(time * 2 + k) * 2;
        ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
      }
    }
    ctx.restore();
  }

  /* ── 地面叙事细节与碎石 ────────────────────────────────────────── */
  private drawNarrativeProps(ctx: CanvasRenderingContext2D, world: GridWorld, camX: number, camY: number): void {
    const startGx = Math.floor(camX / CELL_SIZE);
    const startGy = Math.floor(camY / CELL_SIZE);
    const cols = Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE);
    const rows = Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE);

    for (let gy = startGy; gy < startGy + rows; gy += 9) {
      for (let gx = startGx; gx < startGx + cols; gx += 13) {
        if (gx < 2 || gy < 2 || gx >= world.width - 2 || gy >= world.height - 2) continue;
        if (world.isSolid(gx, gy) || !world.isSolid(gx, gy + 1)) continue;
        const hash = ((gx * 2654435761) ^ (gy * 40503)) >>> 0;
        const kind = hash % 5;
        const wx = gx * CELL_SIZE;
        const wy = gy * CELL_SIZE;
        ctx.save();
        ctx.globalAlpha = 0.85;
        if (kind === 0) {
          ctx.fillStyle = '#0e1118';
          ctx.fillRect(wx, wy + 1, 10, 4);
          ctx.fillStyle = '#d8d2c4';
          ctx.fillRect(wx + 2, wy + 2, 6, 2);
          ctx.fillRect(wx + 1, wy + 3, 2, 1);
          ctx.fillRect(wx + 7, wy + 3, 2, 1);
        } else if (kind === 1) {
          ctx.fillStyle = '#0e1118';
          ctx.fillRect(wx, wy - 5, 10, 10);
          ctx.fillStyle = '#7a5230';
          ctx.fillRect(wx + 4, wy - 3, 2, 7);
          ctx.fillStyle = '#9aa7b4';
          ctx.fillRect(wx + 1, wy - 4, 8, 2);
        } else if (kind === 2) {
          ctx.fillStyle = 'rgba(180, 60, 50, 0.8)';
          ctx.fillRect(wx + 2, wy, 8, 2);
          ctx.fillRect(wx + 5, wy - 3, 2, 7);
        } else if (kind === 3) {
          ctx.fillStyle = '#0e1118';
          ctx.fillRect(wx + 1, wy + 1, 9, 4);
          ctx.fillStyle = '#786e64';
          ctx.fillRect(wx + 2, wy + 2, 3, 2);
          ctx.fillRect(wx + 6, wy + 1, 3, 3);
        } else {
          ctx.fillStyle = 'rgba(200, 210, 220, 0.55)';
          ctx.fillRect(wx + 2, wy - 2, 1, 6);
          ctx.fillRect(wx + 5, wy - 2, 1, 6);
          ctx.fillRect(wx + 8, wy - 2, 1, 6);
        }
        ctx.restore();
      }
    }
  }

  private drawGroundClutter(ctx: CanvasRenderingContext2D, world: GridWorld, time: number): void {
    void time;
    const cx0 = Math.floor(this.clutterCamX / CELL_SIZE);
    const cy0 = Math.floor(this.clutterCamY / CELL_SIZE);
    const cols = Math.ceil(WORLD_VIEW_WIDTH / CELL_SIZE) + 2;
    const rows = Math.ceil(WORLD_VIEW_HEIGHT / CELL_SIZE) + 2;

    for (let gy = cy0; gy < cy0 + rows; gy++) {
      for (let gx = cx0; gx < cx0 + cols; gx++) {
        if (!world.inBounds(gx, gy)) continue;
        const h = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
        if (h % 97 !== 0) continue;
        if (world.get(gx, gy) !== Material.EMPTY) continue;
        if (!world.isSolid(gx, gy + 1)) continue;
        const wx = gx * CELL_SIZE;
        const wy = gy * CELL_SIZE;
        const kind = (h >>> 8) % 3;
        if (kind === 0) {
          ctx.fillStyle = 'rgba(148, 130, 108, 0.8)';
          ctx.fillRect(wx, wy + 2, 4, 2);
          ctx.fillRect(wx + 4, wy + 3, 2, 1);
        } else if (kind === 1) {
          ctx.fillStyle = 'rgba(210, 204, 190, 0.78)';
          ctx.fillRect(wx + 1, wy + 2, 6, 2);
          ctx.fillRect(wx + 7, wy + 1, 2, 3);
        } else {
          ctx.fillStyle = world.floor === 4 ? 'rgba(79, 216, 232, 0.28)' : 'rgba(116, 162, 102, 0.28)';
          ctx.fillRect(wx, wy + 2, 6, 2);
        }
      }
    }
  }

  /* ── 遗迹密室拱门 ──────────────────────────────────────────────── */
  private drawVaultDoorway(ctx: CanvasRenderingContext2D, world: GridWorld, time: number): void {
    const center = world.gridToWorldCenter(world.vaultEntryCell.x, world.vaultEntryCell.y);
    const glow = 0.55 + Math.sin(time * 4) * 0.2;
    ctx.save();
    ctx.fillStyle = '#090c12';
    ctx.fillRect(center.x - 16, center.y - 22, 32, 36);
    ctx.fillStyle = world.isSubRegion ? '#0c4a6e' : '#451a03';
    ctx.fillRect(center.x - 14, center.y - 20, 28, 32);
    ctx.strokeStyle = world.isSubRegion ? '#38bdf8' : '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(center.x - 14, center.y - 20, 28, 32);

    ctx.fillStyle = world.isSubRegion
      ? `rgba(56, 189, 248, ${glow * 0.55})`
      : `rgba(251, 191, 36, ${glow * 0.55})`;
    ctx.fillRect(center.x - 10, center.y - 16, 20, 26);
    ctx.restore();

    this.pendingBadges.push({
      wx: center.x,
      wy: center.y - 30,
      keyText: 'E',
      label: world.isSubRegion ? '返回主区域' : '遗迹密室',
      borderColor: world.isSubRegion ? 'rgba(56, 189, 248, 0.85)' : 'rgba(251, 191, 36, 0.85)',
      keyColor: world.isSubRegion ? '#38bdf8' : '#ffb02e',
    });
  }

  /* ── 井梯传送门 ────────────────────────────────────────────────── */
  private drawPortal(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    unlocked: boolean,
    time: number
  ): void {
    const center = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
    const pulse = 1 + Math.sin(time * 5) * 0.1;
    const radius = 17 * pulse;

    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? 'rgba(56, 189, 248, 0.22)' : 'rgba(148, 163, 184, 0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = unlocked ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? '#a855f7' : '#334155';
    ctx.fill();
    ctx.restore();

    this.pendingBadges.push({
      wx: center.x,
      wy: center.y - radius - 14,
      keyText: unlocked ? 'E' : '!',
      label: unlocked ? '下层井梯' : '清敌解锁',
      borderColor: unlocked ? 'rgba(56, 189, 248, 0.88)' : 'rgba(148, 163, 184, 0.6)',
      keyColor: unlocked ? '#38bdf8' : '#94a3b8',
    });
  }

  /* ── 精雕场景道具（深色像素描边 + 高光体积） ───────────────────── */
  private drawProp(ctx: CanvasRenderingContext2D, prop: WorldProp, time: number): void {
    const cx = prop.x + prop.width * 0.5;
    const cy = prop.y + prop.height * 0.5;
    ctx.save();

    if (prop.kind === 'oil_barrel') {
      const x = Math.round(prop.x);
      const y = Math.round(prop.y);
      ctx.fillStyle = '#0b0a12';
      ctx.fillRect(x - 1, y - 1, prop.width + 2, prop.height + 2);
      ctx.fillStyle = '#581c87';
      ctx.fillRect(x + 1, y + 2, prop.width - 2, prop.height - 4);
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(x + 2, y + 3, 5, prop.height - 6);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(x, y, prop.width, 3);
      ctx.fillRect(x, y + prop.height - 3, prop.width, 3);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + 1, Math.round(cy) - 3, prop.width - 2, 6);
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(x + 4, Math.round(cy) - 3, 2, 6);
      ctx.fillRect(x + prop.width - 6, Math.round(cy) - 3, 2, 6);
    } else if (prop.kind === 'water_sac') {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx, prop.y);
      ctx.bezierCurveTo(prop.x + prop.width + 2, cy, prop.x + prop.width, prop.y + prop.height, cx, prop.y + prop.height);
      ctx.bezierCurveTo(prop.x, prop.y + prop.height, prop.x - 2, cy, cx, prop.y);
      ctx.fill();
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(Math.round(cx - 4), Math.round(cy - 2), 3, 4);
    } else if (prop.kind === 'acid_tank') {
      const x = Math.round(prop.x);
      const y = Math.round(prop.y);
      ctx.fillStyle = '#09120c';
      ctx.fillRect(x - 1, y - 1, prop.width + 2, prop.height + 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(x + 2, y + 3, prop.width - 4, prop.height - 6);
      const bubbleY = y + prop.height - 5 - ((time * 18) % Math.max(4, prop.height - 9));
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(x + 3, Math.round(cy - 1), prop.width - 6, Math.round(prop.height * 0.44));
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(Math.round(cx - 2), Math.round(bubbleY), 2, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x, y, prop.width, 3);
      ctx.fillRect(x, y + prop.height - 3, prop.width, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 1, y, prop.width - 2, 1);
    } else if (prop.kind === 'geode_ion' || prop.kind === 'geode_acid') {
      const isIon = prop.kind === 'geode_ion';
      const core = isIon ? '#67e8f9' : '#a3e635';
      const edge = isIon ? '#0e7490' : '#3f6212';
      const pulse = 0.65 + Math.sin(time * 3 + prop.id) * 0.25;
      ctx.fillStyle = edge;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(a) * (prop.width * 0.62);
        const py = cy + Math.sin(a) * (prop.height * 0.72);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#090c12';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = core;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(a) * (prop.width * 0.36);
        const py = cy + Math.sin(a) * (prop.height * 0.44);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = core;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (prop.kind === 'descender') {
      // 精雕斗篷下行者 + 脚下符文石座 + 上升冷蓝符文微粒
      const breath = Math.round(Math.sin(time * 1.8) * 0.8);
      const sc = 1.65;
      const drawW = 12 * sc;
      const drawH = 16 * sc;
      const ox = Math.round(cx - drawW * 0.5);
      const oy = Math.round(prop.y + prop.height - drawH + breath);

      // 石座与符文线
      ctx.fillStyle = '#090d14';
      ctx.fillRect(Math.round(cx - 14), Math.round(prop.y + prop.height - 2), 28, 3);
      ctx.fillStyle = '#3da5ff';
      ctx.fillRect(Math.round(cx - 11), Math.round(prop.y + prop.height - 2), 22, 1.5);

      this.drawPixelMatrix(ctx, DESCENDER_ROWS, DESCENDER_PAL, ox, oy, sc);

      for (let k = 0; k < 4; k++) {
        const rx = cx - 8 + k * 5 + Math.sin(time * 2 + k) * 2;
        const ry = prop.y + prop.height - 4 - ((time * 16 + k * 11) % 30);
        ctx.fillStyle = k % 2 === 0 ? '#7dd3fc' : '#38bdf8';
        ctx.fillRect(Math.round(rx), Math.round(ry), 2, 2);
      }

      if (!prop.opened) {
        this.pendingBadges.push({
          wx: cx,
          wy: oy - 12,
          keyText: 'E',
          label: '下行者',
          borderColor: 'rgba(61, 165, 255, 0.85)',
          keyColor: '#3da5ff',
        });
      }
    } else if (prop.kind === 'archive') {
      const x = Math.round(prop.x);
      const y = Math.round(prop.y);
      const lit = !prop.opened;
      ctx.fillStyle = '#090c12';
      ctx.fillRect(x + 1, y + 1, prop.width - 2, prop.height - 1);
      ctx.fillStyle = '#2a333f';
      ctx.fillRect(x + 3, y + 4, prop.width - 6, prop.height - 6);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x + 2, y + 3, prop.width - 4, 2);
      ctx.fillRect(x + 2, y + prop.height - 4, prop.width - 4, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(Math.round(cx - 1), y + 6, 2, prop.height - 11);
      if (lit) {
        const pulse = 0.6 + Math.sin(time * 3.4) * 0.3;
        ctx.fillStyle = `rgba(255, 196, 72, ${pulse.toFixed(2)})`;
        ctx.fillRect(Math.round(cx - 3), y, 6, 3);
        this.pendingBadges.push({
          wx: cx,
          wy: y - 10,
          keyText: 'E',
          label: '档案',
          borderColor: 'rgba(255, 176, 46, 0.8)',
          keyColor: '#ffb02e',
        });
      }
    } else if (prop.kind === 'chest') {
      const ornate = prop.chestStyle !== 'ruined';
      const pal: Record<string, string> = prop.opened
        ? { '4': '#0b0e14', g: '#64748b', '1': '#475569', '0': '#334155', '2': '#94a3b8', y: '#cbd5e1' }
        : ornate
          ? { '4': '#0c0a0e', g: '#eab308', '1': '#a16207', '0': '#713f12', '2': '#fde68a', y: '#67e8f9' }
          : { '4': '#0c0a0e', g: '#c9882c', '1': '#8c5319', '0': '#5e3510', '2': '#64748b', y: '#fef08a' };
      const sc = 1.65;
      const drawW = 14 * sc;
      const drawH = 9 * sc;
      const ox = Math.round(cx - drawW * 0.5);
      const oy = Math.round(prop.y + prop.height - drawH);

      // 石底座
      ctx.fillStyle = '#0e1118';
      ctx.fillRect(ox - 2, Math.round(prop.y + prop.height - 2), Math.round(drawW) + 4, 3);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(ox, Math.round(prop.y + prop.height - 2), Math.round(drawW), 1.5);

      this.drawPixelMatrix(ctx, CHEST_ROWS, pal, ox, oy, sc);

      if (!prop.opened) {
        // 定时 4 角星高光闪点
        const gp = (time * 1.5 + prop.id * 0.7) % 2.4;
        if (gp < 0.45) {
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(ox + 5, oy + 2, 6, 2);
          ctx.fillRect(ox + 7, oy, 2, 6);
        }
        this.pendingBadges.push({
          wx: cx,
          wy: oy - 12,
          keyText: 'E',
          label: '宝箱',
          borderColor: 'rgba(255, 198, 88, 0.88)',
          keyColor: '#ffb02e',
        });
      }
    }
    ctx.restore();
  }

  /* ── 通用像素矩阵绘制辅助 ──────────────────────────────────────── */
  private drawPixelMatrix(
    ctx: CanvasRenderingContext2D,
    rows: readonly string[],
    palette: Record<string, string>,
    ox: number,
    oy: number,
    scale: number
  ): void {
    const sz = Math.ceil(scale);
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const col = palette[line[c]];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(ox + c * scale), Math.round(oy + r * scale), sz, sz);
      }
    }
  }

  /* ── 精雕外骨骼矿工主角 + 360° 武器朝向 ────────────────────────── */
  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: RenderPlayer,
    hurtFlash: number,
    time: number
  ): void {
    const { x, y, width, height, aimAngle, weaponColor, weaponId, jetpackActive, invulnTimer, statuses } = player;
    const cx = x + width * 0.5;
    const facingRight = Math.cos(aimAngle) >= 0;
    const bob = Math.sin(time * 3.4) > 0.6 ? 1 : 0;

    ctx.save();
    if (invulnTimer > 0 && Math.floor(time * 20) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // 脚下接地投影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(Math.round(cx - 8), Math.round(y + height - 1), 16, 2);

    // 喷气背包尾焰
    if (jetpackActive) {
      const fh = 7 + Math.sin(time * 42) * 3;
      const jetX = facingRight ? x + 1 : x + width - 6;
      ctx.fillStyle = '#f97316';
      ctx.fillRect(Math.round(jetX), Math.round(y + height - 2), 5, Math.round(fh));
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(jetX + 1), Math.round(y + height - 2), 3, Math.round(fh * 0.55));
    }

    // 精雕矿工外骨骼精灵（原生朝左，朝右时水平镜像翻转）
    const sc = 1.65;
    const drawW = 12 * sc;
    const drawH = 14 * sc;
    const ox = Math.round(cx - drawW * 0.5);
    const oy = Math.round(y + height - drawH + bob);
    const pal = hurtFlash > 0.2 ? EXO_MINER_HURT_PAL : EXO_MINER_PAL;

    if (!facingRight) {
      this.drawPixelMatrix(ctx, EXO_MINER_ROWS, pal, ox, oy, sc);
    } else {
      ctx.save();
      ctx.translate(Math.round(cx * 2), 0);
      ctx.scale(-1, 1);
      this.drawPixelMatrix(ctx, EXO_MINER_ROWS, pal, ox, oy, sc);
      ctx.restore();
    }

    this.drawStatusOutline(ctx, x, y, width, height, statuses);

    // 瞄准武器：朝左时纵向翻转防止倒置，略微前移不遮挡头盔与护目镜
    const wcy = y + height * 0.52 + bob;
    ctx.translate(Math.round(cx + Math.cos(aimAngle) * 3), Math.round(wcy + Math.sin(aimAngle) * 2));
    ctx.rotate(aimAngle);
    if (!facingRight) ctx.scale(1, -1);

    const sprite = WEAPON_SPRITES[weaponId] ?? null;
    if (sprite) {
      const mh2 = sprite.rows.length;
      const mw2 = mh2 > 0 ? sprite.rows[0].length : 32;
      const wsc = 1.5;
      drawWeaponSprite(ctx, sprite, -(mw2 * wsc) * 0.36, -(mh2 * wsc) * 0.5, wsc);
    } else {
      ctx.fillStyle = weaponColor;
      ctx.fillRect(2, -2.5, 14, 5);
    }
    ctx.restore();
  }

  /* ── 矩阵敌人绘制（保留全部 2px 像素精灵） ─────────────────────── */
  private drawEnemySprite(
    ctx: CanvasRenderingContext2D,
    enemy: RenderEnemy,
    sprite: { w: number; h: number; frames: string[][]; palette: Record<string, string> },
    time: number
  ): void {
    const { def, x, y, hp, maxHp, hitFlash } = enemy;
    const frameIdx = hitFlash > 0 ? 0 : Math.floor(time / 0.22) % sprite.frames.length;
    const rows = sprite.frames[frameIdx] ?? sprite.frames[0];

    const drawW = sprite.w * SPRITE_SCALE;
    const drawH = sprite.h * SPRITE_SCALE;
    const ox = Math.round(x + (def.width - drawW) / 2);
    const oy = Math.round(y + (def.height - drawH) / 2);

    const lowHp = hp / maxHp < 0.3;
    ctx.save();
    for (let r = 0; r < rows.length; r++) {
      const line = rows[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '.' || ch === ' ') continue;
        let color = sprite.palette[ch];
        if (!color) continue;
        if (hitFlash > 0) color = '#ffffff';
        else if (lowHp) color = this.shiftToward(color, '#ef4444', 0.35);
        ctx.fillStyle = color;
        ctx.fillRect(ox + c * SPRITE_SCALE, oy + r * SPRITE_SCALE, SPRITE_SCALE, SPRITE_SCALE);
      }
    }
    ctx.restore();
  }

  private shiftToward(hex: string, target: string, t: number): string {
    const a = hex.replace('#', '');
    const b = target.replace('#', '');
    const mix = (i: number) => {
      const va = parseInt(a.slice(i, i + 2), 16) || 0;
      const vb = parseInt(b.slice(i, i + 2), 16) || 0;
      return Math.round(va + (vb - va) * t)
        .toString(16)
        .padStart(2, '0');
    };
    return '#' + mix(0) + mix(2) + mix(4);
  }

  private drawEnemyStatusFx(ctx: CanvasRenderingContext2D, enemy: RenderEnemy, time: number): void {
    const { def, x, y, statuses } = enemy;
    const cx = x + def.width * 0.5;
    const cy = y + def.height * 0.5;
    ctx.save();
    if (statuses.burning > 0) {
      for (let k = 0; k < 4; k++) {
        const ph = (time * 3 + k * 0.7) % 1;
        const fy = y - ph * 10;
        const fx = cx + Math.sin((time * 6 + k) * 1.7) * 5;
        ctx.globalAlpha = (1 - ph) * 0.85;
        ctx.fillStyle = k % 2 === 0 ? '#ff6b35' : '#ffd166';
        ctx.fillRect(Math.round(fx - 1.5), Math.round(fy), 3, 4);
      }
      ctx.globalAlpha = 1;
    }
    if (statuses.electrified > 0) {
      ctx.strokeStyle = 'rgba(255, 232, 120, 0.92)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        let px2 = cx + (k - 1) * 7;
        let py2 = y;
        ctx.moveTo(px2, py2);
        for (let s = 0; s < 3; s++) {
          px2 += (Math.sin(time * 41 + k * 7 + s * 13) * 0.5) * 8;
          py2 += def.height / 3;
          ctx.lineTo(px2, py2);
        }
        ctx.stroke();
      }
    }
    if (statuses.corroded > 0) {
      for (let k = 0; k < 3; k++) {
        const ph = (time * 1.6 + k * 0.9) % 1;
        ctx.globalAlpha = (1 - ph) * 0.75;
        ctx.fillStyle = '#7cfc4f';
        ctx.beginPath();
        ctx.arc(cx + Math.sin(k * 2.1) * 8, cy + ph * 10, 1.5 + ph, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (statuses.chilled > 0) {
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.9)';
      ctx.lineWidth = 1;
      for (let k = 0; k < 4; k++) {
        const ax = x + (k % 2) * def.width;
        const ay = y + Math.floor(k / 2) * def.height;
        ctx.beginPath();
        ctx.moveTo(ax - 2, ay - 2);
        ctx.lineTo(ax + 2, ay + 2);
        ctx.moveTo(ax + 2, ay - 2);
        ctx.lineTo(ax - 2, ay + 2);
        ctx.stroke();
      }
    }
    if (statuses.scalded > 0) {
      for (let k = 0; k < 3; k++) {
        const ph = (time * 1.1 + k * 0.45) % 1;
        ctx.globalAlpha = (1 - ph) * 0.55;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(Math.round(cx - 4 + k * 4 + Math.sin(ph * 6) * 2), Math.round(y - ph * 12), 2, 3);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    enemy: RenderEnemy,
    player: RenderPlayer,
    time: number
  ): void {
    const { def, x, y, hp, maxHp, phase, hitFlash, statuses } = enemy;
    const cx = x + def.width * 0.5;
    const cy = y + def.height * 0.5;
    ctx.save();

    const bodyColor = hitFlash > 0 ? '#ffffff' : def.color;

    if (!PROCEDURAL_ENEMIES.has(def.kind)) {
      const sprite = enemySprite(def.kind);
      if (sprite) {
        ctx.save();
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(cx, y + def.height + 1, def.width * 0.45, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.drawEnemySprite(ctx, enemy, sprite, time);
        this.drawEnemyStatusFx(ctx, enemy, time);
        // 血条（仅受伤时或近距离显示清晰紧凑血条）
        if (hp < maxHp) {
          const barW = Math.max(def.width, 22);
          const bx = Math.round(cx - barW * 0.5);
          const by = Math.round(y - 7);
          ctx.fillStyle = 'rgba(6, 8, 12, 0.85)';
          ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(bx, by, Math.round(barW * Math.max(0, hp / maxHp)), 3);
        }
        ctx.restore();
        return;
      }
    }

    if (!def.isBoss) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(cx, y + def.height + 1, def.width * 0.45, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (def.kind === 'abyss') {
      const pulse2 = 1 + Math.sin(time * 3) * 0.05;
      if (enemy.shieldHp > 0) {
        ctx.strokeStyle = `rgba(240, 171, 252, ${0.35 + Math.sin(time * 5) * 0.15})`;
        ctx.lineWidth = 2;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + time * 0.4;
          const r0 = def.width * 0.78;
          const px0 = cx + Math.cos(a) * r0;
          const py0 = cy + Math.sin(a) * r0;
          if (k === 0) {
            ctx.beginPath();
            ctx.moveTo(px0, py0);
          } else {
            ctx.lineTo(px0, py0);
          }
        }
        ctx.closePath();
        ctx.stroke();
      }
      for (const [rad, spd, alpha] of [
        [0.62, 1.0, 0.85],
        [0.5, -1.6, 0.6],
        [0.38, 2.2, 0.45],
      ] as [number, number, number][]) {
        ctx.strokeStyle = `rgba(169, 123, 255, ${alpha})`;
        ctx.lineWidth = rad > 0.5 ? 2.8 : 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, def.width * rad * pulse2, def.height * rad * 0.55, time * spd, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(cx, cy, def.width * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f0abfc';
      ctx.beginPath();
      ctx.arc(cx, cy, def.width * 0.17, 0, Math.PI * 2);
      ctx.fill();
      const lookA = Math.atan2(player.y + player.height * 0.5 - cy, player.x + player.width * 0.5 - cx);
      ctx.fillStyle = '#0b0410';
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(lookA) * def.width * 0.07,
        cy + Math.sin(lookA) * def.width * 0.07,
        def.width * 0.07,
        0,
        Math.PI * 2
      );
      ctx.fill();
    } else if (def.isBoss) {
      if (phase === 2) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.5 + Math.sin(time * 14) * 0.3})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, def.width * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + time * (phase === 2 ? 1.8 : 0.7);
        const r = k % 2 === 0 ? def.width * 0.56 : def.width * 0.44;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(cx - 12), Math.round(cy - 6), 8, 8);
      ctx.fillRect(Math.round(cx + 4), Math.round(cy - 6), 8, 8);
    }

    this.drawStatusOutline(ctx, x, y, def.width, def.height, statuses);

    if (!def.isBoss) {
      const barW = Math.max(def.width, 22);
      const bx = Math.round(cx - barW * 0.5);
      const by = Math.round(y - 7);
      ctx.fillStyle = 'rgba(6, 8, 12, 0.85)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx, by, Math.round(barW * Math.max(0, hp / maxHp)), 3);
    }
    ctx.restore();
  }

  private drawStatusOutline(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    statuses: StatusEffects
  ): void {
    let color: string | null = null;
    if (statuses.chilled > 0) color = '#a5f3fc';
    else if (statuses.electrified > 0) color = '#facc15';
    else if (statuses.burning > 0) color = '#f97316';
    else if (statuses.scalded > 0) color = '#e2e8f0';
    else if (statuses.corroded > 0) color = '#4ade80';
    else if (statuses.wet > 0) color = '#38bdf8';

    if (color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(x - 1), Math.round(y - 1), Math.round(w + 2), Math.round(h + 2));
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, proj: RenderProjectile): void {
    ctx.save();
    const r = Math.max(2.5, Math.min(6, CELL_SIZE * 0.42 * proj.radius));
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, r, 0, Math.PI * 2);
    ctx.fillStyle = proj.color;
    ctx.fill();
    ctx.strokeStyle = proj.fromEnemy ? '#fecaca' : '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private drawHealthOrb(ctx: CanvasRenderingContext2D, orb: HealthOrb, time: number): void {
    const pulse = 1 + Math.sin(time * 9 + orb.id) * 0.14;
    const r = 5.5 * pulse;
    ctx.save();
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(orb.x - 3), Math.round(orb.y - 1), 6, 2);
    ctx.fillRect(Math.round(orb.x - 1), Math.round(orb.y - 3), 2, 6);
    ctx.restore();
  }

  private drawPortalGuideArrow(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    player: RenderPlayer,
    time: number
  ): void {
    const pcx = player.x + player.width * 0.5;
    const pcy = player.y + player.height * 0.5;
    const portal = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
    const dx = portal.x - pcx;
    const dy = portal.y - pcy;
    if (Math.hypot(dx, dy) < 70) return;

    const angle = Math.atan2(dy, dx);
    const dist = 26 + Math.sin(time * 8) * 3;
    ctx.save();
    ctx.translate(pcx + Math.cos(angle) * dist, pcy + Math.sin(angle) * dist);
    ctx.rotate(angle);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, -4.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ── 原生 HiDPI 交互标签（零模糊深底描边徽章） ─────────────────── */
  private drawHiDpiBadges(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    if (this.pendingBadges.length === 0) return;
    ctx.save();
    ctx.font = '600 12px "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    for (const b of this.pendingBadges) {
      const sx = (b.wx - camX) * WORLD_ZOOM;
      const sy = (b.wy - camY) * WORLD_ZOOM;
      if (sx < -60 || sx > VIEWPORT_WIDTH + 60 || sy < -30 || sy > VIEWPORT_HEIGHT + 30) continue;

      const keyW = ctx.measureText(b.keyText).width;
      const labelW = ctx.measureText(b.label).width;
      const gap = 7;
      const padX = 7;
      const bw = Math.round(padX * 2 + keyW + gap + labelW);
      const bh = 21;
      const bx = Math.round(sx - bw * 0.5);
      const by = Math.round(sy - bh * 0.5);

      ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = b.borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

      ctx.textAlign = 'left';
      ctx.fillStyle = b.keyColor;
      ctx.fillText(b.keyText, bx + padX, by + bh * 0.5 + 0.5);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(b.label, bx + padX + keyW + gap, by + bh * 0.5 + 0.5);
    }
    ctx.restore();
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const cx = Math.round(x);
    const cy = Math.round(y);
    ctx.save();
    ctx.strokeStyle = 'rgba(8, 12, 20, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.moveTo(cx - 13, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy);
    ctx.lineTo(cx + 13, cy);
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy + 5);
    ctx.lineTo(cx, cy + 13);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  /* ── 雷达小地图（原生 HiDPI 清晰绘制，视口框匹配 1.5× 镜头范围） ── */
  private drawMinimap(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const mapW = 178;
    const mapH = Math.round(mapW * (WORLD_HEIGHT / WORLD_WIDTH));
    const mx = VIEWPORT_WIDTH - mapW - 12;
    const my = 12;
    const now = state.time;

    const px = state.player.x + state.player.width * 0.5;
    const py = state.player.y + state.player.height * 0.5;
    const toMapX = (w: number) => mx + (w / WORLD_WIDTH) * mapW;
    const toMapY = (w: number) => my + (w / WORLD_HEIGHT) * mapH;
    const rangeOnMap = (this.RADAR_RANGE / WORLD_WIDTH) * mapW;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 6);
    ctx.clip();
    ctx.fillStyle = 'rgba(8, 10, 14, 0.84)';
    ctx.fillRect(mx, my, mapW, mapH);

    const stepX = Math.max(2, Math.floor(state.world.width / 74));
    const stepY = Math.max(2, Math.floor(state.world.height / 48));
    const sx = mapW / state.world.width;
    const sy = mapH / state.world.height;

    ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
    for (let gy = 0; gy < state.world.height; gy += stepY) {
      for (let gx = 0; gx < state.world.width; gx += stepX) {
        if (state.world.isSolid(gx, gy)) {
          ctx.fillRect(mx + gx * sx, my + gy * sy, Math.max(1.5, stepX * sx), Math.max(1.5, stepY * sy));
        }
      }
    }

    if (state.world.paidRoute && !state.world.isSubRegion) {
      const route = state.world.paidRoute;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -(state.time * 18) % 6;
      ctx.strokeStyle = 'rgba(61, 165, 255, 0.9)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < route.length; i++) {
        const pt = route[i];
        const x = mx + ((pt.x * CELL_SIZE) / WORLD_WIDTH) * mapW;
        const y = my + ((pt.y * CELL_SIZE) / WORLD_HEIGHT) * mapH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      const end = route[route.length - 1];
      const ex = mx + ((end.x * CELL_SIZE) / WORLD_WIDTH) * mapW;
      const ey = my + ((end.y * CELL_SIZE) / WORLD_HEIGHT) * mapH;
      const pulse = 3 + (Math.sin(state.time * 3) * 0.5 + 0.5) * 4;
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(61, 165, 255, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ex, ey, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Zoomed viewport rectangle
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.62)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      mx + (state.camera.x / WORLD_WIDTH) * mapW,
      my + (state.camera.y / WORLD_HEIGHT) * mapH,
      (WORLD_VIEW_WIDTH / WORLD_WIDTH) * mapW,
      (WORLD_VIEW_HEIGHT / WORLD_HEIGHT) * mapH
    );

    if (!state.world.isSubRegion) {
      const portal = state.world.gridToWorldCenter(state.world.portalCell.x, state.world.portalCell.y);
      ctx.fillStyle = state.portalUnlocked ? '#38bdf8' : '#64748b';
      ctx.fillRect(mx + (portal.x / WORLD_WIDTH) * mapW - 2, my + (portal.y / WORLD_HEIGHT) * mapH - 2, 4, 4);
    }
    const vault = state.world.gridToWorldCenter(state.world.vaultEntryCell.x, state.world.vaultEntryCell.y);
    ctx.fillStyle = state.world.isSubRegion ? '#38bdf8' : '#f59e0b';
    ctx.fillRect(mx + (vault.x / WORLD_WIDTH) * mapW - 2, my + (vault.y / WORLD_HEIGHT) * mapH - 2, 4, 4);

    ctx.fillStyle = '#facc15';
    for (const p of state.props) {
      if (p.kind === 'chest' && !p.opened) {
        ctx.fillRect(mx + (p.x / WORLD_WIDTH) * mapW - 1.5, my + (p.y / WORLD_HEIGHT) * mapH - 1.5, 3, 3);
      }
    }

    const sweepAngle = (now * 1.55) % (Math.PI * 2);
    for (const e of state.enemies) {
      const ex = e.x + e.def.width * 0.5;
      const ey = e.y + e.def.height * 0.5;
      if (Math.hypot(ex - px, ey - py) > this.RADAR_RANGE) continue;
      const bearing = Math.atan2(ey - py, ex - px);
      const delta = (sweepAngle - bearing + Math.PI * 2) % (Math.PI * 2);
      if (delta < 0.35) this.radarSeen.set(e.id, now);
    }
    for (const e of state.enemies) {
      const last = this.radarSeen.get(e.id);
      if (last === undefined) continue;
      const age = now - last;
      if (age > this.RADAR_DECAY) {
        this.radarSeen.delete(e.id);
        continue;
      }
      const alpha = 0.25 + 0.75 * (1 - age / this.RADAR_DECAY);
      const cx = toMapX(e.x + e.def.width * 0.5);
      const cy = toMapY(e.y + e.def.height * 0.5);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = e.def.isBoss ? '#ff4d5a' : '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, e.def.isBoss ? 3.4 : 2.4, 0, Math.PI * 2);
      ctx.fill();
      if (age < 0.35) {
        ctx.globalAlpha = (1 - age / 0.35) * 0.7;
        ctx.strokeStyle = '#ff4d5a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 2 + (age / 0.35) * 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    const pmx = toMapX(px);
    const pmy = toMapY(py);
    ctx.fillStyle = '#e8eef2';
    ctx.beginPath();
    ctx.arc(pmx, pmy, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const a0 = sweepAngle - 0.16 * (k + 1);
      ctx.beginPath();
      ctx.moveTo(pmx, pmy);
      ctx.arc(pmx, pmy, rangeOnMap, a0 - 0.16, a0);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 176, 46, ${0.3 - k * 0.085})`;
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    ctx.strokeStyle = 'rgba(255, 176, 46, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    for (const ratio of [0.34, 0.67, 1]) {
      ctx.beginPath();
      ctx.arc(pmx, pmy, rangeOnMap * ratio, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Border + corner ticks + labels
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 6);
    ctx.strokeStyle = 'rgba(255, 176, 46, 0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 176, 46, 0.85)';
    ctx.lineWidth = 1.6;
    const L = 9;
    for (const [cx, cy, dx, dy] of [
      [mx + 2, my + 2, 1, 1],
      [mx + mapW - 2, my + 2, -1, 1],
      [mx + 2, my + mapH - 2, 1, -1],
      [mx + mapW - 2, my + mapH - 2, -1, -1],
    ] as [number, number, number, number][]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * L);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 176, 46, 0.82)';
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('RADAR', mx + 6, my + mapH + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(182, 198, 210, 0.85)';
    ctx.fillText(`${Math.round(this.RADAR_RANGE)}u`, mx + mapW - 6, my + mapH + 12);
    ctx.restore();
  }

  private hexToRgb(hex: string, fallback: readonly [number, number, number]): readonly [number, number, number] {
    if (!hex || hex[0] !== '#' || hex.length < 7) return fallback;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
    return [r, g, b];
  }
}
