import { GridWorld } from './GridWorld';
import {
  CELL_SIZE,
  DEBUFF_CONFIG,
  ElementType,
  Material,
  StatusEffects,
} from './types';

export interface BoxBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  onGround: boolean;
}

export function createStatusEffects(): StatusEffects {
  return {
    burning: 0,
    burningTick: 0,
    damageRemainder: 0,
    electrified: 0,
    corroded: 0,
    corrodedTick: 0,
    wet: 0,
    chilled: 0,
    scalded: 0,
    scaldedTick: 0,
  };
}

export function aabbOverlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function boxCollidesWorld(
  world: GridWorld,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const minGx = Math.floor(x / CELL_SIZE);
  const maxGx = Math.floor((x + width - 0.01) / CELL_SIZE);
  const minGy = Math.floor(y / CELL_SIZE);
  const maxGy = Math.floor((y + height - 0.01) / CELL_SIZE);

  for (let gy = minGy; gy <= maxGy; gy++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      if (world.isSolid(gx, gy)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Moves an axis-aligned box body against solid grid cells using separate X/Y sweeps.
 * Includes a small step-up assist (<= 1 cell) when grounded so the player does not snag on 1-cell ledges.
 */
export function moveBoxInWorld(world: GridWorld, body: BoxBody, dt: number): void {
  // Horizontal sweep
  const nextX = body.x + body.vx * dt;
  if (!boxCollidesWorld(world, nextX, body.y, body.width, body.height)) {
    body.x = nextX;
  } else if (
    body.onGround &&
    !boxCollidesWorld(world, nextX, body.y - CELL_SIZE * 2, body.width, body.height)
  ) {
    body.x = nextX;
    body.y -= CELL_SIZE * 2;
  } else {
    body.vx = 0;
  }

  // Vertical sweep
  const travelY = body.vy * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(travelY) / CELL_SIZE));
  const stepY = travelY / steps;
  for (let i = 0; i < steps; i++) {
    const nextY = body.y + stepY;
    if (boxCollidesWorld(world, body.x, nextY, body.width, body.height)) {
      if (stepY > 0) {
        body.y = Math.floor((nextY + body.height - 0.01) / CELL_SIZE) * CELL_SIZE - body.height;
      } else if (stepY < 0) {
        body.y = (Math.floor(nextY / CELL_SIZE) + 1) * CELL_SIZE;
      }
      body.onGround = stepY > 0;
      body.vy = 0;
      return;
    }
    body.y = nextY;
  }
  body.onGround = body.vy >= 0 && boxCollidesWorld(world, body.x, body.y + 0.5, body.width, body.height);
}

export interface MaterialContact {
  inWater: boolean;
  inElectrifiedWater: boolean;
  inFire: boolean;
  inAcid: boolean;
  inOil: boolean;
}

export function sampleMaterialContact(
  world: GridWorld,
  x: number,
  y: number,
  width: number,
  height: number
): MaterialContact {
  const result: MaterialContact = {
    inWater: false,
    inElectrifiedWater: false,
    inFire: false,
    inAcid: false,
    inOil: false,
  };

  const minGx = Math.floor(x / CELL_SIZE);
  const maxGx = Math.floor((x + width - 0.01) / CELL_SIZE);
  const minGy = Math.floor(y / CELL_SIZE);
  const maxGy = Math.floor((y + height - 0.01) / CELL_SIZE);

  for (let gy = minGy; gy <= maxGy; gy++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      if (!world.inBounds(gx, gy)) continue;
      const mat = world.get(gx, gy);
      if (mat === Material.WATER) {
        result.inWater = true;
        if (world.electrified[world.idx(gx, gy)] > 0) {
          result.inElectrifiedWater = true;
        }
      } else if (mat === Material.FIRE) {
        result.inFire = true;
      } else if (mat === Material.ACID) {
        result.inAcid = true;
      } else if (mat === Material.OIL) {
        result.inOil = true;
      }
    }
  }
  return result;
}

export function applyElementStatus(statuses: StatusEffects, element: ElementType): void {
  if (element === 'fire') {
    if (statuses.wet > 0) {
      // Wet extinguishes fire instead of burning
      statuses.wet = Math.max(0, statuses.wet - 0.5);
      return;
    }
    statuses.burning = DEBUFF_CONFIG.burning.duration;
  } else if (element === 'water') {
    statuses.wet = DEBUFF_CONFIG.wet.duration;
    statuses.burning = 0;
  } else if (element === 'acid') {
    statuses.corroded = DEBUFF_CONFIG.corroded.duration;
  } else if (element === 'electric') {
    statuses.electrified = DEBUFF_CONFIG.electrified.duration;
  } else if (element === 'ice') {
    /* 冰会浇灭火：附着冰的同时清掉燃烧，否则"冰+火"会自相矛盾 */
    statuses.chilled = DEBUFF_CONFIG.chilled.duration;
    statuses.burning = 0;
  } else if (element === 'steam') {
    /* 蒸汽烫伤：持续小伤害，不减速 */
    statuses.scalded = DEBUFF_CONFIG.scalded.duration;
    statuses.wet = 0;
  }
}

export interface DebuffTickResult {
  damage: number;
  speedMultiplier: number;
  lastSource: string | null;
}

/**
 * Advances active status effects and environmental material contacts for one frame.
 */
export function tickStatusEffects(
  statuses: StatusEffects,
  contact: MaterialContact,
  dt: number
): DebuffTickResult {
  if (contact.inWater) {
    statuses.wet = DEBUFF_CONFIG.wet.duration;
    statuses.burning = 0;
  }
  if (contact.inFire && !contact.inWater) {
    statuses.burning = DEBUFF_CONFIG.burning.duration;
  }
  if (contact.inAcid) {
    statuses.corroded = DEBUFF_CONFIG.corroded.duration;
  }
  if (contact.inElectrifiedWater) {
    statuses.electrified = DEBUFF_CONFIG.electrified.duration;
  }

  let damage = 0;
  let lastSource: string | null = null;

  const wetTime = Math.min(dt, statuses.wet);
  if (statuses.wet > 0) {
    statuses.wet = Math.max(0, statuses.wet - dt);
  }

  if (statuses.burning > 0) {
    statuses.burning = Math.max(0, statuses.burning - dt);
    statuses.burningTick += dt;
    while (statuses.burningTick >= DEBUFF_CONFIG.burning.tickInterval) {
      statuses.burningTick -= DEBUFF_CONFIG.burning.tickInterval;
      damage += DEBUFF_CONFIG.burning.damagePerTick;
      lastSource = '火焰灼烧';
    }
  } else {
    statuses.burningTick = 0;
  }

  if (statuses.corroded > 0) {
    statuses.corroded = Math.max(0, statuses.corroded - dt);
    statuses.corrodedTick += dt;
    while (statuses.corrodedTick >= DEBUFF_CONFIG.corroded.tickInterval) {
      statuses.corrodedTick -= DEBUFF_CONFIG.corroded.tickInterval;
      damage += DEBUFF_CONFIG.corroded.damagePerTick;
      lastSource = '强酸腐蚀';
    }
  } else {
    statuses.corrodedTick = 0;
  }

  /* 烫伤：和燃烧同构，但伤害更低、时长更短 —— 蒸汽是消耗不是主输出 */
  if (statuses.scalded > 0) {
    statuses.scalded = Math.max(0, statuses.scalded - dt);
    statuses.scaldedTick += dt;
    while (statuses.scaldedTick >= DEBUFF_CONFIG.scalded.tickInterval) {
      statuses.scaldedTick -= DEBUFF_CONFIG.scalded.tickInterval;
      damage += DEBUFF_CONFIG.scalded.damagePerTick;
      lastSource = '蒸汽烫伤';
    }
  } else {
    statuses.scaldedTick = 0;
  }

  let speedMultiplier = 1;
  /* 冰缓：只减速、不掉血。与电的减速取较小值，不叠加（叠加会让敌人几乎动不了） */
  if (statuses.chilled > 0) {
    statuses.chilled = Math.max(0, statuses.chilled - dt);
    speedMultiplier = Math.min(speedMultiplier, DEBUFF_CONFIG.chilled.speedMultiplier);
  }
  if (statuses.electrified > 0) {
    const activeTime = Math.min(dt, statuses.electrified);
    statuses.electrified -= activeTime;
    const wetOverlap = Math.min(wetTime, activeTime);
    const weightedTime = activeTime + wetOverlap * (DEBUFF_CONFIG.wet.electricMultiplier - 1);
    damage += DEBUFF_CONFIG.electrified.damagePerFrame * 60 * weightedTime * 0.25;
    speedMultiplier = Math.min(speedMultiplier, DEBUFF_CONFIG.electrified.speedMultiplier);
    lastSource = '高压感电';
  }

  return { damage, speedMultiplier, lastSource };
}

// Carry sub-HP status damage between frames, after difficulty scaling.
export function consumeStatusDamage(status: StatusEffects, amount: number): number {
  const total = status.damageRemainder + amount;
  const whole = Math.floor(total + 1e-9);
  status.damageRemainder = Math.max(0, total - whole);
  return whole;
}

// Entry distance along a unit ray, or Infinity when it misses the box.
export function rayBoxDistance(
  x: number, y: number, dx: number, dy: number,
  left: number, top: number, width: number, height: number
): number {
  let near = 0;
  let far = Infinity;
  for (const [origin, direction, min, max] of [
    [x, dx, left, left + width], [y, dy, top, top + height],
  ]) {
    if (direction === 0) {
      if (origin < min || origin > max) return Infinity;
    } else {
      const a = (min - origin) / direction;
      const b = (max - origin) / direction;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
  }
  return near <= far ? near : Infinity;
}

export interface RaycastHit {
  hit: boolean;
  x: number;
  y: number;
  gx: number;
  gy: number;
  material: Material;
  distance: number;
  normalX: number;
  normalY: number;
}

export function raycastWorld(
  world: GridWorld,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  maxDist: number
): RaycastHit {
  let gx = Math.floor(x0 / CELL_SIZE);
  let gy = Math.floor(y0 / CELL_SIZE);
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const strideX = dx === 0 ? Infinity : CELL_SIZE / Math.abs(dx);
  const strideY = dy === 0 ? Infinity : CELL_SIZE / Math.abs(dy);
  let crossX = dx === 0 ? Infinity : ((gx + Number(dx > 0)) * CELL_SIZE - x0) / dx;
  let crossY = dy === 0 ? Infinity : ((gy + Number(dy > 0)) * CELL_SIZE - y0) / dy;
  let distance = 0;
  let normalX = 0;
  let normalY = 0;
  while (distance <= maxDist) {
    if (world.isSolid(gx, gy)) {
      // Keep impact coordinates inside the hit cell, including left/up shots.
      const x = Math.min((gx + 1) * CELL_SIZE - 1e-7, Math.max(gx * CELL_SIZE, x0 + dx * distance));
      const y = Math.min((gy + 1) * CELL_SIZE - 1e-7, Math.max(gy * CELL_SIZE, y0 + dy * distance));
      return { hit: true, x, y, gx, gy, material: world.get(gx, gy), distance, normalX, normalY };
    }
    distance = Math.min(crossX, crossY);
    normalX = crossX === distance ? -stepX : 0;
    normalY = crossY === distance ? -stepY : 0;
    if (normalX) { gx += stepX; crossX += strideX; }
    if (normalY) { gy += stepY; crossY += strideY; }
  }
  const x = x0 + dx * maxDist;
  const y = y0 + dy * maxDist;
  gx = Math.floor(x / CELL_SIZE);
  gy = Math.floor(y / CELL_SIZE);
  return { hit: false, x, y, gx, gy, material: world.get(gx, gy), distance: maxDist, normalX: 0, normalY: 0 };
}
