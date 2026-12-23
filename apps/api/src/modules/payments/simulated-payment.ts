/** Payments of the demo's simulated buyers: Mercado Pago never heard of them. */
export const SIMULATED_PAYMENT = { simulated: true } as const;

export const isSimulatedPayment = (raw: unknown): boolean =>
  (raw as { simulated?: unknown } | null)?.simulated === true;
