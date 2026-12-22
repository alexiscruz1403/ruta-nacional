'use client';

import {
  type DashboardDeparture,
  type DashboardReport,
  INCIDENT_TYPE_LABELS,
  addDays,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChannelBars } from '@/components/charts/stacked-bars';
import { Button } from '@/components/ui/button';
import { DataCard, DataTable, columnHelper } from '@/components/ui/data-table';
import { Figures } from '@/components/ui/figures';
import { Meter } from '@/components/ui/meter';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { FiguresSkeleton } from '@/components/ui/skeletons';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { TripStatusTag, UnassignedTag } from '@/features/trips/trip-tags';
import { api } from '@/lib/api-client';
import { formatCount, formatDateTime, formatDayShort, formatTime, plural } from '@/lib/format';
import { formatMoney, formatMoneyAxis, formatPercent, moneyValue } from './report-format';

const col = columnHelper<DashboardDeparture>();
const columns = [
  col.accessor('departureAt', {
    header: 'Sale',
    cell: (c) => (
      <span className="tabular font-display text-[24px] font-bold">{formatTime(c.getValue())}</span>
    ),
  }),
  col.accessor('lineCode', {
    header: 'Viaje',
    cell: (c) => (
      <span>
        <span className="font-display text-[18px] font-bold">{c.getValue()}</span>{' '}
        <span className="text-ink-2">{c.row.original.routeName}</span>
      </span>
    ),
  }),
  col.accessor('status', {
    header: 'Estado',
    cell: (c) => (
      <span className="flex flex-wrap gap-1.5">
        <TripStatusTag status={c.getValue()} />
        {c.getValue() === 'SCHEDULED' &&
        (!c.row.original.vehicleAssigned || !c.row.original.driverAssigned) ? (
          <UnassignedTag />
        ) : null}
      </span>
    ),
  }),
  col.accessor('tickets', {
    header: () => <span className="block text-right">Boletos</span>,
    cell: (c) => (
      <span className="tabular block text-right">
        {c.getValue()}
        {c.row.original.capacity ? (
          <span className="text-ink-3"> / {c.row.original.capacity}</span>
        ) : null}
      </span>
    ),
  }),
  col.accessor('occupancy', {
    header: 'Ocupación',
    cell: (c) => {
      const value = c.getValue();
      return value === null ? (
        <span className="text-[13px] text-ink-3">Sin vehículo</span>
      ) : (
        <Meter value={value} label="Ocupación del viaje" />
      );
    },
  }),
];

/**
 * Tablero (docs/DESIGN.md §6.2): figures of the day, trips to assign, sales of the week,
 * open incidents and today's departures. Sellers only see the sales of their branch.
 */
export function DashboardPage() {
  const router = useRouter();
  const { user } = useAuth();
  const firstName = user?.fullName.split(' ')[0];
  const query = useQuery({
    queryKey: ['reports', 'dashboard'],
    queryFn: () => api<DashboardReport>('/reports/dashboard'),
    refetchInterval: 60_000,
  });
  const d = query.data;
  const staff = d ? d.openIncidents !== null : user?.role !== 'SELLER';

  return (
    <>
      <PageHeader
        refresh={[['reports', 'dashboard']]}
        title="Tablero"
        description={
          d?.branchName
            ? `Hola, ${firstName}. Estas son las ventas de ${d.branchName} y las salidas de hoy.`
            : `Hola, ${firstName}. Este es el resumen de la operación de hoy.`
        }
      />
      {query.isPending ? (
        <FiguresSkeleton figures={staff ? 5 : 4} />
      ) : query.isError ? (
        <Sheet>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Sheet>
      ) : (
        <Dashboard
          report={query.data}
          staff={staff}
          onOpenTrip={(id) => router.push(`/admin/viajes/${id}`)}
        />
      )}
    </>
  );
}

function Dashboard({
  report: d,
  staff,
  onOpenTrip,
}: {
  report: DashboardReport;
  staff: boolean;
  onOpenTrip(id: string): void;
}) {
  const onRoad = d.departures.filter((t) => t.status === 'IN_PROGRESS').length;
  const figures = [
    {
      label: d.branchName ? 'Ventas de hoy en tu sucursal' : 'Ventas de hoy',
      value: formatMoney(d.sales.total),
      note: d.branchName ? (
        plural(d.sales.purchases, 'compra')
      ) : (
        <>
          <span className="whitespace-nowrap">{formatMoney(d.sales.online)} online</span>,{' '}
          <span className="whitespace-nowrap">{formatMoney(d.sales.boxOffice)} en ventanilla</span>
        </>
      ),
    },
    {
      label: 'Boletos vendidos',
      value: formatCount(d.sales.tickets),
      note: plural(d.sales.purchases, 'compra'),
    },
    {
      label: 'Ocupación de hoy',
      value: d.occupancy === null ? '–' : formatPercent(d.occupancy),
      note: d.occupancy === null ? 'Sin salidas con vehículo' : 'Promedio por tramo',
    },
    {
      label: 'Salidas de hoy',
      value: d.departures.length,
      note: onRoad ? `${plural(onRoad, 'viaje')} en ruta` : undefined,
    },
    ...(staff
      ? [
          {
            label: 'Incidencias abiertas',
            value: d.openIncidents ?? 0,
            note: d.openIncidents ? (
              <Link href="/admin/incidencias" className="text-act underline underline-offset-2">
                Ver incidencias
              </Link>
            ) : (
              'Nada pendiente'
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Figures items={figures} />

      {staff && d.unassignedTrips ? (
        <Notice
          tone="warn"
          title={`${plural(d.unassignedTrips, 'viaje')} sin asignar en los próximos 7 días`}
          action={
            <Button asChild variant="line" size="sm">
              <Link href={`/admin/viajes?sin-asignar=1&to=${addDays(d.today, 7)}`}>
                Asignar
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          }
        >
          Les falta el vehículo o el conductor. Sin vehículo no se pueden vender.
        </Notice>
      ) : null}

      <div
        className={staff ? 'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}
      >
        <Sheet>
          <h2 className="h2 border-b border-rule px-5 py-4">Ventas de la semana</h2>
          <div className="px-5 py-4">
            <ChannelBars
              height={220}
              data={d.week.map((w) => ({
                label: formatDayShort(w.day).split(' ').slice(0, 2).join(' '),
                online: moneyValue(w.online),
                boxOffice: moneyValue(w.boxOffice),
              }))}
              format={formatMoney}
              formatAxis={formatMoneyAxis}
              ariaLabel={`Ventas de los últimos 7 días: ${d.week
                .map(
                  (w) =>
                    `${formatDayShort(w.day)}, ${formatMoney(w.online)} online y ${formatMoney(w.boxOffice)} en ventanilla`,
                )
                .join('; ')}`}
            />
          </div>
        </Sheet>

        {staff ? (
          <Sheet>
            <div className="flex items-center justify-between gap-3 border-b border-rule px-5 py-4">
              <h2 className="h2">Incidencias</h2>
              <Link
                href="/admin/incidencias"
                className="text-[14px] font-semibold text-act underline-offset-2 hover:underline"
              >
                Ver todas
              </Link>
            </div>
            {d.incidents?.length ? (
              <ul>
                {d.incidents.map((i) => (
                  <li key={i.id} className="border-t border-rule first:border-t-0">
                    <Link
                      href={`/admin/viajes/${i.tripId}`}
                      className="flex gap-3 px-5 py-3 hover:bg-act-tint focus-visible:bg-act-tint"
                    >
                      <TriangleAlert
                        aria-hidden
                        className="mt-0.5 size-[18px] shrink-0 text-warn"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold">
                          {INCIDENT_TYPE_LABELS[i.type]} en {i.lineCode}{' '}
                          <span className="font-normal text-ink-3">
                            de las {formatTime(i.departureAt)}
                          </span>
                        </span>
                        <span className="block truncate text-[14px] text-ink-2">
                          {i.description}
                        </span>
                        <span className="block text-[13px] text-ink-3">
                          {formatDateTime(i.createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-ink-2">No hay incidencias abiertas.</p>
            )}
          </Sheet>
        ) : null}
      </div>

      <Sheet>
        <h2 className="h2 border-b border-rule px-5 py-4">Salidas de hoy</h2>
        {d.departures.length === 0 ? (
          <EmptyState title="Hoy no sale ningún viaje">
            Cuando haya viajes generados para hoy, los vas a ver acá con su ocupación.
          </EmptyState>
        ) : (
          <DataTable
            caption="Salidas de hoy"
            columns={columns}
            data={d.departures}
            getRowId={(r) => r.tripId}
            onRowClick={(r) => onOpenTrip(r.tripId)}
            renderCard={(r) => (
              <DataCard
                title={`${formatTime(r.departureAt)} ${r.lineCode}`}
                subtitle={r.routeName}
                status={<TripStatusTag status={r.status} />}
                meta={r.occupancy === null ? 'Sin vehículo' : formatPercent(r.occupancy)}
              />
            )}
          />
        )}
      </Sheet>
    </div>
  );
}
