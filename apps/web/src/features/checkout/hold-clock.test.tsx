import { act, render, screen } from '@testing-library/react';
import { HoldClock } from './hold-clock';

describe('HoldClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('counts down from the server expiry, announces the last minutes and expires once', () => {
    const onExpire = vi.fn();
    render(<HoldClock expiresAt="2026-12-15T12:02:05Z" onExpire={onExpire} />);
    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('2:05');
    expect(timer.className).not.toContain('text-signal');

    act(() => vi.advanceTimersByTime(6_000));
    expect(timer).toHaveTextContent('1:59');
    expect(timer.className).toContain('text-signal');
    expect(screen.getByText('Te quedan 2 minutos de reserva.')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Te queda 1 minuto de reserva.')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(120_000));
    expect(timer).toHaveTextContent('0:00');
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});
