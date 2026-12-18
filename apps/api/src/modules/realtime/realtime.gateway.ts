import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  type IncidentEvent,
  type PassengerBoardedEvent,
  REALTIME_NAMESPACE,
  REALTIME_PATH,
  RT,
  type SeatRealtimeEvent,
  type TripStatusEvent,
  roleSchema,
  tripRoomSchema,
} from '@boleteria/shared';
import { type Namespace, type Socket } from 'socket.io';
import { type AccessTokenPayload, type RequestUser } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';

export const seatRoom = (tripId: string) => `trip:${tripId}`;
export const trackingRoom = (tripId: string) => `trip-tracking:${tripId}`;

export interface JoinResult {
  ok: boolean;
  /** Also joined the staff room with the trip status, boarding and incidents. */
  tracking: boolean;
}

interface SocketData {
  user: RequestUser | null;
}

/**
 * Socket.IO gateway (SPEC §7, namespace /rt). Anyone may follow the seat map of a trip
 * (`trip:{id}`); the trip tracking (`trip-tracking:{id}`) needs the access token of an admin, an
 * operator or the assigned driver, sent in `auth.token` of the handshake. Services publish on
 * the in-process event bus and this gateway relays to the rooms, so it is the only piece that
 * knows about sockets. The API runs as a single instance, so no adapter is needed (SPEC §6.6).
 */
// No trailing slash (/socket.io?EIO=4...): what Caddy and the Next rewrite forward.
@WebSocketGateway({
  namespace: REALTIME_NAMESPACE,
  path: REALTIME_PATH,
  addTrailingSlash: false,
  serveClient: false,
})
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server?: Namespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** A missing or invalid token still connects: the seat map is public. */
  async handleConnection(client: Socket): Promise<void> {
    const data = client.data as SocketData;
    data.user = null;
    const token: unknown = (client.handshake.auth as Record<string, unknown> | undefined)?.token;
    if (typeof token !== 'string' || !token) return;
    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      data.user = { id: payload.sub, role: roleSchema.parse(payload.role) };
    } catch {
      this.logger.debug('Socket with an invalid token: only public rooms');
    }
  }

  @SubscribeMessage(RT.join)
  async join(@ConnectedSocket() client: Socket, @MessageBody() body: unknown): Promise<JoinResult> {
    const parsed = tripRoomSchema.safeParse(body);
    if (!parsed.success) return { ok: false, tracking: false };
    const { tripId } = parsed.data;
    await client.join(seatRoom(tripId));
    const tracking = await this.canTrack((client.data as SocketData).user, tripId);
    if (tracking) await client.join(trackingRoom(tripId));
    return { ok: true, tracking };
  }

  @SubscribeMessage(RT.leave)
  async leave(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<JoinResult> {
    const parsed = tripRoomSchema.safeParse(body);
    if (!parsed.success) return { ok: false, tracking: false };
    await client.leave(seatRoom(parsed.data.tripId));
    await client.leave(trackingRoom(parsed.data.tripId));
    return { ok: true, tracking: false };
  }

  @OnEvent(RT.seatHeld)
  seatHeld(event: SeatRealtimeEvent): void {
    this.server?.to(seatRoom(event.tripId)).emit(RT.seatHeld, event);
  }

  @OnEvent(RT.seatSold)
  seatSold(event: SeatRealtimeEvent): void {
    this.server?.to(seatRoom(event.tripId)).emit(RT.seatSold, event);
  }

  @OnEvent(RT.seatReleased)
  seatReleased(event: SeatRealtimeEvent): void {
    this.server?.to(seatRoom(event.tripId)).emit(RT.seatReleased, event);
  }

  @OnEvent(RT.tripStatus)
  tripStatus(event: TripStatusEvent): void {
    this.server?.to(trackingRoom(event.tripId)).emit(RT.tripStatus, event);
  }

  @OnEvent(RT.passengerBoarded)
  passengerBoarded(event: PassengerBoardedEvent): void {
    this.server?.to(trackingRoom(event.tripId)).emit(RT.passengerBoarded, event);
  }

  @OnEvent(RT.incidentCreated)
  incident(event: IncidentEvent): void {
    this.server?.to(trackingRoom(event.tripId)).emit(RT.incidentCreated, event);
  }

  private async canTrack(user: RequestUser | null, tripId: string): Promise<boolean> {
    if (!user || !['ADMIN', 'OPERATOR', 'DRIVER'].includes(user.role)) return false;
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: { driverId: true },
    });
    if (!trip) return false;
    return user.role !== 'DRIVER' || trip.driverId === user.id;
  }
}
