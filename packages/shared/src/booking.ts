import { z } from 'zod';
import { emailSchema, requiredText } from './common';
import { type CancellationPolicy, type PurchasePayment, type PurchaseRefund } from './payments';
import { MAX_PASSENGERS, type SegmentStop, type ServiceKind, type StopRef } from './search';

// ─── States (docs/DESIGN.md §7) ───────────────────────────────────────────────

export const PURCHASE_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'EXPIRED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export const purchaseStatusSchema = z.enum(PURCHASE_STATUSES, { error: 'Estado inválido.' });
export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  PENDING_PAYMENT: 'Esperando pago',
  PAID: 'Pagada',
  EXPIRED: 'Vencida',
  CANCELLED: 'Cancelada',
  REFUNDED: 'Reintegrada',
  PARTIALLY_REFUNDED: 'Reintegro parcial',
};

export const TICKET_STATUSES = ['HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  HELD: 'Reservado',
  CONFIRMED: 'Confirmado',
  CANCELLED: 'Cancelado',
  EXPIRED: 'Vencido',
};

export const SALE_CHANNELS = ['ONLINE', 'BOX_OFFICE'] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];
export const saleChannelSchema = z.enum(SALE_CHANNELS, { error: 'Canal inválido.' });
export const SALE_CHANNEL_LABELS: Record<SaleChannel, string> = {
  ONLINE: 'Online',
  BOX_OFFICE: 'Ventanilla',
};

// ─── Hold ─────────────────────────────────────────────────────────────────────

/** POST /trips/:id/holds (SPEC §7). */
export const createHoldSchema = z.object({
  fromStopId: z.uuid({ error: 'Elegí dónde subís.' }),
  toStopId: z.uuid({ error: 'Elegí dónde bajás.' }),
  seats: z
    .array(z.number().int().min(1), { error: 'Elegí los asientos.' })
    .min(1, 'Elegí al menos un asiento.')
    .max(MAX_PASSENGERS, `Podés reservar hasta ${MAX_PASSENGERS} asientos por vez.`)
    .refine((s) => new Set(s).size === s.length, 'Elegiste el mismo asiento dos veces.'),
  /** Where the hold is made: the public site (default) or the box office of the back office. */
  channel: z.enum(['ONLINE', 'BOX_OFFICE']).default('ONLINE'),
});
/** Input type: `channel` may be left out (online). */
export type CreateHoldInput = z.input<typeof createHoldSchema>;

export interface HoldResult {
  code: string;
  expiresAt: string;
}

/** `details` of the 409 when some seats were taken in the meantime. */
export interface SeatConflictDetails {
  seats: number[];
}

// ─── Passengers ───────────────────────────────────────────────────────────────

export const DOC_TYPES = ['DNI', 'PASAPORTE', 'CEDULA_MERCOSUR'] as const;
export const docTypeSchema = z.enum(DOC_TYPES, { error: 'Elegí el tipo de documento.' });
export type DocType = z.infer<typeof docTypeSchema>;
export const DOC_TYPE_LABELS: Record<DocType, string> = {
  DNI: 'DNI',
  PASAPORTE: 'Pasaporte',
  CEDULA_MERCOSUR: 'Cédula Mercosur',
};

export const passengerSchema = z
  .object({
    ticketCode: z.string({ error: 'Falta el boleto.' }).min(1, 'Falta el boleto.'),
    firstName: requiredText(75, 'El nombre'),
    lastName: requiredText(75, 'El apellido'),
    docType: docTypeSchema,
    docNumber: z
      .string({ error: 'Ingresá el número de documento.' })
      .trim()
      .toUpperCase()
      .min(1, 'Ingresá el número de documento.')
      .max(20, 'Usá como máximo 20 caracteres.'),
  })
  .superRefine((p, ctx) => {
    const ok =
      p.docType === 'DNI' ? /^\d{7,8}$/.test(p.docNumber) : /^[A-Z0-9]{5,20}$/.test(p.docNumber);
    if (!ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['docNumber'],
        message:
          p.docType === 'DNI'
            ? 'Ingresá el DNI sin puntos: 7 u 8 números.'
            : 'Ingresá el número sin puntos ni espacios.',
      });
    }
  });
export type PassengerInput = z.infer<typeof passengerSchema>;

/** PUT /purchases/:code/passengers. Without a session `buyerEmail` is required (API check). */
export const passengersSchema = z.object({
  buyerEmail: emailSchema.optional(),
  passengers: z
    .array(passengerSchema)
    .min(1, 'Cargá los datos de los pasajeros.')
    .max(MAX_PASSENGERS),
});
export type PassengersInput = z.infer<typeof passengersSchema>;

/**
 * The checkout form: without a session the buyer types the email the tickets go to; with a
 * session the account's email is used.
 */
export function passengersFormSchema(withSession: boolean) {
  return z
    .object({
      buyerEmail: z.string().trim().optional(),
      passengers: passengersSchema.shape.passengers,
    })
    .superRefine((form, ctx) => {
      if (withSession) return;
      const email = emailSchema.safeParse(form.buyerEmail ?? '');
      if (!email.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['buyerEmail'],
          message: email.error.issues[0]?.message ?? 'Ingresá un email válido.',
        });
      }
    });
}
export type PassengersForm = z.input<ReturnType<typeof passengersFormSchema>>;

// ─── Purchase ─────────────────────────────────────────────────────────────────

export interface TicketPassenger {
  firstName: string;
  lastName: string;
  docType: DocType;
  docNumber: string;
}

export interface PurchaseTicket {
  code: string;
  seatNumber: number;
  /** Decimal string. */
  price: string;
  status: TicketStatus;
  passenger: TicketPassenger | null;
  /** Content of the QR (a verification URL with the signed payload); only confirmed tickets. */
  qr: string | null;
  /** Given back when it was cancelled. */
  refundAmount: string | null;
  cancelledAt: string | null;
}

export interface PurchaseTrip {
  id: string;
  lineCode: string;
  lineName: string;
  routeName: string;
  service: ServiceKind;
  internalNumber: string | null;
  departureAt: string;
  stops: SegmentStop[];
}

export interface PurchaseDetail {
  code: string;
  status: PurchaseStatus;
  channel: SaleChannel;
  /** End of the hold. */
  expiresAt: string;
  total: string;
  buyerEmail: string | null;
  /** The purchase belongs to the signed in account (its email is used). */
  ownedByAccount: boolean;
  trip: PurchaseTrip;
  fromOrder: number;
  toOrder: number;
  origin: StopRef;
  destination: StopRef;
  /** Departure from the boarding stop and arrival at the alighting one. */
  segmentDepartureAt: string;
  segmentArrivalAt: string;
  tickets: PurchaseTicket[];
  /** The accepted payment, or the latest attempt. */
  payment: PurchasePayment | null;
  refunds: PurchaseRefund[];
  refundedTotal: string;
  /** Policy to cancel tickets of a paid purchase; null when nothing can be cancelled. */
  cancellation: CancellationPolicy | null;
  /** Box office sale: the branch that sold it. */
  branchName: string | null;
  createdAt: string;
  paidAt: string | null;
}
