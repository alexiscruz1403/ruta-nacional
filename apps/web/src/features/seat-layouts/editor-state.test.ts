import { describe, expect, it } from 'vitest';
import {
  aisleColumn,
  cellKey,
  cellsFromSeats,
  dimensionError,
  fillDeck,
  numbersByCell,
  paint,
  resolveDeck,
  strokeTarget,
  toSeatCells,
} from './editor-state';

const decks = [{ rows: 2, cols: 5 }];

describe('seat layout editor state', () => {
  it('fills a deck leaving the middle aisle', () => {
    const cells = fillDeck(new Map(), decks[0]!, 1, 'SEMI_CAMA');
    expect(cells.size).toBe(8);
    expect(cells.has(cellKey(1, 1, 3))).toBe(false);
    expect(aisleColumn(4)).toBeNull();
  });

  it('paints and empties cells', () => {
    let cells = paint(new Map(), cellKey(1, 1, 1), 'CAMA');
    expect(cells.get(cellKey(1, 1, 1))).toBe('CAMA');
    cells = paint(cells, cellKey(1, 1, 1), null);
    expect(cells.size).toBe(0);
  });

  it('pressing a seat of the same type empties it, anything else paints', () => {
    expect(strokeTarget('CAMA', 'CAMA')).toBeNull();
    expect(strokeTarget('SEMI_CAMA', 'CAMA')).toBe('CAMA');
    expect(strokeTarget(null, 'ESPECIAL')).toBe('ESPECIAL');
  });

  it('numbers in reading order and ignores cells outside the grid', () => {
    const cells = cellsFromSeats([
      { deck: 1, row: 2, col: 1, seatType: 'CAMA' },
      { deck: 1, row: 1, col: 5, seatType: 'CAMA' },
      { deck: 1, row: 3, col: 1, seatType: 'CAMA' },
    ]);
    const numbers = numbersByCell(cells, decks);
    expect(numbers.get(cellKey(1, 1, 5))).toBe(1);
    expect(numbers.get(cellKey(1, 2, 1))).toBe(2);
    expect(numbers.has(cellKey(1, 3, 1))).toBe(false);
    expect(toSeatCells(cells, decks)).toHaveLength(2);
  });

  it('uses the size of each deck', () => {
    const cells = cellsFromSeats([
      { deck: 1, row: 1, col: 5, seatType: 'CAMA' },
      { deck: 2, row: 1, col: 5, seatType: 'CAMA' },
    ]);
    const sizes = [
      { rows: 2, cols: 4 },
      { rows: 2, cols: 5 },
    ];
    expect(toSeatCells(cells, sizes)).toEqual([{ deck: 2, row: 1, col: 5, seatType: 'CAMA' }]);
  });

  it('lets a size field be emptied and keeps the last valid size to draw', () => {
    expect(dimensionError('', 30)).toBe('Completalo.');
    expect(dimensionError('31', 30)).toBe('Entre 1 y 30.');
    expect(dimensionError('0', 30)).toBe('Entre 1 y 30.');
    expect(dimensionError('12', 30)).toBeUndefined();
    expect(resolveDeck({ rows: '', cols: '4' }, { rows: 11, cols: 5 })).toEqual({
      rows: 11,
      cols: 4,
    });
  });
});
