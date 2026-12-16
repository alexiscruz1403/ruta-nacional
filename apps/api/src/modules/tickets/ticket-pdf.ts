import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface TicketPdfData {
  company: string;
  ticketCode: string;
  purchaseCode: string;
  lineCode: string;
  lineName: string;
  origin: string;
  destination: string;
  /** "jueves 24/12 a las 06:00". */
  departure: string;
  arrival: string;
  seatNumber: number;
  passenger: string;
  document: string;
  price: string;
  qr: string;
  /** Internal number of the bus, when assigned. */
  internalNumber: string | null;
}

// PDF colours mirror the design tokens (docs/DESIGN.md §2.1): ink, secondary ink and rule.
const INK = '#0f1b2b';
const INK_2 = '#4a5566';
const RULE = '#c9cfd8';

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

    // Body
    const x = 36;
    doc
      .fillColor(INK_2)
      .font('Helvetica')
      .fontSize(9)
      .text(t.company.toUpperCase(), x, 34, { characterSpacing: 1 });
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(`${t.lineCode}  ${t.lineName}`, x, 50, { width: 360 });
    doc
      .font('Helvetica-Bold')
      .fontSize(22)
      .text(`${t.origin} a ${t.destination}`, x, 74, { width: 360 });
    doc.font('Helvetica').fontSize(11).fillColor(INK_2);
    doc.text(`Sale ${t.departure}`, x, 108, { width: 360 });
    doc.text(`Llega ${t.arrival}`, x, 124, { width: 360 });

    const field = (label: string, value: string, fx: number, fy: number, size = 12) => {
      doc
        .fillColor(INK_2)
        .font('Helvetica')
        .fontSize(8)
        .text(label.toUpperCase(), fx, fy, { characterSpacing: 0.8 });
      doc
        .fillColor(INK)
        .font('Helvetica-Bold')
        .fontSize(size)
        .text(value, fx, fy + 11, { width: 220 });
    };
    field('Asiento', String(t.seatNumber), x, 152, 28);
    field('Interno', t.internalNumber ?? 'A confirmar', x + 90, 152);
    field('Pasajero', t.passenger, x, 198);
    field('Documento', t.document, x + 220, 198);
    field('Precio', t.price, x, 236);
    field('Compra', t.purchaseCode, x + 220, 236);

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
