import { type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { ApiRequestError } from './api-client';

/**
 * Maps the API's Zod issues (`details: [{ path, message }]`) to the form fields.
 * Returns the general message to show inline when no field matched.
 */
export function applyApiErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): string {
  if (!(error instanceof ApiRequestError)) return 'Ocurrió un error inesperado. Probá de nuevo.';
  const details = error.body.details;
  let matched = false;
  if (Array.isArray(details)) {
    for (const issue of details as { path?: unknown[]; message?: string }[]) {
      const field = issue.path?.[0];
      if (typeof field === 'string' && issue.message) {
        setError(field as Path<T>, { message: issue.message });
        matched = true;
      }
    }
  }
  return matched ? '' : error.message;
}
