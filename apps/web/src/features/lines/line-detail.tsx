'use client';

import {
  type Line,
  ROUTE_DIRECTION_LABELS,
  type RouteDetail,
  type RouteDirection,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ActiveTag } from '@/components/admin/active-tag';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { TabFade } from '@/components/ui/tab-fade';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { DetailSkeleton, SheetsSkeleton } from '@/components/ui/skeletons';
import { ErrorState } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { usePanel } from '@/lib/use-panel';
import {
  saved as wasSaved,
  useLeaveGuard,
  useUnsavedChanges,
} from '@/features/unsaved/unsaved-changes';
import { LineForm } from './line-form';
import { RouteEditor } from './route-editor';
import { RouteMapSection } from './route-map-section';

function useRoute(id: string | undefined) {
  return useQuery({
    queryKey: ['routes', id],
    queryFn: () => api<RouteDetail>(`/routes/${id}`),
    enabled: Boolean(id),
  });
}

/** Page `/admin/lineas/[id]`: the line with Ida / Vuelta tabs (docs/DESIGN.md §6.2). */
export function LineDetailPage({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['lines', id], queryFn: () => api<Line>(`/lines/${id}`) });
  const [direction, setDirection] = useState<RouteDirection>('OUTBOUND');
  const editPanel = usePanel<null>();
  const guard = useLeaveGuard();

  const line = query.data;
  const routeOf = (d: RouteDirection) => line?.routes.find((r) => r.direction === d);
  const outboundId = routeOf('OUTBOUND')?.id;
  const current = routeOf(direction);
  const route = useRoute(current?.id);
  // The return editor offers the outbound reversed as a template.
  const outbound = useRoute(direction === 'RETURN' ? outboundId : undefined);

  if (query.isPending)
    return <DetailSkeleton label="Cargando la línea" sheets={['h-12', 'h-80', 'h-72']} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  return (
    <>
      <Link
        href="/admin/lineas"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
      >
        <ChevronLeft aria-hidden className="size-4" />
        Líneas
      </Link>
      <PageHeader
        title={`${line!.code} ${line!.name}`}
        description="Ordená las paradas, cargá los minutos desde el origen y la tarifa acumulada."
        badge={<ActiveTag active={line!.active} />}
        actions={
          <Button variant="line" onClick={() => editPanel.show(null)}>
            <Pencil aria-hidden />
            Editar línea
          </Button>
        }
      />

      <Segmented<RouteDirection>
        label="Sentido"
        value={direction}
        options={(['OUTBOUND', 'RETURN'] as const).map((d) => ({
          value: d,
          label: ROUTE_DIRECTION_LABELS[d],
        }))}
        onChange={(d) => guard(() => setDirection(d))}
        className="mb-5"
      />

      <TabFade value={direction}>
        {!current ? (
          <NewRoute key={direction} line={line!} direction={direction} />
        ) : route.isPending ? (
          <SheetsSkeleton label="Cargando el recorrido" sheets={['h-12', 'h-80', 'h-72']} />
        ) : route.isError ? (
          <ErrorState error={route.error} onRetry={() => void route.refetch()} />
        ) : (
          <div className="flex flex-col gap-5">
            <RouteHeader key={`${route.data.id}-${route.data.name}`} route={route.data} />
            <RouteMapSection route={route.data} />
            <RouteEditor key={route.data.id} route={route.data} outbound={outbound.data ?? null} />
          </div>
        )}
      </TabFade>

      <LineForm
        key={`${line!.updatedAt}-${editPanel.formKey}`}
        open={editPanel.open}
        onOpenChange={editPanel.setOpen}
        line={line!}
      />
    </>
  );
}

function NewRoute({ line, direction }: { line: Line; direction: RouteDirection }) {
  const queryClient = useQueryClient();
  const other = line.routes.find((r) => r.direction !== direction);
  const suggested =
    other?.origin && other.destination
      ? `${other.destination} a ${other.origin}`
      : direction === 'OUTBOUND'
        ? line.name
        : '';
  const [name, setName] = useState(suggested);
  const create = useMutation({
    mutationFn: () =>
      api<RouteDetail>(`/lines/${line.id}/routes`, { method: 'POST', json: { direction, name } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['lines'] });
      toast(`Recorrido de ${ROUTE_DIRECTION_LABELS[direction].toLowerCase()} creado`);
    },
  });
  useUnsavedChanges({
    dirty: name !== suggested && !create.isSuccess,
    save: async () => (name.trim() ? wasSaved(create.mutateAsync()) : false),
  });
  const error =
    create.error instanceof ApiRequestError
      ? create.error.message
      : create.error
        ? 'Probá de nuevo.'
        : null;

  return (
    <Sheet className="flex flex-col gap-4 p-5">
      <div>
        <h2 className="h2">Sin recorrido de {ROUTE_DIRECTION_LABELS[direction].toLowerCase()}</h2>
        <p className="mt-1 text-ink-2">
          Ponele un nombre y después cargá sus paradas.
          {direction === 'RETURN' && other ? ' Vas a poder generarla invirtiendo la ida.' : ''}
        </p>
      </div>
      {error ? (
        <Notice tone="bad" title="No pudimos crear el recorrido">
          {error}
        </Notice>
      ) : null}
      <form
        autoComplete="off"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
        <Field label="Nombre del recorrido" className="min-w-[260px] flex-1 sm:max-w-md">
          {(p) => (
            <Input
              {...p}
              value={name}
              placeholder="Retiro a Córdoba"
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" needsConnection loading={create.isPending} disabled={!name.trim()}>
          {create.isPending ? 'Creando…' : 'Crear recorrido'}
        </Button>
      </form>
    </Sheet>
  );
}

/** Route name and active switch. */
function RouteHeader({ route }: { route: RouteDetail }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(route.name);
  const save = useMutation({
    mutationFn: (body: { name?: string; active?: boolean }) =>
      api<RouteDetail>(`/routes/${route.id}`, { method: 'PATCH', json: body }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(['routes', route.id], saved);
      await queryClient.invalidateQueries({ queryKey: ['lines'] });
      toast('Recorrido guardado');
    },
  });
  useUnsavedChanges({
    dirty: name !== route.name,
    save: async () => (name.trim() ? wasSaved(save.mutateAsync({ name: name.trim() })) : false),
  });

  return (
    <Sheet className="flex flex-wrap items-end justify-between gap-4 p-5">
      <form
        autoComplete="off"
        className="flex flex-1 flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && name !== route.name) save.mutate({ name: name.trim() });
        }}
      >
        <Field label="Nombre del recorrido" className="min-w-[240px] flex-1 sm:max-w-md">
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {name !== route.name ? (
          <Button type="submit" variant="line" needsConnection loading={save.isPending}>
            Guardar nombre
          </Button>
        ) : null}
      </form>
      <Switch
        checked={route.active}
        onCheckedChange={(active) => save.mutate({ active })}
        disabled={save.isPending}
        label={route.active ? 'Recorrido activo' : 'Recorrido inactivo'}
      />
    </Sheet>
  );
}
