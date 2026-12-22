'use client';

import { type Paginated, type SeatLayoutSummary } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { ListToolbar } from '@/components/admin/list-toolbar';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { api, toQuery } from '@/lib/api-client';

/** "11 filas de 5 columnas" or, for two decks, "Doble piso: 3 × 5 abajo, 12 × 5 arriba". */
export const describeGrid = ({ decks }: Pick<SeatLayoutSummary, 'decks'>) => {
  const [lower, upper] = decks;
  if (!lower) return '';
  if (!upper) return `${lower.rows} filas de ${lower.cols} columnas`;
  return `Doble piso: ${lower.rows} × ${lower.cols} abajo, ${upper.rows} × ${upper.cols} arriba`;
};

const col = columnHelper<SeatLayoutSummary>();
const columns: TableColumn<SeatLayoutSummary>[] = col.columns([
  col.accessor('name', {
    header: 'Plano',
    cell: (c) => (
      <div>
        <p className="font-semibold">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{describeGrid(c.row.original)}</p>
      </div>
    ),
  }),
  col.accessor('capacity', {
    header: () => <span className="block text-right">Asientos</span>,
    cell: (c) => (
      <span className="block text-right font-display text-[22px] font-bold tabular">
        {c.getValue()}
      </span>
    ),
  }),
  col.accessor('vehicleCount', {
    header: () => <span className="block text-right">Vehículos</span>,
    cell: (c) => <span className="block text-right tabular">{c.getValue()}</span>,
  }),
]);

const LIMIT = 20;

export function LayoutsPage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ q, page, limit: LIMIT }), [q, page]);
  const query = useQuery({
    queryKey: ['seat-layouts', params],
    queryFn: () => api<Paginated<SeatLayoutSummary>>(`/seat-layouts${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });
  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (l: SeatLayoutSummary) => router.push(`/admin/planos/${l.id}`);

  return (
    <>
      <PageHeader
        refresh={[['seat-layouts']]}
        title="Planos"
        description="La distribución de asientos de cada tipo de colectivo. Define la capacidad de los vehículos."
        actions={
          <Button asChild>
            <Link href="/admin/planos/nuevo">
              <Plus aria-hidden />
              Nuevo plano
            </Link>
          </Button>
        }
      />
      <Sheet>
        <ListToolbar search={q} onSearch={onSearch} placeholder="Buscar por nombre" />
        {query.isPending ? (
          <TableSkeleton columns={3} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={q ? 'Sin resultados' : 'Todavía no hay planos'}
            action={
              q ? undefined : (
                <Button variant="line" asChild>
                  <Link href="/admin/planos/nuevo">Crear el primer plano</Link>
                </Button>
              )
            }
          >
            {q
              ? 'No encontramos planos con ese nombre. Probá con otra búsqueda.'
              : 'Armá un plano para poder cargar vehículos.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<SeatLayoutSummary>
              caption="Planos de asientos"
              columns={columns}
              data={query.data.data}
              getRowId={(l) => l.id}
              onRowClick={open}
              renderCard={(l) => (
                <DataCard
                  title={l.name}
                  subtitle={describeGrid(l)}
                  meta={`${l.capacity} asientos`}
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
    </>
  );
}
