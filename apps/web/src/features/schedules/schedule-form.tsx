'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ALL_DAYS_MASK,
  type CreateScheduleForm,
  type CreateScheduleInput,
  SCHEDULE_KINDS,
  SCHEDULE_KIND_LABELS,
  type Schedule,
  type ScheduleKind,
  WORKDAYS_MASK,
  WEEKEND_MASK,
  addDays,
  createScheduleSchema,
  dateInBuenosAires,
  departureTimes,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input, InputAddon, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Segmented } from '@/components/ui/segmented';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { plural } from '@/lib/format';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';
import { DaysPicker } from './days-picker';
import {
  routeLabel,
  routeOptions,
  useDriverOptions,
  useLineOptions,
  useVehicleOptions,
  vehicleLabel,
} from './options';

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  schedule: Schedule | null;
}

const PRESETS = [
  { label: 'Todos', mask: ALL_DAYS_MASK },
  { label: 'Lun a vie', mask: WORKDAYS_MASK },
  { label: 'Fin de semana', mask: WEEKEND_MASK },
];

export function ScheduleForm({ open, onOpenChange, schedule }: Props) {
  const queryClient = useQueryClient();
  const lines = useLineOptions();
  const vehicles = useVehicleOptions();
  const drivers = useDriverOptions();
  const [error, setError] = useState<string | null>(null);
  const [applyToTrips, setApplyToTrips] = useState(false);
  const [active, setActive] = useState(schedule?.active ?? true);
  const today = dateInBuenosAires();

  const form = useForm<CreateScheduleForm, unknown, CreateScheduleInput>({
    resolver: zodResolver(createScheduleSchema),
    values: {
      routeId: schedule?.routeId ?? '',
      kind: schedule?.kind ?? 'FIXED',
      firstDeparture: schedule?.firstDeparture ?? '',
      lastDeparture: schedule?.lastDeparture ?? '',
      frequencyMinutes: schedule?.frequencyMinutes ?? '',
      daysOfWeek: schedule?.daysOfWeek ?? ALL_DAYS_MASK,
      validFrom: schedule?.validFrom ?? today,
      validTo: schedule?.validTo ?? addDays(today, 89),
      defaultVehicleId: schedule?.defaultVehicleId ?? '',
      defaultDriverId: schedule?.defaultDriverId ?? '',
    },
  });
  const { errors } = form.formState;
  const [kind, first, last, every] = useWatch({
    control: form.control,
    name: ['kind', 'firstDeparture', 'lastDeparture', 'frequencyMinutes'],
  });

  const save = useMutation({
    mutationFn: ({ routeId, ...values }: CreateScheduleInput) =>
      schedule
        ? api<Schedule>(`/schedules/${schedule.id}`, {
            method: 'PATCH',
            json: { ...values, active, applyToGeneratedTrips: applyToTrips },
          })
        : api<Schedule>('/schedules', { method: 'POST', json: { routeId, ...values } }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['schedules'] });
      if (applyToTrips) await queryClient.invalidateQueries({ queryKey: ['trips'] });
      toast(
        schedule
          ? `Horario guardado: ${saved.lineCode} de las ${saved.firstDeparture}`
          : `Horario creado: ${saved.lineCode} de las ${saved.firstDeparture}`,
      );
      onOpenChange(false);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, {
    open,
    alsoDirty: applyToTrips || active !== (schedule?.active ?? true),
  });

  // Live count of departures per day for a frequency schedule.
  const perDay =
    kind === 'FREQUENCY' && first && last && Number(every) >= 5 && last !== first
      ? departureTimes({
          firstDeparture: first,
          lastDeparture: String(last),
          frequencyMinutes: Number(every),
        }).length
      : null;

  const groups = routeOptions(lines.data);

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={
        schedule
          ? `Editar horario ${schedule.lineCode} de las ${schedule.firstDeparture}`
          : 'Nuevo horario'
      }
      description={
        schedule
          ? `${schedule.origin ?? ''} a ${schedule.destination ?? ''}`
          : 'Salida fija o cada N minutos, los días y la vigencia.'
      }
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="schedule-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : schedule ? 'Guardar cambios' : 'Crear horario'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="schedule-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}

        {schedule ? null : (
          <Field
            label="Recorrido"
            error={errors.routeId?.message}
            hint={
              lines.isSuccess && groups.length === 0
                ? 'No hay recorridos activos con paradas. Cargalos en Líneas.'
                : undefined
            }
          >
            {(p) => (
              <Select {...p} {...form.register('routeId')}>
                <option value="">Elegí un recorrido</option>
                {groups.map(({ line, routes }) => (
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
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-ink-2">Tipo de horario</span>
          <Controller
            control={form.control}
            name="kind"
            render={({ field }) => (
              <Segmented<ScheduleKind>
                label="Tipo de horario"
                value={field.value}
                options={SCHEDULE_KINDS.map((k) => ({ value: k, label: SCHEDULE_KIND_LABELS[k] }))}
                onChange={field.onChange}
              />
            )}
          />
        </div>

        {kind === 'FIXED' ? (
          <Field
            label="Hora de salida"
            error={errors.firstDeparture?.message}
            className="sm:max-w-[50%]"
          >
            {(p) => <Input {...p} type="time" {...form.register('firstDeparture')} />}
          </Field>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid gap-5 sm:grid-cols-3">
              <Field label="Primera salida" error={errors.firstDeparture?.message}>
                {(p) => <Input {...p} type="time" {...form.register('firstDeparture')} />}
              </Field>
              <Field label="Última salida" error={errors.lastDeparture?.message}>
                {(p) => <Input {...p} type="time" {...form.register('lastDeparture')} />}
              </Field>
              <Field label="Cada" error={errors.frequencyMinutes?.message}>
                {(p) => (
                  <InputAddon
                    {...p}
                    addon="min"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    {...form.register('frequencyMinutes')}
                  />
                )}
              </Field>
            </div>
            {perDay ? (
              <p className="text-[13px] text-ink-3">
                {plural(perDay, 'salida')} por día.
                {String(last) < first ? ' La última salida es del día siguiente.' : ''}
              </p>
            ) : null}
          </div>
        )}

        <Controller
          control={form.control}
          name="daysOfWeek"
          render={({ field }) => (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink-2">Días</span>
              <div className="flex flex-wrap items-center gap-3">
                <DaysPicker
                  value={Number(field.value)}
                  onChange={field.onChange}
                  invalid={Boolean(errors.daysOfWeek)}
                />
                <div className="flex gap-1">
                  {PRESETS.map((preset) => (
                    <Button
                      key={preset.label}
                      variant="quiet"
                      size="sm"
                      onClick={() => field.onChange(preset.mask)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>
              {errors.daysOfWeek?.message ? (
                <p className="text-[13px] text-bad">{errors.daysOfWeek.message}</p>
              ) : null}
            </div>
          )}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Vigente desde" error={errors.validFrom?.message}>
            {(p) => <Input {...p} type="date" {...form.register('validFrom')} />}
          </Field>
          <Field label="Vigente hasta" error={errors.validTo?.message}>
            {(p) => <Input {...p} type="date" {...form.register('validTo')} />}
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Vehículo por defecto"
            error={errors.defaultVehicleId?.message}
            hint="Opcional. Se asigna si está libre."
          >
            {(p) => (
              <Select {...p} {...form.register('defaultVehicleId')}>
                <option value="">Sin vehículo</option>
                {vehicles.data?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {vehicleLabel(v)} ({v.capacity} asientos)
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label="Conductor por defecto"
            error={errors.defaultDriverId?.message}
            hint="Opcional. Se asigna si está libre."
          >
            {(p) => (
              <Select {...p} {...form.register('defaultDriverId')}>
                <option value="">Sin conductor</option>
                {drivers.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {schedule ? (
          <>
            <Switch checked={active} onCheckedChange={setActive} label="Activo" />
            <Notice tone="info" title="Los cambios aplican a los viajes que se generen desde ahora">
              {schedule.generatedUntil
                ? 'Si querés, también se actualizan los viajes futuros que ya están generados y no tienen boletos vendidos. Los que asignaste a mano no se tocan.'
                : 'Este horario todavía no tiene viajes generados.'}
            </Notice>
            {schedule.generatedUntil ? (
              <label className="inline-flex items-start gap-2 text-[14px]">
                <input
                  type="checkbox"
                  checked={applyToTrips}
                  onChange={(e) => setApplyToTrips(e.target.checked)}
                  className="mt-0.5 size-4 accent-[var(--act)]"
                />
                Aplicar también a los viajes ya generados
              </label>
            ) : null}
          </>
        ) : null}
      </form>
    </SidePanel>
  );
}
