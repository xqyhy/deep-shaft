import { ElementType } from '../engine/types';

/* ===========================================================================
   提示系统 · TIPS
   ---------------------------------------------------------------------------
   分三类，各有各的出现时机：

     HINT  —— 玩法提示。第一次遇到某情况时只出现一次，之后不再打扰。
     QUEST —— 任务引导。跟着进度走，完成一条划掉一条。
     TRAP  —— 危险警告。进层首次出现，指出这层"会怎么杀你"。

   设计约束：
     · 一条提示不超过 26 个字 —— 长了玩家不读，等于没提示；
     · 每条都必须是"可执行的"（说清做什么），不是"描述性的"（说发生了什么）；
     · HINT 有 key，同 key 全局只弹一次（存在 run 内，不跨局）；
     · 文案不写"你可以尝试"这种软话，直接写动作。
   =========================================================================== */

export type TipKind = 'hint' | 'quest' | 'trap';

export interface Tip {
  id: string;
  kind: TipKind;
  /* HINT 的去重键：同一个键只弹一次 */
  key?: string;
  title: string;
  body: string;
  /* 强调色 */
  color: string;
  /* 只在这些层出现（undefined = 所有层） */
  floors?: number[];
  /* QUEST 的完成条件，由 GameEngine 判定 */
  questId?: string;
}

/* ── 玩法提示：按"第一次遇到"触发 ─────────────────────────── */
export const HINTS: Tip[] = [
  {
    id: 'h_water_electric',
    kind: 'hint',
    key: 'wet_electric',
    title: '水会导电',
    body: '站在水里挨电，伤害翻倍。先上岸，再开枪。',
    color: '#3da5ff',
  },
  {
    id: 'h_oil_fire',
    kind: 'hint',
    key: 'oil_fire',
    title: '油面会连烧',
    body: '油浮在水上，火顺着油面整片铺开。往侧面躲。',
    color: '#a855f7',
  },
  {
    id: 'h_acid_sink',
    kind: 'hint',
    key: 'acid_sink',
    title: '酸会往下沉',
    body: '高处是安全的。平地上站久了，地板会先没。',
    color: '#7cfc4f',
  },
  {
    id: 'h_shield',
    kind: 'hint',
    key: 'shield_first',
    title: '护盾要先破',
    body: '哨兵的电膜只有酸和油能融。普通弹只吃 15%。',
    color: '#38bdf8',
  },
  {
    id: 'h_resist',
    kind: 'hint',
    key: 'resist_seen',
    title: '看颜色换弹匣',
    body: '打出「抗性」就换元素，打出「弱点」就压上去。',
    color: '#fde047',
  },
  {
    id: 'h_gate',
    kind: 'hint',
    key: 'gate_locked',
    title: '闸门锁着',
    body: '清完这一层的敌人，闸门会自己解锁。按 E 推开。',
    color: '#ff4d5a',
  },
  {
    id: 'h_archive',
    kind: 'hint',
    key: 'archive_found',
    title: '档案能换血瓶',
    body: '收满一层 3 份档案，血瓶上限 +1。按 C 看档案柜。',
    color: '#ffb02e',
  },
  {
    id: 'h_reaction',
    kind: 'hint',
    key: 'reaction_first',
    title: '元素会互相反应',
    body: '先挂一种状态，再打另一种 —— 会爆出反应名。',
    color: '#ffd166',
  },
  {
    id: 'h_descender',
    kind: 'hint',
    key: 'descender_met',
    title: '他不是敌人',
    body: '地标里那个背对你的人可以交易。付血，或付血瓶。',
    color: '#3da5ff',
  },
  {
    id: 'h_boss_mana',
    kind: 'hint',
    key: 'boss_mana',
    title: '蓝量上限 +15',
    body: '每打掉一个 BOSS，蓝上限永久 +15。模组能装得更狠了。',
    color: '#3da5ff',
  },
  {
    id: 'h_jetpack',
    kind: 'hint',
    key: 'jetpack_empty',
    title: '喷气会回充',
    body: '落地就回。别一直按着，点着用能飞更远。',
    color: '#ffb02e',
  },
];

/* ── 危险警告：进层时说明这层怎么杀你 ─────────────────────── */
export const TRAPS: Tip[] = [
  {
    id: 't1',
    kind: 'trap',
    floors: [1],
    title: '这一层：油与火',
    body: '地上到处是油桶。打爆它们，火会顺着油爬。',
    color: '#ff8a3d',
  },
  {
    id: 't2',
    kind: 'trap',
    floors: [2],
    title: '这一层：强酸',
    body: '酸往下沉，会吃掉地板。别在同一块砖上站太久。',
    color: '#7cfc4f',
  },
  {
    id: 't3',
    kind: 'trap',
    floors: [3],
    title: '这一层：熔岩',
    body: '水能浇冷熔岩。带一瓶水，比带一把枪有用。',
    color: '#ff5a3c',
  },
  {
    id: 't4',
    kind: 'trap',
    floors: [4],
    title: '这一层：全域导电',
    body: '水晶区到处是水。开枪前先看脚下。',
    color: '#4fd8e8',
  },
  {
    id: 't5',
    kind: 'trap',
    floors: [5],
    title: '这一层：护盾与酸',
    body: '哨兵有电膜。酸和油能融，别的打不动。',
    color: '#7fa8c8',
  },
  {
    id: 't6',
    kind: 'trap',
    floors: [6],
    title: '这一层：五元素同场',
    body: '一次只处理一种。看清脚下，再决定打哪。',
    color: '#a97bff',
  },
];

/* ── 任务引导：一条主线 + 三条支线 ─────────────────────────── */
export interface Quest {
  id: string;
  title: string;
  body: string;
  /* 目标计数 */
  target: number;
  /* 奖励描述（实际发放在 GameEngine） */
  reward: string;
}

export const QUESTS: Quest[] = [
  {
    id: 'q_dive',
    title: '下潜到第 6 层',
    body: '清空每层，用井梯往下。',
    target: 6,
    reward: '通关记录',
  },
  {
    id: 'q_archive',
    title: '集齐 18 份档案',
    body: '每层 3 份，落在地标与建筑里。按 C 查看。',
    target: 18,
    reward: '档案柜全解锁',
  },
  {
    id: 'q_reaction',
    title: '触发 5 次元素反应',
    body: '先挂一种状态，再打另一种元素。',
    target: 5,
    reward: '反应催化模组',
  },
  {
    id: 'q_contract',
    title: '完成 3 次地标清剿',
    body: '每层的地标里都有专属奖励。',
    target: 3,
    reward: '血瓶上限 +1',
  },
];

/* 元素 → 中文短名，给提示文案用 */
export const ELEMENT_CN: Record<ElementType, string> = {
  fire: '火',
  water: '水',
  oil: '油',
  acid: '酸',
  electric: '电',
  ice: '冰',
  steam: '汽',
};

/* 触发条件：玩家身上同时有两种状态时，教他"元素会反应" */
export function firstWetElectricHint(statuses: { wet: number; electrified: number }): Tip {
  void statuses;
  return HINTS[0];
}
