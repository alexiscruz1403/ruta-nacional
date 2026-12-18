import { describe, expect, it } from 'vitest';
import { csvDate, csvDateTime, csvMoney, toCsv } from './csv';

const text = (b: Buffer) => b.toString('utf8');

describe('toCsv', () => {
  it('starts with a BOM and separates with semicolons and CRLF', () => {
    const out = text(toCsv(['Línea', 'Ocupación'], [['L1', 45.5]]));
    expect(out).toBe('\uFEFFLínea;Ocupación\r\nL1;45,5\r\n');
  });

  it('quotes cells with separators, quotes or line breaks', () => {
    const out = text(toCsv(['A'], [['Pérez; Juan'], ['dijo "hola"'], ['dos\nlíneas']]));
    expect(out).toContain('"Pérez; Juan"');
    expect(out).toContain('"dijo ""hola"""');
    expect(out).toContain('"dos\nlíneas"');
  });

  it('neutralizes text that a spreadsheet would run as a formula', () => {
    const out = text(toCsv(['A'], [['=HYPERLINK("x")'], ['@SUM(1)']]));
    expect(out).toContain(`"'=HYPERLINK(""x"")"`);
    expect(out).toContain("'@SUM(1)");
  });

  it('leaves empty cells for null and undefined', () => {
    expect(text(toCsv(['A', 'B', 'C'], [[null, undefined, 0]]))).toContain(';;0');
  });
});

describe('formatters', () => {
  it('writes money with decimal comma', () => {
    expect(csvMoney('52300.5')).toBe('52300,50');
    expect(csvMoney(0)).toBe('0,00');
  });

  it('writes dates in Argentina', () => {
    expect(csvDateTime('2026-12-24T09:00:00Z')).toBe('24/12/2026 06:00');
    expect(csvDate('2026-12-24')).toBe('24/12/2026');
  });
});
