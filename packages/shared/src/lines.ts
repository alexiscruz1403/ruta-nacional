import { z } from 'zod';
import { queryBoolean, requiredText } from './common';
import { paginationQuerySchema } from './pagination';
import { type RouteSummary } from './routes';

/** Lines are identified by their code (L1, L2…); they have no color (docs/DESIGN.md §2.1). */
export const lineCodeSchema = z
  .string({ error: 'Ingresá el código.' })
  .transform((v) => v.replace(/\s/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .min(1, 'Ingresá el código.')
      .max(10, 'Usá como máximo 10 caracteres.')
      .regex(/^[A-Z0-9-]+$/, 'Usá solo letras, números y guiones, por ejemplo L1.'),
  );

export const createLineSchema = z.object({
  code: lineCodeSchema,
  name: requiredText(120, 'El nombre'),
});
export type CreateLineInput = z.infer<typeof createLineSchema>;

export const updateLineSchema = createLineSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateLineInput = z.infer<typeof updateLineSchema>;

export const listLinesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  active: queryBoolean,
});
export type ListLinesQuery = z.infer<typeof listLinesQuerySchema>;

export interface Line {
  id: string;
  code: string;
  name: string;
  active: boolean;
  routes: RouteSummary[];
  createdAt: string;
  updatedAt: string;
}
