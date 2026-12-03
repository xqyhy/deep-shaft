import { useEffect, useMemo, useRef, useState } from 'react';
import { ArchiveFragment } from '../data/story';
import { HazardRule } from '../ui/instruments';

/* ===========================================================================
   叙事层 · LORE MODAL
   ---------------------------------------------------------------------------
   拾到档案时弹出。打字机节奏（每字 26ms）不是为了炫技，是为了让玩家
   真的逐句读——一份档案只有 3~5 行，读得快就什么都没留下。

   无障碍：role=dialog + aria-modal、Esc 关闭、焦点锁在卡片内、
   正文用 aria-live=polite 让读屏器跟着推进。
   =========================================================================== */

interface LoreModalProps {
  open: boolean;
  fragment: ArchiveFragment | null;
  onClose: () => void;
}

const CHAR_MS = 26;

export function LoreModal({ open, fragment, onClose }: LoreModalProps) {
  const fullText = useMemo(
    () => (fragment ? fragment.lines.filter((l) => l.length > 0).join('\n') : ''),
    [fragment]
  );
  const [shown, setShown] = useState(0);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setShown(0);
    const id = window.setInterval(() => {
      setShown((n) => {
        if (n >= fullText.length) {
          window.clearInterval(id);
          return n;
        }
        return n + 2;
      });
    }, CHAR_MS);
    return () => window.clearInterval(id);
  }, [open, fullText]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => closeRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open || !fragment) return null;

  const done = shown >= fullText.length;
  const visible = fullText.slice(0, shown);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!done) setShown(fullText.length);
      else onClose();
    }
    /* 焦点陷阱：Tab 只在卡片内的可聚焦元素间循环 */
    if (e.key === 'Tab') {
      const nodes = cardRef.current?.querySelectorAll<HTMLElement>('button');
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div className="pit-overlay" role="presentation" onMouseDown={onClose}>
      <div
        className="pit-panel pit-lore"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pit-lore-title"
        ref={cardRef}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <header>
          <span className="pit-label">
            {fragment.kind === 'descender'
              ? '对话 · 第 ' + fragment.floor + ' 层 · 他不回头'
              : '档案 · 第 ' + fragment.floor + ' 层 · ' + fragment.index + '/3'}
          </span>
          <h2 id="pit-lore-title" className="pit-lore-title">
            {fragment.title}
          </h2>
          <p className="pit-lore-speaker">
            {fragment.kind === 'descender'
              ? fragment.speaker + ' · 井 #' + fragment.floor + ' · 当面'
              : fragment.speaker + ' · 记录于井 #' + fragment.floor + String(fragment.index).padStart(2, '0')}
          </p>
        </header>

        <HazardRule tone="amber" />

        <div className="pit-lore-body" aria-live="polite">
          {visible.split('\n').map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {!done && <span className="pit-lore-caret" aria-hidden="true" />}
        </div>

        {done && fragment.hint && (
          <aside className="pit-lore-hint">
            <span className="pit-label">井下笔记</span>
            <p>{fragment.hint}</p>
          </aside>
        )}

        <footer>
          <span className="pit-lore-progress">
            {fragment.kind === 'descender'
              ? done
                ? '问过了 · 不进货档案柜'
                : '他在说…'
              : done
                ? '读完 · 记入档案柜'
                : '正在读出…'}
          </span>
          <button
            type="button"
            className="pit-btn"
            data-tone="fire"
            ref={closeRef}
            onClick={() => {
              if (!done) setShown(fullText.length);
              else onClose();
            }}
          >
            {done ? '收好' : '跳过'}
          </button>
        </footer>
      </div>
    </div>
  );
}
