'use client';

import { ROUTE_DIRECTION_LABELS, type TripDetail, type TripSales } from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, UserRoundCog, X } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { DetailSkeleton } from '@/components/ui/skeletons';
import { ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import {
  timelineKey,
  tripIncidentsKey,
  useLiveTrip,
} from '@/features/trip-control/trip-control-api';
import { ApiRequestError, api } from '@/lib/api-client';
import {
  arrivalDayNote,
  formatArrivalText,
  formatDayShort,
  formatDuration,
  formatMoney,
  formatTime,
  plural,
} from '@/lib/format';
import { vehicleLabel } from '../schedules/options';
import { AssignmentPanel } from './assignment-panel';
import { TripHistorySection } from '@/features/audit/history-section';
import { TripOccupancySection } from './trip-occupancy';
import { TripPassengersSection } from './trip-passengers';
import { TripIncidentsSection, TripTrackingSection } from './trip-tracking';
import { TripStatusTag, UnassignedTag } from './trip-tags';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="label-caps">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Page `/admin/viajes/[id]`: route, data, assignment and cancel, and for operations the live
 * tracking, passengers and incidents (docs/DESIGN.md §6.2).
 */
export function TripDetailPage({ id }: { id: string }) {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const query = useQuery({
    queryKey: ['trips', id],
    queryFn: () => api<TripDetail>(`/trips/${id}`),
  });
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignKey, setAssignKey] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  // Status, stops, boarding and incidents as they happen (staff room of the trip).
  useLiveTrip(canManage ? id : null);
  // Captured on mount: the API rejects edits of trips that already left anyway.
  const [now] = useState(Date.now);

  if (query.isPending)
    return <DetailSkeleton label="Cargando el viaje" sheets={['h-24', 'h-40', 'h-40']} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const trip = query.data;
  const editable = trip.status === 'SCHEDULED' && Date.parse(trip.departureAt) > now;
  const route =
    trip.origin && trip.destination ? `${trip.origin} a ${trip.destination}` : trip.routeName;
  const duration = Math.round((Date.parse(trip.arrivalAt) - Date.parse(trip.departureAt)) / 60_000);
  const missing = [!trip.vehicle && 'vehículo', !trip.driver && 'conductor'].filter(Boolean);

  return (
    <>
      <Link
        href="/admin/viajes"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
      >
        <ChevronLeft aria-hidden className="size-4" />
        Viajes
      </Link>
      <PageHeader
        refresh={[
          ['trips', id],
          ['trip-sales', id],
          ['trip-passengers', id],
          timelineKey(id),
          tripIncidentsKey(id),
        ]}
        title={`${trip.lineCode} ${route}`}
        description={`${formatDayShort(trip.serviceDate)}, sale ${formatTime(trip.departureAt)} y llega ${formatArrivalText(trip.departureAt, trip.arrivalAt)}`}
        badge={<TripStatusTag status={trip.status} />}
        actions={
          canManage && editable ? (
            <>
              <Button variant="danger-line" onClick={() => setCancelOpen(true)}>
                <X aria-hidden />
                Cancelar viaje
              </Button>
              <Button
                onClick={() => {
                  setAssignKey((k) => k + 1);
                  setAssignOpen(true);
                }}
              >
                <UserRoundCog aria-hidden />
                Asignar
              </Button>
            </>
          ) : null
        }
      />

      <div className="flex flex-col gap-5">
        {trip.status === 'CANCELLED' ? (
          <Notice tone="bad" title="Viaje cancelado">
            {trip.cancelReason}
          </Notice>
        ) : missing.length > 0 && editable ? (
          <Notice tone="warn" title={`Falta asignar ${missing.join(' y ')}`}>
            {trip.vehicle
              ? 'Asigná un conductor antes de la salida.'
              : 'Sin vehículo no se pueden vender pasajes de este viaje.'}
          </Notice>
        ) : null}

        <Sheet className="p-5">
          <h2 className="h2 mb-4">Recorrido</h2>
          <RouteStrip
            label={`Recorrido: ${route}`}
            stops={trip.stops.map((s) => ({
              key: s.routeStopId,
              name: s.stopName,
              detail: formatArrivalText(trip.departureAt, s.arrivalAt),
              isTerminal: s.isTerminal,
            }))}
          />
        </Sheet>

        <div className="grid gap-5 lg:grid-cols-2">
          <Sheet className="p-5">
            <h2 className="h2 mb-4">Datos</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Línea">
                {trip.lineCode} {trip.lineName}
              </Fact>
              <Fact label="Sentido">{ROUTE_DIRECTION_LABELS[trip.direction]}</Fact>
              <Fact label="Duración estimada">{formatDuration(duration)}</Fact>
              <Fact label="Origen del viaje">
                {trip.scheduleId ? 'Generado desde un horario' : 'Viaje adicional'}
              </Fact>
              <Fact label="Vehículo">
                {trip.vehicle ? (
                  `${vehicleLabel(trip.vehicle)}, ${trip.vehicle.capacity} asientos`
                ) : (
                  <UnassignedTag>Sin vehículo</UnassignedTag>
                )}
              </Fact>
              <Fact label="Conductor">
                {trip.driver ? trip.driver.fullName : <UnassignedTag>Sin conductor</UnassignedTag>}
              </Fact>
            </dl>
          </Sheet>

          <Sheet>
            <h2 className="h2 border-b border-rule px-5 py-4">Paradas</h2>
            <ol>
              {trip.stops.map((s) => {
                const dwell = s.departureAt !== s.arrivalAt;
                return (
                  <li
                    key={s.routeStopId}
                    className="flex items-center gap-3 border-t border-rule px-5 py-3 first:border-t-0"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-act text-[13px] font-bold text-on-act">
                      {s.stopOrder}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{s.stopName}</span>
                      <span className="block text-[13px] text-ink-3">{s.city}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-display text-[18px] font-bold tabular">
                        {formatTime(s.arrivalAt)}
                      </span>
                      {arrivalDayNote(trip.departureAt, s.arrivalAt) ? (
                        <span className="block text-[13px] text-ink-3">
                          {arrivalDayNote(trip.departureAt, s.arrivalAt)}
                        </span>
                      ) : null}
                      {dwell ? (
                        <span className="block text-[13px] text-ink-3 tabular">
                          sale {formatTime(s.departureAt)}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Sheet>
        </div>

        {trip.status !== 'CANCELLED' ? (
          <TripOccupancySection tripId={trip.id} status={trip.status} />
        ) : null}
        {canManage && trip.status !== 'CANCELLED' ? <TripTrackingSection tripId={trip.id} /> : null}
        {canManage ? <TripPassengersSection tripId={trip.id} /> : null}
        {canManage ? <TripIncidentsSection tripId={trip.id} /> : null}
        <TripHistorySection tripId={trip.id} />
      </div>

      {canManage ? (
        <>
          <AssignmentPanel
            key={assignKey}
            trip={trip}
            open={assignOpen}
            onOpenChange={setAssignOpen}
          />
          <CancelTripDialog trip={trip} open={cancelOpen} onOpenChange={setCancelOpen} />
        </>
      ) : null}
    </>
  );
}

function CancelTripDialog({
  trip,
  open,
  onOpenChange,
}: {
  trip: TripDetail;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [word, setWord] = useState('');
  const [touched, setTouched] = useState(false);
  const sales = useQuery({
    queryKey: ['trip-sales', trip.id],
    queryFn: () => api<TripSales>(`/trips/${trip.id}/sales`),
    enabled: open,
    staleTime: 0,
  });
  const hasSales = (sales.data?.tickets ?? 0) > 0;
  // A trip with sales is a massive, irreversible action: typing the word unlocks it.
  const locked = !sales.data || (hasSales && word.trim().toUpperCase() !== 'CANCELAR');
  const cancel = useMutation({
    mutationFn: () =>
      api<TripDetail>(`/trips/${trip.id}/cancel`, { method: 'POST', json: { reason } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      await queryClient.invalidateQueries({ queryKey: ['purchases'] });
      toast(
        hasSales
          ? `Viaje cancelado: ${trip.lineCode} de las ${formatTime(trip.departureAt)}. Reintegro de ${formatMoney(sales.data!.total)}.`
          : `Viaje cancelado: ${trip.lineCode} de las ${formatTime(trip.departureAt)}`,
      );
      onOpenChange(false);
    },
  });
  const empty = reason.trim() === '';

  return (
    <ConfirmDialog
      needsConnection
      open={open}
      onOpenChange={onOpenChange}
      title={`Cancelar el viaje ${trip.lineCode} de las ${formatTime(trip.departureAt)}`}
      confirmLabel="Cancelar viaje"
      busyLabel="Cancelando…"
      busy={cancel.isPending}
      confirmDisabled={locked}
      onConfirm={() => {
        setTouched(true);
        if (!empty) cancel.mutate();
      }}
      error={
        cancel.isError ? (
          <Notice tone="bad" title="No pudimos cancelar">
            {cancel.error instanceof ApiRequestError ? cancel.error.message : 'Probá de nuevo.'}
          </Notice>
        ) : null
      }
    >
      <p>
        El vehículo y el conductor quedan libres y las reservas sin pagar se cancelan. No se puede
        deshacer.
      </p>
      {sales.isError ? (
        <Notice tone="bad" title="No pudimos ver las ventas" className="mt-4">
          Cerrá y volvé a abrir para reintentar.
        </Notice>
      ) : !sales.data ? (
        <div aria-busy="true" aria-label="Cargando las ventas" className="skeleton mt-4 h-16" />
      ) : hasSales ? (
        <Notice tone="warn" title="Este viaje tiene boletos vendidos" className="mt-4">
          Se cancelan {plural(sales.data.tickets, 'boleto')} de{' '}
          {plural(sales.data.purchases, 'compra')} y se reintegra el 100 %:{' '}
          <strong className="text-ink">{formatMoney(sales.data.total)}</strong>. Cada comprador
          recibe un email con el motivo.
        </Notice>
      ) : (
        <p className="mt-2">No tiene boletos vendidos, así que no hay reintegros.</p>
      )}
      <Field
        label="Motivo"
        hint="Lo ven los pasajeros."
        error={touched && empty ? 'Contá el motivo de la cancelación.' : undefined}
        className="mt-4"
      >
        {(p) => (
          <Textarea
            {...p}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </Field>
      {hasSales ? (
        <Field label="Escribí CANCELAR para confirmar" className="mt-4">
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              value={word}
              onChange={(e) => setWord(e.target.value)}
            />
          )}
        </Field>
      ) : null}
    </ConfirmDialog>
  );
}
