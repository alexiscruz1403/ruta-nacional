import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type SearchDay,
  type SearchResult,
  type SearchTripsQuery,
  type SeatType,
  type SeatsQuery,
  type ServiceKind,
  type StopRef,
  type TripOption,
  type TripSeats,
  addDays,
  dateInBuenosAires,
  segmentPrice,
  serviceOf,
  zonedToUtc,
} from '@boleteria/shared';
import { CacheService } from '../../common/cache/cache.service';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { fromDbDate, toDbDate } from '../trips/trip-rules';
import { activeTicketFilter, takenSeats } from './availability';
import { toSegmentStops } from './segment';

/** Days shown in the date bar of the results (docs/DESIGN.md §5.5). */
const DATE_BAR_DAYS = 6;

const TRIP_NOT_FOUND = 'Este viaje no está a la venta.';

interface SearchRow {
  trip_id: string;
  route_id: string;
  layout_id: string;
  line_code: string;
  line_name: string;
  route_name: string;
  from_order: number;
  to_order: number;
  seg_departure: Date;
  seg_arrival: Date;
  price: Prisma.Decimal;
  capacity: number;
  free_seats: number;
}

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    // Only names and layouts: prices and free seats always come from the database.
    private readonly cache: CacheService,
  ) {}

  /**
   * Trips of routes that go through the origin before the destination (SPEC §7). The day is the
   * departure from the boarding stop in Argentina, so a trip that left the day before and
   * reaches the stop after midnight counts for the new day.
   */
  async search(q: SearchTripsQuery): Promise<SearchResult> {
    const [origin, destination] = await Promise.all([
      this.stopRef(q.origin),
      this.stopRef(q.destination),
    ]);
    const today = dateInBuenosAires();
    const first = q.date < today ? q.date : maxDay(today, addDays(q.date, -2));
    const rows = await this.segments(q.origin, q.destination, first, DATE_BAR_DAYS);

    const dayOf = (r: SearchRow) => dateInBuenosAires(r.seg_departure);
    const days: SearchDay[] = Array.from({ length: DATE_BAR_DAYS }, (_, i) => {
      const date = addDays(first, i);
      const prices = rows
        .filter((r) => dayOf(r) === date && r.free_seats >= q.passengers)
        .map((r) => Number(r.price));
      return { date, fromPrice: prices.length ? Math.min(...prices).toFixed(2) : null };
    });

    const ofDay = rows.filter((r) => dayOf(r) === q.date);
    const [stripStops, services] = await Promise.all([
      this.routeStops([...new Set(ofDay.map((r) => r.route_id))]),
      this.services([...new Set(ofDay.map((r) => r.layout_id))]),
    ]);
    const trips: TripOption[] = ofDay.map((r) => ({
      tripId: r.trip_id,
      lineCode: r.line_code,
      lineName: r.line_name,
      routeName: r.route_name,
      service: services.get(r.layout_id) ?? 'SEMI_CAMA',
      departureAt: r.seg_departure.toISOString(),
      arrivalAt: r.seg_arrival.toISOString(),
      durationMinutes: Math.round((+r.seg_arrival - +r.seg_departure) / 60_000),
      fromOrder: r.from_order,
      toOrder: r.to_order,
      price: r.price.toFixed(2),
      freeSeats: Math.max(0, r.free_seats),
      capacity: r.capacity,
      stops: stripStops.get(r.route_id) ?? [],
    }));
    return { origin, destination, date: q.date, passengers: q.passengers, trips, days };
  }

  /** Layout of the trip's vehicle with the state of each seat for the segment (SPEC §7). */
  async seats(tripId: string, q: SeatsQuery): Promise<TripSeats> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      include: {
        route: {
          include: {
            line: true,
            stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
          },
        },
        vehicle: {
          include: {
            layout: {
              include: {
                decks: { orderBy: { deck: 'asc' } },
                seats: { orderBy: { seatNumber: 'asc' } },
              },
            },
          },
        },
      },
    });
    if (!trip || trip.status !== 'SCHEDULED' || !trip.vehicle) {
      throw new NotFoundException(TRIP_NOT_FOUND);
    }
    const stops = trip.route.stops;
    const from = stops.find((s) => s.stopOrder === q.from);
    const to = stops.find((s) => s.stopOrder === q.to);
    if (!from || !to) throw new NotFoundException('El tramo no es parte de este recorrido.');

    const taken = await takenSeats(this.prisma, trip.id, q.from, q.to);
    const layout = trip.vehicle.layout;
    return {
      tripId: trip.id,
      lineCode: trip.route.line.code,
      lineName: trip.route.line.name,
      routeName: trip.route.name,
      service: serviceOf(layout.seats.map((s) => s.seatType as SeatType)),
      internalNumber: trip.vehicle.internalNumber,
      serviceDate: fromDbDate(trip.serviceDate),
      departureAt: trip.departureAt.toISOString(),
      from: q.from,
      to: q.to,
      price: segmentPrice(from.fareFromStart.toFixed(2), to.fareFromStart.toFixed(2)),
      stops: toSegmentStops(trip.departureAt, stops),
      decks: layout.decks.map((d) => ({ rows: d.rows, cols: d.cols })),
      seats: layout.seats.map((s) => ({
        number: s.seatNumber,
        deck: s.deck,
        row: s.row,
        col: s.col,
        type: s.seatType,
        state: taken.get(s.seatNumber) ?? 'FREE',
      })),
    };
  }

  /** Every sellable trip with the boarding stop's departure in [first, first + days). */
  private segments(
    originId: string,
    destinationId: string,
    first: string,
    days: number,
  ): Promise<SearchRow[]> {
    const start = zonedToUtc(first, '00:00');
    const end = zonedToUtc(addDays(first, days), '00:00');
    return this.prisma.$queryRaw<SearchRow[]>`
      WITH segs AS (
        SELECT t.id AS trip_id, r.id AS route_id, v.layout_id, v.capacity,
          l.code AS line_code, l.name AS line_name, r.name AS route_name,
          o.stop_order::int AS from_order, d.stop_order::int AS to_order,
          t.departure_at + make_interval(mins => o.minutes_from_start + o.dwell_minutes) AS seg_departure,
          t.departure_at + make_interval(mins => d.minutes_from_start) AS seg_arrival,
          d.fare_from_start - o.fare_from_start AS price
        FROM route_stops o
        JOIN route_stops d ON d.route_id = o.route_id AND d.stop_order > o.stop_order
        JOIN routes r ON r.id = o.route_id AND r.active
        JOIN lines l ON l.id = r.line_id AND l.active
        JOIN trips t ON t.route_id = r.id AND t.status = 'SCHEDULED' AND t.vehicle_id IS NOT NULL
        JOIN vehicles v ON v.id = t.vehicle_id
        WHERE o.stop_id = ${originId}::uuid AND d.stop_id = ${destinationId}::uuid
          AND o.boarding_allowed AND d.alighting_allowed
          AND t.service_date BETWEEN ${toDbDate(addDays(first, -1))}::date AND ${toDbDate(addDays(first, days))}::date
      )
      SELECT s.*,
        ((SELECT count(*) FROM layout_seats ls WHERE ls.layout_id = s.layout_id)
          - (SELECT count(DISTINCT tk.seat_number) FROM tickets tk
             WHERE tk.trip_id = s.trip_id
               AND tk.segment && int4range(s.from_order, s.to_order, '[)')
               AND ${activeTicketFilter}))::int AS free_seats
      FROM segs s
      WHERE s.seg_departure >= ${start} AND s.seg_departure < ${end} AND s.seg_departure > now()
      ORDER BY s.seg_departure, s.line_code`;
  }

  private stopRef(id: string): Promise<StopRef> {
    return this.cache.wrap('network', `stop:${id}`, async () => {
      const stop = await this.prisma.stop.findUnique({ where: { id } });
      if (!stop) throw new NotFoundException('No encontramos la parada.');
      return { stopId: stop.id, name: stop.name, city: stop.city };
    });
  }

  private async routeStops(routeIds: string[]): Promise<Map<string, TripOption['stops']>> {
    if (routeIds.length === 0) return new Map();
    const key = `route-stops:${routeIds.sort().join(',')}`;
    return new Map(await this.cache.wrap('network', key, () => this.loadRouteStops(routeIds)));
  }

  private async loadRouteStops(routeIds: string[]): Promise<[string, TripOption['stops']][]> {
    const rows = await this.prisma.routeStop.findMany({
      where: { routeId: { in: routeIds } },
      include: { stop: true },
      orderBy: { stopOrder: 'asc' },
    });
    const map = new Map<string, TripOption['stops']>();
    for (const rs of rows) {
      const list = map.get(rs.routeId) ?? [];
      list.push({ name: rs.stop.name, city: rs.stop.city, stopOrder: rs.stopOrder });
      map.set(rs.routeId, list);
    }
    return [...map];
  }

  private async services(layoutIds: string[]): Promise<Map<string, ServiceKind>> {
    if (layoutIds.length === 0) return new Map();
    const key = `services:${layoutIds.sort().join(',')}`;
    return new Map(await this.cache.wrap('layouts', key, () => this.loadServices(layoutIds)));
  }

  private async loadServices(layoutIds: string[]): Promise<[string, ServiceKind][]> {
    const seats = await this.prisma.layoutSeat.findMany({
      where: { layoutId: { in: layoutIds } },
      select: { layoutId: true, seatType: true },
    });
    const byLayout = new Map<string, SeatType[]>();
    for (const s of seats)
      byLayout.set(s.layoutId, [...(byLayout.get(s.layoutId) ?? []), s.seatType]);
    return [...byLayout].map(([id, types]) => [id, serviceOf(types)]);
  }
}

const maxDay = (a: string, b: string) => (a > b ? a : b);
