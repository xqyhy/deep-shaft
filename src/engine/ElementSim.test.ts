import { describe, expect, it } from 'vitest';
import { ElementSim } from './ElementSim';
import { GridWorld } from './GridWorld';
import { Material } from './types';

function emptyWorld(): GridWorld {
  const world = new GridWorld();
  world.cells.fill(Material.EMPTY);
  for (let x = 0; x < world.width; x++) {
    world.set(x, 0, Material.BEDROCK);
    world.set(x, world.height - 1, Material.BEDROCK);
  }
  for (let y = 0; y < world.height; y++) {
    world.set(0, y, Material.BEDROCK);
    world.set(world.width - 1, y, Material.BEDROCK);
  }
  return world;
}

describe('ElementSim', () => {
  it('floats OIL above WATER', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    const yBot = world.height - 2;
    const yTop = world.height - 3;
    world.set(20, yTop, Material.WATER);
    world.set(20, yBot, Material.OIL);

    sim.step(world, () => 0.5);
    expect(world.get(20, yTop)).toBe(Material.OIL);
    expect(world.get(20, yBot)).toBe(Material.WATER);
  });

  it('triggers oil + fire deflagration and destroys nearby dirt', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    world.set(30, 50, Material.FIRE, 20);
    world.set(31, 50, Material.OIL);
    world.set(32, 50, Material.DIRT);

    const explosions = sim.step(world, () => 0.5);
    expect(explosions.length).toBeGreaterThan(0);
    expect(world.get(31, 50)).toBe(Material.FIRE);
    expect(world.get(32, 50)).toBe(Material.EMPTY);
  });

  it('neutralizes water + fire into steam', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    world.set(40, 50, Material.FIRE, 20);
    world.set(41, 50, Material.WATER);

    sim.step(world, () => 0.5);
    expect(world.get(40, 50)).toBe(Material.STEAM);
    expect(world.get(41, 50)).toBe(Material.STEAM);
  });

  it('corrodes dirt with acid and consumes acid', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    world.set(50, 50, Material.ACID);
    world.set(50, 51, Material.DIRT);

    // rng returns 0.1 (< 0.22 corrosion threshold)
    sim.step(world, () => 0.1);
    expect(world.get(50, 51)).toBe(Material.EMPTY);
    expect(world.get(50, 50)).toBe(Material.EMPTY);
  });

  it('flood-fills connected water via BFS electrification', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    for (let x = 10; x <= 20; x++) {
      world.set(x, 80, Material.WATER);
    }
    // Disconnected water cell
    world.set(30, 80, Material.WATER);

    const count = sim.electrifyWater(world, 10, 80, 2);
    expect(count).toBe(11);
    expect(world.electrified[world.idx(20, 80)]).toBe(15);
    expect(world.electrified[world.idx(30, 80)]).toBe(0);
  });

  it('ignites flammable WOOD when adjacent to FIRE and puts settled chunks to sleep', () => {
    const world = emptyWorld();
    const sim = new ElementSim();
    world.set(45, 50, Material.FIRE, 20);
    world.set(46, 50, Material.WOOD);

    sim.step(world, () => 0.05);
    expect(world.get(46, 50)).toBe(Material.FIRE);

    // Clear all active elements and step twice -> all chunks should sleep
    world.cells.fill(Material.EMPTY);
    sim.step(world, () => 0.5);
    sim.step(world, () => 0.5);
    expect(world.activeChunks.some((v) => v !== 0)).toBe(false);
  });
});
