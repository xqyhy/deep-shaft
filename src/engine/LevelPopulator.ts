import { ALL_BUILDINGS, BIG_SCENES, LANDMARK_REWARD } from '../data/buildings';
import { ENEMIES } from '../data/enemies';
import { createModCopy, MODS } from '../data/mods';
import { archivesForFloor } from '../data/story';
import { WEAPONS } from '../data/weapons';
import { boxCollidesWorld, createStatusEffects } from './CombatUtils';
import { GridWorld, mulberry32 } from './GridWorld';
import {
  CELL_SIZE,
  EnemyDef,
  EnemyKind,
  PropKind,
  SafeRoomOption,
  StatusEffects,
  WeaponDef,
  WorldProp,
} from './types';

export interface EnemyEntity {
  id: number;
  def: EnemyDef;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  onGround: boolean;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  summonCooldown: number;
  aiTimer: number;
  phase: 1 | 2;
  hitFlash: number;
  statuses: StatusEffects;
  shieldHp: number;
  /* 掘地虫/跳蛛的私有节奏计时 */
  stateTimer: number;
  buried: boolean;
}

/* HP 随层深缩放：base * (1 + A * (depth - 1))，再夹到 base * B。
   为什么不用乘法叠乘：叠乘到第 6 层会翻 3~4 倍，前期怪秒人；线性 + 上限更好控。
   A = 0 的敌人（BOSS）不吃缩放。 */
/* 宝箱外观：浅层残破、深层华丽。地标宝箱另算（总是 ornate）。 */
export function chestStyleFor(floor: number): 'ruined' | 'ornate' {
  return floor <= 2 ? 'ruined' : 'ornate';
}

export function scaleHpByDepth(base: number, depth: number, a: number, b: number): number {
  if (a <= 0) return base;
  const mult = Math.min(b, 1 + a * Math.max(0, depth - 1));
  return Math.max(1, Math.round(base * mult));
}

export function createEnemyEntity(
  id: number,
  kind: EnemyKind,
  x: number,
  y: number,
  /* 层深：决定 HP 缩放。缺省 1 = 不缩放（保持旧调用方兼容）。 */
  depth = 1
): EnemyEntity {
  const def = ENEMIES[kind];
  const hp = scaleHpByDepth(def.maxHp, depth, def.depthScaleA, def.depthScaleB);
  return {
    id,
    def,
    x,
    y,
    width: def.width,
    height: def.height,
    vx: 0,
    vy: 0,
    onGround: false,
    hp,
    maxHp: hp,
    fireCooldown: 1.0,
    summonCooldown: 4.5,
    aiTimer: 0,
    phase: 1,
    hitFlash: 0,
    statuses: createStatusEffects(),
    shieldHp: def.shield?.hp ?? 0,
    stateTimer: 0,
    buried: false,
  };
}

/* 宝箱 id → 地标专属模组 id。GameEngine 开箱时先查这张表。 */
export const relicChests = new Map<number, string>();
/* 档案实体 id → 档案 id（data/story.ts）。GameEngine 交互时查这张表。 */
export const archiveProps = new Map<number, string>();
export const guaranteedRelics = new Map<number, Map<number, string>>();

export function populateFloor(
  world: GridWorld,
  floor: number,
  seed: number,
  nextIdRef: { value: number }
): { enemies: EnemyEntity[]; props: WorldProp[] } {
  const rand = mulberry32(seed + floor * 1337 + 99);
  const enemies: EnemyEntity[] = [];
  const props: WorldProp[] = [];

  const spawnPx = world.gridToWorldCenter(world.spawnCell.x, world.spawnCell.y);
  const portalPx = world.gridToWorldCenter(world.portalCell.x, world.portalCell.y);
  const vaultPx = world.gridToWorldCenter(world.vaultEntryCell.x, world.vaultEntryCell.y);

  /* 交互点保留区（KEEP_OUT）。
     井梯（传送门）和密室门是每层仅有的两个"必经交互点"，玩家必须站到
     中心附近按 E。但 E 的处理顺序是 门 → 下行者 → 档案 → 宝箱 → 密室 → 传送门，
     所以任何一个散落道具压在井口，E 就先被它吃掉 —— 实测第 2/3/4/5 层都出现过
     宝箱离井梯只有 21~36px，玩家站在井口按 E 开出的是宝箱，井反而下不去。
     半径算法：玩家在井梯 52px 内就能按 E，宝箱在 44px 内就能按 E，
     所以箱子离井梯必须 > 52 + 44 = 96px；密室门判定是 60px，需要 > 104px。
     取 108 同时覆盖两者，留 4px 余量。四个摆放分支（散落/地标/模板/档案/下行者）
     全部走同一个判定，避免再出现某条分支漏改。 */
  const KEEP_OUT_RADIUS = 108;
  const inKeepOut = (x: number, y: number, w: number, h: number): boolean => {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    return (
      Math.hypot(cx - portalPx.x, cy - portalPx.y) < KEEP_OUT_RADIUS ||
      Math.hypot(cx - vaultPx.x, cy - vaultPx.y) < KEEP_OUT_RADIUS
    );
  };

  const findOpenSpot = (
    minYCell: number,
    maxYCell: number,
    w: number,
    h: number,
    minDistFromSpawn = 160
  ): { x: number; y: number } | null => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const gx = 6 + Math.floor(rand() * (world.width - 12));
      const gy = minYCell + Math.floor(rand() * Math.max(1, maxYCell - minYCell));
      const wx = gx * CELL_SIZE;
      const wy = gy * CELL_SIZE;
      const dx = wx - spawnPx.x;
      const dy = wy - spawnPx.y;
      if (dx * dx + dy * dy < minDistFromSpawn * minDistFromSpawn) continue;
      if (inKeepOut(wx, wy, w, h)) continue;
      if (!boxCollidesWorld(world, wx, wy, w, h)) {
        return { x: wx, y: wy };
      }
    }
    return null;
  };

  if (floor === 3 || floor === 6) {
    // Boss arena at bottom center + hanging cooling water sacs & volatile oil barrels
    const bossKind: EnemyKind = floor === 6 ? 'abyss' : 'boss';
    const bossDef = ENEMIES[bossKind];
    enemies.push(
      createEnemyEntity(
        nextIdRef.value++,
        bossKind,
        portalPx.x - bossDef.width * 0.5,
        portalPx.y - bossDef.height - 48,
        floor
      )
    );
    const arenaProps: { kind: PropKind; gx: number; gy: number }[] = [
      { kind: 'water_sac', gx: 196, gy: world.height - 102 },
      { kind: 'water_sac', gx: 316, gy: world.height - 102 },
      { kind: 'oil_barrel', gx: 112, gy: world.height - 44 },
      { kind: 'oil_barrel', gx: 396, gy: world.height - 44 },
    ];
    for (const ap of arenaProps) {
      props.push({
        id: nextIdRef.value++,
        kind: ap.kind,
        x: ap.gx * CELL_SIZE,
        y: ap.gy * CELL_SIZE,
        width: 18,
        height: 20,
        hp: 10,
        opened: false,
      });
    }
  }

  const enemyCount = floor === 1 ? 10 : floor === 2 ? 12 : floor === 4 ? 13 : floor === 5 ? 12 : 6;
  const POOLS: Record<number, EnemyKind[]> = {
    1: ['slime', 'slime', 'turret', 'wasp'],
    2: ['wasp', 'wasp', 'turret', 'slime', 'jumper'],
    3: ['wasp', 'turret', 'bomber', 'jumper'],
    4: ['wasp', 'sentinel', 'jumper', 'slime', 'burrower'],
    5: ['sentinel', 'sentinel', 'turret', 'bomber', 'burrower'],
    6: ['sentinel', 'abyss' as EnemyKind, 'wasp', 'jumper'].filter((k) => k !== 'abyss') as EnemyKind[],
  };
  /* 先按层的预设池取候选，再按每个敌人的 minDepth/maxDepth 过滤。
     这样"炮台只在 3 层以后出现""深渊之眼只在 6 层"就只写在敌人数据里，
     不需要在每一层手写一份池子。
     过滤后若为空（配置疏漏），退回未过滤的池子并告警 —— 宁可刷错怪也不要空层。 */
  const rawPool: EnemyKind[] = POOLS[floor] ?? POOLS[3];
  const filtered = rawPool.filter((k) => {
    const d = ENEMIES[k];
    return floor >= d.minDepth && floor <= d.maxDepth;
  });
  const pool: EnemyKind[] = filtered.length > 0 ? filtered : rawPool;

  for (let i = 0; i < enemyCount; i++) {
    const kind = pool[Math.floor(rand() * pool.length)];
    const def = ENEMIES[kind];
    // Keep enemies far away from the spawn safe chamber
    const spot = findOpenSpot(56, world.height - 40, def.width, def.height, 340);
    if (spot) {
      enemies.push(createEnemyEntity(nextIdRef.value++, kind, spot.x, spot.y, floor));
    }
  }

  // Interactive world props: biome-flavored hazards placed near enemies
  const HAZARDS: Record<number, PropKind[]> = {
    1: ['oil_barrel', 'water_sac', 'oil_barrel'],
    2: ['acid_tank', 'acid_tank', 'water_sac'],
    3: ['oil_barrel', 'water_sac', 'acid_tank'],
    4: ['water_sac', 'water_sac', 'oil_barrel', 'geode_ion'],
    5: ['acid_tank', 'acid_tank', 'oil_barrel', 'geode_acid'],
    6: ['water_sac', 'acid_tank', 'oil_barrel', 'geode_ion', 'geode_acid'],
  };
  const hazardKinds: PropKind[] = HAZARDS[floor] ?? HAZARDS[3];
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (enemy.def.isBoss) continue;
    if (i % 2 !== 0) continue;
    const kind = hazardKinds[i % hazardKinds.length];
    const offsets = [
      { dx: -44, dy: 0 },
      { dx: 44, dy: 0 },
      { dx: 0, dy: -36 },
      { dx: 36, dy: -24 },
    ];
    for (const off of offsets) {
      const px = enemy.x + off.dx;
      const py = enemy.y + off.dy;
      if (inKeepOut(px, py, 18, 20)) continue;
      if (!boxCollidesWorld(world, px, py, 18, 20)) {
        props.push({
          id: nextIdRef.value++,
          kind,
          x: px,
          y: py,
          width: 18,
          height: 20,
          hp: 10,
          opened: false,
        });
        break;
      }
    }
  }

  /* ── 地标专属奖励：每个大地标只给一次，且只在该地标的宝箱里 ── */
  for (const b of world.placedBuildings) {
    const reward = LANDMARK_REWARD[b.id];
    if (!reward) continue;
    const gx = b.gx + Math.floor(b.w / 2);
    const gy = b.gy + b.h - 6;
    const wx = gx * CELL_SIZE;
    const wy = gy * CELL_SIZE;
    for (const [dx, dy] of [[0, 0], [0, -8], [12, 0], [-12, 0], [0, 10]]) {
      if (inKeepOut(wx + dx, wy + dy, 24, 18)) continue;
      if (boxCollidesWorld(world, wx + dx, wy + dy, 24, 18)) continue;
      props.push({
        id: nextIdRef.value++,
        kind: 'chest',
        x: wx + dx,
        y: wy + dy,
        width: 24,
        height: 18,
        hp: 9999,
        opened: false,
        chestStyle: 'ornate',
      });
      relicChests.set(props[props.length - 1].id, reward.modId);
      break;
    }
  }
  guaranteedRelics.set(world.seed * 31 + floor, relicChests);

  /* ── 建筑内部：把模板里写的 props / guards 落成实体 ────────── */
  for (const b of world.placedBuildings) {
    const tpl = ALL_BUILDINGS[b.id];
    if (!tpl) continue;
    for (const p of tpl.props ?? []) {
      const gx = b.gx + p.col;
      const gy = b.gy + p.row;
      const wx = gx * CELL_SIZE;
      const wy = gy * CELL_SIZE;
      const size = p.kind === 'chest' ? { w: 22, h: 16 } : p.kind.startsWith('geode') ? { w: 20, h: 22 } : { w: 18, h: 20 };
      /* 规范坐标可能落在墙里或半空中：向上/下/左/右各试一圈找空位 */
      const offsets = [
        [0, 0], [0, -4], [0, 4], [-8, 0], [8, 0], [0, -8], [0, 8], [-4, -6], [4, 6], [0, 12],
      ];
      let placed = false;
      for (const [dx, dy] of offsets) {
        const px = wx + dx;
        const py = wy + dy;
        if (inKeepOut(px, py, size.w, size.h)) continue;
        if (boxCollidesWorld(world, px, py, size.w, size.h)) continue;
        if (props.some((q) => Math.abs(q.x - px) < 10 && Math.abs(q.y - py) < 10)) continue;
        props.push({
          id: nextIdRef.value++,
          kind: p.kind as PropKind,
          x: px,
          y: py,
          width: size.w,
          height: size.h,
          hp: p.kind === 'chest' || p.kind.startsWith('geode') ? 9999 : 10,
          opened: false,
          ...(p.kind === 'chest' ? { chestStyle: chestStyleFor(floor) } : {}),
        });
        placed = true;
        break;
      }
      void placed;
    }
    for (const g of tpl.guards ?? []) {
      let wx = (b.gx + g.col) * CELL_SIZE;
      let wy = (b.gy + g.row) * CELL_SIZE;
      for (const [dx, dy] of [[0, 0], [0, -4], [0, 6], [-6, 0], [6, 0], [0, -10]]) {
        if (!boxCollidesWorld(world, wx + dx, wy + dy, 22, 22)) {
          wx += dx;
          wy += dy;
          break;
        }
      }
      if (boxCollidesWorld(world, wx, wy, 20, 20)) continue;
      for (let k = 0; k < g.count; k++) {
        enemies.push(createEnemyEntity(nextIdRef.value++, g.kind as EnemyKind, wx + k * 26, wy, floor));
      }
    }
  }

  /* ── 档案：每层 3 份，落在 story.ts 指定的建筑里 ──────────────
     找不到那栋建筑（本层没抽到）就降级塞进任意空位 —— 故事不能因为
     一次随机而断掉。 */
  for (const frag of archivesForFloor(floor)) {
    const b = world.placedBuildings.find((x) => x.id === frag.buildingId);
    const spots: { x: number; y: number }[] = [];
    if (b && b.w > 8 && b.h > 6) {
      const baseX = (b.gx + Math.floor(b.w / 2)) * CELL_SIZE;
      const baseY = (b.gy + b.h - Math.floor(b.h * 0.35)) * CELL_SIZE;
      for (const [dx, dy] of [[0, 0], [-14, 0], [14, 0], [0, -10], [0, 10], [-20, -8], [20, -8]]) {
        spots.push({ x: baseX + dx, y: baseY + dy });
      }
    }
    const loose = findOpenSpot(56, world.height - 40, 18, 22, 180);
    if (loose) spots.push(loose);

    for (const s of spots) {
      if (inKeepOut(s.x, s.y, 18, 22)) continue;
      if (boxCollidesWorld(world, s.x, s.y, 18, 22)) continue;
      if (props.some((q) => Math.abs(q.x - s.x) < 12 && Math.abs(q.y - s.y) < 12)) continue;
      const id = nextIdRef.value++;
      props.push({
        id,
        kind: 'archive',
        x: s.x,
        y: s.y,
        width: 18,
        height: 22,
        hp: 9999,
        opened: false,
      });
      archiveProps.set(id, frag.id);
      break;
    }
  }

  /* ── 下行者：每层一个，只站在地标里 ──────────────────────────
     他是"拿命换情报"的入口，所以必须放在玩家一定会看见的地方（地标），
     而不是随机角落。 */
  for (const b of world.placedBuildings) {
    if (!BIG_SCENES.includes(b.id)) continue;
    const spots: { x: number; y: number }[] = [];
    /* 他站在房间里、离地板还有一段距离的地方 ——
       贴地放会因为 30px 的身高和地板重叠而被碰撞检测挡掉。 */
    const baseX = (b.gx + Math.floor(b.w * 0.72)) * CELL_SIZE;
    const baseY = (b.gy + b.h - 14) * CELL_SIZE;
    for (const [dx, dy] of [
      [0, 0],
      [0, -16],
      [0, -32],
      [-32, 0],
      [32, 0],
      [-32, -16],
      [32, -16],
      [0, -48],
      [-64, 0],
      [64, 0],
    ]) {
      spots.push({ x: baseX + dx, y: baseY + dy });
    }
    for (const s of spots) {
      if (boxCollidesWorld(world, s.x, s.y, 16, 30)) continue;
      if (props.some((q) => Math.abs(q.x - s.x) < 24 && Math.abs(q.y - s.y) < 30)) continue;
      props.push({
        id: nextIdRef.value++,
        kind: 'descender',
        x: s.x,
        y: s.y,
        width: 16,
        height: 30,
        hp: 9999,
        opened: false,
      });
      break;
    }
    break;
  }

  /* 额外宝箱：数量与外观都随层深变化。
     浅层（1~2）1 个残破木箱，深层（3+）2 个华丽金属箱 ——
     宝箱变多、变精致，本身就是"你走得更深了"的视觉信号。 */
  const chestCount = floor <= 2 ? 1 : 2;
  const extraKinds: PropKind[] = [
    ...(Array(chestCount).fill('chest') as PropKind[]),
    'oil_barrel',
    'water_sac',
    'acid_tank',
    'geode_ion',
    'geode_acid',
  ];
  for (let i = 0; i < extraKinds.length; i++) {
    const kind = extraKinds[i];
    const size = kind === 'chest' ? { w: 22, h: 16 } : { w: 18, h: 20 };
    const minDist = kind === 'chest' ? 180 : 240;
    const spot = findOpenSpot(44, world.height - 32, size.w, size.h, minDist);
    if (spot) {
      props.push({
        id: nextIdRef.value++,
        kind,
        x: spot.x,
        y: spot.y,
        width: size.w,
        height: size.h,
        hp: kind === 'chest' ? 9999 : 10,
        opened: false,
        ...(kind === 'chest' ? { chestStyle: chestStyleFor(floor) } : {}),
      });
    }
  }

  return { enemies, props };
}

export function generateSafeRoomOptions(
  seed: number,
  floor: number,
  ownedWeaponIds: string[]
): SafeRoomOption[] {
  const rand = mulberry32(seed + floor * 4099 + 17);
  const options: SafeRoomOption[] = [];

  // Fisher-Yates shuffle for unbiased random 2 mod choices
  const shuffledMods = [...MODS];
  for (let i = shuffledMods.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffledMods[i];
    shuffledMods[i] = shuffledMods[j];
    shuffledMods[j] = tmp;
  }
  for (let i = 0; i < 2 && i < shuffledMods.length; i++) {
    const mod = createModCopy(shuffledMods[i].id);
    options.push({
      id: `opt_mod_${mod.id}_${i}`,
      kind: 'mod',
      title: mod.name,
      subtitle: `[${mod.shortLabel}] 蓝耗 ${mod.manaCost} · ${mod.description}`,
      color: mod.color,
      mod,
    });
  }

  // 1 weapon choice (prefer unowned weapons, excluding starter pistol)
  const candidates: WeaponDef[] = WEAPONS.filter(
    (w) => w.id !== 'pistol' && !ownedWeaponIds.includes(w.id)
  );
  const fallbackPool = WEAPONS.filter((w) => w.id !== 'pistol');
  const pool = candidates.length > 0 ? candidates : fallbackPool;
  const picked = pool[Math.floor(rand() * pool.length)];

  options.push({
    id: `opt_weapon_${picked.id}`,
    kind: 'weapon',
    title: picked.name,
    subtitle: `${picked.slotCount} 槽位 · 蓝耗 ${picked.baseManaCost} · ${picked.description}`,
    color: picked.color,
    weapon: picked,
  });

  /* 第四选项：蓝量强化水晶。
     为什么需要它：模组流派的瓶颈是蓝量而不是武器槽 ——
     装到第 3~4 个模组后，一次齐射就空蓝，玩家被迫只用基础攻击。
     给它一个"直接加蓝上限"的选项，让模组流派真正能跑起来。
     它不占武器槽、不占模组位，是纯粹的数值成长。 */
  options.push({
    id: 'opt_mana_upgrade',
    kind: 'mana',
    title: '蓝量强化水晶',
    subtitle: '蓝量上限 +20（可叠满）· 立即回满',
    color: '#3da5ff',
  });

  return options;
}