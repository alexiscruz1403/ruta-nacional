'use client';

import { type DriverTrip, type TripDetail, type TripPassengers } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { LIVE_REFRESH_MS } from '@/lib/live';

export const DRIVER_TRIPS_KEY = ['driver-trips'] as const;
export const passengersKey = (tripId: string) => ['trip-passengers', tripId] as const;

/** Trips assigned to the signed in driver, today and the next days. */
export function useDriverTrips(enabled = true) {
  return useQuery({
    queryKey: DRIVER_TRIPS_KEY,
    queryFn: () => api<DriverTrip[]>('/drivers/me/trips'),
    refetchInterval: LIVE_REFRESH_MS,
    enabled,
  });
}

export function useTrip(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId],
    queryFn: () => api<TripDetail>(`/trips/${tripId}`),
  });
}

/** Passengers, stops with their counts and whether boarding is open. */
export function useTripPassengers(tripId: string) {
  return useQuery({
    queryKey: passengersKey(tripId),
    queryFn: () => api<TripPassengers>(`/trips/${tripId}/passengers`),
  });
}
