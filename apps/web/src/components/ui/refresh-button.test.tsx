import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchReport } from '@/features/reports/report-query';
import { RefreshButton } from './refresh-button';

function Screen({ load, other }: { load(): Promise<string>; other(): Promise<string> }) {
  const shown = useQuery({ queryKey: ['trips', { page: 1 }], queryFn: load });
  useQuery({ queryKey: ['lines', 'options'], queryFn: other });
  return (
    <>
      <RefreshButton keys={[['trips']]} />
      <p>{shown.data ?? 'nada'}</p>
    </>
  );
}

const mount = (ui: React.ReactNode, client = new QueryClient()) =>
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

afterEach(() => vi.unstubAllGlobals());

describe('RefreshButton', () => {
  it('fetches the queries of the screen again and keeps the data in sight', async () => {
    const load = vi.fn().mockResolvedValueOnce('viejo');
    const other = vi.fn().mockResolvedValue('línea');
    mount(<Screen load={load} other={other} />);
    await screen.findByText('viejo');
    expect(screen.getByText(/^Actualizado \d\d:\d\d$/)).toBeDefined();

    let answer: (v: string) => void = () => undefined;
    load.mockReturnValueOnce(new Promise<string>((r) => (answer = r)));
    const button = screen.getByRole('button', { name: 'Actualizar' });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('true'));
    expect(screen.getByText('viejo')).toBeDefined();
    // A second click while it loads asks nothing.
    fireEvent.click(button);
    answer('nuevo');
    await screen.findByText('nuevo');
    expect(load).toHaveBeenCalledTimes(2);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('asks the API for a fresh report only when it is already on screen', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json('datos')));
    vi.stubGlobal('fetch', fetchMock);
    function Report() {
      const q = useQuery({
        queryKey: ['reports', 'x'],
        queryFn: fetchReport<string>('/reports/x'),
      });
      return (
        <>
          <RefreshButton keys={[['reports']]} />
          {q.data}
        </>
      );
    }
    mount(<Report />);
    await screen.findByText('datos');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const cacheControl = fetchMock.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get('Cache-Control'),
    );
    expect(cacheControl).toEqual([null, 'no-cache']);
  });
});
