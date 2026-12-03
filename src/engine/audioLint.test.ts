import { describe, expect, it } from 'vitest';
import { auditAll, auditRecipe, loudestRecipe } from './audioLint';
import { DEFAULT_SHOT, SHOT_RECIPES, shotRecipe } from '../data/shotRecipes';
import { WEAPONS } from '../data/weapons';

/* "音效不要太难听、不要刺耳" 的机器可判据。
   这些断言守的是真实发声参数 —— 因为 playShoot 和 audioLint 读同一份配方。 */
describe('AudioLint', () => {
  it('every weapon has a recipe', () => {
    for (const w of WEAPONS) {
      const r = shotRecipe(w.id);
      expect(r !== undefined).toBe(true);
      expect(r.id.length).toBeGreaterThan(0);
    }
  });

  it('no recipe is harsh (centroid, high-frequency ratio, wave whitelist)', () => {
    const { audits, allOk } = auditAll();
    const bad = audits.filter((a) => !a.ok);
    /* 失败时把具体问题打出来，否则很难定位是哪把枪 */
    if (bad.length > 0) {
      console.log(bad.map((b) => 'AUDIO ' + b.id + ': ' + b.issues.join(' | ')).join('\n'));
    }
    expect(bad.length).toBe(0);
    expect(allOk).toBe(true);
  });

  it('centroid stays below 1100Hz for every shot', () => {
    for (const rec of Object.values(SHOT_RECIPES)) {
      expect(auditRecipe(rec).centroid).toBeLessThan(1100);
    }
  });

  it('high-frequency energy stays under 18%', () => {
    for (const rec of Object.values(SHOT_RECIPES)) {
      expect(auditRecipe(rec).highRatio).toBeLessThan(0.18);
    }
  });

  it('no partial starts above the 2kHz harshness band', () => {
    for (const rec of Object.values(SHOT_RECIPES)) {
      for (const p of rec.partials) expect(p.f0).toBeLessThanOrEqual(2000);
    }
  });

  it('square and sawtooth only appear in the low band', () => {
    for (const rec of Object.values(SHOT_RECIPES)) {
      for (const p of rec.partials) {
        if (p.type === 'square' || p.type === 'sawtooth') expect(p.f0).toBeLessThanOrEqual(400);
      }
    }
  });

  it('no single shot exceeds an absolute loudness ceiling', () => {
    /* 这里【不】要求所有枪一样响 —— 加特林每秒 15 发，本就该比
       每秒 1 发的火箭筒单发轻得多，强行拉平会毁掉手感。
       要守的是"没有任何一发响到炸耳朵"：绝对振幅上限 + 总能量上限。 */
    for (const rec of Object.values(SHOT_RECIPES)) {
      for (const p of rec.partials) expect(p.amp).toBeLessThanOrEqual(0.25);
      expect(auditRecipe(rec).energy).toBeLessThan(0.05);
    }
    /* 火箭筒确实是最重的那一发 —— 这是设计意图，不是缺陷 */
    expect(loudestRecipe().id).toBe('rpg');
  });

  it('the lint actually rejects a harsh recipe', () => {
    /* 反向验证：造一条明显刺耳的配方，lint 必须报错。
       没有这条，"全部通过"可能只是因为检查器什么都没查。 */
    const harsh = {
      id: 'harsh',
      partials: [{ type: 'square' as const, f0: 3200, f1: 2400, amp: 0.3, dur: 0.2, at: 0 }],
    };
    const a = auditRecipe(harsh);
    expect(a.ok).toBe(false);
    expect(a.issues.length).toBeGreaterThan(0);
  });

  it('the lint accepts a deliberately soft recipe', () => {
    const soft = {
      id: 'soft',
      partials: [{ type: 'sine' as const, f0: 220, f1: 120, amp: 0.12, dur: 0.1, at: 0 }],
    };
    expect(auditRecipe(soft).ok).toBe(true);
  });

  it('default fallback is also clean', () => {
    expect(auditRecipe(DEFAULT_SHOT).ok).toBe(true);
  });
});
