import { BulletSpec, CompileResult, WeaponDef, WeaponMod } from './types';

export const MAX_RECURSION_DEPTH = 3;

export function compileSlots(
  weapon: WeaponDef,
  slots: (WeaponMod | null)[],
  depth = 0
): CompileResult {
  const spec: BulletSpec = {
    elements: depth === 0 && weapon.innateElectric ? ['electric'] : [],
    count: depth === 0 ? weapon.basePellets : 1,
    bounces: 0,
    radius: 1,
    spread: depth === 0 ? weapon.baseSpread : 8,
  };

  let totalManaCost = depth === 0 ? weapon.baseManaCost : 0;
  let maxDepth = depth;
  let depthExceeded = false;

  for (let i = 0; i < slots.length; i++) {
    const mod = slots[i];
    if (!mod) continue;

    totalManaCost += mod.manaCost;

    if (mod.type === 'element' && mod.element) {
      if (!spec.elements.includes(mod.element)) {
        spec.elements.push(mod.element);
      }
      /* 双元素弹头：第二个元素也塞进去，于是一发就能凑出反应 */
      if (mod.extraElement && !spec.elements.includes(mod.extraElement)) {
        spec.elements.push(mod.extraElement);
      }
      continue;
    }

    if (mod.type === 'modifier' && mod.modifier) {
      if (mod.modifier.extraCount) spec.count += mod.modifier.extraCount;
      if (mod.modifier.bounces) spec.bounces += mod.modifier.bounces;
      if (mod.modifier.radiusScale) spec.radius *= mod.modifier.radiusScale;
      if (mod.modifier.spreadAdd) spec.spread += mod.modifier.spreadAdd;
      if (mod.modifier.reactionBonus) {
        spec.reactionBonus = (spec.reactionBonus ?? 1) * mod.modifier.reactionBonus;
      }
      continue;
    }

    if (mod.type === 'trigger') {
      if (depth >= MAX_RECURSION_DEPTH) {
        // Depth limit reached: downgrade trigger to plain element mod (keep element if any, drop trigger)
        depthExceeded = true;
        if (mod.element && !spec.elements.includes(mod.element)) {
          spec.elements.push(mod.element);
        }
        continue;
      }

      const remaining = slots.slice(i + 1);
      const hasPayloadMods = remaining.some((m) => m !== null);
      if (hasPayloadMods) {
        const child = compileSlots(weapon, remaining, depth + 1);
        spec.onHitPayload = child.spec;
        totalManaCost += child.totalManaCost;
        maxDepth = Math.max(maxDepth, child.maxDepth);
        depthExceeded = depthExceeded || child.depthExceeded;
      }
      break;
    }
  }

  return {
    spec,
    totalManaCost,
    maxDepth,
    depthExceeded,
  };
}
