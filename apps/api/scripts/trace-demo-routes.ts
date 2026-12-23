import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type LatLngTuple,
  MAX_LEG_POINTS,
  TRACE_TOLERANCE_METERS,
  simplifyPath,
} from '@boleteria/shared';
import { LINES, STOPS, TERMINALS } from '../src/modules/demo/seed/network-data';

/**
 * Traces the demo lines along the roads with OSRM and saves them in assets/demo/routes.json, so
 * the seed never depends on the network. Run it again after changing the lines or the stops:
 *   pnpm --filter @boleteria/api trace-demo-routes
 * Legs already in the file are kept; delete it to trace everything again.
 */
const OSRM_URL = process.env.OSRM_URL ?? 'https://router.project-osrm.org';
const FILE = join(__dirname, '../assets/demo/routes.json');
/** The public server asks for one request a second at most. */
const PAUSE_MS = 1_100;

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const place = new Map([...TERMINALS, ...STOPS].map((s) => [s.name, s]));

async function road(from: string, to: string): Promise<LatLngTuple[]> {
  const [a, b] = [place.get(from), place.get(to)];
  if (!a || !b) throw new Error(`Unknown stop: ${a ? to : from}`);
  const res = await fetch(
    `${OSRM_URL}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`,
    { signal: AbortSignal.timeout(30_000) },
  );
  if (!res.ok) throw new Error(`OSRM answered ${res.status}`);
  const body = (await res.json()) as {
    routes?: { distance: number; geometry: { coordinates: [number, number][] } }[];
  };
  const route = body.routes?.[0];
  if (!route) throw new Error('OSRM found no road');
  const points = route.geometry.coordinates.map(([lng, lat]): LatLngTuple => [lat, lng]);
  let tolerance = TRACE_TOLERANCE_METERS * 2;
  let path = simplifyPath(points, tolerance);
  while (path.length - 2 > MAX_LEG_POINTS) path = simplifyPath(points, (tolerance *= 2));
  console.log(`${from} > ${to}: ${Math.round(route.distance / 1000)} km, ${path.length} points`);
  // Without the ends: they are the stops themselves.
  return path.slice(1, -1).map(([lat, lng]): LatLngTuple => [round5(lat), round5(lng)]);
}

async function main(): Promise<void> {
  const saved = existsSync(FILE)
    ? (JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, LatLngTuple[]>)
    : {};
  const paths: Record<string, LatLngTuple[]> = {};
  for (const line of LINES) {
    for (const [i, [to]] of line.legs.entries()) {
      if (i === 0) continue;
      const from = line.legs[i - 1]![0];
      const key = `${from}>${to}`;
      if (paths[key]) continue;
      if (saved[key]) {
        paths[key] = saved[key];
        continue;
      }
      paths[key] = await road(from, to);
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
  const body = Object.entries(paths)
    .map(([key, points]) => `${JSON.stringify(key)}:${JSON.stringify(points)}`)
    .join(',\n');
  writeFileSync(FILE, `{\n${body}\n}\n`);
  console.log(`${Object.keys(paths).length} legs saved`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
