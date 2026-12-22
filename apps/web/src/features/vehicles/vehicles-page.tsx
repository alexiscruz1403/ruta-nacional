'use client';

import {
  type Paginated,
  VEHICLE_STATUSES,
  VEHICLE_STATUS_LABELS,
  type Vehicle,
  type VehicleStatus,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { CircleCheck, CircleMinus, Plus, Wrench } from 'lucide-react';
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
import { Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { StatusTag } from '@/components/ui/status-tag';
import { usePanel } from '@/lib/use-panel';
import { api, toQuery } from '@/lib/api-client';
import { VehicleForm } from './vehicle-form';

export function VehicleStatusTag({ status }: { status: VehicleStatus }) {
  const label = VEHICLE_STATUS_LABELS[status];
  if (status === 'ACTIVE')
    return (
      <StatusTag tone="ok" icon={CircleCheck}>
        {label}
      </StatusTag>
    );
  if (status === 'MAINTENANCE')
    return (
      <StatusTag tone="warn" icon={Wrench}>
        {label}
      </StatusTag>
    );
  return (
    <StatusTag tone="neutral" icon={CircleMinus}>
      {label}
    </StatusTag>
  );
}

const col = columnHelper<Vehicle>();
const columns: TableColumn<Vehicle>[] = col.columns([
  col.accessor('plate', {
    header: 'Patente',
    cell: (c) => (
      <div>
        <p className="font-display text-[20px] font-bold tracking-wide">{c.getValue()}</p>
        {c.row.original.internalNumber ? (
          <p className="text-[13px] text-ink-3">Interno {c.row.original.internalNumber}</p>
        ) : null}
      </div>
    ),
  }),
  col.accessor('brand', {
    header: 'Vehículo',
    cell: (c) => (
      <div>
        <p>
          {c.getValue()} {c.row.original.model}
        </p>
        <p className="text-[13px] text-ink-3 tabular">{c.row.original.year}</p>
      </div>
    ),
  }),
  col.accessor('layoutName', { header: 'Plano' }),
  col.accessor('capacity', {
    header: () => <span className="block text-right">Asientos</span>,
    cell: (c) => <span className="block text-right tabular">{c.getValue()}</span>,
  }),
  col.accessor('status', {
    header: 'Estado',
    cell: (c) => <VehicleStatusTag status={c.getValue()} />,
  }),
]);

const LIMIT = 20;

export function VehiclesPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<Vehicle>();

  const params = useMemo(() => ({ q, status, page, limit: LIMIT }), [q, status, page]);
  const query = useQuery({
    queryKey: ['vehicles', params],
    queryFn: () => api<Paginated<Vehicle>>(`/vehicles${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (vehicle: Vehicle | null) => {
    panel.show(vehicle);
  };
  const filtered = Boolean(q || status);

  return (
    <>
      <PageHeader
        refresh={[['vehicles']]}
        title="Vehículos"
        description="La flota con su plano de asientos. Solo los activos se pueden asignar a viajes."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nuevo vehículo
          </Button>
        }
      />
      <Sheet>
        <ListToolbar
          search={q}
          onSearch={onSearch}
          placeholder="Buscar por patente, interno, marca o modelo"
        >
          <Select
            aria-label="Estado"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="">Todos</option>
            {VEHICLE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {VEHICLE_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </ListToolbar>
        {query.isPending ? (
          <TableSkeleton columns={5} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? 'Sin resultados' : 'Todavía no hay vehículos'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => open(null)}>
                  Cargar el primer vehículo
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos vehículos con esos filtros. Probá con otra búsqueda.'
              : 'Cargá la flota para poder asignarla a los viajes.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Vehicle>
              caption="Vehículos"
              columns={columns}
              data={query.data.data}
              getRowId={(v) => v.id}
              onRowClick={open}
              renderCard={(v) => (
                <DataCard
                  title={v.plate}
                  subtitle={`${v.brand} ${v.model}, ${v.capacity} asientos`}
                  status={<VehicleStatusTag status={v.status} />}
                  meta={v.internalNumber ? `Interno ${v.internalNumber}` : undefined}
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
      <VehicleForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        vehicle={panel.editing}
      />
    </>
  );
}
