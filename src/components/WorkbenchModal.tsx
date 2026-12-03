import { useMemo, useState } from 'react';
import { compileSlots } from '../engine/WeaponCompiler';
import { ElementType, WeaponInstance, WeaponMod } from '../engine/types';
import { HazardRule, Gauge, useDialog } from '../ui/instruments';
import { TONE, toneOf } from '../ui/theme';

const COMBOS: { need: ElementType[]; label: string; tone: string }[] = [
  { need: ['oil', 'fire'], label: '油火爆燃', tone: TONE.amber },
  { need: ['water', 'electric'], label: '全域雷暴', tone: '#ffe14f' },
  { need: ['water', 'fire'], label: '过热蒸汽', tone: '#cbd5e1' },
  { need: ['acid', 'fire'], label: '沸腾酸爆', tone: TONE.lime },
  { need: ['acid', 'electric'], label: '电解腐蚀', tone: '#bef264' },
];

interface WorkbenchModalProps {
  open: boolean;
  weapons: WeaponInstance[];
  inventoryMods: WeaponMod[];
  onEquip: (invIndex: number, weaponIdx: 0 | 1, slotIdx: number) => void;
  onUnequip: (weaponIdx: 0 | 1, slotIdx: number) => void;
  onClose: () => void;
}

/* 改装台 = 产线视图：左边是原料，右边是配方排，顶上是这台机现在的读数 */
export function WorkbenchModal({
  open,
  weapons,
  inventoryMods,
  onEquip,
  onUnequip,
  onClose,
}: WorkbenchModalProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const dialogRef = useDialog(open);

  const compiled = useMemo(() => weapons.map((w) => compileSlots(w.def, w.slots)), [weapons]);

  /* 关闭后清空持仓，避免下次打开还捏着一块原料 */
  const handleClose = () => {
    setPicked(null);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="pit-overlay"
      aria-labelledby="bench-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClose={() => setPicked(null)}
    >
      <div className="pit-panel pit-bench">
        <header className="pit-bench-head">
          <div>
            <span className="pit-label">LOADOUT BENCH</span>
            <h1 id="bench-title" className="pit-display" style={{ fontSize: 26, margin: '4px 0 0' }}>
              模组改装台
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <p className="pit-read" style={{ fontSize: 11, color: TONE.ink3, margin: 0 }}>
              {picked === null ? '先点左边原料，再点槽位装入' : '已持仓位原料，点槽位落料'}
            </p>
            <button type="button" className="pit-btn pit-btn-sm" data-tone="fire" onClick={handleClose}>
              继续作业
            </button>
          </div>
        </header>

        <HazardRule tone="amber" />

        <div className="pit-bench-body">
          {/* 原料仓 */}
          <aside className="pit-bench-inv" aria-labelledby="inv-title">
            <h2 id="inv-title" className="pit-label">
              原料仓 · {inventoryMods.length}
            </h2>
            {inventoryMods.length === 0 ? (
              <p className="pit-empty">
                仓位空置。
                <br />
                开宝箱、进密室、过层补给都会进料。
              </p>
            ) : (
              <ul className="pit-invlist">
                {inventoryMods.map((mod, idx) => (
                  <li key={`${mod.id}_${idx}`}>
                    <button
                      type="button"
                      className="pit-inv"
                      aria-pressed={picked === idx}
                      onClick={() => setPicked(picked === idx ? null : idx)}
                      style={{ borderLeftColor: mod.color }}
                    >
                      <span className="pit-inv-glyph" style={{ color: mod.color }}>
                        {mod.shortLabel}
                      </span>
                      <span className="pit-inv-text">
                        <b>{mod.name}</b>
                        <em>{mod.description}</em>
                      </span>
                      <span className="pit-read pit-inv-cost" style={{ color: TONE.ion }}>
                        {mod.manaCost}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          {/* 产线 */}
          <section className="pit-bench-line" aria-label="武器配方排">
            {weapons.map((w, wIdx) => {
              const c = compiled[wIdx];
              const els: ElementType[] = [];
              let cur = c.spec;
              while (cur) {
                els.push(...cur.elements);
                cur = cur.onHitPayload as typeof c.spec;
              }
              const set = new Set(els);
              const combos = COMBOS.filter((k) => k.need.every((n) => set.has(n)));
              const payload = (() => {
                let d = 0;
                let p = c.spec.onHitPayload;
                while (p) {
                  d++;
                  p = p.onHitPayload;
                }
                return d;
              })();

              return (
                <article
                  key={`${w.def.id}_${wIdx}`}
                  className="pit-line"
                  data-armed={picked !== null ? '1' : '0'}
                >
                  <div className="pit-line-head">
                    <span className="pit-mag-key" aria-hidden="true">
                      {wIdx + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <b className="pit-display" style={{ fontSize: 18, color: w.def.color }}>
                        {w.def.name}
                      </b>
                      <p style={{ margin: '2px 0 0', fontSize: 11, color: TONE.ink3 }}>{w.def.description}</p>
                    </div>
                    {picked !== null && <span className="pit-line-tag">落料</span>}
                  </div>

                  <div className="pit-line-read">
                    <span>
                      耗蓝 <b>{c.totalManaCost}</b>
                    </span>
                    <span>
                      弹丸 <b>{c.spec.count}</b>
                    </span>
                    <span>
                      反弹 <b>{c.spec.bounces}</b>
                    </span>
                    <span>
                      半径 <b>{c.spec.radius.toFixed(1)}</b>
                    </span>
                    <span>
                      触发层 <b>{payload}</b>
                    </span>
                    {c.depthExceeded && <span style={{ color: TONE.amber }}>递归已封顶</span>}
                  </div>

                  <Gauge
                    v={Math.min(100, (c.totalManaCost / 16) * 100)}
                    label={`单发耗蓝 ${c.totalManaCost} / ${w.def.slotCount} 槽`}
                    fill={TONE.ion}
                  />

                  <ol className="pit-slots" aria-label={`${w.def.name} 槽位`}>
                    {w.slots.map((mod, sIdx) => (
                      <li key={sIdx}>
                        <button
                          type="button"
                          className="pit-slot"
                          data-filled={mod ? '1' : '0'}
                          data-armed={picked !== null ? '1' : '0'}
                          style={mod ? { borderColor: toneOf(mod.element) } : undefined}
                          title={mod ? `${mod.name}：${mod.description}（点击卸下）` : '空槽'}
                          onClick={() => {
                            if (picked !== null) {
                              onEquip(picked, wIdx as 0 | 1, sIdx);
                              setPicked(null);
                            } else if (mod) {
                              onUnequip(wIdx as 0 | 1, sIdx);
                            }
                          }}
                        >
                          <span className="pit-slot-idx pit-read">{String(sIdx + 1).padStart(2, '0')}</span>
                          {mod ? (
                            <>
                              <span className="pit-slot-glyph" style={{ color: mod.color }}>
                                {mod.shortLabel}
                              </span>
                              <span className="pit-slot-name">{mod.name}</span>
                              <span className="pit-read pit-slot-cost">{mod.manaCost}</span>
                            </>
                          ) : (
                            <span className="pit-slot-empty">未装</span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ol>

                  {combos.length > 0 && (
                    <ul className="pit-combos" aria-label="已激活反应">
                      {combos.map((k) => (
                        <li key={k.label} style={{ color: k.tone, borderColor: k.tone }}>
                          {k.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      </div>
    </dialog>
  );
}