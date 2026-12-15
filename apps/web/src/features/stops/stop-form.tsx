'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateStopInput,
  type Paginated,
  type Stop,
  type Terminal,
  createStopSchema,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { plural } from '@/lib/format';

type FormInput = z.input<typeof createStopSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  stop: Stop | null;
}

function useTerminalOptions() {
  return useQuery({
    queryKey: ['terminals', 'options'],
    queryFn: () => api<Paginated<Terminal>>('/terminals?active=true&limit=100'),
    select: (res) => res.data,
    staleTime: 5 * 60_000,
  });
}

export function StopForm({ open, onOpenChange, stop }: Props) {
  const queryClient = useQueryClient();
  const terminals = useTerminalOptions();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(stop?.active ?? true);
  const form = useForm<FormInput, unknown, CreateStopInput>({
    resolver: zodResolver(createStopSchema),
    values: {
      name: stop?.name ?? '',
      city: stop?.city ?? '',
      province: stop?.province ?? '',
      address: stop?.address ?? '',
      terminalId: stop?.terminalId ?? '',
      lat: stop?.lat ?? '',
      lng: stop?.lng ?? '',
    },
  });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: (values: CreateStopInput) =>
      stop
        ? api<Stop>(`/stops/${stop.id}`, { method: 'PATCH', json: { ...values, active } })
        : api<Stop>('/stops', { method: 'POST', json: values }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['stops'] });
      toast(stop ? `Parada guardada: ${saved.name}` : `Parada creada: ${saved.name}`);
      onOpenChange(false);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  /** Picking a terminal copies its place, so the usual case is one click. */
  const onTerminal = (id: string) => {
    const t = terminals.data?.find((x) => x.id === id);
    if (!t) return;
    const empty = (name: keyof FormInput) => !form.getValues(name);
    if (empty('name')) form.setValue('name', t.name);
    if (empty('city')) form.setValue('city', t.city);
    if (empty('province')) form.setValue('province', t.province);
    if (empty('address')) form.setValue('address', t.address);
    if (empty('lat') && t.lat) form.setValue('lat', t.lat);
    if (empty('lng') && t.lng) form.setValue('lng', t.lng);
  };

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });

  const terminalField = form.register('terminalId');

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={stop ? `Editar ${stop.name}` : 'Nueva parada'}
      description="Donde los recorridos suben y bajan pasajeros. Aparece en el buscador."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="stop-form" loading={save.isPending}>
            {save.isPending ? 'Guardando…' : stop ? 'Guardar cambios' : 'Crear parada'}
          </Button>
        </>
      }
    >
      <form id="stop-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        <Field
          label="Terminal"
          error={errors.terminalId?.message}
          hint="Opcional. Si la parada es una terminal, completamos los datos con los suyos."
        >
          {(p) => (
            <Select
              {...p}
              {...terminalField}
              onChange={(e) => {
                void terminalField.onChange(e);
                onTerminal(e.target.value);
              }}
            >
              <option value="">No es una terminal</option>
              {terminals.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.city})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Nombre" error={errors.name?.message}>
          {(p) => <Input {...p} {...form.register('name')} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Ciudad" error={errors.city?.message}>
            {(p) => <Input {...p} {...form.register('city')} />}
          </Field>
          <Field label="Provincia" error={errors.province?.message}>
            {(p) => <Input {...p} {...form.register('province')} />}
          </Field>
        </div>
        <Field label="Dirección" error={errors.address?.message} hint="Opcional">
          {(p) => <Input {...p} {...form.register('address')} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Latitud" error={errors.lat?.message} hint="Ej. -34.5889">
            {(p) => <Input inputMode="decimal" {...p} {...form.register('lat')} />}
          </Field>
          <Field label="Longitud" error={errors.lng?.message} hint="Ej. -58.3746">
            {(p) => <Input inputMode="decimal" {...p} {...form.register('lng')} />}
          </Field>
        </div>
        {stop ? (
          <Switch
            checked={active}
            onCheckedChange={setActive}
            label="Activa"
            disabled={stop.routeCount > 0 && active}
          />
        ) : null}
        {stop && stop.routeCount > 0 ? (
          <p className="-mt-3 text-[13px] text-ink-3">
            Está en {plural(stop.routeCount, 'recorrido activo', 'recorridos activos')}: sacala de
            ahí para darla de baja.
          </p>
        ) : null}
      </form>
    </SidePanel>
  );
}
