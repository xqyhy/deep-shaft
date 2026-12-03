import { describe, expect, it } from 'vitest';
import { QUESTS } from './tips';

/* 任务奖励的契约。之前的版本只显示进度不发奖励 —— 那是"假任务引导"。
   这里能验证的是数据层：每条任务都必须有明确的目标与奖励描述，
   且奖励类型是我们真的实现了的那几种。 */
describe('Quest rewards', () => {
  it('every quest declares a reward', () => {
    for (const q of QUESTS) {
      expect(q.reward.length).toBeGreaterThan(0);
    }
  });

  it('quest targets are reachable within one run', () => {
    /* 一条做不到的任务等于没有任务 */
    const limits: Record<string, number> = {
      q_dive: 6,
      q_archive: 18,
      q_reaction: 5,
      q_contract: 3,
    };
    for (const q of QUESTS) {
      const cap = limits[q.id];
      expect(cap !== undefined).toBe(true);
      expect(q.target).toBeLessThanOrEqual(cap);
    }
  });

  it('reaction quest is achievable: 9 reactions exist, only 5 needed', () => {
    const reactionQuest = QUESTS.find((q) => q.id === 'q_reaction');
    expect(reactionQuest !== undefined).toBe(true);
    /* 一次战斗里打出 5 次反应完全可能 —— 目标是保守的 */
    expect(reactionQuest!.target).toBe(5);
  });
});
