import { Material } from '../engine/types';

/* ===========================================================================
   结构模块库
   ---------------------------------------------------------------------------
   按《地下建筑制作知识块》第 4 步「模块拆件」做的零件表。
     性格：地下人工设施，天然岩体 60% / 人工砌筑 40%
     支撑：砖柱 + 石梁 + 拱券
     照明：矿灯（渲染层处理）
     材质：砖（暖陶）、遗迹石（冷青）、木（暖橡）

   字符： # 砖   = 遗迹石   w 木   o 圆石   . 空   _ 保留原地形
   约束：所有模块宽度对齐 8 格，高度按类型（柱 8 的倍数，梁 2，拱 4）。
   =========================================================================== */

export interface ModuleSpec {
  id: string;
  /* 模块类型决定它贴在房间的哪一侧。
     window 不由 AssemblyBuilder 主动铺，而是留给装饰/墙洞阶段使用。 */
  slot: 'pillar' | 'beam' | 'arch' | 'door' | 'ladder' | 'floor' | 'ceiling' | 'window';
  rows: string[];
  /* 可平铺方向 */
  tile: 'x' | 'y' | 'none';
  /* 同槽位抽取权重，缺省 1。由 FLOOR_STYLE 决定每层偏向哪几种。 */
  weight?: number;
}

export const MODULES: Record<string, ModuleSpec> = {
  /* 砖柱：柱头外扩、柱础加厚，中段收细 —— 这是"支撑可信"的最小表达 */
  pillar_brick: {
    id: 'pillar_brick',
    slot: 'pillar',
    tile: 'y',
    rows: [
      '.####.',
      '.####.',
      '######',
      '..##..',
      '..##..',
      '..##..',
      '..##..',
      '..##..',
      '..##..',
      '..##..',
      '######',
      '.####.',
    ],
  },

  /* 石柱：更细长，带凹槽 */
  pillar_stone: {
    id: 'pillar_stone',
    slot: 'pillar',
    tile: 'y',
    rows: [
      '.====.',
      '======',
      '..==..',
      '..==..',
      '..==..',
      '..==..',
      '..==..',
      '..==..',
      '..==..',
      '..==..',
      '======',
      '.====.',
    ],
  },

  /* 石梁：横跨两柱之间，两端有柱头承接 */
  beam_stone: {
    id: 'beam_stone',
    slot: 'beam',
    tile: 'x',
    rows: [
      '########',
      '========',
    ],
  },

  /* 砖拱：拱券压在门洞上方 */
  arch_brick: {
    id: 'arch_brick',
    slot: 'arch',
    tile: 'x',
    rows: [
      '...####...',
      '.########.',
      '####..####',
      '###....###',
    ],
  },

  /* 门洞：中间空，两侧门框，顶部有门楣 */
  door_frame: {
    id: 'door_frame',
    slot: 'door',
    tile: 'none',
    rows: [
      '#######',
      '#######',
      '##...##',
      '##...##',
      '##...##',
      '##...##',
      '##...##',
      '##...##',
    ],
  },

  /* 梯子：木梯，贴在竖井壁上 */
  ladder_wood: {
    id: 'ladder_wood',
    slot: 'ladder',
    tile: 'y',
    rows: [
      'w.w',
      'www',
      'w.w',
      'www',
      'w.w',
      'www',
      'w.w',
      'www',
    ],
  },

  /* 地板：顶面一行受光砖，下面两层实心 */
  floor_slab: {
    id: 'floor_slab',
    slot: 'floor',
    tile: 'x',
    rows: [
      '########',
      '########',
      '========',
    ],
  },

  /* 平顶：一层砖压顶 */
  ceiling_flat: {
    id: 'ceiling_flat',
    slot: 'ceiling',
    tile: 'x',
    rows: [
      '========',
      '########',
    ],
  },

  /* ══ v20 新增：让"同一栋建筑"在不同层读出不同结构 ══════════════ */

  /* 断柱：中段缺一段砖，读作"这里塌过" */
  pillar_ruined: {
    id: 'pillar_ruined',
    slot: 'pillar',
    tile: 'y',
    rows: [
      '.####.',
      '######',
      '..##..',
      '..##..',
      '..##..',
      '..##..',
      '......',
      '..##..',
      '..##..',
      '..##..',
      '######',
      '.####.',
    ],
  },

  /* 铆接钢板柱：外壳砖、内芯遗迹石，第 5 层的"机械废都"用它 */
  pillar_girder: {
    id: 'pillar_girder',
    slot: 'pillar',
    tile: 'y',
    rows: [
      '######',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '##==##',
      '######',
    ],
  },

  /* 木梁 + 阴影底边：木构建筑用它替代石梁 */
  beam_timber: {
    id: 'beam_timber',
    slot: 'beam',
    tile: 'x',
    rows: ['wwwwwwww', '########'],
  },

  /* 尖拱：哥特式，拱顶更高，适合宫殿 */
  arch_gothic: {
    id: 'arch_gothic',
    slot: 'arch',
    tile: 'x',
    rows: ['....#....', '...###...', '..#####..', '.##.#.##.', '##.....##'],
  },

  /* 半圆拱：罗马式，压得低，适合哨站与泵站 */
  arch_round: {
    id: 'arch_round',
    slot: 'arch',
    tile: 'x',
    rows: ['...###...', '.#######.', '###...###', '##.....##'],
  },

  /* 窗洞 + 中梃：贴在墙上，让立面不是一块死砖 */
  grate_window: {
    id: 'grate_window',
    slot: 'window',
    tile: 'none',
    rows: ['######', '#....#', '#.##.#', '#.##.#', '#....#', '######'],
  },

  /* 扶壁：外侧逐级收厚的支撑，读作"这堵墙在扛东西" */
  buttress: {
    id: 'buttress',
    slot: 'pillar',
    tile: 'y',
    rows: [
      '......##',
      '.....###',
      '....####',
      '...#####',
      '..######',
      '..######',
      '..######',
      '.#######',
      '.#######',
      '########',
    ],
  },

  /* 柱基座：柱脚外扩两格，让柱子"站"在地上而不是插进去 */
  plinth: {
    id: 'plinth',
    slot: 'pillar',
    tile: 'none',
    rows: ['..####..', '.######.', '########'],
  },
};

export function moduleCharToMaterial(ch: string): Material | null {
  switch (ch) {
    case '#':
      return Material.BRICK;
    case '=':
      return Material.RUIN_STONE;
    case 'w':
      return Material.WOOD;
    case 'o':
      return Material.BRICK;
    case '.':
      return Material.EMPTY;
    default:
      return null;
  }
}
