import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type LatLngTuple, TRACE_TOLERANCE_METERS, simplifyPath } from '@boleteria/shared';
import { CacheService } from '../../common/cache/cache.service';
import { type Env } from '../../config/env';

const TIMEOUT_MS = 10_000;
export const TRACE_FAILED = 'No pudimos trazar el recorrido. Probá de nuevo o dibujalo a mano.';

interface OsrmRouteResponse {
  code: string;
  routes?: { geometry: { coordinates: [number, number][] } }[];
}

/**
 * Asks OSRM (http://project-osrm.org, OpenStreetMap roads) for the driving path between two
 * points and simplifies it to what the map needs.
 */
@Injectable()
export class OsrmService {
  private readonly logger = new Logger(OsrmService.name);
  private readonly baseUrl: string;

  constructor(
    config: ConfigService<Env, true>,
    private readonly cache: CacheService,
  ) {
    this.baseUrl = config.get('OSRM_URL', { infer: true }).replace(/\/+$/, '');
  }

  /** The road from `from` to `to`, ends included, as [lat, lng]. */
  road(from: LatLngTuple, to: LatLngTuple): Promise<LatLngTuple[]> {
    const key = `${from.join(',')};${to.join(',')};${TRACE_TOLERANCE_METERS}`;
    return this.cache.wrap('osrm', key, () => this.ask(from, to));
  }

  private async ask(from: LatLngTuple, to: LatLngTuple): Promise<LatLngTuple[]> {
    const coords = [from, to].map(([lat, lng]) => `${lng},${lat}`).join(';');
    const url = `${this.baseUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
    let body: OsrmRouteResponse;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = (await res.json()) as OsrmRouteResponse;
    } catch (e) {
      this.logger.warn(`OSRM did not answer: ${e instanceof Error ? e.message : String(e)}`);
      throw new BadGatewayException(TRACE_FAILED);
    }
    const coordinates = body.routes?.[0]?.geometry.coordinates;
    if (body.code !== 'Ok' || !coordinates || coordinates.length < 2) {
      this.logger.warn(`OSRM found no road: ${body.code}`);
      throw new BadGatewayException(TRACE_FAILED);
    }
    const road = coordinates.map(([lng, lat]): LatLngTuple => [lat, lng]);
    return simplifyPath(road, TRACE_TOLERANCE_METERS);
  }
}
