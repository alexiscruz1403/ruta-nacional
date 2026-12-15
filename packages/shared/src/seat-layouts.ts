import { z } from 'zod';
import { requiredText } from './common';
import { paginationQuerySchema } from './pagination';

export const SEAT_TYPES = ['SEMI_CAMA', 'CAMA', 'EJECUTIVO'] as const;
export const seatTypeSchema = z.enum(SEAT_TYPES, { error: 'Elegí el tipo de asiento.' });
export type SeatType = z.infer<typeof seatTypeSchema>;

export const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  SEMI_CAMA: 'Semicama',
  CAMA: 'Cama',
  EJECUTIVO: 'Ejecutivo',
};

/** Grid limits (also enforced by a CHECK in the database). */
export const LAYOUT_LIMITS = { decks: 2, rows: 30, cols: 8 } as const;

/** A painted cell of the editor. Positions are 1-based. */
export interface SeatCell {
  deck: number;
  row: number;
  col: number;
  seatType: SeatType;
}

export interface NumberedSeat extends SeatCell {
  seatNumber: number;
}

/** Automatic numbering in reading order: deck, then row, then column (docs/DESIGN.md §5.8). */
export function numberSeats<T extends SeatCell>(cells: readonly T[]): (T & NumberedSeat)[] {
  return [...cells]
    .sort((a, b) => a.deck - b.deck || a.row - b.row || a.col - b.col)
    .map((cell, i) => ({ ...cell, seatNumber: i + 1 }));
}

export interface LayoutIssue {
  path: (string | number)[];
  message: string;
}

/** Cells inside the grid and without two seats in the same place. */
export function validateLayoutCells(
  size: { decks: number; rows: number; cols: number },
  cells: readonly SeatCell[],
): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const seen = new Set<string>();
  cells.forEach((c, i) => {
    if (c.deck > size.decks || c.row > size.rows || c.col > size.cols) {
      issues.push({ path: ['seats', i], message: 'El asiento queda fuera de la grilla.' });
    }
    const key = `${c.deck}-${c.row}-${c.col}`;
    if (seen.has(key)) {
      issues.push({ path: ['seats', i], message: 'Hay dos asientos en la misma posición.' });
    }
    seen.add(key);
  });
  if (cells.length === 0) {
    issues.push({ path: ['seats'], message: 'Pintá al menos un asiento.' });
  }
  return issues;
}

const position = (max: number) => z.number().int().min(1).max(max);

export const seatCellSchema = z.object({
  deck: position(LAYOUT_LIMITS.decks),
  row: position(LAYOUT_LIMITS.rows),
  col: position(LAYOUT_LIMITS.cols),
  seatType: seatTypeSchema,
});

const size = (label: string, max: number) =>
  z.coerce
    .number({ error: `Indicá ${label}.` })
    .int(`Indicá ${label} con un número entero.`)
    .min(1, `Indicá ${label}: como mínimo 1.`)
    .max(max, `Como máximo ${max}.`);

export const seatLayoutInputSchema = z
  .object({
    name: requiredText(100, 'El nombre'),
    decks: size('los pisos', LAYOUT_LIMITS.decks),
    rows: size('las filas', LAYOUT_LIMITS.rows),
    cols: size('las columnas', LAYOUT_LIMITS.cols),
    seats: z
      .array(seatCellSchema)
      .max(LAYOUT_LIMITS.decks * LAYOUT_LIMITS.rows * LAYOUT_LIMITS.cols),
  })
  .superRefine((layout, ctx) => {
    for (const issue of validateLayoutCells(layout, layout.seats)) {
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });
export type SeatLayoutInput = z.infer<typeof seatLayoutInputSchema>;

export const listSeatLayoutsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});
export type ListSeatLayoutsQuery = z.infer<typeof listSeatLayoutsQuerySchema>;

export interface LayoutSeat extends NumberedSeat {
  id: string;
}

export interface SeatLayoutSummary {
  id: string;
  name: string;
  decks: number;
  rows: number;
  cols: number;
  capacity: number;
  vehicleCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SeatLayout extends SeatLayoutSummary {
  seats: LayoutSeat[];
}
