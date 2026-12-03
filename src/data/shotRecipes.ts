/* ===========================================================================
   射击音色配方 · SHOT RECIPES
   ---------------------------------------------------------------------------
   为什么把音色参数抽出来做成数据：

     "音效不要太难听、不要刺耳" 是一个**可以量化**的要求，但上一版做不到 ——
     因为参数硬编码在 playShoot 的 switch 里，没有任何东西能检查它。

     现在 playShoot 和 audioLint 读同一份配方：
       · playShoot 按配方发声（真实听到的）；
       · audioLint 按配方算频谱重心与高频能量（可断言的）。
     于是"检测"和"发声"不可能漂移 —— 检测通过就等于真实发声通过。

   配方的每个 partial 是一个振荡器：
     type  波形（三角/正弦为主，方波只用于短促低频）
     f0/f1 起止频率（指数滑音）
     amp   相对振幅
     dur   时长（秒）
     at    起始延迟（秒）
     noise { cutoff, amp, dur } 可选，附带一段低通噪声
   =========================================================================== */

export type PartialWave = 'sine' | 'triangle' | 'square' | 'sawtooth';

export interface Partial {
  type: PartialWave;
  f0: number;
  f1: number;
  amp: number;
  dur: number;
  at: number;
}

export interface ShotRecipe {
  id: string;
  partials: Partial[];
  noise?: { cutoff: number; amp: number; dur: number; at: number };
}

/* 三条硬规则（audioLint 会逐条检查）：
     1. 任何 partial 的起始频率 ≤ 2000Hz —— 2kHz 以上是"刺"的主要来源；
     2. 频率 > 900Hz 的 partial，振幅 ≤ 0.09 —— 高频必须轻；
     3. 方波只允许出现在 ≤ 400Hz 的低频段 —— 方波的高次谐波最扎耳。 */
export const SHOT_RECIPES: Record<string, ShotRecipe> = {
  /* 破旧手枪：一次干净的中频"啪" */
  pistol: {
    id: 'pistol',
    partials: [
      { type: 'triangle', f0: 420, f1: 130, amp: 0.12, dur: 0.075, at: 0 },
      { type: 'sine', f0: 840, f1: 300, amp: 0.04, dur: 0.05, at: 0 },
    ],
    noise: { cutoff: 1500, amp: 0.05, dur: 0.04, at: 0 },
  },

  /* 迷你加特林：极短促的低频"嗒"，靠节奏而不是音量 */
  gatling: {
    id: 'gatling',
    partials: [
      { type: 'square', f0: 260, f1: 95, amp: 0.055, dur: 0.038, at: 0 },
      { type: 'triangle', f0: 520, f1: 200, amp: 0.032, dur: 0.03, at: 0 },
    ],
    noise: { cutoff: 1100, amp: 0.035, dur: 0.025, at: 0 },
  },

  /* 霰弹：低频"砰" + 宽噪声 */
  shotgun: {
    id: 'shotgun',
    partials: [
      { type: 'triangle', f0: 150, f1: 55, amp: 0.2, dur: 0.14, at: 0 },
      { type: 'sine', f0: 300, f1: 90, amp: 0.06, dur: 0.1, at: 0 },
    ],
    noise: { cutoff: 780, amp: 0.16, dur: 0.16, at: 0 },
  },

  /* 火箭筒：低频推 + 上升气流，无高频尖头 */
  rpg: {
    id: 'rpg',
    partials: [
      { type: 'sine', f0: 110, f1: 40, amp: 0.22, dur: 0.3, at: 0 },
      { type: 'triangle', f0: 220, f1: 70, amp: 0.07, dur: 0.22, at: 0 },
    ],
    noise: { cutoff: 520, amp: 0.14, dur: 0.3, at: 0 },
  },

  /* 火焰喷射：几乎无音高，只有低频噪声 */
  flamer: {
    id: 'flamer',
    partials: [],
    noise: { cutoff: 900, amp: 0.06, dur: 0.055, at: 0 },
  },

  /* 特斯拉：两个正弦做 40Hz 拍频（嗡），刻意避开方波 */
  tesla: {
    id: 'tesla',
    partials: [
      { type: 'sine', f0: 620, f1: 380, amp: 0.1, dur: 0.1, at: 0 },
      { type: 'sine', f0: 660, f1: 400, amp: 0.07, dur: 0.1, at: 0 },
    ],
    noise: { cutoff: 2200, amp: 0.035, dur: 0.035, at: 0 },
  },

  /* 冷冻：高频但正弦，且音高【下行】—— 上行会显得紧张 */
  cryo: {
    id: 'cryo',
    partials: [
      { type: 'sine', f0: 980, f1: 520, amp: 0.09, dur: 0.13, at: 0 },
      { type: 'triangle', f0: 490, f1: 260, amp: 0.06, dur: 0.11, at: 0 },
    ],
    noise: { cutoff: 1800, amp: 0.03, dur: 0.05, at: 0 },
  },

  /* 电磁炮：蓄力感 = 低频起、中频落，一次成型 */
  railgun: {
    id: 'railgun',
    partials: [
      { type: 'triangle', f0: 300, f1: 90, amp: 0.17, dur: 0.2, at: 0 },
      { type: 'sine', f0: 600, f1: 180, amp: 0.08, dur: 0.16, at: 0 },
    ],
    noise: { cutoff: 1300, amp: 0.07, dur: 0.12, at: 0 },
  },
};

/* 无配方的兜底 */
export const DEFAULT_SHOT: ShotRecipe = {
  id: 'default',
  partials: [
    { type: 'triangle', f0: 460, f1: 150, amp: 0.11, dur: 0.08, at: 0 },
    { type: 'sine', f0: 920, f1: 300, amp: 0.04, dur: 0.05, at: 0 },
  ],
};

export function shotRecipe(weaponId: string): ShotRecipe {
  return SHOT_RECIPES[weaponId] ?? DEFAULT_SHOT;
}
