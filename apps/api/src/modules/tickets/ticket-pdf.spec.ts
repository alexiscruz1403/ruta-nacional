import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type TicketPdfData, renderTicketPdf } from './ticket-pdf';

const TICKET: TicketPdfData = {
  company: 'Ruta Nacional',
  ticketCode: 'TK-G4HZ7W',
  purchaseCode: 'BL-DZZQDQ',
  lineCode: 'L1',
  lineName: 'Buenos Aires a Córdoba',
  origin: 'Retiro',
  destination: 'Córdoba',
  departure: { date: '18/12/2026', time: '22:30' },
  arrival: { date: '19/12/2026', time: '07:10' },
  seatNumber: 4,
  passenger: 'Juana Pérez',
  document: 'DNI 30123456',
  price: '$ 42.000',
  qr: 'https://example.com/verificar/x',
  issuedAt: '16/12/2026 19:20',
};

/** Text drawn on each page: pdfkit writes it hex encoded (WinAnsi) in deflated streams. */
function pageTexts(pdf: Buffer): string[] {
  const raw = pdf.toString('latin1');
  const texts: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    if (!content.includes('BT')) continue;
    const runs = [...content.matchAll(/\[([^\]]*)\] TJ/g)].map((run) =>
      [...run[1]!.matchAll(/<([0-9a-f]*)>/gi)]
        .map((h) => Buffer.from(h[1]!, 'hex').toString('latin1'))
        .join(''),
    );
    texts.push(runs.join('\n'));
  }
  return texts;
}

describe('renderTicketPdf', () => {
  it('draws one page per ticket with dates as dd/mm/aaaa', async () => {
    const pdf = await renderTicketPdf([TICKET, { ...TICKET, seatNumber: 5 }]);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const pages = pageTexts(pdf);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('18/12/2026');
    expect(pages[0]).toContain('19/12/2026');
    expect(pages[0]).toContain('22:30');
    expect(pages[0]).toContain('Retiro');
    expect(pages[0]).toContain('FECHA DE EMISIÓN'.replace('Ó', '\xd3'));
    expect(pages[0]).toContain('16/12/2026 19:20');
    expect(pages[0]).not.toContain('INTERNO');
  });

  it('cuts long stop and passenger names instead of running into the rest', async () => {
    const origin =
      'Terminal de Ómnibus de Retiro Presidente Perón, Ciudad Autónoma de Buenos Aires';
    const passenger = 'Maximiliano Fernández Etcheverry de la Santísima Trinidad';
    const [text] = pageTexts(await renderTicketPdf([{ ...TICKET, origin, passenger }]));
    // WinAnsi 0x85 is the ellipsis.
    expect(text).toContain('\x85');
    expect(text).not.toContain('Ciudad Autónoma de Buenos Aires');
    expect(text).not.toContain('Santísima Trinidad');
    expect(text).toContain('18/12/2026');
  });
});
