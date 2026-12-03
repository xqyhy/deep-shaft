import { DecorKind } from '../engine/Decor';
import { ErosionProfile } from '../engine/SilhouetteErosion';
import { Material, PropKind } from '../engine/types';

/* ===========================================================================
   逐层风格表 · FLOOR STYLE
   ---------------------------------------------------------------------------
   这是"环境适配度"的落点：同一栋建筑在不同层必须读出不同的材料语言。

   关键决策：**不新增 Material 枚举值**。
   材质 = 物理身份（砖会烧、木会燃、酸会融），外观 = 环境适配。
   加新材质要同步 isSolidMaterial / isDestructibleMaterial / ElementSim 的
   六张表与现有 27 条断言，风险远大于收益；而色相本来就应该由渲染层按层决定
   （FLOOR_DIRT_PALETTES 已经在这么干了）。

   所以这里只声明四件事：
     surface  —— 这一层的"材料家族"，渲染层据此换色（timber/mossy_brick/...）
     modules  —— 装配器从哪些模块里抽柱/拱/梁/柱基
     decor    —— 装饰倾向、密度、环境色渗入权重
     erosion  —— 轮廓腐蚀强度（worked 整齐 / ruined 半塌 / natural 溶洞）
   =========================================================================== */

export type SurfaceFamily =
  | 'timber'
  | 'mossy_brick'
  | 'scorched'
  | 'crystal'
  | 'steel'
  | 'void';

export interface FloorStyle {
  floor: number;
  surface: SurfaceFamily;
  modules: {
    pillar: string[];
    arch: string[];
    beam: string[];
    plinth?: string[];
  };
  decor: {
    kinds: DecorKind[];
    density: number;
    /* 0..1：该层环境色渗进装饰的比例 */
    tint: number;
  };
  ambient: {
    /* 灯与壁灯的光色 */
    lamp: string;
    /* 叠加到地形 stain 上的环境色 */
    wash: string;
  };
  /* 该层建筑内的额外陈设倾向（复用既有 PropKind，不加新种类） */
  props: PropKind[];
  erosion: ErosionProfile;
  /* 地面主材：环境适配时"补岩"用（见 consolidateAround） */
  ground: Material;
}

export const FLOOR_STYLE: Record<number, FloorStyle> = {
  /* 1 · 渗水油矿：木构矿井，暖陶砖 + 木梁，湿冷接地 */
  1: {
    floor: 1,
    surface: 'timber',
    modules: {
      pillar: ['pillar_brick', 'pillar_brick', 'pillar_ruined'],
      arch: ['arch_round', 'arch_brick'],
      beam: ['beam_timber', 'beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['ivy', 'rubble', 'tally', 'chain', 'lamp', 'bone', 'pipe', 'brick_scar'],
      density: 0.33,
      tint: 0.35,
    },
    ambient: { lamp: '#ffb02e', wash: 'rgba(255,176,46,0.10)' },
    props: ['oil_barrel', 'water_sac', 'chest'],
    erosion: 'ruined',
    ground: Material.DIRT,
  },

  /* 2 · 腐蚀毒沼：被水泡烂的砌体，苔绿吃进砖缝，轮廓最不完全 */
  2: {
    floor: 2,
    surface: 'mossy_brick',
    modules: {
      pillar: ['pillar_stone', 'pillar_ruined'],
      arch: ['arch_round'],
      beam: ['beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['ivy', 'root', 'rubble', 'graffiti', 'tally', 'grate', 'brick_scar'],
      density: 0.3,
      tint: 0.55,
    },
    ambient: { lamp: '#b7f07a', wash: 'rgba(107,217,104,0.12)' },
    props: ['acid_tank', 'acid_tank', 'water_sac'],
    erosion: 'natural',
    ground: Material.DIRT,
  },

  /* 3 · 熔岩地心：烧穿的石构，只剩拱骨与碎石 */
  3: {
    floor: 3,
    surface: 'scorched',
    modules: {
      pillar: ['pillar_ruined', 'pillar_brick'],
      arch: ['arch_gothic'],
      beam: ['beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['rubble', 'brick_scar', 'bone', 'chain', 'grate', 'graffiti'],
      density: 0.26,
      tint: 0.6,
    },
    ambient: { lamp: '#ff6b35', wash: 'rgba(255,90,60,0.12)' },
    props: ['oil_barrel', 'water_sac', 'acid_tank'],
    erosion: 'ruined',
    ground: Material.RUIN_STONE,
  },

  /* 4 · 水晶穹顶：冷青石构，晶簇从墙里长出来 */
  4: {
    floor: 4,
    surface: 'crystal',
    modules: {
      pillar: ['pillar_stone'],
      arch: ['arch_gothic'],
      beam: ['beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['crystal_shard', 'ivy', 'rubble', 'grate', 'graffiti', 'chain'],
      density: 0.35,
      tint: 0.6,
    },
    ambient: { lamp: '#67e8f9', wash: 'rgba(79,216,232,0.12)' },
    props: ['geode_ion', 'water_sac', 'chest'],
    erosion: 'natural',
    ground: Material.RUIN_STONE,
  },

  /* 5 · 机械废都：铆接钢板 + 管线，修过的地方是整齐的 */
  5: {
    floor: 5,
    surface: 'steel',
    modules: {
      pillar: ['pillar_girder', 'pillar_girder', 'pillar_ruined'],
      arch: ['arch_round'],
      beam: ['beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['pipe', 'cable', 'valve', 'wheel', 'gear', 'grate', 'lamp', 'sconce', 'tally'],
      density: 0.4,
      tint: 0.45,
    },
    ambient: { lamp: '#ffd27a', wash: 'rgba(127,168,200,0.12)' },
    props: ['acid_tank', 'oil_barrel', 'geode_acid'],
    erosion: 'worked',
    ground: Material.BRICK,
  },

  /* 6 · 深渊核心：连"材料"都读不出年代，只剩锁链与骨架 */
  6: {
    floor: 6,
    surface: 'void',
    modules: {
      pillar: ['pillar_stone', 'pillar_ruined'],
      arch: ['arch_gothic'],
      beam: ['beam_stone'],
      plinth: ['plinth'],
    },
    decor: {
      kinds: ['chain', 'root', 'crystal_shard', 'bone', 'graffiti', 'banner', 'rubble'],
      density: 0.31,
      tint: 0.7,
    },
    ambient: { lamp: '#c084fc', wash: 'rgba(169,123,255,0.14)' },
    props: ['water_sac', 'acid_tank', 'geode_ion', 'geode_acid'],
    erosion: 'natural',
    ground: Material.RUIN_STONE,
  },
};

export function floorStyle(floor: number): FloorStyle {
  return FLOOR_STYLE[floor] ?? FLOOR_STYLE[1];
}
