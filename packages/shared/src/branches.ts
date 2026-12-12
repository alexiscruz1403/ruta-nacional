import { z } from 'zod';
import { optionalText, queryBoolean, requiredText } from './common';
import { paginationQuerySchema } from './pagination';

export const createBranchSchema = z.object({
  name: requiredText(100, 'El nombre'),
  city: requiredText(100, 'La ciudad'),
  address: requiredText(200, 'La dirección'),
  phone: optionalText(30),
});
export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = createBranchSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export const listBranchesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  active: queryBoolean,
});
export type ListBranchesQuery = z.infer<typeof listBranchesQuerySchema>;

export interface Branch {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
