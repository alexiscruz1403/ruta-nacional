'use client';

import { type Paginated, type Stop } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Building, MapPin, Plus } from 'lucide-react';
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
import { plural } from '@/lib/format';
import { StopForm } from './stop-form';

const col = columnHelper<Stop>();
const columns: TableColumn<Stop>[] = col.columns([
  col.accessor('name', {
    header: 'Parada',
    cell: (c) => {
      const s = c.row.original;
      const Icon = s.terminalId ? Building : MapPin;
      return (
        <div className="flex items-start gap-2">
          <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0 text-ink-3" />
          <div>
            <p className="font-semibold">{c.getValue()}</p>
            <p className="text-[13px] text-ink-3">
              {s.terminalId ? 'Terminal' : (s.address ?? 'Sin dirección')}
            </p>
          </div>
        </div>
      );
    },
  }),
  col.accessor('city', {
    header: 'Ciudad',
    cell: (c) => (
      <div>
        <p>{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.province}</p>
      </div>
    ),
  }),
  col.accessor('routeCount', {
    header: () => <span className="block text-right">Recorridos</span>,
    cell: (c) => <span className="block text-right tabular">{c.getValue()}</span>,
  }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function StopsPage() {
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<Stop>();

  const params = useMemo(() => ({ q, active, page, limit: LIMIT }), [q, active, page]);
  const query = useQuery({
    queryKey: ['stops', params],
    queryFn: () => api<Paginated<Stop>>(`/stops${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (stop: Stop | null) => {
    panel.show(stop);
  };
  const filtered = Boolean(q || active);

  return (
    <>
      <PageHeader
        refresh={[['stops']]}
        title="Paradas"
        description="Los lugares donde los recorridos suben y bajan pasajeros. Las activas aparecen en el buscador."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nueva parada
          </Button>
        }
      />
      <Sheet>
        <ListToolbar
          search={q}
          onSearch={onSearch}
          placeholder="Buscar por nombre, ciudad o provincia"
        >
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
            title={filtered ? 'Sin resultados' : 'Todavía no hay paradas'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => open(null)}>
                  Crear la primera parada
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos paradas con esos filtros. Probá con otra búsqueda.'
              : 'Cargá las paradas para armar los recorridos de las líneas.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Stop>
              caption="Paradas"
              columns={columns}
              data={query.data.data}
              getRowId={(s) => s.id}
              onRowClick={open}
              renderCard={(s) => (
                <DataCard
                  title={s.name}
                  subtitle={`${s.terminalId ? 'Terminal · ' : ''}${s.city}, ${s.province}`}
                  status={<ActiveTag active={s.active} />}
                  meta={s.routeCount ? plural(s.routeCount, 'recorrido') : undefined}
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
      <StopForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        stop={panel.editing}
      />
    </>
  );
}
