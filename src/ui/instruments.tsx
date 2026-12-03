import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

/* 仪表读数：数字变化时闪一次琥珀，读起来像真仪表 */
export function Odometer({ value, digits = 3 }: { value: number; digits?: number }) {
  const text = Math.max(0, Math.round(value)).toString().padStart(digits, '0');
  const prev = useRef(text);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (prev.current !== text) {
      prev.current = text;
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 240);
      return () => clearTimeout(t);
    }
  }, [text]);

  return <span className={`pit-read pit-odo${flash ? ' is-changed' : ''}`}>{text}</span>;
}

/* 刻度盘指针：装填即扫到目标角度 */
export function Needle({
  deg,
  label,
  tone = 'amber',
}: {
  deg: number;
  label: string;
  tone?: 'amber' | 'blood' | 'ion';
}) {
  return (
    <div className="pit-needle">
      <div className="pit-needle-dial" style={{ '--needle-deg': `${deg}deg` } as CSSProperties}>
        <span className="pit-needle-arm" data-tone={tone} />
        <span className="pit-needle-hub" />
      </div>
      <span className="pit-label">{label}</span>
    </div>
  );
}

/* 分区条纹：纯装饰，不承载语义，因此 aria-hidden */
export function HazardRule({ tone = 'amber' }: { tone?: 'amber' | 'blood' | 'lime' | 'ion' }) {
  return <div className="pit-hazardrule" data-tone={tone} aria-hidden="true" />;
}

export function Gauge({
  v,
  label,
  fill,
  variant,
  className,
}: {
  v: number;
  label: string;
  fill?: string;
  variant?: 'tick' | 'plain';
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, v));
  const labelId = useRef(`g-${Math.random().toString(36).slice(2, 9)}`).current;
  return (
    <div className={`pit-gaugewrap${className ? ` ${className}` : ''}`}>
      <div
        className="pit-gauge"
        data-variant={variant === 'plain' ? undefined : 'tick'}
        role="meter"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : undefined}
      >
        <i style={{ '--v': `${pct}%`, ...(fill ? { '--fill': fill } : {}) } as CSSProperties} />
      </div>
      {label ? (
        <span className="pit-label" id={labelId}>
          {label}
        </span>
      ) : null}
    </div>
  );
}

/* 原生 <dialog> 包一层：焦点、Esc、返回焦点交给浏览器，不手写 focus trap */
export function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  return ref;
}
/* Boss 血量：径向环。46px 的圆比一条 96px 的横条更容易在密集顶栏里被看见。 */
export function PulseRing({
  value,
  max,
  phase = 1,
  label = 'Boss',
}: {
  value: number;
  max: number;
  phase?: 1 | 2;
  label?: string;
}) {
  const r = 19;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="pit-ring" data-phase={phase} role="meter" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} aria-label={`${label} 生命值 ${Math.round(value)} / ${max}`}>
      <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
        <circle className="pit-ring-track" cx="23" cy="23" r={r} />
        <circle
          className="pit-ring-fill"
          cx="23"
          cy="23"
          r={r}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
        />
      </svg>
      <div className="pit-ring-text">
        <b>{Math.round(value)}</b>
        <span>{phase === 2 ? '暴走' : '核心'}</span>
      </div>
    </div>
  );
}
