import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiStatus } from './api-status';

function renderStatus() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiStatus />
    </QueryClientProvider>,
  );
}

function mockFetch(...responses: Response[]) {
  const fn = vi.fn<typeof fetch>();
  for (const r of responses) fn.mockResolvedValueOnce(r);
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('ApiStatus', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the loading state and then the API as available', async () => {
    mockFetch(json(200, { status: 'ok', db: 'ok', uptime: 3 }));
    renderStatus();
    expect(screen.getByText('Consultando el estado del sistema…')).toBeInTheDocument();
    expect(await screen.findByText('API disponible, base de datos conectada')).toBeInTheDocument();
  });

  it('shows the API message on error and retries', async () => {
    const fetchMock = mockFetch(
      json(503, {
        statusCode: 503,
        error: 'Service Unavailable',
        message: 'La base de datos no responde.',
      }),
      json(200, { status: 'ok', db: 'ok', uptime: 3 }),
    );
    renderStatus();
    expect(await screen.findByText('La base de datos no responde.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('API disponible, base de datos conectada')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
