import { type Prisma } from '../../generated/prisma/client';
import { type PrismaService } from '../../prisma/prisma.service';
import { type TripSummaryText } from '../mail/templates';
import { addMinutes } from '../trips/trip-rules';

const contextInclude = {
  tickets: { orderBy: { seatNumber: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  refunds: true,
  branch: { select: { name: true } },
} as const satisfies Prisma.PurchaseInclude;

const tripInclude = {
  route: {
    include: {
      line: true,
      stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
    },
  },
  vehicle: { select: { internalNumber: true } },
} as const satisfies Prisma.TripInclude;

export type ContextPurchase = Prisma.PurchaseGetPayload<{ include: typeof contextInclude }>;
export type ContextTrip = Prisma.TripGetPayload<{ include: typeof tripInclude }>;
type ContextStop = ContextTrip['route']['stops'][number];

/** A purchase with its trip and segment, for emails, PDFs, refunds and cancellations. */
export interface PurchaseContext {
  purchase: ContextPurchase;
  trip: ContextTrip;
  from: ContextStop;
  to: ContextStop;
  /** Departure from the boarding stop: the cancellation policy counts from it. */
  boardingAt: Date;
  /** Arrival at the alighting stop. */
  arrivalAt: Date;
  summary: TripSummaryText;
}

export async function loadPurchaseContext(
  prisma: PrismaService | Prisma.TransactionClient,
  where: Prisma.PurchaseWhereUniqueInput,
): Promise<PurchaseContext | null> {
  const purchase = await prisma.purchase.findUnique({ where, include: contextInclude });
  const first = purchase?.tickets[0];
  if (!purchase || !first) return null;
  const trip = await prisma.trip.findUniqueOrThrow({
    where: { id: first.tripId },
    include: tripInclude,
  });
  const from = trip.route.stops.find((s) => s.stopOrder === first.fromOrder)!;
  const to = trip.route.stops.find((s) => s.stopOrder === first.toOrder)!;
  const boardingAt = addMinutes(trip.departureAt, from.minutesFromStart + from.dwellMinutes);
  return {
    purchase,
    trip,
    from,
    to,
    boardingAt,
    arrivalAt: addMinutes(trip.departureAt, to.minutesFromStart),
    summary: {
      code: purchase.code,
      lineCode: trip.route.line.code,
      origin: from.stop.name,
      destination: to.stop.name,
      departureAt: boardingAt,
    },
  };
}
