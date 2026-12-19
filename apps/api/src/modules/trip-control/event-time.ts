import { BadRequestException } from '@nestjs/common';
import { type TripStatus, boardingWindow, occurredAtError } from '@boleteria/shared';

/**
 * Time of a driver action: now, or the time it really happened when the app replays an action
 * queued without signal. A replayed time slightly ahead of the server is clamped to now.
 */
export function eventTime(
  occurredAt: string | undefined,
  trip: { status: TripStatus; departureAt: Date; arrivalAt: Date },
  now: Date = new Date(),
): Date {
  if (!occurredAt) return now;
  const at = new Date(occurredAt);
  const error = occurredAtError(at, boardingWindow(trip).opensAt, now);
  if (error) {
    throw new BadRequestException({
      message: error,
      details: [{ path: ['occurredAt'], message: error }],
    });
  }
  return +at > +now ? now : at;
}
