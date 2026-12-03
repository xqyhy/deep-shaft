import { useEffect, useRef } from 'react';
import { TradeOffer } from '../engine/types';
import { HazardRule } from '../ui/instruments';
import { TONE } from '../ui/theme';

/* ===========================================================================
   下行者的交易 · TRADE MODAL
   ---------------------------------------------------------------------------
   他只出两个价，都写在按钮上，没有隐藏代价：
     付 30 点生命 → 一件模组
     付 1 个血瓶 → 本层还没读到的一份档案
   "取消"必须存在 —— 拿命换情报这种事不能靠误触决定。
   =========================================================================== */

interface TradeModalProps {
  open: boolean;
  offer: TradeOffer | null;
  onChoose: (choice: 'hp' | 'potion' | 'cancel' | 'ask' | 'path') => void;
}

/* 他看你的三档态度。文案不是装饰 —— 玩家要靠它判断"他变了没有"。 */
const STAGE_TEXT: Record<TradeOffer['stage'], { tag: string; line: string }> = {
  stranger: { tag: '陌生人', line: '「你带了几条命下来？」' },
  known: { tag: '他认出你了', line: '「你在读他们写的东西。继续。」' },
  seventh: {
    tag: '第七句',
    line: '「你已经是第七句了。这价我给你压了两成——要不要我再往下走一步？」',
  },
};

export function TradeModal({ open, offer, onChoose }: TradeModalProps) {
  const firstRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => firstRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open || !offer) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onChoose('cancel');
    }
  };

  return (
    <div className="pit-overlay" role="presentation" onMouseDown={() => onChoose('cancel')}>
      <div
        className="pit-panel pit-trade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pit-trade-title"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <header>
          <span className="pit-label">
            第 {offer.floor} 层 · 下行者 · {STAGE_TEXT[offer.stage].tag}
          </span>
          <h2 id="pit-trade-title" className="pit-lore-title">
            一个背对你的人
          </h2>
          <p className="pit-lore-speaker">他没有回头。{STAGE_TEXT[offer.stage].line}</p>
        </header>

        <HazardRule tone="ion" />

        <div className="pit-trade-options">
          <button
            type="button"
            className="pit-btn pit-trade-opt"
            data-tone={offer.canPayHp ? 'fire' : 'ghost'}
            disabled={!offer.canPayHp}
            ref={firstRef}
            onClick={() => onChoose('hp')}
          >
            <b>付 {offer.hpCost} 点生命</b>
            <span>
              换一件模组 ·{' '}
              {offer.canPayHp
                ? '你有 ' + offer.hp + ' 点血，付完剩 ' + Math.round(offer.hp - offer.hpCost)
                : '至少要有 ' + (offer.hpCost + 1) + ' 点血才换得起'}
            </span>
          </button>

          <button
            type="button"
            className="pit-btn pit-trade-opt"
            data-tone={offer.canPayPotion && offer.unreadCount > 0 ? 'plain' : 'ghost'}
            disabled={!offer.canPayPotion || offer.unreadCount === 0}
            onClick={() => onChoose('potion')}
          >
            <b>付 1 个血瓶</b>
            <span>
              换一份档案 · 本层还剩 {offer.unreadCount} 份
              {offer.canPayPotion ? '' : ' · 没有血瓶'}
            </span>
          </button>
        </div>

        {offer.pathCost !== undefined && (
          <button
            type="button"
            className="pit-btn pit-trade-opt pit-trade-path"
            data-tone={offer.canPayPath ? 'fire' : 'ghost'}
            disabled={!offer.canPayPath}
            onClick={() => onChoose('path')}
          >
            <b>付 {offer.pathCost} 点生命 · 让他指路</b>
            <span>
              {offer.pathSteps !== undefined
                ? '标出 ' + offer.pathSteps + ' 格长的航线 · 路灯会一路亮过去 · '
                : '标出通往井梯的航线 · '}
              {offer.canPayPath ? '你有 ' + offer.hp + ' 点血' : '血不够'}
            </span>
          </button>
        )}

        {offer.ask && (
          <button
            type="button"
            className="pit-btn pit-trade-opt pit-trade-ask"
            data-tone="plain"
            onClick={() => onChoose('ask')}
          >
            <b>问他是谁</b>
            <span>不花资源 · 每层只能问一次</span>
          </button>
        )}

        <footer style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="pit-lore-progress" style={{ color: TONE.ink3 }}>
            他还在往下走。你可以不换。
          </span>
          <button type="button" className="pit-btn" data-tone="ghost" onClick={() => onChoose('cancel')}>
            走开
          </button>
        </footer>
      </div>
    </div>
  );
}
