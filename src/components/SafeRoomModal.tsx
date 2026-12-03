import { useState } from 'react';
import { SafeRoomOption, WeaponDef } from '../engine/types';
import { HazardRule, useDialog } from '../ui/instruments';
import { TONE } from '../ui/theme';
import { WeaponThumb } from '../ui/WeaponThumb';

interface SafeRoomModalProps {
  open: boolean;
  floor: number;
  options: SafeRoomOption[];
  /* 玩家当前两把武器，用于"替换哪把"的选择 */
  currentWeapons: { name: string; id: string }[];
  onPick: (option: SafeRoomOption | null, replaceSlot?: 0 | 1) => void;
}

/* 安全屋 = 下井前的补给台。选武器时会多一步：换掉哪一个弹匣。 */
export function SafeRoomModal({ open, floor, options, currentWeapons, onPick }: SafeRoomModalProps) {
  const dialogRef = useDialog(open);
  const [pending, setPending] = useState<WeaponDef | null>(null);

  const close = () => {
    dialogRef.current?.close();
  };

  const choose = (opt: SafeRoomOption) => {
    if (opt.kind === 'weapon' && opt.weapon) {
      /* 有第二把枪才需要问；只有一把就直接换 */
      if (currentWeapons.length > 1) {
        setPending(opt.weapon);
        return;
      }
      close();
      onPick(opt, 0);
      return;
    }
    close();
    onPick(opt);
  };

  return (
    <dialog
      ref={dialogRef}
      className="pit-overlay"
      aria-labelledby="safe-title"
      onCancel={(e) => {
        e.preventDefault();
        if (open) onPick(null);
      }}
      onClose={() => setPending(null)}
    >
      <div className="pit-panel pit-safe">
        <span className="pit-label">SUPPLY CACHE · 第 {floor + 1} 层</span>

        {pending === null ? (
          <>
            <h1 id="safe-title" className="pit-display" style={{ fontSize: 30, margin: '6px 0 0' }}>
              下井前，挑一样
            </h1>
            <p style={{ margin: '8px 0 0', fontSize: 12, color: TONE.ink3 }}>
              下一层会补 30 点生命并回满魔力。换武器会让你先选换掉哪一把。
              蓝量水晶不占任何槽位 —— 它是纯成长。
            </p>

            <HazardRule tone="ion" />

            <ul className="pit-picks">
              {options.map((opt) => (
                <li key={opt.id}>
                  <button
                    type="button"
                    className="pit-pick"
                    onClick={() => choose(opt)}
                    style={{ borderColor: opt.color }}
                  >
                    <span className="pit-pick-kind">
                      {opt.kind === 'mod' ? '模组' : opt.kind === 'mana' ? '水晶' : '武器'}
                    </span>
                    <b className="pit-display" style={{ color: opt.color }}>
                      {opt.title}
                    </b>
                    <span className="pit-pick-desc">{opt.subtitle}</span>
                    <span className="pit-pick-cta">
                      {opt.kind === 'mod' ? '装入背包' : opt.kind === 'mana' ? '镶嵌水晶' : '选择替换'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="pit-btn"
              data-tone="ghost"
              onClick={() => {
                close();
                onPick(null);
              }}
              style={{ marginTop: 18 }}
            >
              不取补给，直接坠井
            </button>
          </>
        ) : (
          <>
            <h1 id="safe-title" className="pit-display" style={{ fontSize: 30, margin: '6px 0 0' }}>
              换掉哪一把？
            </h1>
            <p style={{ margin: '8px 0 0', fontSize: 12, color: TONE.ink3 }}>
              新武器 <b style={{ color: pending.color }}>{pending.name}</b> 会替换下面其中一把，
              被换掉的枪上已装的模组会全部退回到背包。
            </p>

            <HazardRule tone="amber" />

            <ul className="pit-picks">
              {currentWeapons.map((w, idx) => (
                <li key={`${w.id}_${idx}`}>
                  <button
                    type="button"
                    className="pit-pick pit-pick-replace"
                    onClick={() => {
                      close();
                      onPick(
                        options.find((o) => o.kind === 'weapon') ?? null,
                        idx as 0 | 1
                      );
                    }}
                  >
                    <span className="pit-pick-kind">槽位 {idx + 1}</span>
                    <WeaponThumb id={w.id} scale={3} />
                    <b className="pit-display">{w.name}</b>
                    <span className="pit-pick-cta">替换掉它</span>
                  </button>
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="pit-btn"
              data-tone="ghost"
              onClick={() => setPending(null)}
              style={{ marginTop: 18 }}
            >
              返回上一页
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
