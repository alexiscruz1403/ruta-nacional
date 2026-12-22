'use client';

import {
  type DeckSize,
  LAYOUT_LIMITS,
  SEAT_TYPES,
  SEAT_TYPE_LABELS,
  type SeatLayout,
  type SeatType,
  seatLayoutInputSchema,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Eraser, PaintBucket, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { SeatBox, seatClassName } from '@/components/seat-map/seat';
import { SeatGrid } from '@/components/seat-map/seat-grid';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { TabFade } from '@/components/ui/tab-fade';
import { Sheet } from '@/components/ui/sheet';
import { DetailSkeleton } from '@/components/ui/skeletons';
import { ErrorState } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { plural } from '@/lib/format';
import { saved as wasSaved, useUnsavedChanges } from '@/features/unsaved/unsaved-changes';
import {
  type DeckDraft,
  cellKey,
  cellsFromSeats,
  dimensionError,
  fillDeck,
  numbersByCell,
  paint,
  resolveDeck,
  strokeTarget,
  toSeatCells,
} from './editor-state';

const TOOLS = SEAT_TYPES.map((t) => ({ value: t, label: SEAT_TYPE_LABELS[t] }));

const DEFAULT_DECK: DeckSize = { rows: 11, cols: 5 };

const toDraft = (d: DeckSize): DeckDraft => ({ rows: String(d.rows), cols: String(d.cols) });

/** Page `/admin/planos/[id]`: loads the plan (or starts a blank one for `nuevo`). */
export function LayoutEditorPage({ id }: { id: string }) {
  const isNew = id === 'nuevo';
  const query = useQuery({
    queryKey: ['seat-layouts', id],
    queryFn: () => api<SeatLayout>(`/seat-layouts/${id}`),
    enabled: !isNew,
  });
  if (isNew) return <LayoutEditor layout={null} />;
  if (query.isPending)
    return <DetailSkeleton label="Cargando el plano" sheets={['h-24', 'h-96']} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <LayoutEditor key={query.data.updatedAt} layout={query.data} />;
}

function LayoutEditor({ layout }: { layout: SeatLayout | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(layout?.name ?? '');
  // Both decks are kept so switching between one and two decks does not lose the upper one.
  const initialDecks: [DeckSize, DeckSize] = [
    layout?.decks[0] ?? DEFAULT_DECK,
    layout?.decks[1] ?? layout?.decks[0] ?? DEFAULT_DECK,
  ];
  const [deckCount, setDeckCount] = useState(layout?.decks.length ?? 1);
  const [drafts, setDrafts] = useState<DeckDraft[]>(() => initialDecks.map(toDraft));
  const [lastValid, setLastValid] = useState<DeckSize[]>(initialDecks);
  const [cells, setCells] = useState(() =>
    layout ? cellsFromSeats(layout.seats) : fillDeck(new Map(), DEFAULT_DECK, 1, 'SEMI_CAMA'),
  );
  const [tool, setTool] = useState<SeatType>('SEMI_CAMA');
  const [deck, setDeck] = useState(1);
  // What the current drag paints: a seat type, null to empty, undefined when not dragging.
  const [stroke, setStroke] = useState<SeatType | null | undefined>(undefined);
  const painting = stroke !== undefined;
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!painting) return;
    const stop = () => setStroke(undefined);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [painting]);

  const sizes = useMemo(
    () => drafts.slice(0, deckCount).map((d, i) => resolveDeck(d, lastValid[i]!)),
    [drafts, lastValid, deckCount],
  );
  const visibleDeck = Math.min(deck, deckCount);
  const visibleSize = sizes[visibleDeck - 1]!;
  const visibleDraft = drafts[visibleDeck - 1]!;
  const rowsError = dimensionError(visibleDraft.rows, LAYOUT_LIMITS.rows);
  const colsError = dimensionError(visibleDraft.cols, LAYOUT_LIMITS.cols);
  const numbers = useMemo(() => numbersByCell(cells, sizes), [cells, sizes]);
  const capacity = numbers.size;

  const save = useMutation({
    mutationFn: (body: unknown) =>
      layout
        ? api<SeatLayout>(`/seat-layouts/${layout.id}`, { method: 'PUT', json: body })
        : api<SeatLayout>('/seat-layouts', { method: 'POST', json: body }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['seat-layouts'] });
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      toast(layout ? `Plano guardado: ${saved.name}` : `Plano creado: ${saved.name}`);
      if (!layout) router.replace(`/admin/planos/${saved.id}`);
    },
    onError: (e) =>
      setError(e instanceof ApiRequestError ? e.message : 'Ocurrió un error inesperado.'),
  });

  const remove = useMutation({
    mutationFn: () => api(`/seat-layouts/${layout!.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['seat-layouts'] });
      toast(`Plano borrado: ${layout!.name}`);
      router.push('/admin/planos');
    },
  });

  const snapshot = JSON.stringify([name, deckCount, drafts, [...cells].sort()]);
  const [initialSnapshot] = useState(snapshot);

  /** What to send, or null after showing what has to be fixed. */
  const validated = () => {
    setError(null);
    setNameError(null);
    const badDeck = drafts
      .slice(0, deckCount)
      .findIndex(
        (d) =>
          dimensionError(d.rows, LAYOUT_LIMITS.rows) || dimensionError(d.cols, LAYOUT_LIMITS.cols),
      );
    if (badDeck >= 0) {
      setDeck(badDeck + 1);
      setError(
        `Revisá las filas y columnas${deckCount > 1 ? ` del piso ${badDeck + 1}` : ''}: tienen que ser números entre 1 y el máximo.`,
      );
      return null;
    }
    const parsed = seatLayoutInputSchema.safeParse({
      name,
      decks: sizes,
      seats: toSeatCells(cells, sizes),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      if (issue.path[0] === 'name') setNameError(issue.message);
      else setError(issue.message);
      return null;
    }
    return parsed.data;
  };
  const onSave = () => {
    const body = validated();
    if (body) save.mutate(body);
  };
  useUnsavedChanges({
    dirty: snapshot !== initialSnapshot,
    save: async () => {
      const body = validated();
      return body ? wasSaved(save.mutateAsync(body)) : false;
    },
  });

  const startStroke = (row: number, col: number) => {
    const key = cellKey(visibleDeck, row, col);
    const target = strokeTarget(cells.get(key) ?? null, tool);
    setStroke(target);
    setCells((c) => paint(c, key, target));
  };

  const setDimension = (key: keyof DeckDraft, value: string) => {
    const index = visibleDeck - 1;
    const nextDraft = { ...drafts[index]!, [key]: value };
    setDrafts((all) => all.map((d, i) => (i === index ? nextDraft : d)));
    // Keep drawing with the last valid size while the field is empty or out of range.
    setLastValid((all) => all.map((s, i) => (i === index ? resolveDeck(nextDraft, s) : s)));
  };

  return (
    <>
      <Link
        href="/admin/planos"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
      >
        <ChevronLeft aria-hidden className="size-4" />
        Planos
      </Link>
      <PageHeader
        title={layout ? layout.name : 'Nuevo plano'}
        description="Pintá la grilla con el tipo de asiento. La numeración es automática, en orden de lectura."
        actions={
          <>
            {layout ? (
              <Button variant="danger-line" onClick={() => setConfirmDelete(true)}>
                <Trash2 aria-hidden />
                Borrar plano
              </Button>
            ) : null}
            <Button onClick={onSave} needsConnection loading={save.isPending}>
              {save.isPending ? 'Guardando…' : layout ? 'Guardar cambios' : 'Crear plano'}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-5">
        {layout && layout.vehicleCount > 0 ? (
          <Notice
            tone="warn"
            title={`${layout.vehicleCount === 1 ? 'Lo usa' : 'Lo usan'} ${plural(layout.vehicleCount, 'vehículo')}`}
          >
            Al guardar, esos vehículos toman la capacidad y la numeración nuevas.
          </Notice>
        ) : null}
        {error ? (
          <Notice tone="bad" title="No pudimos guardar el plano">
            {error}
          </Notice>
        ) : null}

        <Sheet className="grid gap-5 p-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Nombre" error={nameError ?? undefined}>
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={name}
                placeholder="Semicama 44"
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field label="Pisos">
            {(p) => (
              <Select
                {...p}
                value={deckCount}
                onChange={(e) => setDeckCount(Number(e.target.value))}
              >
                <option value={1}>Un piso</option>
                <option value={2}>Doble piso</option>
              </Select>
            )}
          </Field>
        </Sheet>

        <Sheet className="flex flex-col gap-5 p-5">
          {deckCount > 1 ? (
            <Segmented
              label="Piso"
              value={String(visibleDeck)}
              options={[
                { value: '1', label: 'Piso 1 (abajo)' },
                { value: '2', label: 'Piso 2 (arriba)' },
              ]}
              onChange={(v) => setDeck(Number(v))}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
            <Field
              label={deckCount > 1 ? `Filas del piso ${visibleDeck}` : 'Filas'}
              hint={`De 1 a ${LAYOUT_LIMITS.rows}`}
              error={rowsError}
            >
              {(p) => (
                <Input
                  {...p}
                  inputMode="numeric"
                  autoComplete="off"
                  value={visibleDraft.rows}
                  onChange={(e) => setDimension('rows', e.target.value)}
                />
              )}
            </Field>
            <Field
              label={deckCount > 1 ? `Columnas del piso ${visibleDeck}` : 'Columnas'}
              hint={`De 1 a ${LAYOUT_LIMITS.cols}, pasillo incluido`}
              error={colsError}
            >
              {(p) => (
                <Input
                  {...p}
                  inputMode="numeric"
                  autoComplete="off"
                  value={visibleDraft.cols}
                  onChange={(e) => setDimension('cols', e.target.value)}
                />
              )}
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-5">
            <Segmented<SeatType>
              label="Tipo de asiento"
              value={tool}
              options={TOOLS}
              onChange={setTool}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="line"
                size="sm"
                onClick={() => setCells((c) => fillDeck(c, visibleSize, visibleDeck, tool))}
              >
                <PaintBucket aria-hidden />
                Llenar el piso
              </Button>
              <Button
                variant="line"
                size="sm"
                onClick={() => setCells((c) => fillDeck(c, visibleSize, visibleDeck, null))}
              >
                <Eraser aria-hidden />
                Vaciar el piso
              </Button>
            </div>
          </div>
          <p className="-mt-2 text-[13px] text-ink-3">
            Tocá una celda para ponerle el tipo elegido; tocá de nuevo un asiento de ese tipo para
            dejarlo vacío (pasillo). Arrastrando pintás o vaciás varias a la vez.
          </p>

          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <TabFade value={String(visibleDeck)} className="overflow-x-auto">
              <SeatGrid
                rows={visibleSize.rows}
                cols={visibleSize.cols}
                renderCell={(row, col) => {
                  const key = cellKey(visibleDeck, row, col);
                  const type = cells.get(key) ?? null;
                  const number = numbers.get(key);
                  return (
                    <button
                      type="button"
                      aria-label={`Fila ${row}, columna ${col}: ${
                        type ? `${SEAT_TYPE_LABELS[type]}, asiento ${number}` : 'vacío'
                      }`}
                      onPointerDown={(e) => {
                        // Touch keeps the pointer on the first cell; release it so dragging paints.
                        e.currentTarget.releasePointerCapture(e.pointerId);
                        startStroke(row, col);
                      }}
                      onPointerEnter={() => {
                        if (painting) setCells((c) => paint(c, key, stroke ?? null));
                      }}
                      onClick={(e) => {
                        // Pointer presses already painted on pointerdown; this is Enter or Space.
                        if (e.detail !== 0) return;
                        startStroke(row, col);
                        setStroke(undefined);
                      }}
                      className={`${seatClassName(type as SeatType | null)} touch-none hover:border-act`}
                    >
                      {number}
                    </button>
                  );
                }}
              />
            </TabFade>
            <div className="flex flex-col gap-4">
              <div>
                <p className="label-caps">Capacidad</p>
                <p
                  className="font-display text-[44px] leading-none font-bold tabular"
                  aria-live="polite"
                >
                  {capacity}
                  <span className="ml-2 text-[15px] font-semibold text-ink-3">asientos</span>
                </p>
              </div>
              <ul className="flex flex-col gap-2 text-[13px] text-ink-2" aria-label="Referencias">
                {SEAT_TYPES.map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <SeatBox type={t} className="size-7 text-[12px]" aria-hidden />
                    {SEAT_TYPE_LABELS[t]}
                  </li>
                ))}
                <li className="flex items-center gap-2">
                  <SeatBox type={null} className="size-7" aria-hidden />
                  Vacío o pasillo
                </li>
              </ul>
            </div>
          </div>
        </Sheet>
      </div>

      {layout ? (
        <ConfirmDialog
          needsConnection
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`Borrar ${layout.name}`}
          confirmLabel="Borrar plano"
          busyLabel="Borrando…"
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
          error={
            remove.isError ? (
              <Notice tone="bad" title="No se puede borrar">
                {remove.error instanceof ApiRequestError ? remove.error.message : 'Probá de nuevo.'}
              </Notice>
            ) : null
          }
        >
          {layout.vehicleCount > 0
            ? `${layout.vehicleCount === 1 ? 'Lo usa' : 'Lo usan'} ${plural(layout.vehicleCount, 'vehículo')}: cambiales el plano antes de borrarlo.`
            : 'El plano se borra con sus asientos. No se puede deshacer.'}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
