'use client';

import { INCIDENT_TYPE_LABELS, type Incident } from '@boleteria/shared';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { StatusTag } from '@/components/ui/status-tag';
import { ApiRequestError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useResolveIncident } from './trip-control-api';

export function IncidentStatusTag({ incident }: { incident: Pick<Incident, 'resolvedAt'> }) {
  return incident.resolvedAt ? (
    <StatusTag tone="ok" icon={CircleCheck}>
      Resuelta
    </StatusTag>
  ) : (
    <StatusTag tone="warn" icon={TriangleAlert}>
      Abierta
    </StatusTag>
  );
}

/** One line under the title: type, stop and delay. */
export function incidentFacts(i: Incident): string {
  return [
    INCIDENT_TYPE_LABELS[i.type],
    i.stop ? `en ${i.stop.name}` : 'en ruta',
    i.delayMinutes ? `${i.delayMinutes} min de demora` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

export function ResolveButton({ incident }: { incident: Incident }) {
  const resolve = useResolveIncident();
  if (incident.resolvedAt) return null;
  return (
    <Button
      variant="line"
      size="sm"
      needsConnection
      loading={resolve.isPending}
      onClick={(e) => {
        e.stopPropagation();
        resolve.mutate(incident.id, {
          onSuccess: () => toast('Incidencia resuelta'),
          onError: (error) =>
            toast.error('No pudimos resolverla', {
              description: error instanceof ApiRequestError ? error.message : undefined,
            }),
        });
      }}
    >
      {resolve.isPending ? 'Resolviendo' : 'Resolver'}
    </Button>
  );
}

/** Full incident: description, who and when, photos and the resolution. */
export function IncidentBody({ incident }: { incident: Incident }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="whitespace-pre-line">{incident.description}</p>
      <p className="text-[13px] text-ink-3">
        Reportó {incident.reportedBy.fullName} el {formatDateTime(incident.createdAt)}
        {incident.resolvedAt && incident.resolvedBy
          ? `. Resolvió ${incident.resolvedBy.fullName} el ${formatDateTime(incident.resolvedAt)}`
          : null}
        .
      </p>
      {incident.photos.length ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {incident.photos.map((p, n) =>
            p.url ? (
              <li key={p.fileId}>
                <a href={p.url} target="_blank" rel="noreferrer" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short lived presigned URL */}
                  <img
                    src={p.url}
                    alt={`Foto ${n + 1} de la incidencia`}
                    className="aspect-[4/3] w-full rounded-md border border-rule object-cover"
                  />
                </a>
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
    </div>
  );
}
