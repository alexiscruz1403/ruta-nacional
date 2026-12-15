import { z } from 'zod';
import { optionalText, queryBoolean, requiredText, uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';

const coordinate = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.coerce
      .number({ error: `Ingresá la ${label}.` })
      .min(min, `La ${label} va de ${min} a ${max}.`)
      .max(max, `La ${label} va de ${min} a ${max}.`)
      .nullable(),
  );

export const createStopSchema = z.object({
  name: requiredText(100, 'El nombre'),
  city: requiredText(100, 'La ciudad'),
  province: requiredText(100, 'La provincia'),
  address: optionalText(200),
  terminalId: z.preprocess((v) => (v === '' ? null : v), uuidSchema.nullable().optional()),
  lat: coordinate(-90, 90, 'latitud').optional(),
  lng: coordinate(-180, 180, 'longitud').optional(),
});
export type CreateStopInput = z.infer<typeof createStopSchema>;

export const updateStopSchema = createStopSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateStopInput = z.infer<typeof updateStopSchema>;

export const listStopsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  active: queryBoolean,
});
export type ListStopsQuery = z.infer<typeof listStopsQuerySchema>;

export interface Stop {
  id: string;
  name: string;
  city: string;
  province: string;
  address: string | null;
  terminalId: string | null;
  terminalName: string | null;
  lat: string | null;
  lng: string | null;
  active: boolean;
  /** Active routes that go through the stop. */
  routeCount: number;
  createdAt: string;
  updatedAt: string;
}
