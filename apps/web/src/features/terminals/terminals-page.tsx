'use client';

import { type Paginated, type Terminal } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Plus } from 'lucide-react';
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
import { TerminalForm } from './terminal-form';

const col = columnHelper<Terminal>();
const columns: TableColumn<Terminal>[] = col.columns([
  col.accessor('name', {
    header: 'Terminal',
    cell: (c) => (
      <div>
        <p className="font-semibold">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.address}</p>
      </div>
    ),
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
  col.accessor('branchName', { header: 'Sucursal', cell: (c) => c.getValue() ?? '—' }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function TerminalsPage() {
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<Terminal>();

  const params = useMemo(() => ({ q, active, page, limit: LIMIT }), [q, active, page]);
  const query = useQuery({
    queryKey: ['terminals', params],
    queryFn: () => api<Paginated<Terminal>>(`/terminals${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (terminal: Terminal | null) => {
    panel.show(terminal);
  };
  const filtered = Boolean(q || active);

  return (
    <>
      <PageHeader
        refresh={[['terminals']]}
        title="Terminales"
        description="Lugares físicos de embarque. Las ves también en el buscador público."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nueva terminal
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
            title={filtered ? 'Sin resultados' : 'Todavía no hay terminales'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => open(null)}>
                  Crear la primera terminal
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos terminales con esos filtros. Probá con otra búsqueda.'
              : 'Cargá las terminales para asociarles paradas y sucursales.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Terminal>
              caption="Terminales"
              columns={columns}
              data={query.data.data}
              getRowId={(t) => t.id}
              onRowClick={open}
              renderCard={(t) => (
                <DataCard
                  title={t.name}
                  subtitle={`${t.city}, ${t.province}`}
                  status={<ActiveTag active={t.active} />}
                  meta={t.branchName ?? undefined}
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
      <TerminalForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        terminal={panel.editing}
      />
    </>
  );
}
