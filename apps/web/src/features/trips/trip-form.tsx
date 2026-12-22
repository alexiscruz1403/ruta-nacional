'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateTripForm,
  type CreateTripInput,
  type TripDetail,
  addDays,
  createTripSchema,
  dateInBuenosAires,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { formatDayShort, formatTime } from '@/lib/format';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';
import {
  routeLabel,
  routeOptions,
  useDriverOptions,
  useLineOptions,
  useVehicleOptions,
  vehicleLabel,
} from '../schedules/options';

/** "Viaje adicional": a trip outside the schedules (docs/DESIGN.md §6.2). */
export function TripForm({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const lines = useLineOptions();
  const vehicles = useVehicleOptions();
  const drivers = useDriverOptions();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CreateTripForm, unknown, CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: {
      routeId: '',
      date: addDays(dateInBuenosAires(), 1),
      time: '',
      vehicleId: '',
      driverId: '',
    },
  });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: (values: CreateTripInput) =>
      api<TripDetail>('/trips', { method: 'POST', json: values }),
    onSuccess: async (trip) => {
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast(
        `Viaje creado: ${trip.lineCode} del ${formatDayShort(trip.serviceDate).toLowerCase()} a las ${formatTime(trip.departureAt)}`,
      );
      onOpenChange(false);
      router.push(`/admin/viajes/${trip.id}`);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title="Viaje adicional"
      description="Un viaje fuera de los horarios. Vehículo y conductor son opcionales."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="trip-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Creando…' : 'Crear viaje'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="trip-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos crear el viaje">
            {error}
          </Notice>
        ) : null}
        <Field label="Línea y sentido" error={errors.routeId?.message}>
          {(p) => (
            <Select {...p} {...form.register('routeId')}>
              <option value="">Elegí un recorrido</option>
              {routeOptions(lines.data).map(({ line, routes }) => (
                <optgroup key={line.id} label={`${line.code} ${line.name}`}>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {routeLabel(r)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Fecha" error={errors.date?.message}>
            {(p) => <Input {...p} type="date" {...form.register('date')} />}
          </Field>
          <Field label="Hora de salida" error={errors.time?.message}>
            {(p) => <Input {...p} type="time" {...form.register('time')} />}
          </Field>
        </div>
        <Field label="Vehículo" error={errors.vehicleId?.message} hint="Opcional">
          {(p) => (
            <Select {...p} {...form.register('vehicleId')}>
              <option value="">Sin vehículo</option>
              {vehicles.data
                ?.filter((v) => v.status === 'ACTIVE')
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {vehicleLabel(v)} ({v.capacity} asientos)
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label="Conductor" error={errors.driverId?.message} hint="Opcional">
          {(p) => (
            <Select {...p} {...form.register('driverId')}>
              <option value="">Sin conductor</option>
              {drivers.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </form>
    </SidePanel>
  );
}
