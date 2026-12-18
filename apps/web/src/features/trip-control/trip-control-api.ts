'use client';

import {
  type CreateIncidentInput,
  type Incident,
  type IncidentList,
  type IncidentFilter,
  RT,
  type TripControlResult,
  type TripTimeline,
} from '@boleteria/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, toQuery } from '@/lib/api-client';
import { useTripRoom } from '@/lib/realtime';

export const timelineKey = (tripId: string) => ['trip-timeline', tripId] as const;
export const tripIncidentsKey = (tripId: string) => ['trip-incidents', tripId] as const;
export const INCIDENTS_KEY = ['incidents'] as const;

/** Everything that shows the state of a trip, refreshed after a change or a live event. */
export function invalidateTrip(queryClient: QueryClient, tripId: string) {
  return Promise.all(
    [['trips', tripId], timelineKey(tripId), ['trip-passengers', tripId], ['driver-trips']].map(
      (queryKey) => queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

export function useTimeline(tripId: string) {
  return useQuery({
    queryKey: timelineKey(tripId),
    queryFn: () => api<TripTimeline>(`/trips/${tripId}/timeline`),
  });
}

export type ControlAction =
  | { kind: 'start' }
  | { kind: 'arrive'; routeStopId: string }
  | { kind: 'depart'; routeStopId: string }
  | { kind: 'finish' };

/** Start, "Llegué a", "Salir de" and finish. */
export function useTripControl(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: ControlAction) =>
      api<TripControlResult>(
        action.kind === 'arrive' || action.kind === 'depart'
          ? `/trips/${tripId}/stops/${action.routeStopId}/${action.kind}`
          : `/trips/${tripId}/${action.kind}`,
        { method: 'POST' },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(timelineKey(tripId), result.timeline);
    },
    // Also on error: a 409 means another device moved the trip, so show the current state.
    onSettled: () => invalidateTrip(queryClient, tripId),
  });
}

export function useTripIncidents(tripId: string) {
  return useQuery({
    queryKey: tripIncidentsKey(tripId),
    queryFn: () => api<Incident[]>(`/trips/${tripId}/incidents`),
  });
}

export function useReportIncident(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateIncidentInput) =>
      api<Incident>(`/trips/${tripId}/incidents`, { method: 'POST', json: input }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tripIncidentsKey(tripId) }),
        queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY }),
      ]),
  });
}

export function useIncidents(
  params: { status?: IncidentFilter; page?: number; limit?: number },
  options: { refetchInterval?: number } = {},
) {
  return useQuery({
    queryKey: [...INCIDENTS_KEY, params],
    queryFn: () => api<IncidentList>(`/incidents${toQuery(params)}`),
    refetchInterval: options.refetchInterval,
  });
}

export function useResolveIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<Incident>(`/incidents/${id}/resolve`, { method: 'PATCH' }),
    onSuccess: (incident) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: tripIncidentsKey(incident.trip.id) }),
      ]),
  });
}

/** Keeps the status, timeline, passengers and incidents of a trip live (staff room). */
export function useLiveTrip(tripId: string | null | undefined) {
  const queryClient = useQueryClient();
  useTripRoom(tripId, (event) => {
    if (!tripId) return;
    if (event === RT.incidentCreated) {
      void queryClient.invalidateQueries({ queryKey: tripIncidentsKey(tripId) });
      void queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY });
    } else if (event === RT.tripStatus || event === RT.passengerBoarded) {
      void invalidateTrip(queryClient, tripId);
    } else {
      void queryClient.invalidateQueries({ queryKey: ['trip-seats', tripId] });
    }
  });
}

/** Keeps the seat map of a trip live: other buyers' holds and sales show without reloading. */
export function useLiveSeats(tripId: string | null | undefined) {
  const queryClient = useQueryClient();
  useTripRoom(tripId, (event) => {
    if (event === RT.seatHeld || event === RT.seatSold || event === RT.seatReleased) {
      void queryClient.invalidateQueries({ queryKey: ['trip-seats', tripId] });
    }
  });
}
