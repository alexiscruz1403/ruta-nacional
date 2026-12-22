import { type SearchResult, searchTripsQuerySchema } from '@boleteria/shared';
import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { EmptyState } from '@/components/ui/states';
import { DateBar } from '@/features/search/date-bar';
import { DeparturesBoard } from '@/features/search/departures-board';
import { PendingResults, SearchLink, SearchNavigation } from '@/features/search/search-navigation';
import { RefreshResults } from '@/features/search/refresh-results';
import { TripFinder } from '@/features/search/trip-finder';
import { ApiRequestError, toQuery } from '@/lib/api-client';
import { formatDayLong, plural } from '@/lib/format';
import { serverApi } from '@/lib/server-api';

type Params = Promise<Record<string, string | string[] | undefined>>;

function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function load(searchParams: Params) {
  const raw = await searchParams;
  const parsed = searchTripsQuerySchema.safeParse({
    origin: raw.origin,
    destination: raw.destination,
    date: raw.date,
    passengers: raw.passengers,
  });
  if (!parsed.success) return { query: null, result: null, error: null };
  const query = parsed.data;
  try {
    const result = await serverApi<SearchResult>(`/search/trips${toQuery({ ...query })}`);
    return { query, result, error: null, at: Date.now() };
  } catch (error) {
    return { query, result: null, error: error as ApiRequestError };
  }
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Params;
}): Promise<Metadata> {
  const { result } = await load(searchParams);
  if (!result) return { title: 'Buscar pasajes' };
  return {
    title: `Pasajes de ${result.origin.city} a ${result.destination.city}`,
    description: `Horarios y precios de colectivos de ${result.origin.name} a ${result.destination.name}.`,
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Params }) {
  const { query, result, error, at } = await load(searchParams);
  const hrefFor = (date: string) => `/buscar${toQuery({ ...query, date })}`;

  return (
    <SearchNavigation>
      <section aria-label="Buscador" className="bg-shell text-on-shell">
        <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6">
          <TripFinder
            key={
              query
                ? `${query.origin}-${query.destination}-${query.date}-${query.passengers}`
                : 'empty'
            }
            initial={
              result
                ? {
                    origin: {
                      id: result.origin.stopId,
                      name: result.origin.name,
                      city: result.origin.city,
                    },
                    destination: {
                      id: result.destination.stopId,
                      name: result.destination.name,
                      city: result.destination.city,
                    },
                    date: result.date,
                    passengers: result.passengers,
                  }
                : undefined
            }
          />
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-8 sm:px-6">
        <PendingResults>
          {!query ? (
            <EmptyState title="Elegí origen y destino">
              Completá dónde subís, dónde bajás y la fecha para ver los horarios.
            </EmptyState>
          ) : error ? (
            <Notice
              tone="bad"
              title={
                error.status === 404
                  ? 'No encontramos esas paradas'
                  : 'No pudimos buscar los viajes'
              }
            >
              {error.status === 404
                ? 'Elegí el origen y el destino de nuevo en el buscador.'
                : `${error.message} Probá de nuevo en unos minutos.`}
            </Notice>
          ) : result ? (
            <>
              <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <h1 className="h1">
                    {result.origin.name} <span aria-hidden>→</span>
                    <span className="sr-only">a</span> {result.destination.name}
                  </h1>
                  <p className="text-ink-2">
                    {formatDayLong(result.date)}, {plural(result.passengers, 'pasajero')}
                  </p>
                </div>
                <RefreshResults updatedAt={at} />
              </header>
              <DateBar
                days={result.days}
                current={result.date}
                hrefs={Object.fromEntries(result.days.map((d) => [d.date, hrefFor(d.date)]))}
              />
              {result.trips.length === 0 ? (
                <EmptyState
                  title="No hay viajes ese día"
                  action={
                    <Button variant="line" asChild>
                      <SearchLink href={hrefFor(nextDay(result.date))}>
                        Ver el día siguiente
                      </SearchLink>
                    </Button>
                  }
                >
                  No encontramos salidas de {result.origin.name} a {result.destination.name} para
                  esa fecha. Probá con otro día de la barra.
                </EmptyState>
              ) : (
                <DeparturesBoard trips={result.trips} passengers={result.passengers} />
              )}
            </>
          ) : null}
        </PendingResults>
      </div>
    </SearchNavigation>
  );
}
