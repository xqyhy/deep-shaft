import type { CSSProperties } from 'react';

/* 深井仪表 · 设计指纹 fp-01
   颜色语义：冷灰=人工结构 / 琥珀=热与光 / 石灰=毒 / 血红=致命。
   圆角只给玻璃与透镜，金属永远直角。 */

export const TONE = {
  amber: '#ffb02e',
  lime: '#8fe04a',
  ion: '#4fc3f7',
  blood: '#ff4d5a',
  ink2: '#a7b6c0',
  ink3: '#7d8d98',
  rule: '#2a333a',
} as const;

export const ELEMENT_TONE: Record<string, string> = {
  fire: '#ffb02e',
  water: '#4fc3f7',
  oil: '#c07bff',
  acid: '#8fe04a',
  electric: '#ffe14f',
};

export function toneOf(element?: string): string {
  return (element && ELEMENT_TONE[element]) || TONE.ink2;
}

/** 把一根针的角度换算成 SVG/旋转变换用的 deg（-90..90） */
export function needleDeg(ratio: number): number {
  const r = Math.max(0, Math.min(1, ratio));
  return -90 + r * 180;
}

export function vStyle(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}
