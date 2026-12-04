import { useCallback, useEffect, useRef, useState } from 'react';
import { CodexDrawer } from './components/CodexDrawer';
import { HudOverlay } from './components/HudOverlay';
import { LoreModal } from './components/LoreModal';
import { TradeModal } from './components/TradeModal';
import { SafeRoomModal } from './components/SafeRoomModal';
import { WorkbenchModal } from './components/WorkbenchModal';
import { ArchiveFragment } from './data/story';
import { GameEngine } from './engine/GameEngine';
import {
  Difficulty,
  DIFFICULTY_CONFIG,
  GameScreen,
  HudSnapshot,
  RunStats,
  SafeRoomOption,
  TradeOffer,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from './engine/types';
import { HazardRule, Odometer } from './ui/instruments';
import { TONE } from './ui/theme';
import { TitleBackdrop } from './ui/TitleBackdrop';

const DIFFICULTY_ORDER: Difficulty[] = ['casual', 'normal', 'hard'];

/* 三条矿脉：不是功能卡片，是这台机器在告诉你它会怎么杀你 */
const VEINS: { key: string; tone: string; hot: string; name: string; body: string[] }[] = [
  {
    key: 'oil',
    tone: TONE.amber,
    hot: '油 + 火',
    name: '油火爆燃',
    body: ['燃油遇火整片点燃，炸开的泥土会把你埋进自己的弹坑。'],
  },
  {
    key: 'ion',
    tone: TONE.ion,
    hot: '水 + 电',
    name: '全域导电',
    body: ['任何一滩水都能变成一张电网，潮湿时伤害翻倍。'],
  },
  {
    key: 'acid',
    tone: TONE.lime,
    hot: '酸 + 热',
    name: '沸腾酸爆',
    body: ['强酸会吃掉脚下的地砖，也会吃掉浮在上面的东西。'],
  },
];

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('title');
  const [seedInput, setSeedInput] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [safeRoomOptions, setSafeRoomOptions] = useState<SafeRoomOption[] | null>(null);
  const [runStats, setRunStats] = useState<RunStats | null>(null);
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  /* 叙事层：拾到档案时打开，读的过程中暂停世界 */
  const [lore, setLore] = useState<ArchiveFragment | null>(null);
  /* 下行者的交易报价 */
  const [trade, setTrade] = useState<TradeOffer | null>(null);
  /* 档案柜抽屉 */
  const [codexOpen, setCodexOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const workbenchOpenRef = useRef(false);
  const safeRoomRef = useRef<SafeRoomOption[] | null>(null);
  const loreRef = useRef<ArchiveFragment | null>(null);
  const tradeRef = useRef<TradeOffer | null>(null);
  const codexOpenRef = useRef(false);

  workbenchOpenRef.current = workbenchOpen;
  safeRoomRef.current = safeRoomOptions;
  loreRef.current = lore;
  tradeRef.current = trade;
  codexOpenRef.current = codexOpen;

  const startNewRun = useCallback(() => {
    const parsed = parseInt(seedInput.trim(), 10);
    const seed = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;

    if (!engineRef.current) {
      engineRef.current = new GameEngine({
        onHudUpdate: (snap) => setHud(snap),
        onSafeRoom: (opts) => setSafeRoomOptions(opts),
        onLore: (frag) => {
          setLore(frag);
          engineRef.current?.setPaused(true);
        },
        onTrade: (offer) => {
          setTrade(offer);
          engineRef.current?.setPaused(true);
        },
        onGameOver: (stats) => {
          setRunStats(stats);
          setScreen('gameover');
        },
      });
    }

    engineRef.current.sound.unlock();
    engineRef.current.sound.muted = muted;
    engineRef.current.startRun(seed, difficulty);
    /* ?floor=N 直接落到指定层（调试 / 续关） */
    try {
      const wantFloor = parseInt(new URLSearchParams(window.location.search).get('floor') ?? '', 10);
      if (Number.isFinite(wantFloor) && wantFloor > 1) engineRef.current.jumpToFloor(wantFloor);
    } catch {
      /* URL 不可用时忽略 */
    }
    setSafeRoomOptions(null);
    setWorkbenchOpen(false);
    setLore(null);
    setTrade(null);
    setCodexOpen(false);
    setRunStats(null);

    /* ?debug=1 时把引擎挂到 window 上，只给验收脚本用（正式入口不挂） */
    try {
      if (new URLSearchParams(window.location.search).get('debug') === '1') {
        (window as unknown as { __deepshaft?: GameEngine }).__deepshaft = engineRef.current;
      }
    } catch {
      /* URL 不可用时忽略 */
    }

    setScreen('playing');
  }, [difficulty, muted, seedInput]);

  useEffect(() => {
    if (screen !== 'playing') return;
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    /* 精确适配容器尺寸与物理 devicePixelRatio：
       观测父容器而非 canvas 本身，杜绝 ResizeObserver 抖动；
       让画布后端像素与屏幕物理像素 1:1 对齐，彻底根除 CSS 非整数缩放发糊。 */
    const parent = canvas.parentElement;
    const syncCanvasSize = () => {
      const availW = parent ? Math.max(320, parent.clientWidth - 12) : VIEWPORT_WIDTH;
      const availH = parent ? Math.max(200, parent.clientHeight - 12) : VIEWPORT_HEIGHT;
      const ratio = VIEWPORT_WIDTH / VIEWPORT_HEIGHT;
      let fitW = availW;
      let fitH = fitW / ratio;
      if (fitH > availH) {
        fitH = availH;
        fitW = fitH * ratio;
      }
      const cssW = Math.max(320, Math.floor(fitW));
      const cssH = Math.max(200, Math.floor(fitH));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const backW = Math.round(cssW * dpr);
      const backH = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      if (canvas.width !== backW || canvas.height !== backH) {
        canvas.width = backW;
        canvas.height = backH;
      }
    };
    syncCanvasSize();
    const ro = typeof ResizeObserver !== 'undefined' && parent ? new ResizeObserver(syncCanvasSize) : null;
    if (ro && parent) ro.observe(parent);
    window.addEventListener('resize', syncCanvasSize);

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      engine.update(dt, ctx);
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);

    const onKeyDown = (e: KeyboardEvent) => {
      /* 只拦空格（防滚动），Tab 交还给浏览器做焦点导航 */
      if (e.code === 'Space') {
        e.preventDefault();
      }
      if (e.repeat) return;
      /* Esc 关闭改装台（安全屋必须做选择，Esc 由它自己的 onCancel 处理） */
      if (e.code === 'Escape') {
        if (workbenchOpenRef.current && !safeRoomRef.current) {
          setWorkbenchOpen(false);
          engine.setPaused(false);
        }
        return;
      }
      /* B 键开关改装台：不与 Tab 焦点导航冲突，键盘用户可遍历全部 HUD 控件 */
      /* C 开档案柜：只在没有任何模态时生效 */
      if (e.code === 'KeyC') {
        if (safeRoomRef.current || loreRef.current || tradeRef.current) return;
        setCodexOpen((v) => {
          const next = !v;
          engine.setPaused(next);
          return next;
        });
        return;
      }
      if (e.code === 'KeyB') {
        if (safeRoomRef.current || loreRef.current || tradeRef.current) return;
        const next = !workbenchOpenRef.current;
        setWorkbenchOpen(next);
        engine.setPaused(next);
        if (next) engine.markWorkbenchOpened();
        return;
      }
      if (
        !workbenchOpenRef.current &&
        !safeRoomRef.current &&
        !loreRef.current &&
        !tradeRef.current &&
        !codexOpenRef.current
      ) {
        engine.handleKeyDown(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      engine.handleKeyUp(e.code);
    };

    const toWorldPos = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = VIEWPORT_WIDTH / (rect.width || 1);
      const scaleY = VIEWPORT_HEIGHT / (rect.height || 1);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
      };
    };

    const onMouseMove = (e: MouseEvent) => {
      const pos = toWorldPos(e.clientX, e.clientY);
      engine.handleMouseMove(pos.x, pos.y);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (
        workbenchOpenRef.current ||
        safeRoomRef.current ||
        loreRef.current ||
        tradeRef.current ||
        codexOpenRef.current
      ) {
        return;
      }
      const pos = toWorldPos(e.clientX, e.clientY);
      engine.handleMouseMove(pos.x, pos.y);
      engine.handleMouseDown(e.button);
    };

    const onMouseUp = (e: MouseEvent) => {
      engine.handleMouseUp(e.button);
    };

    const onBlur = () => {
      engine.resetInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      engine.resetInputs();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [screen]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (engineRef.current) {
      engineRef.current.sound.muted = next;
      if (next) engineRef.current.sound.stopMusic();
      else engineRef.current.sound.startMusic(hud?.floor ?? 1);
    }
  };

  const cycleDifficulty = () => {
    const idx = DIFFICULTY_ORDER.indexOf(difficulty);
    const next = DIFFICULTY_ORDER[(idx + 1) % DIFFICULTY_ORDER.length];
    setDifficulty(next);
    engineRef.current?.setDifficulty(next);
  };

  /* ---------------- 标题页：矿灯 + 矿脉 + 下潜台 ---------------- */
  if (screen === 'title') {
    const domeSize = 176;
    return (
      <main className="pit-title pit-boot">
        <TitleBackdrop />
        <div className="pit-backdrop-mask" aria-hidden="true" />
        <section className="pit-title-left">
          <h1 className="pit-title-name">
            深井
            <em>DEEP SHAFT</em>
          </h1>

          <ul className="pit-mineral" aria-label="本井三条矿脉">
            {VEINS.map((v) => (
              <li key={v.key}>
                <span
                  className="pit-read pit-mineral-tag"
                  style={{ color: v.tone, fontSize: 12, letterSpacing: '0.06em' }}
                  aria-hidden="true"
                >
                  {v.hot}
                </span>
                <p>
                  <b>{v.name}</b>
                  <br />
                  {v.body[0]}
                </p>
              </li>
            ))}
          </ul>

          <p style={{ margin: '20px 0 0', color: TONE.ink3, fontSize: 11.5, maxWidth: 460 }}>
            矿井只认两件事：你装进弹匣的东西，和你踩碎的地板。
            <br />
            A / D 移动　W 与空格 喷气　左键 射击　E 交互　B 改装　C 档案　F 血瓶
          </p>
        </section>

        <section className="pit-rig" aria-labelledby="rig-title">
          <div className="pit-rig-wrap">
          <div className="pit-rig-inner pit-drop">
            <div className="pit-shaft" aria-hidden="true">
              <div
                className="pit-lens"
                style={{ width: domeSize, height: domeSize, position: 'relative', margin: '0 auto' }}
              >
                <span className="pit-shaft-beam" />
                <span className="pit-shaft-mark" style={{ left: '30%' }} />
                <span className="pit-shaft-mark" style={{ left: '62%', animationDelay: '1.4s' }} />
                <span className="pit-lens-ring" aria-hidden="true" />
                <span className="pit-radar-rings" aria-hidden="true" />
                <span className="pit-radar-sweep" aria-hidden="true" />
                <span className="pit-radar-blips" aria-hidden="true">
                  <i style={{ '--bx': '58%', '--by': '34%', '--bd': '0s' } as React.CSSProperties} />
                  <i style={{ '--bx': '30%', '--by': '62%', '--bd': '1.1s' } as React.CSSProperties} />
                  <i style={{ '--bx': '70%', '--by': '70%', '--bd': '2.3s' } as React.CSSProperties} />
                  <i style={{ '--bx': '42%', '--by': '20%', '--bd': '3.1s' } as React.CSSProperties} />
                </span>
                <span className="pit-shaft-embers">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <i key={i} style={{ left: `${14 + i * 13}%`, animationDelay: `${i * 0.42}s` }} />
                  ))}
                </span>
              </div>
              <p className="pit-label" style={{ textAlign: 'center', marginTop: 10 }}>
                RADAR · 420u · SCANNING
              </p>
            </div>

            <HazardRule tone="amber" />

            <h2 id="rig-title" className="pit-label" style={{ margin: '14px 0 8px' }}>
              下潜难度
            </h2>
            <div className="pit-diff" role="group" aria-labelledby="rig-title">
              {DIFFICULTY_ORDER.map((d) => {
                const cfg = DIFFICULTY_CONFIG[d];
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={difficulty === d}
                    onClick={() => setDifficulty(d)}
                  >
                    <span className="pit-diff-name">{cfg.label}</span>
                    <span className="pit-diff-desc">{cfg.description}</span>
                  </button>
                );
              })}
            </div>

            <div className="pit-seedrow">
              <input
                type="text"
                className="pit-input"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="井号（留空=随机）"
                aria-label="随机种子，留空则随机生成"
                inputMode="numeric"
              />
              <div className="pit-gauge" style={{ width: 64, alignSelf: 'center' }} aria-hidden="true">
                <i style={{ ['--v' as string]: '64%' }} />
              </div>
            </div>

            <button type="button" className="pit-btn pit-launch" data-tone="fire" onClick={startNewRun}>
              下 潜
            </button>
          </div>
          </div>
        </section>
      </main>
    );
  }

  /* ---------------- 结算页：事故报告 ---------------- */
  if (screen === 'gameover' && runStats) {
    const survivors = runStats.equippedMods.length;
    return (
      <main className="pit-report pit-boot">
        <div className="pit-report-card pit-drop">
          <header>
            <span className="pit-label">INCIDENT REPORT · 井 #{runStats.seed}</span>
            <h2 className={runStats.victory ? 'is-win' : 'is-lost'}>
              {runStats.victory ? '熔岩核心已冷却' : '作业终止'}
            </h2>
            <p style={{ margin: '6px 0 0', color: TONE.ink3, fontSize: 11.5 }}>
              {runStats.victory ? '全部矿层清空，记录归档' : `终止原因：${runStats.causeOfDeath}`}
            </p>
          </header>

          <HazardRule tone={runStats.victory ? 'amber' : 'blood'} />

          <dl className="pit-report-stats">
            <div>
              <dt>抵达矿层</dt>
              <dd>
                <Odometer value={runStats.floor} digits={1} />
                <span style={{ color: TONE.ink3, fontSize: 12 }}> / {runStats.maxFloors}</span>
              </dd>
            </div>
            <div>
              <dt>清除目标</dt>
              <dd><Odometer value={runStats.kills} digits={3} /></dd>
            </div>
            <div>
              <dt>单次最高伤害</dt>
              <dd style={{ color: TONE.amber }}><Odometer value={runStats.maxSingleDamage} digits={3} /></dd>
            </div>
            <div>
              <dt>扳机次数</dt>
              <dd><Odometer value={runStats.shotsFired} digits={4} /></dd>
            </div>
            <div>
              <dt>存活时长</dt>
              <dd>{runStats.elapsedSeconds.toFixed(1)} s</dd>
            </div>
            <div>
              <dt>随身模组</dt>
              <dd>{survivors}</dd>
            </div>
          </dl>

          {survivors > 0 && (
            <section aria-labelledby="loadout-title" style={{ marginTop: 18 }}>
              <h2 id="loadout-title" className="pit-label" style={{ margin: '0 0 8px' }}>
                最终装配
              </h2>
              <ul className="pit-loadout">
                {runStats.equippedMods.map((m, i) => (
                  <li key={`${m.id}_${i}`} style={{ borderColor: m.color, color: m.color }}>
                    {m.shortLabel} · {m.name}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
            <button type="button" className="pit-btn" data-tone="fire" onClick={startNewRun}>
              再下一次
            </button>
            <button type="button" className="pit-btn" data-tone="ghost" onClick={() => setScreen('title')}>
              返回井口
            </button>
          </div>
        </div>
      </main>
    );
  }

  const canvasEl = (
    <canvas
      ref={canvasRef}
      width={VIEWPORT_WIDTH}
      height={VIEWPORT_HEIGHT}
      className="pit-canvas"
      aria-label="矿井游戏画面：像素地形与元素物理实时演算"
      role="img"
    />
  );

  return (
    <div className="pit-shell">
      {hud ? (
        <HudOverlay
          hud={hud}
          muted={muted}
          onToggleMute={toggleMute}
          onCycleDifficulty={cycleDifficulty}
          onUsePotion={() => engineRef.current?.usePotion()}
          onOpenWorkbench={() => {
            const next = !workbenchOpen;
            setWorkbenchOpen(next);
            engineRef.current?.setPaused(next);
            if (next) engineRef.current?.markWorkbenchOpened();
          }}
          onSelectWeapon={(idx) => engineRef.current?.switchWeapon(idx)}
        >
          {canvasEl}
        </HudOverlay>
      ) : (
        <div className="pit-shell-stage">{canvasEl}</div>
      )}

      <WorkbenchModal
        open={workbenchOpen && !!hud}
        weapons={hud?.weapons ?? []}
        inventoryMods={hud?.inventoryMods ?? []}
        onEquip={(invIdx, wIdx, sIdx) => engineRef.current?.equipModToSlot(invIdx, wIdx, sIdx)}
        onUnequip={(wIdx, sIdx) => engineRef.current?.unequipModFromSlot(wIdx, sIdx)}
        onClose={() => {
          setWorkbenchOpen(false);
          engineRef.current?.setPaused(false);
        }}
      />

      <LoreModal
        open={!!lore}
        fragment={lore}
        onClose={() => {
          setLore(null);
          /* 交易层还开着就继续保持暂停 */
          if (!tradeRef.current) engineRef.current?.setPaused(false);
        }}
      />

      <TradeModal
        open={!!trade}
        offer={trade}
        onChoose={(choice) => {
          setTrade(null);
          engineRef.current?.resolveTrade(choice);
          engineRef.current?.setPaused(false);
        }}
      />

      <CodexDrawer
        open={codexOpen}
        readIds={hud?.readArchives ?? []}
        onClose={() => {
          setCodexOpen(false);
          engineRef.current?.setPaused(false);
        }}
      />

      <SafeRoomModal
        open={!!safeRoomOptions && !!hud}
        floor={hud?.floor ?? 1}
        options={safeRoomOptions ?? []}
        currentWeapons={(hud?.weapons ?? []).map((w) => ({ name: w.def.name, id: w.def.id }))}
        onPick={(opt, slot) => {
          setSafeRoomOptions(null);
          engineRef.current?.applySafeRoomOption(opt, slot);
        }}
      />
    </div>
  );
}