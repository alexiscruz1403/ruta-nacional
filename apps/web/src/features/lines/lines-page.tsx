'use client';

import {
  type Line,
  type Paginated,
  ROUTE_DIRECTION_LABELS,
  type RouteSummary,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { ActiveTag } from '@/components/admin/active-tag';
import { ListToolbar } from '@/components/admin/list-toolbar';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { usePanel } from '@/lib/use-panel';
import { api, toQuery } from '@/lib/api-client';
import { formatDuration } from '@/lib/format';
import { LineForm } from './line-form';

/** "Ida: Buenos Aires a Córdoba, 7 paradas, 10 h" */
export function describeRoute(r: RouteSummary): string {
  const label = ROUTE_DIRECTION_LABELS[r.direction];
  if (r.stopCount === 0) return `${label}: sin paradas`;
  const path = r.destination ? `${r.origin} a ${r.destination}` : r.origin;
  const duration = r.durationMinutes ? `, ${formatDuration(r.durationMinutes)}` : '';
  return `${label}: ${path}, ${r.stopCount} paradas${duration}`;
}

const col = columnHelper<Line>();
const columns: TableColumn<Line>[] = col.columns([
  col.accessor('code', {
    header: 'Línea',
    cell: (c) => (
      <span className="font-display text-[26px] leading-none font-bold">{c.getValue()}</span>
    ),
  }),
  col.accessor('name', {
    header: 'Nombre',
    cell: (c) => <span className="font-semibold">{c.getValue()}</span>,
  }),
  col.accessor('routes', {
    header: 'Recorridos',
    cell: (c) =>
      c.getValue().length === 0 ? (
        <span className="text-ink-3">Sin recorridos</span>
      ) : (
        <ul className="flex flex-col gap-0.5 text-[14px]">
          {c.getValue().map((r: RouteSummary) => (
            <li key={r.id} className={r.active ? undefined : 'text-ink-3 line-through'}>
              {describeRoute(r)}
            </li>
          ))}
        </ul>
      ),
  }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function LinesPage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<null>();

  const params = useMemo(() => ({ q, active, page, limit: LIMIT }), [q, active, page]);
  const query = useQuery({
    queryKey: ['lines', params],
    queryFn: () => api<Paginated<Line>>(`/lines${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });
  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const openLine = (l: Line) => router.push(`/admin/lineas/${l.id}`);
  const filtered = Boolean(q || active);

  return (
    <>
      <PageHeader
        refresh={[['lines']]}
        title="Líneas"
        description="Cada línea tiene un recorrido de ida y uno de vuelta con sus paradas, tiempos y tarifas."
        actions={
          <Button onClick={() => panel.show(null)}>
            <Plus aria-hidden />
            Nueva línea
          </Button>
        }
      />
      <Sheet>
        <ListToolbar search={q} onSearch={onSearch} placeholder="Buscar por código o nombre">
          <Select
            aria-label="Estado"
            value={active}
            onChange={(e) => {
              setActive(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="">Todas</option>
            <option value="true">Activas</option>
            <option value="false">Inactivas</option>
          </Select>
        </ListToolbar>
        {query.isPending ? (
          <TableSkeleton columns={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? 'Sin resultados' : 'Todavía no hay líneas'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => panel.show(null)}>
                  Crear la primera línea
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos líneas con esos filtros. Probá con otra búsqueda.'
              : 'Creá una línea y cargale el recorrido de ida y el de vuelta.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Line>
              caption="Líneas"
              columns={columns}
              data={query.data.data}
              getRowId={(l) => l.id}
              onRowClick={openLine}
              renderCard={(l) => (
                <DataCard
                  title={`${l.code} ${l.name}`}
                  subtitle={l.routes[0] ? describeRoute(l.routes[0]) : 'Sin recorridos'}
                  status={<ActiveTag active={l.active} />}
                />
              )}
            />
            <Paginator
              page={page}
              limit={LIMIT}
              total={query.data.meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Sheet>
      <LineForm key={panel.formKey} open={panel.open} onOpenChange={panel.setOpen} line={null} />
    </>
  );
}
