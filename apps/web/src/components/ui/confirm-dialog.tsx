'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { type ReactNode } from 'react';
import { Button } from './button';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  busy?: boolean;
  onConfirm(): void;
  error?: ReactNode;
  /** Keeps the confirm button off until the form inside is ready (e.g. typing CANCELAR). */
  confirmDisabled?: boolean;
  /** Off without signal (docs/DESIGN.md §8). The driver's actions work without it. */
  needsConnection?: boolean;
  /** `act` for confirmations that are not destructive (a refund, a sale). */
  variant?: 'danger' | 'act';
}

/** Destructive confirmation, 480 px centered, with concrete consequences (docs/DESIGN.md §3.3). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  error,
  confirmDisabled,
  needsConnection,
  variant = 'danger',
}: ConfirmDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--scrim)] motion-fade" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-32px)] max-h-[calc(100dvh-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-paper p-6 shadow-pop motion-fade">
          <Dialog.Title className="h2">{title}</Dialog.Title>
          <Dialog.Description asChild>
            <div className="mt-3 text-ink-2">{children}</div>
          </Dialog.Description>
          {error ? <div className="mt-4">{error}</div> : null}
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="line" disabled={busy}>
                Volver
              </Button>
            </Dialog.Close>
            <Button
              variant={variant}
              loading={busy}
              disabled={confirmDisabled}
              needsConnection={needsConnection}
              onClick={onConfirm}
            >
              {busy ? busyLabel : confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
