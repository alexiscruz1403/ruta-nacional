import { z } from 'zod';

export const MAX_PAGE_LIMIT = 100;

/** `?page&limit` query used by every list endpoint (SPEC §12). */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
