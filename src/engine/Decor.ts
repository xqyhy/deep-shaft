/* ===========================================================================
   装饰层 · DECOR
   ---------------------------------------------------------------------------
   参考 Noita 的 PixelScene 分层：建筑的"碰撞轮廓"和"细节"是两套东西。
   Noita 用一张 background PNG 承载细节（柱、藤、草丛、砖纹），不参与碰撞；
   我们用字符矩阵承载，理由：

     1. 和 modules.ts / buildings.ts 同一套词汇，零资源体积；
     2. 每格在**渲染时**才用 isSolid() 判定，地形被打穿后装饰自动让位 ——
        Noita 的静态 background 层做不到这一点；
     3. 1 字符 = 1 格 = 4px，跟现有网格系统严丝合缝。

   不变量（Decor.test.ts 守着）：
     · 装饰的每一格在生成时必须是 EMPTY —— 装饰只活在空腔里，不进实体，
       这样它永远挡不住碰撞，也不会被"墙里冒出来的藤"这种 bug 破坏。

   字符含义：
     # 深影   = 石   b 木/褐   r 锈红   g 苔绿   y 黄铜
     c 冷青   v 紫   w 亮金属   f 灯光   i 离子   l 酸绿   d 暗铁
     . 空（跳过该格）
   =========================================================================== */

export type DecorKind =
  /* 墙面 / 顶面 */
  | 'ivy'
  | 'banner'
  | 'chain'
  | 'lamp'
  | 'sconce'
  /* 地面 */
  | 'rubble'
  | 'brick_scar'
  | 'grate'
  | 'tally'
  /* 机械（第 5 层为主） */
  | 'pipe'
  | 'cable'
  | 'valve'
  | 'wheel'
  | 'gear'
  /* 环境叙事 */
  | 'crystal_shard'
  | 'root'
  | 'bone'
  | 'graffiti'
  /* 下行者挖出来的通道两旁的路灯：冷蓝，是本层唯一的"人造痕迹" */
  | 'path_lamp';

export interface DecorSprite {
  /* 锚点：左上角格坐标 */
  gx: number;
  gy: number;
  kind: DecorKind;
  /* back = 暗（0.78 alpha，贴墙）；front = 亮（1.0，受建筑灯光影响） */
  layer: 'back' | 'front';
  /* 0..1：该层环境色渗入的权重，由 FLOOR_STYLE 决定 */
  tint: number;
  buildingId?: string;
}

export const DECOR_PALETTE: Record<string, string> = {
  '#': '#1b222b', // 深影：勾边，不抢视线
  '=': '#4a5764', // 石
  b: '#6b4a30', // 木 / 褐
  r: '#7d3a34', // 锈红
  g: '#3f6b4a', // 苔绿
  y: '#8a7238', // 黄铜
  c: '#3d6b78', // 冷青
  v: '#54416f', // 紫
  w: '#8f9aa6', // 亮金属
  f: '#ffb02e', // 灯光（amber，与 --pit-amber 同源）
  i: '#3da5ff', // 离子（--pit-ion）
  l: '#7cfc4f', // 酸绿（--pit-lime）
  d: '#39424d', // 暗铁
};

/* 每个装饰的字符矩阵。所有行必须等长（Decor.test.ts 第 5 条断言）。 */
export const DECOR_SPRITES: Record<DecorKind, string[]> = {
  /* 垂藤：一条竖茎，叶片左右交替 */
  ivy: ['.#..', '.#.g', 'g#..', '.#.g', '.#g.', '.g#.'],

  /* 挂旗：黄铜杆 + 褪色布 + 破损下摆 */
  banner: ['yyy', 'rrr', 'r#r', 'rrr', 'rrr', '.r.'],

  /* 吊链：从顶板垂下 */
  chain: ['w.w', '.w.', 'w.w', '.w.', 'w.w'],

  /* 悬挂矿灯：外框 + 灯芯 */
  lamp: ['.w.', 'wfw', 'wfw', '.f.'],

  /* 壁灯托架 */
  sconce: ['.y.', 'yyy', '.f.', '.f.'],

  /* 碎石堆 */
  rubble: ['..=.', '.=.=', '===='],

  /* 缺砖 / 裂缝：墙面的"伤" */
  brick_scar: ['####', '#..#', '.#.#'],

  /* 铁栅：地面或机房的格栅 */
  grate: ['w.w.', 'wwww', 'w.w.', 'wwww'],

  /* 刻痕计数：有人在这里等过 */
  tally: ['w.w.w', 'w.w.w', 'w.w.w', 'w.w.w'],

  /* 竖管 + 两道法兰 */
  pipe: ['.w.', 'www', '.w.', '.w.', 'www', '.w.'],

  /* 垂缆：中间下沉 */
  cable: ['w...w', '.w.w.', '..w..', '.....'],

  /* 阀轮：中间是轮毂 */
  valve: ['..y..', '.yyy.', 'yywyy', '.yyy.', '..y..'],

  /* 手轮 / 皮带轮 */
  wheel: ['.wyw.', 'w...w', 'y.w.y', 'w...w', '.wyw.'],

  /* 齿轮组 */
  gear: ['.w.w.', 'wwwww', '.w.w.', 'wwwww', '.w.w.'],

  /* 晶簇：锥形，内芯偏亮 */
  crystal_shard: ['.c.', 'cic', 'cic', '.c.', '.c.'],

  /* 根系：从顶板钻下来的三条根 */
  root: ['b.b.b', '.b.b.', '.b.b.', '..b..', '..b..'],

  /* 遗骸：一排肋骨 + 脊椎 */
  bone: ['.=.=.', '..=..', '.=.=.'],

  /* 刮痕涂鸦：三道交叉，像记号 */
  graffiti: ['r.r.r', '.rrr.', '..r..', '..r..'],

  /* 冷蓝路灯：一根短杆 + 两格灯芯，挂在买来的通道壁上 */
  path_lamp: ['.i.', 'iii', '.i.', '.i.'],
};

export const DECOR_KINDS = Object.keys(DECOR_SPRITES) as DecorKind[];

/* 会发光的装饰。Renderer 收集后画径向光晕（上限 12 个/帧）。 */
export const LIGHT_DECOR: ReadonlySet<DecorKind> = new Set<DecorKind>([
  'lamp',
  'sconce',
  'crystal_shard',
  'path_lamp',
]);

/* 按"位置带"分类的候选种类 —— 顶面挂东西、墙面贴东西、地面堆东西。
   分类依据是装饰的重心：重心在上的挂顶，在下/中的落地或贴墙。 */
export const DECOR_BANDS: {
  ceiling: DecorKind[];
  wall: DecorKind[];
  floor: DecorKind[];
} = {
  ceiling: ['chain', 'lamp', 'root', 'cable', 'pipe', 'banner'],
  wall: ['ivy', 'banner', 'pipe', 'sconce', 'brick_scar', 'graffiti', 'valve', 'wheel', 'gear'],
  floor: ['rubble', 'grate', 'tally', 'bone', 'crystal_shard', 'brick_scar'],
};

export interface DecorProfile {
  kinds: DecorKind[];
  /* 每个"内表面"格被选中的概率基数；实际还要乘每建筑的配额 */
  density: number;
  /* 每栋建筑的上限，防止把墙糊满 */
  maxPerBuilding: number;
  tint: number;
}

export const DEFAULT_DECOR_PROFILE: DecorProfile = {
  kinds: DECOR_KINDS,
  density: 0.34,
  maxPerBuilding: 26,
  tint: 0.5,
};

export function decorSize(kind: DecorKind): { w: number; h: number } {
  const rows = DECOR_SPRITES[kind];
  let w = 0;
  for (const row of rows) w = Math.max(w, row.length);
  return { w, h: rows.length };
}

export function decorCharAt(kind: DecorKind, r: number, c: number): string | null {
  const rows = DECOR_SPRITES[kind];
  if (r < 0 || r >= rows.length) return null;
  const ch = rows[r][c];
  if (ch === undefined || ch === '.' || ch === ' ') return null;
  return ch;
}
