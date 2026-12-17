import { formatArs } from '@boleteria/shared';
import { type MailMessage } from './mail.service';
import { escapeHtml, formatPrice } from './email-kit';
import { ticketsHtml } from './tickets-email';

interface Link {
  label: string;
  url: string;
}

function layout(title: string, paragraphs: string[], action: Link, links: Link[] = []) {
  const body = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const list = links.length
    ? `<ul>${links.map((l) => `<li><a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a></li>`).join('')}</ul>`
    : '';
  const html = `<!doctype html><html lang="es-AR"><body style="font-family:Arial,sans-serif;color:#0a121d">
<h1 style="font-size:20px">${escapeHtml(title)}</h1>${body}${list}
<p><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;background:#0d3a6b;color:#fff;text-decoration:none;border-radius:6px">${escapeHtml(action.label)}</a></p>
<p style="color:#5b6676;font-size:13px">Si el botón no funciona, copiá este enlace: ${escapeHtml(action.url)}</p>
</body></html>`;
  const text = [
    title,
    '',
    ...paragraphs,
    ...links.map((l) => `${l.label}: ${l.url}`),
    '',
    `${action.label}: ${action.url}`,
  ].join('\n');
  return { html, text };
}

const TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** "jueves 24/12 a las 06:00" in Buenos Aires. */
export function formatDeparture(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('es-AR', {
      timeZone: TIME_ZONE,
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day}/${parts.month} a las ${parts.hour}:${parts.minute}`;
}

/** What every purchase email says about the trip. */
export interface TripSummaryText {
  code: string;
  lineCode: string;
  origin: string;
  destination: string;
  departureAt: Date;
}

const tripLine = (t: TripSummaryText) =>
  `${t.lineCode} de ${t.origin} a ${t.destination}, sale el ${formatDeparture(t.departureAt)}.`;

export interface TicketEmailItem {
  code: string;
  seatNumber: number;
  passenger: string;
  /** "DNI 30123456", or empty when the box office sale has no document. */
  document: string;
  price: string;
  url: string;
}

export function ticketsMessage(input: {
  to: string;
  company: string;
  trip: TripSummaryText;
  arrivalAt: Date;
  total: string;
  tickets: TicketEmailItem[];
  purchaseUrl: string;
  attachments: { filename: string; content: Buffer }[];
}): MailMessage {
  const many = input.tickets.length > 1;
  const { trip } = input;
  const title = many ? 'Tus boletos están listos' : 'Tu boleto está listo';
  const attached = many
    ? 'Adjuntamos un PDF por boleto. Para subir, mostrá el QR desde el celular o impreso.'
    : 'Adjuntamos el boleto en PDF. Para subir, mostrá el QR desde el celular o impreso.';
  const manage =
    'Desde tu compra podés reenviar los boletos o cancelarlos según la política, sin crear una cuenta.';
  return {
    to: input.to,
    subject: `Tus boletos ${trip.code}: ${trip.origin} a ${trip.destination}`,
    attachments: input.attachments,
    html: ticketsHtml({ ...input, title, attached, manage }),
    text: [
      title,
      '',
      `Compra ${trip.code}`,
      tripLine(trip),
      `Llega a ${trip.destination} el ${formatDeparture(input.arrivalAt)}.`,
      '',
      ...input.tickets.map(
        (t) =>
          `Asiento ${t.seatNumber}, ${t.passenger}${t.document ? `, ${t.document}` : ''}, ${formatPrice(t.price)}. Boleto ${t.code}: ${t.url}`,
      ),
      `Total: ${formatPrice(input.total)}`,
      '',
      attached,
      manage,
      `Ver mi compra: ${input.purchaseUrl}`,
    ].join('\n'),
  };
}

export function cancellationMessage(input: {
  to: string;
  trip: TripSummaryText;
  seats: number[];
  refund: string;
  purchaseUrl: string;
}): MailMessage {
  const seats =
    input.seats.length === 1
      ? `el asiento ${input.seats[0]}`
      : `los asientos ${input.seats.join(', ')}`;
  return {
    to: input.to,
    subject: `Cancelaste boletos de la compra ${input.trip.code}`,
    ...layout(
      'Cancelación confirmada',
      [
        `Cancelamos ${seats} del viaje ${tripLine(input.trip)}`,
        Number(input.refund) > 0
          ? `Te reintegramos ${formatArs(input.refund)} por el mismo medio de pago.`
          : 'La cancelación fue fuera del plazo de la política, así que no tiene reintegro.',
      ],
      { label: 'Ver mi compra', url: input.purchaseUrl },
    ),
  };
}

export function tripCancelledMessage(input: {
  to: string;
  trip: TripSummaryText;
  reason: string;
  refund: string;
  purchaseUrl: string;
}): MailMessage {
  return {
    to: input.to,
    subject: `Cancelamos tu viaje ${input.trip.lineCode} a ${input.trip.destination}`,
    ...layout(
      'Tu viaje fue cancelado',
      [
        `Cancelamos el viaje ${tripLine(input.trip)}`,
        `Motivo: ${input.reason}`,
        Number(input.refund) > 0
          ? `Te reintegramos el total, ${formatArs(input.refund)}, por el mismo medio de pago.`
          : 'Acercate a una ventanilla para gestionar el reintegro.',
      ],
      { label: 'Ver mi compra', url: input.purchaseUrl },
    ),
  };
}

export function lateRefundMessage(input: {
  to: string;
  trip: TripSummaryText;
  amount: string;
  searchUrl: string;
}): MailMessage {
  return {
    to: input.to,
    subject: `Te devolvimos el pago de la compra ${input.trip.code}`,
    ...layout(
      'No pudimos confirmar tu compra',
      [
        `Tu pago llegó después de que venciera la reserva del viaje ${tripLine(input.trip)}`,
        'Mientras tanto alguien compró esos asientos, así que te devolvimos el total.',
        `Reintegro: ${formatArs(input.amount)}, por el mismo medio de pago.`,
      ],
      { label: 'Buscar otro viaje', url: input.searchUrl },
    ),
  };
}

export function verifyEmailMessage(to: string, name: string, url: string): MailMessage {
  return {
    to,
    subject: 'Confirmá tu email',
    ...layout(
      `Hola, ${name}`,
      [
        'Confirmá tu email para terminar de crear tu cuenta.',
        'Cuando lo confirmes, vas a ver en Mis compras todas las compras hechas con este email.',
        'El enlace vence en 48 horas.',
      ],
      { label: 'Confirmar mi email', url },
    ),
  };
}

export function resetPasswordMessage(to: string, name: string, url: string): MailMessage {
  return {
    to,
    subject: 'Restablecé tu contraseña',
    ...layout(
      `Hola, ${name}`,
      [
        'Pediste restablecer tu contraseña. Elegí una nueva desde este enlace.',
        'El enlace vence en 1 hora. Si no lo pediste, ignorá este email: tu contraseña no cambia.',
      ],
      { label: 'Elegir una contraseña nueva', url },
    ),
  };
}
