'use client';

import { SCAN_RESULT_LABELS, type ScanResponse, type ScanResult } from '@boleteria/shared';
import { Check, CircleAlert, type LucideIcon, MapPin, X } from 'lucide-react';
import { type ReactNode } from 'react';
import { describeDeparture, formatDateTime, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { passengerName } from './passenger-filter';

const LOOK: Record<ScanResult, { className: string; icon: LucideIcon }> = {
  OK: { className: 'bg-ok text-on-solid', icon: Check },
  ALREADY_BOARDED: { className: 'bg-signal text-on-signal', icon: CircleAlert },
  WRONG_STOP: { className: 'bg-signal text-on-signal', icon: MapPin },
  WRONG_TRIP: { className: 'bg-bad text-on-solid', icon: X },
  CANCELLED: { className: 'bg-bad text-on-solid', icon: X },
  INVALID: { className: 'bg-bad text-on-solid', icon: X },
};

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[16px]">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="opacity-80">{k}</dt>
          <dd className="font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Solid verdict block of the scanner (docs/DESIGN.md §5.7). */
export function Verdict({
  scan,
  currentStop,
  byCode = false,
}: {
  scan: ScanResponse;
  currentStop: string;
  /** The driver typed the ticket code instead of reading the QR. */
  byCode?: boolean;
}) {
  const { className, icon: Icon } = LOOK[scan.result];
  const t = scan.ticket;
  const doc = t?.docNumber ? `${t.docType ?? ''} ${t.docNumber}`.trim() : 'Sin datos';

  let detail: ReactNode;
  switch (scan.result) {
    case 'OK':
      detail = (
        <>
          <div className="flex items-end gap-4">
            <span className="font-display text-[72px] leading-none font-bold tabular">
              {t!.seatNumber}
            </span>
            <Facts
              items={[
                ['Pasajero', passengerName(t!)],
                ['Doc.', doc],
                ['Baja en', t!.destination],
              ]}
            />
          </div>
          <p>Verificá el documento y marcá a bordo.</p>
        </>
      );
      break;
    case 'ALREADY_BOARDED':
      detail = (
        <>
          <Facts
            items={[
              ['Asiento', `${t!.seatNumber}, ${passengerName(t!)}`],
              [
                'Embarcó',
                [t!.boardedAt && formatTime(t!.boardedAt), t!.boardedStop && `en ${t!.boardedStop}`]
                  .filter(Boolean)
                  .join(' ') || 'Sí',
              ],
            ]}
          />
          <p>Puede ser una copia del boleto. Pedí el documento.</p>
        </>
      );
      break;
    case 'WRONG_TRIP':
      detail = (
        <>
          <Facts
            items={[
              ['Boleto de', describeDeparture(t!.trip.lineCode, t!.trip.departureAt)],
              ['Tramo', `${t!.origin} → ${t!.destination}`],
            ]}
          />
          <p>No puede subir. Derivalo a ventanilla.</p>
        </>
      );
      break;
    case 'WRONG_STOP':
      detail = (
        <>
          <Facts
            items={[
              ['Sube en', t!.origin],
              ['Estás en', currentStop],
              ['Asiento', `${t!.seatNumber}, ${passengerName(t!)}`],
            ]}
          />
          <p>Su tramo empieza en otra parada. Si sube acá, el asiento puede estar vendido antes.</p>
        </>
      );
      break;
    case 'CANCELLED':
      detail = (
        <>
          <Facts
            items={[
              ['Boleto', t!.code],
              ...(t!.cancelledAt
                ? ([['Cancelado', formatDateTime(t!.cancelledAt)]] as [string, string][])
                : []),
            ]}
          />
          <p>No puede subir con este boleto.</p>
        </>
      );
      break;
    default:
      detail = byCode ? (
        <p>No hay un boleto con ese código. Revisá que esté bien escrito.</p>
      ) : (
        <p>El código no es de esta empresa o la firma no coincide.</p>
      );
  }

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col gap-3 rounded-xl p-5 motion-safe:animate-[verdict-pop_180ms_var(--ease)]',
        className,
      )}
    >
      <p className="flex items-center gap-2 font-display text-[34px] leading-none font-bold uppercase">
        <Icon aria-hidden className="size-8 shrink-0" />
        {byCode && scan.result === 'INVALID' ? 'Código no válido' : SCAN_RESULT_LABELS[scan.result]}
      </p>
      {detail}
    </div>
  );
}
