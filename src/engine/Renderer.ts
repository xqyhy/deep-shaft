import { enemySprite, PROCEDURAL_ENEMIES, SPRITE_SCALE } from '../data/enemySprites';
import { floorStyle, SurfaceFamily } from '../data/floorStyle';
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
  WORLD_WIDTH,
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

/* 每层四档泥土色：从亮面到暗面，靠明度差造出层理，而不是靠噪点。 */
const FLOOR_DIRT_PALETTES: Record<number, readonly [number, number, number][]> = {
  // 1 渗水油矿：暖褐砂岩，带一点锈
  1: [[124, 96, 68], [104, 78, 54], [86, 63, 43], [62, 45, 31]],
  // 2 腐蚀毒沼：苔绿岩，酸蚀过的暗边
  2: [[74, 104, 78], [58, 84, 62], [44, 65, 48], [30, 46, 34]],
  // 3 熔岩地心：玄武岩 + 铁锈
  3: [[104, 62, 52], [82, 46, 40], [62, 34, 30], [42, 22, 20]],
  // 4 水晶穹顶：冷青灰
  4: [[96, 120, 134], [74, 96, 110], [54, 72, 84], [36, 50, 60]],
  // 5 机械废都：氧化钢
  5: [[110, 112, 118], [86, 88, 96], [64, 66, 74], [44, 46, 52]],
  // 6 深渊核心：紫灰
  6: [[104, 86, 126], [82, 66, 102], [60, 48, 76], [40, 32, 52]],
};

/* ── 材料家族配色（v20 环境适配）──────────────────────────────
   同一 Material 在不同层显示成不同材质：砖在 1 层是暖陶、在 5 层是冷钢板。
   只有色相与明度变，物理身份不变（燃烧/腐蚀/导电规则完全按 Material 判定）。
   每族四档：[砖/砌块, 砖缝/暗部, 木/暖件, 金属/亮件] */
const SURFACE_PALETTES: Record<
  SurfaceFamily,
  { brick: [number, number, number]; mortar: [number, number, number]; wood: [number, number, number]; metal: [number, number, number] }
> = {
  timber: {
    brick: [176, 138, 104],
    mortar: [36, 30, 24],
    wood: [132, 92, 52],
    metal: [150, 156, 162],
  },
  mossy_brick: {
    brick: [112, 132, 112],
    mortar: [26, 34, 28],
    wood: [96, 88, 62],
    metal: [128, 142, 134],
  },
  scorched: {
    brick: [150, 96, 78],
    mortar: [28, 20, 18],
    wood: [104, 66, 44],
    metal: [156, 128, 112],
  },
  crystal: {
    brick: [118, 148, 164],
    mortar: [22, 34, 42],
    wood: [92, 104, 112],
    metal: [168, 206, 218],
  },
  steel: {
    brick: [124, 134, 148],
    mortar: [24, 28, 34],
    wood: [110, 96, 78],
    metal: [178, 190, 202],
  },
  void: {
    brick: [120, 100, 146],
    mortar: [22, 18, 30],
    wood: [86, 74, 96],
    metal: [164, 148, 190],
  },
};

const FLOOR_BG_GRADIENTS: Record<number, [string, string]> = {
  1: ['#0b1220', '#171008'],
  2: ['#071614', '#0c1c12'],
  3: ['#1a0a0c', '#2b0d09'],
  4: ['#061420', '#0a1c26'],
  5: ['#0a0e14', '#111820'],
  6: ['#0d0818', '#160c24'],
};

export class Renderer {
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly imageData: ImageData;
  private readonly viewCellsW: number;
  private readonly viewCellsH: number;
  /* 无 DOM（node 测试环境）时整体降级为 no-op */
  private readonly hasDom: boolean;
  /* 地面装饰的采样锚点：相机移动超过一格才重算，避免每帧抖动 */
  private clutterCamX = -9999;
  private clutterCamY = -9999;
  /* 值噪声格点值（128×128 = 16KB）。
     为什么不用正弦叠加：sin(ax+by) 是平面波，整数倍频会在格点上采样出规则
     条纹/棋盘（5 层试过，非常明显）。值噪声在格点间做 smoothstep 插值，
     得到的是有机的团块，才是"岩层"该有的样子。 */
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

  /* 地形场的缓存：每层只算一次，之后热循环里只是一次数组取值。
     存两个通道 —— [0] 色阶，[1] 污渍强度（互不相关，避免"越暗的地方越脏"）。 */
  private fieldCache: { key: string; data: Float32Array } | null = null;

  constructor() {
    this.viewCellsW = Math.ceil(VIEWPORT_WIDTH / CELL_SIZE) + 2;
    this.viewCellsH = Math.ceil(VIEWPORT_HEIGHT / CELL_SIZE) + 2;
    this.hasDom = typeof document !== 'undefined' && typeof document.createElement === 'function';
    if (!this.hasDom) {
      this.offscreen = null as unknown as HTMLCanvasElement;
      this.offCtx = null as unknown as CanvasRenderingContext2D;
      this.imageData = null as unknown as ImageData;
      return;
    }
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = this.viewCellsW;
    this.offscreen.height = this.viewCellsH;
    const ctx = this.offscreen.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create offscreen 2D context');
    }
    this.offCtx = ctx;
    this.imageData = ctx.createImageData(this.viewCellsW, this.viewCellsH);
  }

  render(ctx: CanvasRenderingContext2D, state: RenderState): void {
    if (!this.hasDom) return;
    const { world, camera, shakeOffset, time } = state;

    ctx.save();
    // 0. 3-Layer Procedural Parallax Background (Far, Mid, Near)
    this.drawParallaxBackground(ctx, world.floor, camera.x, camera.y, time);

    const camDrawX = Math.round(camera.x - shakeOffset.x);
    const camDrawY = Math.round(camera.y - shakeOffset.y);
    this.clutterCamX = camDrawX;
    this.clutterCamY = camDrawY;
    ctx.translate(-camDrawX, -camDrawY);

    // 1. Viewport-clipped cellular world grid (only syncs visible cells!)
    const startGx = Math.max(0, Math.floor(camDrawX / CELL_SIZE));
    const startGy = Math.max(0, Math.floor(camDrawY / CELL_SIZE));
    this.syncWorldViewport(world, startGx, startGy, time);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.offscreen,
      startGx * CELL_SIZE,
      startGy * CELL_SIZE,
      this.viewCellsW * CELL_SIZE,
      this.viewCellsH * CELL_SIZE
    );

    // 1.35 装饰层（Noita 的 background 层）：建筑细节全部在这里
    this.drawDecorLayer(ctx, world, camDrawX, camDrawY);
    // 1.38 建筑内光源：矿灯 / 壁灯 / 晶簇
    this.drawBuildingLights(ctx, world, camDrawX, camDrawY, time);

    // 1.4 叙事细节：贴在地面上的碎石与骸骨，纯装饰
    this.drawGroundClutter(ctx, world, time);
    this.drawNarrativeProps(ctx, world, camDrawX, camDrawY);

    // 1.5 地标信标
    this.drawLandmarkBeacons(ctx, world, time);
    // 1.6 闸门状态标记
    for (const g of world.gates) {
      if (g.state === 'open') continue;
      const gx = (g.gx + g.w / 2) * CELL_SIZE;
      const gy = (g.gy + g.h / 2) * CELL_SIZE;
      const locked = g.state === 'locked';
      ctx.save();
      const glow = 0.45 + Math.sin(time * 3) * 0.2;
      ctx.strokeStyle = locked ? `rgba(255, 77, 90, ${glow})` : `rgba(124, 252, 79, ${glow})`;
      ctx.lineWidth = 2;
      ctx.strokeRect((g.gx - 1) * CELL_SIZE, (g.gy) * CELL_SIZE, (g.w + 2) * CELL_SIZE, g.h * CELL_SIZE);
      if (locked) {
        ctx.fillStyle = `rgba(255, 77, 90, ${glow})`;
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('LOCK', gx, gy);
      }
      ctx.restore();
    }

    // 2. Portal (main regions only) & Ruin Vault Sub-Region Doorway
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

    // 5. Player (+ subtle portal direction arrow when main-region portal unlocked)
    this.drawPlayer(ctx, state.player, state.hurtFlash, time);
    if (!world.isSubRegion && state.portalUnlocked) {
      this.drawPortalGuideArrow(ctx, world, state.player, time);
    }

    // 6. Projectiles
    for (const proj of state.projectiles) {
      this.drawProjectile(ctx, proj);
    }

    // 7. Beams
    for (const beam of state.beams) {
      const alpha = Math.max(0, beam.life / beam.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Particles
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 9. Floating texts
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.globalAlpha = alpha;
      ctx.font = `bold ${Math.round(12 * ft.scale)}px ui-monospace, monospace`;
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 10. Aim crosshair
    this.drawCrosshair(ctx, state.aimX, state.aimY);

    ctx.restore();

    // 11. Screen-space Minimap (top-right inside viewport)
    this.drawMinimap(ctx, state);

    // 12. Screen-space hurt vignette flash
    if (state.hurtFlash > 0.01) {
      const a = Math.min(0.65, state.hurtFlash * 0.55);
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

      ctx.strokeStyle = `rgba(248, 113, 113, ${Math.min(0.9, state.hurtFlash * 0.85)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, VIEWPORT_WIDTH - 8, VIEWPORT_HEIGHT - 8);
    }
  }

  private drawParallaxBackground(
    ctx: CanvasRenderingContext2D,
    floor: number,
    camX: number,
    camY: number,
    time: number
  ): void {
    // Layer 1 (Far): Surface twilight sky (Floor 1 upper) or Cavern gradient + silhouettes (0.15x)
    const [bgTop, bgBot] = FLOOR_BG_GRADIENTS[floor] ?? FLOOR_BG_GRADIENTS[1];
    const bgGrad = ctx.createLinearGradient(0, 0, 0, VIEWPORT_HEIGHT);
    if (floor === 1 && camY < 220) {
      bgGrad.addColorStop(0, '#0c1a36');
      bgGrad.addColorStop(0.32, '#1e3354');
      bgGrad.addColorStop(0.55, bgTop);
      bgGrad.addColorStop(1, bgBot);
    } else {
      bgGrad.addColorStop(0, bgTop);
      bgGrad.addColorStop(1, bgBot);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Distant twilight stars on Floor 1 surface
    if (floor === 1 && camY < 220) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      for (let s = 0; s < 32; s++) {
        const sx = (s * 137 + 29) % VIEWPORT_WIDTH;
        const sy = ((s * 53 + 11) % 180) - camY * 0.25;
        if (sy > 2 && sy < 210) {
          ctx.fillRect(sx, Math.round(sy), s % 4 === 0 ? 2 : 1, s % 4 === 0 ? 2 : 1);
        }
      }
    }

    ctx.save();
    const farShiftX = -(camX * 0.15) % 240;
    const farShiftY = Math.max(-80, Math.min(80, -camY * 0.08));
    const FAR_BY_FLOOR: Record<number, string> = {
      1: 'rgba(30, 26, 18, 0.55)',
      2: 'rgba(14, 46, 34, 0.55)',
      3: 'rgba(58, 16, 14, 0.55)',
      4: 'rgba(12, 36, 52, 0.55)',
      5: 'rgba(20, 26, 34, 0.58)',
      6: 'rgba(32, 18, 52, 0.58)',
    };
    ctx.fillStyle = FAR_BY_FLOOR[floor] ?? FAR_BY_FLOOR[1];
    ctx.beginPath();
    ctx.moveTo(0, VIEWPORT_HEIGHT);
    for (let x = farShiftX - 240; x <= VIEWPORT_WIDTH + 240; x += 120) {
      const peakH = 190 + ((Math.abs(Math.round(x)) * 17) % 90);
      ctx.lineTo(x, VIEWPORT_HEIGHT - peakH + farShiftY);
      ctx.lineTo(x + 60, VIEWPORT_HEIGHT - peakH * 0.65 + farShiftY);
    }
    ctx.lineTo(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Layer 2 (Mid): Ancient ruin pillars & mine scaffolding arches (0.35x)
    const midShiftX = -(camX * 0.35) % 180;
    const midShiftY = -(camY * 0.2) % 220;
    const MID_BY_FLOOR: Record<number, string> = {
      1: 'rgba(40, 32, 20, 0.35)',
      2: 'rgba(18, 60, 44, 0.35)',
      3: 'rgba(76, 22, 18, 0.35)',
      4: 'rgba(16, 48, 66, 0.35)',
      5: 'rgba(28, 36, 46, 0.38)',
      6: 'rgba(44, 24, 68, 0.38)',
    };
    ctx.fillStyle = MID_BY_FLOOR[floor] ?? MID_BY_FLOOR[1];
    ctx.globalAlpha = 0.55;
    for (let x = midShiftX - 180; x <= VIEWPORT_WIDTH + 180; x += 180) {
      ctx.fillRect(x + 28, 0, 12, VIEWPORT_HEIGHT);
      ctx.fillRect(x + 22, 90 + midShiftY, 24, 7);
      ctx.fillRect(x + 22, 310 + midShiftY, 24, 7);
      ctx.fillRect(x + 28, 140 + midShiftY, 96, 6);
    }
    ctx.globalAlpha = 1;

    // Layer 3 (Near): Subtle ambient dust/spores/embers (0.6x) - never blocks gameplay
    const MOTE_BY_FLOOR: Record<number, string> = {
      1: 'rgba(232, 163, 61, 0.20)',
      2: 'rgba(107, 217, 104, 0.22)',
      3: 'rgba(255, 107, 53, 0.24)',
      4: 'rgba(79, 216, 232, 0.22)',
      5: 'rgba(160, 180, 200, 0.18)',
      6: 'rgba(169, 123, 255, 0.22)',
    };
    const moteColor = MOTE_BY_FLOOR[floor] ?? MOTE_BY_FLOOR[1];
    ctx.fillStyle = moteColor;
    for (let i = 0; i < 24; i++) {
      const mx = (((i * 97 + time * 12 * ((i % 3) + 1) - camX * 0.6) % VIEWPORT_WIDTH) + VIEWPORT_WIDTH) % VIEWPORT_WIDTH;
      const my = (((i * 61 - time * (floor === 3 ? 18 : 6) - camY * 0.6) % VIEWPORT_HEIGHT) + VIEWPORT_HEIGHT) % VIEWPORT_HEIGHT;
      ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
    }
    ctx.restore();
  }

  /* 雷达：以玩家为圆心的索敌半径 + 旋转扫描扇形 + 回声余辉。
     地形全图已知（当层地图），敌人/物资只在扫描到后保留 1.4s 余辉。 */
  private readonly radarSeen = new Map<number, number>();
  private readonly RADAR_RANGE = 420; // 世界像素
  private readonly RADAR_DECAY = 1.4; // 秒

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
    ctx.fillStyle = 'rgba(8, 10, 14, 0.82)';
    ctx.fillRect(mx, my, mapW, mapH);

    // Coarse terrain sampling
    const stepX = Math.max(2, Math.floor(state.world.width / 74));
    const stepY = Math.max(2, Math.floor(state.world.height / 48));
    const sx = mapW / state.world.width;
    const sy = mapH / state.world.height;

    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    for (let gy = 0; gy < state.world.height; gy += stepY) {
      for (let gx = 0; gx < state.world.width; gx += stepX) {
        if (state.world.isSolid(gx, gy)) {
          ctx.fillRect(mx + gx * sx, my + gy * sy, Math.max(1.5, stepX * sx), Math.max(1.5, stepY * sy));
        }
      }
    }

    /* ── 下行者标出的航线（付费后才有）─────────────────────────
       他知道井梯在哪，这就是那 40 点血买的东西：一条冷蓝虚线。
       一格地形都不动 —— 前三版"挖地道"把建筑削掉 30~42%，所以改成画。 */
    if (state.world.paidRoute && !state.world.isSubRegion) {
      const route = state.world.paidRoute;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -(state.time * 18) % 6;
      ctx.strokeStyle = 'rgba(61, 165, 255, 0.9)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < route.length; i++) {
        const p = route[i];
        const x = mx + ((p.x * CELL_SIZE) / WORLD_WIDTH) * mapW;
        const y = my + ((p.y * CELL_SIZE) / WORLD_HEIGHT) * mapH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      /* 终点打一个脉冲环，明确"路通向这里" */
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

    // Viewport rectangle
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.strokeRect(
      mx + (state.camera.x / WORLD_WIDTH) * mapW,
      my + (state.camera.y / WORLD_HEIGHT) * mapH,
      (VIEWPORT_WIDTH / WORLD_WIDTH) * mapW,
      (VIEWPORT_HEIGHT / WORLD_HEIGHT) * mapH
    );

    // Portal (main regions only) & Vault doorway
    if (!state.world.isSubRegion) {
      const portal = state.world.gridToWorldCenter(state.world.portalCell.x, state.world.portalCell.y);
      ctx.fillStyle = state.portalUnlocked ? '#38bdf8' : '#64748b';
      ctx.fillRect(mx + (portal.x / WORLD_WIDTH) * mapW - 2, my + (portal.y / WORLD_HEIGHT) * mapH - 2, 4, 4);
    }
    const vault = state.world.gridToWorldCenter(state.world.vaultEntryCell.x, state.world.vaultEntryCell.y);
    ctx.fillStyle = state.world.isSubRegion ? '#38bdf8' : '#f59e0b';
    ctx.fillRect(mx + (vault.x / WORLD_WIDTH) * mapW - 2, my + (vault.y / WORLD_HEIGHT) * mapH - 2, 4, 4);

    // Chests
    ctx.fillStyle = '#facc15';
    for (const p of state.props) {
      if (p.kind === 'chest' && !p.opened) {
        ctx.fillRect(mx + (p.x / WORLD_WIDTH) * mapW - 1.5, my + (p.y / WORLD_HEIGHT) * mapH - 1.5, 3, 3);
      }
    }

    // ── 敌情：只在雷达半径内、且被扫描扇形扫过的才显形 ──────────
    const sweepAngle = (now * 1.55) % (Math.PI * 2);
    for (const e of state.enemies) {
      const ex = e.x + e.def.width * 0.5;
      const ey = e.y + e.def.height * 0.5;
      const dist = Math.hypot(ex - px, ey - py);
      if (dist > this.RADAR_RANGE) continue;
      const bearing = Math.atan2(ey - py, ex - px);
      // 把方位角折算到扫描角末端，模拟"刚被扫到"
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
      // 刚扫到的一瞬加一圈扩散环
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

    // ── 玩家：中心白色三角，指向朝向 ────────────────────────────
    const pmx = toMapX(px);
    const pmy = toMapY(py);
    ctx.fillStyle = '#e8eef2';
    ctx.beginPath();
    ctx.arc(pmx, pmy, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // ── 扫描扇形（三段拖尾） ────────────────────────────────────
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

    // ── 半径圈 + 十字刻度 ──────────────────────────────────────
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

    // ── 框 + 四角刻度 ──────────────────────────────────────────
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mx, my, mapW, mapH, 6);
    ctx.strokeStyle = 'rgba(255, 176, 46, 0.38)';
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
    ctx.fillStyle = 'rgba(255, 176, 46, 0.75)';
    ctx.font = 'bold 8px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('RADAR', mx + 6, my + mapH + 11);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(167, 182, 192, 0.8)';
    ctx.fillText(`${Math.round(this.RADAR_RANGE)}u`, mx + mapW - 6, my + mapH + 11);
    ctx.restore();
  }

  /* ── 装饰层 ────────────────────────────────────────────────────
     逐格判断：装饰格仍然是空腔才画。地形被炸开或回填后，装饰
     会自动"让位"或"露出来"，这正是把它做成稀疏列表而不是贴图的好处。

     性能：一屏最多几百条装饰 × 最多 24 格，全是 4px fillRect；
     视口外直接跳过，不做裁剪路径。 */
  private drawDecorLayer(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    camX: number,
    camY: number
  ): void {
    const startGx = Math.floor(camX / CELL_SIZE) - 12;
    const startGy = Math.floor(camY / CELL_SIZE) - 12;
    const endGx = startGx + Math.ceil(VIEWPORT_WIDTH / CELL_SIZE) + 24;
    const endGy = startGy + Math.ceil(VIEWPORT_HEIGHT / CELL_SIZE) + 24;

    ctx.save();
    for (const d of world.decor) {
      if (d.gx > endGx || d.gy > endGy || d.gx + 10 < startGx || d.gy + 10 < startGy) continue;
      this.paintDecor(ctx, world, d);
    }
    ctx.restore();
  }

  private paintDecor(ctx: CanvasRenderingContext2D, world: GridWorld, d: DecorSprite): void {
    const size = decorSize(d.kind);
    ctx.globalAlpha = d.layer === 'back' ? 0.78 : 1;
    for (let r = 0; r < size.h; r++) {
      for (let c = 0; c < size.w; c++) {
        const ch = decorCharAt(d.kind, r, c);
        if (!ch) continue;
        const gx = d.gx + c;
        const gy = d.gy + r;
        /* 只有空腔才画 —— 装饰永远不进实体，也永远不会挡路 */
        if (world.isSolid(gx, gy)) continue;
        const col = DECOR_PALETTE[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(gx * CELL_SIZE, gy * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
  }

  /* ── 建筑内光源 ────────────────────────────────────────────────
     只处理会发光的装饰，上限 12 个/帧 —— 再多也不会有玩家数得过来，
     但会实打实吃掉填充率。 */
  private drawBuildingLights(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    camX: number,
    camY: number,
    time: number
  ): void {
    const startGx = Math.floor(camX / CELL_SIZE) - 12;
    const startGy = Math.floor(camY / CELL_SIZE) - 12;
    const endGx = startGx + Math.ceil(VIEWPORT_WIDTH / CELL_SIZE) + 24;
    const endGy = startGy + Math.ceil(VIEWPORT_HEIGHT / CELL_SIZE) + 24;
    const lamp = floorStyle(world.floor).ambient.lamp;
    let drawn = 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of world.decor) {
      if (drawn >= 12) break;
      if (!LIGHT_DECOR.has(d.kind)) continue;
      if (d.gx > endGx || d.gy > endGy || d.gx < startGx || d.gy < startGy) continue;
      if (world.isSolid(d.gx, d.gy)) continue;
      const cx = d.gx * CELL_SIZE + CELL_SIZE * 0.5;
      const cy = d.gy * CELL_SIZE + CELL_SIZE * 0.5;
      const flick = 0.6 + Math.sin(time * 2.6 + d.gx * 0.31 + d.gy * 0.13) * 0.18;
      const radius = d.kind === 'crystal_shard' ? 30 : 42;
      /* 路灯是"人挖的"，用冷蓝；其余灯跟随本层灯色 */
      const color = d.kind === 'path_lamp' ? '#3da5ff' : lamp;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
      grad.addColorStop(0, this.withAlpha(color, 0.34 * flick));
      grad.addColorStop(0.5, this.withAlpha(color, 0.12 * flick));
      grad.addColorStop(1, this.withAlpha(color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      drawn++;
    }
    ctx.restore();
  }

  /* '#ffb02e' + alpha → 'rgba(255,176,46,a)'。避免到处拼字符串。 */
  private withAlpha(hex: string, alpha: number): string {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) || 0;
    const g = parseInt(h.slice(2, 4), 16) || 0;
    const b = parseInt(h.slice(4, 6), 16) || 0;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
  }

  /* 生成/取用本层的地形场。
     key = seed:floor —— 换层或换局都会重建。
     两个通道各两个八度（粗 24 格 + 细 9 格），smoothstep 插值。 */
  private getTerrainField(world: GridWorld): Float32Array {
    const key = world.seed + ':' + world.floor;
    if (this.fieldCache && this.fieldCache.key === key) return this.fieldCache.data;

    const W = world.width;
    const H = world.height;
    const out = new Float32Array(W * H * 3);
    const N = Renderer.NOISE_LUT;

    /* 每层给一个相位偏移，让同一张图在不同层呈现不同纹理 */
    const phase = (world.floor * 53 + (world.seed >>> 3)) & 127;

    const sample = (x: number, y: number, cell: number, ch: number): number => {
      const fx = x / cell;
      const fy = y / cell;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      let tx = fx - ix;
      let ty = fy - iy;
      /* smoothstep：格点处导数为 0，插值后没有线性噪声的棱角 */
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
        const i3 = (row + gx) * 3;
        /* 通道 0：色阶。粗 48 格形成"岩层带"，细 16 格补一点起伏 ——
           尺度太小会读成迷彩斑块，太大又退回平涂。 */
        out[i3] = sample(gx, gy, 48, 0) * 0.72 + sample(gx, gy, 16, 0) * 0.28;
        /* 通道 1：污渍（换一组格点，与色阶不相关） */
        out[i3 + 1] = sample(gx, gy, 37, 1) * 0.7 + sample(gx, gy, 13, 1) * 0.3;
        /* 通道 2：细节颗粒。7 格尺度、幅度很小 —— 只用来避免"平涂感"，
           幅度压在 ±5 以内，低于人眼对暗部闪烁的阈值。 */
        out[i3 + 2] = sample(gx, gy, 7, 2);
      }
    }

    this.fieldCache = { key, data: out };
    return out;
  }

  private syncWorldViewport(world: GridWorld, startGx: number, startGy: number, time: number): void {
    const data = this.imageData.data;
    const { width, height, cells, dirtVariant, electrified, life } = world;
    const palette = FLOOR_DIRT_PALETTES[world.floor] ?? FLOOR_DIRT_PALETTES[1];
    const sp = SURFACE_PALETTES[(floorStyle(world.floor).surface ?? 'timber') as SurfaceFamily];
    const flicker = Math.floor(time * 24);
    /* 地形场：每层只算一次，热循环里只做数组取值 */
    const field = this.getTerrainField(world);

    for (let ly = 0; ly < this.viewCellsH; ly++) {
      const gy = startGy + ly;
      const outRow = ly * this.viewCellsW;
      if (gy < 0 || gy >= height) {
        for (let lx = 0; lx < this.viewCellsW; lx++) {
          data[(outRow + lx) * 4 + 3] = 0;
        }
        continue;
      }

      const worldRow = gy * width;
      for (let lx = 0; lx < this.viewCellsW; lx++) {
        const gx = startGx + lx;
        const p = (outRow + lx) * 4;
        if (gx < 0 || gx >= width) {
          data[p + 3] = 0;
          continue;
        }

        const i = worldRow + gx;
        const mat = cells[i] as Material;

        if (mat === Material.EMPTY) {
          /* 背景岩：空洞不是黑的，是"更深的岩"。
             用 dirtVariant 的噪声做斑驳，再用正弦做水平层理。 */
          const v = dirtVariant[i] & 3;
          const layer = Math.sin(gy * 0.06 + gx * 0.012) * 0.5 + 0.5;
          const base = 16 + v * 3 + layer * 9;
          data[p] = base + 6;
          data[p + 1] = base + 4;
          data[p + 2] = base + 8;
          data[p + 3] = 235;
          continue;
        }

        if (mat === Material.DIRT) {
          /* 三组材质变体：干岩（默认）/ 湿痕（偏冷、压暗）/ 锈斑（偏暖、提亮）
             用坐标哈希选组，块状分布而不是逐格噪点 —— 知识块明确禁高频噪点。 */
          /* 泥土色调：低频连贯场，不是逐格随机。
             ------------------------------------------------------------------
             之前用 dirtVariant[i] & 3 逐格取四档色 —— 那是【高频噪点】：
             每 4px 换一次明度，整片岩壁读作彩色纸屑，而且相机一动就"沸腾"
             （用户报的"整个地图的土在闪"就是这个）。
             这同时违反了本文件里自己写的规则："知识块明确禁高频噪点做岩壁"。

             现在改用三层整数正弦叠加得到连续场：波长约 256 / 114 / 68 格，
             相邻格基本同色，形成大片岩层而不是棋盘。相邻格色差 → 0，
             亚像素位移下自然不再闪。 */
          /* 在四档色之间【连续插值】，而不是选一档。
             选档会在档位边界留硬边，整片岩壁读作迷彩斑块；
             插值后是平滑过渡，硬边只剩"剖面明暗"那一层负责。 */
          const t = field[i * 3];
          const fp = Math.min(0.9999, Math.max(0, 1 - t)) * (palette.length - 1);
          const lo = Math.floor(fp);
          const hi = Math.min(palette.length - 1, lo + 1);
          const fr = fp - lo;
          const c0 = palette[lo];
          const c1 = palette[hi];
          const det = (field[i * 3 + 2] - 0.5) * 20;
          let r = c0[0] + (c1[0] - c0[0]) * fr + det;
          let g2 = c0[1] + (c1[1] - c0[1]) * fr + det;
          let b = c0[2] + (c1[2] - c0[2]) * fr + det;
          /* 这里原本还有一层 4×4 哈希做"锈/湿痕/煤灰"——
             那是【第三层高频噪点】，而且与下面的污渍分级功能重复。
             删掉：环境污渍统一由污渍通道（低频）负责，岩体只有连续色阶。 */
          data[p] = r;
          data[p + 1] = g2;
          data[p + 2] = b;
          data[p + 3] = 255;
        } else if (mat === Material.BEDROCK) {
          const shade = 34 + ((gx * 7 + gy * 13) % 12);
          data[p] = shade;
          data[p + 1] = shade + 2;
          data[p + 2] = shade + 9;
          data[p + 3] = 255;
        } else if (mat === Material.BRICK) {
          /* 砖：砌块 + 灰缝。色相由本层 surface 家族决定 ——
             1 层是暖陶（矿井砌体），5 层是冷钢板（机械废都），6 层偏紫（深渊）。 */
          const isMortar = gy % 3 === 0 || (gx + ((gy / 3) | 0) * 3) % 6 === 0;
          if (isMortar) {
            data[p] = sp.mortar[0];
            data[p + 1] = sp.mortar[1];
            data[p + 2] = sp.mortar[2];
          } else {
            const v = (gx + gy) % 18;
            data[p] = sp.brick[0] + v;
            data[p + 1] = sp.brick[1] + v;
            data[p + 2] = sp.brick[2] + v;
          }
          data[p + 3] = 255;
        } else if (mat === Material.WOOD) {
          /* 木：明暗木纹，色相同样由 surface 决定 */
          const grain = (gy % 2 === 0 ? 14 : 0) + ((gx * 5) % 10);
          data[p] = sp.wood[0] + grain;
          data[p + 1] = sp.wood[1] + Math.floor(grain * 0.6);
          data[p + 2] = sp.wood[2];
          data[p + 3] = 255;
        } else if (mat === Material.RUIN_STONE) {
          /* 遗迹石：青灰石 + 湿润处苔绿，裂缝压暗 */
          const isCrack = gy % 4 === 0 || (gx % 7 === 0 && (gy & 1) === 0);
          const mossy = gy > 0 && cells[i - width] === Material.EMPTY && gx % 3 !== 0;
          /* 同样走 4×4 块面：石构是"砌体"，不该有逐格的彩色抖动。
             遗迹石压到金属色的 0.55~0.78，让它读作承重石，不抢灯光的亮度。 */
          const stoneBlock = (((gx >> 2) * 2654435761) ^ ((gy >> 2) * 40503)) >>> 0;
          if (mossy) {
            data[p] = Math.round(sp.metal[0] * 0.26 + 22);
            data[p + 1] = Math.round(sp.metal[1] * 0.34 + 32);
            data[p + 2] = Math.round(sp.metal[2] * 0.26 + 20);
          } else {
            /* 遗迹石压到金属色的 0.34~0.46：它是结构，不该和矿灯抢亮度。
               块面变化只有 ±0.03，够读出不均质，不够读成噪点。 */
            const k = isCrack ? 0.28 : 0.34 + (stoneBlock & 7) * 0.017;
            data[p] = Math.min(255, Math.round(sp.metal[0] * k));
            data[p + 1] = Math.min(255, Math.round(sp.metal[1] * k));
            data[p + 2] = Math.min(255, Math.round(sp.metal[2] * k));
          }
          data[p + 3] = 255;
        } else if (mat === Material.WATER) {
          /* #3DA5FF 系 */
          if (electrified[i] > 0 && ((i + flicker) & 1) === 0) {
            data[p] = 255; data[p + 1] = 232; data[p + 2] = 120; data[p + 3] = 245;
          } else {
            data[p] = 61; data[p + 1] = 165; data[p + 2] = 255; data[p + 3] = 220;
          }
        } else if (mat === Material.OIL) {
          /* #A855F7 系，压暗以显出油膜感 */
          data[p] = 120; data[p + 1] = 62; data[p + 2] = 190; data[p + 3] = 240;
        } else if (mat === Material.ACID) {
          /* #7CFC4F */
          data[p] = 124; data[p + 1] = 252; data[p + 2] = 79; data[p + 3] = 235;
        } else if (mat === Material.FIRE) {
          /* #FF6B35 系：核心偏黄，边缘偏橙 */
          const hot = (life[i] + flicker) % 3 === 0;
          data[p] = 255;
          data[p + 1] = hot ? 214 : 107;
          data[p + 2] = hot ? 96 : 53;
          data[p + 3] = 248;
        } else if (mat === Material.STEAM) {
          data[p] = 199; data[p + 1] = 216; data[p + 2] = 232; data[p + 3] = 140;
        }

        /* ── 材质分级（知识块第 5 步第 3 级）──────────────────────
           按层给砖石叠一层"污渍"，用整格块面而不是高频噪点：
             1 层 煤灰：顶板积灰，越靠上越黑
             2 层 湿痕：墙脚水渍，越靠下越深
             4 层 霜迹：表面泛白
             5 层 锈斑：金属氧化，暖褐竖向条纹
             6 层 瘴气：紫黑渗蚀
           伪随机用格坐标哈希，保证同种子稳定。 */
        if (mat === Material.BRICK || mat === Material.RUIN_STONE || mat === Material.DIRT) {
          /* 污渍也用【低频场】，不再用 4×4 哈希 ——
             4×4 块每 16px 翻转一次，仍然是高频，和逐格噪点只是尺度不同，
             相机一动照样"沸腾"。这里换成一独立的正弦场：
             覆盖约 1/3 面积，但都是连续的大片，边缘还有渐变强度。 */
          const sf = field[i * 3 + 1];
          /* 只在大片区域叠污渍：强度随越界深度增长，边缘自然淡出 */
          const noise = (sf - 0.54) / 0.46;
          if (noise > 0) {
            const bx = gx >> 2;
            const relY = gy / height;
            let tint = 0;
            let tr = 0;
            let tg = 0;
            let tb = 0;
            if (world.floor === 1) {
              /* 煤灰：越靠上越重 */
              tint = (1 - relY) * 0.22 * (0.6 + noise);
              tr = 18; tg = 16; tb = 14;
            } else if (world.floor === 2) {
              /* 湿痕：越靠下越重 */
              tint = relY * 0.22 * (0.6 + noise);
              tr = 10; tg = 30; tb = 24;
            } else if (world.floor === 4) {
              tint = 0.14 * (0.6 + noise);
              tr = 150; tg = 200; tb = 220;
            } else if (world.floor === 5) {
              /* 锈斑：竖向条纹感 */
              const stripe = bx % 3 === 0 ? 1.4 : 0.6;
              tint = 0.2 * stripe * (0.5 + noise);
              tr = 92; tg = 40; tb = 14;
            } else if (world.floor === 6) {
              tint = 0.16 * (0.6 + noise);
              tr = 60; tg = 20; tb = 84;
            }
            if (tint > 0.01) {
              /* 上限从 0.24 收到 0.16：污渍是"暗示"，不该盖过岩体本色 */
              const k = Math.min(0.21, tint);
              data[p] = Math.round(data[p] * (1 - k) + tr * k);
              data[p + 1] = Math.round(data[p + 1] * (1 - k) + tg * k);
              data[p + 2] = Math.round(data[p + 2] * (1 - k) + tb * k);
            }
          }
        }

        /* ── 剖面明暗：横版看到的是岩体切面，不是平涂色块 ──────────
           上方为空 = 这块是"地面/顶面"，受光；
           下方为空 = 这块是"岩顶"，压暗；
           左右为空 = 侧壁，轻微压暗。
           这一步是让地形读起来像"被挖出来的"，而不是噪点堆。 */
        if (mat !== Material.WATER && mat !== Material.OIL &&
            mat !== Material.ACID && mat !== Material.FIRE && mat !== Material.STEAM && data[p + 3] > 0) {
          const upEmpty = gy > 0 ? cells[i - width] === Material.EMPTY : false;
          const downEmpty = gy < height - 1 ? cells[i + width] === Material.EMPTY : false;
          const leftEmpty = gx > 0 ? cells[i - 1] === Material.EMPTY : false;
          const rightEmpty = gx < width - 1 ? cells[i + 1] === Material.EMPTY : false;
          let shade = 1;
          if (upEmpty) shade = 1.22;
          else if (downEmpty) shade = 0.7;
          else if (leftEmpty && rightEmpty) shade = 0.86;
          else if (leftEmpty) shade = 0.92;
          else if (rightEmpty) shade = 0.84;
          if (shade !== 1) {
            data[p] = Math.min(255, Math.round(data[p] * shade));
            data[p + 1] = Math.min(255, Math.round(data[p + 1] * shade));
            data[p + 2] = Math.min(255, Math.round(data[p + 2] * shade));
          }
        }
      }
    }

    this.offCtx.putImageData(this.imageData, 0, 0);
    world.dirty = false;
  }

  /* 地标信标：每栋大型建筑的顶部画一道缓慢脉动的光柱，
     让玩家在远处就能看出"那边有东西"。 */
  private drawLandmarkBeacons(ctx: CanvasRenderingContext2D, world: GridWorld, time: number): void {
    /* 小型建筑：门口挂一盏矿灯，弱光、低矮，只作为"这里有个地方"的提示 */
    for (const b of world.placedBuildings) {
      if (b.w >= 90) continue;
      const cx = (b.gx + b.w / 2) * CELL_SIZE;
      const top = b.gy * CELL_SIZE;
      const flick = 0.55 + Math.sin(time * 3.2 + b.gx * 0.07) * 0.18;
      const g2 = ctx.createRadialGradient(cx, top + 18, 2, cx, top + 18, 34);
      g2.addColorStop(0, `rgba(255, 200, 110, ${flick * 0.5})`);
      g2.addColorStop(1, 'rgba(255, 176, 46, 0)');
      ctx.save();
      ctx.fillStyle = g2;
      ctx.fillRect(cx - 34, top - 16, 68, 68);
      ctx.fillStyle = `rgba(255, 214, 140, ${flick})`;
      ctx.beginPath();
      ctx.arc(cx, top + 18, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const b of world.placedBuildings) {
      if (b.w < 90) continue;
      const cx = (b.gx + b.w / 2) * CELL_SIZE;
      const top = b.gy * CELL_SIZE;
      const pulse = 0.35 + Math.sin(time * 1.4 + b.gx * 0.01) * 0.22;
      const grad = ctx.createLinearGradient(cx, top - 120, cx, top + 40);
      grad.addColorStop(0, `rgba(255, 176, 46, 0)`);
      grad.addColorStop(0.55, `rgba(255, 176, 46, ${pulse * 0.5})`);
      grad.addColorStop(1, `rgba(255, 214, 120, ${pulse})`);
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - 26, top + 40);
      ctx.lineTo(cx - 6, top - 120);
      ctx.lineTo(cx + 6, top - 120);
      ctx.lineTo(cx + 26, top + 40);
      ctx.closePath();
      ctx.fill();
      // 底部扩散环
      ctx.strokeStyle = `rgba(255, 214, 120, ${pulse * 0.8})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, top + 40, 40 + Math.sin(time * 2) * 8, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* 地面杂物：按格坐标做确定性哈希，同一格永远同一件东西。
     知识块要求"每屏不超过 2~3 处叙事细节"，所以只在稀疏位置画。 */
  /* 叙事细节（知识块第 5 步第 4 级）：每屏 2~3 处，解释"谁在这里、发生了什么"。
     全部用 2~4 个像素方块构成，不放高对比装饰，不挡交互点。 */
  private drawNarrativeProps(ctx: CanvasRenderingContext2D, world: GridWorld, camX: number, camY: number): void {
    const startGx = Math.floor(camX / CELL_SIZE);
    const startGy = Math.floor(camY / CELL_SIZE);
    const cols = Math.ceil(VIEWPORT_WIDTH / CELL_SIZE);
    const rows = Math.ceil(VIEWPORT_HEIGHT / CELL_SIZE);

    for (let gy = startGy; gy < startGy + rows; gy += 9) {
      for (let gx = startGx; gx < startGx + cols; gx += 13) {
        if (gx < 2 || gy < 2 || gx >= world.width - 2 || gy >= world.height - 2) continue;
        /* 必须落在"可站立面"上：本格空、下方实心 */
        if (world.isSolid(gx, gy) || !world.isSolid(gx, gy + 1)) continue;
        const hash = ((gx * 2654435761) ^ (gy * 40503)) >>> 0;
        const kind = hash % 5;
        const wx = gx * CELL_SIZE;
        const wy = gy * CELL_SIZE;
        ctx.save();
        ctx.globalAlpha = 0.72;
        if (kind === 0) {
          /* 遗骸：一小段骨白 */
          ctx.fillStyle = '#d8d2c4';
          ctx.fillRect(wx + 2, wy + 8, 6, 2);
          ctx.fillRect(wx + 1, wy + 10, 2, 2);
          ctx.fillRect(wx + 7, wy + 10, 2, 2);
        } else if (kind === 1) {
          /* 丢弃的镐：木柄 + 铁头 */
          ctx.fillStyle = '#7a5230';
          ctx.fillRect(wx + 3, wy + 4, 2, 10);
          ctx.fillStyle = '#9aa7b4';
          ctx.fillRect(wx + 1, wy + 3, 8, 2);
        } else if (kind === 2) {
          /* 封条：褪色红漆十字 */
          ctx.fillStyle = 'rgba(180, 60, 50, 0.75)';
          ctx.fillRect(wx + 3, wy + 6, 8, 1);
          ctx.fillRect(wx + 6, wy + 3, 1, 8);
        } else if (kind === 3) {
          /* 碎石堆 */
          ctx.fillStyle = '#6b6259';
          ctx.fillRect(wx + 2, wy + 10, 3, 2);
          ctx.fillRect(wx + 6, wy + 9, 3, 3);
          ctx.fillRect(wx + 4, wy + 11, 2, 1);
        } else {
          /* 刻痕计数：三道竖线，暗示有人在这等过 */
          ctx.fillStyle = 'rgba(200, 210, 220, 0.5)';
          ctx.fillRect(wx + 2, wy + 5, 1, 7);
          ctx.fillRect(wx + 5, wy + 5, 1, 7);
          ctx.fillRect(wx + 8, wy + 5, 1, 7);
        }
        ctx.restore();
      }
    }
  }

  private drawGroundClutter(ctx: CanvasRenderingContext2D, world: GridWorld, time: number): void {
    void time;
    const cx0 = Math.floor(this.clutterCamX / CELL_SIZE);
    const cy0 = Math.floor(this.clutterCamY / CELL_SIZE);
    const cols = Math.ceil(VIEWPORT_WIDTH / CELL_SIZE) + 2;
    const rows = Math.ceil(VIEWPORT_HEIGHT / CELL_SIZE) + 2;

    for (let gy = cy0; gy < cy0 + rows; gy++) {
      for (let gx = cx0; gx < cx0 + cols; gx++) {
        if (!world.inBounds(gx, gy)) continue;
        const h = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
        if (h % 97 !== 0) continue;                    // 稀疏
        if (world.get(gx, gy) !== Material.EMPTY) continue;
        if (!world.isSolid(gx, gy + 1)) continue;      // 只贴地
        const wx = gx * CELL_SIZE;
        const wy = gy * CELL_SIZE;
        const kind = (h >>> 8) % 3;
        ctx.save();
        if (kind === 0) {
          /* 碎石堆 */
          ctx.fillStyle = 'rgba(148, 130, 108, 0.75)';
          ctx.fillRect(wx + 1, wy + 3, 2, 1);
          ctx.fillRect(wx + 4, wy + 2, 1, 2);
        } else if (kind === 1) {
          /* 骸骨：两根短骨 + 一个头点 */
          ctx.fillStyle = 'rgba(205, 200, 186, 0.7)';
          ctx.fillRect(wx + 1, wy + 3, 6, 1);
          ctx.fillRect(wx + 7, wy + 2, 2, 2);
        } else {
          /* 苔斑 / 渗水痕：随层变色 */
          const moss = world.floor === 4 ? 'rgba(79, 216, 232, 0.22)' : 'rgba(110, 150, 100, 0.22)';
          ctx.fillStyle = moss;
          ctx.fillRect(wx, wy + 3, 4, 1);
        }
        ctx.restore();
      }
    }
  }

  private drawVaultDoorway(ctx: CanvasRenderingContext2D, world: GridWorld, time: number): void {
    const center = world.gridToWorldCenter(world.vaultEntryCell.x, world.vaultEntryCell.y);
    const glow = 0.55 + Math.sin(time * 4) * 0.2;
    ctx.save();
    // Carved stone archway doorway
    ctx.fillStyle = world.isSubRegion ? '#0c4a6e' : '#451a03';
    ctx.fillRect(center.x - 14, center.y - 20, 28, 32);
    ctx.strokeStyle = world.isSubRegion ? '#38bdf8' : '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(center.x - 14, center.y - 20, 28, 32);

    ctx.fillStyle = world.isSubRegion
      ? `rgba(56, 189, 248, ${glow * 0.45})`
      : `rgba(251, 191, 36, ${glow * 0.45})`;
    ctx.fillRect(center.x - 10, center.y - 16, 20, 26);

    ctx.font = 'bold 10px ui-sans-serif, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = world.isSubRegion ? '#7dd3fc' : '#fde68a';
    ctx.fillText(
      world.isSubRegion ? '[E] 返回主区域' : '[E] 遗迹密室入口',
      center.x,
      center.y - 26
    );
    ctx.restore();
  }

  private drawPortal(
    ctx: CanvasRenderingContext2D,
    world: GridWorld,
    unlocked: boolean,
    time: number
  ): void {
    const center = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
    const pulse = 1 + Math.sin(time * 5) * 0.12;
    const radius = 18 * pulse;

    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius + 6, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? 'rgba(56, 189, 248, 0.22)' : 'rgba(148, 163, 184, 0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = unlocked ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center.x, center.y, radius * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? '#a855f7' : '#334155';
    ctx.fill();

    ctx.font = 'bold 11px ui-sans-serif, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = unlocked ? '#bae6fd' : '#94a3b8';
    ctx.fillText(unlocked ? '[E / 靠近] 传送门' : '清敌解锁传送门', center.x, center.y - radius - 10);
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, prop: WorldProp, time: number): void {
    const cx = prop.x + prop.width * 0.5;
    const cy = prop.y + prop.height * 0.5;
    ctx.save();

    if (prop.kind === 'oil_barrel') {
      // Cylindrical hazard barrel with rims & flame stripe
      ctx.fillStyle = '#581c87';
      ctx.fillRect(prop.x + 1, prop.y + 2, prop.width - 2, prop.height - 4);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(prop.x, prop.y, prop.width, 3);
      ctx.fillRect(prop.x, prop.y + prop.height - 3, prop.width, 3);
      // Hazard yellow band
      ctx.fillStyle = '#facc15';
      ctx.fillRect(prop.x + 1, cy - 3, prop.width - 2, 6);
      ctx.font = 'bold 9px ui-sans-serif, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1e1b4b';
      ctx.fillText('油', cx, cy + 3);
    } else if (prop.kind === 'water_sac') {
      // Teardrop translucent water bladder
      ctx.fillStyle = 'rgba(14, 165, 233, 0.82)';
      ctx.beginPath();
      ctx.moveTo(cx, prop.y);
      ctx.bezierCurveTo(
        prop.x + prop.width + 2,
        cy,
        prop.x + prop.width,
        prop.y + prop.height,
        cx,
        prop.y + prop.height
      );
      ctx.bezierCurveTo(
        prop.x,
        prop.y + prop.height,
        prop.x - 2,
        cy,
        cx,
        prop.y
      );
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(cx - 4, cy - 2, 3, 4);
      ctx.font = 'bold 9px ui-sans-serif, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('水', cx, cy + 5);
    } else if (prop.kind === 'acid_tank') {
      // Glass vat with metallic caps and bubbling green acid
      ctx.fillStyle = 'rgba(20, 83, 45, 0.85)';
      ctx.fillRect(prop.x + 2, prop.y + 3, prop.width - 4, prop.height - 6);
      const bubbleY = prop.y + prop.height - 5 - ((time * 18) % Math.max(4, prop.height - 9));
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(prop.x + 3, cy - 2, prop.width - 6, prop.height * 0.45);
      ctx.fillStyle = '#bbf7d0';
      ctx.beginPath();
      ctx.arc(cx - 2, bubbleY, 2, 0, Math.PI * 2);
      ctx.fill();
      // Metal top & bottom caps
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(prop.x, prop.y, prop.width, 3);
      ctx.fillRect(prop.x, prop.y + prop.height - 3, prop.width, 3);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 1;
      ctx.strokeRect(prop.x + 2, prop.y + 3, prop.width - 4, prop.height - 6);
      ctx.font = 'bold 9px ui-sans-serif, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#052e16';
      ctx.fillText('酸', cx, cy + 4);
    } else if (prop.kind === 'geode_ion' || prop.kind === 'geode_acid') {
      // 元素矿晶：六棱晶体 + 内部脉冲，炸开前有明显蓄能感
      const isIon = prop.kind === 'geode_ion';
      const core = isIon ? '#67e8f9' : '#a3e635';
      const edge = isIon ? '#0e7490' : '#3f6212';
      const pulse = 0.55 + Math.sin(time * 3 + prop.id) * 0.25;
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
      ctx.font = 'bold 9px ui-sans-serif, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = core;
      ctx.fillText(isIon ? '电' : '酸', cx, cy + 3);
    } else if (prop.kind === 'descender') {
      /* 下行者：一个人形剪影，脚下一线冷光。
         他永远背对玩家、朝下走 —— 所以画成"没有脸"。 */
      const breath = Math.sin(time * 1.7) * 1.2;
      /* 先在他身后铺一道冷雾：黑身体压在亮底上才读得出"人"的形状。
         4px 一格的尺度上，靠调亮身体是没用的，只能靠背景反差。 */
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const halo = ctx.createRadialGradient(cx, prop.y + prop.height * 0.45, 2, cx, prop.y + prop.height * 0.45, 34);
      halo.addColorStop(0, 'rgba(40, 92, 138, 0.34)');
      halo.addColorStop(0.55, 'rgba(28, 62, 96, 0.18)');
      halo.addColorStop(1, 'rgba(20, 44, 70, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(cx - 34, prop.y - 24, 68, prop.height + 40);
      ctx.restore();

      /* 身体：比背景亮一档，否则整片黑里只剩一团光 */
      ctx.fillStyle = '#161f2b';
      ctx.fillRect(prop.x + 4, prop.y + 8, prop.width - 8, prop.height - 8);
      /* 头 */
      ctx.fillStyle = '#1b2534';
      ctx.fillRect(prop.x + 6, prop.y + 1 + breath, prop.width - 12, 7);
      /* 左缘轮廓光 + 肩线：让他读成"人"，而不是一块石头 */
      ctx.fillStyle = 'rgba(61, 165, 255, 0.5)';
      ctx.fillRect(prop.x + 4, prop.y + 8, 1, prop.height - 8);
      ctx.fillStyle = 'rgba(61, 165, 255, 0.62)';
      ctx.fillRect(prop.x + 4, prop.y + 8 + breath, prop.width - 8, 1);
      /* 垂下的手臂：一条更暗的竖线，制造侧影 */
      ctx.fillStyle = 'rgba(8, 12, 18, 0.75)';
      ctx.fillRect(prop.x + prop.width - 6, prop.y + 12, 2, prop.height - 16);
      /* 脚下：地板在他脚下长出来的那道线 */
      ctx.fillStyle = 'rgba(61, 165, 255, 0.35)';
      ctx.fillRect(prop.x - 2, prop.y + prop.height - 1, prop.width + 4, 1);
      /* 交互提示：未交易时头顶一颗弱光 */
      if (!prop.opened) {
        const pulse = 0.4 + Math.sin(time * 2.2) * 0.2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(cx, prop.y - 2, 1, cx, prop.y - 2, 26);
        g.addColorStop(0, 'rgba(61,165,255,' + pulse.toFixed(2) + ')');
        g.addColorStop(1, 'rgba(61,165,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - 26, prop.y - 28, 52, 52);
        ctx.restore();
      }
    } else if (prop.kind === 'archive') {
      /* 档案：一支立着的金属筒，顶上一圈琥珀灯。
         没读过时呼吸式闪，读过就熄 —— 玩家一眼能看出还剩几份。 */
      const lit = !prop.opened;
      ctx.fillStyle = '#2a333f';
      ctx.fillRect(prop.x + 3, prop.y + 4, prop.width - 6, prop.height - 6);
      ctx.fillStyle = '#8f9aa6';
      ctx.fillRect(prop.x + 3, prop.y + 4, prop.width - 6, 2);
      ctx.fillRect(prop.x + 3, prop.y + prop.height - 4, prop.width - 6, 2);
      ctx.fillStyle = '#39424d';
      ctx.fillRect(cx - 1, prop.y + 7, 2, prop.height - 12);
      if (lit) {
        const pulse = 0.55 + Math.sin(time * 3.4) * 0.25;
        ctx.fillStyle = 'rgba(255,176,46,' + pulse.toFixed(2) + ')';
        ctx.fillRect(cx - 3, prop.y + 1, 6, 3);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createRadialGradient(cx, prop.y + 2, 1, cx, prop.y + 2, 20);
        grad.addColorStop(0, 'rgba(255,176,46,' + (pulse * 0.4).toFixed(2) + ')');
        grad.addColorStop(1, 'rgba(255,176,46,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - 20, prop.y - 18, 40, 40);
        ctx.restore();
      }
    } else if (prop.kind === 'chest') {
      /* 宝箱有两种外观，随层深切换：
           ruined（1~2 层）：残破木箱 —— 深褐、铁箍生锈、盖子歪
           ornate （3+ 层）：华丽金属箱 —— 冷金、镶边、盖顶有宝石
         宝箱变精致本身就是"你走得更深了"的视觉信号。 */
      const ornate = prop.chestStyle !== 'ruined';
      const body = prop.opened ? '#475569' : ornate ? '#7c5a12' : '#5a3a1a';
      const lid = prop.opened ? '#64748b' : ornate ? '#d4a017' : '#8b5a2b';
      const edge = prop.opened ? '#94a3b8' : ornate ? '#fde68a' : '#a16207';
      ctx.fillStyle = body;
      ctx.fillRect(prop.x, prop.y + 5, prop.width, prop.height - 5);
      ctx.fillStyle = lid;
      ctx.beginPath();
      /* 残破箱盖左低右高（歪的），华丽箱是正圆弧 */
      if (ornate) {
        ctx.roundRect(prop.x - 1, prop.y, prop.width + 2, 7, 3);
      } else {
        ctx.moveTo(prop.x - 1, prop.y + 7);
        ctx.lineTo(prop.x - 1, prop.y + 3);
        ctx.lineTo(prop.x + prop.width * 0.55, prop.y);
        ctx.lineTo(prop.x + prop.width + 1, prop.y + 3);
        ctx.lineTo(prop.x + prop.width + 1, prop.y + 7);
        ctx.closePath();
      }
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(prop.x, prop.y + 4, prop.width, prop.height - 4);
      /* 华丽箱：盖顶一颗宝石 + 竖向镶边 */
      if (ornate && !prop.opened) {
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(cx - 2, prop.y + 1, 4, 4);
        ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
        ctx.fillRect(prop.x + 3, prop.y + 6, 1, prop.height - 8);
        ctx.fillRect(prop.x + prop.width - 4, prop.y + 6, 1, prop.height - 8);
      }
      if (!prop.opened) {
        /* 交互点局部光：方法论里的"交互点必须有局部亮光" */
        const glow = 0.4 + Math.sin(time * 2.4 + prop.id) * 0.16;
        const gg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
        gg.addColorStop(0, `rgba(255, 214, 120, ${glow})`);
        gg.addColorStop(1, 'rgba(255, 176, 46, 0)');
        ctx.save();
        ctx.fillStyle = gg;
        ctx.fillRect(cx - 30, cy - 30, 60, 60);
        ctx.restore();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(cx - 2, prop.y + 5, 4, 5);
        ctx.font = 'bold 10px ui-sans-serif, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.fillText('[E] 宝箱', cx, prop.y - 5);
      }
    }
    ctx.restore();
  }


  /* ── 矩阵敌人的绘制 ──────────────────────────────────────────
     每个字符 = SPRITE_SCALE×SPRITE_SCALE 实际像素。不做任何插值，
     不做抗锯齿 —— 像素画的清晰度来自"块是硬的"。

     两帧交替（每 0.22s 换一帧）做出呼吸；受击时整块叠白闪，
     死亡前的濒死状态把整体压暗并偏红。 */
  private drawEnemySprite(
    ctx: CanvasRenderingContext2D,
    enemy: RenderEnemy,
    sprite: { w: number; h: number; frames: string[][]; palette: Record<string, string> },
    time: number
  ): void {
    const { def, x, y, hp, maxHp, hitFlash } = enemy;
    /* 帧：受击时冻结在第 0 帧，避免"挨打还在喘气"的滑稽感 */
    const frameIdx = hitFlash > 0 ? 0 : Math.floor(time / 0.22) % sprite.frames.length;
    const rows = sprite.frames[frameIdx] ?? sprite.frames[0];

    /* 精灵居中在敌人的碰撞盒上，并允许略微溢出（像素画需要轮廓空间） */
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
        else if (lowHp) {
          /* 濒死：压暗并把暖色往血红推，玩家能"看出它快死了" */
          color = this.shiftToward(color, '#ef4444', 0.35);
        }
        ctx.fillStyle = color;
        ctx.fillRect(ox + c * SPRITE_SCALE, oy + r * SPRITE_SCALE, SPRITE_SCALE, SPRITE_SCALE);
      }
    }
    ctx.restore();
  }

  /* '#rrggbb' 朝 target 混色，t=0 原色，t=1 全目标色 */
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

  /* 状态特效叠在精灵之上：燃烧火苗、感电电弧、腐蚀气泡。
     画在精灵外框，不遮挡本体像素。 */
  private drawEnemyStatusFx(
    ctx: CanvasRenderingContext2D,
    enemy: RenderEnemy,
    time: number
  ): void {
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
        ctx.fillRect(fx - 1.5, fy, 3, 4);
      }
      ctx.globalAlpha = 1;
    }
    if (statuses.electrified > 0) {
      ctx.strokeStyle = 'rgba(255, 232, 120, 0.9)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        let px2 = cx + (k - 1) * 7;
        let py2 = y;
        ctx.moveTo(px2, py2);
        for (let s = 0; s < 3; s++) {
          px2 += (Math.random() - 0.5) * 8;
          py2 += def.height / 3;
          ctx.lineTo(px2, py2);
        }
        ctx.stroke();
      }
    }
    if (statuses.corroded > 0) {
      for (let k = 0; k < 3; k++) {
        const ph = (time * 1.6 + k * 0.9) % 1;
        ctx.globalAlpha = (1 - ph) * 0.7;
        ctx.fillStyle = '#7cfc4f';
        ctx.beginPath();
        ctx.arc(cx + Math.sin(k * 2.1) * 8, cy + ph * 10, 1.5 + ph, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    /* 冰缓：四角结霜。用短斜线而不是点 —— 霜是"结晶"不是"气泡"。 */
    if (statuses.chilled > 0) {
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.85)';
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
    /* 烫伤：向上飘的白汽，比燃烧更细、更慢。 */
    if (statuses.scalded > 0) {
      for (let k = 0; k < 3; k++) {
        const ph = (time * 1.1 + k * 0.45) % 1;
        ctx.globalAlpha = (1 - ph) * 0.55;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(cx - 4 + k * 4 + Math.sin(ph * 6) * 2, y - ph * 12, 2, 3);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    void cy;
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

    /* 矩阵敌人：优先走像素路径。Boss 保留程序化（它们有旋转环与跟踪瞳孔，
       塞进字符矩阵会把动态全丢掉）。 */
    if (!PROCEDURAL_ENEMIES.has(def.kind)) {
      const sprite = enemySprite(def.kind);
      if (sprite) {
        /* 地面投影：矩阵敌人也"站"在地上 */
        ctx.save();
        ctx.globalAlpha = 0.32;
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(cx, y + def.height + 1, def.width * 0.45, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.drawEnemySprite(ctx, enemy, sprite, time);
        this.drawEnemyStatusFx(ctx, enemy, time);
        ctx.restore();
        return;
      }
    }

    /* 地面投影：让敌人"站"在地上而不是浮着 */
    if (!def.isBoss) {
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(cx, y + def.height + 1, def.width * 0.45, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (def.kind === 'slime') {
      // Bouncy organic dome blob
      const wobble = Math.sin(time * 8 + x * 0.1) * 1.5;
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(x, y + def.height);
      ctx.quadraticCurveTo(x - wobble, y, cx, y - wobble);
      ctx.quadraticCurveTo(x + def.width + wobble, y, x + def.width, y + def.height);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Angry eyes
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 5, cy - 1, 3, 3);
      ctx.fillRect(cx + 2, cy - 1, 3, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(cx - 4, cy, 1.5, 1.5);
      ctx.fillRect(cx + 3, cy, 1.5, 1.5);
    } else if (def.kind === 'turret') {
      // Armored trapezoid base + rotating cannon barrel aimed at player
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 6);
      ctx.lineTo(x + def.width - 4, y + 6);
      ctx.lineTo(x + def.width, y + def.height);
      ctx.lineTo(x, y + def.height);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const angle = Math.atan2(
        player.y + player.height * 0.5 - cy,
        player.x + player.width * 0.5 - cx
      );
      ctx.save();
      ctx.translate(cx, cy - 1);
      ctx.rotate(angle);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(0, -3, 15, 6);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(12, -2, 4, 4);
      ctx.restore();

      ctx.fillStyle = def.accentColor;
      ctx.beginPath();
      ctx.arc(cx, cy - 1, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.kind === 'wasp') {
      // Flapping wings + striped insect body
      const wingLift = Math.sin(time * 36) * 5;
      ctx.fillStyle = 'rgba(224, 242, 254, 0.7)';
      ctx.beginPath();
      ctx.ellipse(cx - 5, y - 1 + wingLift * 0.3, 6, 3, -0.4, 0, Math.PI * 2);
      ctx.ellipse(cx + 5, y - 1 - wingLift * 0.3, 6, 3, 0.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, def.width * 0.52, def.height * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      // Yellow plasma stripe & stinger
      ctx.fillStyle = def.accentColor;
      ctx.fillRect(cx - 2, cy - 5, 4, 10);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(cx - 5, cy - 2, 2.5, 2.5);
      ctx.fillRect(cx + 3, cy - 2, 2.5, 2.5);
    } else if (def.kind === 'burrower') {
      // 掘地蠕虫：地面阶段露出环节身体，地下阶段只留一道土痕
      if (enemy.buried) {
        ctx.fillStyle = 'rgba(120, 72, 30, 0.75)';
        ctx.beginPath();
        ctx.arc(cx, cy, def.width * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, def.width * 0.42 + Math.sin(time * 12) * 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        for (let seg = 0; seg < 4; seg++) {
          const t2 = seg / 3;
          const sx = cx - def.width * 0.4 + def.width * 0.4 * t2;
          const sy = cy + Math.sin(time * 9 + seg) * 2.4;
          ctx.fillStyle = seg % 2 === 0 ? bodyColor : '#92400e';
          ctx.beginPath();
          ctx.arc(sx, sy, def.height * 0.46 - seg * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = def.accentColor;
        ctx.fillRect(cx + def.width * 0.3, cy - 2, 3, 3);
      }
    } else if (def.kind === 'bomber') {
      // 酸爆菌：鼓胀的囊体，越接近自爆越亮
      const charge = 1 - hp / maxHp;
      const puff = 1 + Math.sin(time * 14) * 0.08 + charge * 0.18;
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, def.width * 0.5 * puff, def.height * 0.5 * puff, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = charge > 0.5 ? '#fef08a' : '#4d7c0f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = charge > 0.5 ? '#fef08a' : '#365314';
      ctx.beginPath();
      ctx.arc(cx, cy, 3 + charge * 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.kind === 'jumper') {
      // 跳岩蛛：八足张开，起跳时收拢
      const airborne = !enemy.hitFlash && time % 2 > 1.2;
      ctx.strokeStyle = bodyColor;
      ctx.lineWidth = 2;
      for (let leg = 0; leg < 8; leg++) {
        const a = (leg / 8) * Math.PI * 2 + Math.PI / 8;
        const len = airborne ? def.width * 0.32 : def.width * 0.56;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.8);
        ctx.stroke();
      }
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, def.width * 0.34, def.height * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = def.accentColor;
      ctx.beginPath();
      ctx.arc(cx - 4, cy - 2, 1.8, 0, Math.PI * 2);
      ctx.arc(cx + 4, cy - 2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.kind === 'sentinel') {
      // 镀膜哨兵：方头机体 + 一圈护盾环（护盾在时亮）
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 4, def.width - 4, def.height - 6, 4);
      ctx.fill();
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = def.accentColor;
      ctx.fillRect(cx - 5, y + 8, 10, 3);
      if (enemy.shieldHp > 0) {
        const r = def.width * 0.72 + Math.sin(time * 5) * 1.5;
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.35 + Math.sin(time * 6) * 0.18})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (enemy.shieldHp / 35) * Math.PI * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
      }
    } else if (def.kind === 'abyss') {
      /* 深渊之眼：中央巨眼 + 三重旋转环 + 护盾六边形壳 */
      const pulse2 = 1 + Math.sin(time * 3) * 0.05;
      // 外层护盾六边形
      if (enemy.shieldHp > 0) {
        ctx.strokeStyle = `rgba(240, 171, 252, ${0.3 + Math.sin(time * 5) * 0.15})`;
        ctx.lineWidth = 2;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + time * 0.4;
          const r0 = def.width * 0.78;
          const px0 = cx + Math.cos(a) * r0;
          const py0 = cy + Math.sin(a) * r0;
          if (k === 0) ctx.beginPath(), ctx.moveTo(px0, py0);
          else ctx.lineTo(px0, py0);
        }
        ctx.closePath();
        ctx.stroke();
      }
      // 三重环
      for (const [rad, spd, alpha] of [
        [0.62, 1.0, 0.85],
        [0.5, -1.6, 0.6],
        [0.38, 2.2, 0.45],
      ] as [number, number, number][]) {
        ctx.strokeStyle = `rgba(169, 123, 255, ${alpha})`;
        ctx.lineWidth = rad > 0.5 ? 3 : 1.6;
        ctx.beginPath();
        ctx.ellipse(cx, cy, def.width * rad * pulse2, def.height * rad * 0.55, time * spd, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 眼球本体
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(cx, cy, def.width * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f0abfc';
      ctx.beginPath();
      ctx.arc(cx, cy, def.width * 0.17, 0, Math.PI * 2);
      ctx.fill();
      // 瞳孔跟随玩家
      const lookA = Math.atan2(player.y + player.height * 0.5 - cy, player.x + player.width * 0.5 - cx);
      ctx.fillStyle = '#0b0410';
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(lookA) * def.width * 0.07,
        cy + Math.sin(lookA) * def.width * 0.07,
        def.width * 0.07,
        0, Math.PI * 2
      );
      ctx.fill();
    } else if (def.isBoss) {
      // Volcanic core Boss with orbiting magma ring
      if (phase === 2) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + Math.sin(time * 14) * 0.3})`;
        ctx.lineWidth = 4;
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
      ctx.fillRect(cx - 12, cy - 6, 8, 8);
      ctx.fillRect(cx + 4, cy - 6, 8, 8);
    }

    this.drawStatusOutline(ctx, x, y, def.width, def.height, statuses);

    // Hostile marker & HP bar for regular enemies
    if (!def.isBoss) {
      const barW = Math.max(def.width, 24);
      const bx = cx - barW * 0.5;
      const by = y - 8;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(bx, by, barW, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx, by, barW * Math.max(0, hp / maxHp), 4);
    }
    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: RenderPlayer,
    hurtFlash: number,
    time: number
  ): void {
    const { x, y, width, height, aimAngle, weaponColor, weaponId, jetpackActive, invulnTimer, statuses } =
      player;
    ctx.save();

    if (invulnTimer > 0 && Math.floor(time * 20) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Jetpack flame
    if (jetpackActive) {
      ctx.fillStyle = '#f97316';
      ctx.fillRect(x + 2, y + height, width - 4, 6 + Math.sin(time * 40) * 3);
    }

    // Body (flash bright red on hurt)
    ctx.fillStyle = hurtFlash > 0.2 ? '#fca5a5' : '#e2e8f0';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = hurtFlash > 0.2 ? '#ef4444' : '#6366f1';
    ctx.fillRect(x + 2, y + 2, width - 4, height * 0.42);

    this.drawStatusOutline(ctx, x, y, width, height, statuses);

    // Aimed weapon: 像素外观（有贴图就用贴图，没有就退回色条）
    const cx = x + width * 0.5;
    const cy = y + height * 0.45;
    ctx.translate(cx, cy);
    ctx.rotate(aimAngle);
    const sprite = WEAPON_SPRITES[weaponId] ?? null;
    if (sprite) {
      /* 枪口对准玩家中心：贴图【中心偏左】上移一点，
         让握把落在手上、枪管指向准星。尺寸从矩阵推，不写死。 */
      const mh2 = sprite.rows.length;
      const mw2 = mh2 > 0 ? sprite.rows[0].length : 32;
      const sc = 2;
      drawWeaponSprite(ctx, sprite, -(mw2 * sc) * 0.36, -(mh2 * sc) * 0.5, sc);
    } else {
      ctx.fillStyle = weaponColor;
      ctx.fillRect(2, -2.5, 14, 5);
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
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, proj: RenderProjectile): void {
    ctx.save();
    const r = Math.max(3, Math.min(7, CELL_SIZE * 0.45 * proj.radius));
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
    const r = 6 * pulse;
    ctx.save();
    // Outer green heal glow
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
    ctx.fill();

    // Core orb
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.strokeStyle = '#dcfce7';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Crisp white '+' symbol
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(orb.x - 3, orb.y - 1, 6, 2);
    ctx.fillRect(orb.x - 1, orb.y - 3, 2, 6);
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
    const dist = 28 + Math.sin(time * 8) * 3;
    ctx.save();
    ctx.translate(pcx + Math.cos(angle) * dist, pcy + Math.sin(angle) * dist);
    ctx.rotate(angle);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.moveTo(x - 11, y);
    ctx.lineTo(x - 4, y);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x + 11, y);
    ctx.moveTo(x, y - 11);
    ctx.lineTo(x, y - 4);
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x, y + 11);
    ctx.stroke();
    ctx.restore();
  }
}