import { LOGO } from '@boleteria/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface TicketPdfMoment {
  date: string;
  time: string;
}

export interface TicketPdfData {
  company: string;
  ticketCode: string;
  purchaseCode: string;
  lineCode: string;
  lineName: string;
  origin: string;
  destination: string;
  /** Boarding: `{ date: '24/12/2026', time: '06:00' }`. */
  departure: TicketPdfMoment;
  /** Alighting, same shape. */
  arrival: TicketPdfMoment;
  seatNumber: number;
  passenger: string;
  document: string;
  price: string;
  qr: string;
  /** When the ticket was issued: "16/12/2026 19:20". */
  issuedAt: string;
}

// PDF colours mirror the design tokens (docs/DESIGN.md §2.1): ink, secondary ink and rule.
const INK = '#0f1b2b';
const INK_2 = '#4a5566';
const RULE = '#c9cfd8';
const SHELL = '#0d3a6b';
const ON_SHELL = '#f3f7fc';
const SIGNAL = '#f2c230';

const LOGO_SIDE = 36;

/** The logo with the shield filled, so it reads on paper (like the favicon). */
function drawLogo(doc: PDFKit.PDFDocument, x: number, y: number): void {
  doc
    .save()
    .translate(x, y)
    .scale(LOGO_SIDE / LOGO.size);
  doc.path(LOGO.shield).fill(SHELL);
  doc.path(LOGO.letters).fill(ON_SHELL, 'even-odd');
  doc.path(LOGO.line).fill(SIGNAL);
  doc.restore();
}

/**
 * One ticket per page, shaped like a cardboard ticket (docs/DESIGN.md §5.6): the body with the
 * trip and the passenger, and a stub with the QR after a dashed line. Built-in Helvetica covers
 * Spanish accents (WinAnsi), so no font file ships with the API.
 */
export async function renderTicketPdf(tickets: readonly TicketPdfData[]): Promise<Buffer> {
  const qrs = await Promise.all(
    tickets.map((t) =>
      QRCode.toBuffer(t.qr, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 360,
        color: { dark: INK, light: '#ffffff' },
      }),
    ),
  );
  const doc = new PDFDocument({ size: [595, 300], margin: 0, info: { Title: 'Boleto' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) =>
    doc.on('end', () => resolve(Buffer.concat(chunks))),
  );

  tickets.forEach((t, i) => {
    if (i > 0) doc.addPage({ size: [595, 300], margin: 0 });
    doc.roundedRect(16, 16, 563, 268, 10).lineWidth(1).strokeColor(RULE).stroke();

    // Body: everything below the header flows, so long stop or passenger names never overlap.
    const x = 36;
    const bodyWidth = 360;
    drawLogo(doc, x - 3, 31); // The shield starts 3 pt inside its box.
    const titleX = x + LOGO_SIDE + 6;
    doc
      .fillColor(INK_2)
      .font('Helvetica')
      .fontSize(9)
      .text(t.company.toUpperCase(), titleX, 34, { characterSpacing: 1 });
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(`${t.lineCode}  ${t.lineName}`, titleX, 50, {
        width: bodyWidth - (titleX - x),
        height: 16,
        lineBreak: false,
        ellipsis: true,
      });

    // Boarding on the left and alighting on the right, like the ticket of the web and the email.
    const columnWidth = 170;
    const endpoint = (
      caption: string,
      stop: string,
      moment: TicketPdfMoment,
      cx: number,
      align: 'left' | 'right',
    ): number => {
      const top = 76;
      doc
        .fillColor(INK_2)
        .font('Helvetica')
        .fontSize(8)
        .text(caption.toUpperCase(), cx, top, { width: columnWidth, align, characterSpacing: 0.8 });
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(13);
      // Up to two lines; longer names end in an ellipsis.
      const nameHeight = Math.min(
        doc.heightOfString(stop, { width: columnWidth }),
        doc.currentLineHeight(true) * 2,
      );
      doc.text(stop, cx, top + 12, {
        width: columnWidth,
        align,
        height: nameHeight,
        ellipsis: true,
      });
      const timeTop = top + 12 + nameHeight + 4;
      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .text(moment.time, cx, timeTop, { width: columnWidth, align });
      doc
        .fillColor(INK_2)
        .font('Helvetica')
        .fontSize(10)
        .text(moment.date, cx, timeTop + 23, { width: columnWidth, align });
      return timeTop + 23 + 12;
    };
    const bottom = Math.max(
      endpoint('Sube en', t.origin, t.departure, x, 'left'),
      endpoint('Baja en', t.destination, t.arrival, x + bodyWidth - columnWidth, 'right'),
    );

    const field = (
      label: string,
      value: string,
      fx: number,
      fy: number,
      width: number,
      size = 12,
    ) => {
      doc
        .fillColor(INK_2)
        .font('Helvetica')
        .fontSize(8)
        .text(label.toUpperCase(), fx, fy, { characterSpacing: 0.8 });
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(size)
        .text(value, fx, fy + 11, { width, height: size * 1.3, lineBreak: false, ellipsis: true });
    };
    // Two rows of three: the seat large first, the passenger never runs into the document.
    const row1 = bottom + 12;
    const row2 = row1 + 46;
    field('Asiento', String(t.seatNumber), x, row1, 64, 28);
    field('Pasajero', t.passenger, x + 74, row1, 160);
    field('Documento', t.document, x + 244, row1, bodyWidth - 244);
    field('Precio', t.price, x, row2, 64);
    field('Fecha de emisión', t.issuedAt, x + 74, row2, 160);
    field('Compra', t.purchaseCode, x + 244, row2, bodyWidth - 244);

    // Stub
    doc.moveTo(412, 26).lineTo(412, 274).dash(4, { space: 4 }).strokeColor(RULE).stroke().undash();
    doc.image(qrs[i]!, 430, 52, { width: 132, height: 132 });
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(t.ticketCode, 422, 196, { width: 148, align: 'center' });
    doc
      .fillColor(INK_2)
      .font('Helvetica')
      .fontSize(8)
      .text('Mostrá este QR al subir', 422, 216, { width: 148, align: 'center' });
  });

  doc.end();
  return done;
}
