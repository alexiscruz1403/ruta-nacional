import {
  type DeckSize,
  LAYOUT_LIMITS,
  type SeatCell,
  type SeatType,
  numberSeats,
} from '@boleteria/shared';

/** Painted cells by position ("deck-row-col"). */
export type Cells = ReadonlyMap<string, SeatType>;

export const cellKey = (deck: number, row: number, col: number) => `${deck}-${row}-${col}`;

export function cellsFromSeats(seats: readonly SeatCell[]): Map<string, SeatType> {
  return new Map(seats.map((s) => [cellKey(s.deck, s.row, s.col), s.seatType]));
}

/** Sets a cell to a seat type, or empties it with `null`. */
export function paint(cells: Cells, key: string, type: SeatType | null): Map<string, SeatType> {
  const next = new Map(cells);
  if (type === null) next.delete(key);
  else next.set(key, type);
  return next;
}

/**
 * What a stroke paints, decided on its first cell: pressing a seat that already has the
 * tool's type empties it (and every cell dragged over); anything else paints the tool.
 */
export function strokeTarget(current: SeatType | null, tool: SeatType): SeatType | null {
  return current === tool ? null : tool;
}

/** Cells inside the grid of their deck, as the list the API expects. Resized-out cells drop. */
export function toSeatCells(cells: Cells, decks: readonly DeckSize[]): SeatCell[] {
  const result: SeatCell[] = [];
  for (const [key, seatType] of cells) {
    const [deck, row, col] = key.split('-').map(Number) as [number, number, number];
    const size = decks[deck - 1];
    if (size && row <= size.rows && col <= size.cols) {
      result.push({ deck, row, col, seatType });
    }
  }
  return result;
}

/** Seat number by position, numbered in reading order like the API does. */
export function numbersByCell(cells: Cells, decks: readonly DeckSize[]): Map<string, number> {
  return new Map(
    numberSeats(toSeatCells(cells, decks)).map((s) => [
      cellKey(s.deck, s.row, s.col),
      s.seatNumber,
    ]),
  );
}

/** Column left empty as the aisle: the middle one (3 of 5, 2 of 3); none for even widths. */
export function aisleColumn(cols: number): number | null {
  return cols % 2 === 1 && cols >= 3 ? (cols + 1) / 2 : null;
}

/** Fills a whole deck with a seat type (leaving the aisle column empty), or empties it. */
export function fillDeck(
  cells: Cells,
  size: DeckSize,
  deck: number,
  type: SeatType | null,
): Map<string, SeatType> {
  const next = new Map(cells);
  const aisle = aisleColumn(size.cols);
  for (let row = 1; row <= size.rows; row++) {
    for (let col = 1; col <= size.cols; col++) {
      const key = cellKey(deck, row, col);
      if (type === null || col === aisle) next.delete(key);
      else next.set(key, type);
    }
  }
  return next;
}

/** Text of a rows/cols field: it can be empty while typing (numeric inputs rule). */
export interface DeckDraft {
  rows: string;
  cols: string;
}

/** Whole number within 1..max, or null when the text is empty or out of range. */
export function parseDimension(text: string, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= 1 && n <= max ? n : null;
}

export function dimensionError(text: string, max: number): string | undefined {
  if (text.trim() === '') return 'Completalo.';
  return parseDimension(text, max) === null ? `Entre 1 y ${max}.` : undefined;
}

/** Size used to draw a deck: the typed value when valid, otherwise the last valid one. */
export function resolveDeck(draft: DeckDraft, lastValid: DeckSize): DeckSize {
  return {
    rows: parseDimension(draft.rows, LAYOUT_LIMITS.rows) ?? lastValid.rows,
    cols: parseDimension(draft.cols, LAYOUT_LIMITS.cols) ?? lastValid.cols,
  };
}
