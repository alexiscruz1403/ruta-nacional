'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type Company, type UpdateCompanyInput, updateCompanySchema } from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, InputAddon, Textarea } from '@/components/ui/field';
import { FileDrop } from '@/components/ui/file-drop';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { FormSkeleton } from '@/components/ui/skeletons';
import { ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { uploadFile } from '@/lib/upload';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof updateCompanySchema>;

function toForm(c: Company): FormInput {
  return {
    legalName: c.legalName,
    tradeName: c.tradeName,
    taxId: c.taxId,
    email: c.email ?? '',
    phone: c.phone ?? '',
    logoFileId: c.logoFileId,
    seatHoldMinutes: c.seatHoldMinutes,
    cancelMinHours: c.cancelMinHours,
    refundPercent: Number(c.refundPercent),
    cancelPolicy: c.cancelPolicy ?? '',
  };
}

function CompanyForm({ company }: { company: Company }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState(company.logoUrl);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, UpdateCompanyInput>({
    resolver: zodResolver(updateCompanySchema),
    defaultValues: toForm(company),
  });
  const { errors, isDirty } = form.formState;

  const save = useMutation({
    mutationFn: (values: UpdateCompanyInput) =>
      api<Company>('/company', { method: 'PUT', json: values }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['company'], saved);
      form.reset(toForm(saved));
      toast('Configuración guardada');
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onLogo = async (file: File) => {
    setUploadError(null);
    setProgress(0);
    try {
      const uploaded = await uploadFile(file, 'COMPANY_LOGO', setProgress);
      form.setValue('logoFileId', uploaded.id, { shouldDirty: true });
      setLogoUrl(uploaded.url ?? URL.createObjectURL(file));
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'No pudimos subir el logo.');
    } finally {
      setProgress(null);
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { panel: false });

  return (
    <form autoComplete="off" noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      {error ? (
        <Notice tone="bad" title="No pudimos guardar">
          {error}
        </Notice>
      ) : null}

      <Sheet className="p-5">
        <h2 className="h2 mb-5">Datos de la empresa</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Razón social" error={errors.legalName?.message}>
            {(p) => <Input autoComplete="off" {...p} {...form.register('legalName')} />}
          </Field>
          <Field label="Nombre de fantasía" error={errors.tradeName?.message}>
            {(p) => <Input {...p} {...form.register('tradeName')} />}
          </Field>
          <Field label="CUIT" error={errors.taxId?.message} hint="Ej. 30-71234567-8">
            {(p) => <Input inputMode="numeric" {...p} {...form.register('taxId')} />}
          </Field>
          <Field label="Email de contacto" error={errors.email?.message}>
            {(p) => <Input type="email" autoComplete="off" {...p} {...form.register('email')} />}
          </Field>
          <Field label="Teléfono" error={errors.phone?.message}>
            {(p) => <Input type="tel" autoComplete="off" {...p} {...form.register('phone')} />}
          </Field>
        </div>
      </Sheet>

      <Sheet className="p-5">
        <h2 className="h2 mb-1">Logo</h2>
        <p className="mb-5 text-[13px] text-ink-3">Aparece en los boletos y en los emails.</p>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-rule bg-paper-2">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- CDN URL or a local preview
              <img src={logoUrl} alt="Logo de la empresa" className="size-full object-contain" />
            ) : (
              <span className="px-2 text-center text-[13px] text-ink-3">Sin logo</span>
            )}
          </div>
          <div className="flex-1">
            <FileDrop
              accept={['image/png', 'image/jpeg', 'image/webp']}
              maxMb={5}
              formats="PNG, JPG o WebP"
              what="el logo"
              onFile={(f) => void onLogo(f)}
              disabled={progress !== null}
            />
            {progress !== null ? (
              <div className="mt-3" role="status">
                <div className="h-1.5 overflow-hidden rounded-full bg-paper-2">
                  <div
                    className="h-full bg-act transition-[width]"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-1 text-[13px] text-ink-3 tabular">Subiendo… {progress} %</p>
              </div>
            ) : null}
            {uploadError ? (
              <Notice tone="bad" title="No pudimos subir el logo" className="mt-3">
                {uploadError}
              </Notice>
            ) : null}
          </div>
        </div>
      </Sheet>

      <Sheet className="p-5">
        <h2 className="h2 mb-5">Reservas y cancelaciones</h2>
        <div className="grid gap-5 md:grid-cols-3">
          <Field
            label="Minutos de reserva"
            error={errors.seatHoldMinutes?.message}
            hint="Cuánto quedan bloqueados los asientos mientras se paga (3 a 30)."
          >
            {(p) => (
              <InputAddon
                addon="min"
                inputMode="numeric"
                {...p}
                {...form.register('seatHoldMinutes')}
              />
            )}
          </Field>
          <Field
            label="Cancelación hasta"
            error={errors.cancelMinHours?.message}
            hint="Horas antes de la salida."
          >
            {(p) => (
              <InputAddon
                addon="h"
                inputMode="numeric"
                {...p}
                {...form.register('cancelMinHours')}
              />
            )}
          </Field>
          <Field
            label="Reintegro"
            error={errors.refundPercent?.message}
            hint="Del valor del boleto."
          >
            {(p) => (
              <InputAddon
                addon="%"
                inputMode="decimal"
                {...p}
                {...form.register('refundPercent')}
              />
            )}
          </Field>
        </div>
        <Field
          label="Texto de la política de cancelación"
          error={errors.cancelPolicy?.message}
          hint="Lo ven los pasajeros antes de pagar."
          className="mt-5"
        >
          {(p) => <Textarea rows={4} {...p} {...form.register('cancelPolicy')} />}
        </Field>
      </Sheet>

      <div className="flex justify-end">
        <Button
          type="submit"
          needsConnection
          loading={save.isPending}
          disabled={!isDirty || progress !== null}
        >
          {save.isPending ? 'Guardando…' : 'Guardar la configuración'}
        </Button>
      </div>
    </form>
  );
}

export function CompanyPage() {
  const query = useQuery({ queryKey: ['company'], queryFn: () => api<Company>('/company') });
  return (
    <div className="max-w-[960px]">
      <PageHeader
        title="Configuración"
        description="Datos fiscales, logo y reglas de reserva y cancelación."
      />
      {query.isPending ? (
        <Sheet className="p-5">
          <FormSkeleton label="Cargando la configuración" fields={8} />
        </Sheet>
      ) : query.isError ? (
        <Sheet>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Sheet>
      ) : (
        <CompanyForm company={query.data} />
      )}
    </div>
  );
}
