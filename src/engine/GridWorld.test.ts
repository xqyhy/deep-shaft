import { describe, expect, it } from 'vitest';
import { GridWorld } from './GridWorld';
import { Material } from './types';

describe('GridWorld', () => {
  it('generates deterministic caves for the same seed', () => {
    const a = new GridWorld();
    const b = new GridWorld();
    a.generate(123456, 1);
    b.generate(123456, 1);

    expect(a.spawnCell).toEqual(b.spawnCell);
    expect(a.portalCell).toEqual(b.portalCell);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
  });

  it('always guarantees connectivity from spawn to portal across many seeds', () => {
    const world = new GridWorld();
    for (let seed = 1; seed <= 20; seed++) {
      world.generate(seed * 997, (seed % 3) + 1);
      expect(
        world.isConnected(world.spawnCell.x, world.spawnCell.y, world.portalCell.x, world.portalCell.y)
      ).toBe(true);
    }
  });

  it('destroys DIRT in radius while keeping BEDROCK intact', () => {
    const world = new GridWorld();
    world.generate(42, 1);
    // Place dirt right next to bedrock border (border is 4 cells thick)
    world.set(4, 4, Material.DIRT);
    world.set(5, 4, Material.DIRT);

    const destroyed = world.destroyCircle(4, 4, 2);
    expect(destroyed).toBeGreaterThanOrEqual(2);
    expect(world.get(4, 4)).toBe(Material.EMPTY);
    expect(world.get(3, 4)).toBe(Material.BEDROCK);
    expect(world.get(0, 0)).toBe(Material.BEDROCK);
  });
});
