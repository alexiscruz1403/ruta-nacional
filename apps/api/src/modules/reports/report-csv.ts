import {
  CSV_MAX_ROWS,
  type LineOccupancyRow,
  PURCHASE_STATUS_LABELS,
  type PurchaseListItem,
  SALE_CHANNEL_LABELS,
  type PunctualityRow,
  SALES_GROUP_BY_LABELS,
  type SalesReport,
  TRIP_STATUS_LABELS,
  type TripOccupancyRow,
} from '@boleteria/shared';
import { BadRequestException } from '@nestjs/common';
import { csvDate, csvDateTime, csvMoney, csvPercent, toCsv } from './csv';

/** Exports past CSV_MAX_ROWS would be too big to open: the range has to be narrowed. */
export function assertCsvSize(rows: number): void {
  if (rows > CSV_MAX_ROWS) {
    throw new BadRequestException(
      `La exportación tiene más de ${CSV_MAX_ROWS.toLocaleString('es-AR')} filas. Achicá el rango de fechas.`,
    );
  }
}

export function salesCsv(report: SalesReport): Buffer {
  const label = (key: string, text: string) => (report.groupBy === 'day' ? csvDate(key) : text);
  const figures = (r: SalesReport['totals']) => [
    r.purchases,
    r.tickets,
    csvMoney(r.online),
    csvMoney(r.boxOffice),
    csvMoney(r.gross),
    csvMoney(r.refunds),
    csvMoney(r.net),
  ];
  return toCsv(
    [
      SALES_GROUP_BY_LABELS[report.groupBy],
      'Compras',
      'Boletos',
      'Online',
      'Ventanilla',
      'Bruto',
      'Reintegros',
      'Neto',
    ],
    [
      ...report.rows.map((r) => [label(r.key, r.label), ...figures(r)]),
      ['Total', ...figures(report.totals)],
    ],
  );
}

export function tripOccupancyCsv(rows: readonly TripOccupancyRow[]): Buffer {
  return toCsv(
    ['Salida', 'Línea', 'Recorrido', 'Estado', 'Capacidad', 'Boletos', 'Ocupación %', 'Pico %'],
    rows.map((r) => [
      csvDateTime(r.departureAt),
      r.lineCode,
      r.routeName,
      TRIP_STATUS_LABELS[r.status],
      r.capacity,
      r.tickets,
      csvPercent(r.average),
      csvPercent(r.peak),
    ]),
  );
}

export function lineOccupancyCsv(rows: readonly LineOccupancyRow[]): Buffer {
  return toCsv(
    ['Línea', 'Nombre', 'Viajes', 'Boletos', 'Ocupación %', 'Pico promedio %'],
    rows.map((r) => [
      r.lineCode,
      r.lineName,
      r.trips,
      r.tickets,
      csvPercent(r.average),
      csvPercent(r.peak),
    ]),
  );
}

export function punctualityCsv(rows: readonly PunctualityRow[]): Buffer {
  return toCsv(
    [
      'Línea',
      'Nombre',
      'Viajes',
      'Demora promedio a la llegada (min)',
      'Demora promedio por parada (min)',
      'Demora máxima (min)',
      'A horario %',
    ],
    rows.map((r) => [
      r.lineCode,
      r.lineName,
      r.trips,
      r.avgArrivalDelay,
      r.avgStopDelay,
      r.maxDelay,
      csvPercent(r.onTimeRate),
    ]),
  );
}

export function purchasesCsv(rows: readonly PurchaseListItem[]): Buffer {
  return toCsv(
    [
      'Código',
      'Fecha',
      'Estado',
      'Canal',
      'Sucursal',
      'Comprador',
      'Email',
      'Línea',
      'Origen',
      'Destino',
      'Salida',
      'Boletos',
      'Total',
    ],
    rows.map((r) => [
      r.code,
      csvDateTime(r.createdAt),
      PURCHASE_STATUS_LABELS[r.status],
      SALE_CHANNEL_LABELS[r.channel],
      r.branchName,
      r.buyerName,
      r.buyerEmail,
      r.lineCode,
      r.origin.name,
      r.destination.name,
      csvDateTime(r.segmentDepartureAt),
      r.tickets,
      csvMoney(r.total),
    ]),
  );
}
