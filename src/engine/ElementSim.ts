import { CHUNK_SIZE, GridWorld } from './GridWorld';
import { GRID_HEIGHT, GRID_WIDTH, isDestructibleMaterial, isSolidMaterial, Material } from './types';

export interface ElementExplosion {
  gx: number;
  gy: number;
  radius: number;
  damage: number;
}

export class ElementSim {
  private tickCount = 0;
  private readonly moved: Uint8Array;
  private readonly bfsQueue: Int32Array;
  private readonly bfsVisited: Uint8Array;
  private readonly stepChunks: Uint8Array;

  constructor() {
    const size = GRID_WIDTH * GRID_HEIGHT;
    const chunkCount = Math.ceil(GRID_WIDTH / CHUNK_SIZE) * Math.ceil(GRID_HEIGHT / CHUNK_SIZE);
    this.moved = new Uint8Array(size);
    this.bfsQueue = new Int32Array(size);
    this.bfsVisited = new Uint8Array(size);
    this.stepChunks = new Uint8Array(chunkCount);
  }

  /**
   * Advances cellular automata by 1 simulation tick (invoked at 30 FPS / every 2 render frames).
   * Uses chunk-based active region culling so settled/empty areas cost zero CPU.
   */
  step(world: GridWorld, rng: () => number = Math.random): ElementExplosion[] {
    this.tickCount++;
    const explosions: ElementExplosion[] = [];
    const { width, height, chunksX, chunksY, cells, electrified, activeChunks, electrifiedChunks } =
      world;

    let anyChanged = false;

    // 1. Decay electrified water timers ONLY inside chunks known to have charge
    for (let cy = 0; cy < chunksY; cy++) {
      for (let cx = 0; cx < chunksX; cx++) {
        const cIdx = cy * chunksX + cx;
        if (!electrifiedChunks[cIdx]) continue;
        const x0 = cx * CHUNK_SIZE;
        const y0 = cy * CHUNK_SIZE;
        const x1 = Math.min(width, x0 + CHUNK_SIZE);
        const y1 = Math.min(height, y0 + CHUNK_SIZE);
        let stillCharged = false;
        for (let y = y0; y < y1; y++) {
          const row = y * width;
          for (let x = x0; x < x1; x++) {
            const i = row + x;
            if (electrified[i] > 0) {
              electrified[i]--;
              anyChanged = true;
              if (electrified[i] > 0) stillCharged = true;
            }
          }
        }
        electrifiedChunks[cIdx] = stillCharged ? 1 : 0;
      }
    }

    // 2. Snapshot active chunks and clear for next tick
    this.stepChunks.set(activeChunks);
    activeChunks.fill(0);

    const leftToRight = (this.tickCount & 1) === 0;

    // 3. Bottom-to-top chunk & cell traversal, skipping sleeping chunks
    for (let cy = chunksY - 1; cy >= 0; cy--) {
      const startCx = leftToRight ? 0 : chunksX - 1;
      const endCx = leftToRight ? chunksX : -1;
      const stepCx = leftToRight ? 1 : -1;

      for (let cx = startCx; cx !== endCx; cx += stepCx) {
        if (!this.stepChunks[cy * chunksX + cx]) continue;

        const minY = Math.max(1, cy * CHUNK_SIZE);
        const maxY = Math.min(height - 2, (cy + 1) * CHUNK_SIZE - 1);
        const minX = Math.max(1, cx * CHUNK_SIZE);
        const maxX = Math.min(width - 2, (cx + 1) * CHUNK_SIZE - 1);

        // Clear moved flags only for this active chunk
        for (let y = minY; y <= maxY; y++) {
          const row = y * width;
          for (let x = minX; x <= maxX; x++) {
            this.moved[row + x] = 0;
          }
        }

        for (let y = maxY; y >= minY; y--) {
          const sx = leftToRight ? minX : maxX;
          const ex = leftToRight ? maxX + 1 : minX - 1;
          const stepX = leftToRight ? 1 : -1;

          for (let x = sx; x !== ex; x += stepX) {
            const i = y * width + x;
            if (this.moved[i]) continue;

            const mat = cells[i] as Material;
            if (mat === Material.EMPTY || isSolidMaterial(mat)) {
              continue;
            }

            let changed = false;
            if (mat === Material.WATER) {
              changed = this.stepWater(world, x, y, rng);
            } else if (mat === Material.OIL) {
              changed = this.stepOil(world, x, y, explosions, rng);
            } else if (mat === Material.ACID) {
              changed = this.stepAcid(world, x, y, rng);
            } else if (mat === Material.FIRE) {
              changed = this.stepFire(world, x, y, explosions, rng);
            } else if (mat === Material.STEAM) {
              changed = this.stepSteam(world, x, y, rng);
            }

            if (changed) {
              anyChanged = true;
              world.wakeCell(x, y);
            }
          }
        }
      }
    }

    if (anyChanged || explosions.length > 0) {
      world.dirty = true;
    }
    return explosions;
  }

  /**
   * Triggers BFS flood-fill electrification on all connected WATER cells within searchRadius.
   * Electrified status lasts 15 ticks (0.5s at 30 FPS).
   */
  electrifyWater(world: GridWorld, gx: number, gy: number, searchRadius = 3): number {
    const { width, height, cells, electrified } = world;
    this.bfsVisited.fill(0);
    let head = 0;
    let tail = 0;

    const rCeil = Math.ceil(searchRadius);
    const r2 = searchRadius * searchRadius;

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const idx = ny * width + nx;
        if (cells[idx] === Material.WATER && !this.bfsVisited[idx]) {
          this.bfsVisited[idx] = 1;
          this.bfsQueue[tail++] = idx;
        }
      }
    }

    let count = 0;
    while (head < tail) {
      const curr = this.bfsQueue[head++];
      electrified[curr] = 15; // 0.5s at 30 FPS
      count++;

      const cx = curr % width;
      const cy = (curr - cx) / width;
      world.electrifiedChunks[world.chunkIdx(cx, cy)] = 1;
      world.wakeCell(cx, cy);

      if (cx > 0) {
        const n = curr - 1;
        if (!this.bfsVisited[n] && cells[n] === Material.WATER) {
          this.bfsVisited[n] = 1;
          this.bfsQueue[tail++] = n;
        }
      }
      if (cx + 1 < width) {
        const n = curr + 1;
        if (!this.bfsVisited[n] && cells[n] === Material.WATER) {
          this.bfsVisited[n] = 1;
          this.bfsQueue[tail++] = n;
        }
      }
      if (cy > 0) {
        const n = curr - width;
        if (!this.bfsVisited[n] && cells[n] === Material.WATER) {
          this.bfsVisited[n] = 1;
          this.bfsQueue[tail++] = n;
        }
      }
      if (cy + 1 < height) {
        const n = curr + width;
        if (!this.bfsVisited[n] && cells[n] === Material.WATER) {
          this.bfsVisited[n] = 1;
          this.bfsQueue[tail++] = n;
        }
      }
    }

    if (count > 0) world.dirty = true;
    return count;
  }

  private swap(world: GridWorld, i1: number, i2: number): void {
    const { cells, life, electrified } = world;
    const tmpM = cells[i1];
    cells[i1] = cells[i2];
    cells[i2] = tmpM;

    const tmpL = life[i1];
    life[i1] = life[i2];
    life[i2] = tmpL;

    const tmpE = electrified[i1];
    electrified[i1] = electrified[i2];
    electrified[i2] = tmpE;

    this.moved[i1] = 1;
    this.moved[i2] = 1;
    const w = world.width;
    world.wakeCell(i1 % w, (i1 - (i1 % w)) / w);
    world.wakeCell(i2 % w, (i2 - (i2 % w)) / w);
  }

  private canDisplace(target: Material, mover: Material): boolean {
    if (target === Material.EMPTY || target === Material.STEAM) return true;
    // Water sinks beneath oil (oil floats on water)
    if (mover === Material.WATER && target === Material.OIL) return true;
    return false;
  }

  private stepLiquid(world: GridWorld, x: number, y: number, mat: Material, rng: () => number): boolean {
    const { width, cells } = world;
    const i = y * width + x;

    // 1. Down
    const down = (y + 1) * width + x;
    if (this.canDisplace(cells[down] as Material, mat)) {
      this.swap(world, i, down);
      return true;
    }

    // 2. Diagonal down
    const dir = rng() < 0.5 ? -1 : 1;
    const d1 = (y + 1) * width + (x + dir);
    if (this.canDisplace(cells[d1] as Material, mat)) {
      this.swap(world, i, d1);
      return true;
    }
    const d2 = (y + 1) * width + (x - dir);
    if (this.canDisplace(cells[d2] as Material, mat)) {
      this.swap(world, i, d2);
      return true;
    }

    // 3. Horizontal spread
    const s1 = y * width + (x + dir);
    if (this.canDisplace(cells[s1] as Material, mat)) {
      this.swap(world, i, s1);
      return true;
    }
    const s2 = y * width + (x - dir);
    if (this.canDisplace(cells[s2] as Material, mat)) {
      this.swap(world, i, s2);
      return true;
    }

    return false;
  }

  private stepWater(world: GridWorld, x: number, y: number, rng: () => number): boolean {
    const { width, cells, life } = world;
    const i = y * width + x;

    // Reaction 3 (symmetric): Water adjacent to Fire -> both become Steam
    const neighbors = [
      (y - 1) * width + x,
      (y + 1) * width + x,
      y * width + (x - 1),
      y * width + (x + 1),
    ];
    for (let k = 0; k < neighbors.length; k++) {
      const ni = neighbors[k];
      if (cells[ni] === Material.FIRE) {
        cells[i] = Material.STEAM;
        life[i] = 30;
        world.electrified[i] = 0;
        cells[ni] = Material.STEAM;
        life[ni] = 30;
        this.moved[i] = 1;
        this.moved[ni] = 1;
        return true;
      }
    }

    return this.stepLiquid(world, x, y, Material.WATER, rng);
  }

  private stepOil(
    world: GridWorld,
    x: number,
    y: number,
    explosions: ElementExplosion[],
    rng: () => number
  ): boolean {
    const { width, cells } = world;
    const i = y * width + x;

    // Reaction 1 (symmetric): Oil adjacent to Fire -> Deflagration
    const neighbors = [
      (y - 1) * width + x,
      (y + 1) * width + x,
      y * width + (x - 1),
      y * width + (x + 1),
    ];
    for (let k = 0; k < neighbors.length; k++) {
      if (cells[neighbors[k]] === Material.FIRE) {
        this.igniteOilCluster(world, x, y);
        world.destroyCircle(x, y, 2);
        if (explosions.length < 10) {
          explosions.push({ gx: x, gy: y, radius: 2, damage: 22 });
        }
        return true;
      }
    }

    const above = (y - 1) * width + x;

    // Oil rises above water
    if (cells[above] === Material.WATER && !this.moved[above]) {
      this.swap(world, i, above);
      return true;
    }

    return this.stepLiquid(world, x, y, Material.OIL, rng);
  }

  private stepAcid(world: GridWorld, x: number, y: number, rng: () => number): boolean {
    const { width, cells, life } = world;
    const i = y * width + x;

    // Reaction 4: Acid corrodes adjacent or below destructible solids and consumes itself
    const targets = [
      (y + 1) * width + x,
      y * width + (x - 1),
      y * width + (x + 1),
    ];
    for (let k = 0; k < targets.length; k++) {
      const ti = targets[k];
      const tMat = cells[ti] as Material;
      if (isDestructibleMaterial(tMat)) {
        const chance = tMat === Material.RUIN_STONE || tMat === Material.BRICK ? 0.1 : 0.22;
        if (rng() < chance) {
          cells[ti] = Material.EMPTY;
          life[ti] = 0;
          cells[i] = Material.EMPTY;
          life[i] = 0;
          this.moved[i] = 1;
          this.moved[ti] = 1;
          return true;
        }
      }
    }

    return this.stepLiquid(world, x, y, Material.ACID, rng);
  }

  private stepFire(
    world: GridWorld,
    x: number,
    y: number,
    explosions: ElementExplosion[],
    rng: () => number
  ): boolean {
    const { width, cells, life } = world;
    const i = y * width + x;

    // Check 4 neighbors for reactions
    const neighbors = [
      { nx: x, ny: y - 1, idx: (y - 1) * width + x },
      { nx: x, ny: y + 1, idx: (y + 1) * width + x },
      { nx: x - 1, ny: y, idx: y * width + (x - 1) },
      { nx: x + 1, ny: y, idx: y * width + (x + 1) },
    ];

    for (let k = 0; k < neighbors.length; k++) {
      const n = neighbors[k];
      const nm = cells[n.idx] as Material;

      // Reaction 3: Water + Fire -> Steam
      if (nm === Material.WATER) {
        cells[i] = Material.STEAM;
        life[i] = 30;
        cells[n.idx] = Material.STEAM;
        life[n.idx] = 30;
        world.electrified[n.idx] = 0;
        this.moved[i] = 1;
        this.moved[n.idx] = 1;
        return true;
      }

      // Reaction 1: Oil + Fire -> Deflagration (ignite oil + destroy radius 2 dirt + explosion event)
      if (nm === Material.OIL) {
        this.igniteOilCluster(world, n.nx, n.ny);
        world.destroyCircle(n.nx, n.ny, 2);
        if (explosions.length < 10) {
          explosions.push({ gx: n.nx, gy: n.ny, radius: 2, damage: 22 });
        }
        return true;
      }

      // Reaction 5: Fire ignites flammable WOOD structures
      if (nm === Material.WOOD && rng() < 0.18) {
        cells[n.idx] = Material.FIRE;
        life[n.idx] = 34;
        this.moved[n.idx] = 1;
        world.wakeCell(n.nx, n.ny);
        return true;
      }
    }

    // Lifetime decay
    if (life[i] <= 1) {
      cells[i] = Material.EMPTY;
      life[i] = 0;
      return true;
    }
    life[i]--;

    // Rise upward / drift
    const dir = rng() < 0.5 ? -1 : 1;
    const up = (y - 1) * width + x;
    if (cells[up] === Material.EMPTY && rng() < 0.7) {
      this.swap(world, i, up);
      return true;
    }
    const upDiag = (y - 1) * width + (x + dir);
    if (cells[upDiag] === Material.EMPTY && rng() < 0.5) {
      this.swap(world, i, upDiag);
      return true;
    }
    return true;
  }

  private igniteOilCluster(world: GridWorld, gx: number, gy: number): void {
    const { width, height, cells, life } = world;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 5) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 2 || nx >= width - 2 || ny < 2 || ny >= height - 2) continue;
        const idx = ny * width + nx;
        if (cells[idx] === Material.OIL) {
          cells[idx] = Material.FIRE;
          life[idx] = 28;
          this.moved[idx] = 1;
        }
      }
    }
  }

  private stepSteam(world: GridWorld, x: number, y: number, rng: () => number): boolean {
    const { width, cells, life } = world;
    const i = y * width + x;

    if (life[i] <= 1) {
      cells[i] = Material.EMPTY;
      life[i] = 0;
      return true;
    }
    life[i]--;

    const dir = rng() < 0.5 ? -1 : 1;
    const up = (y - 1) * width + x;
    if (cells[up] === Material.EMPTY) {
      this.swap(world, i, up);
      return true;
    }
    const upDiag = (y - 1) * width + (x + dir);
    if (cells[upDiag] === Material.EMPTY) {
      this.swap(world, i, upDiag);
      return true;
    }
    const side = y * width + (x + dir);
    if (cells[side] === Material.EMPTY && rng() < 0.5) {
      this.swap(world, i, side);
      return true;
    }
    return true;
  }
}
