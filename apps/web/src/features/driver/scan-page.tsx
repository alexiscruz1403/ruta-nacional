'use client';

import {
  type ScanResponse,
  type TripPassengers,
  offlineScan,
  ticketCodeFrom,
} from '@boleteria/shared';
import { useMutation } from '@tanstack/react-query';
import { type IScannerError } from '@yudiel/react-qr-scanner';
import { Check, Keyboard, ScanLine, UserSearch } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { ErrorState } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { useTripPassengers } from './driver-api';
import { useSetBoarding } from './offline-provider';
import { DriverHeader } from './driver-header';
import { passengerName } from './passenger-filter';
import { cameraErrorText } from './camera-errors';
import { useCurrentStop } from './use-current-stop';
import { Verdict } from './verdict';

/** A verdict made without signal, against the trip's saved list. */
type ScanResult = ScanResponse & { offline?: boolean };

const QrReader = dynamic(() => import('./qr-reader'), {
  ssr: false,
  loading: () => <div aria-hidden className="skeleton aspect-square w-full rounded-xl" />,
});

/** `/driver/viajes/[id]/escanear`: read, verdict, confirm boarding (docs/DESIGN.md §5.7). */
export function ScanPage({ tripId }: { tripId: string }) {
  const query = useTripPassengers(tripId);
  return query.isPending ? (
    <>
      <DriverHeader title="Escanear boleto" back={`/driver/viajes/${tripId}`} />
      <div aria-busy="true" aria-label="Cargando" className="flex flex-col gap-3 px-4 py-5">
        <div className="skeleton h-[52px] rounded-md" />
        <div className="skeleton aspect-square w-full rounded-xl" />
      </div>
    </>
  ) : query.isError ? (
    <>
      <DriverHeader title="Escanear boleto" back={`/driver/viajes/${tripId}`} />
      <main id="contenido" tabIndex={-1} className="px-4 py-5">
        <Sheet>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Sheet>
      </main>
    </>
  ) : (
    <Scan tripId={tripId} data={query.data} />
  );
}

function Scan({ tripId, data }: { tripId: string; data: TripPassengers }) {
  const [stopOrder, setStop] = useCurrentStop(
    tripId,
    data.stops.map((s) => s.stopOrder),
    data.currentStopOrder,
  );
  const [result, setResult] = useState<ScanResult | null>(null);
  const [byCode, setByCode] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const setBoarding = useSetBoarding(tripId);
  const scan = useMutation({
    networkMode: 'always',
    mutationFn: async (qr: string): Promise<ScanResult> => {
      if (navigator.onLine) {
        try {
          return await api<ScanResponse>(`/trips/${tripId}/scan`, {
            method: 'POST',
            json: { qr, stopOrder },
          });
        } catch (e) {
          if (!(e instanceof ApiRequestError && e.status === 0)) throw e;
        }
      }
      // No signal: the QR is looked up in the saved list; the API checks its signature later.
      return { ...offlineScan(data, qr, stopOrder!, new Date()), offline: true };
    },
    onSuccess: (res) => {
      setResult(res);
      setManual('');
      if (res.result === 'OK') navigator.vibrate?.(40);
      top.current?.scrollIntoView({ block: 'start' });
    },
  });
  if (stopOrder === null) return null;
  const stopName = data.stops.find((s) => s.stopOrder === stopOrder)?.name ?? '';
  const open = data.closedReason === null;

  const read = (text: string) => {
    // One read at a time; the verdict stays until "Escanear otro".
    if (result || scan.isPending || !open) return;
    setByCode(ticketCodeFrom(text) !== null);
    scan.mutate(text);
  };

  const board = () => {
    const t = result?.ticket;
    if (!t) return;
    setBoarding.mutate(
      { code: t.code, status: 'BOARDED', stopOrder },
      {
        onSuccess: (res) => {
          navigator.vibrate?.(40);
          toast('A bordo', {
            description: `Asiento ${t.seatNumber}, ${passengerName(t)}.${res.queued ? ' Se envía cuando vuelva la señal.' : ''}`,
          });
          setResult(null);
        },
      },
    );
  };

  const submitManual = (e: FormEvent) => {
    e.preventDefault();
    if (manual.trim()) read(manual);
  };

  return (
    <>
      <DriverHeader
        title="Escanear boleto"
        sub={`En ${stopName}`}
        back={`/driver/viajes/${tripId}`}
      />
      <main id="contenido" tabIndex={-1} className="flex flex-col gap-3 px-4 py-5">
        <div ref={top} className="scroll-mt-20" />
        <label htmlFor="scan-stop" className="text-[13px] font-semibold text-ink-2">
          Estás en
        </label>
        <Select
          id="scan-stop"
          value={stopOrder}
          onChange={(e) => {
            setStop(Number(e.target.value));
            setResult(null);
          }}
          className="-mt-1.5 h-[52px] text-[17px] font-semibold"
        >
          {data.stops.map((s) => (
            <option key={s.stopOrder} value={s.stopOrder}>
              {s.name}
            </option>
          ))}
        </Select>

        {!open ? (
          <Notice tone="warn" title="Embarque cerrado">
            {data.closedReason}
          </Notice>
        ) : result ? (
          <>
            <Verdict scan={result} currentStop={stopName} byCode={byCode} />
            {result.offline ? (
              <Notice tone="info" title="Verificado sin conexión">
                {result.ticket
                  ? 'El boleto está en la lista guardada de este viaje. La firma del QR se confirma cuando vuelva la señal.'
                  : 'No está en la lista guardada de este viaje. Sin señal no podemos saber si es de otro viaje: pedí el código o buscalo por nombre.'}
              </Notice>
            ) : null}
            {setBoarding.isError ? (
              <Notice tone="bad" title="No pudimos marcarlo a bordo">
                {setBoarding.error instanceof ApiRequestError
                  ? setBoarding.error.message
                  : 'Probá de nuevo.'}
              </Notice>
            ) : null}
            {result.result === 'OK' ? (
              <Button size="xxl" loading={setBoarding.isPending} onClick={board}>
                <Check aria-hidden />
                {setBoarding.isPending ? 'Guardando…' : 'Marcar a bordo'}
              </Button>
            ) : result.result === 'WRONG_STOP' ? (
              <Button size="xxl" variant="line" loading={setBoarding.isPending} onClick={board}>
                {setBoarding.isPending ? 'Guardando…' : 'Dejar subir igual'}
              </Button>
            ) : null}
            <Button
              variant="line"
              size="lg"
              className="w-full"
              onClick={() => {
                setBoarding.reset();
                setResult(null);
              }}
            >
              <ScanLine aria-hidden />
              Escanear otro
            </Button>
          </>
        ) : cameraError ? (
          <Notice tone="warn" title="No pudimos abrir la cámara">
            {cameraError} Mientras tanto, ingresá el código a mano.
          </Notice>
        ) : (
          <QrReader
            paused={scan.isPending}
            onRead={read}
            onError={(error: IScannerError) => {
              setCameraError(cameraErrorText(error));
              setManualOpen(true);
            }}
          />
        )}

        {scan.isError ? (
          <Notice tone="bad" title="No pudimos validar el boleto">
            {scan.error instanceof ApiRequestError ? scan.error.message : 'Revisá tu conexión.'}
          </Notice>
        ) : null}

        {open && !result ? (
          manualOpen ? (
            <form
              onSubmit={submitManual}
              className="flex flex-col gap-3 rounded-lg border border-rule bg-paper p-4"
            >
              <Field
                label="Código del boleto"
                hint="Escribí el código impreso en el boleto, por ejemplo TK-4Q8Z2M. También podés pegar el enlace del QR."
              >
                {(p) => (
                  <Input
                    {...p}
                    value={manual}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(e) => setManual(e.target.value)}
                    className="h-12"
                  />
                )}
              </Field>
              <Button type="submit" size="lg" loading={scan.isPending} disabled={!manual.trim()}>
                {scan.isPending ? 'Validando…' : 'Validar'}
              </Button>
            </form>
          ) : (
            <Button
              variant="quiet"
              size="lg"
              className="w-full"
              onClick={() => setManualOpen(true)}
            >
              <Keyboard aria-hidden />
              Ingresar el código a mano
            </Button>
          )
        ) : null}

        <Button asChild variant="quiet" size="lg" className="w-full">
          <Link href={`/driver/viajes/${tripId}/pasajeros`}>
            <UserSearch aria-hidden />
            Sin QR: buscar por nombre o DNI
          </Link>
        </Button>
      </main>
    </>
  );
}
