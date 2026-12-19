import { z } from 'zod';

/** Trimmed text with a max length; empty strings fail with a friendly message. */
export const requiredText = (max: number, label = 'Este campo') =>
  z
    .string({ error: `${label} es obligatorio.` })
    .trim()
    .min(1, `${label} es obligatorio.`)
    .max(max, `Usá como máximo ${max} caracteres.`);

/** Optional text: empty strings become null so forms can clear a value. */
export const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max, `Usá como máximo ${max} caracteres.`).nullable().optional(),
  );

export const emailSchema = z
  .string({ error: 'Ingresá tu email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Ingresá un email válido.').max(150, 'Usá como máximo 150 caracteres.'));

export const uuidSchema = z.uuid('Identificador inválido.');

/**
 * When the action really happened. The driver's app sends it when it replays an action queued
 * without signal, so the trip keeps the real time; the API checks it is not in the future.
 */
export const occurredAtSchema = z.iso
  .datetime({ offset: true, error: 'La hora del evento no es válida.' })
  .optional();

/** Boolean from a query string (`?active=true`). */
export const queryBoolean = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();
