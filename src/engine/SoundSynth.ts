/* 全部音效与音乐都由 WebAudio 现场合成 —— 不引入任何外部音频文件，
   因此不存在版权问题，也不增加包体。 */
import { shotRecipe } from '../data/shotRecipes';

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicFloor = 1;
  muted = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.0;
      this.musicGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  private env(dur: number, peak: number, at = 0): { gain: GainNode; now: number } | null {
    if (!this.ctx) return null;
    const now = this.ctx.currentTime + at;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    gain.connect(this.master!);
    return { gain, now };
  }

  /* 统一的振荡器封装。
     加 12ms 线性 attack：起音不硬，这是"不刺耳"最有效的一招 ——
     方波/锯齿 从 0 瞬间跳到峰值时的"啪"声，比音色本身难听得多。 */
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, at = 0): void {
    const e = this.env(dur, peak * 0.7, at);
    if (!e || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    const atk = Math.min(0.012, dur * 0.25);
    osc.frequency.setValueAtTime(f0, e.now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), e.now + dur);
    /* 重新排包络：先 12ms 爬升到峰值，再衰减 */
    e.gain.gain.cancelScheduledValues(e.now);
    e.gain.gain.setValueAtTime(0.0001, e.now);
    e.gain.gain.linearRampToValueAtTime(peak, e.now + atk);
    e.gain.gain.exponentialRampToValueAtTime(0.0001, e.now + dur);
    osc.connect(e.gain);
    osc.start(e.now);
    osc.stop(e.now + dur + 0.02);
  }

  /* ── 射击 ───────────────────────────────────────────────
     实现从【配方表】读参数（data/shotRecipes.ts），而不是在这里硬编码。
     这样 audioLint 检查的和玩家听到的是同一份数据 —— 检测不可能漂移。

     配方层已经保证了三条硬规则（见 shotRecipes.ts 注释）：
       · 起始频率 ≤ 2kHz；· >900Hz 的振幅 ≤ 0.09；· 方波只在 ≤400Hz。
     这里只负责"照做"：每个 partial 一个振荡器，配上 12ms attack。 */
  playShoot(weaponId: string): void {
    if (!this.ready) return;
    const rec = shotRecipe(weaponId);
    const j = () => 0.94 + Math.random() * 0.12;
    const v = () => 0.9 + Math.random() * 0.2;
    /* 每把枪 3 个变体：只抖动音高与音量，不改频谱结构 */
    const pv = v();
    for (const p of rec.partials) {
      this.tone(p.type, p.f0 * j(), p.f1 * j(), p.dur, p.amp * pv, p.at);
    }
    if (rec.noise) {
      this.playNoise(rec.noise.dur, rec.noise.cutoff * j(), rec.noise.amp * pv, rec.noise.at);
    }
  }

  /* 装填：机械弹簧 + 上膛 */
  playReload(): void {
    if (!this.ready) return;
    this.playNoise(0.07, 900, 0.07);
    this.tone('square', 180, 120, 0.06, 0.05, 0.08);
    this.playNoise(0.05, 1400, 0.06);
  }

  /* 空仓：干涩的撞针 */
  playDryFire(): void {
    if (!this.ready) return;
    this.tone('square', 340, 200, 0.03, 0.05);
    this.playNoise(0.03, 2400, 0.04);
  }

  /* 换枪：弹匣落位 */
  playSwap(): void {
    if (!this.ready) return;
    this.playNoise(0.06, 1200, 0.06);
    this.tone('triangle', 420, 620, 0.07, 0.06);
  }

  /* ── 命中 / 受伤 ──────────────────────────────────────── */
  playHit(heavy = false): void {
    if (!this.ready) return;
    this.tone('triangle', heavy ? 240 : 420, 90, 0.055, heavy ? 0.12 : 0.07);
  }

  playPlayerHurt(): void {
    if (!this.ready) return;
    this.tone('sawtooth', 180, 65, 0.19, 0.16);
    this.playNoise(0.12, 700, 0.08);
  }

  playShieldBreak(): void {
    if (!this.ready) return;
    this.playNoise(0.3, 2600, 0.14);
    this.tone('square', 1400, 220, 0.28, 0.12);
  }

  playExplosion(intensity = 1): void {
    if (!this.ready) return;
    const dur = Math.min(0.42, 0.18 + intensity * 0.12);
    this.playNoise(dur, 420, Math.min(0.26, 0.14 * intensity));
    this.tone('sine', 120, 28, dur, Math.min(0.25, 0.14 * intensity));
  }

  playElectric(): void {
    if (!this.ready || !this.ctx) return;
    for (let i = 0; i < 3; i++) {
      this.tone('sawtooth', 1400 + Math.random() * 800, 300, 0.06, 0.07, i * 0.03);
    }
  }

  /* ── 交互 ─────────────────────────────────────────────── */
  playPickup(): void {
    if (!this.ready) return;
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone('sine', f, f, 0.12, 0.1, i * 0.055));
  }

  playChestOpen(): void {
    if (!this.ready) return;
    this.playNoise(0.18, 600, 0.07);
    [392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.09, 0.06 + i * 0.07));
  }

  playUIClick(): void {
    if (!this.ready) return;
    this.tone('square', 720, 520, 0.04, 0.05);
  }

  playDeny(): void {
    if (!this.ready) return;
    this.tone('square', 220, 160, 0.1, 0.07);
    this.tone('square', 165, 120, 0.12, 0.06, 0.09);
  }

  playPortal(): void {
    if (!this.ready) return;
    [330, 440, 554.37, 659.25].forEach((f, i) => this.tone('triangle', f, f, 0.26, 0.09, i * 0.07));
  }

  playLevelClear(): void {
    if (!this.ready) return;
    const notes = [261.63, 329.63, 392, 523.25, 659.25];
    notes.forEach((f, i) => this.tone('triangle', f, f, 0.4, 0.1, i * 0.11));
  }

  playBossRoar(): void {
    if (!this.ready) return;
    this.tone('sawtooth', 90, 38, 0.7, 0.18);
    this.playNoise(0.6, 300, 0.14);
  }

  playGeodeBurst(): void {
    if (!this.ready) return;
    this.playNoise(0.35, 1800, 0.16);
    this.tone('sine', 300, 60, 0.4, 0.14);
  }

  playEmptyMana(): void {
    if (!this.ready) return;
    this.tone('square', 150, 110, 0.09, 0.06);
  }


  /* ── 命中材质：打在不同材料上的声音要不一样 ──────────────────
     这是"武器手感"的第二层：开枪只是开始，打中了什么才是反馈。
     全部用中低频，绝不在 2kHz 以上堆能量。 */
  playImpact(material: 'stone' | 'metal' | 'flesh' | 'liquid'): void {
    if (!this.ready) return;
    const j = () => 0.94 + Math.random() * 0.12;
    switch (material) {
      case 'stone':
        this.tone('triangle', 200 * j(), 90, 0.06, 0.09);
        this.playNoise(0.05, 900, 0.06);
        break;
      case 'metal':
        this.tone('sine', 560 * j(), 420, 0.11, 0.07);
        this.tone('sine', 840 * j(), 620, 0.09, 0.04);
        break;
      case 'flesh':
        this.tone('triangle', 130 * j(), 70, 0.08, 0.1);
        this.playNoise(0.07, 420, 0.07);
        break;
      case 'liquid':
        this.tone('sine', 320 * j(), 180, 0.07, 0.05);
        this.playNoise(0.09, 1100, 0.05);
        break;
    }
  }

  /* 换弹的第二变体：拉栓 / 弹链两种机械感交替，避免每次一样的"咔" */
  playReloadVariant(): void {
    if (!this.ready) return;
    if (Math.random() < 0.5) {
      this.playNoise(0.05, 700, 0.06);
      this.tone('triangle', 220, 140, 0.05, 0.05, 0.06);
      this.playNoise(0.04, 1200, 0.05, 0.1);
    } else {
      this.tone('square', 300, 190, 0.04, 0.045);
      this.playNoise(0.03, 1600, 0.04, 0.035);
      this.playNoise(0.05, 800, 0.06, 0.08);
    }
  }

  private playNoise(duration: number, cutoffHz: number, volume: number, at = 0): void {
    if (!this.ctx || !this.master) return;
    if (!this.noiseBuffer) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.6);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const now = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    /* Q 压到 0.7：默认 1 会在截止点附近产生一个共振峰，那个峰正是"刺"的来源 */
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(cutoffHz, now);
    /* 再串一个 highpass 削掉 80Hz 以下的"轰隆"——低频堆积会让整体听起来糊 */
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(80, now);
    const gain = this.ctx.createGain();
    const atk = Math.min(0.008, duration * 0.3);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(hp);
    hp.connect(gain);
    gain.connect(this.master);
    /* 随机起始偏移：同一段噪声连放不会听起来像"卡带" */
    src.start(now, Math.random() * 0.3);
    src.stop(now + duration + 0.02);
  }

  /* ── 背景音乐：程序化环境音 ───────────────────────────────
     每层一套调式与节奏，低频 drone + 稀疏拨弦。
     没有任何采样，改动调式只是改几个数字。 */
  startMusic(floor: number): void {
    if (!this.ctx || this.muted) return;
    if (this.musicTimer !== null && this.musicFloor === floor) return;
    this.stopMusic();
    this.musicFloor = floor;
    if (this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicGain.gain.setTargetAtTime(0.5, this.ctx.currentTime, 1.2);
    }
    this.musicStep = 0;
    const interval = floor <= 1 ? 1400 : floor <= 3 ? 1150 : 900;
    this.musicTimer = window.setInterval(() => this.musicTick(), interval);
    this.musicTick();
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.5);
    }
  }

  private musicTick(): void {
    if (!this.ready || !this.ctx || !this.musicGain) return;
    /* 每层一套五声音阶根音，越深越低沉 */
    const ROOTS: Record<number, number> = { 1: 130.81, 2: 116.54, 3: 98.0, 4: 87.31, 5: 82.41, 6: 73.42 };
    const root = ROOTS[this.musicFloor] ?? 110;
    const PENTA = [0, 3, 5, 7, 10, 12, 15];
    const step = this.musicStep++;

    /* 低频 drone：每 8 步换一次 */
    if (step % 8 === 0) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = root / 2;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.16, now + 1.4);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 7.5);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 7.6);
    }

    /* 稀疏拨弦：随机落在五声音阶上 */
    if (step % 2 === 0 && Math.random() < 0.62) {
      const deg = PENTA[Math.floor(Math.random() * PENTA.length)];
      const f = root * Math.pow(2, deg / 12);
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.7);
    }
  }
}
