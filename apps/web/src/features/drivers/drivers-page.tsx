'use client';

import { type Driver, type DriversList, type LicenseStatus } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { CircleAlert, CircleCheck, CircleMinus, Clock, Plus } from 'lucide-react';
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
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { StatusTag } from '@/components/ui/status-tag';
import { usePanel } from '@/lib/use-panel';
import { api, toQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { DriverForm } from './driver-form';

/** warn under 60 days, bad when expired (docs/DESIGN.md §6.2). */
export function LicenseTag({ status }: { status: LicenseStatus }) {
  switch (status) {
    case 'ok':
      return (
        <StatusTag tone="ok" icon={CircleCheck}>
          Vigente
        </StatusTag>
      );
    case 'expiring':
      return (
        <StatusTag tone="warn" icon={Clock}>
          Por vencer
        </StatusTag>
      );
    case 'expired':
      return (
        <StatusTag tone="bad" icon={CircleAlert}>
          Vencida
        </StatusTag>
      );
    default:
      return (
        <StatusTag tone="neutral" icon={CircleMinus}>
          Sin cargar
        </StatusTag>
      );
  }
}

const col = columnHelper<Driver>();
const columns: TableColumn<Driver>[] = col.columns([
  col.accessor('fullName', {
    header: 'Conductor',
    cell: (c) => (
      <div>
        <p className="font-semibold">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.email}</p>
      </div>
    ),
  }),
  col.accessor('profile', {
    header: 'Licencia',
    cell: (c) => {
      const p = c.getValue();
      return p ? (
        <div>
          <p className="tabular">{p.licenseNumber}</p>
          {p.licenseCategory ? (
            <p className="text-[13px] text-ink-3">Categoría {p.licenseCategory}</p>
          ) : null}
        </div>
      ) : (
        '—'
      );
    },
  }),
  col.display({
    id: 'expires',
    header: 'Vence',
    cell: (c) => {
      const d = c.row.original;
      return (
        <div className="flex flex-col items-start gap-1">
          {d.profile ? (
            <span className="tabular">{formatDate(d.profile.licenseExpiresAt)}</span>
          ) : null}
          <LicenseTag status={d.licenseStatus} />
        </div>
      );
    },
  }),
  col.accessor('active', { header: 'Cuenta', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

export function DriversPage() {
  const [q, setQ] = useState('');
  const [license, setLicense] = useState('');
  const [page, setPage] = useState(1);
  const panel = usePanel<Driver>();

  const params = useMemo(() => ({ q, license, page, limit: LIMIT }), [q, license, page]);
  const query = useQuery({
    queryKey: ['drivers', params],
    queryFn: () => api<DriversList>(`/drivers${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });

  const onSearch = useCallback((value: string) => {
    setQ(value);
    setPage(1);
  }, []);
  const open = (driver: Driver | null) => {
    panel.show(driver);
  };
  const filterLicense = (value: string) => {
    setLicense(value);
    setPage(1);
  };
  const filtered = Boolean(q || license);
  const expired = query.data?.expiredCount ?? 0;

  return (
    <>
      <PageHeader
        refresh={[['drivers']]}
        title="Conductores"
        description="Cuentas de la app del conductor y sus licencias. No se asignan viajes con la licencia vencida."
        actions={
          <Button onClick={() => open(null)}>
            <Plus aria-hidden />
            Nuevo conductor
          </Button>
        }
      />
      {expired > 0 ? (
        <Notice
          tone="bad"
          title={expired === 1 ? 'Hay 1 licencia vencida' : `Hay ${expired} licencias vencidas`}
          className="mb-5"
          action={
            license === 'expired' ? undefined : (
              <Button variant="line" size="sm" onClick={() => filterLicense('expired')}>
                Ver vencidas
              </Button>
            )
          }
        >
          Esos conductores no pueden manejar hasta que renueven la licencia.
        </Notice>
      ) : null}
      <Sheet>
        <ListToolbar
          search={q}
          onSearch={onSearch}
          placeholder="Buscar por nombre, email, DNI o licencia"
        >
          <Select
            aria-label="Licencia"
            value={license}
            onChange={(e) => filterLicense(e.target.value)}
            className="w-auto"
          >
            <option value="">Todas las licencias</option>
            <option value="expired">Vencidas</option>
            <option value="expiring">Por vencer</option>
            <option value="missing">Sin cargar</option>
          </Select>
        </ListToolbar>
        {query.isPending ? (
          <TableSkeleton columns={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? 'Sin resultados' : 'Todavía no hay conductores'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => open(null)}>
                  Cargar el primer conductor
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos conductores con esos filtros. Probá con otra búsqueda.'
              : 'Cargá los conductores para asignarlos a los viajes.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Driver>
              caption="Conductores"
              columns={columns}
              data={query.data.data}
              getRowId={(d) => d.id}
              onRowClick={open}
              renderCard={(d) => (
                <DataCard
                  title={d.fullName}
                  subtitle={d.profile ? `Licencia ${d.profile.licenseNumber}` : d.email}
                  status={<LicenseTag status={d.licenseStatus} />}
                  meta={d.profile ? `Vence ${formatDate(d.profile.licenseExpiresAt)}` : undefined}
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
      <DriverForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        driver={panel.editing}
      />
    </>
  );
}
