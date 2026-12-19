import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  BOARDING_STATUS_LABELS,
  type BoardingCounts,
  type PassengerBoardedEvent,
  RT,
  type PassengersQuery,
  type ScanResponse,
  type ScanTicketInput,
  type SetBoardingInput,
  type TripPassenger,
  type TripPassengers,
  boardingClosedReason,
  canChangeBoarding,
  qrPayloadFrom,
  scanVerdict,
  ticketCodeFrom,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ticketIdFromQr } from '../tickets/qr';
import { currentStopOrder } from '../trip-control/trip-control.service';
import { addMinutes } from '../trips/trip-rules';
import { eventTime } from '../trip-control/event-time';

const TRIP_NOT_FOUND = 'No encontramos el viaje.';
const TICKET_NOT_FOUND = 'No encontramos el boleto.';

const tripInclude = {
  route: {
    include: { line: true, stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } } },
  },
  vehicle: true,
  stopEvents: true,
} as const satisfies Prisma.TripInclude;
type BoardingTrip = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

const ticketInclude = {
  originStop: true,
  destinationStop: true,
  purchase: { select: { code: true } },
} as const satisfies Prisma.TicketInclude;
type PassengerRow = Prisma.TicketGetPayload<{ include: typeof ticketInclude }>;

function toPassenger(t: PassengerRow): TripPassenger {
  return {
    ticketId: t.id,
    code: t.code,
    purchaseCode: t.purchase.code,
    seatNumber: t.seatNumber,
    firstName: t.passengerFirstName,
    lastName: t.passengerLastName,
    docType: t.docType,
    docNumber: t.docNumber,
    fromOrder: t.fromOrder,
    toOrder: t.toOrder,
    origin: t.originStop.name,
    destination: t.destinationStop.name,
    boardingStatus: t.boardingStatus,
    boardedAt: t.boardedAt?.toISOString() ?? null,
    boardedStopOrder: t.boardedStopOrder,
    alightedAt: t.alightedAt?.toISOString() ?? null,
  };
}

export function countBoarding(passengers: readonly Pick<TripPassenger, 'boardingStatus'>[]) {
  const counts: BoardingCounts = { sold: 0, pending: 0, boarded: 0, alighted: 0, noShow: 0 };
  for (const p of passengers) {
    counts.sold++;
    if (p.boardingStatus === 'PENDING') counts.pending++;
    else if (p.boardingStatus === 'BOARDED') counts.boarded++;
    else if (p.boardingStatus === 'ALIGHTED') counts.alighted++;
    else counts.noShow++;
  }
  return counts;
}

/**
 * Boarding (SPEC §7, Embarque): passenger list by stop, QR scan and manual boarding. A scan
 * only validates and leaves a record; boarding is confirmed with the PATCH, after checking the
 * passenger's document. Drivers only reach the trips assigned to them.
 */
@Injectable()
export class BoardingService {
  private readonly signingSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    config: ConfigService<Env, true>,
  ) {
    this.signingSecret = config.get('SIGNING_SECRET', { infer: true });
  }

  async passengers(tripId: string, user: RequestUser, q: PassengersQuery): Promise<TripPassengers> {
    const trip = await this.loadTrip(tripId, user);
    const rows = await this.prisma.ticket.findMany({
      where: { tripId, status: 'CONFIRMED' },
      include: ticketInclude,
      orderBy: { seatNumber: 'asc' },
    });
    const all = rows.map(toPassenger);
    const stopOrder = q.stopOrder;
    return {
      tripId: trip.id,
      lineCode: trip.route.line.code,
      status: trip.status,
      departureAt: trip.departureAt.toISOString(),
      arrivalAt: trip.arrivalAt.toISOString(),
      capacity: trip.vehicle?.capacity ?? null,
      currentStopOrder: currentStopOrder(trip),
      closedReason: boardingClosedReason(trip),
      stops: trip.route.stops.map((rs) => {
        const arrivalAt = addMinutes(trip.departureAt, rs.minutesFromStart);
        return {
          stopOrder: rs.stopOrder,
          name: rs.stop.name,
          city: rs.stop.city,
          arrivalAt: arrivalAt.toISOString(),
          departureAt: addMinutes(arrivalAt, rs.dwellMinutes).toISOString(),
          boarding: all.filter((p) => p.fromOrder === rs.stopOrder).length,
          alighting: all.filter((p) => p.toOrder === rs.stopOrder).length,
        };
      }),
      passengers:
        stopOrder === undefined
          ? all
          : all.filter((p) => p.fromOrder === stopOrder || p.toOrder === stopOrder),
      counts: countBoarding(all),
    };
  }

  /** Validates a QR at a stop and records the read. It never changes the ticket. */
  async scan(tripId: string, user: RequestUser, input: ScanTicketInput): Promise<ScanResponse> {
    const trip = await this.loadTrip(tripId, user);
    this.assertOpen(trip);
    this.assertStop(trip, input.stopOrder);

    // A ticket code typed by hand is the fallback for a long QR link; otherwise the signed QR.
    const code = ticketCodeFrom(input.qr);
    const payload = code ? null : qrPayloadFrom(input.qr);
    const ticketId = payload
      ? await ticketIdFromQr(this.prisma, this.signingSecret, payload)
      : null;
    const ticket =
      code || ticketId
        ? await this.prisma.ticket.findUnique({
            where: code ? { code } : { id: ticketId! },
            include: {
              ...ticketInclude,
              trip: {
                include: { route: { include: { line: true, stops: { include: { stop: true } } } } },
              },
            },
          })
        : null;
    const result = scanVerdict(ticket, trip.id, input.stopOrder);
    const scan = await this.prisma.ticketScan.create({
      data: {
        ticketId: ticket?.id ?? null,
        tripId: trip.id,
        scannedById: user.id,
        result,
        stopOrder: input.stopOrder,
      },
    });

    if (!ticket) return { result, scannedAt: scan.scannedAt.toISOString(), ticket: null };
    const boardedStop =
      ticket.trip.route.stops.find((s) => s.stopOrder === ticket.boardedStopOrder)?.stop.name ??
      null;
    return {
      result,
      scannedAt: scan.scannedAt.toISOString(),
      ticket: {
        ...toPassenger(ticket),
        cancelledAt: ticket.cancelledAt?.toISOString() ?? null,
        trip: {
          id: ticket.tripId,
          lineCode: ticket.trip.route.line.code,
          departureAt: ticket.trip.departureAt.toISOString(),
        },
        boardedStop,
      },
    };
  }

  /** Manual boarding, undo, alighting and no show (PATCH /tickets/:code/boarding). */
  async setBoarding(
    code: string,
    user: RequestUser,
    input: SetBoardingInput,
  ): Promise<TripPassenger> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { code },
      include: { trip: { include: tripInclude } },
    });
    if (!ticket || (user.role === 'DRIVER' && ticket.trip.driverId !== user.id)) {
      throw new NotFoundException(TICKET_NOT_FOUND);
    }
    if (ticket.status !== 'CONFIRMED') {
      throw new ConflictException('Este boleto no está confirmado: no puede viajar.');
    }
    this.assertOpen(ticket.trip);
    const from = ticket.boardingStatus;
    const to = input.status;
    if (!canChangeBoarding(from, to)) {
      throw new BadRequestException(
        `No se puede pasar de "${BOARDING_STATUS_LABELS[from]}" a "${BOARDING_STATUS_LABELS[to]}".`,
      );
    }
    if (input.stopOrder !== undefined) {
      this.assertStop(ticket.trip, input.stopOrder);
      if (input.stopOrder >= ticket.toOrder) {
        throw new BadRequestException('Esa parada está en o después de donde baja el pasajero.');
      }
    }

    const now = eventTime(input.occurredAt, ticket.trip);
    const data: Prisma.TicketUpdateManyMutationInput =
      to === 'PENDING'
        ? { boardingStatus: to, boardedAt: null, boardedStopOrder: null, alightedAt: null }
        : to === 'ALIGHTED'
          ? { boardingStatus: to, alightedAt: now }
          : to === 'NO_SHOW'
            ? { boardingStatus: to }
            : from === 'ALIGHTED'
              ? // Undo of "Bajó": back on board where it got on.
                { boardingStatus: to, alightedAt: null }
              : {
                  boardingStatus: to,
                  boardedAt: now,
                  boardedStopOrder: input.stopOrder ?? ticket.fromOrder,
                  alightedAt: null,
                };
    // Two devices may act on the same passenger: only the one that saw the current state wins.
    const { count } = await this.prisma.ticket.updateMany({
      where: { id: ticket.id, boardingStatus: from },
      data,
    });
    if (count === 0) {
      throw new ConflictException('El pasajero cambió mientras tanto. Actualizá la lista.');
    }
    const row = await this.prisma.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: ticketInclude,
    });
    const event: PassengerBoardedEvent = {
      tripId: ticket.tripId,
      ticketCode: row.code,
      seat: row.seatNumber,
      boardingStatus: row.boardingStatus,
    };
    this.events.emit(RT.passengerBoarded, event);
    return toPassenger(row);
  }

  private async loadTrip(id: string, user: RequestUser): Promise<BoardingTrip> {
    const trip = await this.prisma.trip.findUnique({ where: { id }, include: tripInclude });
    if (!trip || (user.role === 'DRIVER' && trip.driverId !== user.id)) {
      throw new NotFoundException(TRIP_NOT_FOUND);
    }
    return trip;
  }

  private assertOpen(trip: Pick<BoardingTrip, 'status' | 'departureAt' | 'arrivalAt'>): void {
    const reason = boardingClosedReason(trip);
    if (reason) throw new ConflictException(reason);
  }

  private assertStop(trip: BoardingTrip, stopOrder: number): void {
    if (!trip.route.stops.some((s) => s.stopOrder === stopOrder)) {
      throw new BadRequestException('Esa parada no es del recorrido.');
    }
  }
}
