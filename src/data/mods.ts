import { WeaponMod } from '../engine/types';

export const MODS: WeaponMod[] = [
  {
    id: 'mod_fire',
    name: '火焰弹头',
    shortLabel: '火',
    type: 'element',
    manaCost: 1,
    element: 'fire',
    color: '#f97316',
    description: '命中生成半径 2 格 FIRE',
  },
  {
    id: 'mod_water',
    name: '水弹头',
    shortLabel: '水',
    type: 'element',
    manaCost: 1,
    element: 'water',
    color: '#38bdf8',
    description: '命中生成半径 3 格 WATER',
  },
  {
    id: 'mod_oil',
    name: '燃油弹头',
    shortLabel: '油',
    type: 'element',
    manaCost: 1,
    element: 'oil',
    color: '#a855f7',
    description: '命中生成半径 3 格 OIL',
  },
  {
    id: 'mod_acid',
    name: '酸液弹头',
    shortLabel: '酸',
    type: 'element',
    manaCost: 2,
    element: 'acid',
    color: '#4ade80',
    description: '命中生成半径 2 格 ACID',
  },
  {
    id: 'mod_electric',
    name: '高压电核',
    shortLabel: '电',
    type: 'element',
    manaCost: 2,
    element: 'electric',
    color: '#facc15',
    description: '命中对半径 3 格内 WATER 触发 BFS 全域导电',
  },
  {
    id: 'mod_frost',
    name: '霜冻弹头',
    shortLabel: '霜',
    type: 'element',
    manaCost: 2,
    element: 'water',
    color: '#4fd8e8',
    description: '命中生成冰水并让目标减速（水+强击退）',
  },
  {
    id: 'mod_poison',
    name: '剧毒弹头',
    shortLabel: '毒',
    type: 'element',
    manaCost: 2,
    element: 'acid',
    color: '#a3e635',
    description: '命中留下持久酸池，持续腐蚀敌人',
  },
  {
    id: 'mod_pierce',
    name: '穿透弹芯',
    shortLabel: '穿',
    type: 'modifier',
    manaCost: 3,
    modifier: { bounces: 1, spreadAdd: -2 },
    color: '#e2e8f0',
    description: '弹丸可穿过一个目标，散射略减',
  },
  {
    id: 'mod_split',
    name: '离散弹幕',
    shortLabel: '散',
    type: 'modifier',
    manaCost: 3,
    modifier: { extraCount: 2, spreadAdd: 18, radiusScale: 0.8 },
    color: '#fb7185',
    description: '弹丸 +2、散射 +18°、半径 ×0.8',
  },
  {
    id: 'mod_heavy',
    name: '重装药',
    shortLabel: '重',
    type: 'modifier',
    manaCost: 3,
    modifier: { radiusScale: 2 },
    color: '#f59e0b',
    description: '元素与爆炸半径 ×2，但耗蓝高',
  },
  {
    id: 'mod_relic_king',
    name: '王座遗物',
    shortLabel: '王',
    type: 'trigger',
    manaCost: 4,
    element: 'fire',
    color: '#ffb02e',
    description: '地标专属：命中后在落点炸开一圈火环并递归释放后续槽位',
  },
  {
    id: 'mod_relic_rift',
    name: '裂隙残片',
    shortLabel: '隙',
    type: 'modifier',
    manaCost: 4,
    modifier: { extraCount: 2, spreadAdd: 30, bounces: 2 },
    color: '#4fd8e8',
    description: '地标专属：弹丸 +2、散射 +30°、反弹 +2，弹幕像裂开的时空',
  },
  {
    id: 'mod_relic_dome',
    name: '异次元核',
    shortLabel: '核',
    type: 'element',
    manaCost: 5,
    element: 'electric',
    color: '#a97bff',
    description: '地标专属：命中触发全域导电 + 半径 ×2 的元素灌注',
  },
  {
    id: 'mod_double',
    name: '双重射击',
    shortLabel: '双',
    type: 'modifier',
    manaCost: 2,
    modifier: { extraCount: 1, spreadAdd: 6 },
    color: '#60a5fa',
    description: '弹丸 +1，散射 +6°',
  },
  {
    id: 'mod_bounce',
    name: '弹性弹壳',
    shortLabel: '弹',
    type: 'modifier',
    manaCost: 1,
    modifier: { bounces: 2 },
    color: '#34d399',
    description: '撞基岩反弹次数 +2',
  },
  {
    id: 'mod_big',
    name: '大口径改装',
    shortLabel: '大',
    type: 'modifier',
    manaCost: 2,
    modifier: { radiusScale: 1.5 },
    color: '#fb7185',
    description: '元素生成与爆炸半径 ×1.5',
  },
  {
    id: 'mod_trigger',
    name: '命中触发',
    shortLabel: '触',
    type: 'trigger',
    manaCost: 2,
    color: '#e879f9',
    description: '命中墙/怪时，在落点递归释放后续槽位',
  },

  /* ══ v23 新增模组：围绕"元素反应"设计 ══════════════════════════
     这些不是"再来一种伤害"，而是让玩家主动去【凑反应】：
     单看每一个都不强，组合起来才有 1.9× ~ 2.6× 的爆发。
     所以它们的蓝耗普遍偏低 —— 奖励的是搭配，不是数值堆叠。 */

  /* 双元素弹头：一发同时带两种元素，自己就能凑出一条两元素反应。
     代价是没有任何 modifier，纯元素，射程和伤害都不加成。 */
  {
    id: 'mod_dual_steam',
    name: '蒸汽双弹',
    shortLabel: '汽',
    type: 'element',
    manaCost: 3,
    element: 'water',
    extraElement: 'fire',
    color: '#c7d8e8',
    description: '一发同时带 水+火：命中即触发【蒸汽】，可清自身燃烧',
  },
  {
    id: 'mod_dual_brine',
    name: '卤水双弹',
    shortLabel: '卤',
    type: 'element',
    manaCost: 3,
    element: 'acid',
    extraElement: 'water',
    color: '#a3e635',
    description: '一发同时带 酸+水：命中触发【稀释】，反过来清腐蚀',
  },

  /* 反应增幅器：不改变元素，只放大"已经发生的反应"。
     这是给"会凑反应的人"的奖励 —— 不会凑的人拿它等于空槽。 */
  {
    id: 'mod_catalyst',
    name: '反应催化',
    shortLabel: '催',
    type: 'modifier',
    manaCost: 2,
    modifier: { reactionBonus: 1.35 },
    color: '#fbbf24',
    description: '元素反应伤害额外 ×1.35（不改变触发条件）',
  },

  /* 链式点火：命中后强制给目标挂燃烧，为下一次"油+火"铺路。
     它自己几乎没有伤害 —— 是一个"铺垫"模组。 */
  {
    id: 'mod_tinder',
    name: '引火芯',
    shortLabel: '引',
    type: 'element',
    manaCost: 1,
    element: 'fire',
    color: '#ff8a3d',
    description: '命中必定附加燃烧（伤害很低），专为爆燃铺路',
  },

  /* 湿弹：命中必定附加潮湿，为导电铺路；对火系敌人是软控。 */
  {
    id: 'mod_douse',
    name: '浸水弹',
    shortLabel: '浸',
    type: 'element',
    manaCost: 1,
    element: 'water',
    color: '#38bdf8',
    description: '命中必定附加潮湿（伤害很低），专为导电铺路',
  },

  /* 蓄能：牺牲射速换弹丸体积与伤害，是"打得慢但每发都重"的选择。 */
  {
    id: 'mod_charged',
    name: '蓄能弹',
    shortLabel: '蓄',
    type: 'modifier',
    manaCost: 3,
    modifier: { radiusScale: 1.3 },
    color: '#818cf8',
    description: '弹体更大、单发更重，但蓝耗高（适合点射）',
  },

  /* ══ v26 新增：冰与蒸汽 ══════════════════════════════════════ */

  /* 冰弹头：命中附加【冰缓】—— 减速 50%，不掉血。
     它是这个游戏里最便宜的控场手段，也是"冻住再打"流派的起手。 */
  {
    id: 'mod_ice',
    name: '冰弹头',
    shortLabel: '冰',
    type: 'element',
    manaCost: 2,
    element: 'ice',
    color: '#a5f3fc',
    description: '命中附加【冰缓】：减速 50% 且不造成额外伤害',
  },

  /* 冰锥：带冰，且命中时留下小范围地形冻结感（用粒子表达，不生成材料）。 */
  {
    id: 'mod_icicle',
    name: '冰锥',
    shortLabel: '锥',
    type: 'element',
    manaCost: 3,
    element: 'ice',
    modifier: { radiusScale: 1.2 },
    color: '#67e8f9',
    description: '带【冰】且弹体更粗：适合起手冻住一群敌人',
  },

  /* 蒸汽弹头：命中附加【烫伤】—— 持续小伤害，不减速。
     单看不强，但它和水/火/电都能再反应，是"链式"打法的接口。 */
  {
    id: 'mod_steam',
    name: '蒸汽弹头',
    shortLabel: '汽',
    type: 'element',
    manaCost: 2,
    element: 'steam',
    color: '#e2e8f0',
    description: '命中附加【烫伤】：持续小伤害，可与水/火/电再反应',
  },

  /* 双极弹：一发同时带冰与蒸汽 —— 自己就能凑【冷热冲击】的三分之一。 */
  {
    id: 'mod_dual_phase',
    name: '双极弹',
    shortLabel: '极',
    type: 'element',
    manaCost: 4,
    element: 'ice',
    extraElement: 'steam',
    color: '#cbd5e1',
    description: '一发同时带 冰+汽：命中即触发【冰+汽】反应链的起点',
  },
];

export const MOD_BY_ID: Record<string, WeaponMod> = Object.fromEntries(
  MODS.map((m) => [m.id, m])
);

export function createModCopy(id: string): WeaponMod {
  const base = MOD_BY_ID[id];
  if (!base) {
    throw new Error(`Unknown mod id: ${id}`);
  }
  return {
    ...base,
    modifier: base.modifier ? { ...base.modifier } : undefined,
  };
}