import { MAX_PASSENGERS } from '@boleteria/shared';
import type { Metadata } from 'next';
import { SeatSelection } from '@/features/booking/seat-selection';

export const metadata: Metadata = { title: 'Elegí tramo y asientos', robots: { index: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function int(value: string | string[] | undefined): number | null {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export default async function SeatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const raw = await searchParams;
  const from = int(raw.from);
  const to = int(raw.to);
  const passengers = Math.min(int(raw.passengers) ?? 1, MAX_PASSENGERS);
  return (
    <SeatSelection
      key={id}
      tripId={id}
      initialFrom={from && to && from < to ? from : null}
      initialTo={from && to && from < to ? to : null}
      initialPassengers={passengers}
      expired={raw.vencido === '1'}
      initialPurchase={
        typeof raw.compra === 'string' && /^BL-/.test(raw.compra) ? raw.compra : null
      }
    />
  );
}
