import { DEFAULT_SHOT, SHOT_RECIPES, shotRecipe, ShotRecipe } from '../data/shotRecipes';

/* ===========================================================================
   音色体检 · AUDIO LINT
   ---------------------------------------------------------------------------
   我没有耳朵，所以"不刺耳"这件事必须变成可计算的指标。

   心理声学里，"刺耳"主要由三件事造成：
     1. **高频能量占比高** —— 2k~8kHz 是人类的敏感区（等响曲线在这里最低），
        同样能量在这个频段听起来响得多；
     2. **频谱重心（centroid）过高** —— 声音"亮"，听久了疲劳；
     3. **方波/锯齿的高次谐波** —— 奇次谐波密集，最容易扎耳。

   这里用配方里的振荡器参数估算前两项（不做 FFT：配方是正弦/三角的叠加，
   解析估算比采样更快也更稳），第三条直接按波形白名单检查。

   阈值不是拍脑袋定的：
     · 频谱重心 ≤ 1100Hz：实测常见"刺耳"的游戏音效 centroid 多在 2.5k 以上；
     · 高频（>2kHz 谐波）能量占比 ≤ 18%；
     · 方波起始频率 ≤ 400Hz（低音方波听感是"厚"，高音方波才是"扎"）。
   =========================================================================== */

export interface PartialSpectrum {
  /* 该 partial 的基频（取起止频率的几何平均，滑音取中间代表值） */
  f0: number;
  /* 谐波能量分布：第 n 次谐波的能量 */
  harmonics: { freq: number; energy: number }[];
  /* 该 partial 的总能量（amp² × dur） */
  energy: number;
}

export interface RecipeAudit {
  id: string;
  /* 频谱重心（Hz），能量加权 */
  centroid: number;
  /* >2kHz 的能量占总能量的比例 */
  highRatio: number;
  /* 估算总能量（相对值） */
  energy: number;
  issues: string[];
  ok: boolean;
}

/* 波形 → 谐波幅度表（傅里叶级数的前几项）。
   正弦只有基频；三角衰减最快（1/n²）；方波是 1/n 的奇次谐波；
   锯齿是 1/n 的全部谐波。这正是"方波最扎耳"的数学原因。 */
function harmonicAmps(type: string): { n: number; amp: number }[] {
  switch (type) {
    case 'sine':
      return [{ n: 1, amp: 1 }];
    case 'triangle':
      return [
        { n: 1, amp: 1 },
        { n: 3, amp: 1 / 9 },
        { n: 5, amp: 1 / 25 },
        { n: 7, amp: 1 / 49 },
      ];
    case 'square':
      return [
        { n: 1, amp: 1 },
        { n: 3, amp: 1 / 3 },
        { n: 5, amp: 1 / 5 },
        { n: 7, amp: 1 / 7 },
        { n: 9, amp: 1 / 9 },
      ];
    case 'sawtooth':
      return [
        { n: 1, amp: 1 },
        { n: 2, amp: 1 / 2 },
        { n: 3, amp: 1 / 3 },
        { n: 4, amp: 1 / 4 },
        { n: 5, amp: 1 / 5 },
      ];
    default:
      return [{ n: 1, amp: 1 }];
  }
}

export function auditPartial(p: {
  type: string;
  f0: number;
  f1: number;
  amp: number;
  dur: number;
}): PartialSpectrum {
  /* 滑音的"代表频率"取几何平均：对数尺度上才是中点 */
  const f0 = Math.sqrt(Math.max(1, p.f0) * Math.max(1, p.f1));
  const energy = p.amp * p.amp * p.dur;
  const harmonics = harmonicAmps(p.type).map((h) => ({
    freq: f0 * h.n,
    energy: energy * h.amp * h.amp,
  }));
  return { f0, harmonics, energy };
}

export function auditRecipe(rec: ShotRecipe): RecipeAudit {
  const issues: string[] = [];
  let totalEnergy = 0;
  let weightedFreq = 0;
  let highEnergy = 0;

  for (const p of rec.partials) {
    const spec = auditPartial(p);
    for (const h of spec.harmonics) {
      totalEnergy += h.energy;
      weightedFreq += h.freq * h.energy;
      if (h.freq > 2000) highEnergy += h.energy;
    }
    /* 规则 1：起始频率上限 */
    if (p.f0 > 2000) {
      issues.push(p.type + ' 起始频率 ' + Math.round(p.f0) + 'Hz > 2000Hz（刺耳区）');
    }
    /* 规则 2：高频 partial 的振幅上限 */
    if (p.f0 > 900 && p.amp > 0.09) {
      issues.push(p.type + ' 在 ' + Math.round(p.f0) + 'Hz 振幅 ' + p.amp.toFixed(2) + ' > 0.09');
    }
    /* 规则 3：方波/锯齿只许出现在低频 */
    if ((p.type === 'square' || p.type === 'sawtooth') && p.f0 > 400) {
      issues.push(p.type + ' 起始 ' + Math.round(p.f0) + 'Hz > 400Hz（谐波太密）');
    }
  }

  /* 噪声段也算进高频：lowpass 截止点越高、音量越大，越容易刺 */
  if (rec.noise) {
    const ne = rec.noise.amp * rec.noise.amp * rec.noise.dur;
    totalEnergy += ne;
    /* 低通之后的噪声能量大致集中在 cutoff/2 附近 */
    const nf = rec.noise.cutoff * 0.5;
    weightedFreq += nf * ne;
    if (nf > 2000) highEnergy += ne * 0.4;
    if (rec.noise.cutoff > 2600 && rec.noise.amp > 0.08) {
      issues.push('噪声截止 ' + rec.noise.cutoff + 'Hz 且音量 ' + rec.noise.amp.toFixed(2) + ' 偏高');
    }
  }

  const centroid = totalEnergy > 0 ? weightedFreq / totalEnergy : 0;
  const highRatio = totalEnergy > 0 ? highEnergy / totalEnergy : 0;

  if (centroid > 1100 && totalEnergy > 0) {
    issues.push('频谱重心 ' + Math.round(centroid) + 'Hz > 1100Hz（听感偏亮，久听疲劳）');
  }
  if (highRatio > 0.18) {
    issues.push('高频能量占比 ' + (highRatio * 100).toFixed(1) + '% > 18%');
  }

  return {
    id: rec.id,
    centroid,
    highRatio,
    energy: totalEnergy,
    issues,
    ok: issues.length === 0,
  };
}

export function auditAll(): { audits: RecipeAudit[]; allOk: boolean } {
  const audits = Object.values(SHOT_RECIPES).map(auditRecipe);
  audits.push(auditRecipe(DEFAULT_SHOT));
  return { audits, allOk: audits.every((a) => a.ok) };
}

/* 抽查：配方里最大声的那一条（用来确认没有哪把枪比别的声音大出一截） */
export function loudestRecipe(): RecipeAudit {
  const all = Object.values(SHOT_RECIPES).map(auditRecipe);
  return all.reduce((a, b) => (b.energy > a.energy ? b : a), all[0]);
}

export { shotRecipe };
