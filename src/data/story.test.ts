import { describe, expect, it } from 'vitest';
import { archiveProps, populateFloor } from '../engine/LevelPopulator';
import { GridWorld } from '../engine/GridWorld';
import { ALL_BUILDINGS } from './buildings';
import {
  ARCHIVES,
  archivesForFloor,
  DESCENDER_LINES,
  descenderLine,
  DIVERS,
  diverForFloor,
  FLOOR_INTRO,
  offersPath,
  TRADE_HP_COST,
  TRADE_PATH_COST,
  tradeStage,
} from './story';

describe('Story', () => {
  it('has 18 fragments, three per floor', () => {
    expect(ARCHIVES.length).toBe(18);
    for (let f = 1; f <= 6; f++) {
      const list = archivesForFloor(f);
      expect(list.length).toBe(3);
      expect(list.map((a) => a.index).sort().join(',')).toBe('1,2,3');
    }
  });

  it('fragment ids are unique', () => {
    const ids = new Set(ARCHIVES.map((a) => a.id));
    expect(ids.size).toBe(ARCHIVES.length);
  });

  it('every fragment targets a real building', () => {
    for (const a of ARCHIVES) {
      expect(ALL_BUILDINGS[a.buildingId] !== undefined).toBe(true);
    }
  });

  it('every fragment has readable lines and a hint', () => {
    for (const a of ARCHIVES) {
      expect(a.lines.length).toBeGreaterThan(1);
      expect(a.lines.length).toBeLessThan(6);
      expect(a.lines.some((l) => l.length > 4)).toBe(true);
      expect(a.hint.length).toBeGreaterThan(6);
      expect(a.speaker.length).toBeGreaterThan(0);
    }
  });

  it('one diver and one intro per floor', () => {
    expect(DIVERS.length).toBe(6);
    for (let f = 1; f <= 6; f++) {
      expect(diverForFloor(f) !== null).toBe(true);
      expect(FLOOR_INTRO[f] !== undefined).toBe(true);
      expect(FLOOR_INTRO[f].title.length).toBeGreaterThan(3);
    }
  });

  it('each floor ledger is spoken by that floor diver', () => {
    for (let f = 1; f <= 6; f++) {
      const name = diverForFloor(f)!.name;
      for (const a of archivesForFloor(f)) expect(a.speaker).toBe(name);
    }
  });
});
describe('Archive spawning', () => {
  it('places exactly three archives per floor', () => {
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(2024, floor);
      archiveProps.clear();
      const res = populateFloor(w, floor, 2024, { value: 1 });
      const archives = res.props.filter((p) => p.kind === 'archive');
      expect(archives.length).toBe(3);
      for (const a of archives) expect(archiveProps.get(a.id) !== undefined).toBe(true);
    }
  });
});
describe('Descender spawning', () => {
  it('places exactly one descender per floor inside a landmark', () => {
    for (let floor = 1; floor <= 6; floor++) {
      const w = new GridWorld();
      w.generate(2024, floor);
      const res = populateFloor(w, floor, 2024, { value: 1 });
      const d = res.props.filter((p) => p.kind === 'descender');
      /* 有地标的层必须恰好有他；没有地标的层允许缺席（本层没抽到大场景） */
      const landmark = w.placedBuildings.find((b) => b.w >= 150);
      expect(d.length).toBe(landmark ? 1 : 0);
      if (landmark) {
        const px = d[0].x;
        const py = d[0].y;
        const inside =
          px >= landmark.gx * 4 - 8 &&
          px <= (landmark.gx + landmark.w) * 4 + 8 &&
          py >= landmark.gy * 4 - 8 &&
          py <= (landmark.gy + landmark.h) * 4 + 8;
        expect(inside).toBe(true);
      }
    }
  });
});
describe('Descender dialogue', () => {
  it('has one line per floor, unique ids, and no archive collision', () => {
    expect(DESCENDER_LINES.length).toBe(6);
    const ids = new Set(DESCENDER_LINES.map((d) => d.id));
    expect(ids.size).toBe(6);
    for (const d of DESCENDER_LINES) {
      expect(d.floor).toBeGreaterThanOrEqual(1);
      expect(d.floor).toBeLessThanOrEqual(6);
      expect(d.kind).toBe('descender');
      expect(ARCHIVES.some((a) => a.id === d.id)).toBe(false);
      expect(d.lines.length).toBeGreaterThan(1);
    }
    for (let f = 1; f <= 6; f++) expect(descenderLine(f) !== null).toBe(true);
  });

  it('stages follow the read count', () => {
    expect(tradeStage(0)).toBe('stranger');
    expect(tradeStage(1)).toBe('stranger');
    expect(tradeStage(2)).toBe('known');
    expect(tradeStage(3)).toBe('seventh');
    /* 价格随态度下降，且只有最后一段便宜 */
    expect(TRADE_HP_COST.stranger).toBe(30);
    expect(TRADE_HP_COST.known).toBe(30);
    expect(TRADE_HP_COST.seventh).toBeLessThan(TRADE_HP_COST.stranger);
  });
});
describe('Trade path offer', () => {
  it('only unlocks at the seventh stage and costs more than a mod', () => {
    expect(offersPath('stranger')).toBe(false);
    expect(offersPath('known')).toBe(false);
    expect(offersPath('seventh')).toBe(true);
    expect(TRADE_PATH_COST).toBeGreaterThan(TRADE_HP_COST.seventh);
    expect(TRADE_PATH_COST).toBeGreaterThan(TRADE_HP_COST.stranger);
  });
});
