/** Standard API error body (SPEC §12). */
export interface ApiError {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number };
}
