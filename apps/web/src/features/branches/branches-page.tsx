'use client';

import { type Branch, type Paginated } from '@boleteria/shared';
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
import { BranchForm } from './branch-form';

const col = columnHelper<Branch>();
const columns: TableColumn<Branch>[] = col.columns([
  col.accessor('name', {
    header: 'Sucursal',
    cell: (c) => (
      <div>
        <p className="font-semibold">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.address}</p>
      </div>
    ),
  }),
  col.accessor('city', { header: 'Ciudad' }),
  col.accessor('phone', { header: 'Teléfono', cell: (c) => c.getValue() ?? '—' }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function BranchesPage() {
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<Branch>();

  const params = useMemo(() => ({ q, active, page, limit: LIMIT }), [q, active, page]);
  const query = useQuery({
    queryKey: ['branches', params],
    queryFn: () => api<Paginated<Branch>>(`/branches${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (branch: Branch | null) => {
    panel.show(branch);
  };
  const filtered = Boolean(q || active);

  return (
    <>
      <PageHeader
        refresh={[['branches']]}
        title="Sucursales"
        description="Puntos de venta y oficinas. Los vendedores trabajan en una sucursal."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nueva sucursal
          </Button>
        }
      />
      <Sheet>
        <ListToolbar search={q} onSearch={onSearch} placeholder="Buscar por nombre o ciudad">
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
            title={filtered ? 'Sin resultados' : 'Todavía no hay sucursales'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => open(null)}>
                  Crear la primera sucursal
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos sucursales con esos filtros. Probá con otra búsqueda.'
              : 'Cargá los puntos de venta para poder asignarles vendedores.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Branch>
              caption="Sucursales"
              columns={columns}
              data={query.data.data}
              getRowId={(b) => b.id}
              onRowClick={open}
              renderCard={(b) => (
                <DataCard
                  title={b.name}
                  subtitle={b.address}
                  status={<ActiveTag active={b.active} />}
                  meta={b.city}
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
      <BranchForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        branch={panel.editing}
      />
    </>
  );
}
