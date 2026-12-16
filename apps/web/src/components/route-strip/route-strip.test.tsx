import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouteStrip } from './route-strip';

const stops = ['Retiro', 'Rosario', 'Córdoba'].map((name, i) => ({
  key: String(i),
  name,
  detail: `0${i}:00`,
}));

describe('RouteStrip', () => {
  it('is an image with the segment in its label when it is not interactive', () => {
    render(<RouteStrip stops={stops} label="Recorrido: tramo Retiro a Córdoba" />);
    expect(screen.getByRole('img', { name: 'Recorrido: tramo Retiro a Córdoba' })).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('in pick mode marks the ends as pressed and reports the touched stop', async () => {
    const onPick = vi.fn();
    render(
      <RouteStrip
        stops={stops}
        label="Elegí el tramo"
        segment={{ from: 1, to: 2 }}
        onPick={onPick}
        canPick={(i) => i !== 0}
      />,
    );
    expect(screen.getByRole('group', { name: 'Elegí el tramo' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Rosario, 01:00' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Córdoba, 02:00' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Retiro, 00:00' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Córdoba, 02:00' }));
    expect(onPick).toHaveBeenCalledWith(2);
  });
});
