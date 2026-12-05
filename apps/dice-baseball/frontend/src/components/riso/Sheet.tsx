/**
 * Bottom sheet: a printed card that slides up over a halftone scrim.
 */

import { useEffect, type ReactNode } from 'react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  labelledBy?: string;
}

export function Sheet({ open, onClose, title, children, footer, labelledBy }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-[var(--color-paper)]/60 halftone text-[var(--color-ink)]/20 cursor-default"
        onClick={onClose}
      />
      <div className="relative w-full max-w-xl max-h-[88dvh] flex flex-col bg-[var(--color-paper-light)] border-[2.5px] border-b-0 border-[var(--color-ink)] shadow-[0_-6px_0_var(--color-pink)] animate-sheet-up">
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b-[2.5px] border-dashed border-[var(--color-ink)]">
          <div className="min-w-0 flex-1">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-10 w-10 -mr-2 grid place-items-center font-varsity text-xl hover:text-[var(--color-pink-deep)]"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="px-5 py-4 border-t-[2.5px] border-[var(--color-ink)] bg-[var(--color-paper)] pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
