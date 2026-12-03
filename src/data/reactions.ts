import { ElementType, StatusEffects } from '../engine/types';

/* ===========================================================================
   元素反应表 · ELEMENT REACTIONS
   ---------------------------------------------------------------------------
   现有引擎只有"材料级"反应（油+火、水+火、酸吃土、水导电）。
   这一层补的是 **状态级**：玩家身上 / 敌人身上同时挂着两种状态时的组合效果。

   设计约束（这些是让它"好玩"而不是"更复杂"的关键）：

     1. **每个反应必须有名字和可见反馈** —— 玩家要能说出"我刚才打出了蒸汽爆"，
        而不是"血量莫名其妙少了"。所以每个反应都带 name / color / floatingText。
     2. **反应必须消耗掉两个前置状态** —— 否则状态越叠越强，变成滚雪球。
     3. **不允许"万能反应"** —— 没有哪个组合对全部敌人有效，逼玩家换弹匣。
     4. **优先级固定**：先看 2 元反应，再看 3 元。表里有明确顺序，不靠对象遍历顺序。

   六种元素两两组合 = 15 对，去掉对称重复后实际定义 11 条（其余为无效或无意义）。
   =========================================================================== */

export interface ReactionResult {
  id: string;
  name: string;
  /* 额外伤害倍率（1 = 不加成） */
  damageMult: number;
  /* 额外伤害的固定值（用于"爆炸"这类不依赖武器伤害的反应） */
  bonusDamage: number;
  /* 是否清空某个状态 */
  clears: (keyof StatusEffects)[];
  /* 视觉 */
  color: string;
  /* 屏幕震动强度（0 = 不震） */
  shake: number;
  /* 是否在原地生成一片材料（对应 Material 枚举值，0 = 不生成） */
  spawnMaterial: number;
  spawnRadius: number;
}

/* 用 "a+b" 作为键，按字典序拼，避免顺序影响查表 */
function pairKey(a: ElementType, b: ElementType): string {
  return a < b ? a + '+' + b : b + '+' + a;
}

/* 只保留"有意义"的组合。没列出的组合返回 null（= 无反应）。 */
const REACTIONS: Record<string, ReactionResult> = {
  /* 水 + 电：导电。已有 wet 时电伤翻倍（原来的 DEBUFF_CONFIG 就写了），
     这里把它升级成"一次可见的放电"。 */
  [pairKey('water', 'electric')]: {
    id: 'conduct',
    name: '导电',
    damageMult: 1.9,
    bonusDamage: 0,
    clears: ['wet', 'electrified'],
    color: '#ffe14f',
    shake: 0.05,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 油 + 火：爆燃。伤害最高，但会消耗掉燃烧状态 —— 不能连续爆。 */
  [pairKey('oil', 'fire')]: {
    id: 'deflagrate',
    name: '爆燃',
    damageMult: 2.2,
    bonusDamage: 18,
    clears: ['burning'],
    color: '#ff8a3d',
    shake: 0.12,
    spawnMaterial: 5 /* Material.FIRE */,
    spawnRadius: 2,
  },

  /* 水 + 火：蒸汽。伤害低，但**清掉燃烧**——这是玩家的自救组合。 */
  [pairKey('water', 'fire')]: {
    id: 'steam',
    name: '蒸汽',
    damageMult: 0.6,
    bonusDamage: 0,
    clears: ['burning', 'wet'],
    color: '#c7d8e8',
    shake: 0,
    spawnMaterial: 7 /* Material.STEAM */,
    spawnRadius: 2,
  },

  /* 酸 + 火：酸雾。中等伤害 + 留下酸池，是"打完还脏一片"的组合。 */
  [pairKey('acid', 'fire')]: {
    id: 'acid_mist',
    name: '酸雾',
    damageMult: 1.4,
    bonusDamage: 6,
    clears: ['corroded'],
    color: '#a3e635',
    shake: 0.04,
    spawnMaterial: 6 /* Material.ACID */,
    spawnRadius: 2,
  },

  /* 酸 + 水：稀释。伤害反而降低，但会清掉腐蚀 —— 反直觉但有用。 */
  [pairKey('acid', 'water')]: {
    id: 'dilute',
    name: '稀释',
    damageMult: 0.5,
    bonusDamage: 0,
    clears: ['corroded', 'wet'],
    color: '#86efac',
    shake: 0,
    spawnMaterial: 3 /* Material.WATER */,
    spawnRadius: 3,
  },

  /* 酸 + 电：电解。中等伤害 + 强震，对机械特别有效（由抗性表叠加放大）。 */
  [pairKey('acid', 'electric')]: {
    id: 'electrolysis',
    name: '电解',
    damageMult: 1.6,
    bonusDamage: 8,
    clears: ['corroded', 'electrified'],
    color: '#facc15',
    shake: 0.08,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 油 + 电：油不导电，但高压会把油点着 —— 形成"先点燃再爆炸"的连锁。 */
  [pairKey('oil', 'electric')]: {
    id: 'arc_ignite',
    name: '电弧引燃',
    damageMult: 1.3,
    bonusDamage: 4,
    clears: ['electrified'],
    color: '#fbbf24',
    shake: 0.06,
    spawnMaterial: 5 /* Material.FIRE */,
    spawnRadius: 1,
  },

  /* 油 + 水：油水分层。几乎无伤害，但会生成油 —— 是"布置战场"的组合。 */
  [pairKey('oil', 'water')]: {
    id: 'separate',
    name: '分层',
    damageMult: 0.4,
    bonusDamage: 0,
    clears: ['wet'],
    color: '#a855f7',
    shake: 0,
    spawnMaterial: 4 /* Material.OIL */,
    spawnRadius: 3,
  },

  /* ══ v26：冰与蒸汽参与的九条反应 ══════════════════════════════
     冰的三条都是"控场"：冻、脆、凝。蒸汽的三条都是"消耗"：烫、雾、泄。
     两者交叉的（冰+蒸汽）给一个高倍率，作为"冰火两重天"的奖励。 */

  /* 水 + 冰：凝结。伤害低但把目标钉住最久（冰缓 + 清潮湿）。 */
  [pairKey('water', 'ice')]: {
    id: 'freeze',
    name: '凝结',
    damageMult: 1.1,
    bonusDamage: 4,
    clears: ['wet'],
    color: '#a5f3fc',
    shake: 0,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 冰 + 火：消融。火被浇灭、冰被打碎 —— 双方状态都清掉，纯伤害交换。 */
  [pairKey('ice', 'fire')]: {
    id: 'melt',
    name: '消融',
    damageMult: 1.5,
    bonusDamage: 6,
    clears: ['chilled', 'burning'],
    color: '#c7d8e8',
    shake: 0.05,
    spawnMaterial: 3 /* Material.WATER */,
    spawnRadius: 2,
  },

  /* 冰 + 酸：冻蚀。酸的腐蚀性在低温下更强 —— 高倍率但清掉双方状态。 */
  [pairKey('ice', 'acid')]: {
    id: 'frostbite',
    name: '冻蚀',
    damageMult: 1.8,
    bonusDamage: 8,
    clears: ['chilled', 'corroded'],
    color: '#7dd3fc',
    shake: 0.06,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 冰 + 电：超导。导电同时被冻住，减速拉满 —— 但伤害不高。 */
  [pairKey('ice', 'electric')]: {
    id: 'superconduct',
    name: '超导',
    damageMult: 1.2,
    bonusDamage: 5,
    clears: ['chilled', 'electrified'],
    color: '#bae6fd',
    shake: 0.04,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 冰 + 油：凝油。油被冻成胶状，几乎无伤害，但会留下一片油。 */
  [pairKey('ice', 'oil')]: {
    id: 'congeal',
    name: '凝油',
    damageMult: 0.5,
    bonusDamage: 0,
    clears: ['chilled'],
    color: '#c4b5fd',
    shake: 0,
    spawnMaterial: 4 /* Material.OIL */,
    spawnRadius: 3,
  },

  /* 火 + 蒸汽：过热。蒸汽被烧成更烫的汽 —— 中等伤害且必留烫伤。 */
  [pairKey('fire', 'steam')]: {
    id: 'overheat',
    name: '过热',
    damageMult: 1.7,
    bonusDamage: 10,
    clears: ['scalded'],
    color: '#fdba74',
    shake: 0.07,
    spawnMaterial: 7 /* Material.STEAM */,
    spawnRadius: 2,
  },

  /* 电 + 蒸汽：电离。湿汽导电，范围最大的一条。 */
  [pairKey('electric', 'steam')]: {
    id: 'ionize',
    name: '电离',
    damageMult: 1.5,
    bonusDamage: 7,
    clears: ['scalded', 'electrified'],
    color: '#fde047',
    shake: 0.06,
    spawnMaterial: 0,
    spawnRadius: 0,
  },

  /* 酸 + 蒸汽：酸雾扩散。伤害不高但溅射半径大，适合清群。 */
  [pairKey('acid', 'steam')]: {
    id: 'acid_vapor',
    name: '酸雾扩散',
    damageMult: 1.35,
    bonusDamage: 5,
    clears: ['scalded', 'corroded'],
    color: '#bef264',
    shake: 0.04,
    spawnMaterial: 6 /* Material.ACID */,
    spawnRadius: 3,
  },

  /* 油 + 蒸汽：油烟。几乎无伤害，但会把油点成一片火。 */
  [pairKey('oil', 'steam')]: {
    id: 'oil_smoke',
    name: '油烟',
    damageMult: 0.7,
    bonusDamage: 3,
    clears: ['scalded'],
    color: '#a3a3a3',
    shake: 0.03,
    spawnMaterial: 5 /* Material.FIRE */,
    spawnRadius: 2,
  },
};

export const REACTION_LIST = Object.values(REACTIONS);

/* 三元素组合：把两个反应串起来的那一类。
   只有一条 —— 水 → 电 → 油，读作"先导电、再点燃"。 */
export const TRIAD_REACTIONS: { elements: ElementType[]; result: ReactionResult }[] = [
  {
    /* 冰火雷：先冻住、再点燃、再导电 —— 三层状态同时炸开 */
    elements: ['ice', 'fire', 'electric'],
    result: {
      id: 'thermal_shock',
      name: '冷热冲击',
      damageMult: 2.8,
      bonusDamage: 28,
      clears: ['chilled', 'burning', 'electrified'],
      color: '#e0f2fe',
      shake: 0.18,
      spawnMaterial: 7,
      spawnRadius: 3,
    },
  },
  {
    elements: ['water', 'electric', 'oil'],
    result: {
      id: 'storm_fire',
      name: '雷火',
      damageMult: 2.6,
      bonusDamage: 24,
      clears: ['wet', 'electrified', 'burning'],
      color: '#ffd166',
      shake: 0.16,
      spawnMaterial: 5,
      spawnRadius: 3,
    },
  },
];

/* 查表：返回命中的反应，没有则 null。
   三元素优先于两元素（否则雷火永远轮不到）。 */
export function findReaction(elements: ElementType[]): ReactionResult | null {
  const uniq = [...new Set(elements)];
  if (uniq.length >= 3) {
    for (const t of TRIAD_REACTIONS) {
      if (t.elements.every((e) => uniq.includes(e))) return t.result;
    }
  }
  if (uniq.length < 2) return null;
  /* 两两查，返回倍率最高的那个（"最强反应优先"，不是随机） */
  let best: ReactionResult | null = null;
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      const r = REACTIONS[pairKey(uniq[i], uniq[j])];
      if (!r) continue;
      if (!best || r.damageMult > best.damageMult) best = r;
    }
  }
  return best;
}

/* 状态 → 元素的可逆映射：用来判断"目标身上现在挂着什么"，
   从而决定这次命中会不会触发反应。 */
export function activeElements(statuses: StatusEffects): ElementType[] {
  const out: ElementType[] = [];
  if (statuses.burning > 0) out.push('fire');
  if (statuses.wet > 0) out.push('water');
  if (statuses.corroded > 0) out.push('acid');
  if (statuses.electrified > 0) out.push('electric');
  if (statuses.chilled > 0) out.push('ice');
  if (statuses.scalded > 0) out.push('steam');
  return out;
}
