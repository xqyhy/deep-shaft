import { useEffect, useRef } from 'react';
import { drawWeaponSprite, WEAPON_SPRITES } from '../data/weaponSprites';

/* 弹匣卡左侧的像素缩略图：用同一份贴图，保证 HUD 与游戏内是同一把枪 */
export function WeaponThumb({ id, scale = 2 }: { id: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    const sprite = WEAPON_SPRITES[id];
    if (!sprite) return;
    ctx.imageSmoothingEnabled = false;
    /* 从矩阵本身读尺寸，不写死 24×14 —— v24 把矩阵扩到 32×18 之后，
       写死尺寸会把枪裁掉一半。 */
    const mh = sprite.rows.length;
    const mw = mh > 0 ? sprite.rows[0].length : 0;
    drawWeaponSprite(ctx, sprite, 0, 0, scale, mw * scale, mh * scale);
  }, [id, scale]);
  const sp = WEAPON_SPRITES[id];
  const mh = sp ? sp.rows.length : 18;
  const mw = sp && mh > 0 ? sp.rows[0].length : 32;
  const w = mw * scale;
  const h = mh * scale;
  return <canvas ref={ref} width={w} height={h} className="pit-thumb" aria-hidden="true" />;
}
