'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateDriverInput,
  type Driver,
  type DriverProfileInput,
  createDriverSchema,
  driverProfileSchema,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  driver: Driver | null;
}

/** New driver (account + license) or, for an existing one, only the license. */
export function DriverForm(props: Props) {
  return props.driver ? (
    <LicenseForm {...props} driver={props.driver} />
  ) : (
    <NewDriverForm {...props} />
  );
}

function useSaved(onOpenChange: (open: boolean) => void, message: (d: Driver) => string) {
  const queryClient = useQueryClient();
  return async (saved: Driver) => {
    await queryClient.invalidateQueries({ queryKey: ['drivers'] });
    toast(message(saved));
    onOpenChange(false);
  };
}

function NewDriverForm({ open, onOpenChange }: Props) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.input<typeof createDriverSchema>, unknown, CreateDriverInput>({
    resolver: zodResolver(createDriverSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      docNumber: '',
      phone: '',
      licenseNumber: '',
      licenseCategory: '',
      licenseExpiresAt: '',
    },
  });
  const { errors } = form.formState;
  const onSaved = useSaved(onOpenChange, (d) => `Conductor creado: ${d.fullName}`);
  const save = useMutation({
    mutationFn: (values: CreateDriverInput) =>
      api<Driver>('/drivers', { method: 'POST', json: values }),
    onSuccess: onSaved,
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
      title="Nuevo conductor"
      description="Crea la cuenta para la app del conductor y carga su licencia."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="driver-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Creando…' : 'Crear conductor'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="driver-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos crear el conductor">
            {error}
          </Notice>
        ) : null}
        <Field label="Nombre y apellido" error={errors.fullName?.message}>
          {(p) => <Input {...p} autoComplete="off" {...form.register('fullName')} />}
        </Field>
        <Field label="Email" error={errors.email?.message} hint="Lo usa para ingresar a la app.">
          {(p) => <Input {...p} type="email" autoComplete="off" {...form.register('email')} />}
        </Field>
        <Field label="Contraseña inicial" error={errors.password?.message}>
          {(p) => (
            <PasswordInput {...p} autoComplete="new-password" {...form.register('password')} />
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="DNI" error={errors.docNumber?.message} hint="Opcional">
            {(p) => <Input {...p} inputMode="numeric" {...form.register('docNumber')} />}
          </Field>
          <Field label="Teléfono" error={errors.phone?.message} hint="Opcional">
            {(p) => <Input {...p} type="tel" {...form.register('phone')} />}
          </Field>
        </div>
        <LicenseFields form={form} errors={errors} />
      </form>
    </SidePanel>
  );
}

function LicenseForm({ open, onOpenChange, driver }: Props & { driver: Driver }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.input<typeof driverProfileSchema>, unknown, DriverProfileInput>({
    resolver: zodResolver(driverProfileSchema),
    defaultValues: {
      licenseNumber: driver.profile?.licenseNumber ?? '',
      licenseCategory: driver.profile?.licenseCategory ?? '',
      licenseExpiresAt: driver.profile?.licenseExpiresAt ?? '',
    },
  });
  const { errors } = form.formState;
  const onSaved = useSaved(onOpenChange, (d) => `Licencia guardada: ${d.fullName}`);
  const save = useMutation({
    mutationFn: (values: DriverProfileInput) =>
      api<Driver>(`/users/${driver.id}/driver-profile`, { method: 'PUT', json: values }),
    onSuccess: onSaved,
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
      title={`Licencia de ${driver.fullName}`}
      description={driver.email}
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form="license-form" needsConnection loading={save.isPending}>
            {save.isPending ? 'Guardando…' : 'Guardar licencia'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="license-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        <LicenseFields form={form} errors={errors} />
        <p className="text-[13px] text-ink-3">
          Los datos de la cuenta y la baja del conductor se manejan desde Usuarios.
        </p>
      </form>
    </SidePanel>
  );
}

type LicenseKeys = 'licenseNumber' | 'licenseCategory' | 'licenseExpiresAt';

function LicenseFields({
  form,
  errors,
}: {
  // Both forms share the three license fields.
  form: { register(name: LicenseKeys): ReturnType<ReturnType<typeof useForm>['register']> };
  errors: Partial<Record<LicenseKeys, { message?: string }>>;
}) {
  return (
    <fieldset className="flex flex-col gap-5 border-t border-rule pt-5">
      <legend className="label-caps mb-1 pr-2">Licencia</legend>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Número de licencia" error={errors.licenseNumber?.message}>
          {(p) => <Input {...p} {...form.register('licenseNumber')} />}
        </Field>
        <Field label="Categoría" error={errors.licenseCategory?.message} hint="Ej. D2. Opcional">
          {(p) => <Input {...p} {...form.register('licenseCategory')} />}
        </Field>
      </div>
      <Field label="Vencimiento" error={errors.licenseExpiresAt?.message}>
        {(p) => <Input {...p} type="date" {...form.register('licenseExpiresAt')} />}
      </Field>
    </fieldset>
  );
}
