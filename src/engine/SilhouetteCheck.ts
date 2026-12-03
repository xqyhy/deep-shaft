import { GridWorld } from './GridWorld';
import { Material } from './types';

/* ===========================================================================
   剪影检查器
   ---------------------------------------------------------------------------
   知识块第 2 步的判断标准：「只看黑色剪影能读出这是隧道/房间/竖井」。
   人眼容易漏，所以把它变成断言：把建筑区域二值化，按横版侧视的几何约束检查。

   任何一条不通过，都说明这栋建筑在横版里会读错。
   =========================================================================== */

export interface BuildingBox {
  id: string;
  gx: number;
  gy: number;
  w: number;
  h: number;
}

export interface SilhouetteIssue {
  code: string;
  severity: 'error' | 'warn';
  message: string;
}

export interface SilhouetteReport {
  id: string;
  ok: boolean;
  issues: SilhouetteIssue[];
  metrics: {
    aspect: number;
    heightCells: number;
    topSolid: number;
    bottomSolid: number;
    hollowRatio: number;
    leftWall: number;
    rightWall: number;
  };
}

/* 视口高 800px / 4px = 200 格。建筑高度超过 60 格，玩家一屏就看不到顶和底。 */
const MAX_READABLE_HEIGHT = 60;

/* 房间型：由装配器生成，必须有完整的天花/地板/两侧墙。
   物件型：贴纸式的建筑（小屋、塔、门、柱），只要求轮廓可读，不要求封闭。 */
/* 只有装配器生成的封闭房间适用全套检查；
   裂隙/穹顶是"地景"，形态开放，不按房间标准判定。 */
const ROOM_TYPES = new Set(['grand_palace']);

export function checkBuildingSilhouette(world: GridWorld, b: BuildingBox): SilhouetteReport {
  const issues: SilhouetteIssue[] = [];
  const isRoom = ROOM_TYPES.has(b.id);

  const solid = (x: number, y: number) => {
    const m = world.get(x, y);
    return m !== Material.EMPTY && m !== Material.WATER && m !== Material.OIL &&
      m !== Material.ACID && m !== Material.FIRE && m !== Material.STEAM;
  };

  /* 1. 横向长条：横版房间宽应明显大于高 */
  const aspect = b.w / Math.max(1, b.h);

  /* 2. 高度可读性 */
  if (isRoom && b.h > MAX_READABLE_HEIGHT) {
    issues.push({
      code: 'TOO_TALL',
      severity: 'error',
      message: `高度 ${b.h} 格超过 ${MAX_READABLE_HEIGHT} 格，玩家一屏看不到顶和底，会读成剖面图/俯视图`,
    });
  }

  /* 3. 顶部与底部必须有实心边（横版房间的天花与地板） */
  const sampleRow = (y: number) => {
    let n = 0;
    for (let x = b.gx; x < b.gx + b.w; x++) if (solid(x, y)) n++;
    return n / b.w;
  };
  const topSolid = Math.max(sampleRow(b.gy + 1), sampleRow(b.gy + 2));
  const bottomSolid = Math.max(sampleRow(b.gy + b.h - 2), sampleRow(b.gy + b.h - 3));

  if (isRoom && topSolid < 0.5) {
    issues.push({
      code: 'NO_CEILING',
      severity: 'error',
      message: `顶部实心占比 ${(topSolid * 100).toFixed(0)}%，缺天花板`,
    });
  }
  if (isRoom && bottomSolid < 0.5) {
    issues.push({
      code: 'NO_FLOOR',
      severity: 'error',
      message: `底部实心占比 ${(bottomSolid * 100).toFixed(0)}%，缺地板`,
    });
  }

  /* 4. 内部应该是空的（否则不是"空间"） */
  let hollow = 0;
  let total = 0;
  for (let y = b.gy + 4; y < b.gy + b.h - 4; y++) {
    for (let x = b.gx + 3; x < b.gx + b.w - 3; x++) {
      total++;
      if (!solid(x, y)) hollow++;
    }
  }
  const hollowRatio = total > 0 ? hollow / total : 0;
  if (isRoom && hollowRatio < 0.45) {
    issues.push({
      code: 'NOT_HOLLOW',
      severity: 'error',
      message: `内部空腔仅 ${(hollowRatio * 100).toFixed(0)}%，读不出"房间"`,
    });
  }

  /* 5. 左右要有墙 */
  const colSolid = (x: number) => {
    let n = 0;
    for (let y = b.gy + 2; y < b.gy + b.h - 2; y++) if (solid(x, y)) n++;
    return n / Math.max(1, b.h - 4);
  };
  const leftWall = Math.max(colSolid(b.gx), colSolid(b.gx + 1));
  const rightWall = Math.max(colSolid(b.gx + b.w - 1), colSolid(b.gx + b.w - 2));
  if (isRoom && leftWall < 0.35) {
    issues.push({ code: 'NO_LEFT_WALL', severity: 'error', message: `左墙实心 ${(leftWall * 100).toFixed(0)}%` });
  }
  if (isRoom && rightWall < 0.35) {
    issues.push({ code: 'NO_RIGHT_WALL', severity: 'error', message: `右墙实心 ${(rightWall * 100).toFixed(0)}%` });
  }

  /* 6. 竖向条（aspect < 1.2）在横版里会被误读成竖井，只在宽度 < 40 格时容忍 */
  if (aspect < 1.2 && b.w >= 40) {
    issues.push({
      code: 'NOT_HORIZONTAL',
      severity: 'error',
      message: `宽高比 ${aspect.toFixed(2)}，${b.w} 格宽的建筑读起来不像横向房间`,
    });
  }

  return {
    id: b.id,
    ok: issues.filter((i) => i.severity === 'error').length === 0,
    issues,
    metrics: { aspect, heightCells: b.h, topSolid, bottomSolid, hollowRatio, leftWall, rightWall },
  };
}

/* 批量检查，供探针与开发期断言使用 */
export function checkAllBuildings(world: GridWorld): SilhouetteReport[] {
  return world.placedBuildings.map((b) => checkBuildingSilhouette(world, b));
}
