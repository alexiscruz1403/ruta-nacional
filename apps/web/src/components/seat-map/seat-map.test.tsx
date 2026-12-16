import { type TripSeat } from '@boleteria/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SeatMap } from './seat-map';

const seat = (number: number, state: TripSeat['state'], deck = 1): TripSeat => ({
  number,
  deck,
  row: number,
  col: 1,
  type: number === 1 ? 'CAMA' : 'SEMI_CAMA',
  state,
});

const seats = [seat(1, 'FREE'), seat(2, 'HELD'), seat(3, 'SOLD'), seat(4, 'FREE', 2)];
const decks = [
  { rows: 3, cols: 1 },
  { rows: 4, cols: 1 },
];

describe('SeatMap', () => {
  it('labels each seat with its number, type and state for the segment', () => {
    render(<SeatMap decks={decks} seats={seats} selected={new Set([1])} onToggle={() => {}} />);
    expect(screen.getByRole('button', { name: 'Asiento 1, cama, elegido' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Asiento 2, semicama, en reserva' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      screen.getByRole('button', { name: 'Asiento 3, semicama, vendido en este tramo' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Vendido en este tramo')).toBeVisible();
  });

  it('only reports free seats and switches decks', async () => {
    const onToggle = vi.fn();
    render(<SeatMap decks={decks} seats={seats} selected={new Set()} onToggle={onToggle} />);
    await userEvent.click(screen.getByRole('button', { name: /Asiento 2,/ }));
    await userEvent.click(screen.getByRole('button', { name: /Asiento 3,/ }));
    expect(onToggle).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Asiento 1,/ }));
    expect(onToggle).toHaveBeenCalledWith(1);

    expect(screen.queryByRole('button', { name: /Asiento 4,/ })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Planta alta' }));
    expect(screen.getByRole('button', { name: 'Asiento 4, semicama, libre' })).toBeVisible();
  });
});
