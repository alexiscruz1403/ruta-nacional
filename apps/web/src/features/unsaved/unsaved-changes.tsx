'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type FieldValues, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';

interface Entry {
  /** The form lives in a side panel: closing the panel only asks about these. */
  panel: boolean;
  /** Resolves to whether it was saved. Without it the dialog does not offer to save. */
  save?: () => Promise<boolean>;
}

interface Pending {
  proceed(): void;
  entries: Entry[];
}

interface UnsavedContextValue {
  register(id: string, entry: Entry | null): void;
  guard(proceed: () => void, options?: { panel?: boolean }): void;
}

const UnsavedContext = createContext<UnsavedContextValue>({
  register: () => undefined,
  guard: (proceed) => proceed(),
});

/** Same tab link to another page of this site, or null. */
function internalLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return null;
  }
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) {
    return null;
  }
  const url = new URL(link.href, location.href);
  const samePage = url.pathname === location.pathname && url.search === location.search;
  return url.origin === location.origin && !samePage ? link : null;
}

/**
 * Asks before leaving a form with unsaved changes: links, back and forward (where the browser
 * lets a page cancel them), F5, sign out and closing a side panel. Reloading with the browser's
 * own button or closing the tab can only show the browser's own message.
 */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const entries = useRef(new Map<string, Entry>());
  // Set while a confirmed exit runs, so it is not intercepted again.
  const leaving = useRef(false);
  // `pending` outlives the question, so the dialog does not change while it fades out.
  const [pending, setPending] = useState<Pending | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);

  const register = useCallback((id: string, entry: Entry | null) => {
    if (entry) entries.current.set(id, entry);
    else entries.current.delete(id);
  }, []);

  const guard = useCallback((proceed: () => void, options?: { panel?: boolean }) => {
    const affected = [...entries.current.values()].filter((e) => !options?.panel || e.panel);
    if (affected.length === 0) proceed();
    else {
      setPending({ proceed, entries: affected });
      setAsking(true);
    }
  }, []);

  useEffect(() => {
    const blocked = () => entries.current.size > 0 && !leaving.current;
    /** Leaves for real; the flag is released once the browser has handled it. */
    const leave = (action: () => void) => {
      leaving.current = true;
      action();
      setTimeout(() => (leaving.current = false), 500);
    };

    const onClick = (e: MouseEvent) => {
      if (!blocked()) return;
      const link = internalLink(e);
      if (!link) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      guard(() =>
        leave(() => {
          // Clicking again runs the link's own handlers (closing the mobile menu, replace...).
          if (link.isConnected) link.click();
          else router.push(link.pathname + link.search + link.hash);
        }),
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const reload =
        e.key === 'F5' || ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r');
      if (!reload || !blocked()) return;
      e.preventDefault();
      guard(() => leave(() => location.reload()));
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (blocked()) e.preventDefault();
    };
    const history = 'navigation' in window ? window.navigation : null;
    const onNavigate = (e: NavigateEvent) => {
      if (e.navigationType !== 'traverse' || !e.cancelable || !blocked()) return;
      e.preventDefault();
      const { key } = e.destination;
      guard(() => leave(() => void history?.traverseTo(key)));
    };

    // Capture on window: before React (and next/link) sees the click.
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('beforeunload', onBeforeUnload);
    history?.addEventListener('navigate', onNavigate);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('beforeunload', onBeforeUnload);
      history?.removeEventListener('navigate', onNavigate);
    };
  }, [guard, router]);

  const discard = () => {
    setAsking(false);
    pending?.proceed();
  };
  const saveAndGo = async () => {
    if (!pending) return;
    setSaving(true);
    let ok = true;
    for (const entry of pending.entries) ok = ok && Boolean(await entry.save?.());
    setSaving(false);
    // Not saved: the form stays, with its errors in sight.
    setAsking(false);
    if (ok) pending.proceed();
  };

  const canSave = pending?.entries.every((e) => e.save) ?? false;
  const value = useMemo(() => ({ register, guard }), [register, guard]);
  return (
    <UnsavedContext.Provider value={value}>
      {children}
      <Dialog.Root open={asking} onOpenChange={(open) => !open && !saving && setAsking(false)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--scrim)] motion-fade" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-32px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-paper p-6 shadow-pop motion-fade">
            <Dialog.Title className="h2">Tenés cambios sin guardar</Dialog.Title>
            <Dialog.Description className="mt-3 text-ink-2">
              {canSave
                ? 'Si salís ahora, se pierde lo que cargaste. Podés guardarlo antes de seguir.'
                : 'Si salís ahora, se pierde lo que cargaste.'}
            </Dialog.Description>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button variant="line" disabled={saving} onClick={() => setAsking(false)}>
                Cancelar
              </Button>
              <Button variant="danger-line" disabled={saving} onClick={discard}>
                Salir sin guardar
              </Button>
              {canSave ? (
                <Button loading={saving} onClick={() => void saveAndGo()}>
                  {saving ? 'Guardando…' : 'Guardar'}
                </Button>
              ) : null}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </UnsavedContext.Provider>
  );
}

/** Runs an action that discards what is being edited, asking first if there is something to lose. */
export function useLeaveGuard() {
  return useContext(UnsavedContext).guard;
}

/** Marks what the component edits as unsaved while `dirty`. */
export function useUnsavedChanges({
  dirty,
  save,
  panel = false,
}: {
  dirty: boolean;
  save?: () => Promise<boolean>;
  panel?: boolean;
}) {
  const id = useId();
  const { register } = useContext(UnsavedContext);
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  const canSave = save !== undefined;
  useEffect(() => {
    if (!dirty) return;
    register(id, {
      panel,
      save: canSave ? () => latest.current?.() ?? Promise.resolve(false) : undefined,
    });
    return () => register(id, null);
  }, [dirty, panel, canSave, id, register]);
}

/** `mutateAsync` as "was it saved?": the mutation's own onError already shows what failed. */
export const saved = (run: Promise<unknown>): Promise<boolean> =>
  run.then(
    () => true,
    () => false,
  );

/** `useUnsavedChanges` for a React Hook Form in a side panel (or a page, with `panel: false`). */
export function useUnsavedForm<In extends FieldValues, Out>(
  form: UseFormReturn<In, unknown, Out>,
  save: { mutateAsync(values: Out): Promise<unknown> },
  { open = true, panel = true, alsoDirty = false } = {},
) {
  const { isDirty } = form.formState;
  useUnsavedChanges({
    dirty: open && (isDirty || alsoDirty),
    panel,
    save: async () => {
      let ok = false;
      await form.handleSubmit(async (values) => {
        ok = await saved(save.mutateAsync(values));
      })();
      return ok;
    },
  });
}
