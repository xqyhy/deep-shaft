import { createModCopy, MODS } from '../data/mods';
import { activeElements, findReaction } from '../data/reactions';
import { HINTS, QUESTS, TRAPS } from '../data/tips';
import {
  ArchiveFragment,
  ARCHIVES,
  archivesForFloor,
  descenderLine,
  offersPath,
  TRADE_HP_COST,
  TRADE_PATH_COST,
  tradeStage,
} from '../data/story';
import { ENEMIES } from '../data/enemies';
import { WEAPON_BY_ID } from '../data/weapons';
import {
  aabbOverlaps,
  applyElementStatus,
  boxCollidesWorld,
  createStatusEffects,
  consumeStatusDamage,
  moveBoxInWorld,
  raycastWorld,
  rayBoxDistance,
  sampleMaterialContact,
  tickStatusEffects,
} from './CombatUtils';
import { ElementSim } from './ElementSim';
import { GridWorld } from './GridWorld';
import {
  archiveProps,
  createEnemyEntity,
  EnemyEntity,
  generateSafeRoomOptions,
  populateFloor,
  relicChests,
} from './LevelPopulator';
import { Renderer, RenderState } from './Renderer';
import { SoundSynth } from './SoundSynth';
import {
  BeamEffect,
  BOSS_PHASE_CONFIG,
  BulletSpec,
  CELL_SCALE,
  CELL_SIZE,
  Difficulty,
  DIFFICULTY_CONFIG,
  ElementType,
  EnemyKind,
  FLOOR_BIOMES,
  FloatingText,
  HealthOrb,
  HudSnapshot,
  Material,
  MAX_FLOORS,
  Particle,
  PropKind,
  RunStats,
  SafeRoomOption,
  TradeOffer,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WeaponDef,
  WeaponInstance,
  WeaponMod,
  WORLD_HEIGHT,
  WORLD_VIEW_HEIGHT,
  WORLD_VIEW_WIDTH,
  WORLD_WIDTH,
  WORLD_ZOOM,
  WorldProp,
} from './types';
import { compileSlots } from './WeaponCompiler';

interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fromEnemy: boolean;
  damage: number;
  destroyRadius: number;
  knockback: number;
  bouncesLeft: number;
  spec: BulletSpec;
  color: string;
  life: number;
  enemyElements?: ElementType[];
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onSafeRoom: (options: SafeRoomOption[]) => void;
  onGameOver: (stats: RunStats) => void;
  /* 拾到档案时弹叙事层。没有提供就静默记账，不阻断玩法。 */
  onLore?: (fragment: ArchiveFragment) => void;
  /* 下行者提出交易 */
  onTrade?: (offer: TradeOffer) => void;
}

interface RegionSnapshot {
  cells: Uint8Array;
  life: Uint8Array;
  electrified: Uint8Array;
  dirtVariant: Uint8Array;
  activeChunks: Uint8Array;
  electrifiedChunks: Uint8Array;
  spawnCell: { x: number; y: number };
  portalCell: { x: number; y: number };
  vaultEntryCell: { x: number; y: number };
  isSubRegion: boolean;
  enemies: EnemyEntity[];
  props: WorldProp[];
  healthOrbs: HealthOrb[];
  portalUnlocked: boolean;
  returnX: number;
  returnY: number;
}

/* 命中材质：决定 playImpact 用哪套音色 */
const ENEMY_MATERIAL: Record<string, 'stone' | 'metal' | 'flesh' | 'liquid'> = {
  slime: 'liquid',
  turret: 'stone',
  wasp: 'flesh',
  burrower: 'flesh',
  bomber: 'liquid',
  jumper: 'flesh',
  sentinel: 'metal',
  boss: 'stone',
  abyss: 'flesh',
};

const GRAVITY = 780;
const ELEMENT_COLORS: Record<ElementType, string> = {
  fire: '#f97316',
  water: '#38bdf8',
  oil: '#a855f7',
  acid: '#4ade80',
  electric: '#facc15',
  /* 冰：比水更冷更白，和水放一起也分得开 */
  ice: '#a5f3fc',
  /* 蒸汽：中性灰白，是"热+水"的产物色 */
  steam: '#e2e8f0',
};

export class GameEngine {
  readonly world = new GridWorld();
  readonly elementSim = new ElementSim();
  readonly renderer = new Renderer();
  readonly sound = new SoundSynth();

  private readonly callbacks: EngineCallbacks;
  private nextId = 1;
  private seed = 1;
  private floor = 1;
  private time = 0;
  private elapsedSeconds = 0;
  private simAccum = 0;
  private hudAccum = 0;
  private paused = false;
  private finished = false;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private difficulty: Difficulty = 'normal';
  private hurtFlash = 0;
  private spawnGraceTimer = 0;
  private emberTimer = 3.0;
  private tutorial = {
    moved: false,
    jetpacked: false,
    shot: false,
    openedWorkbench: false,
  };
  /* 本次下潜已读过的档案 id（跨层累积，形成"档案柜"） */
  private readArchives = new Set<string>();
  /* 当前正在交易的下行者实体 id（null = 没有） */
  private activeDescenderId: number | null = null;
  /* 本次打开交易时他愿意说的那句（null = 还不肯说） */
  private pendingAsk: ArchiveFragment | null = null;
  /* 已经白问过的层：一次下潜里每层只能白问一次 */
  private askUsed = new Set<number>();

  /* ── 提示系统状态 ──────────────────────────────────────────── */
  /* 已经弹过的 HINT key：同一局只弹一次，避免重复打扰 */
  private shownHints = new Set<string>();
  /* 当前挂着的提示（玩家按任意键或 4 秒后消失） */
  private activeTip: { id: string; kind: 'hint' | 'quest' | 'trap'; title: string; body: string; color: string } | null = null;
  private tipTimer = 0;
  /* 任务进度 */
  private reactionCount = 0;
  private questArchive = 0;
  private questContract = 0;
  private questFloor = 1;
  /* 已发放过奖励的任务 id —— 每个奖励只发一次，重复达成不叠加 */
  private claimedQuests = new Set<string>();

  // Player state
  private player = {
    x: 100,
    y: 100,
    vx: 0,
    vy: 0,
    width: 14,
    height: 22,
    onGround: false,
    hp: 100,
    maxHp: 100,
    mana: 60,
    maxMana: 60,
    jetpack: 100,
    maxJetpack: 100,
    jetpackActive: false,
    invulnTimer: 0,
    statuses: createStatusEffects(),
  };

  private weapons: WeaponInstance[] = [];
  private activeWeaponIndex: 0 | 1 = 0;
  private inventoryMods: WeaponMod[] = [];
  /* 已领取的地标专属模组，保证全局只给一次 */
  private readonly claimedRelics = new Set<string>();
  private fireCooldown = 0;
  private manaWarningTimer = 0;
  private switchHint = false;
  private newbieJetpackActive = false;

  // Run stats
  private kills = 0;
  private maxSingleDamage = 0;
  private shotsFired = 0;

  // World entities
  private enemies: EnemyEntity[] = [];
  private props: WorldProp[] = [];
  private healthOrbs: HealthOrb[] = [];
  private potions = 2;
  /* 血瓶上限：读满一层档案会 +1（上限 3），所以不能是 readonly */
  private maxPotions = 2;
  private projectiles: Projectile[] = [];
  private beams: BeamEffect[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private portalUnlocked = false;
  private isTransitioning = false;
  private transitionCooldown = 0;
  private stashedMainRegion: RegionSnapshot | null = null;
  private stashedVaultRegion: RegionSnapshot | null = null;

  // Input & camera state
  private keys = new Set<string>();
  private screenAimX = VIEWPORT_WIDTH * 0.5;
  private screenAimY = VIEWPORT_HEIGHT * 0.5;
  private aimX = WORLD_WIDTH * 0.5;
  private aimY = WORLD_HEIGHT * 0.5;
  private camX = 0;
  private camY = 0;
  private mouseDown = false;

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
  }

  startRun(seed?: number, difficulty?: Difficulty): void {
    this.resetInputs();
    if (difficulty) this.difficulty = difficulty;
    this.seed = seed ?? Math.floor(Math.random() * 900000 + 100000);
    this.floor = 1;
    this.time = 0;
    this.elapsedSeconds = 0;
    this.simAccum = 0;
    this.hudAccum = 0;
    this.paused = false;
    this.finished = false;
    this.kills = 0;
    this.maxSingleDamage = 0;
    this.shotsFired = 0;
    this.fireCooldown = 0;
    this.shakeTimer = 0;
    this.hurtFlash = 0;
    this.manaWarningTimer = 0;
    this.switchHint = false;
    /* 新的一次下潜：档案柜清空（跨层累积，但不跨局），血瓶上限复位 */
    this.readArchives.clear();
    this.askUsed.clear();
    this.shownHints.clear();
    this.activeTip = null;
    this.tipTimer = 0;
    this.reactionCount = 0;
    this.questArchive = 0;
    this.questContract = 0;
    this.questFloor = 1;
    this.claimedQuests.clear();
    this.comboCount = 0;
    this.comboTimer = 0;
    this.pendingAsk = null;
    this.activeDescenderId = null;
    this.maxPotions = 2;
    this.tutorial = {
      moved: false,
      jetpacked: false,
      shot: false,
      openedWorkbench: false,
    };

    this.player.hp = 100;
    this.player.maxHp = 100;
    this.player.mana = 60;
    this.player.maxMana = 60;
    this.player.jetpack = 100;
    this.player.invulnTimer = 0;
    this.player.statuses = createStatusEffects();
    this.potions = this.maxPotions;
    this.healthOrbs = [];

    const gatling = WEAPON_BY_ID.gatling;
    const pistol = WEAPON_BY_ID.pistol;
    const starterPool = MODS.filter((m) => m.type !== 'trigger');
    const starterMod = starterPool[Math.floor(Math.random() * starterPool.length)];
    this.weapons = [
      {
        def: gatling,
        slots: [createModCopy(starterMod.id), null, null, null],
      },
      {
        def: pistol,
        slots: [null, null],
      },
    ];
    this.activeWeaponIndex = 0;
    this.inventoryMods = [];

    this.loadFloor(1);
    this.sound.startMusic(1);
    this.emitHud();
  }

  private loadFloor(floor: number): void {
    this.resetInputs();
    this.floor = floor;
    this.spawnGraceTimer = 2.0;
    this.world.generate(this.seed, floor);
    const spawn = this.world.gridToWorldCenter(this.world.spawnCell.x, this.world.spawnCell.y);
    this.player.x = spawn.x - this.player.width * 0.5;
    this.player.y = spawn.y - this.player.height * 0.5;
    this.player.onGround = false;
    this.player.jetpackActive = false;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.statuses = createStatusEffects();
    this.snapCameraToPlayer();

    this.projectiles = [];
    this.healthOrbs = [];
    this.beams = [];
    this.particles = [];
    this.floatingTexts = [];
    this.portalUnlocked = false;
    this.isTransitioning = false;
    this.transitionCooldown = 0;
    this.stashedMainRegion = null;
    /* 进层立刻给一条提示：先说这层怎么杀你，再谈目标 */
    this.questFloor = Math.max(this.questFloor, floor);
    this.floorTip(floor);
    this.stashedVaultRegion = null;

    const populated = populateFloor(this.world, floor, this.seed, { value: this.nextId });
    this.nextId += 100;
    this.enemies = populated.enemies;
    this.props = populated.props;
    this.emberTimer = 3.5;

    this.sound.startMusic(floor);

    const biome = FLOOR_BIOMES[floor];
    if (biome) {
      this.addFloatingText(spawn.x, spawn.y - 26, `第 ${floor} 层 · ${biome.name}`, biome.color, 1.3);
      this.addFloatingText(spawn.x, spawn.y - 10, biome.twist, '#e2e8f0', 0.95);
    }
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.resetInputs();
  }

  resetInputs(): void {
    this.keys.clear();
    this.mouseDown = false;
  }

  /* 直接跳到指定层：给调试与"续关"用，不参与正常流程 */
  jumpToFloor(floor: number): void {
    const target = Math.max(1, Math.min(MAX_FLOORS, Math.floor(floor)));
    if (target === this.floor) return;
    this.loadFloor(target);
  }

  setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.emitHud();
  }

  markWorkbenchOpened(): void {
    if (!this.tutorial.openedWorkbench) {
      this.tutorial.openedWorkbench = true;
      this.emitHud();
    }
  }

  handleKeyDown(code: string): void {
    if (this.keys.has(code)) return;
    this.keys.add(code);
    if (code === 'Digit1') this.switchWeapon(0);
    else if (code === 'Digit2') this.switchWeapon(1);
    else if (code === 'KeyQ') this.switchWeapon(this.activeWeaponIndex === 0 ? 1 : 0);
    else if (code === 'KeyE') this.tryInteract();
    else if (code === 'KeyF' || code === 'KeyH') this.usePotion();
  }

  handleKeyUp(code: string): void {
    this.keys.delete(code);
  }

  handleMouseMove(screenX: number, screenY: number): void {
    this.screenAimX = Math.max(0, Math.min(VIEWPORT_WIDTH, screenX));
    this.screenAimY = Math.max(0, Math.min(VIEWPORT_HEIGHT, screenY));
    this.aimX = Math.max(0, Math.min(WORLD_WIDTH, this.camX + this.screenAimX / WORLD_ZOOM));
    this.aimY = Math.max(0, Math.min(WORLD_HEIGHT, this.camY + this.screenAimY / WORLD_ZOOM));
  }

  private snapCameraToPlayer(): void {
    const maxCamX = Math.max(0, WORLD_WIDTH - WORLD_VIEW_WIDTH);
    const maxCamY = Math.max(0, WORLD_HEIGHT - WORLD_VIEW_HEIGHT);
    const targetX = this.player.x + this.player.width * 0.5 - WORLD_VIEW_WIDTH * 0.5;
    const targetY = this.player.y + this.player.height * 0.5 - WORLD_VIEW_HEIGHT * 0.5;
    this.camX = Math.max(0, Math.min(maxCamX, targetX));
    this.camY = Math.max(0, Math.min(maxCamY, targetY));
    this.aimX = Math.max(0, Math.min(WORLD_WIDTH, this.camX + this.screenAimX / WORLD_ZOOM));
    this.aimY = Math.max(0, Math.min(WORLD_HEIGHT, this.camY + this.screenAimY / WORLD_ZOOM));
  }

  private updateCamera(dt: number): void {
    const maxCamX = Math.max(0, WORLD_WIDTH - WORLD_VIEW_WIDTH);
    const maxCamY = Math.max(0, WORLD_HEIGHT - WORLD_VIEW_HEIGHT);
    const targetX = Math.max(
      0,
      Math.min(maxCamX, this.player.x + this.player.width * 0.5 - WORLD_VIEW_WIDTH * 0.5)
    );
    const targetY = Math.max(
      0,
      Math.min(maxCamY, this.player.y + this.player.height * 0.5 - WORLD_VIEW_HEIGHT * 0.5)
    );
    const smooth = 1 - Math.exp(-10 * dt);
    this.camX += (targetX - this.camX) * smooth;
    this.camY += (targetY - this.camY) * smooth;
    this.aimX = Math.max(0, Math.min(WORLD_WIDTH, this.camX + this.screenAimX / WORLD_ZOOM));
    this.aimY = Math.max(0, Math.min(WORLD_HEIGHT, this.camY + this.screenAimY / WORLD_ZOOM));
  }

  handleMouseDown(button: number): void {
    if (button === 0) {
      this.sound.unlock();
      this.mouseDown = true;
    }
  }

  handleMouseUp(button: number): void {
    if (button === 0) this.mouseDown = false;
  }

  switchWeapon(index: 0 | 1): void {
    if (this.activeWeaponIndex === index) return;
    this.sound.playSwap();
    this.activeWeaponIndex = index;
    this.switchHint = false;
    this.emitHud();
  }

  equipModToSlot(invIndex: number, weaponIdx: 0 | 1, slotIdx: number): void {
    const mod = this.inventoryMods[invIndex];
    const weapon = this.weapons[weaponIdx];
    if (!mod || !weapon || slotIdx < 0 || slotIdx >= weapon.slots.length) return;
    const prev = weapon.slots[slotIdx];
    weapon.slots[slotIdx] = mod;
    this.inventoryMods.splice(invIndex, 1);
    if (prev) this.inventoryMods.push(prev);
    this.sound.playPickup();
    this.emitHud();
  }

  unequipModFromSlot(weaponIdx: 0 | 1, slotIdx: number): void {
    const weapon = this.weapons[weaponIdx];
    if (!weapon || slotIdx < 0 || slotIdx >= weapon.slots.length) return;
    const mod = weapon.slots[slotIdx];
    if (!mod) return;
    weapon.slots[slotIdx] = null;
    this.inventoryMods.push(mod);
    this.emitHud();
  }

  applySafeRoomOption(option: SafeRoomOption | null, replaceSlot?: 0 | 1): void {
    if (option) {
      if (option.kind === 'mod' && option.mod) {
        this.inventoryMods.push(createModCopy(option.mod.id));
      } else if (option.kind === 'weapon' && option.weapon) {
        /* 玩家指定换哪个槽；未指定才退回当前手持 */
        this.replaceWeaponAt(replaceSlot ?? this.activeWeaponIndex, option.weapon);
      } else if (option.kind === 'mana') {
        /* 蓝量强化水晶：上限 +20，封顶 200（初始 60，约 7 次可满）。
             封顶是必要的 —— 无上限会让"全模组齐射"变成无限火力。 */
        const before = this.player.maxMana;
        this.player.maxMana = Math.min(200, this.player.maxMana + 20);
        this.addFloatingText(
          this.player.x + this.player.width * 0.5,
          this.player.y - 20,
          before === this.player.maxMana ? '蓝量已满级' : '蓝量上限 +' + (this.player.maxMana - before),
          '#3da5ff',
          1.5
        );
      }
      this.sound.playPickup();
    }
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
    this.player.mana = this.player.maxMana;
    this.potions = this.maxPotions;
    this.paused = false;
    this.loadFloor(this.floor + 1);
  }

  usePotion(): void {
    if (this.paused || this.finished) return;
    const cx = this.player.x + this.player.width * 0.5;
    const cy = this.player.y - 8;

    if (this.potions <= 0) {
      this.sound.playEmptyMana();
      this.addFloatingText(cx, cy, '血瓶已用完', '#94a3b8', 1.0);
      return;
    }
    if (this.player.hp >= this.player.maxHp) {
      this.sound.playDeny();
      this.addFloatingText(cx, cy, '生命已满', '#4ade80', 1.0);
      return;
    }

    this.potions--;
    const before = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 35);
    const healed = Math.round(this.player.hp - before);
    this.sound.playPickup();
    this.spawnParticles(cx, this.player.y + this.player.height * 0.5, '#4ade80', 14);
    this.addFloatingText(cx, cy, `+${healed} HP`, '#4ade80', 1.25);
    this.emitHud();
  }

  private replaceWeaponAt(idx: 0 | 1, def: WeaponDef): void {
    const targetIdx: 0 | 1 = idx;
    const old = this.weapons[targetIdx];
    for (const m of old.slots) {
      if (m) this.inventoryMods.push(m);
    }
    this.weapons[targetIdx] = {
      def,
      slots: new Array<WeaponMod | null>(def.slotCount).fill(null),
    };
    this.activeWeaponIndex = targetIdx;
    this.emitHud();
  }

  /* 供测试与旧调用点使用：替换当前手持 */
  replaceActiveWeapon(def: WeaponDef): void {
    this.replaceWeaponAt(this.activeWeaponIndex, def);
  }

  /* 供 UI 查询：当前两把枪的名字，用于"替换哪把"的选择 */
  getWeaponNames(): string[] {
    return this.weapons.map((w) => w.def.name);
  }

  update(rawDt: number, ctx: CanvasRenderingContext2D): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.paused && !this.finished) {
      this.time += dt;
      this.elapsedSeconds += dt;
      this.updatePlayer(dt);
      this.updateCamera(dt);
      this.updateShooting(dt);
      this.updateProjectiles(dt);
      this.updateEnemies(dt);
      this.updateHealthOrbs(dt);
      this.updateVfx(dt);
      this.tickTip(dt);
      this.tickCombo(dt);
      /* 条件触发的提示：每帧检查，但 hint() 内部按 key 去重，不会重复弹 */
      if (this.player.statuses.wet > 0 && this.player.statuses.electrified > 0) {
        this.hint('wet_electric');
      }
      if (this.player.statuses.wet > 0 && this.world.isSubRegion === false) {
        /* 潮湿本身只是"可能导电"，提示一次就够 */
        if (this.player.statuses.electrified > 0) this.hint('wet_electric');
      }
      if (this.player.hp / this.player.maxHp < 0.3) this.hint('jetpack_empty');

      this.simAccum += dt;
      while (this.simAccum >= 1 / 30) {
        this.simAccum -= 1 / 30;
        const explosions = this.elementSim.step(this.world);
        for (const exp of explosions) {
          this.handleElementExplosion(exp.gx, exp.gy, exp.radius, exp.damage);
        }
      }

      if (!this.world.isSubRegion && !this.portalUnlocked && this.enemies.length === 0) {
        this.portalUnlocked = true;
        /* 清场后所有封锁闸门解锁（仍需玩家按 E 打开） */
        this.world.unlockGates();
        this.sound.playPortal();
        const pc = this.world.gridToWorldCenter(this.world.portalCell.x, this.world.portalCell.y);
        this.addFloatingText(pc.x, pc.y - 24, '传送门已解锁!', '#38bdf8', 1.2);
        this.sound.playLevelClear();
        if (this.floor >= MAX_FLOORS) {
          this.endRun(true, '通关');
        }
      }

      this.hudAccum += dt;
      if (this.hudAccum >= 0.08) {
        this.hudAccum = 0;
        this.emitHud();
      }
    }

    this.renderer.render(ctx, this.buildRenderState());
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (this.manaWarningTimer > 0) this.manaWarningTimer = Math.max(0, this.manaWarningTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
    if (this.spawnGraceTimer > 0) this.spawnGraceTimer = Math.max(0, this.spawnGraceTimer - dt);
    if (this.transitionCooldown > 0) {
      this.transitionCooldown = Math.max(0, this.transitionCooldown - dt);
    }

    p.mana = Math.min(p.maxMana, p.mana + 14 * dt);

    const contact = sampleMaterialContact(this.world, p.x, p.y, p.width, p.height);
    const debuff = tickStatusEffects(p.statuses, contact, dt);
    if (debuff.damage > 0) {
      this.damagePlayer(debuff.damage, debuff.lastSource ?? '元素伤害', true, true);
    }

    const moveDir =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    if (moveDir !== 0) this.tutorial.moved = true;
    p.vx = moveDir * 220 * debuff.speedMultiplier;

    const jumpHeld =
      this.keys.has('KeyW') || this.keys.has('Space') || this.keys.has('ArrowUp');

    p.jetpackActive = false;
    this.newbieJetpackActive = false;

    if (jumpHeld && p.onGround) {
      p.vy = -340;
      p.onGround = false;
    } else if (jumpHeld && p.jetpack > 0) {
      p.vy = Math.max(-250, p.vy - 1150 * dt);
      p.jetpack = Math.max(0, p.jetpack - 55 * dt);
      p.jetpackActive = true;
      this.newbieJetpackActive = true;
      this.tutorial.jetpacked = true;
    }

    if (p.onGround) {
      let recharge = this.floor === 2 ? 105 : 85;
      // Floor 1 first 30s newbie boost: 2x jetpack recharge
      if (this.floor === 1 && this.time < 30) {
        recharge *= 2;
      }
      p.jetpack = Math.min(p.maxJetpack, p.jetpack + recharge * dt);
    }

    const gravityScale = FLOOR_BIOMES[this.floor]?.gravity ?? 1;
    p.vy = Math.min(540, p.vy + GRAVITY * gravityScale * dt);
    moveBoxInWorld(this.world, p, dt);

    // Floor 3 volcanic ember sparks on arena edges
    if (this.floor === 3) {
      this.emberTimer -= dt;
      if (this.emberTimer <= 0) {
        this.emberTimer = 3.5;
        const gx = Math.random() < 0.5 ? 32 + Math.floor(Math.random() * 14) : 114 + Math.floor(Math.random() * 14);
        this.world.spawnElementCircle(gx, this.world.height - 6, 1, Material.FIRE);
      }
    }
  }

  private updateShooting(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (!this.mouseDown || this.fireCooldown > 0) return;

    const weaponInst = this.weapons[this.activeWeaponIndex];
    const compiled = compileSlots(weaponInst.def, weaponInst.slots);

    if (this.player.mana < compiled.totalManaCost) {
      this.fireCooldown = 0.22;
      this.manaWarningTimer = 0.75;
      if (weaponInst.def.baseManaCost > 0) this.switchHint = true;
      this.sound.playEmptyMana();
      return;
    }

    this.player.mana -= compiled.totalManaCost;
    this.fireCooldown = 1 / weaponInst.def.fireRate;
    this.shotsFired++;
    this.tutorial.shot = true;
    this.sound.playShoot(weaponInst.def.id);

    const ox = this.player.x + this.player.width * 0.5;
    const oy = this.player.y + this.player.height * 0.45;
    const baseAngle = Math.atan2(this.aimY - oy, this.aimX - ox);

    if (weaponInst.def.isRay) {
      this.fireRay(ox, oy, baseAngle, weaponInst.def, compiled.spec);
    } else {
      this.spawnSpecProjectiles(ox, oy, baseAngle, weaponInst.def, compiled.spec);
    }
  }

  private fireRay(
    ox: number,
    oy: number,
    baseAngle: number,
    def: WeaponDef,
    spec: BulletSpec
  ): void {
    const count = Math.max(1, spec.count);
    for (let i = 0; i < count; i++) {
      const spreadRad = ((Math.random() - 0.5) * spec.spread * Math.PI) / 180;
      const angle = baseAngle + spreadRad;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const ray = raycastWorld(this.world, ox, oy, dx, dy, 900);

      this.beams.push({
        x1: ox,
        y1: oy,
        x2: ray.x,
        y2: ray.y,
        color: '#38bdf8',
        life: 0.14,
        maxLife: 0.14,
      });

      // Impacts may remove several targets before the next target is visited.
      for (const e of [...this.enemies]) {
        if (e.hp <= 0) continue;
        const distance = rayBoxDistance(ox, oy, dx, dy, e.x, e.y, e.width, e.height);
        if (distance >= ray.distance) continue;
        this.damageEnemy(e, def.baseDamage, dx * def.knockback, dy * def.knockback, spec.elements);
        this.applyImpactAt(ox + dx * distance, oy + dy * distance, Math.max(0, def.destroyRadius - 1), spec, angle, def);
      }
      for (const prop of [...this.props]) {
        if (prop.kind === 'chest' || !this.props.includes(prop)) continue;
        const distance = rayBoxDistance(ox, oy, dx, dy, prop.x, prop.y, prop.width, prop.height);
        if (distance >= ray.distance) continue;
        prop.hp -= def.baseDamage;
        if (prop.hp <= 0) this.triggerProp(prop);
        this.applyImpactAt(ox + dx * distance, oy + dy * distance, 0, spec, angle, def);
      }

      this.applyImpactAt(ray.x, ray.y, def.destroyRadius, spec, angle, def);
    }
  }

  private spawnSpecProjectiles(
    ox: number,
    oy: number,
    baseAngle: number,
    def: WeaponDef,
    spec: BulletSpec,
    damageScale = 1
  ): void {
    const count = Math.max(1, spec.count);
    const primaryEl = spec.elements[0];
    const color = primaryEl ? ELEMENT_COLORS[primaryEl] : def.color;

    for (let i = 0; i < count; i++) {
      const spreadRad = ((Math.random() - 0.5) * spec.spread * Math.PI) / 180;
      const angle = baseAngle + spreadRad;
      this.projectiles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * def.projectileSpeed,
        vy: Math.sin(angle) * def.projectileSpeed,
        fromEnemy: false,
        damage: Math.round(def.baseDamage * damageScale),
        destroyRadius: def.destroyRadius,
        knockback: def.knockback,
        bouncesLeft: spec.bounces,
        spec,
        color,
        life: 2.2,
      });
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const speed = Math.hypot(pr.vx, pr.vy);
      if (speed === 0) continue;
      const dx = pr.vx / speed;
      const dy = pr.vy / speed;
      const travel = speed * dt;
      const wall = raycastWorld(this.world, pr.x, pr.y, dx, dy, travel);
      // Terrain wins ties. Include the endpoint when the path is clear.
      let nearest = wall.hit ? wall.distance : travel + 1e-9;
      const angle = Math.atan2(dy, dx);

      if (pr.fromEnemy) {
        const p = this.player;
        const distance = rayBoxDistance(pr.x, pr.y, dx, dy, p.x - 3, p.y - 3, p.width + 6, p.height + 6);
        if (distance < nearest) {
          this.damagePlayer(pr.damage, '敌方弹幕');
          /* 反应判定在施加状态【之前】—— 否则新挂的状态会跟自己反应 */
          this.applyPlayerReaction(pr.enemyElements ?? []);
          for (const el of pr.enemyElements ?? []) applyElementStatus(p.statuses, el);
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        let enemy: EnemyEntity | undefined;
        let prop: WorldProp | undefined;
        for (const e of this.enemies) {
          const distance = rayBoxDistance(pr.x, pr.y, dx, dy, e.x - 4, e.y - 4, e.width + 8, e.height + 8);
          if (distance < nearest) {
            nearest = distance;
            enemy = e;
          }
        }
        for (const candidate of this.props) {
          if (candidate.kind === 'chest') continue;
          const distance = rayBoxDistance(pr.x, pr.y, dx, dy, candidate.x - 4, candidate.y - 4, candidate.width + 8, candidate.height + 8);
          if (distance < nearest) {
            nearest = distance;
            prop = candidate;
          }
        }
        if (prop || enemy) {
          if (prop) {
            prop.hp -= pr.damage;
            if (prop.hp <= 0) this.triggerProp(prop);
          } else if (enemy) {
            this.damageEnemy(
        enemy,
        pr.damage,
        dx * pr.knockback,
        dy * pr.knockback,
        pr.spec.elements,
        pr.spec.reactionBonus ?? 1
      );
          }
          this.applyImpactAt(pr.x + dx * nearest, pr.y + dy * nearest, pr.destroyRadius, pr.spec, angle, undefined, prop ? undefined : enemy);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (wall.hit) {
        if (pr.fromEnemy) {
          this.spawnParticles(wall.x, wall.y, pr.color, 4);
        } else if (wall.material === Material.BEDROCK && pr.bouncesLeft > 0 && (wall.normalX || wall.normalY)) {
          pr.bouncesLeft--;
          pr.x = wall.x + wall.normalX * 0.001;
          pr.y = wall.y + wall.normalY * 0.001;
          if (wall.normalX) pr.vx = -pr.vx;
          if (wall.normalY) pr.vy = -pr.vy;
          this.spawnParticles(pr.x, pr.y, '#34d399', 4);
          continue;
        } else {
          this.applyImpactAt(wall.x, wall.y, pr.destroyRadius, pr.spec, angle);
        }
        this.projectiles.splice(i, 1);
        continue;
      }
      pr.x = wall.x;
      pr.y = wall.y;
    }
  }

  private applyImpactAt(
    wx: number,
    wy: number,
    destroyRadius: number,
    spec: BulletSpec,
    angle: number,
    sourceDef?: WeaponDef,
    directHitEnemy?: EnemyEntity
  ): void {
    const gx = Math.floor(wx / CELL_SIZE);
    const gy = Math.floor(wy / CELL_SIZE);
    const scale = spec.radius;
    const cs = CELL_SCALE;

    if (destroyRadius > 0) {
      const r = destroyRadius * scale * cs;
      const destroyed = this.world.destroyCircle(gx, gy, r);
      if (destroyed > 0 && destroyRadius >= 3) {
        this.sound.playExplosion(1);
        this.triggerShake(0.2, 6);
      }
    }

    const els = new Set<ElementType>(spec.elements);
    // Also factor in target's existing status for cross-element synergy
    const hasWater = els.has('water') || (directHitEnemy ? directHitEnemy.statuses.wet > 0 : false);
    const hasFire = els.has('fire') || (directHitEnemy ? directHitEnemy.statuses.burning > 0 : false);
    const hasOil = els.has('oil');
    const hasAcid = els.has('acid') || (directHitEnemy ? directHitEnemy.statuses.corroded > 0 : false);
    const hasElectric =
      els.has('electric') || (directHitEnemy ? directHitEnemy.statuses.electrified > 0 : false);

    // 1. Spawn base liquids first (with slight offsets when multiple elements coexist so they don't block each other)
    const off = els.size > 1 ? cs : 0;
    if (els.has('water')) {
      this.world.spawnElementCircle(gx - off, gy, Math.round(3 * scale * cs), Material.WATER);
    }
    if (els.has('oil')) {
      this.world.spawnElementCircle(gx + off, gy, Math.round(3 * scale * cs), Material.OIL);
    }
    if (els.has('acid')) {
      this.world.spawnElementCircle(gx, gy + off, Math.round(2 * scale * cs), Material.ACID);
    }
    if (els.has('fire')) {
      this.world.spawnElementCircle(gx, gy - off, Math.round(2 * scale * cs), Material.FIRE);
    }

    // 2. Multi-element immediate synergy reactions (order-independent!)
    const aoeRadius = Math.round(64 * scale);

    if (hasOil && hasFire) {
      // Oil + Fire: Deflagration burst
      this.world.destroyCircle(gx, gy, Math.round(3 * scale * cs));
      this.world.spawnElementCircle(gx, gy, Math.round(3 * scale * cs), Material.FIRE);
      this.sound.playExplosion(0.95);
      this.triggerShake(0.18, 5);
      this.spawnParticles(wx, wy, '#f97316', 14);
      this.addFloatingText(wx, wy - 14, '油火爆燃!', '#fb923c', 1.15);
      this.damageEnemiesInRadius(wx, wy, aoeRadius, Math.round(28 * scale), ['fire'], 150);
    }

    if (hasWater && hasElectric) {
      // Water + Electric: Flood-fill electrification + chain lightning AOE
      const count = this.elementSim.electrifyWater(this.world, gx, gy, Math.round(4 * scale * cs));
      this.sound.playElectric();
      this.spawnParticles(wx, wy, '#facc15', 14);
      this.addFloatingText(wx, wy - 24, count > 0 ? '全域雷暴导电!' : '感电震爆!', '#fde047', 1.15);
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        const ecx = e.x + e.width * 0.5;
        const ecy = e.y + e.height * 0.5;
        if (Math.hypot(ecx - wx, ecy - wy) <= aoeRadius * 1.35) {
          this.beams.push({
            x1: wx,
            y1: wy,
            x2: ecx,
            y2: ecy,
            color: '#facc15',
            life: 0.16,
            maxLife: 0.16,
          });
          this.damageEnemy(e, Math.round(22 * scale), 0, -40, ['electric', 'water']);
        }
      }
    } else if (els.has('electric')) {
      const count = this.elementSim.electrifyWater(this.world, gx, gy, Math.round(3 * scale * cs));
      if (count > 0) {
        this.sound.playElectric();
        this.addFloatingText(wx, wy - 14, '水体导电!', '#facc15', 1.05);
      }
    }

    if (hasWater && hasFire) {
      // Water + Fire: Scalding steam burst + knockback
      this.world.spawnElementCircle(gx, gy, Math.round(4 * scale * cs), Material.STEAM);
      this.spawnParticles(wx, wy, '#e2e8f0', 12);
      this.addFloatingText(wx, wy - 18, '过热蒸汽爆!', '#cbd5e1', 1.1);
      this.damageEnemiesInRadius(wx, wy, aoeRadius * 1.1, Math.round(18 * scale), ['water'], 220);
    }

    if (hasAcid && hasFire) {
      // Acid + Fire: Boiling acid blast + dirt melt
      this.world.destroyCircle(gx, gy, Math.round(3 * scale * cs));
      this.world.spawnElementCircle(gx, gy, Math.round(3 * scale * cs), Material.ACID);
      this.sound.playExplosion(0.75);
      this.spawnParticles(wx, wy, '#4ade80', 14);
      this.addFloatingText(wx, wy - 20, '沸腾酸爆!', '#4ade80', 1.15);
      this.damageEnemiesInRadius(wx, wy, aoeRadius, Math.round(24 * scale), ['acid', 'fire'], 90);
    }

    if (hasAcid && hasElectric) {
      // Acid + Electric: Electrolytic corrosion shock
      this.sound.playElectric();
      this.spawnParticles(wx, wy, '#a3e635', 12);
      this.addFloatingText(wx, wy - 16, '电解腐蚀!', '#bef264', 1.1);
      this.damageEnemiesInRadius(wx, wy, aoeRadius, Math.round(20 * scale), ['acid', 'electric'], 60);
    }

    this.spawnParticles(wx, wy, ELEMENT_COLORS[spec.elements[0] ?? 'fire'] ?? '#f8fafc', 6);

    if (spec.onHitPayload) {
      const payloadDef: WeaponDef = sourceDef
        ? {
            ...WEAPON_BY_ID.pistol,
            baseDamage: Math.max(10, Math.round(sourceDef.baseDamage * 0.6)),
            destroyRadius: Math.max(1, Math.floor(sourceDef.destroyRadius * 0.5)),
          }
        : WEAPON_BY_ID.pistol;

      // Spawn child payload at a slight pull-back from wall so it doesn't immediately clip into solid bedrock
      const backX = wx - Math.cos(angle) * 6;
      const backY = wy - Math.sin(angle) * 6;
      const burstCount = Math.max(1, spec.onHitPayload.count);
      if (burstCount === 1) {
        // Trigger immediate payload impact right at impact site so single-mod triggers (e.g. Oil -> Trigger -> Fire) detonate reliably!
        this.applyImpactAt(backX, backY, payloadDef.destroyRadius, spec.onHitPayload, angle, payloadDef);
      } else {
        this.spawnSpecProjectiles(backX, backY, angle, payloadDef, spec.onHitPayload, 0.75);
      }
    }
  }

  private damageEnemiesInRadius(
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    elements: ElementType[],
    knockback: number
  ): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.x + e.width * 0.5 - cx;
      const dy = e.y + e.height * 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= radius) {
        const nx = dx / (dist || 1);
        const ny = dy / (dist || 1);
        this.damageEnemy(e, damage, nx * knockback, ny * knockback - 50, elements);
      }
    }
  }

  private handleElementExplosion(gx: number, gy: number, radius: number, damage: number): void {
    const cx = gx * CELL_SIZE + CELL_SIZE * 0.5;
    const cy = gy * CELL_SIZE + CELL_SIZE * 0.5;
    const rPx = (radius + 2) * CELL_SIZE;
    this.sound.playExplosion(0.8);
    this.triggerShake(0.16, 4);
    this.spawnParticles(cx, cy, '#f97316', 12);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.x + e.def.width * 0.5 - cx;
      const dy = e.y + e.def.height * 0.5 - cy;
      if (dx * dx + dy * dy <= rPx * rPx) {
        this.damageEnemy(e, damage, 0, -90, ['fire']);
      }
    }
  }

  private triggerProp(prop: WorldProp): void {
    const idx = this.props.indexOf(prop);
    if (idx === -1) return;
    this.props.splice(idx, 1);

    const cx = prop.x + prop.width * 0.5;
    const cy = prop.y + prop.height * 0.5;
    const gx = Math.floor(cx / CELL_SIZE);
    const gy = Math.floor(cy / CELL_SIZE);

    if (prop.kind === 'oil_barrel') {
      this.world.destroyCircle(gx, gy, 5 * CELL_SCALE);
      this.world.spawnElementCircle(gx, gy, 4 * CELL_SCALE, Material.OIL);
      this.world.spawnElementCircle(gx, gy, 3 * CELL_SCALE, Material.FIRE);
      this.sound.playExplosion(1.1);
      this.triggerShake(0.24, 7);
      this.spawnParticles(cx, cy, '#f97316', 20);
      this.addFloatingText(cx, cy - 12, '油桶爆燃!', '#fb923c', 1.25);

      const blastR = 92;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        const dx = e.x + e.width * 0.5 - cx;
        const dy = e.y + e.height * 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        if (dist <= blastR) {
          const factor = 1 - dist / (blastR * 1.4);
          this.damageEnemy(e, Math.round(48 * factor), (dx / (dist || 1)) * 220, -140, ['fire']);
        }
      }

      const pdx = this.player.x + this.player.width * 0.5 - cx;
      const pdy = this.player.y + this.player.height * 0.5 - cy;
      if (Math.hypot(pdx, pdy) <= 64) {
        this.damagePlayer(14, '油桶爆燃', true);
      }

      // Chain-detonate nearby hazard props
      const nearby = this.props.filter(
        (other) =>
          other.kind !== 'chest' &&
          Math.hypot(other.x + other.width * 0.5 - cx, other.y + other.height * 0.5 - cy) <= 84
      );
      for (const other of nearby) {
        this.triggerProp(other);
      }
    } else if (prop.kind === 'water_sac') {
      this.world.spawnElementCircle(gx, gy, 6 * CELL_SCALE, Material.WATER);
      this.spawnParticles(cx, cy, '#38bdf8', 16);
      this.addFloatingText(cx, cy - 12, '水囊爆裂! (潮湿)', '#38bdf8', 1.15);
      for (const e of this.enemies) {
        const dist = Math.hypot(e.x + e.width * 0.5 - cx, e.y + e.height * 0.5 - cy);
        if (dist <= 104) {
          applyElementStatus(e.statuses, 'water');
        }
      }
      if (
        Math.hypot(
          this.player.x + this.player.width * 0.5 - cx,
          this.player.y + this.player.height * 0.5 - cy
        ) <= 90
      ) {
        applyElementStatus(this.player.statuses, 'water');
      }
    } else if (prop.kind === 'geode_ion' || prop.kind === 'geode_acid') {
      /* 元素矿晶：炸开时一次性改写地形——这是"主动引爆战场"的开关。 */
      const isIon = prop.kind === 'geode_ion';
      this.world.destroyCircle(gx, gy, 7);
      this.world.spawnElementCircle(gx, gy, isIon ? 9 : 8, isIon ? Material.WATER : Material.ACID);
      if (isIon) this.elementSim.electrifyWater(this.world, gx, gy, 10);
      this.spawnParticles(cx, cy, isIon ? '#67e8f9' : '#a3e635', 22);
      this.sound.playGeodeBurst();
      this.triggerShake(0.2, 5);
      this.addFloatingText(
        cx,
        cy - 14,
        isIon ? '水脉喷涌!' : '酸晶崩解!',
        isIon ? '#67e8f9' : '#a3e635',
        1.25
      );
      for (let i2 = this.enemies.length - 1; i2 >= 0; i2--) {
        const e2 = this.enemies[i2];
        if (Math.hypot(e2.x + e2.width * 0.5 - cx, e2.y + e2.height * 0.5 - cy) <= 110) {
          this.damageEnemy(e2, isIon ? 18 : 24, 0, -70, [isIon ? 'electric' : 'acid']);
        }
      }
    } else if (prop.kind === 'acid_tank') {
      this.world.destroyCircle(gx, gy, 2 * CELL_SCALE);
      this.world.spawnElementCircle(gx, gy, 5 * CELL_SCALE, Material.ACID);
      this.spawnParticles(cx, cy, '#4ade80', 16);
      this.addFloatingText(cx, cy - 12, '酸罐炸裂! (强腐蚀)', '#4ade80', 1.2);
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        const dist = Math.hypot(e.x + e.width * 0.5 - cx, e.y + e.height * 0.5 - cy);
        if (dist <= 92) {
          this.damageEnemy(e, 26, 0, -60, ['acid']);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const px = this.player.x + this.player.width * 0.5;
    const py = this.player.y + this.player.height * 0.5;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      const contact = sampleMaterialContact(this.world, e.x, e.y, e.def.width, e.def.height);
      const debuff = tickStatusEffects(e.statuses, contact, dt);
      if (debuff.damage > 0) {
        const damage = consumeStatusDamage(e.statuses, debuff.damage);
        if (damage > 0) this.damageEnemy(e, damage, 0, 0, []);
        if (e.hp <= 0) continue;
      }

      const ecx = e.x + e.def.width * 0.5;
      const ecy = e.y + e.def.height * 0.5;
      const dx = px - ecx;
      const dy = py - ecy;
      const dist = Math.hypot(dx, dy) || 1;
      const canAggro = this.spawnGraceTimer <= 0;

      if (e.def.kind === 'slime') {
        if (canAggro && dist < 380) {
          e.vx = Math.sign(dx) * e.def.speed * debuff.speedMultiplier;
          if (e.onGround && dist < 340) e.vy = -260;
        } else {
          e.vx *= 0.85;
        }
        e.vy = Math.min(500, e.vy + GRAVITY * (FLOOR_BIOMES[this.floor]?.gravity ?? 1) * dt);
        moveBoxInWorld(this.world, e, dt);
      } else if (e.def.kind === 'turret') {
        e.vy = Math.min(500, e.vy + GRAVITY * dt);
        moveBoxInWorld(this.world, e, dt);
        e.fireCooldown -= dt;
        if (canAggro && e.fireCooldown <= 0 && dist < 420) {
          const m = e.def.weaponMods?.[0];
          e.fireCooldown = 2.0 * (m?.cooldownMult ?? 1);
          this.fireEnemyWeapon(e, Math.atan2(dy, dx), 290, '#f97316');
        }
      } else if (e.def.kind === 'wasp') {
        e.aiTimer += dt;
        if (canAggro && dist < 390) {
          const speed = e.def.speed * debuff.speedMultiplier;
          e.vx = (dx / dist) * speed;
          e.vy = (dy / dist) * speed + Math.sin(e.aiTimer * 6) * 45;
          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0 && dist < 340) {
            const m = e.def.weaponMods?.[0];
            e.fireCooldown = 2.2 * (m?.cooldownMult ?? 1);
            this.fireEnemyWeapon(e, Math.atan2(dy, dx), 320, '#facc15');
          }
        } else {
          e.vx *= 0.9;
          e.vy = Math.sin(e.aiTimer * 4) * 28;
        }
        moveBoxInWorld(this.world, e, dt);
      } else if (e.def.kind === 'burrower') {
        /* 掘地蠕虫：周期在"地下直线潜行"与"钻出地面"之间切换，
           潜行时无视地形、速度更快，钻出瞬间炸开一圈泥土。 */
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.buried = !e.buried;
          e.stateTimer = e.buried ? 2.4 : 1.2;
          if (!e.buried) {
            this.world.destroyCircle(Math.floor(ecx / CELL_SIZE), Math.floor(ecy / CELL_SIZE), 3);
            this.spawnParticles(ecx, ecy, '#b45309', 10);
            this.triggerShake(0.1, 3);
          }
        }
        if (e.buried) {
          const sp = e.def.speed * 1.5 * debuff.speedMultiplier;
          e.x = Math.max(8, Math.min(WORLD_WIDTH - 40, e.x + (dx / dist) * sp * dt));
          e.y = Math.max(8, Math.min(WORLD_HEIGHT - 40, e.y + (dy / dist) * sp * dt));
        } else {
          e.vx = Math.sign(dx) * e.def.speed * 0.55 * debuff.speedMultiplier;
          e.vy = Math.min(500, e.vy + GRAVITY * (FLOOR_BIOMES[this.floor]?.gravity ?? 1) * dt);
          moveBoxInWorld(this.world, e, dt);
        }
      } else if (e.def.kind === 'bomber') {
        /* 酸爆菌：贴脸逼近，贴身或残血时自爆并留一片酸。 */
        e.vx = Math.sign(dx) * e.def.speed * debuff.speedMultiplier;
        e.vy = Math.min(500, e.vy + GRAVITY * (FLOOR_BIOMES[this.floor]?.gravity ?? 1) * dt);
        moveBoxInWorld(this.world, e, dt);
        if ((canAggro && dist < 36) || e.hp <= e.maxHp * 0.4) {
          this.detonateBomber(e);
          this.enemies.splice(i, 1);
          continue;
        }
      } else if (e.def.kind === 'jumper') {
        /* 跳岩蛛：蓄力后抛物线跃向玩家，落地砸出震波。 */
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.stateTimer = 1.5;
          if (e.onGround) {
            e.vx = (dx / dist) * e.def.speed;
            e.vy = -430;
            e.onGround = false;
          }
        }
        e.vy = Math.min(520, e.vy + GRAVITY * (FLOOR_BIOMES[this.floor]?.gravity ?? 1) * dt);
        const wasAir = !e.onGround;
        moveBoxInWorld(this.world, e, dt);
        if (wasAir && e.onGround && dist < 130) {
          this.triggerShake(0.16, 4);
          this.spawnParticles(ecx, ecy + e.def.height * 0.5, '#c4b5fd', 10);
          if (Math.hypot(px - ecx, py - ecy) < 78) this.damagePlayer(e.def.damage, '跳岩蛛震波');
        }
      } else if (e.def.kind === 'sentinel') {
        /* 镀膜哨兵：保持中距离三连点射；护盾在时几乎免疫，破盾后转为酸弹。 */
        const want = 260;
        const push = dist > want ? 1 : dist < want - 60 ? -1 : 0;
        e.vx = Math.sign(dx) * e.def.speed * push * debuff.speedMultiplier;
        e.vy = Math.min(500, e.vy + GRAVITY * (FLOOR_BIOMES[this.floor]?.gravity ?? 1) * dt);
        moveBoxInWorld(this.world, e, dt);
        e.fireCooldown -= dt;
        if (canAggro && e.fireCooldown <= 0 && dist < 460) {
          e.fireCooldown = 2.6;
          const base = Math.atan2(dy, dx);
          const el: ElementType[] = e.shieldHp > 0 ? ['electric'] : ['acid'];
          for (const off of [-0.1, 0, 0.1]) {
            this.spawnEnemyShot(ecx, ecy, base + off, 380, e.def.damage, '#7dd3fc', el);
          }
        }
      } else if (e.def.kind === 'boss') {
        if (e.phase === 1 && e.hp <= BOSS_PHASE_CONFIG.phase2HpThreshold) {
          e.phase = 2;
          this.sound.playBossRoar();
          this.addFloatingText(ecx, e.y - 16, `${e.def.name}暴走!`, '#facc15', 1.4);
          this.triggerShake(0.3, 7);
        }
        const phaseMul = e.phase === 2 ? BOSS_PHASE_CONFIG.phase2SpeedMultiplier : 1;
        e.vx = (dx / dist) * e.def.speed * phaseMul * debuff.speedMultiplier;
        e.vy = (dy / dist) * e.def.speed * phaseMul * debuff.speedMultiplier;
        if (!boxCollidesWorld(this.world, e.x + e.vx * dt, e.y + e.vy * dt, e.def.width, e.def.height)) {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
        }
        if (e.phase === 2 && contact.inWater) {
          const cgx = Math.floor(ecx / CELL_SIZE);
          const cgy = Math.floor(ecy / CELL_SIZE);
          this.world.spawnElementCircle(cgx, cgy, BOSS_PHASE_CONFIG.phase2WaterSteamRadius, Material.STEAM);
        }
        /* 弱点循环的可视反馈：泡在水里时外壳开裂，告诉玩家"浇水是对的" */
        e.stateTimer -= dt;
        if (contact.inWater && e.stateTimer <= 0) {
          e.stateTimer = 0.7;
          this.addFloatingText(ecx, e.y - 18, '外壳骤冷!', '#7dd3fc', 1.15);
          this.spawnParticles(ecx, ecy, '#bae6fd', 8);
        }

        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0) {
          e.fireCooldown =
            e.phase === 2
              ? BOSS_PHASE_CONFIG.phase2FlameInterval
              : BOSS_PHASE_CONFIG.phase1FlameInterval;
          const base = Math.atan2(dy, dx);
          const bossShot = e.def.shotElements ?? ['fire'];
          const m = e.def.weaponMods?.[0];
          /* Boss 保持"每发换一种元素"的相位感，但齐射数量/散射/速度走 weaponMods */
          const pellets = m?.pellets ?? 3;
          const spread = m?.spread ?? 0.24;
          const spd = 280 * (m?.speedMult ?? 1);
          for (let i2 = 0; i2 < pellets; i2++) {
            const offset = pellets === 1 ? 0 : (i2 - (pellets - 1) / 2) * spread;
            this.spawnEnemyShot(
              ecx,
              ecy,
              base + offset,
              spd,
              Math.max(1, Math.round(e.def.damage / Math.max(1, pellets * 0.6))),
              m?.color ?? '#ef4444',
              [bossShot[i2 % bossShot.length]]
            );
          }
        }

        e.summonCooldown -= dt;
        if (e.summonCooldown <= 0 && this.enemies.length < 10) {
          e.summonCooldown =
            e.phase === 2
              ? BOSS_PHASE_CONFIG.phase2SummonInterval
              : BOSS_PHASE_CONFIG.phase1SummonInterval;
          const count =
            e.phase === 2
              ? BOSS_PHASE_CONFIG.phase2SummonCount
              : BOSS_PHASE_CONFIG.phase1SummonCount;
          for (let s = 0; s < count; s++) {
            /* 传入 this.floor：召唤物必须跟随当前层深缩放。
               不传的话 createEnemyEntity 默认 depth=1，第 6 层的 boss
               召来的飞虫只有第 1 层血量 —— 越深反而越容易清场。 */
            this.enemies.push(
              createEnemyEntity(this.nextId++, 'wasp', ecx + (s - 0.5) * 32, e.y, this.floor)
            );
          }
        }
      }

      if (
        aabbOverlaps(
          e.x,
          e.y,
          e.def.width,
          e.def.height,
          this.player.x,
          this.player.y,
          this.player.width,
          this.player.height
        )
      ) {
        this.damagePlayer(e.def.damage, e.def.name);
      }
    }
  }

  /* 酸爆菌自爆：范围伤害 + 留一片酸 + 近身额外伤害 */
  private detonateBomber(e: EnemyEntity): void {
    const cx = e.x + e.def.width * 0.5;
    const cy = e.y + e.def.height * 0.5;
    const gx = Math.floor(cx / CELL_SIZE);
    const gy = Math.floor(cy / CELL_SIZE);
    this.world.destroyCircle(gx, gy, 4);
    this.world.spawnElementCircle(gx, gy, 4, Material.ACID);
    this.sound.playExplosion(0.9);
    this.triggerShake(0.18, 5);
    this.spawnParticles(cx, cy, '#84cc16', 16);
    this.addFloatingText(cx, cy - 12, '酸爆!', '#a3e635', 1.2);
    this.damageEnemiesInRadius(cx, cy, 88, 26, ['acid'], 120);
    if (Math.hypot(this.player.x + this.player.width * 0.5 - cx, this.player.y + this.player.height * 0.5 - cy) < 78) {
      this.damagePlayer(e.def.damage, '酸爆菌自爆', true);
    }
  }

  /* ── 按类型发射：一个敌人可以配多把"带模组的枪" ──────────────
     以前的写法是每个兵种各自硬编码一次 spawnEnemyShot，
     于是"炮台永远是单发慢弹、飞虫永远是单发快弹"，
     兵种差异只剩血量和颜色。

     现在统一走这里：取该兵种的 weaponMods，按 pellets/spread 齐射，
     按 speedMult 改弹速，按 cooldownMult 改节奏。
     没有配 mod 的兵种（史莱姆/掘地虫/跳岩蛛/酸爆菌不远程）不受影响。 */
  private fireEnemyWeapon(
    e: EnemyEntity,
    aimAngle: number,
    baseSpeed: number,
    color: string
  ): void {
    const mods = e.def.weaponMods;
    if (!mods || mods.length === 0) {
      this.spawnEnemyShot(e.x + e.width * 0.5, e.y + e.height * 0.5, aimAngle, baseSpeed, e.def.damage, color, e.def.shotElements ?? ['fire']);
      return;
    }
    /* 一次只开一把（多把留给以后做"换武器阶段"），取第一把 */
    const m = mods[0];
    const elements = e.def.shotElements ?? ['fire'];
    const cx = e.x + e.width * 0.5;
    const cy = e.y + e.height * 0.5;
    for (let i = 0; i < m.pellets; i++) {
      /* 齐射对称展开：3 发 → -1,0,+1；5 发 → -2..+2 */
      const offset = m.pellets === 1 ? 0 : (i - (m.pellets - 1) / 2) * m.spread;
      const dmg = Math.max(1, Math.round(e.def.damage / Math.max(1, m.pellets * 0.75)));
      this.spawnEnemyShot(cx, cy, aimAngle + offset, baseSpeed * m.speedMult, dmg, m.color || color, elements);
    }
    if (m.splashRadius > 0) {
      this.spawnParticles(cx, cy, m.color, 4);
    }
  }

  private spawnEnemyShot(
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    color: string,
    elements: ElementType[]
  ): void {
    this.projectiles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      fromEnemy: true,
      damage,
      destroyRadius: 0,
      knockback: 0,
      bouncesLeft: 0,
      spec: { elements: [], count: 1, bounces: 0, radius: 1, spread: 0 },
      color,
      life: 2.5,
      enemyElements: elements,
    });
  }

  /* 元素抗性：取本发子弹里"对该目标最有利"的那一种元素做系数。
     多元素弹匣因此变成"总有一项打中弱点"，而不是简单叠加。 */
  private resistMultiplier(e: EnemyEntity, elements: ElementType[]): number {
    const table = e.def.resist;
    if (!table || elements.length === 0) return 1;
    let best = 1;
    let hit = false;
    for (const el of elements) {
      const v = table[el];
      if (v === undefined) continue;
      best = hit ? Math.max(best, v) : v;
      hit = true;
    }
    return hit ? best : 1;
  }

  /* 护盾：只有 breakBy 里的元素能削；其他元素按 15% 穿透 */
  private shieldMultiplier(e: EnemyEntity, elements: ElementType[]): number {
    /* 先把 shield 收进局部常量，闭包里就不用非空断言 —— 断言会让
       "上面已经检查过"这个事实在编译期失效，日后有人挪动守卫就会静默崩。 */
    const shield = e.def.shield;
    if (!shield || e.shieldHp <= 0) return 1;
    const breakable = elements.some((el) => shield.breakBy.includes(el));
    return breakable ? 1 : 0.15;
  }

  private damageEnemy(
    e: EnemyEntity,
    amount: number,
    kx: number,
    ky: number,
    elements: ElementType[],
    /* 元素反应额外倍率，来自"反应催化"模组；缺省 1 */
    reactionBonus = 1
  ): void {
    const rm = this.resistMultiplier(e, elements);
    const sm = this.shieldMultiplier(e, elements);
    const shield = e.def.shield;
    if (shield && e.shieldHp > 0 && elements.some((el) => shield.breakBy.includes(el))) {
      e.shieldHp = Math.max(0, e.shieldHp - Math.round(amount * 0.6));
      if (e.shieldHp === 0) {
        this.addFloatingText(e.x + e.def.width * 0.5, e.y - 12, '护盾破碎!', '#fde047', 1.25);
        this.sound.playShieldBreak();
      }
    }
    /* 元素反应：先看"这一发带的元素"与"目标身上已有的状态"能不能凑出反应。
       命中判定在施加状态【之前】—— 否则刚挂上的状态会跟自己反应。 */
    const existing = activeElements(e.statuses);
    const reaction = existing.length > 0 ? findReaction([...existing, ...elements]) : null;
    for (const el of elements) applyElementStatus(e.statuses, el);

    let reactionMult = 1;
    if (reaction) {
      reactionMult = reaction.damageMult * reactionBonus;
      for (const c of reaction.clears) e.statuses[c] = 0;
      const rx = e.x + e.def.width * 0.5;
      const ry = e.y - 26;
      this.addFloatingText(rx, ry, reaction.name, reaction.color, 1.35);
      this.spawnParticles(rx, e.y + e.def.height * 0.5, reaction.color, 8);
      if (reaction.shake > 0) this.triggerShake(reaction.shake, 2 + reaction.shake * 10);
      if (reaction.spawnMaterial > 0) {
        this.world.spawnElementCircle(
          Math.floor(rx / CELL_SIZE),
          Math.floor((e.y + e.def.height * 0.5) / CELL_SIZE),
          reaction.spawnRadius,
          reaction.spawnMaterial as Material
        );
      }
      if (reaction.bonusDamage > 0) {
        /* 固定加成直接走一次"无元素"伤害，避免和上面的抗性重复计算 */
        e.hp -= reaction.bonusDamage;
      }
      this.sound.playElectric();
      this.reactionCount++;
      /* 第一次触发反应时教一次"元素会反应" */
      this.hint('reaction_first');
    }

    const dmg = Math.max(1, Math.round(amount * rm * sm * reactionMult));
    if (rm >= 1.6) this.addFloatingText(e.x + e.def.width * 0.5, e.y - 22, '弱点', '#fde047', 1.05);
    else if (rm <= 0.35) {
      this.addFloatingText(e.x + e.def.width * 0.5, e.y - 22, '抗性', '#64748b', 0.95);
      this.hint('resist_seen');
    }
    if (e.def.shield && e.shieldHp > 0 && sm <= 0.2) this.hint('shield_first');
    e.hp -= dmg;
    e.hitFlash = 0.09;
    if (!e.def.isBoss && e.def.kind !== 'turret') {
      e.vx += kx * 0.4;
      e.vy += ky * 0.4;
    }
    this.maxSingleDamage = Math.max(this.maxSingleDamage, dmg);
    this.sound.playHit(dmg >= 25);
    /* 命中材质：打机械是"金属",打有机体是"血肉" —— 这是武器手感的第二层 */
    this.sound.playImpact(ENEMY_MATERIAL[e.def.kind] ?? 'flesh');
    this.addFloatingText(e.x + e.def.width * 0.5, e.y - 4, `-${dmg}`, '#fef08a', 1);

    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.kills++;
      this.registerKill();
      const ecx = e.x + e.def.width * 0.5;
      const ecy = e.y + e.def.height * 0.5;
      /* BOSS 击杀固定 +15 蓝量上限：BOSS 是每层的闸口，
         打过它就该有"这一层我拿下了"的永久成长，而不是只掉几个血瓶。 */
      if (e.def.isBoss) {
        this.player.maxMana = Math.min(200, this.player.maxMana + 15);
        this.player.mana = this.player.maxMana;
        this.addFloatingText(ecx, ecy - 30, '蓝量上限 +15', '#3da5ff', 2.0);
        this.hint('boss_mana');
      }
      this.spawnParticles(ecx, ecy, e.def.color, 14);
      if (!e.def.isBoss && Math.random() < 0.55) {
        this.healthOrbs.push({
          id: this.nextId++,
          x: ecx,
          y: ecy,
          vx: (Math.random() - 0.5) * 70,
          vy: -115,
          heal: 12,
          life: 16,
        });
      }
    }
  }

  private updateHealthOrbs(dt: number): void {
    const pcx = this.player.x + this.player.width * 0.5;
    const pcy = this.player.y + this.player.height * 0.5;

    for (let i = this.healthOrbs.length - 1; i >= 0; i--) {
      const orb = this.healthOrbs[i];
      orb.life -= dt;
      if (orb.life <= 0) {
        this.healthOrbs.splice(i, 1);
        continue;
      }

      const dx = pcx - orb.x;
      const dy = pcy - orb.y;
      const dist = Math.hypot(dx, dy) || 1;

      // Magnetize toward player when nearby
      if (dist < 90) {
        const pull = 280;
        orb.vx = (dx / dist) * pull;
        orb.vy = (dy / dist) * pull;
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
      } else {
        orb.vy = Math.min(360, orb.vy + GRAVITY * 0.55 * dt);
        orb.vx *= 0.96;
        const nx = orb.x + orb.vx * dt;
        const ny = orb.y + orb.vy * dt;
        if (!this.world.isSolid(Math.floor(nx / CELL_SIZE), Math.floor(orb.y / CELL_SIZE))) {
          orb.x = nx;
        } else {
          orb.vx = 0;
        }
        if (!this.world.isSolid(Math.floor(orb.x / CELL_SIZE), Math.floor((ny + 5) / CELL_SIZE))) {
          orb.y = ny;
        } else {
          orb.vy = 0;
        }
      }

      if (dist <= 20) {
        const before = this.player.hp;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + orb.heal);
        const healed = Math.round(this.player.hp - before);
        this.sound.playPickup();
        this.spawnParticles(orb.x, orb.y, '#4ade80', 10);
        this.addFloatingText(
          pcx,
          this.player.y - 10,
          healed > 0 ? `+${healed} HP` : '生命已满',
          '#4ade80',
          1.15
        );
        this.healthOrbs.splice(i, 1);
        this.emitHud();
      }
    }
  }

  /* ── 玩家身上的元素反应 ──────────────────────────────────────
     之前只有敌人会触发反应，玩家自己挨打只是"挂状态"。
     这半边补上之后，同一套反应表对双方都成立 ——
     玩家也会被"冻蚀""过热"教做人，而不只是单方面刷敌人。

     三条与敌人侧刻意的差异：
       1. **伤害减半** —— 玩家被反应打中已经够疼了，不再叠加 2 倍；
       2. **不生成材料** —— 往玩家脚下灌酸是"地形惩罚"，不是"反应"，太脏；
       3. **必定清掉前置状态** —— 和敌人侧同一条规则，避免滚雪球。 */
  private applyPlayerReaction(incoming: ElementType[]): void {
    const existing = activeElements(this.player.statuses);
    if (existing.length === 0) return;
    const reaction = findReaction([...existing, ...incoming]);
    if (!reaction) return;

    for (const c of reaction.clears) this.player.statuses[c] = 0;
    /* 反应伤害按"基础 12 点 × 倍率 × 难度"算，不依赖来袭弹丸的伤害，
       否则一发高伤弹触发反应会直接秒人。 */
    const cfg = DIFFICULTY_CONFIG[this.difficulty];
    const raw = (12 * reaction.damageMult + reaction.bonusDamage * 0.5) * cfg.hazardDamageMult;
    const dmg = Math.max(1, Math.round(raw));
    this.player.hp = Math.max(0, this.player.hp - dmg);

    const cx = this.player.x + this.player.width * 0.5;
    this.addFloatingText(cx, this.player.y - 30, reaction.name, reaction.color, 1.5);
    this.addFloatingText(cx, this.player.y - 14, '-' + dmg, '#ff4d4f', 1.15);
    this.spawnParticles(cx, this.player.y + this.player.height * 0.5, reaction.color, 6);
    if (reaction.shake > 0) this.triggerShake(reaction.shake * 0.6, 2);
    this.sound.playPlayerHurt();
    if (this.player.hp <= 0) this.endRun(false, '元素反应 · ' + reaction.name);
  }

  private damagePlayer(amount: number, source: string, isHazard = false, continuous = false): void {
    if (this.finished) return;
    if (!isHazard && this.player.invulnTimer > 0) return;

    const cfg = DIFFICULTY_CONFIG[this.difficulty];
    const mult = isHazard ? cfg.hazardDamageMult : cfg.enemyDamageMult;
    const scaled = amount * mult;
    const dmg = continuous ? consumeStatusDamage(this.player.statuses, scaled) : Math.max(1, Math.round(scaled));
    if (dmg === 0) return;
    this.player.hp = Math.max(0, this.player.hp - dmg);
    this.hurtFlash = Math.min(1, this.hurtFlash + (isHazard ? 0.42 : 0.85));

    if (!isHazard) {
      this.player.invulnTimer = 0.65;
      this.sound.playPlayerHurt();
      this.triggerShake(0.24, 7);
    } else {
      this.triggerShake(0.1, 3);
    }

    this.addFloatingText(
      this.player.x + this.player.width * 0.5,
      this.player.y - 10,
      `-${dmg} ${source}`,
      '#ff4d4f',
      isHazard ? 1.05 : 1.25
    );

    if (this.player.hp <= 0) {
      this.endRun(false, source);
    }
  }

  /* ── 下行者：结算交易 ────────────────────────────────────────
     'cancel' 只关门，不消耗也不标记 —— 他可以回头再来，
     因为"拿命换情报"这个决定本来就不该被一次误触锁死。 */
  /* ── 验收用最小调试面 ────────────────────────────────────────
     只暴露两个方法，不做通用后门：
       debugFindProp —— 按种类找第一个世界道具（验收脚本据此定位下行者）
       debugTeleport —— 把玩家瞬移到某点并吸附相机
     两者都由 main.tsx 在 ?debug=1 时挂到 window 上，正式入口不挂。 */
  debugFindProp(kind: PropKind): WorldProp | null {
    return this.props.find((p) => p.kind === kind && !p.opened) ?? null;
  }

  /** 验收用：假装本层已读完前 n 份档案，用来验证下行者的三档态度 */
  debugGrantArchives(n: number): void {
    for (const a of archivesForFloor(this.floor).slice(0, n)) this.readArchives.add(a.id);
    this.emitHud();
  }

  /** 验收用：读出当前任务奖励状态（验收脚本据此断言"真的发了"） */
  debugQuestState(): { id: string; cur: number; target: number; claimed: boolean }[] {
    return QUESTS.map((q) => {
      const cur =
        q.id === 'q_dive'
          ? this.questFloor
          : q.id === 'q_archive'
            ? this.questArchive
            : q.id === 'q_reaction'
              ? this.reactionCount
              : this.questContract;
      return { id: q.id, cur, target: q.target, claimed: this.claimedQuests.has(q.id) };
    });
  }

  /** 验收用：把某个模组装到当前武器第一个空槽，并返回真实编译出的元素列表 */
  debugEquipMod(modId: string): string {
    const w = this.weapons[this.activeWeaponIndex];
    const slot = w.slots.findIndex((s) => s === null);
    if (slot < 0) return 'NO_SLOT';
    w.slots[slot] = createModCopy(modId);
    const res = compileSlots(w.def, w.slots);
    return res.spec.elements.join(',');
  }

  /** 验收用：读玩家身上当前的状态剩余时间 */
  debugPlayerStatus(): Record<string, number> {
    const s = this.player.statuses;
    return {
      burning: Math.round(s.burning * 100) / 100,
      wet: Math.round(s.wet * 100) / 100,
      corroded: Math.round(s.corroded * 100) / 100,
      electrified: Math.round(s.electrified * 100) / 100,
      chilled: Math.round(s.chilled * 100) / 100,
      scalded: Math.round(s.scalded * 100) / 100,
    };
  }

  /** 验收用：给玩家挂一个状态（走真实 applyElementStatus 路径） */
  debugApplyElement(el: ElementType): string {
    applyElementStatus(this.player.statuses, el);
    /* 必须刷一次 HUD：否则 React 快照还是旧的，验收会误判成"状态没生效" */
    this.emitHud();
    return JSON.stringify(this.debugPlayerStatus());
  }

  /** 验收用：直接把玩家打死，用来验证结算页与重开流程 */
  debugKillPlayer(): void {
    this.damagePlayer(9999, '验收致死', true);
  }

  /** 验收用：走一次真实的"玩家被元素弹幕命中"路径，返回反应前后的血量 */
  debugHitPlayerWith(elements: string): string {
    const before = Math.round(this.player.hp);
    /* 逗号分隔的字符串 → 元素数组。上一版直接把字符串传进去，
       展开成 ['a','c','i','d'] 这种字符数组，反应永远匹配不到。 */
    const list = elements.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
    this.applyPlayerReaction(list as never);
    this.emitHud();
    return JSON.stringify({ before, after: Math.round(this.player.hp), status: this.debugPlayerStatus() });
  }

  /** 验收用：背包里的模组 id 列表 */
  debugInventoryModIds(): string[] {
    return this.inventoryMods.map((m) => m.id);
  }

  /** 验收用：把某项任务进度直接拉满，用来验证奖励真的会发 */
  debugCompleteQuest(id: string): void {
    if (id === 'q_reaction') this.reactionCount = 5;
    else if (id === 'q_archive') this.questArchive = 18;
    else if (id === 'q_contract') this.questContract = 3;
    else if (id === 'q_dive') this.questFloor = 6;
    this.emitHud();
  }

  /** 验收用：一次性清掉所有敌人，用来验证连杀与清场逻辑 */
  debugKillAll(): number {
    const n = this.enemies.length;
    for (const e of [...this.enemies]) {
      this.damageEnemy(e, 99999, 0, 0, ['fire']);
    }
    return n;
  }

  /** 验收用：列出本层所有敌人的位置与种类 */
  debugEnemyList(): { kind: string; x: number; y: number; hp: number }[] {
    return this.enemies.map((e) => ({ kind: e.def.kind, x: e.x, y: e.y, hp: e.hp }));
  }

  debugHp(): number {
    return this.player.hp;
  }

  debugModCount(): number {
    return this.inventoryMods.length;
  }

  debugTeleport(wx: number, wy: number): void {
    this.player.x = wx;
    this.player.y = wy;
    this.player.vx = 0;
    this.player.vy = 0;
    this.snapCameraToPlayer();
    this.world.dirty = true;
  }

  /* 只有"这层真的存在一条能走的路"时，才把这一项摆出来；
     摆不出来就不提 —— 他不卖自己做不到的事。 */
  private buildPathOffer(prop: WorldProp): Partial<TradeOffer> {
    const preview = this.previewPath(prop);
    if (!preview.pathOk) return {};
    return {
      pathCost: TRADE_PATH_COST,
      canPayPath: this.player.hp > TRADE_PATH_COST,
      pathSteps: preview.pathSteps,
      pathBuildings: preview.pathBuildings,
    };
  }

  /* 报价单：只算不动，绝不能在玩家付钱前改地形。
     找不到可行路线就返回 pathOk:false —— 那种情况下这条路不该出现在菜单上。 */
  private previewPath(prop: WorldProp): { pathSteps?: number; pathBuildings?: number; pathOk?: boolean } {
    const from = this.world.worldToGrid(prop.x, prop.y);
    const plan = this.world.planPaidPath(from.x, from.y);
    if (!plan) return { pathOk: false };
    return {
      pathOk: true,
      pathSteps: plan.steps,
      pathBuildings: plan.buildingsCrossed.length,
    };
  }

  resolveTrade(choice: 'hp' | 'potion' | 'cancel' | 'ask' | 'path'): void {
    const id = this.activeDescenderId;
    const ask = this.pendingAsk;
    this.activeDescenderId = null;
    this.pendingAsk = null;

    /* 白问一次：不消耗资源，但一层只能用一次，也不进货档案柜 */
    if (choice === 'ask') {
      if (!ask) return;
      this.askUsed.add(this.floor);
      this.callbacks.onLore?.(ask);
      this.emitHud();
      return;
    }

    if (choice === 'cancel' || id === null) return;
    const prop = this.props.find((p) => p.id === id);
    if (!prop || prop.opened) return;

    /* 他往下走一步：从他现在站的地方开一条通到井梯的走廊。
       注意——通道不等于通关：传送门仍然要清场才开，
       所以这买的是"少走一趟回头路"，不是"跳过这一层"。 */
    if (choice === 'path') {
      if (this.player.hp <= TRADE_PATH_COST) {
        this.sound.playDeny();
        this.addFloatingText(this.player.x, this.player.y - 14, '血不够付', '#ff4d5a', 1.2);
        this.emitHud();
        return;
      }
      this.player.hp -= TRADE_PATH_COST;
      const from = this.world.worldToGrid(prop.x, prop.y);
      const plan = this.world.carvePaidPath(from.x, from.y);
      if (!plan) {
        /* 找不到路就退钱，不吞玩家的血 */
        this.player.hp += TRADE_PATH_COST;
        this.sound.playDeny();
        this.addFloatingText(prop.x - 12, prop.y - 14, '他摇头：这层他也找不到路', '#ff4d5a', 1.8);
        this.emitHud();
        return;
      }
      prop.opened = true;
      this.sound.playChestOpen();
      this.addFloatingText(prop.x - 12, prop.y - 14, '他指了指方向 · 航线已标出', '#3da5ff', 1.8);
      this.emitHud();
      return;
    }

    if (choice === 'hp') {
      const unreadNow = archivesForFloor(this.floor).filter((a) => !this.readArchives.has(a.id));
      const cost = TRADE_HP_COST[tradeStage(archivesForFloor(this.floor).length - unreadNow.length)];
      if (this.player.hp <= cost) {
        this.sound.playDeny();
        this.addFloatingText(this.player.x, this.player.y - 14, '血不够付', '#ff4d5a', 1.2);
        this.emitHud();
        return;
      }
      this.player.hp -= cost;
      const owned = new Set<string>([
        ...this.inventoryMods.map((m) => m.id),
        ...this.weapons
          .flatMap((w) => w.slots)
          .filter((m): m is WeaponMod => m !== null)
          .map((m) => m.id),
      ]);
      const normal = MODS.filter((m) => !m.id.startsWith('mod_relic_'));
      const unowned = normal.filter((m) => !owned.has(m.id));
      const pool = unowned.length > 0 ? unowned : normal;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!pick) {
        this.player.hp += cost;
        return;
      }
      this.inventoryMods.push(createModCopy(pick.id));
      prop.opened = true;
      this.sound.playChestOpen();
      this.addFloatingText(prop.x - 10, prop.y - 12, '换到 ' + pick.name, pick.color, 1.5);
      this.emitHud();
      return;
    }

    /* 付一个血瓶，换本层还没读到的一份档案 */
    if (this.potions <= 0) {
      this.sound.playDeny();
      this.emitHud();
      return;
    }
    const unread = archivesForFloor(this.floor).filter((a) => !this.readArchives.has(a.id));
    if (unread.length === 0) {
      this.sound.playDeny();
      this.addFloatingText(prop.x - 10, prop.y - 12, '这层已经没有他不知道的了', '#ffb02e', 1.6);
      this.emitHud();
      return;
    }
    this.potions -= 1;
    const frag = unread[0];
    this.readArchives.add(frag.id);
    if (unread.length === 1) prop.opened = true;
    this.sound.playChestOpen();
    this.addFloatingText(prop.x - 10, prop.y - 12, '换到档案 · ' + frag.title, '#ffb02e', 1.5);
    this.callbacks.onLore?.(frag);
    this.emitHud();
  }

  /* ── 提示系统 ────────────────────────────────────────────────
     三类提示共用一条通道：activeTip。同一时刻只显示一条 ——
     叠在一起的提示等于没有提示。

     优先级：TRAP（进层必看）> HINT（第一次遇到）> QUEST（进度变化）。 */
  private showTip(tip: { id: string; kind: 'hint' | 'quest' | 'trap'; title: string; body: string; color: string }): void {
    this.activeTip = tip;
    this.tipTimer = tip.kind === 'trap' ? 5.0 : 4.0;
    this.emitHud();
  }

  /* HINT：同一 key 只弹一次 */
  private hint(key: string): void {
    if (this.shownHints.has(key)) return;
    const tip = HINTS.find((h) => h.key === key);
    if (!tip) return;
    this.shownHints.add(key);
    this.showTip(tip);
  }

  /* 进层提示：先看这层怎么杀你，再看主线进度 */
  private floorTip(floor: number): void {
    const trap = TRAPS.find((t) => t.floors?.includes(floor));
    if (trap) {
      this.showTip(trap);
      return;
    }
    this.showTip({
      id: 'floor_' + floor,
      kind: 'quest',
      title: '第 ' + floor + ' 层',
      body: '清空这一层，井梯会开。',
      color: '#ffb02e',
    });
  }

  /* 每帧推进提示计时；超时就收起 */
  private tickTip(dt: number): void {
    if (!this.activeTip) return;
    this.tipTimer -= dt;
    if (this.tipTimer <= 0) {
      this.activeTip = null;
      this.emitHud();
    }
  }

  /* ── 连杀（combo）：让"连续正确操作"有即时回报 ──────────────
     这不是加伤害，是加【节奏感】：
       · 4 秒内再杀一个 → 连杀数 +1，屏幕边缘亮一档；
       · 每 5 连杀 → 回 1 个血瓶（上限），给"打得顺"的人正反馈；
       · 连杀中断不清零到 0，而是每次减半 —— 手滑一次不至于前功尽弃。

     为什么这条最划算：它不改任何数值平衡，却让"打得流畅"本身变成目标。
     玩家会开始主动规划"下一刀砍谁"，而不是站桩输出。 */
  private comboCount = 0;
  private comboTimer = 0;

  private tickCombo(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        /* 断连：减半而不是清零，手滑的惩罚要轻 */
        if (this.comboCount > 0) {
          this.comboCount = Math.floor(this.comboCount / 2);
          if (this.comboCount === 0) this.emitHud();
        }
      }
    }
  }

  private registerKill(): void {
    this.comboCount++;
    this.comboTimer = 4.0;
    if (this.comboCount > 1) {
      const cx = this.player.x + this.player.width * 0.5;
      this.addFloatingText(cx, this.player.y - 30, this.comboCount + ' 连杀', '#ffd166', 1.1 + this.comboCount * 0.03);
    }
    if (this.comboCount > 0 && this.comboCount % 5 === 0 && this.potions < this.maxPotions) {
      this.potions++;
      this.addFloatingText(
        this.player.x + this.player.width * 0.5,
        this.player.y - 44,
        '连杀奖励 · 血瓶 +1',
        '#7cfc4f',
        1.6
      );
      this.sound.playPickup();
    }
    this.emitHud();
  }

  /* ── 任务奖励发放 ──────────────────────────────────────────
     上一版只显示进度、不发奖励，那是"假任务引导"。
     这一版每条任务的 reward 都真的落到数值上，且【只发一次】：

       q_dive     下潜到第 6 层   → 血瓶上限 +1（最高 4）
       q_archive  集齐 18 份档案  → 全属性小幅强化：血瓶上限 +1
       q_reaction 触发 5 次反应   → 获得「反应催化」模组（若已有则给 1 血瓶）
       q_contract 完成 3 次地标   → 血瓶上限 +1

     发放时机：任何一次 emitHud 之前都会先跑 checkQuestRewards()，
     所以玩家在完成的那一刻就能看到浮动文字，不需要等下个界面。 */
  private checkQuestRewards(): void {
    const cur: Record<string, number> = {
      q_dive: this.questFloor,
      q_archive: this.questArchive,
      q_reaction: this.reactionCount,
      q_contract: this.questContract,
    };
    for (const q of QUESTS) {
      if (this.claimedQuests.has(q.id)) continue;
      if ((cur[q.id] ?? 0) < q.target) continue;
      this.claimedQuests.add(q.id);
      this.grantQuestReward(q.id);
    }
  }

  private grantQuestReward(id: string): void {
    const cx = this.player.x + this.player.width * 0.5;
    const cy = this.player.y - 34;
    if (id === 'q_reaction') {
      /* 给一个"反应催化"模组；已经有就换成血瓶，不重复给同一个模组 */
      const owned = new Set<string>([
        ...this.inventoryMods.map((m) => m.id),
        ...this.weapons
          .flatMap((w) => w.slots)
          .filter((m): m is WeaponMod => m !== null)
          .map((m) => m.id),
      ]);
      if (!owned.has('mod_catalyst')) {
        this.inventoryMods.push(createModCopy('mod_catalyst'));
        this.addFloatingText(cx, cy, '任务完成 · 获得【反应催化】', '#fbbf24', 1.8);
      } else if (this.potions < this.maxPotions) {
        this.potions++;
        this.addFloatingText(cx, cy, '任务完成 · 血瓶 +1', '#7cfc4f', 1.8);
      }
    } else {
      /* 其余三条：血瓶上限 +1（封顶 4），并立即补满 */
      if (this.maxPotions < 4) {
        this.maxPotions++;
        this.potions = this.maxPotions;
        this.addFloatingText(cx, cy, '任务完成 · 血瓶上限 +1', '#7cfc4f', 1.8);
      } else if (this.player.hp < this.player.maxHp) {
        this.player.hp = this.player.maxHp;
        this.addFloatingText(cx, cy, '任务完成 · 生命回满', '#7cfc4f', 1.8);
      }
    }
    this.sound.playLevelClear();
  }

  /* 交互分发：所有判定半径内的目标都先收集成候选，再按「加权距离」取最近的一个执行。
     为什么不用「谁先命中谁 return」的隐式顺序：原来写死的是
     门 → 下行者 → 档案 → 宝箱 → 密室 → 传送门，玩家看不见也猜不到。
     两个交互点相邻时（实测宝箱压井口只有 9~36px），按 E 永远先开箱、井下不去，
     而画面完全看不出「该退开一点」—— 这不是玩家的问题。
     改成最近优先后，站哪边按 E 就作用于哪边，行为可预测。
     权重 = 距离 / 优先级系数；系数保留「通行节点略优先」的手感：
     闸门/井梯/密室门是每层必经的通行节点，和宝箱距离只差 30% 以内时仍让它们胜出。 */
  private tryInteract(): void {
    const pcx = this.player.x + this.player.width * 0.5;
    const pcy = this.player.y + this.player.height * 0.5;

    const PRIORITY = { gate: 1.35, portal: 1.3, vault: 1.3, descender: 1.1, archive: 1.05, chest: 1 };
    type Candidate = { weight: number; run: () => void };
    const candidates: Candidate[] = [];

    /* 闸门 */
    for (let i = 0; i < this.world.gates.length; i++) {
      const g = this.world.gates[i];
      if (g.state === 'open') continue;
      const gx = (g.gx + g.w / 2) * CELL_SIZE;
      const gy = (g.gy + g.h / 2) * CELL_SIZE;
      const dist = Math.hypot(gx - pcx, gy - pcy);
      if (dist > 56) continue;
      candidates.push({
        weight: dist / PRIORITY.gate,
        run: () => {
          if (g.state === 'locked') {
            this.sound.playDeny();
            this.addFloatingText(pcx, this.player.y - 12, '封锁 · 清场后解锁', '#ff4d5a', 1.15);
            this.hint('gate_locked');
            return;
          }
          if (this.world.openGate(i)) {
            this.sound.playChestOpen();
            this.addFloatingText(pcx, this.player.y - 12, '闸门开启', '#7cfc4f', 1.15);
          }
        },
      });
    }

    /* 下行者：地标里唯一会说话的东西。他出价，你决定要不要付。 */
    for (const prop of this.props) {
      if (prop.kind !== 'descender') continue;
      const dist = Math.hypot(prop.x + prop.width * 0.5 - pcx, prop.y + prop.height * 0.5 - pcy);
      if (dist > 56) continue;
      candidates.push({
        weight: dist / PRIORITY.descender,
        run: () => {
          const unread = archivesForFloor(this.floor).filter((a) => !this.readArchives.has(a.id));
          const readCount = archivesForFloor(this.floor).length - unread.length;
          const stage = tradeStage(readCount);
          const hpCost = TRADE_HP_COST[stage];
          const ask =
            stage === 'stranger' || this.askUsed.has(this.floor)
              ? undefined
              : descenderLine(this.floor) ?? undefined;
          this.activeDescenderId = prop.id;
          this.pendingAsk = ask ?? null;
          this.hint('descender_met');
          this.callbacks.onTrade?.({
            floor: this.floor,
            hpCost,
            hp: Math.round(this.player.hp),
            canPayHp: this.player.hp > hpCost,
            canPayPotion: this.potions > 0,
            unreadCount: unread.length,
            stage,
            ask,
            askUsed: this.askUsed.has(this.floor),
            ...(offersPath(stage) && !prop.opened ? this.buildPathOffer(prop) : {}),
          });
        },
      });
    }

    /* 档案 */
    for (const prop of this.props) {
      if (prop.kind !== 'archive' || prop.opened) continue;
      const dist = Math.hypot(prop.x + prop.width * 0.5 - pcx, prop.y + prop.height * 0.5 - pcy);
      if (dist > 48) continue;
      candidates.push({
        weight: dist / PRIORITY.archive,
        run: () => {
          prop.opened = true;
          this.sound.playChestOpen();
          const fragId = archiveProps.get(prop.id);
          const frag = ARCHIVES.find((a) => a.id === fragId);
          if (!frag) return;
          if (!this.readArchives.has(frag.id)) {
            this.readArchives.add(frag.id);
            this.addFloatingText(prop.x, prop.y - 10, '档案 · ' + frag.title, '#ffb02e', 1.2);
            this.hint('archive_found');
            this.questArchive = this.readArchives.size;
            this.callbacks.onLore?.(frag);
            /* 本层档案齐全 → 血瓶上限 +1。这是「读故事」的确定性回报，
               不是随机掉落，所以玩家敢为了它多绕一段路。 */
            const all = archivesForFloor(this.floor);
            if (all.length > 0 && all.every((a) => this.readArchives.has(a.id)) && this.maxPotions < 3) {
              this.maxPotions += 1;
              this.potions = this.maxPotions;
              this.addFloatingText(
                this.player.x,
                this.player.y - 26,
                '本层档案齐全 · 血瓶上限 +1',
                '#7cfc4f',
                1.8
              );
            }
          }
          this.emitHud();
        },
      });
    }

    /* 宝箱 */
    for (const prop of this.props) {
      if (prop.kind !== 'chest' || prop.opened) continue;
      const dist = Math.hypot(prop.x + prop.width * 0.5 - pcx, prop.y + prop.height * 0.5 - pcy);
      if (dist > 44) continue;
      candidates.push({
        weight: dist / PRIORITY.chest,
        run: () => {
          prop.opened = true;
          const ownedIds = new Set<string>([
            ...this.inventoryMods.map((m) => m.id),
            ...this.weapons
              .flatMap((w) => w.slots)
              .filter((m): m is WeaponMod => m !== null)
              .map((m) => m.id),
          ]);
          /* 地标宝箱优先给专属奖励（全局唯一，拿到后从池子里移除） */
          const relicId = relicChests.get(prop.id);
          let randMod = MODS[0];
          if (relicId && !this.claimedRelics.has(relicId)) {
            const relic = MODS.find((m) => m.id === relicId);
            if (relic) {
              randMod = relic;
              this.claimedRelics.add(relicId);
            }
          } else {
            const unowned = MODS.filter((m) => !ownedIds.has(m.id) && !m.id.startsWith('mod_relic_'));
            const pool =
              unowned.length > 0 ? unowned : MODS.filter((m) => !m.id.startsWith('mod_relic_'));
            randMod = pool[Math.floor(Math.random() * pool.length)];
          }
          this.inventoryMods.push(createModCopy(randMod.id));
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 15);
          /* 50% 概率额外补 20 点蓝 —— 宝箱是「可打可不打」的可选目标，
             给它一点「打了不亏」的即时回报，玩家才会绕路。
             用 Math.random 而不是种子随机：这是体验层，不影响可复现性。 */
          const manaBonus = Math.random() < 0.5 ? 20 : 0;
          if (manaBonus > 0) this.player.mana = Math.min(this.player.maxMana, this.player.mana + manaBonus);
          this.sound.playChestOpen();
          this.addFloatingText(
            prop.x,
            prop.y - 10,
            `获得 ${randMod.name} (+15HP${manaBonus ? ' +20MP' : ''})`,
            randMod.color,
            1.1
          );
          this.emitHud();
        },
      });
    }

    /* 遗迹密室门：双向传送（进 / 出子区域） */
    const vaultDoor = this.world.gridToWorldCenter(this.world.vaultEntryCell.x, this.world.vaultEntryCell.y);
    const vaultDist = Math.hypot(vaultDoor.x - pcx, vaultDoor.y - pcy);
    if (vaultDist <= 60) {
      candidates.push({ weight: vaultDist / PRIORITY.vault, run: () => this.toggleVaultRegion() });
    }

    /* 井梯（传送门）：满层 / 子区域里不可用 */
    if (!this.world.isSubRegion && this.portalUnlocked && this.floor < MAX_FLOORS) {
      const portal = this.world.gridToWorldCenter(this.world.portalCell.x, this.world.portalCell.y);
      const dist = Math.hypot(portal.x - pcx, portal.y - pcy);
      if (dist <= 52) {
        candidates.push({
          weight: dist / PRIORITY.portal,
          run: () => {
            this.paused = true;
            const ownedIds = this.weapons.map((w) => w.def.id);
            this.callbacks.onSafeRoom(generateSafeRoomOptions(this.seed, this.floor, ownedIds));
          },
        });
      }
    }

    if (candidates.length === 0) return;
    let best = candidates[0];
    for (const c of candidates) if (c.weight < best.weight) best = c;
    best.run();
  }

  private captureRegionSnapshot(): RegionSnapshot {
    return {
      cells: new Uint8Array(this.world.cells),
      life: new Uint8Array(this.world.life),
      electrified: new Uint8Array(this.world.electrified),
      dirtVariant: new Uint8Array(this.world.dirtVariant),
      activeChunks: new Uint8Array(this.world.activeChunks),
      electrifiedChunks: new Uint8Array(this.world.electrifiedChunks),
      spawnCell: { ...this.world.spawnCell },
      portalCell: { ...this.world.portalCell },
      vaultEntryCell: { ...this.world.vaultEntryCell },
      isSubRegion: this.world.isSubRegion,
      enemies: this.enemies,
      props: this.props,
      healthOrbs: this.healthOrbs,
      portalUnlocked: this.portalUnlocked,
      returnX: this.player.x,
      returnY: this.player.y,
    };
  }

  private restoreRegionSnapshot(snap: RegionSnapshot): void {
    this.world.cells.set(snap.cells);
    this.world.life.set(snap.life);
    this.world.electrified.set(snap.electrified);
    this.world.dirtVariant.set(snap.dirtVariant);
    this.world.activeChunks.set(snap.activeChunks);
    this.world.electrifiedChunks.set(snap.electrifiedChunks);
    this.world.spawnCell = { ...snap.spawnCell };
    this.world.portalCell = { ...snap.portalCell };
    this.world.vaultEntryCell = { ...snap.vaultEntryCell };
    this.world.isSubRegion = snap.isSubRegion;
    this.world.dirty = true;

    this.enemies = snap.enemies;
    this.props = snap.props;
    this.healthOrbs = snap.healthOrbs;
    this.portalUnlocked = snap.portalUnlocked;
    this.projectiles = [];
    this.beams = [];
    this.particles = [];
    this.player.x = snap.returnX;
    this.player.y = snap.returnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.snapCameraToPlayer();
  }

  toggleVaultRegion(): boolean {
    // TRANSITION_LOCK: ignore duplicate triggers during transition or cooldown
    if (this.isTransitioning || this.transitionCooldown > 0) return false;
    this.isTransitioning = true;
    this.transitionCooldown = 0.45;
    const prevX = this.player.x;
    const prevY = this.player.y;

    try {
      if (!this.world.isSubRegion) {
        // IN_SURFACE -> IN_TARGET (Ruin Vault)
        this.stashedMainRegion = this.captureRegionSnapshot();
        if (this.stashedVaultRegion) {
          this.restoreRegionSnapshot(this.stashedVaultRegion);
        } else {
          this.world.generateVaultSubRegion(this.seed, this.floor);
          const spawn = this.world.gridToWorldCenter(this.world.spawnCell.x, this.world.spawnCell.y);
          this.player.x = spawn.x - this.player.width * 0.5;
          this.player.y = spawn.y - this.player.height * 0.5;
          this.player.vx = 0;
          this.player.vy = 0;
          this.projectiles = [];
          this.beams = [];
          this.particles = [];
          this.healthOrbs = [];
          /* 密室守卫：按层数选怪，而不是写死"一个炮台 + 一个飞虫"。
             旧代码的毛病：第 1 层的密室里也有炮台，而炮台自己声明 minDepth 3，
             等于同一份规则表在两处互相打脸。
             现在按"梯子"选：
               - 候选按 minDepth 升序排好（slime 1 → wasp/jumper 2 → turret 3 → sentinel 4）；
               - 每层取「已开放的最后两个」，所以浅层是近战、深层才上炮台/哨兵；
               - HP 交给 createEnemyEntity(this.floor) 统一按层深缩放，和主区域一致。 */
          const vaultGuardLadder: EnemyKind[] = ['slime', 'wasp', 'jumper', 'turret', 'sentinel'];
          const vaultGuardPool = vaultGuardLadder.filter((k) => {
            const def = ENEMIES[k];
            return def && this.floor >= def.minDepth && this.floor <= def.maxDepth;
          });
          const guardKinds = vaultGuardPool.slice(-2);
          if (guardKinds.length === 0) guardKinds.push('slime');
          this.enemies = [];
          const guardSpots = [
            { x: 280 * CELL_SIZE, y: 224 * CELL_SIZE },
            { x: 256 * CELL_SIZE, y: 168 * CELL_SIZE },
          ];
          for (let gi = 0; gi < guardSpots.length; gi++) {
            /* guardKinds 已在上面保证非空，取模不需要再兜底 */
            const kind: EnemyKind = guardKinds[gi % guardKinds.length];
            this.enemies.push(
              createEnemyEntity(this.nextId++, kind, guardSpots[gi].x, guardSpots[gi].y, this.floor)
            );
          }
          this.props = [
            { id: this.nextId++, kind: 'chest', x: 326 * CELL_SIZE, y: 228 * CELL_SIZE, width: 22, height: 16, hp: 9999, opened: false },
            { id: this.nextId++, kind: 'chest', x: 252 * CELL_SIZE, y: 162 * CELL_SIZE, width: 22, height: 16, hp: 9999, opened: false },
            { id: this.nextId++, kind: 'oil_barrel', x: 270 * CELL_SIZE, y: 224 * CELL_SIZE, width: 18, height: 20, hp: 10, opened: false },
            { id: this.nextId++, kind: 'water_sac', x: 240 * CELL_SIZE, y: 192 * CELL_SIZE, width: 18, height: 20, hp: 10, opened: false },
          ];
          this.snapCameraToPlayer();
        }
        this.sound.playPortal();
        this.addFloatingText(this.player.x, this.player.y - 20, '进入地下遗迹密室', '#fde68a', 1.2);
      } else if (this.stashedMainRegion) {
        // IN_TARGET -> IN_SURFACE (Return to main region)
        this.stashedVaultRegion = this.captureRegionSnapshot();
        this.restoreRegionSnapshot(this.stashedMainRegion);
        this.sound.playPortal();
        this.addFloatingText(this.player.x, this.player.y - 20, '返回主区域', '#38bdf8', 1.2);
      }
      this.emitHud();
      return true;
    } catch {
      // ERR_ENTRY_TRANSITION safe rollback
      this.player.x = prevX;
      this.player.y = prevY;
      this.addFloatingText(prevX, prevY - 16, '区域切换失败，已回退', '#ef4444', 1.1);
      return false;
    } finally {
      this.isTransitioning = false;
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 30,
        color,
        size: 1.5 + Math.random() * 1.5,
        life: 0.25 + Math.random() * 0.22,
        maxLife: 0.45,
        gravity: 280,
      });
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -32,
      text,
      color,
      life: 0.75,
      maxLife: 0.75,
      scale,
    });
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  /* 死因规范化：玩家看到的应该是"发生了什么"，不是内部变量名。
     典型脏数据：
       '验收致死'（调试接口）      → '作业事故'
       '敌方弹幕'  → 保留（这是真实死因，能读）
       过长的组合串              → 截断
     只做最小改写，不编造。 */
  private tidyCause(raw: string): string {
    if (!raw || raw.trim().length === 0) return '原因不明';
    // 调试口子留下的字符串，不能出现在结算页
    if (raw.includes('验收')) return '作业事故（调试终止）';
    // 极端情况：元素名拼接过长
    if (raw.length > 24) return raw.slice(0, 23) + '…';
    return raw;
  }

  private endRun(victory: boolean, causeOfDeath: string): void {
    this.finished = true;
    this.paused = true;
    this.resetInputs();
    const equippedMods = this.weapons
      .flatMap((w) => w.slots)
      .filter((m): m is WeaponMod => m !== null)
      .map((m) => ({ id: m.id, name: m.name, color: m.color, shortLabel: m.shortLabel }));

    this.callbacks.onGameOver({
      floor: this.floor,
      maxFloors: MAX_FLOORS,
      kills: this.kills,
      maxSingleDamage: this.maxSingleDamage,
      shotsFired: this.shotsFired,
      equippedMods,
      causeOfDeath: victory ? causeOfDeath : this.tidyCause(causeOfDeath),
      elapsedSeconds: this.elapsedSeconds,
      victory,
      seed: this.seed,
    });
  }

  private buildRenderState(): RenderState {
    const ox = this.player.x + this.player.width * 0.5;
    const oy = this.player.y + this.player.height * 0.45;
    const shake =
      this.shakeTimer > 0
        ? {
            x: (Math.random() - 0.5) * 2 * this.shakeIntensity,
            y: (Math.random() - 0.5) * 2 * this.shakeIntensity,
          }
        : { x: 0, y: 0 };

    return {
      world: this.world,
      player: {
        ...this.player,
        aimAngle: Math.atan2(this.aimY - oy, this.aimX - ox),
        weaponColor: this.weapons[this.activeWeaponIndex]?.def.color ?? '#94a3b8',
        weaponId: this.weapons[this.activeWeaponIndex]?.def.id ?? 'pistol',
      },
      enemies: this.enemies.map((e) => ({
        id: e.id,
        def: e.def,
        x: e.x,
        y: e.y,
        hp: e.hp,
        maxHp: e.maxHp,
        phase: e.phase,
        hitFlash: e.hitFlash,
        statuses: e.statuses,
        shieldHp: e.shieldHp,
        buried: e.buried,
      })),
      props: this.props,
      healthOrbs: this.healthOrbs,
      projectiles: this.projectiles.map((pr) => ({
        x: pr.x,
        y: pr.y,
        vx: pr.vx,
        vy: pr.vy,
        fromEnemy: pr.fromEnemy,
        elements: pr.spec.elements,
        radius: pr.spec.radius,
        color: pr.color,
      })),
      beams: this.beams,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      portalUnlocked: this.portalUnlocked,
      aimX: this.aimX,
      aimY: this.aimY,
      camera: { x: Math.round(this.camX), y: Math.round(this.camY) },
      shakeOffset: shake,
      hurtFlash: this.hurtFlash,
      time: this.time,
    };
  }

  emitHud(): void {
    /* 每次刷 HUD 前结算一次任务奖励：达成即发，且只发一次。
       这里必须先检查再取快照，否则玩家会看到"进度满了但没奖励"。 */
    this.checkQuestRewards();
    const boss = this.enemies.find((e) => e.def.isBoss);
    this.callbacks.onHudUpdate({
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      mana: Math.floor(this.player.mana),
      maxMana: this.player.maxMana,
      jetpack: Math.round(this.player.jetpack),
      maxJetpack: this.player.maxJetpack,
      floor: this.floor,
      maxFloors: MAX_FLOORS,
      enemiesAlive: this.enemies.length,
      bossHp: boss ? Math.max(0, Math.ceil(boss.hp)) : null,
      bossMaxHp: boss ? boss.maxHp : null,
      bossPhase: boss ? boss.phase : 1,
      bossName: boss ? boss.def.name : null,
      activeWeaponIndex: this.activeWeaponIndex,
      weapons: this.weapons.map((w) => ({ def: w.def, slots: [...w.slots] })),
      inventoryMods: [...this.inventoryMods],
      statuses: {
        burning: this.player.statuses.burning > 0,
        electrified: this.player.statuses.electrified > 0,
        corroded: this.player.statuses.corroded > 0,
        wet: this.player.statuses.wet > 0,
        chilled: this.player.statuses.chilled > 0,
        scalded: this.player.statuses.scalded > 0,
      },
      manaWarningTimer: this.manaWarningTimer,
      switchHint: this.switchHint,
      newbieJetpackActive: this.newbieJetpackActive,
      seed: this.seed,
      portalUnlocked: this.portalUnlocked,
      difficulty: this.difficulty,
      hurtFlash: this.hurtFlash,
      potions: this.potions,
      maxPotions: this.maxPotions,
      archives: {
        found: archivesForFloor(this.floor).filter((a) => this.readArchives.has(a.id)).length,
        total: archivesForFloor(this.floor).length,
      },
      readArchives: [...this.readArchives],
      tip: this.activeTip,
      questProgress: QUESTS.map((q) => {
        const cur =
          q.id === 'q_dive'
            ? this.questFloor
            : q.id === 'q_archive'
              ? this.questArchive
              : q.id === 'q_reaction'
                ? this.reactionCount
                : this.questContract;
        return {
          id: q.id,
          title: q.title,
          cur: Math.min(cur, q.target),
          target: q.target,
          done: cur >= q.target,
          claimed: this.claimedQuests.has(q.id),
        };
      }),
      reactionCount: this.reactionCount,
      combo: this.comboCount,
      comboTimer: this.comboTimer,
      regionId: this.world.isSubRegion
        ? `floor_${this.floor}_vault`
        : `floor_${this.floor}_main`,
      regionName: this.world.isSubRegion
        ? '地下遗迹密室'
        : FLOOR_BIOMES[this.floor]?.name ?? `第${this.floor}层`,
      tutorial: { ...this.tutorial },
    });
  }
}
