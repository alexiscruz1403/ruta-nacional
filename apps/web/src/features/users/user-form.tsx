'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateUserInput,
  ROLES,
  ROLE_LABELS,
  type User,
  createUserSchema,
  updateUserSchema,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type Resolver, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, PasswordInput, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { useAuth } from '@/features/auth/auth-provider';
import { useBranchOptions } from '@/features/branches/use-branch-options';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof createUserSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  user: User | null;
}

export function UserForm({ open, onOpenChange, user }: Props) {
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const branches = useBranchOptions();
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const isSelf = user?.id === me?.id;

  const form = useForm<FormInput, unknown, CreateUserInput>({
    // Editing validates with the partial schema: a blank password keeps the current one.
    resolver: zodResolver(user ? updateUserSchema : createUserSchema) as Resolver<
      FormInput,
      unknown,
      CreateUserInput
    >,
    values: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'SELLER',
      branchId: user?.branchId ?? '',
      docNumber: user?.docNumber ?? '',
      phone: user?.phone ?? '',
      password: '',
    },
  });
  const { errors } = form.formState;
  const role = useWatch({ control: form.control, name: 'role' });

  const done = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ['users'] });
    toast(message);
    onOpenChange(false);
  };

  const save = useMutation({
    mutationFn: (values: CreateUserInput) => {
      // The branch only matters for sellers.
      const body = { ...values, branchId: values.role === 'SELLER' ? values.branchId : null };
      return user
        ? api<User>(`/users/${user.id}`, { method: 'PATCH', json: body })
        : api<User>('/users', { method: 'POST', json: body });
    },
    onSuccess: (saved) =>
      done(user ? `Usuario guardado: ${saved.fullName}` : `Usuario creado: ${saved.fullName}`),
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const setStatus = useMutation({
    mutationFn: (active: boolean) =>
      api<User>(`/users/${user!.id}/status`, { method: 'PATCH', json: { active } }),
    onSuccess: (saved) => {
      setConfirmOff(false);
      return done(
        saved.active ? `Reactivaste a ${saved.fullName}` : `Desactivaste a ${saved.fullName}`,
      );
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open });
  const busy = save.isPending || setStatus.isPending;

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title={user ? `Editar a ${user.fullName}` : 'Nuevo usuario'}
      description={user ? user.email : 'El usuario ingresa con su email y la contraseña inicial.'}
      footer={
        <>
          {user && !isSelf ? (
            user.active ? (
              <Button
                variant="danger-line"
                className="mr-auto"
                onClick={() => setConfirmOff(true)}
                disabled={busy}
              >
                Desactivar
              </Button>
            ) : (
              <Button
                variant="line"
                className="mr-auto"
                needsConnection
                loading={setStatus.isPending}
                onClick={() => setStatus.mutate(true)}
                disabled={busy}
              >
                {setStatus.isPending ? 'Reactivando…' : 'Reactivar'}
              </Button>
            )
          ) : null}
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="user-form"
            needsConnection
            loading={save.isPending}
            disabled={busy}
          >
            {save.isPending ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="user-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        {user && !user.active ? (
          <Notice tone="warn" title="Usuario inactivo">
            No puede ingresar hasta que lo reactives.
          </Notice>
        ) : null}
        <Field label="Nombre y apellido" error={errors.fullName?.message}>
          {(p) => <Input autoComplete="off" {...p} {...form.register('fullName')} />}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(p) => <Input type="email" autoComplete="off" {...p} {...form.register('email')} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Rol"
            error={errors.role?.message}
            hint={isSelf ? 'No podés cambiar tu propio rol.' : undefined}
          >
            {(p) => (
              <Select disabled={isSelf} {...p} {...form.register('role')}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {role === 'SELLER' ? (
            <Field label="Sucursal" error={errors.branchId?.message}>
              {(p) => (
                <Select {...p} {...form.register('branchId')}>
                  <option value="">Elegí una sucursal</option>
                  {branches.data?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Documento" error={errors.docNumber?.message} hint="Sin puntos.">
            {(p) => <Input inputMode="numeric" {...p} {...form.register('docNumber')} />}
          </Field>
          <Field label="Teléfono" error={errors.phone?.message}>
            {(p) => <Input type="tel" {...p} {...form.register('phone')} />}
          </Field>
        </div>
        <Field
          label={user ? 'Contraseña nueva' : 'Contraseña inicial'}
          error={errors.password?.message}
          hint={
            user
              ? 'Dejala vacía para no cambiarla. Si la cambiás, se cierran sus sesiones.'
              : 'Al menos 8 caracteres. Compartila por un medio seguro.'
          }
        >
          {(p) => (
            <PasswordInput autoComplete="new-password" {...p} {...form.register('password')} />
          )}
        </Field>
      </form>

      {user ? (
        <ConfirmDialog
          needsConnection
          open={confirmOff}
          onOpenChange={setConfirmOff}
          title={`Desactivar a ${user.fullName}`}
          confirmLabel="Desactivar usuario"
          busyLabel="Desactivando…"
          busy={setStatus.isPending}
          onConfirm={() => setStatus.mutate(false)}
          error={
            setStatus.isError ? (
              <Notice tone="bad" title="No pudimos desactivarlo">
                {setStatus.error.message}
              </Notice>
            ) : null
          }
        >
          Se cierran sus sesiones abiertas y no va a poder ingresar. Podés reactivarlo cuando
          quieras; sus datos no se borran.
        </ConfirmDialog>
      ) : null}
    </SidePanel>
  );
}
