'use client';

import {
  type BoardingStatus,
  type ControlKind,
  type CreateIncidentInput,
  type Incident,
  type TripControlResult,
  type TripDetail,
  type TripPassenger,
  type TripPassengers,
  type TripTimeline,
  simulateBoarding,
  simulateControl,
  simulateNoShow,
} from '@boleteria/shared';
import { onlineManager, useMutation, useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw, X } from 'lucide-react';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/auth-provider';
import {
  INCIDENTS_KEY,
  invalidateTrip,
  timelineKey,
  tripIncidentsKey,
} from '@/features/trip-control/trip-control-api';
import { ApiRequestError, api } from '@/lib/api-client';
import { plural } from '@/lib/format';
import { persistDriverQueries } from '@/lib/offline/driver-cache';
import { useOnline } from '@/lib/offline/online';
import { offlineStore } from '@/lib/offline/storage';
import { uploadFile } from '@/lib/upload';
import { DRIVER_TRIPS_KEY, passengersKey } from './driver-api';
import { OfflineQueue, type QueuedAction, type QueuedPhoto } from './offline-queue';

const queueStorage = {
  load: async () => (await offlineStore('queue').get<QueuedAction[]>('actions')) ?? [],
  save: (actions: QueuedAction[]) => offlineStore('queue').set('actions', actions),
};

/** No answer from the API: the action goes to the queue instead of failing. */
const unreachable = (e: unknown) => e instanceof ApiRequestError && e.status === 0;

const noData = () =>
  new ApiRequestError(0, {
    statusCode: 0,
    error: 'Network Error',
    message: 'Sin conexión y sin datos guardados de este viaje. Probá cuando vuelva la señal.',
  });

// ─── Sending ──────────────────────────────────────────────────────────────────

function controlPath(tripId: string, action: ControlKind): string {
  return action.kind === 'arrive' || action.kind === 'depart'
    ? `/trips/${tripId}/stops/${action.routeStopId}/${action.kind}`
    : `/trips/${tripId}/${action.kind}`;
}

const asFile = (p: QueuedPhoto) => new File([p.blob], p.name, { type: p.type });

/** Replays one queued action with the time it happened. */
async function send(action: QueuedAction, queue: OfflineQueue): Promise<void> {
  const { payload, occurredAt, tripId } = action;
  if (payload.type === 'control') {
    await api(controlPath(tripId, payload.action), { method: 'POST', json: { occurredAt } });
  } else if (payload.type === 'boarding') {
    const { code, status, stopOrder } = payload;
    await api(`/tickets/${code}/boarding`, {
      method: 'PATCH',
      json: { status, stopOrder, occurredAt },
    });
  } else {
    // Photos first; once uploaded they leave the queue, so a retry does not upload them twice.
    let { input, photos } = payload;
    while (photos.length) {
      const [photo, ...rest] = photos as [QueuedPhoto, ...QueuedPhoto[]];
      const uploaded = await uploadFile(asFile(photo), 'INCIDENT_PHOTO', () => undefined);
      input = { ...input, fileIds: [...input.fileIds, uploaded.id] };
      photos = rest;
      await queue.update({ ...action, payload: { type: 'incident', input, photos } });
    }
    await api<Incident>(`/trips/${tripId}/incidents`, {
      method: 'POST',
      json: { ...input, occurredAt },
    });
  }
}

// ─── Context ──────────────────────────────────────────────────────────────────

interface OfflineContextValue {
  online: boolean;
  /** Pending actions of the driver signed in (conflicts not included). */
  pending: QueuedAction[];
  conflicts: QueuedAction[];
  syncing: boolean;
  enqueue(
    action: Omit<QueuedAction, 'id' | 'userId' | 'attempts' | 'retryAt' | 'conflict'>,
  ): Promise<void>;
  dismiss(id: string): Promise<void>;
  sync(): void;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function useOffline(): OfflineContextValue {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside <OfflineProvider>');
  return ctx;
}

/**
 * The driver app without signal (SPEC §7, Etapa 9): keeps its data in IndexedDB, queues the
 * actions and sends them in order when the connection is back.
 */
export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const online = useOnline();
  const [actions, setActions] = useState<QueuedAction[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [queue] = useState(() => {
    // React Query only learns about the connection from events: opened without signal, its
    // queries would fail instead of pausing on the saved copy.
    onlineManager.setOnline(navigator.onLine);
    return new OfflineQueue(queueStorage, setActions);
  });

  useEffect(() => {
    void queue.list().then(setActions);
  }, [queue]);

  useEffect(() => {
    if (!userId) return;
    return persistDriverQueries(queryClient, userId);
  }, [queryClient, userId]);

  const sync = useCallback(() => {
    if (!userId || !navigator.onLine) return;
    setSyncing(true);
    void queue
      .flush(userId, send)
      .then(async (result) => {
        const trips = new Set([...result.sent, ...result.conflicts].map((a) => a.tripId));
        await Promise.all([...trips].map((id) => invalidateTrip(queryClient, id)));
        if (result.sent.some((a) => a.payload.type === 'incident')) {
          await queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY });
          for (const id of trips) {
            await queryClient.invalidateQueries({ queryKey: tripIncidentsKey(id) });
          }
        }
        if (result.sent.length && !result.waiting) {
          toast('Acciones enviadas', {
            description: `Se sincronizaron ${plural(result.sent.length, 'acción', 'acciones')}.`,
          });
        }
        if (result.conflicts.length) {
          toast.error('Algunas acciones no se pudieron aplicar', {
            description: 'Revisalas en la franja de arriba.',
          });
        }
      })
      .finally(() => setSyncing(false));
  }, [queue, queryClient, userId]);

  const mine = useMemo(() => actions.filter((a) => a.userId === userId), [actions, userId]);
  const pending = useMemo(() => mine.filter((a) => a.conflict === null), [mine]);
  const conflicts = useMemo(() => mine.filter((a) => a.conflict !== null), [mine]);

  // Back online, or something new to send while online.
  useEffect(() => {
    if (!online || !pending.length) return;
    // Deferred: several actions done in a row go out in one run.
    const t = setTimeout(sync, 300);
    return () => clearTimeout(t);
  }, [online, pending.length, sync]);

  // After a server error, try again once the backoff is over.
  const retryAt = pending[0]?.retryAt;
  useEffect(() => {
    if (!online || !retryAt) return;
    const t = setTimeout(sync, Math.max(+new Date(retryAt) - Date.now(), 0) + 50);
    return () => clearTimeout(t);
  }, [online, retryAt, sync]);

  const enqueue = useCallback<OfflineContextValue['enqueue']>(
    async (action) => {
      if (!userId) return;
      await queue.add({ ...action, userId });
    },
    [queue, userId],
  );
  const dismiss = useCallback((id: string) => queue.dismiss(id), [queue]);

  const value = useMemo(
    () => ({ online, pending, conflicts, syncing, enqueue, dismiss, sync }),
    [online, pending, conflicts, syncing, enqueue, dismiss, sync],
  );
  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

/**
 * Strip under the header (docs/DESIGN.md §8): "Sin conexión. N acciones en cola", the sending
 * state, and the actions the API refused.
 */
export function OfflineStrip() {
  const { online, pending, conflicts, syncing, dismiss, sync } = useOffline();
  if (online && !pending.length && !conflicts.length) return null;
  const queued = pending.length ? `${plural(pending.length, 'acción', 'acciones')} en cola` : '';

  return (
    <div className="-mx-2 flex flex-col gap-2 border-t border-warn bg-warn-t px-4 py-2 text-[15px] text-ink">
      {!online || pending.length ? (
        <p role="status" className="flex items-center gap-2 font-semibold">
          {online ? (
            <RefreshCw aria-hidden className={syncing ? 'size-4 animate-spin' : 'size-4'} />
          ) : (
            <CloudOff aria-hidden className="size-4" />
          )}
          <span className="flex-1">
            {online
              ? `Enviando ${queued}`
              : `Sin conexión.${queued ? ` ${queued[0]!.toUpperCase()}${queued.slice(1)}.` : ' Lo que hagas se guarda y se envía solo.'}`}
          </span>
          {online && !syncing ? (
            <button type="button" onClick={sync} className="font-semibold text-act underline">
              Reintentar
            </button>
          ) : null}
        </p>
      ) : null}
      {conflicts.length ? (
        <ul aria-label="Acciones que no se aplicaron" className="flex flex-col gap-1">
          {conflicts.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <span className="flex-1">
                <b>{c.label}</b>: {c.conflict}
              </span>
              <button
                type="button"
                aria-label={`Descartar: ${c.label}`}
                onClick={() => void dismiss(c.id)}
                className="grid size-8 shrink-0 place-items-center rounded-sm hover:bg-paper-2"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ─── Actions that work without signal ─────────────────────────────────────────

export type QueuedResult<T> = T & { queued: boolean };

function controlLabel(action: ControlKind, timeline: TripTimeline): string {
  const name = (routeStopId: string) =>
    timeline.stops.find((s) => s.routeStopId === routeStopId)?.name ?? '';
  if (action.kind === 'start') return 'Inicio del viaje';
  if (action.kind === 'finish') return 'Fin del viaje';
  return action.kind === 'arrive'
    ? `Llegada a ${name(action.routeStopId)}`
    : `Salida de ${name(action.routeStopId)}`;
}

/** Start, "Llegué a", "Salir de" and finish; without signal, simulated and queued. */
export function useDriverControl(tripId: string) {
  const queryClient = useQueryClient();
  const { enqueue } = useOffline();
  return useMutation({
    networkMode: 'always',
    mutationFn: async (action: ControlKind): Promise<QueuedResult<TripControlResult>> => {
      if (navigator.onLine) {
        try {
          const result = await api<TripControlResult>(controlPath(tripId, action), {
            method: 'POST',
          });
          return { ...result, queued: false };
        } catch (e) {
          if (!unreachable(e)) throw e;
        }
      }
      const timeline = queryClient.getQueryData<TripTimeline>(timelineKey(tripId));
      if (!timeline) throw noData();
      const at = new Date();
      const next = simulateControl(timeline, action, at);
      queryClient.setQueryData(timelineKey(tripId), next);
      queryClient.setQueryData<TripDetail>(['trips', tripId], (old) =>
        old ? { ...old, status: next.status } : old,
      );
      // Leaving a stop (or finishing) turns who did not get on there into "No se presentó".
      const noShowAt =
        action.kind === 'start'
          ? timeline.stops[0]?.stopOrder
          : action.kind === 'depart'
            ? timeline.stops.find((s) => s.routeStopId === action.routeStopId)?.stopOrder
            : action.kind === 'finish'
              ? null
              : undefined;
      let noShow = 0;
      queryClient.setQueryData<TripPassengers>(passengersKey(tripId), (old) => {
        if (!old) return old;
        const after = noShowAt === undefined ? old : simulateNoShow(old, noShowAt);
        noShow = after.counts.noShow - old.counts.noShow;
        return { ...after, status: next.status, currentStopOrder: next.currentStopOrder };
      });
      await enqueue({
        tripId,
        occurredAt: at.toISOString(),
        label: controlLabel(action, timeline),
        payload: { type: 'control', action },
      });
      return { timeline: next, noShow, queued: true };
    },
    onSuccess: (result) => {
      if (!result.queued) queryClient.setQueryData(timelineKey(tripId), result.timeline);
    },
    // Also on error: a 409 means another device moved the trip, so show the current state.
    onSettled: (result) => {
      if (!result?.queued) void invalidateTrip(queryClient, tripId);
    },
  });
}

export interface BoardingChange {
  code: string;
  status: BoardingStatus;
  stopOrder?: number;
}

/** PATCH /tickets/:code/boarding; without signal, applied to the list and queued. */
export function useSetBoarding(tripId: string) {
  const queryClient = useQueryClient();
  const { enqueue } = useOffline();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({
      code,
      ...body
    }: BoardingChange): Promise<QueuedResult<{ passenger: TripPassenger | null }>> => {
      if (navigator.onLine) {
        try {
          const passenger = await api<TripPassenger>(`/tickets/${code}/boarding`, {
            method: 'PATCH',
            json: body,
          });
          return { passenger, queued: false };
        } catch (e) {
          if (!unreachable(e)) throw e;
        }
      }
      const list = queryClient.getQueryData<TripPassengers>(passengersKey(tripId));
      if (!list) throw noData();
      const at = new Date();
      const after = simulateBoarding(list, { code, ...body }, at);
      queryClient.setQueryData(passengersKey(tripId), after);
      const passenger = after.passengers.find((p) => p.code === code) ?? null;
      await enqueue({
        tripId,
        occurredAt: at.toISOString(),
        label: `Asiento ${passenger?.seatNumber ?? code}`,
        payload: { type: 'boarding', code, ...body },
      });
      return { passenger, queued: true };
    },
    onSuccess: async (result) => {
      if (result.queued) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: passengersKey(tripId) }),
        queryClient.invalidateQueries({ queryKey: DRIVER_TRIPS_KEY }),
      ]);
    },
  });
}

/** POST /trips/:id/incidents; without signal, queued with the photos not uploaded yet. */
export function useDriverIncident(tripId: string) {
  const queryClient = useQueryClient();
  const { enqueue } = useOffline();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({
      input,
      files,
    }: {
      input: CreateIncidentInput;
      /** Photos taken without signal. */
      files: File[];
    }): Promise<{ queued: boolean }> => {
      if (navigator.onLine && !files.length) {
        try {
          await api<Incident>(`/trips/${tripId}/incidents`, { method: 'POST', json: input });
          return { queued: false };
        } catch (e) {
          if (!unreachable(e)) throw e;
        }
      }
      await enqueue({
        tripId,
        occurredAt: new Date().toISOString(),
        label: 'Incidencia',
        payload: {
          type: 'incident',
          input,
          photos: files.map((f) => ({ name: f.name, type: f.type, blob: f })),
        },
      });
      return { queued: true };
    },
    onSuccess: (result) => {
      if (result.queued) return;
      void queryClient.invalidateQueries({ queryKey: tripIncidentsKey(tripId) });
      void queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY });
    },
  });
}
