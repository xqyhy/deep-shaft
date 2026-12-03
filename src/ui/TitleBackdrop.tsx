import { useEffect, useRef } from 'react';
import { GameEngine } from '../engine/GameEngine';
import { VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from '../engine/types';

/* 标题页背景：跑一个真实的 GameEngine 实例，用脚本模拟玩家操作。
   不是录屏，是真的在打——地形会塌、油会燃、敌人会追。
   帧率压到 30fps，页面不可见时停摆；prefers-reduced-motion 时只渲染一帧静帧。 */
export function TitleBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const engine = new GameEngine({
      onHudUpdate() {},
      onSafeRoom() {},
      onGameOver() {},
    });
    engine.sound.muted = true;
    engine.startRun(20261128, 'casual');

    /* ---- 演示脚本：让这台机器自己玩 ---- */
    const keys = ['KeyA', 'KeyD'];
    let held: string | null = null;
    let nextMove = 0;
    let nextJump = 0;
    let nextAim = 0;
    let aimX = VIEWPORT_WIDTH * 0.7;
    let aimY = VIEWPORT_HEIGHT * 0.5;

    const drive = (t: number) => {
      if (t > nextMove) {
        if (held) engine.handleKeyUp(held);
        held = Math.random() < 0.28 ? null : keys[(Math.random() * 2) | 0];
        if (held) engine.handleKeyDown(held);
        nextMove = t + 0.9 + Math.random() * 1.6;
      }
      if (t > nextJump) {
        engine.handleKeyDown('Space');
        window.setTimeout(() => engine.handleKeyUp('Space'), 220);
        nextJump = t + 2.2 + Math.random() * 2.4;
      }
      if (t > nextAim) {
        aimX = 200 + Math.random() * (VIEWPORT_WIDTH - 400);
        aimY = 160 + Math.random() * (VIEWPORT_HEIGHT - 400);
        engine.handleMouseMove(aimX, aimY);
        engine.handleMouseDown(0);
        window.setTimeout(() => engine.handleMouseUp(0), 420 + Math.random() * 700);
        nextAim = t + 0.55 + Math.random() * 0.9;
      }
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const STEP = 1 / 30;

    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (ts - last) / 1000);
      last = ts;
      acc += dt;
      if (acc < STEP) return;
      acc = 0;
      drive(ts / 1000);
      engine.update(dt, ctx);
    };

    if (reduce) {
      /* 只画一帧：给不看动效的人一张真实的游戏静帧 */
      engine.update(1 / 60, ctx);
      engine.update(1 / 60, ctx);
      return () => engine.resetInputs();
    }

    raf = requestAnimationFrame(frame);
    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      engine.resetInputs();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={VIEWPORT_WIDTH}
      height={VIEWPORT_HEIGHT}
      className="pit-backdrop"
      aria-hidden="true"
    />
  );
}
