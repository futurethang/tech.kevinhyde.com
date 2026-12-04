/**
 * ConfirmDialog: a printed card over a halftone scrim.
 */

import { Button, Card } from './';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
  disabled?: boolean;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmVariant = 'primary',
  onConfirm,
  onCancel,
  disabled = false,
}: ConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-paper)]/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="absolute inset-0 halftone text-[var(--color-ink)]/25" onClick={onCancel} />
      <Card className="relative w-full max-w-sm animate-pop" padding="lg" plate="var(--color-blue)">
        <h3 id="confirm-title" className="font-varsity text-2xl normal-case mb-3" style={{ textTransform: 'none' }}>
          {title}
        </h3>
        <p className="text-[var(--color-ink-soft)] mb-6">{message}</p>
        <div className="flex gap-3 items-center">
          <Button variant="ghost" className="flex-1" onClick={onCancel} disabled={disabled}>
            {cancelText}
          </Button>
          <Button variant={confirmVariant} className="flex-1" onClick={onConfirm} disabled={disabled}>
            {confirmText}
          </Button>
        </div>
      </Card>
    </div>
  );
}
