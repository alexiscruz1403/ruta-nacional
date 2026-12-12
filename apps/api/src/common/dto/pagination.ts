import { type Paginated, type PaginationQuery } from '@boleteria/shared';

/** Prisma skip/take for a `?page&limit` query. */
export function pageArgs(q: PaginationQuery): { skip: number; take: number } {
  return { skip: (q.page - 1) * q.limit, take: q.limit };
}

export function paginated<T>(data: T[], total: number, q: PaginationQuery): Paginated<T> {
  return { data, meta: { page: q.page, limit: q.limit, total } };
}
