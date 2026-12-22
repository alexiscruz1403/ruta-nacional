'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  DOC_TYPES,
  DOC_TYPE_LABELS,
  type PassengersForm,
  type PurchaseDetail,
  passengersFormSchema,
} from '@boleteria/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { type FieldErrors, useForm } from 'react-hook-form';
import { StepBack, StepsBar } from '@/components/purchase-steps';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiRequestError, api } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form';
import { formatArrivalText, formatMoney, formatTime, plural } from '@/lib/format';
import { clearPassengersDraft, readPassengersDraft, savePassengersDraft } from './active-hold';
import { HoldClock } from './hold-clock';
import { CheckoutGrid } from './checkout-grid';
import { PurchaseAside } from './purchase-aside';
import { PurchaseState } from './purchase-state';
import { purchaseKey, searchUrl, seatsUrl, usePurchase } from './use-purchase';

const select =
  'h-[42px] w-full rounded-md border border-rule-2 bg-paper px-3 text-[15px] text-ink hover:border-ink-3 aria-[invalid=true]:border-bad';

function flatten(errors: FieldErrors<PassengersForm>, labels: Record<string, string>) {
  const out: { path: string; text: string }[] = [];
  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== 'object') return;
    const message = (node as { message?: unknown }).message;
    if (typeof message === 'string' && path) {
      out.push({ path, text: `${labels[path] ?? 'Dato'}: ${message}` });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === 'ref' || key === 'type') continue;
      walk(child, path ? `${path}.${key}` : key);
    }
  };
  walk(errors, '');
  // Same order as the form.
  const order = Object.keys(labels);
  return out.sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
}

/** Passengers step (docs/DESIGN.md §6.1): contact first, then one fieldset per seat. */
export function PassengersStep({ code }: { code: string }) {
  const { query, purchase, onExpire } = usePurchase(code);
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6">
      <StepsBar
        current={3}
        back={purchase ? seatsUrl(purchase, 'kept') : undefined}
        hrefs={purchase ? { 1: searchUrl(purchase), 2: seatsUrl(purchase, 'kept') } : undefined}
      />
      {purchase && purchase.status === 'PENDING_PAYMENT' ? (
        <PassengersFormView purchase={purchase} onExpire={onExpire} />
      ) : (
        <PurchaseState query={query} />
      )}
    </div>
  );
}

function PassengersFormView({
  purchase,
  onExpire,
}: {
  purchase: PurchaseDetail;
  onExpire(): void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const withSession = purchase.ownedByAccount;
  const summaryRef = useRef<HTMLDivElement>(null);
  const [general, setGeneral] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ path: string; text: string }[]>([]);

  const tickets = [...purchase.tickets].sort((a, b) => a.seatNumber - b.seatNumber);
  // What was typed and not saved yet wins over what the server has (the buyer may have gone
  // back to the map in between); by position, since a change of seats renews the tickets.
  const [draft] = useState(() =>
    typeof window === 'undefined' ? null : readPassengersDraft<PassengersForm>(purchase.code),
  );
  const form = useForm<PassengersForm>({
    resolver: zodResolver(passengersFormSchema(withSession)),
    // The error summary takes the focus instead (docs/DESIGN.md §6.1).
    shouldFocusError: false,
    defaultValues: {
      buyerEmail: withSession ? '' : draft?.buyerEmail || (purchase.buyerEmail ?? ''),
      passengers: tickets.map((t, i) => {
        const typed = draft?.passengers?.[i];
        return {
          ticketCode: t.code,
          firstName: typed?.firstName || (t.passenger?.firstName ?? ''),
          lastName: typed?.lastName || (t.passenger?.lastName ?? ''),
          docType: typed?.docType || (t.passenger?.docType ?? 'DNI'),
          docNumber: typed?.docNumber || (t.passenger?.docNumber ?? ''),
        };
      }),
    },
  });
  const { errors, isSubmitting } = form.formState;
  // Saving lasts until the summary is ready.
  const [navigating, startNavigation] = useTransition();
  const saving = isSubmitting || navigating;

  const labels: Record<string, string> = {
    buyerEmail: 'Email',
  };
  tickets.forEach((t, i) => {
    labels[`passengers.${i}.firstName`] = `Asiento ${t.seatNumber}, nombre`;
    labels[`passengers.${i}.lastName`] = `Asiento ${t.seatNumber}, apellido`;
    labels[`passengers.${i}.docType`] = `Asiento ${t.seatNumber}, tipo de documento`;
    labels[`passengers.${i}.docNumber`] = `Asiento ${t.seatNumber}, número de documento`;
  });

  // Focus the error summary each time it is shown.
  useEffect(() => {
    if (summary.length > 0) summaryRef.current?.focus();
  }, [summary]);

  const onSubmit = form.handleSubmit(
    async (values) => {
      setGeneral(null);
      setSummary([]);
      try {
        const updated = await api<PurchaseDetail>(
          `/purchases/${encodeURIComponent(purchase.code)}/passengers`,
          {
            method: 'PUT',
            json: {
              buyerEmail: withSession ? undefined : values.buyerEmail,
              passengers: values.passengers,
            },
          },
        );
        queryClient.setQueryData(purchaseKey(purchase.code), updated);
        clearPassengersDraft(purchase.code);
        startNavigation(() => router.push(`/checkout/${purchase.code}/resumen`));
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 409) {
          router.replace(seatsUrl(purchase, 'expired'));
          return;
        }
        const message = applyApiErrors(e, form.setError);
        if (message) setGeneral(message);
        else setSummary(flatten(form.formState.errors, labels));
      }
    },
    (invalid) => setSummary(flatten(invalid, labels)),
  );

  const fillMe = (checked: boolean) => {
    if (!user) return;
    const [first = '', ...rest] = user.fullName.trim().split(/\s+/);
    form.setValue('passengers.0.firstName', checked ? first : '', { shouldDirty: true });
    form.setValue('passengers.0.lastName', checked ? rest.join(' ') : '', { shouldDirty: true });
    if (checked) form.setFocus('passengers.0.docNumber');
  };

  const origin = purchase.origin.name;
  const destination = purchase.destination.name;

  return (
    <CheckoutGrid
      clock={<HoldClock expiresAt={purchase.expiresAt} onExpire={onExpire} />}
      aside={
        <PurchaseAside
          title={
            <>
              <p className="font-semibold">
                {origin} a {destination}
              </p>
              <p className="text-[13px] text-ink-3">
                {purchase.trip.lineCode}, sale {formatTime(purchase.segmentDepartureAt)} y llega{' '}
                {formatArrivalText(purchase.segmentDepartureAt, purchase.segmentArrivalAt)}
              </p>
            </>
          }
          lines={tickets.map((t) => ({
            label: `Asiento ${t.seatNumber}`,
            value: formatMoney(t.price),
          }))}
          total={purchase.total}
        >
          <Button asChild variant="line" className="w-full">
            <Link href={seatsUrl(purchase, 'kept')}>Cambiar asientos</Link>
          </Button>
          <p className="text-center text-[13px] text-ink-3">
            {plural(tickets.length, 'asiento')} reservados para vos.
          </p>
        </PurchaseAside>
      }
    >
      <form
        noValidate
        onSubmit={onSubmit}
        // Keep what is typed for this tab, so going back and forth does not lose it.
        onChange={() => savePassengersDraft(purchase.code, form.getValues())}
        className="flex flex-col gap-6"
      >
        <header className="flex flex-col gap-1">
          <h1 className="h1">Pasajeros</h1>
          <p className="text-ink-2">
            Cargá los datos tal como figuran en el documento: el chofer los controla al subir.
          </p>
        </header>
        {summary.length > 0 ? (
          <Notice ref={summaryRef} tone="bad" title="Revisá estos datos">
            <ul className="mt-1 list-disc pl-5">
              {summary.map((s) => (
                <li key={s.path}>
                  <button
                    type="button"
                    className="text-left underline"
                    onClick={() => form.setFocus(s.path as Parameters<typeof form.setFocus>[0])}
                  >
                    {s.text}
                  </button>
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {general ? (
          <Notice tone="bad" title="No pudimos guardar los pasajeros">
            {general}
          </Notice>
        ) : null}

        <fieldset className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5">
          <legend className="px-1 font-display text-[20px] font-bold uppercase">
            Tus datos de contacto
          </legend>
          {withSession ? (
            <p className="text-ink-2">
              Te mandamos los boletos a <strong className="text-ink">{purchase.buyerEmail}</strong>,
              el email de tu cuenta.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Email"
                error={errors.buyerEmail?.message}
                hint="Ahí te mandamos los boletos. No hace falta crear una cuenta."
              >
                {(p) => (
                  <Input
                    type="email"
                    autoComplete="email"
                    {...p}
                    {...form.register('buyerEmail')}
                  />
                )}
              </Field>
            </div>
          )}
        </fieldset>

        {tickets.map((t, i) => {
          const e = errors.passengers?.[i];
          return (
            <fieldset
              key={t.code}
              className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5"
            >
              <legend className="px-1 font-display text-[20px] font-bold uppercase">
                Asiento {t.seatNumber}
              </legend>
              {i === 0 && withSession && user ? (
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--act)]"
                    onChange={(ev) => fillMe(ev.target.checked)}
                  />
                  Viajo yo
                </label>
              ) : null}
              <input type="hidden" {...form.register(`passengers.${i}.ticketCode`)} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre" error={e?.firstName?.message}>
                  {(p) => (
                    <Input
                      autoComplete={i === 0 ? 'given-name' : 'off'}
                      {...p}
                      {...form.register(`passengers.${i}.firstName`)}
                    />
                  )}
                </Field>
                <Field label="Apellido" error={e?.lastName?.message}>
                  {(p) => (
                    <Input
                      autoComplete={i === 0 ? 'family-name' : 'off'}
                      {...p}
                      {...form.register(`passengers.${i}.lastName`)}
                    />
                  )}
                </Field>
                <Field label="Tipo de documento" error={e?.docType?.message}>
                  {(p) => (
                    <select className={select} {...p} {...form.register(`passengers.${i}.docType`)}>
                      {DOC_TYPES.map((d) => (
                        <option key={d} value={d}>
                          {DOC_TYPE_LABELS[d]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Número de documento" error={e?.docNumber?.message}>
                  {(p) => (
                    <Input
                      autoComplete="off"
                      {...p}
                      {...form.register(`passengers.${i}.docNumber`)}
                    />
                  )}
                </Field>
              </div>
            </fieldset>
          );
        })}

        <div className="flex flex-wrap justify-between gap-3">
          <StepBack href={seatsUrl(purchase, 'kept')} className="h-12" />
          <Button type="submit" size="lg" needsConnection loading={saving}>
            {saving ? 'Guardando…' : 'Ver el resumen'}
          </Button>
        </div>
      </form>
    </CheckoutGrid>
  );
}
