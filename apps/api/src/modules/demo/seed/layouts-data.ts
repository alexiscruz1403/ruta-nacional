import { type DeckSize, type SeatCell, type SeatType } from '@boleteria/shared';
import { type LayoutName } from './network-data';

/** Seats of each row in the given columns; the columns left out are the aisle. */
function seatRows(
  deck: number,
  [fromRow, toRow]: readonly [number, number],
  cols: readonly number[],
  seatType: SeatType,
): SeatCell[] {
  const cells: SeatCell[] = [];
  for (let row = fromRow; row <= toRow; row++) {
    for (const col of cols) cells.push({ deck, row, col, seatType });
  }
  return cells;
}

const TWO_AND_TWO = [1, 2, 4, 5] as const;
const TWO_AND_ONE = [1, 2, 4] as const;

export interface LayoutData {
  name: LayoutName;
  decks: readonly DeckSize[];
  seats: readonly SeatCell[];
  /** Real models with that seating. */
  models: readonly (readonly [brand: string, model: string])[];
}

export const LAYOUTS: readonly LayoutData[] = [
  {
    name: 'Semicama 44',
    decks: [{ rows: 11, cols: 5 }],
    seats: seatRows(1, [1, 11], TWO_AND_TWO, 'SEMI_CAMA'),
    models: [
      ['Mercedes-Benz', 'O500 RSD'],
      ['Scania', 'K410 IB'],
      ['Volvo', 'B450R'],
    ],
  },
  {
    name: 'Doble piso 60',
    decks: [
      { rows: 3, cols: 5 },
      { rows: 12, cols: 5 },
    ],
    seats: [
      ...seatRows(1, [1, 3], TWO_AND_TWO, 'CAMA'),
      ...seatRows(2, [1, 1], TWO_AND_TWO, 'ESPECIAL'),
      ...seatRows(2, [2, 12], TWO_AND_TWO, 'SEMI_CAMA'),
    ],
    models: [
      ['Marcopolo', 'Paradiso G8 1800 DD'],
      ['Scania', 'K440 DD'],
      ['Volvo', 'B450R DD'],
    ],
  },
  {
    name: 'Cama ejecutivo 27',
    decks: [{ rows: 9, cols: 4 }],
    seats: seatRows(1, [1, 9], TWO_AND_ONE, 'CAMA'),
    models: [
      ['Metalsur', 'Starbus 3'],
      ['Marcopolo', 'Paradiso G8 1200'],
    ],
  },
  {
    // Cama downstairs, a few especial at the front of the upper deck and semicama behind.
    name: 'Mixto 49',
    decks: [
      { rows: 3, cols: 4 },
      { rows: 10, cols: 5 },
    ],
    seats: [
      ...seatRows(1, [1, 3], TWO_AND_ONE, 'CAMA'),
      ...seatRows(2, [1, 2], TWO_AND_TWO, 'ESPECIAL'),
      ...seatRows(2, [3, 10], TWO_AND_TWO, 'SEMI_CAMA'),
    ],
    models: [
      ['Metalsur', 'Starbus 405 DP'],
      ['Saldivia', 'Aries 405'],
    ],
  },
  {
    // Two and one, and a full last row.
    name: 'Minibús 19',
    decks: [{ rows: 6, cols: 4 }],
    seats: [
      ...seatRows(1, [1, 5], TWO_AND_ONE, 'SEMI_CAMA'),
      ...seatRows(1, [6, 6], [1, 2, 3, 4], 'SEMI_CAMA'),
    ],
    models: [['Mercedes-Benz', 'Sprinter 516']],
  },
  {
    // The most expensive one: single seats by the windows upstairs.
    name: 'Cama suite 22',
    decks: [
      { rows: 2, cols: 4 },
      { rows: 8, cols: 4 },
    ],
    seats: [
      ...seatRows(1, [1, 2], TWO_AND_ONE, 'ESPECIAL'),
      ...seatRows(2, [1, 8], [1, 4], 'CAMA'),
    ],
    models: [['Marcopolo', 'Paradiso G8 1800 DD Suite']],
  },
];
