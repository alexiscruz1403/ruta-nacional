import { type RouteStop, type Stop } from '@boleteria/shared';
import { describe, expect, it } from 'vitest';
import {
  appendStop,
  editorIssues,
  fareMatrix,
  reversedRows,
  rowsFromRoute,
  toPayload,
} from './route-editor-state';

const stop = (id: string, name: string): Stop => ({
  id,
  name,
  city: name,
  province: 'Buenos Aires',
  address: null,
  terminalId: null,
  terminalName: null,
  lat: null,
  lng: null,
  active: true,
  routeCount: 0,
  createdAt: '',
  updatedAt: '',
});

const saved = (stopId: string, order: number, minutes: number, fare: string): RouteStop => ({
  id: `rs-${stopId}`,
  stopId,
  stopName: stopId.toUpperCase(),
  city: stopId,
  province: 'BA',
  isTerminal: false,
  lat: null,
  lng: null,
  stopOrder: order,
  minutesFromStart: minutes,
  dwellMinutes: 0,
  fareFromStart: fare,
  boardingAllowed: true,
  alightingAllowed: true,
});

describe('route editor state', () => {
  it('starts at 0 and leaves the next fare empty, which is flagged', () => {
    let rows = appendStop([], stop('a', 'Retiro'));
    rows = appendStop(rows, stop('b', 'Rosario'));
    expect(rows.map((r) => [r.minutesFromStart, r.fareFromStart])).toEqual([
      ['0', '0'],
      ['60', ''],
    ]);
    expect(editorIssues(rows)).toEqual([
      expect.objectContaining({
        index: 1,
        field: 'fareFromStart',
        message: 'Ingresá la tarifa acumulada.',
      }),
    ]);
    rows[1]!.fareFromStart = '9500,50';
    expect(editorIssues(rows)).toEqual([]);
    expect(toPayload(rows).stops[1]).toMatchObject({ minutesFromStart: 60, fareFromStart: 9500.5 });
  });

  it('flags minutes that do not grow', () => {
    const rows = rowsFromRoute([saved('a', 1, 0, '0.00'), saved('b', 2, 0, '100.00')]);
    expect(editorIssues(rows).map((i) => i.field)).toEqual(['minutesFromStart']);
  });

  it('builds the price matrix and reverses the outbound', () => {
    const outbound = [
      saved('a', 1, 0, '0.00'),
      saved('b', 2, 60, '9500.00'),
      saved('c', 3, 180, '21000.00'),
    ];
    const matrix = fareMatrix(rowsFromRoute(outbound));
    expect(matrix.map((r) => r.cells.map((c) => c.price))).toEqual([
      [9500, 21000],
      [null, 11500],
    ]);

    const back = reversedRows(outbound);
    expect(back.map((r) => [r.stopId, r.minutesFromStart, r.fareFromStart])).toEqual([
      ['c', '0', '0'],
      ['b', '120', '11500'],
      ['a', '180', '21000'],
    ]);
    expect(editorIssues(back)).toEqual([]);
  });
});
