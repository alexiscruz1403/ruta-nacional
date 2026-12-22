'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateVehicleInput,
  type Paginated,
  type SeatLayoutSummary,
  VEHICLE_STATUSES,
  VEHICLE_STATUS_LABELS,
  type Vehicle,
  createVehicleSchema,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { type z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { FileDrop } from '@/components/ui/file-drop';
import { Notice } from '@/components/ui/notice';
import { SidePanel } from '@/components/ui/side-panel';
import { api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { uploadFile } from '@/lib/upload';
import { useUnsavedForm } from '@/features/unsaved/unsaved-changes';

type FormInput = z.input<typeof createVehicleSchema>;

interface Props {
  open: boolean;
  onOpenChange(open: boolean): void;
  vehicle: Vehicle | null;
}

/** Plans for the select (few: one page is enough). */
export function useLayoutOptions() {
  return useQuery({
    queryKey: ['seat-layouts', 'options'],
    queryFn: () => api<Paginated<SeatLayoutSummary>>('/seat-layouts?limit=100'),
    select: (res) => res.data,
    staleTime: 60_000,
  });
}

export function VehicleForm({ open, onOpenChange, vehicle }: Props) {
  const queryClient = useQueryClient();
  const layouts = useLayoutOptions();
  const [error, setError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState(vehicle?.photoUrl ?? null);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const form = useForm<FormInput, unknown, CreateVehicleInput>({
    resolver: zodResolver(createVehicleSchema),
    values: {
      plate: vehicle?.plate ?? '',
      internalNumber: vehicle?.internalNumber ?? '',
      brand: vehicle?.brand ?? '',
      model: vehicle?.model ?? '',
      year: vehicle?.year ?? new Date().getFullYear(),
      layoutId: vehicle?.layoutId ?? '',
      status: vehicle?.status ?? 'ACTIVE',
      photoFileId: vehicle?.photoFileId ?? null,
    },
  });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: (values: CreateVehicleInput) =>
      vehicle
        ? api<Vehicle>(`/vehicles/${vehicle.id}`, { method: 'PATCH', json: values })
        : api<Vehicle>('/vehicles', { method: 'POST', json: values }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      await queryClient.invalidateQueries({ queryKey: ['seat-layouts'] });
      toast(vehicle ? `Vehículo guardado: ${saved.plate}` : `Vehículo creado: ${saved.plate}`);
      onOpenChange(false);
    },
    onError: (e) => setError(applyApiErrors(e, form.setError) || null),
  });

  const onPhoto = async (file: File) => {
    setUploadError(null);
    setProgress(0);
    try {
      const uploaded = await uploadFile(file, 'VEHICLE_PHOTO', setProgress);
      form.setValue('photoFileId', uploaded.id, { shouldDirty: true });
      setPhotoUrl(uploaded.url ?? URL.createObjectURL(file));
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'No pudimos subir la foto.');
    } finally {
      setProgress(null);
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    save.mutate(values);
  });
  useUnsavedForm(form, save, { open });

  const noLayouts = layouts.isSuccess && layouts.data.length === 0;

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      busy={save.isPending || progress !== null}
      title={vehicle ? `Editar ${vehicle.plate}` : 'Nuevo vehículo'}
      description="La capacidad sale del plano de asientos."
      footer={
        <>
          <Button variant="line" onClick={() => onOpenChange(false)} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="vehicle-form"
            needsConnection
            loading={save.isPending}
            disabled={progress !== null || noLayouts}
          >
            {save.isPending ? 'Guardando…' : vehicle ? 'Guardar cambios' : 'Crear vehículo'}
          </Button>
        </>
      }
    >
      <form
        autoComplete="off"
        id="vehicle-form"
        noValidate
        onSubmit={onSubmit}
        className="flex flex-col gap-5"
      >
        {error ? (
          <Notice tone="bad" title="No pudimos guardar">
            {error}
          </Notice>
        ) : null}
        {noLayouts ? (
          <Notice tone="warn" title="Primero creá un plano">
            Cada vehículo necesita un plano de asientos para saber su capacidad.
          </Notice>
        ) : null}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Patente" error={errors.plate?.message} hint="Ej. AB123CD">
            {(p) => <Input {...p} autoCapitalize="characters" {...form.register('plate')} />}
          </Field>
          <Field label="Número interno" error={errors.internalNumber?.message} hint="Opcional">
            {(p) => <Input {...p} {...form.register('internalNumber')} />}
          </Field>
          <Field label="Marca" error={errors.brand?.message}>
            {(p) => <Input {...p} {...form.register('brand')} />}
          </Field>
          <Field label="Modelo" error={errors.model?.message}>
            {(p) => <Input {...p} {...form.register('model')} />}
          </Field>
          <Field label="Año" error={errors.year?.message}>
            {(p) => <Input {...p} type="number" inputMode="numeric" {...form.register('year')} />}
          </Field>
          <Field label="Estado" error={errors.status?.message}>
            {(p) => (
              <Select {...p} {...form.register('status')}>
                {VEHICLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {VEHICLE_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Plano de asientos" error={errors.layoutId?.message}>
          {(p) => (
            <Select {...p} {...form.register('layoutId')}>
              <option value="">Elegí un plano</option>
              {layouts.data?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.capacity} asientos)
                </option>
              ))}
            </Select>
          )}
        </Field>

        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold text-ink-2">Foto</p>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="grid h-24 w-32 shrink-0 place-items-center overflow-hidden rounded-lg border border-rule bg-paper-2">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- CDN URL or a local preview
                <img src={photoUrl} alt="Foto del vehículo" className="size-full object-cover" />
              ) : (
                <Bus aria-hidden className="size-8 text-ink-3" />
              )}
            </div>
            <div className="flex-1">
              <FileDrop
                accept={['image/png', 'image/jpeg', 'image/webp']}
                maxMb={5}
                formats="PNG, JPG o WebP"
                what="la foto"
                onFile={(f) => void onPhoto(f)}
                disabled={progress !== null}
              />
              {progress !== null ? (
                <div className="mt-3" role="status">
                  <div className="h-1.5 overflow-hidden rounded-full bg-paper-2">
                    <div
                      className="h-full bg-act transition-[width] duration-[var(--dur-2)]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[13px] text-ink-3 tabular">Subiendo… {progress} %</p>
                </div>
              ) : null}
              {uploadError ? (
                <p className="mt-2 text-[13px] text-bad" role="alert">
                  {uploadError}
                </p>
              ) : null}
              {photoUrl ? (
                <Button
                  variant="quiet"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    form.setValue('photoFileId', null, { shouldDirty: true });
                    setPhotoUrl(null);
                  }}
                >
                  Quitar la foto
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </form>
    </SidePanel>
  );
}
