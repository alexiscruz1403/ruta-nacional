'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ReactNode } from 'react';
import { useLeaveGuard } from '@/features/unsaved/unsaved-changes';
import { Button } from './button';

interface SidePanelProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Fixed footer: Cancel + Save (docs/DESIGN.md §3.3). */
  footer: ReactNode;
  /** While saving the panel cannot be closed. */
  busy?: boolean;
}

/** Create and edit forms open in a 520 px right panel, never a centered modal. */
export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  busy,
}: SidePanelProps) {
  // X, Escape and a click outside ask before losing what was typed. "Cancelar" is explicit.
  const guard = useLeaveGuard();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) onOpenChange(true);
        else guard(() => onOpenChange(false), { panel: true });
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--scrim)] animate-[fade-in_var(--dur-2)_var(--ease)]" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col bg-paper shadow-pop animate-[slide-in-right_var(--dur-3)_var(--ease)]">
          <header className="flex items-start justify-between gap-4 border-b border-rule px-6 py-5">
            <div>
              <Dialog.Title className="h2">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-[13px] text-ink-3">
                  {description}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <Button variant="quiet" size="icon" aria-label="Cerrar" disabled={busy}>
                <X aria-hidden />
              </Button>
            </Dialog.Close>
          </header>
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          <footer className="flex justify-end gap-2 border-t border-rule px-6 py-4">
            {footer}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
