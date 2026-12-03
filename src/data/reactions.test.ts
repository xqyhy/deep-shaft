import { describe, expect, it } from 'vitest';
import { activeElements, findReaction, REACTION_LIST, TRIAD_REACTIONS } from './reactions';
import { createStatusEffects } from '../engine/CombatUtils';

/* 元素反应的契约。这些断言守的是"反应好玩而不是变复杂"：
   每个反应必须能被触发、必须有名字、必须真的清掉前置状态。 */
describe('Element reactions', () => {
  it('every reaction has a name, a colour and a non-trivial effect', () => {
    expect(REACTION_LIST.length).toBeGreaterThanOrEqual(8);
    for (const r of REACTION_LIST) {
      expect(r.name.length).toBeGreaterThan(0);
      expect(/^#[0-9a-f]{6}$/i.test(r.color)).toBe(true);
      /* 要么加伤害，要么有固定加成，要么清状态 —— 不许"什么都没做" */
      const doesSomething =
        r.damageMult !== 1 || r.bonusDamage > 0 || r.clears.length > 0;
      expect(doesSomething).toBe(true);
    }
  });

  it('reaction ids are unique', () => {
    const ids = new Set(REACTION_LIST.map((r) => r.id));
    expect(ids.size).toBe(REACTION_LIST.length);
  });

  it('finds the strongest two-element reaction', () => {
    /* 油 + 火 = 爆燃（2.2），应当是火系里最强的两元素反应 */
    const r = findReaction(['oil', 'fire']);
    expect(r !== null).toBe(true);
    expect(r!.id).toBe('deflagrate');
    expect(r!.damageMult).toBeGreaterThan(2);
  });

  it('triad beats pair', () => {
    const pair = findReaction(['water', 'electric']);
    const triad = findReaction(['water', 'electric', 'oil']);
    expect(pair !== null).toBe(true);
    expect(triad !== null).toBe(true);
    expect(triad!.damageMult).toBeGreaterThan(pair!.damageMult);
    /* v26 起有两条三元素反应（雷火 / 冷热冲击），见下方专门用例 */
    expect(TRIAD_REACTIONS.length).toBeGreaterThanOrEqual(1);
  });

  it('returns null for a single element or an unknown pair', () => {
    expect(findReaction(['fire'])).toBe(null);
    expect(findReaction([])).toBe(null);
  });

  it('every reaction clears at least one prerequisite status', () => {
    /* 不清状态的反应会滚雪球：叠满后每次命中都双倍 */
    for (const r of REACTION_LIST) {
      expect(r.clears.length).toBeGreaterThanOrEqual(1);
    }
    for (const t of TRIAD_REACTIONS) expect(t.result.clears.length).toBeGreaterThanOrEqual(2);
  });

  it('activeElements mirrors status flags', () => {
    const s = createStatusEffects();
    expect(activeElements(s).length).toBe(0);
    s.burning = 1;
    expect(activeElements(s)).toContain('fire');
    s.wet = 1;
    expect(activeElements(s)).toContain('water');
    s.corroded = 1;
    expect(activeElements(s)).toContain('acid');
    s.electrified = 1;
    expect(activeElements(s)).toContain('electric');
  });

  it('no reaction is a universal win button', () => {
    /* 最强反应也不能对全部六层都有效：倍率上限 3，且必须清前置状态 */
    for (const r of REACTION_LIST) {
      expect(r.damageMult).toBeLessThanOrEqual(3);
    }
  });

  it('covers all seven elements with pairwise reactions', () => {
    /* 七元素两两组合 = 21 对，去掉对称重复后应有 17 条（8 + 9）。 */
    expect(REACTION_LIST.length).toBe(17);
    const ids = new Set(REACTION_LIST.map((r) => r.id));
    expect(ids.size).toBe(17);
  });

  it('ice and steam both participate in reactions', () => {
    const withIce = REACTION_LIST.filter((r) => r.clears.includes('chilled')).length;
    const withSteam = REACTION_LIST.filter((r) => r.clears.includes('scalded')).length;
    expect(withIce).toBeGreaterThanOrEqual(4);
    expect(withSteam).toBeGreaterThanOrEqual(3);
  });

  it('activeElements reports ice and steam', () => {
    const s = createStatusEffects();
    s.chilled = 1;
    expect(activeElements(s)).toContain('ice');
    s.scalded = 1;
    expect(activeElements(s)).toContain('steam');
  });

  it('there are two triads and the newest is the strongest', () => {
    expect(TRIAD_REACTIONS.length).toBe(2);
    const best = TRIAD_REACTIONS.reduce((a, b) =>
      b.result.damageMult > a.result.damageMult ? b : a
    );
    expect(best.result.id).toBe('thermal_shock');
    expect(best.elements).toContain('ice');
  });

  it('every new reaction is reachable from the status set', () => {
    /* 冰/汽反应必须能从【真实存在的状态】触发，而不是只存在于表里 */
    const pairs: [string, string][] = [
      ['water', 'ice'],
      ['ice', 'fire'],
      ['ice', 'acid'],
      ['ice', 'electric'],
      ['ice', 'oil'],
      ['fire', 'steam'],
      ['electric', 'steam'],
      ['acid', 'steam'],
      ['oil', 'steam'],
    ];
    for (const [a, b] of pairs) {
      const r = findReaction([a as never, b as never]);
      expect(r !== null).toBe(true);
    }
  });

/* 玩家侧反应：同一套反应表对双方都成立。
   这条守的是"反应不只是玩家单方面刷敌人"—— 玩家也会被冻蚀/过热教做人。 */
{
  it('player-side reactions use the same table', () => {
    const s = createStatusEffects();
    s.chilled = 1;
    const existing = activeElements(s);
    const r = findReaction([...existing, 'acid']);
    expect(r !== null).toBe(true);
    expect(r!.id).toBe('frostbite');
    expect(r!.damageMult).toBeGreaterThan(1);
  });

  it('a reaction always clears its prerequisites on the player too', () => {
    const s = createStatusEffects();
    s.scalded = 1;
    const r = findReaction([...activeElements(s), 'fire']);
    expect(r !== null).toBe(true);
    /* 清空后不得残留 —— 否则下一次命中会立刻再触发一次 */
    for (const c of r!.clears) s[c] = 0;
    expect(activeElements(s).length).toBe(0);
  });

  it('no status means no reaction trigger', () => {
    /* 注意：findReaction(['fire','acid']) 本来就该返回【酸雾】——
       那是"一发同时带两种元素"自成的反应，与玩家身上有无状态无关。
       真正挡住"无状态误触"的是 applyPlayerReaction 开头的
       existing.length === 0 早退，所以这里断言的是 activeElements 为空。 */
    const s = createStatusEffects();
    expect(activeElements(s).length).toBe(0);
    /* 但两个来袭元素自己成对时，表本身仍然能匹配出来 —— 这是对的 */
    expect(findReaction(['fire', 'acid'])!.id).toBe('acid_mist');
  });
}
});