import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatPrice, formatShortDay } from './email-kit';
import { formatDeparture, ticketsMessage } from './templates';

const message = () =>
  ticketsMessage({
    to: 'pasajera@example.com',
    company: 'Ruta Nacional',
    trip: {
      code: 'BL-ABC234',
      lineCode: 'L1',
      origin: 'Terminal de Retiro',
      destination: 'Terminal de Córdoba',
      departureAt: new Date('2026-12-18T10:00:00Z'),
    },
    arrivalAt: new Date('2026-12-18T20:30:00Z'),
    total: '84000.00',
    purchaseUrl: 'https://example.com/compra/BL-ABC234?t=abc',
    tickets: [
      {
        code: 'TK-DEF567',
        seatNumber: 4,
        passenger: 'Juana <Pérez>',
        document: 'DNI 30123456',
        price: '42000.00',
        url: 'https://example.com/compra/BL-ABC234/boletos/TK-DEF567?t=abc',
      },
      {
        code: 'TK-GHJ890',
        seatNumber: 5,
        passenger: 'Tomás Pérez',
        document: '',
        price: '42000.00',
        url: 'https://example.com/compra/BL-ABC234/boletos/TK-GHJ890?t=abc',
      },
    ],
    attachments: [],
  });

describe('email formats', () => {
  it('writes dates and prices like the interface', () => {
    expect(formatDeparture(new Date('2026-12-24T09:00:00Z'))).toBe('jueves 24/12 a las 06:00');
    expect(formatShortDay(new Date('2026-12-18T10:00:00Z'))).toBe('vie 18 dic');
    // Buenos Aires is UTC−3: 01:30 UTC is still the day before.
    expect(formatDate(new Date('2026-01-05T01:30:00Z'))).toBe('04/01/2026');
    expect(formatDateTime(new Date('2026-12-16T22:20:00Z'))).toBe('16/12/2026 19:20');
    expect(formatPrice('42000.00')).toBe('$ 42.000');
    expect(formatPrice('13200.50')).toBe('$ 13.200,5');
  });
});

describe('ticketsMessage', () => {
  it('shows the segment, every seat and the total, and escapes what the buyer typed', () => {
    const { html, subject } = message();
    expect(subject).toBe('Tus boletos BL-ABC234: Terminal de Retiro a Terminal de Córdoba');
    expect(html).toContain('Tus boletos están listos');
    expect(html).toContain('07:00');
    expect(html).toContain('17:30');
    expect(html).toContain('TK-DEF567');
    expect(html).toContain('TK-GHJ890');
    expect(html).toContain('$ 84.000');
    expect(html).toContain('Juana &#60;Pérez&#62;');
    expect(html).not.toContain('<Pérez>');
    // docs/DESIGN.md §1: no "·" separators.
    expect(html).not.toContain('·');
  });

  it('has a plain text version with the links', () => {
    const { text } = message();
    expect(text).toContain('Asiento 4, Juana <Pérez>, DNI 30123456, $ 42.000. Boleto TK-DEF567');
    expect(text).toContain('Asiento 5, Tomás Pérez, $ 42.000.');
    expect(text).toContain('Ver mi compra: https://example.com/compra/BL-ABC234?t=abc');
  });
});
