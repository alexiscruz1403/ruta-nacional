import { describe, expect, it } from 'vitest';
import {
  aisleColumn,
  cellKey,
  cellsFromSeats,
  fillDeck,
  numbersByCell,
  paint,
  toSeatCells,
} from './editor-state';

const size = { decks: 1, rows: 2, cols: 5 };

describe('seat layout editor state', () => {
  it('fills a deck leaving the middle aisle', () => {
    const cells = fillDeck(new Map(), size, 1, 'SEMI_CAMA');
    expect(cells.size).toBe(8);
    expect(cells.has(cellKey(1, 1, 3))).toBe(false);
    expect(aisleColumn(4)).toBeNull();
  });

  it('paints and erases cells', () => {
    let cells = paint(new Map(), cellKey(1, 1, 1), 'CAMA');
    expect(cells.get(cellKey(1, 1, 1))).toBe('CAMA');
    cells = paint(cells, cellKey(1, 1, 1), 'EMPTY');
    expect(cells.size).toBe(0);
  });

  it('numbers in reading order and ignores cells outside the grid', () => {
    const cells = cellsFromSeats([
      { deck: 1, row: 2, col: 1, seatType: 'CAMA' },
      { deck: 1, row: 1, col: 5, seatType: 'CAMA' },
      { deck: 1, row: 3, col: 1, seatType: 'CAMA' },
    ]);
    const numbers = numbersByCell(cells, size);
    expect(numbers.get(cellKey(1, 1, 5))).toBe(1);
    expect(numbers.get(cellKey(1, 2, 1))).toBe(2);
    expect(numbers.has(cellKey(1, 3, 1))).toBe(false);
    expect(toSeatCells(cells, size)).toHaveLength(2);
  });
});
