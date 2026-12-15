import { z } from 'zod';
import { queryBoolean, requiredText, uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';
import { provinceSchema } from './provinces';

const coordinate = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.coerce
      .number({ error: `Ingresá la ${label}.` })
      .min(min, `La ${label} va de ${min} a ${max}.`)
      .max(max, `La ${label} va de ${min} a ${max}.`)
      .nullable(),
  );

export const createTerminalSchema = z.object({
  name: requiredText(100, 'El nombre'),
  city: requiredText(100, 'La ciudad'),
  province: provinceSchema,
  address: requiredText(200, 'La dirección'),
  branchId: z.preprocess((v) => (v === '' ? null : v), uuidSchema.nullable().optional()),
  lat: coordinate(-90, 90, 'latitud').optional(),
  lng: coordinate(-180, 180, 'longitud').optional(),
});
export type CreateTerminalInput = z.infer<typeof createTerminalSchema>;

export const updateTerminalSchema = createTerminalSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateTerminalInput = z.infer<typeof updateTerminalSchema>;

export const listTerminalsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  active: queryBoolean,
});
export type ListTerminalsQuery = z.infer<typeof listTerminalsQuerySchema>;

export interface Terminal {
  id: string;
  name: string;
  city: string;
  province: string;
  address: string;
  branchId: string | null;
  branchName: string | null;
  lat: string | null;
  lng: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
