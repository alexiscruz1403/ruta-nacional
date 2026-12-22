'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type CreateLineInput, type Line, createLineSchema } from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  line: Line | null;
}

/** Code and name. A new line opens its detail to load the routes. */
export function LineForm({ open, onOpenChange, line }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(line?.active ?? true);
  const form = useForm<z.input<typeof createLineSchema>, unknown, CreateLineInput>({
    resolver: zodResolver(createLineSchema),
    values: { code: line?.code ?? '', name: line?.name ?? '' },
  });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: (values: CreateLineInput) =>
      line
        ? api<Line>(`/lines/${line.id}`, { method: 'PATCH', json: { ...values, active } })
        : api<Line>('/lines', { method: 'POST', json: values }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['lines'] });
      toast(line ? `Línea guardada: ${saved.code}` : `Línea creada: ${saved.code}`);
      onOpenChange(false);
      if (!line) router.push(`/admin/lineas/${saved.id}`);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open, alsoDirty: active !== (line?.active ?? true) });

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending}
      title={line ? `Editar ${line.code}` : 'Nueva línea'}
      description="Las líneas se identifican por el código. Después cargás la ida y la vuelta."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="line-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : line ? 'Guardar cambios' : 'Crear línea'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="line-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        <Field label="Código" error={errors.code?.message} hint="Ej. L1. Se guarda en mayúsculas.">
          {(p) => <Input {...p} autoCapitalize="characters" {...form.register('code')} />}
        </Field>
        <Field label="Nombre" error={errors.name?.message} hint="Ej. Buenos Aires a Córdoba">
          {(p) => <Input {...p} {...form.register('name')} />}
        </Field>
        {line ? (
          <>
            <Switch checked={active} onCheckedChange={setActive} label="Activa" />
            <p className="-mt-3 text-[13px] text-ink-3">
              Una línea inactiva deja de aparecer en el buscador.
            </p>
          </>
        ) : null}
      </form>
    </SidePanel>
  );
}
