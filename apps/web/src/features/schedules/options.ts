import {
  type DriversList,
  type Line,
  type Paginated,
  ROUTE_DIRECTION_LABELS,
  type Schedule,
  type Vehicle,
  crossesMidnight,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/** Lines with their routes, for the route selects (few: one page is enough). */
export function useLineOptions() {
  return useQuery({
    queryKey: ['lines', 'options'],
    queryFn: () => api<Paginated<Line>>('/lines?limit=100'),
    select: (res) => res.data,
    staleTime: 60_000,
  });
}

/** Routes that can run trips: active and with at least two stops. */
export function routeOptions(lines: Line[] | undefined) {
  return (lines ?? [])
    .filter((l) => l.active)
    .map((l) => ({
      line: l,
      routes: l.routes.filter((r) => r.active && r.stopCount >= 2),
    }))
    .filter((g) => g.routes.length > 0);
}

export function routeLabel(r: { direction: keyof typeof ROUTE_DIRECTION_LABELS; name: string }) {
  return `${ROUTE_DIRECTION_LABELS[r.direction]}: ${r.name}`;
}

export function useVehicleOptions() {
  return useQuery({
    queryKey: ['vehicles', 'options'],
    queryFn: () => api<Paginated<Vehicle>>('/vehicles?limit=100'),
    select: (res) => res.data.filter((v) => v.status !== 'INACTIVE'),
    staleTime: 60_000,
  });
}

export function useDriverOptions() {
  return useQuery({
    queryKey: ['drivers', 'options'],
    queryFn: () => api<DriversList>('/drivers?active=true&limit=100'),
    select: (res) => res.data,
    staleTime: 60_000,
  });
}

/** Last departure, with `⁺¹` when the service runs past midnight. */
export function lastDepartureLabel(s: Pick<Schedule, 'firstDeparture' | 'lastDeparture'>) {
  return `${s.lastDeparture ?? ''}${crossesMidnight(s) ? '⁺¹' : ''}`;
}

/** `07:30`, or `07:00 a 01:00⁺¹` for a frequency schedule. */
export function describeTimes(s: Pick<Schedule, 'firstDeparture' | 'lastDeparture'>) {
  return s.lastDeparture ? `${s.firstDeparture} a ${lastDepartureLabel(s)}` : s.firstDeparture;
}

export function vehicleLabel(v: { plate: string; internalNumber: string | null }) {
  return v.internalNumber ? `Int. ${v.internalNumber} · ${v.plate}` : v.plate;
}
