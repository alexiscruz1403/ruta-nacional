'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateTerminalInput,
  type Province,
  type Terminal,
  createTerminalSchema,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { LocationPicker } from '@/components/map/location-picker';
import { ProvinceSelect } from '@/components/province-select';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { useBranchOptions } from '@/features/branches/use-branch-options';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof createTerminalSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  terminal: Terminal | null;
}

export function TerminalForm({ open, onOpenChange, terminal }: Props) {
  const queryClient = useQueryClient();
  const branches = useBranchOptions();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(terminal?.active ?? true);
  const form = useForm<FormInput, unknown, CreateTerminalInput>({
    resolver: zodResolver(createTerminalSchema),
    values: {
      name: terminal?.name ?? '',
      city: terminal?.city ?? '',
      // Empty until picked; the schema asks for one of the list.
      province: (terminal?.province ?? '') as Province,
      address: terminal?.address ?? '',
      branchId: terminal?.branchId ?? '',
      lat: terminal?.lat ?? '',
      lng: terminal?.lng ?? '',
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
    mutationFn: (values: CreateTerminalInput) =>
      terminal
        ? api<Terminal>(`/terminals/${terminal.id}`, {
            method: 'PATCH',
            json: { ...values, active },
          })
        : api<Terminal>('/terminals', { method: 'POST', json: values }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['terminals'] });
      toast(terminal ? `Terminal guardada: ${saved.name}` : `Terminal creada: ${saved.name}`);
      onOpenChange(false);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open, alsoDirty: active !== (terminal?.active ?? true) });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={terminal ? `Editar ${terminal.name}` : 'Nueva terminal'}
      description="Lugares físicos de embarque. Cada terminal es también una parada de los recorridos."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="terminal-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : terminal ? 'Guardar cambios' : 'Crear terminal'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="terminal-form"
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
        <Field label="Dirección" error={errors.address?.message}>
          {(p) => <Input {...p} {...form.register('address')} />}
        </Field>
        <Field
          label="Sucursal"
          error={errors.branchId?.message}
          hint="Opcional: la oficina que atiende en esta terminal."
        >
          {(p) => (
            <Select {...p} {...form.register('branchId')}>
              <option value="">Sin sucursal</option>
              {branches.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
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
        {terminal ? <Switch checked={active} onCheckedChange={setActive} label="Activa" /> : null}
      </form>
    </SidePanel>
  );
}
