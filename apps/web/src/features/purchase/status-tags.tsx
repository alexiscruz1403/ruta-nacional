import {
  PAYMENT_STATE_LABELS,
  PURCHASE_STATUS_LABELS,
  type PaymentState,
  type PurchaseStatus,
  TICKET_STATUS_LABELS,
  type TicketStatus,
} from '@boleteria/shared';
import { Check, Clock, type LucideIcon, RefreshCw, X } from 'lucide-react';
import { StatusTag, type Tone } from '@/components/ui/status-tag';

const PURCHASE_TONES: Record<PurchaseStatus, { tone: Tone; icon: LucideIcon }> = {
  PENDING_PAYMENT: { tone: 'warn', icon: Clock },
  PAID: { tone: 'ok', icon: Check },
  EXPIRED: { tone: 'neutral', icon: Clock },
  CANCELLED: { tone: 'bad', icon: X },
  REFUNDED: { tone: 'info', icon: RefreshCw },
  PARTIALLY_REFUNDED: { tone: 'info', icon: RefreshCw },
};

/** Fixed text, tone and icon of each purchase state (docs/DESIGN.md §7). */
export function PurchaseStatusTag({ status }: { status: PurchaseStatus }) {
  const { tone, icon } = PURCHASE_TONES[status];
  return (
    <StatusTag tone={tone} icon={icon}>
      {PURCHASE_STATUS_LABELS[status]}
    </StatusTag>
  );
}

const TICKET_TONES: Record<TicketStatus, { tone: Tone; icon: LucideIcon }> = {
  HELD: { tone: 'warn', icon: Clock },
  CONFIRMED: { tone: 'ok', icon: Check },
  CANCELLED: { tone: 'bad', icon: X },
  EXPIRED: { tone: 'neutral', icon: Clock },
};

export function TicketStatusTag({ status }: { status: TicketStatus }) {
  const { tone, icon } = TICKET_TONES[status];
  return (
    <StatusTag tone={tone} icon={icon}>
      {TICKET_STATUS_LABELS[status]}
    </StatusTag>
  );
}

const PAYMENT_TONES: Record<PaymentState, { tone: Tone; icon: LucideIcon }> = {
  ACCEPTED: { tone: 'ok', icon: Check },
  PENDING: { tone: 'warn', icon: Clock },
  REJECTED: { tone: 'bad', icon: X },
};

/** Simplified payment state: Aceptado, Pendiente or Rechazado (docs/DESIGN.md §6.1). */
export function PaymentStateTag({ state }: { state: PaymentState }) {
  const { tone, icon } = PAYMENT_TONES[state];
  return (
    <StatusTag tone={tone} icon={icon}>
      {PAYMENT_STATE_LABELS[state]}
    </StatusTag>
  );
}
