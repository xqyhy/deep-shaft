import { describe, expect, it } from 'vitest';
import {
  applyElementStatus,
  createStatusEffects,
  moveBoxInWorld,
  raycastWorld,
  sampleMaterialContact,
  tickStatusEffects,
} from './CombatUtils';
import { GridWorld } from './GridWorld';
import { CELL_SIZE, Material } from './types';

function flatWorld(): GridWorld {
  const w = new GridWorld();
  w.cells.fill(Material.EMPTY);
  for (let x = 0; x < w.width; x++) {
    w.set(x, 0, Material.BEDROCK);
    w.set(x, w.height - 1, Material.BEDROCK);
    w.set(x, 50, Material.DIRT);
  }
  for (let y = 0; y < w.height; y++) {
    w.set(0, y, Material.BEDROCK);
    w.set(w.width - 1, y, Material.BEDROCK);
  }
  return w;
}

describe('CombatUtils', () => {
  it('stops falling box on solid floor and sets onGround', () => {
    const world = flatWorld();
    const body = {
      x: 20 * CELL_SIZE,
      y: 50 * CELL_SIZE - 20 - 16,
      vx: 0,
      vy: 300,
      width: 14,
      height: 20,
      onGround: false,
    };

    for (let i = 0; i < 10; i++) {
      moveBoxInWorld(world, body, 1 / 60);
    }

    expect(body.onGround).toBe(true);
    expect(body.y + body.height).toBeCloseTo(50 * CELL_SIZE, 3);
    expect(body.vy).toBe(0);
  });

  it('extinguishes fire with water and amplifies electric damage when wet', () => {
    const statuses = createStatusEffects();
    applyElementStatus(statuses, 'fire');
    expect(statuses.burning).toBeGreaterThan(0);

    applyElementStatus(statuses, 'water');
    expect(statuses.burning).toBe(0);
    expect(statuses.wet).toBeGreaterThan(0);

    applyElementStatus(statuses, 'electric');
    const wetRes = tickStatusEffects(
      statuses,
      { inWater: false, inElectrifiedWater: false, inFire: false, inAcid: false, inOil: false },
      1 / 60
    );

    const dryStatuses = createStatusEffects();
    applyElementStatus(dryStatuses, 'electric');
    const dryRes = tickStatusEffects(
      dryStatuses,
      { inWater: false, inElectrifiedWater: false, inFire: false, inAcid: false, inOil: false },
      1 / 60
    );

    expect(wetRes.damage).toBeCloseTo(dryRes.damage * 2, 3);
    expect(wetRes.speedMultiplier).toBeLessThan(1);
  });

  it('detects electrified water contact and stops raycast on dirt', () => {
    const world = flatWorld();
    world.set(15, 49, Material.WATER);
    world.electrified[world.idx(15, 49)] = 10;

    const contact = sampleMaterialContact(world, 15 * CELL_SIZE, 49 * CELL_SIZE, 8, 8);
    expect(contact.inWater).toBe(true);
    expect(contact.inElectrifiedWater).toBe(true);

    const ray = raycastWorld(world, 10 * CELL_SIZE, 40 * CELL_SIZE, 0, 1, 200);
    expect(ray.hit).toBe(true);
    expect(ray.gy).toBe(50);
  });
});
