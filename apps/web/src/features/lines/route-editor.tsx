'use client';

import {
  DndContext,
  type DndContextProps,
  type DragEndEvent,
  type UniqueIdentifier,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type RouteDetail, type RouteStopIssue } from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GripVertical, Repeat, Trash2 } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { Button } from '@/components/ui/button';
import { InputAddon } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { StopCombobox } from '@/features/stops/stop-combobox';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatDuration, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { saved as wasSaved, useUnsavedChanges } from '@/features/unsaved/unsaved-changes';
import {
  type EditorRow,
  appendStop,
  editorIssues,
  fareMatrix,
  reversedRows,
  rowsFromRoute,
  toPayload,
} from './route-editor-state';

interface RouteEditorProps {
  route: RouteDetail;
  /** Saved outbound route, offered as a template for the return. */
  outbound?: RouteDetail | null;
}

/**
 * Ordered stops of a route (docs/DESIGN.md §5.8): drag (or arrows) to reorder, minutes from
 * the origin, dwell, cumulative fare and boarding switches. Live strip above, price matrix below.
 */
export function RouteEditor({ route, outbound }: RouteEditorProps) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() => rowsFromRoute(route.stops));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const issues = useMemo(() => editorIssues(rows), [rows]);
  const issueAt = (index: number, field: RouteStopIssue['field']) =>
    issues.find((i) => i.index === index && i.field === field)?.message;

  const update = (next: EditorRow[]) => {
    setRows(next);
    setDirty(true);
  };
  const patch = (key: string, change: Partial<EditorRow>) =>
    update(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Screen reader messages in Spanish, naming stops instead of internal ids.
  const nameOf = (id: UniqueIdentifier) => rows.find((r) => r.key === id)?.stopName ?? 'la parada';
  const placeOf = (id: UniqueIdentifier) => rows.findIndex((r) => r.key === id) + 1;
  const accessibility: DndContextProps['accessibility'] = {
    screenReaderInstructions: {
      draggable:
        'Para mover la parada, apretá Espacio, usá las flechas para cambiarla de lugar y apretá Espacio para soltarla. Escape cancela.',
    },
    announcements: {
      onDragStart: ({ active }) =>
        `Tomaste ${nameOf(active.id)}, en el lugar ${placeOf(active.id)}.`,
      onDragOver: ({ active, over }) =>
        !over
          ? `${nameOf(active.id)} está fuera de la lista.`
          : over.id === active.id
            ? undefined
            : `${nameOf(active.id)} pasa al lugar ${placeOf(over.id)}.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `Soltaste ${nameOf(active.id)} en el lugar ${placeOf(over.id)}.`
          : `Soltaste ${nameOf(active.id)} sin moverla.`,
      onDragCancel: ({ active }) =>
        `Cancelaste el movimiento. ${nameOf(active.id)} vuelve al lugar ${placeOf(active.id)}.`,
    },
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = rows.findIndex((r) => r.key === active.id);
    const to = rows.findIndex((r) => r.key === over.id);
    update(arrayMove(rows, from, to));
  };

  const save = useMutation({
    mutationFn: () =>
      api<RouteDetail>(`/routes/${route.id}/stops`, { method: 'PUT', json: toPayload(rows) }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(['routes', route.id], saved);
      await queryClient.invalidateQueries({ queryKey: ['lines'] });
      setRows(rowsFromRoute(saved.stops));
      setDirty(false);
      setError(null);
      toast(`Recorrido guardado: ${saved.stopCount} paradas`);
    },
    onError: (e) =>
      setError(e instanceof ApiRequestError ? e.message : 'Ocurrió un error inesperado.'),
  });

  useUnsavedChanges({
    dirty,
    save: async () => (issues.length > 0 ? false : wasSaved(save.mutateAsync())),
  });

  const listIssue = issues.find((i) => i.index < 0);
  const rowIssue = issues.find((i) => i.index >= 0);
  const firstIssue = listIssue ?? rowIssue;
  const stopIds = useMemo(() => new Set(rows.map((r) => r.stopId)), [rows]);
  const canReverse = route.direction === 'RETURN' && outbound && outbound.stops.length >= 2;

  return (
    <div className="flex flex-col gap-5">
      {rows.length > 0 ? (
        <Sheet className="p-5">
          <RouteStrip
            label={`Recorrido: ${rows.map((r) => r.stopName).join(', ')}`}
            stops={rows.map((r) => ({
              key: r.key,
              name: r.stopName,
              isTerminal: r.isTerminal,
              detail: Number.isFinite(Number(r.minutesFromStart))
                ? Number(r.minutesFromStart) === 0
                  ? 'Sale'
                  : `+${formatDuration(Number(r.minutesFromStart))}`
                : undefined,
            }))}
          />
        </Sheet>
      ) : null}

      {error ? (
        <Notice tone="bad" title="No pudimos guardar el recorrido">
          {error}
        </Notice>
      ) : null}
      {rows.length > 0 && firstIssue ? (
        <Notice
          tone="bad"
          title={
            firstIssue.index >= 0
              ? `Revisá la parada ${firstIssue.index + 1}: ${rows[firstIssue.index]?.stopName}`
              : 'Faltan paradas'
          }
        >
          {firstIssue.message} Corregilo para poder guardar.
        </Notice>
      ) : null}

      <Sheet>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule p-4">
          <StopCombobox
            label="Agregar una parada al final"
            exclude={stopIds}
            onPick={(s) => update(appendStop(rows, s))}
          />
          <div className="flex flex-wrap gap-2">
            {canReverse ? (
              <Button variant="line" onClick={() => update(reversedRows(outbound.stops))}>
                <Repeat aria-hidden />
                Generar vuelta invirtiendo la ida
              </Button>
            ) : null}
            <Button
              onClick={() => save.mutate()}
              needsConnection
              loading={save.isPending}
              disabled={!dirty || issues.length > 0}
            >
              {save.isPending ? 'Guardando…' : 'Guardar recorrido'}
            </Button>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-ink-2">
            Todavía no tiene paradas. Buscá la parada de origen y agregala.
            {canReverse ? ' O generá la vuelta invirtiendo la ida.' : ''}
          </p>
        ) : (
          <>
            <div
              aria-hidden
              className="hidden grid-cols-[32px_32px_minmax(160px,1fr)_120px_100px_140px_150px_40px] items-center gap-3 border-b border-rule bg-paper-2 px-4 py-2.5 xl:grid"
            >
              <span />
              <span className="label-caps">N.º</span>
              <span className="label-caps">Parada</span>
              <span className="label-caps">Llega</span>
              <span className="label-caps">Espera</span>
              <span className="label-caps">Tarifa acum.</span>
              <span className="label-caps">Pasajeros</span>
              <span />
            </div>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              accessibility={accessibility}
              onDragEnd={onDragEnd}
            >
              <SortableContext
                items={rows.map((r) => r.key)}
                strategy={verticalListSortingStrategy}
              >
                <ol aria-label="Paradas del recorrido">
                  {rows.map((row, i) => (
                    <SortableRow
                      key={row.key}
                      row={row}
                      index={i}
                      issueAt={issueAt}
                      onChange={(change) => patch(row.key, change)}
                      onRemove={() => update(rows.filter((r) => r.key !== row.key))}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            <p className="border-t border-rule px-4 py-3 text-[13px] text-ink-3">
              Arrastrá con la manija para reordenar. Con teclado: Tab hasta la manija, Espacio para
              tomarla, flechas para moverla y Espacio para soltarla.
            </p>
          </>
        )}
      </Sheet>

      {rows.length >= 2 ? <FareMatrix rows={rows} /> : null}
    </div>
  );
}

function SortableRow({
  row,
  index,
  issueAt,
  onChange,
  onRemove,
}: {
  row: EditorRow;
  index: number;
  issueAt(index: number, field: RouteStopIssue['field']): string | undefined;
  onChange(change: Partial<EditorRow>): void;
  onRemove(): void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.key });
  const minutesError = issueAt(index, 'minutesFromStart');
  const fareError = issueAt(index, 'fareFromStart');
  const boardError = issueAt(index, 'boardingAllowed');
  const alightError = issueAt(index, 'alightingAllowed');

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'grid grid-cols-[32px_32px_minmax(0,1fr)_40px] items-center gap-x-3 gap-y-3 border-t border-rule bg-paper px-4 py-3 first:border-t-0',
        'xl:grid-cols-[32px_32px_minmax(160px,1fr)_120px_100px_140px_150px_40px]',
        isDragging && 'relative z-10 shadow-pop',
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Mover ${row.stopName}, parada ${index + 1}`}
        className="grid size-8 cursor-grab touch-none place-items-center rounded-sm text-ink-3 hover:bg-paper-2 hover:text-ink active:cursor-grabbing"
      >
        <GripVertical aria-hidden className="size-[18px]" />
      </button>
      <span className="grid size-7 place-items-center rounded-full bg-act font-display text-[14px] font-bold text-on-act tabular">
        {index + 1}
      </span>
      <div className="min-w-0">
        <p className="truncate font-semibold">{row.stopName}</p>
        <p className="truncate text-[13px] text-ink-3">{row.city}</p>
      </div>
      <Button
        variant="quiet"
        size="icon"
        aria-label={`Quitar ${row.stopName}`}
        onClick={onRemove}
        className="xl:order-last"
      >
        <Trash2 aria-hidden />
      </Button>
      {/* Narrow screens: the fields wrap under the stop. Desktop: they join the row grid. */}
      <div className="col-span-4 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:contents">
        <Cell label="Llega" error={minutesError}>
          <InputAddon
            addon="min"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Minutos desde el origen hasta ${row.stopName}`}
            aria-invalid={Boolean(minutesError)}
            value={row.minutesFromStart}
            onChange={(e) => onChange({ minutesFromStart: e.target.value })}
            className="min-w-0"
          />
        </Cell>
        <Cell label="Espera">
          <InputAddon
            addon="min"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Minutos de espera en ${row.stopName}`}
            value={row.dwellMinutes}
            onChange={(e) => onChange({ dwellMinutes: e.target.value })}
            className="min-w-0"
          />
        </Cell>
        <Cell label="Tarifa acumulada" error={fareError}>
          <div className="flex">
            <span className="flex h-[42px] items-center rounded-l-md border border-r-0 border-rule-2 bg-paper-2 px-3 text-[13px] text-ink-2">
              $
            </span>
            <input
              inputMode="decimal"
              autoComplete="off"
              aria-label={`Tarifa acumulada hasta ${row.stopName}`}
              aria-invalid={Boolean(fareError)}
              value={row.fareFromStart}
              onChange={(e) => onChange({ fareFromStart: e.target.value })}
              className="h-[42px] w-full min-w-0 rounded-r-md border border-rule-2 bg-paper px-3 text-[15px] tabular aria-[invalid=true]:border-bad"
            />
          </div>
        </Cell>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 xl:flex-col xl:items-start">
          <Toggle
            label="Suben"
            checked={row.boardingAllowed}
            invalid={Boolean(boardError)}
            ariaLabel={`Suben pasajeros en ${row.stopName}`}
            onChange={(v) => onChange({ boardingAllowed: v })}
          />
          <Toggle
            label="Bajan"
            checked={row.alightingAllowed}
            invalid={Boolean(alightError)}
            ariaLabel={`Bajan pasajeros en ${row.stopName}`}
            onChange={(v) => onChange({ alightingAllowed: v })}
          />
        </div>
      </div>
    </li>
  );
}

/** Field of a row: visible label only on narrow screens (the header names it on desktop). */
function Cell({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span aria-hidden className="text-[12px] font-semibold text-ink-3 xl:hidden">
        {label}
      </span>
      {children}
      {error ? <span className="sr-only">{error}</span> : null}
    </div>
  );
}

function Toggle({
  label,
  ariaLabel,
  checked,
  invalid,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  checked: boolean;
  invalid?: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <label className={cn('inline-flex items-center gap-2 text-[14px]', invalid && 'text-bad')}>
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--act)]"
      />
      <span aria-hidden>{label}</span>
    </label>
  );
}

function FareMatrix({ rows }: { rows: EditorRow[] }) {
  const matrix = fareMatrix(rows);
  const nameOf = new Map(rows.map((r) => [r.key, r.stopName]));
  const price = (p: number | null) => (p === null ? '—' : formatMoney(p));
  return (
    <Sheet>
      <div className="border-b border-rule p-4">
        <h2 className="h2">Precio por tramo</h2>
        <p className="mt-1 text-[13px] text-ink-3">
          Tarifa de la bajada menos la de la subida. «—» donde no se puede subir o bajar.
        </p>
      </div>
      {/* Mobile: one block per boarding stop instead of a wide table. */}
      <ul className="md:hidden">
        {matrix.map((r) => (
          <li key={r.fromKey} className="border-t border-rule px-4 py-3 first:border-t-0">
            <p className="font-semibold">Desde {nameOf.get(r.fromKey)}</p>
            <ul className="mt-1 flex flex-col gap-0.5 text-[14px]">
              {r.cells
                .filter((c) => c.price !== null)
                .map((c) => (
                  <li key={c.toKey} className="flex justify-between gap-3">
                    <span className="text-ink-2">a {nameOf.get(c.toKey)}</span>
                    <span className="font-display font-bold tabular">{price(c.price)}</span>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-[14px]">
          <caption className="sr-only">
            Precio por tramo: filas de subida, columnas de bajada
          </caption>
          <thead className="bg-paper-2">
            <tr>
              <th scope="col" className="label-caps px-4 py-2.5 text-left">
                Sube en
              </th>
              {rows.slice(1).map((r) => (
                <th key={r.key} scope="col" className="label-caps px-3 py-2.5 text-right">
                  {r.stopName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((r) => (
              <tr key={r.fromKey} className="border-t border-rule">
                <th scope="row" className="px-4 py-2 text-left font-semibold">
                  {nameOf.get(r.fromKey)}
                </th>
                {r.cells.map((c) => (
                  <td
                    key={c.toKey}
                    className={cn(
                      'px-3 py-2 text-right tabular',
                      c.price === null ? 'text-ink-3' : 'font-display text-[16px] font-bold',
                    )}
                  >
                    {price(c.price)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Sheet>
  );
}
