import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import {
  DOC_TYPE_LABELS,
  type DocType,
  type TicketVerification,
  formatArs,
  sumMoney,
} from '@boleteria/shared';
import { type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { type Actor } from '../booking/booking-rules';
import { BookingService } from '../booking/booking.service';
import { type PurchaseContext, loadPurchaseContext } from '../booking/purchase-context';
import { MailService } from '../mail/mail.service';
import { formatDate, formatDateTime, formatTime } from '../mail/email-kit';
import { ticketsMessage } from '../mail/templates';
import { PURCHASE_PAID, type PurchasePaidEvent } from '../payments/events';
import { StorageService } from '../storage/storage.service';
import { purchaseLinkToken } from './purchase-link';
import { newQrNonce, parseQrPayload, qrContent, qrPayload } from './qr';
import { type TicketPdfData, renderTicketPdf } from './ticket-pdf';

const INVALID_QR = 'Este QR no corresponde a un boleto válido.';
const NOT_ISSUED = 'Este boleto todavía no se emitió.';

type ContextTicket = PurchaseContext['purchase']['tickets'][number];

export type PdfResult = { url: string } | { file: Buffer; filename: string };

/**
 * Ticket issue (SPEC RF20): after the payment each confirmed ticket gets its QR nonce, a PDF
 * (kept in R2 under private/, served by presigned URL) and the buyer an email with the PDFs,
 * the boarding links and the signed link to the purchase.
 */
@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);
  private readonly signingSecret: string;
  private readonly webUrl: string;
  /** Tests fake R2 credentials to sign URLs; uploads would go to the network, so they stay off. */
  private readonly storePdfs: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
  ) {
    this.signingSecret = config.get('SIGNING_SECRET', { infer: true });
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
    this.storePdfs = storage.isConfigured && config.get('NODE_ENV', { infer: true }) !== 'test';
  }

  @OnEvent(PURCHASE_PAID)
  async onPaid(event: PurchasePaidEvent): Promise<void> {
    try {
      await this.issue(event.purchaseId);
    } catch (error) {
      // The payment stands: the buyer can resend the email from the purchase.
      this.logger.error(
        `Issue of purchase ${event.purchaseId} failed: ${(error as Error).message}`,
      );
    }
  }

  /** QR nonces for the confirmed tickets, their PDFs and the email. */
  async issue(purchaseId: string): Promise<void> {
    const pending = await this.prisma.ticket.findMany({
      where: { purchaseId, status: 'CONFIRMED', qrNonce: null },
      select: { id: true },
    });
    for (const t of pending) {
      await this.prisma.ticket.update({ where: { id: t.id }, data: { qrNonce: newQrNonce() } });
    }
    const ctx = await loadPurchaseContext(this.prisma, { id: purchaseId });
    if (!ctx) return;
    const tickets = ctx.purchase.tickets.filter((t) => t.status === 'CONFIRMED');
    const pdfs = await Promise.all(tickets.map((t) => this.pdfOf(ctx, t)));
    await Promise.all(tickets.map((t, i) => this.store(t, pdfs[i]!)));
    await this.send(ctx, tickets, pdfs);
  }

  /** POST /purchases/:code/resend: always to the buyer's email (SPEC §7). */
  async resend(code: string, actor: Actor): Promise<{ to: string }> {
    const { purchase } = await this.booking.load(code, actor, 'read');
    const ctx = (await loadPurchaseContext(this.prisma, { id: purchase.id }))!;
    const tickets = ctx.purchase.tickets.filter((t) => t.status === 'CONFIRMED' && t.qrNonce);
    if (!tickets.length) throw new ConflictException('Esta compra no tiene boletos vigentes.');
    if (!ctx.purchase.buyerEmail) {
      throw new ConflictException('Esta venta no tiene un email cargado: imprimí los boletos.');
    }
    const pdfs = await Promise.all(tickets.map((t) => this.pdfOf(ctx, t)));
    await this.send(ctx, tickets, pdfs);
    return { to: ctx.purchase.buyerEmail };
  }

  /**
   * GET /purchases/:code/tickets/:ticketCode/pdf: a presigned URL of the stored PDF, or the
   * file itself when R2 is not configured (development and tests).
   */
  async pdf(code: string, ticketCode: string, actor: Actor): Promise<PdfResult> {
    const { purchase } = await this.booking.load(code, actor, 'read');
    const ticket = purchase.tickets.find((t) => t.code === ticketCode);
    if (!ticket) throw new NotFoundException('No encontramos el boleto.');
    if (ticket.status !== 'CONFIRMED' || !ticket.qrNonce) throw new ConflictException(NOT_ISSUED);

    if (this.storePdfs && ticket.pdfFileId) {
      const file = await this.prisma.storedFile.findUnique({ where: { id: ticket.pdfFileId } });
      if (file) return { url: await this.storage.presignDownload(file.key) };
    }
    const ctx = (await loadPurchaseContext(this.prisma, { id: purchase.id }))!;
    const full = ctx.purchase.tickets.find((t) => t.id === ticket.id)!;
    const file = await this.pdfOf(ctx, full);
    if (this.storePdfs) {
      const key = await this.store(full, file);
      if (key) return { url: await this.storage.presignDownload(key) };
    }
    return { file, filename: `boleto-${ticket.code}.pdf` };
  }

  /** GET /public/tickets/verify/:payload: only initials, trip, segment, seat and status. */
  async verify(payload: string): Promise<TicketVerification> {
    const parsed = parseQrPayload(this.signingSecret, payload);
    if (!parsed) throw new NotFoundException(INVALID_QR);
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: parsed.ticketId },
      select: { purchaseId: true, qrNonce: true },
    });
    // A rotated nonce means the ticket was issued again: the old QR is void.
    if (!ticket || ticket.qrNonce !== parsed.nonce) throw new NotFoundException(INVALID_QR);
    const ctx = (await loadPurchaseContext(this.prisma, { id: ticket.purchaseId }))!;
    const t = ctx.purchase.tickets.find((x) => x.id === parsed.ticketId)!;
    return {
      code: t.code,
      initials: initials(t.passengerFirstName, t.passengerLastName),
      status: t.status,
      lineCode: ctx.trip.route.line.code,
      origin: { stopId: ctx.from.stopId, name: ctx.from.stop.name, city: ctx.from.stop.city },
      destination: { stopId: ctx.to.stopId, name: ctx.to.stop.name, city: ctx.to.stop.city },
      segmentDepartureAt: ctx.boardingAt.toISOString(),
      seatNumber: t.seatNumber,
    };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async pdfOf(ctx: PurchaseContext, t: ContextTicket): Promise<Buffer> {
    const company = await this.prisma.companySettings.findUnique({
      where: { id: 1 },
      select: { tradeName: true },
    });
    const data: TicketPdfData = {
      company: company?.tradeName ?? 'Boletería',
      ticketCode: t.code,
      purchaseCode: ctx.purchase.code,
      lineCode: ctx.trip.route.line.code,
      lineName: ctx.trip.route.line.name,
      origin: ctx.from.stop.name,
      destination: ctx.to.stop.name,
      departure: { date: formatDate(ctx.boardingAt), time: formatTime(ctx.boardingAt) },
      arrival: { date: formatDate(ctx.arrivalAt), time: formatTime(ctx.arrivalAt) },
      seatNumber: t.seatNumber,
      passenger: `${t.passengerFirstName ?? ''} ${t.passengerLastName ?? ''}`.trim(),
      document: documentOf(t),
      price: formatArs(t.price.toFixed(2)),
      qr: this.qrOf(t),
      issuedAt: formatDateTime(ctx.purchase.paidAt ?? new Date()),
    };
    return renderTicketPdf([data]);
  }

  /** Uploads the PDF to R2 and links it to the ticket. Returns the key, or null if it failed. */
  private async store(t: ContextTicket, pdf: Buffer): Promise<string | null> {
    if (!this.storePdfs) return null;
    try {
      const key = await this.storage.putObject('private', ['tickets'], pdf, 'application/pdf');
      const file = await this.prisma.storedFile.create({
        data: {
          key,
          visibility: 'PRIVATE',
          mimeType: 'application/pdf',
          sizeBytes: pdf.length,
          status: 'UPLOADED',
        },
      });
      await this.prisma.ticket.update({ where: { id: t.id }, data: { pdfFileId: file.id } });
      return key;
    } catch (error) {
      this.logger.error(`Could not store the PDF of ${t.code}: ${(error as Error).message}`);
      return null;
    }
  }

  private async send(
    ctx: PurchaseContext,
    tickets: ContextTicket[],
    pdfs: Buffer[],
  ): Promise<void> {
    const to = ctx.purchase.buyerEmail;
    if (!to) return;
    const token = purchaseLinkToken(this.signingSecret, ctx.purchase.code);
    const base = `${this.webUrl}/compra/${ctx.purchase.code}`;
    const company = await this.prisma.companySettings.findUnique({
      where: { id: 1 },
      select: { tradeName: true },
    });
    await this.mail.send(
      ticketsMessage({
        to,
        company: company?.tradeName ?? 'Boletería',
        trip: ctx.summary,
        arrivalAt: ctx.arrivalAt,
        total: sumMoney(tickets.map((t) => t.price.toFixed(2))),
        purchaseUrl: `${base}?t=${token}`,
        tickets: tickets.map((t) => ({
          code: t.code,
          seatNumber: t.seatNumber,
          passenger: `${t.passengerFirstName ?? ''} ${t.passengerLastName ?? ''}`.trim(),
          document: documentOf(t),
          price: t.price.toFixed(2),
          url: `${base}/boletos/${t.code}?t=${token}`,
        })),
        attachments: tickets.map((t, i) => ({
          filename: `boleto-${t.code}.pdf`,
          content: pdfs[i]!,
        })),
      }),
    );
  }

  private qrOf(t: ContextTicket): string {
    return qrContent(this.webUrl, qrPayload(this.signingSecret, t.id, t.qrNonce!));
  }
}

/** "Juan Pérez" → "J. P." */
function initials(first: string | null, last: string | null): string {
  return [first, last]
    .map((n) => n?.trim().charAt(0).toUpperCase())
    .filter(Boolean)
    .map((c) => `${c}.`)
    .join(' ');
}

/** "DNI 30123456", or empty when the ticket has no document. */
function documentOf(t: ContextTicket): string {
  if (!t.docType) return '';
  return `${DOC_TYPE_LABELS[t.docType as DocType] ?? t.docType} ${t.docNumber ?? ''}`.trim();
}
