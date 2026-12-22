'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  type CreateIncidentForm,
  type CreateIncidentInput,
  INCIDENT_TYPES,
  INCIDENT_TYPE_LABELS,
  type IncidentType,
  MAX_INCIDENT_PHOTOS,
  MAX_UPLOAD_MB,
  createIncidentSchema,
} from '@boleteria/shared';
import {
  Camera,
  CarFront,
  CircleAlert,
  Clock,
  Construction,
  Ellipsis,
  type LucideIcon,
  Siren,
  User,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, InputAddon, Select, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { ErrorState } from '@/components/ui/states';
import { useTimeline } from '@/features/trip-control/trip-control-api';
import { ApiRequestError } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { formatTime } from '@/lib/format';
import { uploadFile } from '@/lib/upload';
import { cn } from '@/lib/utils';
import { useUnsavedChanges } from '@/features/unsaved/unsaved-changes';
import { useTrip } from './driver-api';
import { DriverHeader } from './driver-header';
import { useDriverIncident } from './offline-provider';

const TYPE_ICONS: Record<IncidentType, LucideIcon> = {
  DELAY: Clock,
  MECHANICAL: CarFront,
  ACCIDENT: Siren,
  ROAD: Construction,
  PASSENGER: User,
  OTHER: Ellipsis,
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface Photo {
  key: string;
  name: string;
  preview: string;
  progress: number;
  fileId: string | null;
  error: string | null;
  /** Taken without signal: uploaded with the incident when the connection is back. */
  file: File | null;
}

/** `/driver/viajes/[id]/incidencia` (docs/DESIGN.md §6.3, Incidencia). */
export function IncidentPage({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId);
  const timeline = useTimeline(tripId);
  const title = trip.data
    ? `${trip.data.lineCode} de las ${formatTime(trip.data.departureAt)}`
    : 'Viaje';

  return (
    <>
      <DriverHeader title="Reportar incidencia" sub={title} back={`/driver/viajes/${tripId}`} />
      <main id="contenido" tabIndex={-1} className="flex flex-col gap-4 px-4 py-5">
        {timeline.error ? (
          <Sheet>
            <ErrorState error={timeline.error} onRetry={() => void timeline.refetch()} />
          </Sheet>
        ) : !timeline.data ? (
          <div aria-busy="true" aria-label="Cargando" className="skeleton h-96 rounded-xl" />
        ) : (
          <IncidentForm
            tripId={tripId}
            stops={timeline.data.stops.map((s) => ({ id: s.routeStopId, name: s.name }))}
            currentStop={
              timeline.data.stops.find((s) => s.stopOrder === timeline.data.currentStopOrder)
                ?.routeStopId ?? ''
            }
          />
        )}
      </main>
    </>
  );
}

function IncidentForm({
  tripId,
  stops,
  currentStop,
}: {
  tripId: string;
  stops: { id: string; name: string }[];
  currentStop: string;
}) {
  const router = useRouter();
  const report = useDriverIncident(tripId);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const form = useForm<CreateIncidentForm, unknown, CreateIncidentInput>({
    resolver: zodResolver(createIncidentSchema),
    defaultValues: {
      type: undefined,
      description: '',
      delayMinutes: '',
      routeStopId: currentStop,
      fileIds: [],
    },
  });
  const errors = form.formState.errors;
  const uploading = photos.some((p) => !p.fileId && !p.error && !p.file);

  // No save: that would send the report.
  useUnsavedChanges({
    dirty: (form.formState.isDirty || photos.length > 0) && !report.isSuccess,
  });

  const update = (key: string, change: Partial<Photo>) =>
    setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p)));

  const addPhoto = async (file: File | undefined) => {
    if (!file) return;
    const key = `${Date.now()}-${Math.random()}`;
    const photo: Photo = {
      key,
      name: file.name,
      preview: URL.createObjectURL(file),
      progress: 0,
      fileId: null,
      error: null,
      file: null,
    };
    if (!IMAGE_TYPES.includes(file.type))
      photo.error = 'Formato no permitido. Usá JPG, PNG o WebP.';
    else if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      photo.error = `La foto supera los ${MAX_UPLOAD_MB} MB.`;
    }
    if (!photo.error && !navigator.onLine) photo.file = file;
    setPhotos((list) => [...list, photo]);
    if (photo.error || photo.file) return;
    try {
      const uploaded = await uploadFile(file, 'INCIDENT_PHOTO', (progress) =>
        update(key, { progress }),
      );
      update(key, { fileId: uploaded.id, progress: 100 });
    } catch (e) {
      // The signal dropped while uploading: it goes with the incident later.
      if (!navigator.onLine || (e instanceof ApiRequestError && e.status === 0)) {
        update(key, { file, progress: 0 });
      } else {
        update(key, { error: e instanceof Error ? e.message : 'No pudimos subir la foto.' });
      }
    }
  };

  const removePhoto = (key: string) =>
    setPhotos((list) => {
      const gone = list.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return list.filter((p) => p.key !== key);
    });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    const fileIds = photos.flatMap((p) => (p.fileId ? [p.fileId] : []));
    const files = photos.flatMap((p) => (p.file && !p.fileId ? [p.file] : []));
    report.mutate(
      { input: { ...values, fileIds }, files },
      {
        onSuccess: ({ queued }) => {
          toast(queued ? 'Incidencia guardada' : 'Incidencia reportada', {
            description: queued
              ? 'Se envía con las fotos cuando vuelva la señal.'
              : 'La ven en la oficina al instante.',
          });
          router.push(`/driver/viajes/${tripId}`);
        },
        onError: (e) => setError(applyApiErrors(e, form.setError) || null),
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-semibold text-ink-2">Tipo</legend>
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-2 gap-2">
              {INCIDENT_TYPES.map((type) => {
                const Icon = TYPE_ICONS[type];
                const checked = field.value === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => field.onChange(type)}
                    className={cn(
                      'flex min-h-[64px] items-center gap-3 rounded-lg border-2 bg-paper px-3 text-left font-semibold transition-colors duration-[var(--dur-1)]',
                      checked
                        ? 'border-act bg-act-tint text-act'
                        : 'border-rule hover:border-ink-3',
                    )}
                  >
                    <Icon aria-hidden className="size-6 shrink-0" />
                    {INCIDENT_TYPE_LABELS[type]}
                  </button>
                );
              })}
            </div>
          )}
        />
        {errors.type ? (
          <p className="flex items-center gap-1.5 text-[13px] text-bad">
            <CircleAlert aria-hidden className="size-[15px] shrink-0" />
            Elegí el tipo.
          </p>
        ) : null}
      </fieldset>

      <Field label="Qué pasó" error={errors.description?.message}>
        {(props) => (
          <Textarea
            {...props}
            rows={4}
            placeholder="Por ejemplo: pinchadura en la rueda trasera, esperamos al auxilio."
            {...form.register('description')}
          />
        )}
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Demora (opcional)" error={errors.delayMinutes?.message}>
          {(props) => (
            <InputAddon
              {...props}
              addon="min"
              inputMode="numeric"
              {...form.register('delayMinutes')}
            />
          )}
        </Field>
        <Field label="Parada" error={errors.routeStopId?.message}>
          {(props) => (
            <Select {...props} {...form.register('routeStopId')}>
              <option value="">En ruta</option>
              {stops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-ink-2">Fotos (opcional)</span>
        {photos.length ? (
          <ul className="grid grid-cols-2 gap-2">
            {photos.map((p) => (
              <li
                key={p.key}
                className="relative overflow-hidden rounded-lg border border-rule bg-paper"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview (blob URL) */}
                <img
                  src={p.preview}
                  alt={`Foto ${p.name}`}
                  className="aspect-[4/3] w-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Quitar ${p.name}`}
                  onClick={() => removePhoto(p.key)}
                  className="absolute top-1 right-1 grid size-10 place-items-center rounded-full bg-shell/80 text-on-shell"
                >
                  <X aria-hidden className="size-5" />
                </button>
                <p
                  className={cn(
                    'px-2 py-1 text-[13px]',
                    p.error ? 'text-bad' : p.fileId ? 'text-ok' : 'text-ink-3',
                  )}
                >
                  {p.error ??
                    (p.fileId
                      ? 'Subida'
                      : p.file
                        ? 'Se sube con la señal'
                        : `Subiendo ${p.progress} %`)}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {photos.length < MAX_INCIDENT_PHOTOS ? (
          <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-md border border-rule-2 bg-paper font-semibold hover:border-ink-3 focus-within:outline-2 focus-within:outline-act">
            <Camera aria-hidden className="size-5" />
            Sacar o elegir una foto
            <input
              type="file"
              accept={IMAGE_TYPES.join(',')}
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                void addPhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        ) : null}
        <p className="text-[13px] text-ink-3">
          Hasta {MAX_INCIDENT_PHOTOS} fotos JPG, PNG o WebP de {MAX_UPLOAD_MB} MB.
        </p>
      </div>

      {error ? (
        <Notice tone="bad" title="No se pudo reportar">
          {error}
        </Notice>
      ) : null}

      <Button type="submit" size="xxl" loading={report.isPending} disabled={uploading}>
        {report.isPending ? 'Enviando' : uploading ? 'Esperando las fotos' : 'Reportar incidencia'}
      </Button>
    </form>
  );
}
