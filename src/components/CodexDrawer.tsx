import { useEffect, useRef } from 'react';
import { ARCHIVES, DIVERS } from '../data/story';
import { TONE } from '../ui/theme';

/* ===========================================================================
   档案柜 · CODEX DRAWER
   ---------------------------------------------------------------------------
   按"人"组织，不按"层"组织 —— 玩家记住的是韦岸、岑遥、十号，
   不是"第 3 层第 2 份"。没读到的一律显示 ▓▓▓，不剧透标题。
   =========================================================================== */

interface CodexDrawerProps {
  open: boolean;
  readIds: string[];
  onClose: () => void;
}

export function CodexDrawer({ open, readIds, onClose }: CodexDrawerProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const readSet = new Set(readIds);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => closeRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const total = ARCHIVES.length;
  const found = ARCHIVES.filter((a) => readSet.has(a.id)).length;

  return (
    <div className="pit-overlay" role="presentation" onMouseDown={onClose}>
      <div
        className="pit-panel pit-codex"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pit-codex-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="pit-codex-head">
          <div>
            <span className="pit-label">ARCHIVE · 第七号井</span>
            <h2 id="pit-codex-title" className="pit-lore-title">
              六个人，六层
            </h2>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="pit-read" style={{ fontSize: 13, color: found >= total ? TONE.lime : TONE.ink2 }}>
              {found}/{total}
            </span>
            <button
              type="button"
              className="pit-btn pit-btn-sm"
              data-tone="ghost"
              ref={closeRef}
              onClick={onClose}
            >
              收起 C
            </button>
          </div>
        </header>

        <div className="pit-codex-body">
          {DIVERS.map((d) => {
            const mine = ARCHIVES.filter((a) => a.floor === d.floor);
            const got = mine.filter((a) => readSet.has(a.id)).length;
            return (
              <section key={d.floor} className="pit-codex-person" data-done={got === mine.length ? '1' : '0'}>
                <header>
                  <span className="pit-codex-name">{d.name}</span>
                  <span className="pit-codex-role">
                    {d.role} · 第 {d.floor} 层
                  </span>
                  <span className="pit-codex-count">
                    {got}/{mine.length}
                  </span>
                </header>
                <p className="pit-codex-epitaph">{d.epitaph}</p>
                <ul>
                  {mine.map((a) => {
                    const read = readSet.has(a.id);
                    return (
                      <li key={a.id} data-read={read ? '1' : '0'}>
                        <span className="pit-read pit-codex-idx">{String(a.index).padStart(2, '0')}</span>
                        <span className="pit-codex-title">{read ? a.title : '▓▓▓▓▓▓'}</span>
                        <span className="pit-codex-place">{read ? a.hint.slice(0, 18) + '…' : '未读'}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
