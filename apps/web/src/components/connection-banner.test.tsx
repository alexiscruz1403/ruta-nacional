import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './ui/button';
import { ConnectionBanner } from './connection-banner';
import { TableSkeleton } from './ui/states';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({ refresh: vi.fn() }),
}));

function go(event: 'online' | 'offline') {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(event === 'online');
  act(() => {
    window.dispatchEvent(new Event(event));
  });
}

afterEach(() => {
  go('online');
  vi.restoreAllMocks();
});

describe('without connection', () => {
  it('says so and brings the data up to date when it is back', async () => {
    const queryFn = vi.fn(() => Promise.resolve('data'));
    function Data() {
      const query = useQuery({ queryKey: ['x'], queryFn, staleTime: Infinity });
      return <p>{query.data}</p>;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConnectionBanner />
        <Data />
      </QueryClientProvider>,
    );
    await screen.findByText('data');
    expect(screen.queryByTestId('connection-banner')).toBeNull();

    go('offline');
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión.');
    expect(queryFn).toHaveBeenCalledTimes(1);

    go('online');
    expect(screen.getByRole('status')).toHaveTextContent('Conexión recuperada.');
    await waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('connection-banner')).toBeNull(), {
      timeout: 4_000,
    });
  });

  it('turns off only the buttons that need it', () => {
    render(
      <>
        <Button needsConnection>Guardar</Button>
        <Button>Cancelar</Button>
      </>,
    );
    go('offline');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
    go('online');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled();
  });

  it('replaces the skeletons, which would never end', () => {
    render(<TableSkeleton />);
    expect(screen.getByLabelText('Cargando')).toBeInTheDocument();
    go('offline');
    expect(screen.queryByLabelText('Cargando')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Sin conexión' })).toBeInTheDocument();
  });
});
