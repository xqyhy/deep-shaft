import type { ArchiveFragment } from '../data/story';

export const CELL_SIZE = 4;
export const CELL_SCALE = 8 / CELL_SIZE; // 2x finer grid than baseline 8px
export const GRID_WIDTH = 1024;
export const GRID_HEIGHT = 640;
export const WORLD_WIDTH = GRID_WIDTH * CELL_SIZE; // 4096
export const WORLD_HEIGHT = GRID_HEIGHT * CELL_SIZE; // 2560
export const VIEWPORT_WIDTH = 1280;
export const VIEWPORT_HEIGHT = 800;
/* 世界镜头倍率：画布保持 1280×800（配 HiDPI 清晰渲染 UI/文字/雷达），
   游戏世界按 1.5× 拉近视角呈现（可见 853×533 世界像素，2px 精雕像素 = 精确 3px）。 */
export const WORLD_ZOOM = 1.5;
export const WORLD_VIEW_WIDTH = VIEWPORT_WIDTH / WORLD_ZOOM;
export const WORLD_VIEW_HEIGHT = VIEWPORT_HEIGHT / WORLD_ZOOM;
/* 地图/关卡配置：楼层数的唯一来源。
   之前 MAX_FLOORS 是散落的魔法数字 6，改层数要同时动 UI、生成、结算三处。
   现在只改这里。（任务清单里写的是"默认 5"，本作实际是 6 层，保持 6。） */
export const MAP_CONFIG = {
  layerCount: 6,
} as const;

export const MAX_FLOORS = MAP_CONFIG.layerCount;

export const FLOOR_BIOMES: Record<
  number,
  { name: string; twist: string; color: string; gravity: number; pool: Material[] }
> = {
  1: { name: '渗水油矿', twist: '油火连爆 · 水体导电', color: '#fbbf24', gravity: 1, pool: [3, 4] },
  2: { name: '腐蚀毒沼', twist: '低重力遗迹 · 强酸融地', color: '#4ade80', gravity: 0.8, pool: [3, 6] },
  3: { name: '熔岩地心', twist: '火山余烬 · 浇冷熔岩核心', color: '#f87171', gravity: 1, pool: [3, 4] },
  4: { name: '水晶穹顶', twist: '全域导电 · 矿晶喷发', color: '#67e8f9', gravity: 1, pool: [3, 3, 4] },
  5: { name: '机械废都', twist: '酸融合金 · 哨兵护盾', color: '#fbbf24', gravity: 1.15, pool: [6, 3] },
  6: { name: '深渊核心', twist: '五元素同场 · 深渊之眼', color: '#c084fc', gravity: 1, pool: [3, 4, 6] },
};

export const enum Material {
  EMPTY = 0,
  DIRT = 1,
  BEDROCK = 2,
  WATER = 3,
  OIL = 4,
  FIRE = 5,
  ACID = 6,
  STEAM = 7,
  BRICK = 8,
  WOOD = 9,
  RUIN_STONE = 10,
}

export function isSolidMaterial(mat: Material): boolean {
  return (
    mat === Material.DIRT ||
    mat === Material.BEDROCK ||
    mat === Material.BRICK ||
    mat === Material.WOOD ||
    mat === Material.RUIN_STONE
  );
}

export function isDestructibleMaterial(mat: Material): boolean {
  return (
    mat === Material.DIRT ||
    mat === Material.BRICK ||
    mat === Material.WOOD ||
    mat === Material.RUIN_STONE
  );
}

export type ModType = 'element' | 'modifier' | 'trigger';

/* 七元素。
   前五种是 v1 就有的材料级元素（对应 Material 枚举）；
   后两种 v26 新增，是【状态级】元素 —— 它们没有对应的地形材料，
   只以角色身上的状态存在，用来把反应网从"5 元素 8 条"扩到"7 元素 17 条"。

   为什么选冰与蒸汽：
     · 冰给玩家一个【减速】手段 —— 原来只有电有减速，而电需要水配合；
     · 蒸汽是水与火的产物，把它做成独立元素后，
       "水→蒸汽→再反应"就成了一条可持续的链，而不是一次性消耗。 */
export type ElementType = 'fire' | 'water' | 'oil' | 'acid' | 'electric' | 'ice' | 'steam';

export interface WeaponMod {
  id: string;
  name: string;
  shortLabel: string;
  type: ModType;
  manaCost: number;
  color: string;
  description: string;
  element?: ElementType;
  /* 双元素弹头：一发同时带两种元素，用于自己凑出元素反应 */
  extraElement?: ElementType;
  modifier?: {
    extraCount?: number;
    bounces?: number;
    radiusScale?: number;
    spreadAdd?: number;
    /* 元素反应伤害额外倍率（只有"反应催化"用它） */
    reactionBonus?: number;
  };
}

export interface BulletSpec {
  elements: ElementType[];
  count: number;
  bounces: number;
  radius: number;
  spread: number;
  onHitPayload?: BulletSpec;
  /* 元素反应伤害的额外倍率（"反应催化"叠出来的），缺省 1 */
  reactionBonus?: number;
}

export interface CompileResult {
  spec: BulletSpec;
  totalManaCost: number;
  maxDepth: number;
  depthExceeded: boolean;
}

export interface WeaponDef {
  id: string;
  name: string;
  slotCount: number;
  baseManaCost: number;
  fireRate: number; // shots/s
  baseSpread: number; // degrees
  baseDamage: number;
  basePellets: number;
  projectileSpeed: number;
  destroyRadius: number;
  knockback: number;
  isRay?: boolean;
  innateElectric?: boolean;
  color: string;
  description: string;
}

export interface WeaponInstance {
  def: WeaponDef;
  slots: (WeaponMod | null)[];
}

export type EnemyKind =
  | 'slime'
  | 'turret'
  | 'wasp'
  | 'burrower'
  | 'bomber'
  | 'jumper'
  | 'sentinel'
  | 'boss'
  | 'abyss';

/* 抗性表：<1 减伤，>1 增伤。缺省按 1 处理。
   这张表的意义是让"换弹匣"变成必须动作，而不是随便挑一把。 */
export type ResistTable = Partial<Record<ElementType, number>>;

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  width: number;
  height: number;
  speed: number;
  damage: number;
  color: string;
  accentColor: string;
  isBoss?: boolean;
  resist?: ResistTable;
  /* 护盾：必须先用这些元素打破，否则普通伤害只吃 shieldResist 比例 */
  shield?: { hp: number; breakBy: ElementType[] };
  /* 敌人弹幕带的元素 —— 相当于给敌人"配了一把带模组的枪" */
  shotElements?: ElementType[];
  /* 敌人武器模组：决定弹速、连发数、散射、是否有溅射。
     这是"按类型分配带有模组的武器"的落点 —— 不同兵种拿的不是同一把枪。 */
  weaponMods?: EnemyWeaponMod[];

  /* ── 以下四项用于"按层深调节强度与出没范围" ──────────────────
     目的：同一批敌人不再从第 1 层一路陪到第 6 层还长得一样。
       formTags  体型/行为标签（给分组规则用）
       minDepth  最早出现的层（含）
       maxDepth  最晚出现的层（含）
       depthScaleA/B  HP 随层深的缩放：hp = base * (1 + A * (depth-1)) 之后再夹 B
                      A ≈ 0.18 → 每下一层 +18%；B 是上限倍率，防止 BOSS 化 */
  formTags: EnemyFormTag[];
  minDepth: number;
  maxDepth: number;
  depthScaleA: number;
  depthScaleB: number;
}

/* 敌人体型/行为标签。用于"按形状分组"的规则：
   例如某类地形只刷飞行体，或某层禁刷机械体。 */
export type EnemyFormTag =
  | 'organic'
  | 'mechanical'
  | 'flying'
  | 'ground'
  | 'burrow'
  | 'explosive'
  | 'ranged'
  | 'elite'
  | 'boss';

/* 敌人武器模组（比玩家模组简单：只有影响弹道与节奏的几个维度） */
export interface EnemyWeaponMod {
  id: string;
  label: string;
  /* 弹速倍率（1 = 基础） */
  speedMult: number;
  /* 单次齐射的弹丸数 */
  pellets: number;
  /* 散射角（弧度） */
  spread: number;
  /* 开火间隔倍率（<1 更快） */
  cooldownMult: number;
  /* 命中是否留下元素残留半径（0 = 不留） */
  splashRadius: number;
  color: string;
}

export interface StatusEffects {
  burning: number; // remaining seconds
  burningTick: number;
  damageRemainder: number;
  electrified: number; // remaining seconds
  corroded: number; // remaining seconds
  corrodedTick: number;
  wet: number; // remaining seconds
  /* v26 新增：冰缓与烫伤。两者都只由状态级元素施加，没有地形对应。 */
  chilled: number; // remaining seconds
  scalded: number; // remaining seconds
  scaldedTick: number;
}

export const DEBUFF_CONFIG = {
  burning: { duration: 3.0, tickInterval: 0.5, damagePerTick: 5 },
  electrified: { duration: 0.5, damagePerFrame: 2, speedMultiplier: 0.4 },
  corroded: { duration: 2.0, tickInterval: 0.5, damagePerTick: 8 },
  wet: { duration: 2.0, electricMultiplier: 2.0 },
  /* 冰缓：减速但【不掉血】—— 它不是伤害，是控制。
     和电的区别：电要水配合才有减速且会掉血，冰自己就能减速。 */
  chilled: { duration: 2.5, speedMultiplier: 0.5 },
  /* 烫伤：持续小伤害，但【不减速】—— 蒸汽的定位是消耗，不是控制。 */
  scalded: { duration: 2.0, tickInterval: 0.5, damagePerTick: 6 },
} as const;

export const BOSS_PHASE_CONFIG = {
  phase2HpThreshold: 300,
  phase1FlameInterval: 3.0,
  phase1SummonInterval: 8.0,
  phase1SummonCount: 1,
  phase2FlameInterval: 1.5,
  phase2SummonInterval: 5.0,
  phase2SummonCount: 2,
  phase2SpeedMultiplier: 1.5,
  phase2WaterSteamRadius: 3,
} as const;

export type PropKind =
  | 'oil_barrel'
  | 'water_sac'
  | 'acid_tank'
  | 'chest'
  /* 元素矿晶：炸开后一次性灌入大范围元素，是"主动改造地形"的开关 */
  | 'geode_ion'
  | 'geode_acid'
  /* 档案：前一轮下潜者留下的记录（见 data/story.ts） */
  | 'archive'
  /* 下行者：沈既明的影子，在地标里提出交易 */
  | 'descender';

export interface WorldProp {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  opened?: boolean;
  /* 宝箱外观风格：浅层是残破木箱，深层是华丽金属箱。
     只影响渲染与开箱音效，不影响掉落逻辑。 */
  chestStyle?: 'ruined' | 'ornate';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface BeamEffect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface HealthOrb {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heal: number;
  life: number;
}

export interface RunStats {
  floor: number;
  maxFloors: number;
  kills: number;
  maxSingleDamage: number;
  shotsFired: number;
  equippedMods: { id: string; name: string; color: string; shortLabel: string }[];
  causeOfDeath: string;
  elapsedSeconds: number;
  victory: boolean;
  seed: number;
}

/* 下行者的交易报价。引擎只负责算"能不能付"，怎么呈现交给 UI。 */
export interface TradeOffer {
  floor: number;
  /* 付 30 点生命换一件模组 */
  hpCost: number;
  /* 当前血量：让 UI 能写"付完剩多少"，而不是含糊的"付得起" */
  hp: number;
  canPayHp: boolean;
  /* 付 1 个血瓶换一份没读过的档案 */
  canPayPotion: boolean;
  unreadCount: number;
  /* 他对你的态度：由本层已读档案数决定 */
  stage: 'stranger' | 'known' | 'seventh';
  /* 读过 2 份之后，他才肯免费回答一次 */
  ask?: ArchiveFragment;
  /* 免费回答是否已经用掉 */
  askUsed: boolean;
  /* 读满 3 份后才出现：付血换一条通往井梯的临时通道 */
  pathCost?: number;
  canPayPath?: boolean;
  /* 报价单：走廊多长、会穿过几处建筑 —— 玩家该在付钱前看到这两个数 */
  pathSteps?: number;
  pathBuildings?: number;
}

export interface SafeRoomOption {
  id: string;
  /* mana = 「蓝量强化水晶」：安全屋的第四选项，只加蓝上限，不占武器/模组位 */
  kind: 'mod' | 'weapon' | 'mana';
  title: string;
  subtitle: string;
  color: string;
  mod?: WeaponMod;
  weapon?: WeaponDef;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  jetpack: number;
  maxJetpack: number;
  floor: number;
  maxFloors: number;
  enemiesAlive: number;
  bossHp: number | null;
  bossMaxHp: number | null;
  bossPhase: 1 | 2;
  bossName: string | null;
  activeWeaponIndex: 0 | 1;
  weapons: WeaponInstance[];
  inventoryMods: WeaponMod[];
  statuses: {
    burning: boolean;
    electrified: boolean;
    corroded: boolean;
    wet: boolean;
    chilled: boolean;
    scalded: boolean;
  };
  manaWarningTimer: number;
  switchHint: boolean;
  newbieJetpackActive: boolean;
  seed: number;
  portalUnlocked: boolean;
  difficulty: Difficulty;
  hurtFlash: number;
  potions: number;
  maxPotions: number;
  regionId: string;
  regionName: string;
  /* 本层档案进度：故事驱动用 */
  archives: { found: number; total: number };
  /* 本次下潜已读的档案 id（档案柜据此判断是否解锁） */
  readArchives: string[];
  /* 当前应该显示的提示（null = 不显示）。由引擎按触发条件算好，UI 只负责画。 */
  tip: { id: string; kind: 'hint' | 'quest' | 'trap'; title: string; body: string; color: string } | null;
  /* 任务进度：id → 当前计数。claimed = 奖励已发放（不可重复领） */
  questProgress: { id: string; title: string; cur: number; target: number; done: boolean; claimed: boolean }[];
  /* 已触发的元素反应次数（任务 q_reaction 用） */
  reactionCount: number;
  /* 连杀数与剩余窗口（秒），用于屏幕边缘的节奏反馈 */
  combo: number;
  comboTimer: number;
  tutorial: {
    moved: boolean;
    jetpacked: boolean;
    shot: boolean;
    openedWorkbench: boolean;
  };
}

export type GameScreen = 'title' | 'playing' | 'gameover';

export type Difficulty = 'casual' | 'normal' | 'hard';

export const DIFFICULTY_CONFIG: Record<
  Difficulty,
  {
    label: string;
    description: string;
    enemyDamageMult: number;
    hazardDamageMult: number;
  }
> = {
  casual: {
    label: '休闲',
    description: '环境/自伤 35%，敌人伤害 65%，适合爽快体验元素连招',
    enemyDamageMult: 0.65,
    hazardDamageMult: 0.35,
  },
  normal: {
    label: '标准',
    description: '环境/自伤 65%，敌人伤害 100%，平衡的肉鸽体验',
    enemyDamageMult: 1.0,
    hazardDamageMult: 0.65,
  },
  hard: {
    label: '硬核',
    description: '环境/自伤 100%，敌人伤害 135%，经典高危 Noita 体验',
    enemyDamageMult: 1.35,
    hazardDamageMult: 1.0,
  },
};
