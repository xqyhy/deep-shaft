import { describe, expect, it } from 'vitest';
import { createModCopy } from '../data/mods';
import { WEAPON_BY_ID } from '../data/weapons';
import { compileSlots, MAX_RECURSION_DEPTH } from './WeaponCompiler';

describe('WeaponCompiler', () => {
  it('compiles starter oil + trigger + fire combo properly', () => {
    const gatling = WEAPON_BY_ID.gatling;
    const slots = [
      createModCopy('mod_oil'),
      createModCopy('mod_trigger'),
      createModCopy('mod_fire'),
      null,
    ];

    const res = compileSlots(gatling, slots);
    expect(res.totalManaCost).toBe(1 + 1 + 2 + 1);
    expect(res.spec.elements).toEqual(['oil']);
    expect(res.spec.onHitPayload).toBeDefined();
    expect(res.spec.onHitPayload?.elements).toEqual(['fire']);
    expect(res.maxDepth).toBe(1);
    expect(res.depthExceeded).toBe(false);
  });

  it('caps recursion at depth >= 3 and downgrades excess triggers safely', () => {
    const rpg = WEAPON_BY_ID.rpg;
    const slots = [
      createModCopy('mod_trigger'),
      createModCopy('mod_trigger'),
      createModCopy('mod_trigger'),
      createModCopy('mod_trigger'),
      createModCopy('mod_fire'),
    ];

    const res = compileSlots(rpg, slots);
    expect(res.maxDepth).toBe(MAX_RECURSION_DEPTH);
    expect(res.depthExceeded).toBe(true);

    // Traverse payload chain to confirm depth does not exceed MAX_RECURSION_DEPTH
    let depth = 0;
    let cur = res.spec;
    while (cur.onHitPayload) {
      depth++;
      cur = cur.onHitPayload;
    }
    expect(depth).toBe(MAX_RECURSION_DEPTH);
    expect(cur.elements).toContain('fire');
  });

  it('accumulates modifier stats and preserves railgun innate electric', () => {
    const railgun = WEAPON_BY_ID.railgun;
    const slots = [
      createModCopy('mod_double'),
      createModCopy('mod_bounce'),
      createModCopy('mod_big'),
      null,
      null,
    ];

    const res = compileSlots(railgun, slots);
    expect(res.spec.elements).toEqual(['electric']);
    expect(res.spec.count).toBe(2);
    expect(res.spec.bounces).toBe(2);
    expect(res.spec.radius).toBeCloseTo(1.5);
    expect(res.spec.spread).toBe(6);
  });

  it('dual-element mods put both elements on one bullet', () => {
    const pistol = WEAPON_BY_ID.pistol;
    const res = compileSlots(pistol, [createModCopy('mod_dual_steam'), null, null, null, null]);
    /* 一发带 水+火 → 自己就能触发【蒸汽】反应 */
    expect(res.spec.elements).toContain('water');
    expect(res.spec.elements).toContain('fire');
    expect(res.spec.elements.length).toBe(2);
  });

  it('catalyst multiplies reaction damage without changing elements', () => {
    const pistol = WEAPON_BY_ID.pistol;
    const plain = compileSlots(pistol, [createModCopy('mod_dual_steam'), null, null, null, null]);
    const buffed = compileSlots(pistol, [
      createModCopy('mod_dual_steam'),
      createModCopy('mod_catalyst'),
      null,
      null,
      null,
    ]);
    expect(plain.spec.reactionBonus).toBeUndefined();
    expect(buffed.spec.reactionBonus).toBeCloseTo(1.35, 2);
    /* 元素一个不多一个不少 —— 催化只放大已发生的反应 */
    expect(buffed.spec.elements.sort().join(',')).toBe(plain.spec.elements.sort().join(','));
  });

  it('two catalysts stack multiplicatively', () => {
    const pistol = WEAPON_BY_ID.pistol;
    const res = compileSlots(pistol, [
      createModCopy('mod_catalyst'),
      createModCopy('mod_catalyst'),
      null,
      null,
      null,
    ]);
    expect(res.spec.reactionBonus).toBeCloseTo(1.35 * 1.35, 3);
  });
});