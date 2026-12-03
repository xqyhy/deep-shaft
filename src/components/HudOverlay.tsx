import { ReactNode, memo, useMemo, useState } from 'react';
import { compileSlots } from '../engine/WeaponCompiler';
import { DIFFICULTY_CONFIG, FLOOR_BIOMES, HudSnapshot } from '../engine/types';
import { Gauge, Odometer, PulseRing } from '../ui/instruments';
import { WeaponThumb } from '../ui/WeaponThumb';
import { TONE } from '../ui/theme';

interface HudOverlayProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onCycleDifficulty: () => void;
  onUsePotion: () => void;
  onOpenWorkbench: () => void;
  onSelectWeapon: (index: 0 | 1) => void;
  children: ReactNode;
}

const STATUS_LABEL: { key: keyof HudSnapshot['statuses']; text: string; tone: string }[] = [
  { key: 'burning', text: '灼烧', tone: TONE.amber },
  { key: 'electrified', text: '感电', tone: '#ffe14f' },
  { key: 'corroded', text: '腐蚀', tone: TONE.lime },
  { key: 'wet', text: '潮湿', tone: TONE.ion },
  { key: 'chilled', text: '冰缓', tone: '#a5f3fc' },
  { key: 'scalded', text: '烫伤', tone: '#e2e8f0' },
];

/* 仪表顶栏：左=生理读数，中=矿况，右=机器开关 */
export const HudOverlay = memo(function HudOverlay({
  hud,
  muted,
  onToggleMute,
  onCycleDifficulty,
  onUsePotion,
  onOpenWorkbench,
  onSelectWeapon,
  children,
}: HudOverlayProps) {
  const [guideDismissed, setGuideDismissed] = useState(false);

  const allTutorialDone =
    hud.tutorial.moved && hud.tutorial.jetpacked && hud.tutorial.shot && hud.tutorial.openedWorkbench;
  const showGuide = hud.floor === 1 && !guideDismissed && !allTutorialDone;
  const diff = DIFFICULTY_CONFIG[hud.difficulty];
  const inVault = hud.regionId.endsWith('_vault');
  const threat = hud.bossHp !== null ? hud.bossName ?? '首领' : hud.enemiesAlive > 6 ? '拥挤' : hud.enemiesAlive > 0 ? '零星' : '静默';
  const threatTone = hud.bossHp !== null ? TONE.blood : hud.enemiesAlive > 0 ? TONE.amber : TONE.lime;

  const compiledWeapons = useMemo(
    () => hud.weapons.map((w) => compileSlots(w.def, w.slots)),
    [hud.weapons]
  );

  return (
    <div className="pit-shell">
      <a href="#pit-stage" className="pit-skip">
        跳到游戏画面
      </a>
      {/* ── 顶栏 ─────────────────────────────── */}
      <header className="pit-bar" aria-label="矿井仪表">
        <div className="pit-bar-group">
          <Gauge v={(hud.hp / hud.maxHp) * 100} label="HP" fill={TONE.blood} />
          <span className="pit-read pit-bar-num" style={{ color: TONE.blood }}>
            <Odometer value={hud.hp} digits={3} />
          </span>

          <Gauge v={(hud.mana / hud.maxMana) * 100} label="MANA" fill={TONE.ion} />
          <span className="pit-read pit-bar-num" style={{ color: TONE.ion }}>
            <Odometer value={hud.mana} digits={2} />
          </span>

          <Gauge v={(hud.jetpack / hud.maxJetpack) * 100} label="JET" fill={TONE.amber} />

          <button
            type="button"
            className="pit-btn pit-btn-sm"
            data-tone={hud.potions > 0 ? 'plain' : 'ghost'}
            onClick={onUsePotion}
            disabled={hud.potions <= 0}
            title="按 F 或 H 立即回复 35 点生命，过层自动补满"
          >
            血瓶 {hud.potions}/{hud.maxPotions}
          </button>

          <ul className="pit-status" aria-label="当前异常状态">
            {STATUS_LABEL.filter((s) => hud.statuses[s.key]).map((s) => (
              <li key={s.key} style={{ borderColor: s.tone, color: s.tone }}>
                {s.text}
              </li>
            ))}
          </ul>
        </div>

        <div className="pit-bar-group pit-bar-center">
          <span className="pit-read" style={{ fontSize: 12, color: TONE.ink2 }}>
            第 {hud.floor}/{hud.maxFloors} 层
          </span>
          <span
            className="pit-display"
            style={{ fontSize: 17, color: inVault ? '#fde68a' : FLOOR_BIOMES[hud.floor]?.color ?? TONE.ink2 }}
          >
            {hud.regionName}
          </span>
          <span className="pit-read" style={{ fontSize: 11, color: TONE.ink3 }}>
            {inVault ? '按 E 返回主区域' : hud.portalUnlocked ? '井梯已通' : '尚未清场'}
          </span>

          {/* 档案进度：故事是这一版的第二条主线，必须常驻可见 */}
          <span
            className="pit-read pit-archives"
            title="本层档案：读到全部 3 份会补满血瓶上限"
            style={{ color: hud.archives.found >= hud.archives.total ? TONE.lime : TONE.ink2 }}
          >
            档案 {hud.archives.found}/{hud.archives.total}
          </span>

          <span className="pit-threat" style={{ borderColor: threatTone, color: threatTone }}>
            <i className="pit-pulse" aria-hidden="true" />
            {threat} {hud.enemiesAlive}
          </span>

          {hud.bossHp !== null && hud.bossMaxHp !== null && (
            <div className="pit-boss" role="group" aria-label="熔岩核心生命值">
              <span style={{ color: TONE.blood, fontSize: 11.5 }}>{hud.bossName ?? '首领'}</span>
              <PulseRing
                value={hud.bossHp}
                max={hud.bossMaxHp}
                phase={hud.bossPhase}
                label={hud.bossName ?? '首领'}
              />
            </div>
          )}
        </div>

        <div className="pit-bar-group">
          <span className="pit-read pit-seed" title="本局井号">
            #{hud.seed}
          </span>
          <button type="button" className="pit-btn pit-btn-sm" onClick={onCycleDifficulty} title={diff.description}>
            难度 · {diff.label}
          </button>
          <button type="button" className="pit-btn pit-btn-sm" onClick={onOpenWorkbench} aria-keyshortcuts="B">
            改装台 B
          </button>
          <button
            type="button"
            className="pit-btn pit-btn-sm"
            data-tone="ghost"
            onClick={onToggleMute}
            aria-pressed={muted}
          >
            {muted ? '静音' : '音效'}
          </button>
        </div>
      </header>

      {/* ── 提示条 ───────────────────────────────────
          一次只显示一条。TRAP 用血红左边框，HINT 用琥珀，QUEST 用离子蓝 ——
          颜色本身就是"这是危险 / 这是技巧 / 这是任务"的分类。 */}
      {/* 连杀：只在大连杀时出现，不做成常驻数字 ——
          常驻数字会让玩家盯着数字而不是盯着敌人。 */}
      {hud.combo >= 3 && (
        <div className="pit-combo" aria-live="polite">
          <b>{hud.combo}</b>
          <span>连杀</span>
          <i style={{ width: Math.max(0, Math.min(100, (hud.comboTimer / 4) * 100)) + '%' }} />
        </div>
      )}

      {hud.tip && (
        <div
          className="pit-tip pit-rise"
          data-kind={hud.tip.kind}
          style={{ borderLeftColor: hud.tip.color }}
          role="status"
          aria-live="polite"
        >
          <span className="pit-label" style={{ color: hud.tip.color }}>
            {hud.tip.kind === 'trap' ? '危险 · 本层' : hud.tip.kind === 'quest' ? '目标' : '提示'}
          </span>
          <b style={{ color: hud.tip.color }}>{hud.tip.title}</b>
          <span className="pit-tip-body">{hud.tip.body}</span>
        </div>
      )}

      {showGuide && (
        <div className="pit-guide pit-rise">
          <span className="pit-label" style={{ color: TONE.amber }}>
            开工检查
          </span>
          <ul>
            {[
              [hud.tutorial.moved, 'A / D 移动'],
              [hud.tutorial.jetpacked, 'W / 空格 喷气悬停'],
              [hud.tutorial.shot, '左键射击 · 引爆油桶水囊'],
              [hud.tutorial.openedWorkbench, 'B 打开改装台'],
            ].map(([done, text]) => (
              <li key={String(text)} data-done={done ? '1' : '0'}>
                {text as string}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setGuideDismissed(true)} aria-label="收起开工检查">
            ×
          </button>
        </div>
      )}

      {/* ── 任务面板 ─────────────────────────────────
          四条目标常驻可见，完成的划掉。不做成弹窗 —— 任务引导应该
          一直看得见，而不是"需要按某个键才想起来"。 */}
      <aside className="pit-quests" aria-label="当前目标">
        <span className="pit-label">目标</span>
        <ul>
          {hud.questProgress.map((q) => (
            <li key={q.id} data-done={q.done ? '1' : '0'} data-claimed={q.claimed ? '1' : '0'}>
              <span className="pit-quest-title">{q.title}</span>
              <span className="pit-read pit-quest-num">
                {q.claimed ? '已领取' : q.cur + '/' + q.target}
              </span>
            </li>
          ))}
        </ul>
        <span className="pit-quests-hint">
          C 档案柜 · B 改装台 · E 交互 · F 血瓶
        </span>
      </aside>

      {/* ── 舞台 ─────────────────────────────── */}
      <main className="pit-stage" id="pit-stage">
        {children}
        <p className="pit-warn pit-rise" role="status" aria-live="polite" hidden={hud.manaWarningTimer <= 0}>
          魔力见底{hud.switchHint ? '，按 2 或 Q 换零耗弹匣' : ''}
        </p>
      </main>

      {/* ── 底栏：弹匣 ───────────────────────── */}
      <footer className="pit-dock">
        <div className="pit-mags">
          {hud.weapons.map((w, idx) => {
            const active = idx === hud.activeWeaponIndex;
            const c = compiledWeapons[idx];
            const chain: string[] = [];
            let cur = c.spec;
            while (cur) {
              chain.push(...cur.elements);
              cur = cur.onHitPayload as typeof c.spec;
            }
            return (
              <button
                key={`${w.def.id}_${idx}`}
                type="button"
                className="pit-mag"
                aria-pressed={active}
                onClick={() => onSelectWeapon(idx as 0 | 1)}
              >
                <span className="pit-mag-key" aria-hidden="true">
                  {idx + 1}
                </span>
                <WeaponThumb id={w.def.id} scale={2} />
                <span className="pit-mag-body">
                  <span className="pit-mag-name" style={{ color: w.def.color }}>
                    {w.def.name}
                  </span>
                  <span className="pit-read pit-mag-read">
                    耗蓝 {c.totalManaCost}　弹丸 {c.spec.count}
                    {c.spec.bounces > 0 ? `　反弹 ${c.spec.bounces}` : ''}
                  </span>
                </span>
                <span className="pit-mag-slots" aria-label={`槽位 ${w.slots.length} 个`}>
                  {w.slots.map((mod, sIdx) => (
                    <i
                      key={sIdx}
                      data-filled={mod ? '1' : '0'}
                      style={mod ? { background: mod.color, borderColor: mod.color } : undefined}
                      title={mod ? `${mod.name}：${mod.description}` : '空槽'}
                    >
                      {mod ? mod.shortLabel : ''}
                    </i>
                  ))}
                </span>
                {chain.length > 0 && (
                  <span className="pit-mag-chain" aria-hidden="true">
                    {[...new Set(chain)].map((el) => (
                      <b key={el} data-el={el} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="pit-dock-keys">
          A/D 移动 · W 喷气 · 左键 射击 · 1/2/Q 换枪 · B 改装台 · C 档案柜 · E 交互 · F 血瓶
        </p>
      </footer>
    </div>
  );
});