'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateStopInput,
  type Province,
  type Stop,
  createStopSchema,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { LocationPicker } from '@/components/map/location-picker';
import { ProvinceSelect } from '@/components/province-select';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { canOpen } from '@/features/admin/nav';
import { useAuth } from '@/features/auth/auth-provider';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { plural } from '@/lib/format';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof createStopSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  stop: Stop | null;
}

export function StopForm(props: Props) {
  return props.stop?.terminalId ? (
    <TerminalStopPanel {...props} stop={props.stop} />
  ) : (
    <EditableStopForm {...props} />
  );
}

/** A terminal's stop follows its terminal: it is shown here and edited from Terminales. */
function TerminalStopPanel({ open, onOpenChange, stop }: Props & { stop: Stop }) {
  const { user } = useAuth();
  const canEditTerminals = user ? canOpen(user.role, '/admin/terminales') : false;
  const place = [stop.address, stop.city, stop.province].filter(Boolean).join(', ');
  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title={stop.name}
      description="Parada de una terminal."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          {canEditTerminals ? (
            <Button asChild>
              <Link href="/admin/terminales">Ir a Terminales</Link>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Notice tone="info" title="Se edita desde Terminales">
          Sus datos, su ubicación y su estado se toman de la terminal
          {canEditTerminals ? '.' : ': si hay que cambiarlos, pedíselo a un administrador.'}
        </Notice>
        <dl className="grid gap-4 text-[15px]">
          <div>
            <dt className="label-caps">Ubicación</dt>
            <dd>{place}</dd>
          </div>
          {stop.lat && stop.lng ? (
            <div>
              <dt className="label-caps">Coordenadas</dt>
              <dd className="tabular">
                {stop.lat}, {stop.lng}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="label-caps">Recorridos activos</dt>
            <dd>{stop.routeCount > 0 ? plural(stop.routeCount, 'recorrido') : 'Ninguno'}</dd>
          </div>
        </dl>
      </div>
    </SidePanel>
  );
}

function EditableStopForm({ open, onOpenChange, stop }: Props) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(stop?.active ?? true);
  const form = useForm<FormInput, unknown, CreateStopInput>({
    resolver: zodResolver(createStopSchema),
    values: {
      name: stop?.name ?? '',
      city: stop?.city ?? '',
      // Empty until picked; the schema asks for one of the list.
      province: (stop?.province ?? '') as Province,
      address: stop?.address ?? '',
      lat: stop?.lat ?? '',
      lng: stop?.lng ?? '',
    },
  });
  const { errors } = form.formState;
  const [lat, lng] = useWatch({ control: form.control, name: ['lat', 'lng'] });
  const pickLocation = useCallback(
    (la: string, ln: string) => {
      const opts = { shouldDirty: true, shouldValidate: true };
      form.setValue('lat', la, opts);
      form.setValue('lng', ln, opts);
    },
    [form],
  );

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

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open, alsoDirty: active !== (stop?.active ?? true) });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={stop ? `Editar ${stop.name}` : 'Nueva parada'}
      description="Donde los recorridos suben y bajan pasajeros. Las terminales ya son paradas: no hace falta cargarlas."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="stop-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : stop ? 'Guardar cambios' : 'Crear parada'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="stop-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        <Field label="Nombre" error={errors.name?.message}>
          {(p) => <Input {...p} {...form.register('name')} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Ciudad" error={errors.city?.message}>
            {(p) => <Input {...p} {...form.register('city')} />}
          </Field>
          <Field label="Provincia" error={errors.province?.message}>
            {(p) => <ProvinceSelect {...p} {...form.register('province')} />}
          </Field>
        </div>
        <Field label="Dirección" error={errors.address?.message} hint="Opcional">
          {(p) => <Input {...p} {...form.register('address')} />}
        </Field>
        <LocationPicker lat={lat} lng={lng} onPick={pickLocation} />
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
