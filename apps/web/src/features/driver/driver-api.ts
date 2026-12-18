'use client';

import {
  type BoardingStatus,
  type DriverTrip,
  type TripDetail,
  type TripPassenger,
  type TripPassengers,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

export const DRIVER_TRIPS_KEY = ['driver-trips'] as const;
export const passengersKey = (tripId: string) => ['trip-passengers', tripId] as const;

/** Trips assigned to the signed in driver, today and the next days. */
export function useDriverTrips(enabled = true) {
  return useQuery({
    queryKey: DRIVER_TRIPS_KEY,
    queryFn: () => api<DriverTrip[]>('/drivers/me/trips'),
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

export interface BoardingChange {
  code: string;
  status: BoardingStatus;
  stopOrder?: number;
}

/** PATCH /tickets/:code/boarding, refreshing the lists that show the passenger. */
export function useSetBoarding(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...body }: BoardingChange) =>
      api<TripPassenger>(`/tickets/${code}/boarding`, { method: 'PATCH', json: body }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: passengersKey(tripId) }),
        queryClient.invalidateQueries({ queryKey: DRIVER_TRIPS_KEY }),
      ]);
    },
  });
}
