'use client';

import { type AssignmentOptions, type TripDetail } from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { ApiRequestError, api } from '@/lib/api-client';
import { saved, useUnsavedChanges } from '@/features/unsaved/unsaved-changes';
import { vehicleLabel } from '../schedules/options';

interface Props {
  trip: TripDetail;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/**
 * Assign vehicle and driver with live validation (docs/DESIGN.md §6.2, Asignar): options that
 * cannot take the trip are disabled with the reason, and a `bad` notice blocks saving when
 * the current choice has a problem (vehicle in the shop, expired license, overlap).
 */
export function AssignmentPanel({ trip, open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState(trip.vehicle?.id ?? '');
  const [driverId, setDriverId] = useState(trip.driver?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  const options = useQuery({
    queryKey: ['trips', trip.id, 'assignment-options'],
    queryFn: () => api<AssignmentOptions>(`/trips/${trip.id}/assignment-options`),
    enabled: open,
  });

  const vehicle = options.data?.vehicles.find((v) => v.id === vehicleId);
  const driver = options.data?.drivers.find((d) => d.id === driverId);
  const issues = [
    vehicle?.issue ? `${vehicleLabel(vehicle)}: ${vehicle.issue.message}` : null,
    driver?.issue ? `${driver.fullName}: ${driver.issue.message}` : null,
  ].filter((m): m is string => m !== null);

  const save = useMutation({
    mutationFn: () =>
      api<TripDetail>(`/trips/${trip.id}/assignment`, {
        method: 'PATCH',
        json: { vehicleId: vehicleId || null, driverId: driverId || null },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast('Asignación guardada');
      onOpenChange(false);
    },
    onError: async (e) => {
      setError(e instanceof ApiRequestError ? e.message : 'Probá de nuevo.');
      // Someone else may have taken the vehicle or driver: refresh the reasons.
      await options.refetch();
    },
  });

  useUnsavedChanges({
    dirty: open && (vehicleId !== (trip.vehicle?.id ?? '') || driverId !== (trip.driver?.id ?? '')),
    panel: true,
    save: async () => {
      if (!options.isSuccess || issues.length > 0) return false;
      setError(null);
      return saved(save.mutateAsync());
    },
  });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title="Asignar vehículo y conductor"
      description="Solo se pueden elegir los que están en condiciones y libres en ese horario."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button
            needsConnection
            loading={save.isPending}
            disabled={!options.isSuccess || issues.length > 0}
            onClick={() => {
              setError(null);
              save.mutate();
            }}
          >
            {save.isPending ? 'Guardando…' : 'Guardar asignación'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        {issues.length > 0 ? (
          <Notice tone="bad" title="Esta asignación no se puede guardar">
            <ul className="list-disc pl-5">
              {issues.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {options.isError ? (
          <Notice
            tone="bad"
            title="No pudimos cargar los vehículos y conductores"
            action={
              <Button variant="line" size="sm" onClick={() => void options.refetch()}>
                Reintentar
              </Button>
            }
          />
        ) : null}
        <Field label="Vehículo" hint="Los que no se pueden elegir dicen por qué.">
          {(p) => (
            <Select
              {...p}
              value={vehicleId}
              disabled={!options.isSuccess}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              <option value="">{options.isPending ? 'Cargando…' : 'Sin vehículo'}</option>
              {options.data?.vehicles.map((v) => (
                <option key={v.id} value={v.id} disabled={Boolean(v.issue) && v.id !== vehicleId}>
                  {vehicleLabel(v)}, {v.capacity} asientos
                  {v.issue ? ` (${v.issue.message})` : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Conductor">
          {(p) => (
            <Select
              {...p}
              value={driverId}
              disabled={!options.isSuccess}
              onChange={(e) => setDriverId(e.target.value)}
            >
              <option value="">{options.isPending ? 'Cargando…' : 'Sin conductor'}</option>
              {options.data?.drivers.map((d) => (
                <option key={d.id} value={d.id} disabled={Boolean(d.issue) && d.id !== driverId}>
                  {d.fullName}
                  {d.issue ? ` (${d.issue.message})` : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </SidePanel>
  );
}
