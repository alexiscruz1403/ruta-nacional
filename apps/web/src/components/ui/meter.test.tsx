import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Meter } from './meter';

describe('Meter', () => {
  it('shows the whole percent and exposes it as a meter', () => {
    render(<Meter value={0.456} label="Ocupación" />);
    const meter = screen.getByRole('meter', { name: 'Ocupación' });
    expect(meter).toHaveAttribute('aria-valuenow', '46');
    expect(screen.getByText('46 %')).toBeInTheDocument();
  });

  it('switches to the second series when full', () => {
    const { container } = render(<Meter value={1} label="Ocupación" />);
    expect(container.querySelector('.bg-series-2')).not.toBeNull();
  });
});
