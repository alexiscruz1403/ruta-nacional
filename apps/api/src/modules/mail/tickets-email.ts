import {
  FONT_BODY,
  FONT_CONDENSED,
  COLORS as c,
  emailButton,
  emailDocument,
  escapeHtml,
  formatPrice,
  formatShortDay,
  formatTime,
} from './email-kit';
import { type TicketEmailItem, type TripSummaryText } from './templates';

const label = (text: string, align: 'left' | 'right' | 'center' = 'left') =>
  `<div style="font-family:${FONT_BODY};font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:${c.ink3};text-align:${align}">${escapeHtml(text)}</div>`;

/** Boarding or alighting stop: name in Condensed, the hour large and the day below. */
function endpoint(caption: string, stop: string, at: Date, align: 'left' | 'right'): string {
  return `${label(caption, align)}
<div style="padding-top:4px;font-family:${FONT_CONDENSED};font-size:20px;font-weight:700;line-height:1.1;text-transform:uppercase;color:${c.ink};text-align:${align}">${escapeHtml(stop)}</div>
<div class="time tabular" style="padding-top:6px;font-family:${FONT_CONDENSED};font-size:30px;font-weight:600;line-height:1;color:${c.ink};text-align:${align}">${formatTime(at)}</div>
<div style="padding-top:2px;font-family:${FONT_BODY};font-size:13px;color:${c.ink2};text-align:${align}">${escapeHtml(formatShortDay(at))}</div>`;
}

/**
 * The route strip in its email form (docs/DESIGN.md §5.1): the passenger's segment from the
 * boarding to the alighting stop, filled dots at both ends.
 */
function strip(): string {
  const dot = `<td style="width:16px;height:16px;padding:0"><div style="width:16px;height:16px;border-radius:8px;background:${c.act};font-size:0;line-height:0">&nbsp;</div></td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" aria-hidden="true"><tr>
${dot}
<td style="padding:0 2px"><div style="height:4px;background:${c.act};font-size:0;line-height:0">&nbsp;</div></td>
${dot}
</tr></table>`;
}

/**
 * One ticket like the cardboard one (docs/DESIGN.md §5.6): the passenger in the body and,
 * past the dashed cut, the stub with the seat, the code and the way to board. The QR lives
 * in the attached PDF and on the boarding page: many clients block images by default.
 */
function ticket(t: TicketEmailItem): string {
  const doc = t.document
    ? `<div style="padding-top:2px;font-size:14px;color:${c.ink2}">${escapeHtml(t.document)}</div>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${c.rule};border-radius:10px;border-collapse:separate;margin-top:12px"><tr>
<td valign="top" style="padding:16px 16px 16px 20px;font-family:${FONT_BODY}">
${label('Pasajero')}
<div style="padding-top:4px;font-size:16px;font-weight:700;color:${c.ink}">${escapeHtml(t.passenger || 'Sin nombre')}</div>
${doc}
<div class="tabular" style="padding-top:10px;font-family:${FONT_CONDENSED};font-size:17px;font-weight:600;color:${c.ink2}">${escapeHtml(formatPrice(t.price))}</div>
</td>
<td valign="top" align="center" style="width:116px;padding:14px 12px;border-left:2px dashed ${c.rule2};font-family:${FONT_BODY}">
${label('Asiento', 'center')}
<div class="tabular" style="font-family:${FONT_CONDENSED};font-size:40px;font-weight:700;line-height:1.05;color:${c.ink}">${t.seatNumber}</div>
<div style="font-family:${FONT_CONDENSED};font-size:14px;font-weight:600;letter-spacing:.08em;color:${c.ink2}">${escapeHtml(t.code)}</div>
<a href="${escapeHtml(t.url)}" style="display:inline-block;margin-top:6px;padding:10px 6px;font-size:14px;font-weight:700;color:${c.act};text-decoration:underline;text-underline-offset:3px">Embarcar</a>
</td>
</tr></table>`;
}

export function ticketsHtml(input: {
  company: string;
  title: string;
  attached: string;
  manage: string;
  trip: TripSummaryText;
  arrivalAt: Date;
  total: string;
  tickets: TicketEmailItem[];
  purchaseUrl: string;
}): string {
  const { trip } = input;
  const p = (text: string, top = 12) =>
    `<p style="margin:${top}px 0 0;font-family:${FONT_BODY};font-size:15px;line-height:1.45;color:${c.ink2}">${text}</p>`;

  const body = `<h1 class="h1" style="margin:0;font-family:${FONT_CONDENSED};font-size:30px;font-weight:700;line-height:1.05;text-transform:uppercase;color:${c.ink}">${escapeHtml(input.title)}</h1>
${p(`Compra <strong class="tabular" style="font-family:${FONT_CONDENSED};font-size:17px;letter-spacing:.08em;color:${c.ink}">${escapeHtml(trip.code)}</strong>, línea ${escapeHtml(trip.lineCode)}. ${escapeHtml(input.attached)}`)}

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px"><tr>
<td valign="top" style="width:50%;padding-right:8px">${endpoint('Sube en', trip.origin, trip.departureAt, 'left')}</td>
<td valign="top" style="width:50%;padding-left:8px">${endpoint('Baja en', trip.destination, input.arrivalAt, 'right')}</td>
</tr>
<tr><td colspan="2" style="padding-top:14px">${strip()}</td></tr>
</table>

<div style="margin-top:28px">${label(input.tickets.length > 1 ? `${input.tickets.length} boletos` : '1 boleto')}</div>
${input.tickets.map(ticket).join('\n')}

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>
<td style="font-family:${FONT_BODY};font-size:15px;font-weight:700;color:${c.ink}">Total pagado</td>
<td align="right" class="tabular" style="font-family:${FONT_CONDENSED};font-size:24px;font-weight:600;color:${c.ink}">${escapeHtml(formatPrice(input.total))}</td>
</tr></table>

<div style="margin-top:28px">${emailButton('Ver mi compra', input.purchaseUrl)}</div>
${p(escapeHtml(input.manage), 16)}
<p style="margin:16px 0 0;font-family:${FONT_BODY};font-size:13px;line-height:1.5;color:${c.ink3};word-break:break-all">Si el botón no funciona, copiá este enlace: <a href="${escapeHtml(input.purchaseUrl)}" style="color:${c.act}">${escapeHtml(input.purchaseUrl)}</a></p>`;

  return emailDocument({
    title: input.title,
    preview: `${trip.lineCode}, sale de ${trip.origin} el ${formatShortDay(trip.departureAt)} a las ${formatTime(trip.departureAt)}. Los boletos van en PDF.`,
    company: input.company,
    badge: trip.lineCode,
    body,
    footer: `${escapeHtml(input.company)}. Te escribimos porque compraste pasajes con este email. Guardá este mensaje: el enlace de la compra es personal.`,
  });
}
