import { type SeatCell, type SeatType, numberSeats } from '@boleteria/shared';

/** Paint tool of the editor: a seat type or the eraser (empty / aisle). */
export type Tool = SeatType | 'EMPTY';

export interface GridSize {
  decks: number;
  rows: number;
  cols: number;
}

/** Painted cells by position ("deck-row-col"). */
export type Cells = ReadonlyMap<string, SeatType>;

export const cellKey = (deck: number, row: number, col: number) => `${deck}-${row}-${col}`;

export function cellsFromSeats(seats: readonly SeatCell[]): Map<string, SeatType> {
  return new Map(seats.map((s) => [cellKey(s.deck, s.row, s.col), s.seatType]));
}

export function paint(cells: Cells, key: string, tool: Tool): Map<string, SeatType> {
  const next = new Map(cells);
  if (tool === 'EMPTY') next.delete(key);
  else next.set(key, tool);
  return next;
}

/** Cells inside the grid, as the list the API expects. Cells left out by a resize are dropped. */
export function toSeatCells(cells: Cells, size: GridSize): SeatCell[] {
  const result: SeatCell[] = [];
  for (const [key, seatType] of cells) {
    const [deck, row, col] = key.split('-').map(Number) as [number, number, number];
    if (deck <= size.decks && row <= size.rows && col <= size.cols) {
      result.push({ deck, row, col, seatType });
    }
  }
  return result;
}

/** Seat number by position, numbered in reading order like the API does. */
export function numbersByCell(cells: Cells, size: GridSize): Map<string, number> {
  return new Map(
    numberSeats(toSeatCells(cells, size)).map((s) => [cellKey(s.deck, s.row, s.col), s.seatNumber]),
  );
}

/** Column left empty as the aisle: the middle one (3 of 5, 2 of 3); none for even widths. */
export function aisleColumn(cols: number): number | null {
  return cols % 2 === 1 && cols >= 3 ? (cols + 1) / 2 : null;
}

/** Fills a whole deck with the tool, leaving the aisle column empty. */
export function fillDeck(
  cells: Cells,
  size: GridSize,
  deck: number,
  tool: Tool,
): Map<string, SeatType> {
  const next = new Map(cells);
  const aisle = aisleColumn(size.cols);
  for (let row = 1; row <= size.rows; row++) {
    for (let col = 1; col <= size.cols; col++) {
      const key = cellKey(deck, row, col);
      if (tool === 'EMPTY' || col === aisle) next.delete(key);
      else next.set(key, tool);
    }
  }
  return next;
}
