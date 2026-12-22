'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type Branch, type CreateBranchInput, createBranchSchema } from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof createBranchSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  branch: Branch | null;
}

export function BranchForm({ open, onOpenChange, branch }: Props) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(branch?.active ?? true);
  const form = useForm<FormInput, unknown, CreateBranchInput>({
    resolver: zodResolver(createBranchSchema),
    values: {
      name: branch?.name ?? '',
      city: branch?.city ?? '',
      address: branch?.address ?? '',
      phone: branch?.phone ?? '',
    },
  });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: (values: CreateBranchInput) =>
      branch
        ? api<Branch>(`/branches/${branch.id}`, { method: 'PATCH', json: { ...values, active } })
        : api<Branch>('/branches', { method: 'POST', json: values }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      toast(branch ? `Sucursal guardada: ${saved.name}` : `Sucursal creada: ${saved.name}`);
      onOpenChange(false);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open, alsoDirty: active !== (branch?.active ?? true) });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={branch ? `Editar ${branch.name}` : 'Nueva sucursal'}
      description="Las sucursales son los puntos de venta y oficinas."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="branch-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : branch ? 'Guardar cambios' : 'Crear sucursal'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="branch-form"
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
          <Field label="Teléfono" error={errors.phone?.message}>
            {(p) => <Input type="tel" autoComplete="off" {...p} {...form.register('phone')} />}
          </Field>
        </div>
        <Field label="Dirección" error={errors.address?.message}>
          {(p) => <Input autoComplete="off" {...p} {...form.register('address')} />}
        </Field>
        {branch ? <Switch checked={active} onCheckedChange={setActive} label="Activa" /> : null}
      </form>
    </SidePanel>
  );
}
