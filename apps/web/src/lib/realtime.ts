'use client';

import { REALTIME_NAMESPACE, REALTIME_PATH, RT } from '@boleteria/shared';
import { useEffect, useRef } from 'react';
import { type Socket, io } from 'socket.io-client';
import { getAccessToken } from './api-client';

export type RealtimeEvent =
  | typeof RT.seatHeld
  | typeof RT.seatSold
  | typeof RT.seatReleased
  | typeof RT.tripStatus
  | typeof RT.passengerBoarded
  | typeof RT.incidentCreated;

const EVENTS: RealtimeEvent[] = [
  RT.seatHeld,
  RT.seatSold,
  RT.seatReleased,
  RT.tripStatus,
  RT.passengerBoarded,
  RT.incidentCreated,
];

interface Subscriber {
  tripId: string;
  onEvent(event: RealtimeEvent): void;
}

let socket: Socket | null = null;
let connectedWith: string | null = null;
const subscribers = new Set<Subscriber>();

/** Trips with at least one mounted subscriber. */
function rooms(): Set<string> {
  return new Set([...subscribers].map((s) => s.tripId));
}

function join(tripId: string) {
  socket?.emit(RT.join, { tripId });
}

/**
 * One socket for the whole tab, same origin (Caddy in production, the Next rewrite in
 * development). The access token rides in the handshake: when it changes (sign in, refresh) the
 * socket reconnects so the server sees the new user, and every room is joined again.
 */
function ensureSocket(): Socket {
  const token = getAccessToken();
  if (socket && token !== connectedWith) {
    socket.disconnect();
    socket = null;
  }
  if (!socket) {
    connectedWith = token;
    socket = io(REALTIME_NAMESPACE, {
      path: REALTIME_PATH,
      addTrailingSlash: false,
      auth: (cb) => cb(getAccessToken() ? { token: getAccessToken() } : {}),
    });
    socket.on('connect', () => {
      for (const tripId of rooms()) join(tripId);
    });
    for (const event of EVENTS) {
      socket.on(event, (payload: { tripId?: string }) => {
        for (const sub of subscribers) if (sub.tripId === payload?.tripId) sub.onEvent(event);
      });
    }
  }
  return socket;
}

/**
 * Follows a trip in real time: calls `onEvent` with each event of that trip (seats for anyone;
 * status, boarding and incidents for the staff that may see it). The handler can change between
 * renders without rejoining.
 */
export function useTripRoom(
  tripId: string | null | undefined,
  onEvent: (event: RealtimeEvent) => void,
): void {
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    if (!tripId) return;
    const sub: Subscriber = { tripId, onEvent: (event) => handler.current(event) };
    const joined = rooms().has(tripId);
    subscribers.add(sub);
    const s = ensureSocket();
    if (s.connected && !joined) join(tripId);
    return () => {
      subscribers.delete(sub);
      if (!rooms().has(tripId)) socket?.emit(RT.leave, { tripId });
    };
  }, [tripId]);
}
