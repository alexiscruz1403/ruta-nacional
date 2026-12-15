'use client';

import {
  LAYOUT_LIMITS,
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
import { Sheet } from '@/components/ui/sheet';
import { ErrorState, TableSkeleton } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { plural } from '@/lib/format';
import {
  type Tool,
  cellKey,
  cellsFromSeats,
  fillDeck,
  numbersByCell,
  paint,
  toSeatCells,
} from './editor-state';

const TOOLS: { value: Tool; label: string }[] = [
  { value: 'SEMI_CAMA', label: SEAT_TYPE_LABELS.SEMI_CAMA },
  { value: 'CAMA', label: SEAT_TYPE_LABELS.CAMA },
  { value: 'EJECUTIVO', label: SEAT_TYPE_LABELS.EJECUTIVO },
  { value: 'EMPTY', label: 'Vacío o pasillo' },
];

const NEW_LAYOUT = { name: '', decks: 1, rows: 11, cols: 5 };

/** Page `/admin/planos/[id]`: loads the plan (or starts a blank one for `nuevo`). */
export function LayoutEditorPage({ id }: { id: string }) {
  const isNew = id === 'nuevo';
  const query = useQuery({
    queryKey: ['seat-layouts', id],
    queryFn: () => api<SeatLayout>(`/seat-layouts/${id}`),
    enabled: !isNew,
  });
  if (isNew) return <LayoutEditor layout={null} />;
  if (query.isPending) return <TableSkeleton rows={8} columns={1} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <LayoutEditor key={query.data.updatedAt} layout={query.data} />;
}

function LayoutEditor({ layout }: { layout: SeatLayout | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(layout?.name ?? NEW_LAYOUT.name);
  const [size, setSize] = useState({
    decks: layout?.decks ?? NEW_LAYOUT.decks,
    rows: layout?.rows ?? NEW_LAYOUT.rows,
    cols: layout?.cols ?? NEW_LAYOUT.cols,
  });
  const [cells, setCells] = useState(() =>
    layout ? cellsFromSeats(layout.seats) : fillDeck(new Map(), NEW_LAYOUT, 1, 'SEMI_CAMA'),
  );
  const [tool, setTool] = useState<Tool>('SEMI_CAMA');
  const [deck, setDeck] = useState(1);
  const [painting, setPainting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!painting) return;
    const stop = () => setPainting(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [painting]);

  const visibleDeck = Math.min(deck, size.decks);
  const numbers = useMemo(() => numbersByCell(cells, size), [cells, size]);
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

  const onSave = () => {
    setError(null);
    setNameError(null);
    const parsed = seatLayoutInputSchema.safeParse({
      name,
      ...size,
      seats: toSeatCells(cells, size),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      if (issue.path[0] === 'name') setNameError(issue.message);
      else setError(issue.message);
      return;
    }
    save.mutate(parsed.data);
  };

  const apply = (row: number, col: number) =>
    setCells((c) => paint(c, cellKey(visibleDeck, row, col), tool));

  const setDimension = (key: 'decks' | 'rows' | 'cols', value: string) => {
    const n = Math.trunc(Number(value));
    if (!Number.isFinite(n) || n < 1 || n > LAYOUT_LIMITS[key]) return;
    setSize((s) => ({ ...s, [key]: n }));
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
            <Button onClick={onSave} loading={save.isPending}>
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

        <Sheet className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="Nombre"
            error={nameError ?? undefined}
            className="sm:col-span-2 lg:col-span-1"
          >
            {(p) => (
              <Input
                {...p}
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
                value={size.decks}
                onChange={(e) => setDimension('decks', e.target.value)}
              >
                <option value={1}>Un piso</option>
                <option value={2}>Doble piso</option>
              </Select>
            )}
          </Field>
          <Field label="Filas" hint={`De 1 a ${LAYOUT_LIMITS.rows}`}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={1}
                max={LAYOUT_LIMITS.rows}
                value={size.rows}
                onChange={(e) => setDimension('rows', e.target.value)}
              />
            )}
          </Field>
          <Field label="Columnas" hint={`De 1 a ${LAYOUT_LIMITS.cols}, pasillo incluido`}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={1}
                max={LAYOUT_LIMITS.cols}
                value={size.cols}
                onChange={(e) => setDimension('cols', e.target.value)}
              />
            )}
          </Field>
        </Sheet>

        <Sheet className="flex flex-col gap-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Tool>
              label="Herramienta de pintura"
              value={tool}
              options={TOOLS}
              onChange={setTool}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="line"
                size="sm"
                onClick={() =>
                  setCells((c) =>
                    fillDeck(c, size, visibleDeck, tool === 'EMPTY' ? 'SEMI_CAMA' : tool),
                  )
                }
              >
                <PaintBucket aria-hidden />
                Llenar el piso
              </Button>
              <Button
                variant="line"
                size="sm"
                onClick={() => setCells((c) => fillDeck(c, size, visibleDeck, 'EMPTY'))}
              >
                <Eraser aria-hidden />
                Vaciar el piso
              </Button>
            </div>
          </div>

          {size.decks > 1 ? (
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

          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <div className="overflow-x-auto">
              <SeatGrid
                rows={size.rows}
                cols={size.cols}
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
                        setPainting(true);
                        apply(row, col);
                      }}
                      onPointerEnter={() => painting && apply(row, col)}
                      onClick={() => apply(row, col)}
                      className={`${seatClassName(type as SeatType | null)} touch-none hover:border-act`}
                    >
                      {number}
                    </button>
                  );
                }}
              />
            </div>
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
                {(['SEMI_CAMA', 'CAMA', 'EJECUTIVO'] as const).map((t) => (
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
