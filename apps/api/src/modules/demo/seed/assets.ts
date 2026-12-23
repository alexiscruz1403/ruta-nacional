import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { type LatLngTuple } from '@boleteria/shared';

/** apps/api/assets/demo: the same depth from src/ and from dist/. */
const ASSETS = join(__dirname, '../../../../assets/demo');
const PHOTOS = join(ASSETS, 'vehicles');

/** Paths traced by scripts/trace-demo-routes.ts, by `from>to` stop names of the outbound route. */
export function loadPaths(): Map<string, LatLngTuple[]> {
  const file = join(ASSETS, 'routes.json');
  if (!existsSync(file)) return new Map();
  const paths = JSON.parse(readFileSync(file, 'utf8')) as Record<string, LatLngTuple[]>;
  return new Map(Object.entries(paths));
}

export const photoNames = (): string[] =>
  readdirSync(PHOTOS)
    .filter((f) => f.endsWith('.webp'))
    .sort();

export const readPhoto = (name: string): Buffer => readFileSync(join(PHOTOS, name));
