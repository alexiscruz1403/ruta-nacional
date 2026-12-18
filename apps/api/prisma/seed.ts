import 'dotenv/config';
import { randomBytes, randomInt } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'argon2';
import {
  ALL_DAYS_MASK,
  type SeatCell,
  type SeatType,
  WORKDAYS_MASK,
  dateInBuenosAires,
  expandSchedule,
  multiplyPrice,
  numberSeats,
  reverseRouteStops,
  percentOf,
  segmentPrice,
} from '@boleteria/shared';
import {
  PrismaClient,
  type Prisma,
  type UserRole,
  type VehicleStatus,
} from '../src/generated/prisma/client';

/**
 * Demo data (SPEC §10). Idempotent: running it twice leaves the same result.
 * Rows are looked up by a natural key (name, email) and updated in place.
 */

/** Shared password of the demo users (also in the README). */
export const DEMO_PASSWORD = 'demo1234';

const BRANCHES = [
  {
    name: 'Casa central Retiro',
    city: 'Buenos Aires',
    address: 'Av. Antártida Argentina 1250, local 12',
    phone: '011 4311-0000',
  },
  { name: 'Sucursal Rosario', city: 'Rosario', address: 'Cafferata 702', phone: '0341 437-0000' },
  { name: 'Sucursal Córdoba', city: 'Córdoba', address: 'Bv. Perón 380', phone: '0351 434-0000' },
] as const;

const TERMINALS = [
  {
    name: 'Terminal de Retiro',
    city: 'Buenos Aires',
    province: 'Ciudad Autónoma de Buenos Aires',
    address: 'Av. Antártida Argentina 1250',
    lat: -34.5889,
    lng: -58.3746,
    branch: 'Casa central Retiro',
  },
  {
    name: 'Terminal Mariano Moreno',
    city: 'Rosario',
    province: 'Santa Fe',
    address: 'Cafferata 702',
    lat: -32.9419,
    lng: -60.6639,
    branch: 'Sucursal Rosario',
  },
  {
    name: 'Terminal de Córdoba',
    city: 'Córdoba',
    province: 'Córdoba',
    address: 'Bv. Perón 380',
    lat: -31.4241,
    lng: -64.1757,
    branch: 'Sucursal Córdoba',
  },
  {
    name: 'Terminal de Mar del Plata',
    city: 'Mar del Plata',
    province: 'Buenos Aires',
    address: 'Av. Pedro Luro 4500',
    lat: -37.9934,
    lng: -57.5704,
    branch: null,
  },
  {
    name: 'Terminal del Sol',
    city: 'Mendoza',
    province: 'Mendoza',
    address: 'Av. Gobernador Videla 100',
    lat: -32.8935,
    lng: -68.8302,
    branch: null,
  },
  {
    name: 'Terminal de Santa Fe',
    city: 'Santa Fe',
    province: 'Santa Fe',
    address: 'Belgrano 2910',
    lat: -31.6407,
    lng: -60.7006,
    branch: null,
  },
] as const;

const USERS: { email: string; fullName: string; role: UserRole; branch?: string }[] = [
  { email: 'admin@demo.com', fullName: 'Marta Sosa', role: 'ADMIN' },
  { email: 'operador@demo.com', fullName: 'Gustavo Ríos', role: 'OPERATOR' },
  {
    email: 'vendedor@demo.com',
    fullName: 'Lucía Ferreyra',
    role: 'SELLER',
    branch: 'Casa central Retiro',
  },
  { email: 'conductor@demo.com', fullName: 'Ramón Acosta', role: 'DRIVER' },
  { email: 'cliente@demo.com', fullName: 'Sofía Benítez', role: 'CUSTOMER' },
];

// ─── Stage 2: fleet and network ───────────────────────────────────────────────

/** Rows of `cols` columns with the aisle in the middle one. */
function seatRows(deck: number, fromRow: number, toRow: number, type: (row: number) => SeatType) {
  const cells: SeatCell[] = [];
  for (let row = fromRow; row <= toRow; row++) {
    for (const col of [1, 2, 4, 5]) cells.push({ deck, row, col, seatType: type(row) });
  }
  return cells;
}

const LAYOUTS = [
  {
    name: 'Semicama 44',
    decks: [{ rows: 11, cols: 5 }],
    seats: seatRows(1, 1, 11, () => 'SEMI_CAMA'),
  },
  {
    // Lower deck: 12 cama seats behind the driver. Upper deck: 4 especial up front + 44 semicama.
    name: 'Doble piso 60',
    decks: [
      { rows: 3, cols: 5 },
      { rows: 12, cols: 5 },
    ],
    seats: [
      ...seatRows(1, 1, 3, () => 'CAMA'),
      ...seatRows(2, 1, 12, (row) => (row === 1 ? 'ESPECIAL' : 'SEMI_CAMA')),
    ],
  },
] as const;

const VEHICLES: {
  plate: string;
  internalNumber: string;
  brand: string;
  model: string;
  year: number;
  layout: (typeof LAYOUTS)[number]['name'];
  status?: VehicleStatus;
}[] = [
  {
    plate: 'AE123BC',
    internalNumber: '101',
    brand: 'Mercedes-Benz',
    model: 'O500 RSD',
    year: 2021,
    layout: 'Semicama 44',
  },
  {
    plate: 'AE456DF',
    internalNumber: '102',
    brand: 'Mercedes-Benz',
    model: 'O500 RSD',
    year: 2021,
    layout: 'Semicama 44',
  },
  {
    plate: 'AF789GH',
    internalNumber: '103',
    brand: 'Scania',
    model: 'K410 IB',
    year: 2022,
    layout: 'Semicama 44',
  },
  {
    plate: 'AF321JK',
    internalNumber: '104',
    brand: 'Volvo',
    model: 'B450R',
    year: 2023,
    layout: 'Semicama 44',
    status: 'MAINTENANCE',
  },
  {
    plate: 'AG654LM',
    internalNumber: '201',
    brand: 'Marcopolo',
    model: 'Paradiso G8 1800 DD',
    year: 2023,
    layout: 'Doble piso 60',
  },
  {
    plate: 'AG987NP',
    internalNumber: '202',
    brand: 'Marcopolo',
    model: 'Paradiso G8 1800 DD',
    year: 2024,
    layout: 'Doble piso 60',
  },
  {
    plate: 'AH147QR',
    internalNumber: '203',
    brand: 'Scania',
    model: 'K440 DD',
    year: 2024,
    layout: 'Doble piso 60',
  },
  {
    plate: 'AH258ST',
    internalNumber: '204',
    brand: 'Volvo',
    model: 'B450R DD',
    year: 2025,
    layout: 'Doble piso 60',
  },
];

/** License expiry relative to today, so the demo always shows one expiring and one expired. */
const DRIVERS = [
  { email: 'conductor@demo.com', fullName: 'Ramón Acosta', license: 'B-20481733', days: 540 },
  { email: 'hector.medina@demo.com', fullName: 'Héctor Medina', license: 'B-18220415', days: 820 },
  { email: 'silvina.paz@demo.com', fullName: 'Silvina Paz', license: 'B-25117890', days: 380 },
  { email: 'diego.luna@demo.com', fullName: 'Diego Luna', license: 'B-22904561', days: 35 },
  { email: 'carla.ortiz@demo.com', fullName: 'Carla Ortiz', license: 'B-27330218', days: -12 },
] as const;

const STOPS = [
  {
    name: 'Zárate',
    city: 'Zárate',
    province: 'Buenos Aires',
    address: 'Av. Lavalle 1200',
    lat: -34.0981,
    lng: -59.0286,
  },
  {
    name: 'San Nicolás',
    city: 'San Nicolás de los Arroyos',
    province: 'Buenos Aires',
    address: 'Av. Savio 1500',
    lat: -33.3342,
    lng: -60.2108,
  },
  {
    name: 'San Lorenzo',
    city: 'San Lorenzo',
    province: 'Santa Fe',
    address: 'Av. San Martín 1800',
    lat: -32.7452,
    lng: -60.7376,
  },
  {
    name: 'Villa María',
    city: 'Villa María',
    province: 'Córdoba',
    address: 'Bv. España 450',
    lat: -32.4075,
    lng: -63.2402,
  },
  {
    name: 'Chascomús',
    city: 'Chascomús',
    province: 'Buenos Aires',
    address: 'Av. Lastra 300',
    lat: -35.5774,
    lng: -58.0089,
  },
  {
    name: 'Dolores',
    city: 'Dolores',
    province: 'Buenos Aires',
    address: 'Belgrano 450',
    lat: -36.3132,
    lng: -57.6792,
  },
  {
    name: 'Maipú',
    city: 'Maipú',
    province: 'Buenos Aires',
    address: 'Ruta 2 km 270',
    lat: -36.8644,
    lng: -57.8828,
  },
  {
    name: 'Venado Tuerto',
    city: 'Venado Tuerto',
    province: 'Santa Fe',
    address: 'Av. Santa Fe 1800',
    lat: -33.7456,
    lng: -61.9688,
  },
  {
    name: 'Río Cuarto',
    city: 'Río Cuarto',
    province: 'Córdoba',
    address: 'Sobremonte 1600',
    lat: -33.1232,
    lng: -64.3493,
  },
  {
    name: 'San Luis',
    city: 'San Luis',
    province: 'San Luis',
    address: 'España 900',
    lat: -33.3017,
    lng: -66.3378,
  },
];

/** Outbound stops: [stop name, minutes from the origin, dwell, cumulative fare]. */
type Leg = [string, number, number, number];

const LINES: { code: string; name: string; outbound: string; return: string; legs: Leg[] }[] = [
  {
    code: 'L1',
    name: 'Buenos Aires a Córdoba',
    outbound: 'Retiro a Córdoba',
    return: 'Córdoba a Retiro',
    legs: [
      ['Terminal de Retiro', 0, 0, 0],
      ['Zárate', 80, 5, 7800],
      ['San Nicolás', 165, 5, 13200],
      ['Terminal Mariano Moreno', 250, 15, 18500],
      ['Villa María', 465, 10, 33000],
      ['Terminal de Córdoba', 615, 0, 42000],
    ],
  },
  {
    code: 'L2',
    name: 'Buenos Aires a Mar del Plata',
    outbound: 'Retiro a Mar del Plata',
    return: 'Mar del Plata a Retiro',
    legs: [
      ['Terminal de Retiro', 0, 0, 0],
      ['Chascomús', 120, 5, 9800],
      ['Dolores', 200, 10, 15500],
      ['Maipú', 255, 5, 19800],
      ['Terminal de Mar del Plata', 330, 0, 26500],
    ],
  },
  {
    code: 'L3',
    name: 'Rosario a Mendoza',
    outbound: 'Rosario a Mendoza',
    return: 'Mendoza a Rosario',
    legs: [
      ['Terminal Mariano Moreno', 0, 0, 0],
      ['Venado Tuerto', 150, 5, 11000],
      ['Río Cuarto', 330, 20, 24000],
      ['San Luis', 560, 15, 39000],
      ['Terminal del Sol', 800, 0, 56000],
    ],
  },
  {
    code: 'L4',
    name: 'Buenos Aires a Santa Fe',
    outbound: 'Retiro a Santa Fe',
    return: 'Santa Fe a Retiro',
    legs: [
      ['Terminal de Retiro', 0, 0, 0],
      ['Zárate', 80, 5, 7500],
      ['San Nicolás', 170, 5, 13000],
      ['Terminal Mariano Moreno', 260, 15, 19500],
      ['San Lorenzo', 320, 5, 23000],
      ['Terminal de Santa Fe', 430, 0, 29500],
    ],
  },
];

function addDays(day: string, days: number): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000);
}

async function seedFleetAndNetwork(
  prisma: PrismaClient,
  passwordHash: string,
  terminalIds: Map<string, string>,
): Promise<string> {
  const layoutIds = new Map<string, { id: string; capacity: number }>();
  for (const layout of LAYOUTS) {
    const numbered = numberSeats(layout.seats);
    const existing = await prisma.seatLayout.findFirst({ where: { name: layout.name } });
    const row = await prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.layoutSeat.deleteMany({ where: { layoutId: existing.id } });
        await tx.seatLayoutDeck.deleteMany({ where: { layoutId: existing.id } });
      }
      const data = {
        name: layout.name,
        decks: { create: layout.decks.map((d, i) => ({ deck: i + 1, ...d })) },
        seats: { create: numbered },
      };
      return existing
        ? tx.seatLayout.update({ where: { id: existing.id }, data })
        : tx.seatLayout.create({ data });
    });
    layoutIds.set(layout.name, { id: row.id, capacity: numbered.length });
  }

  for (const { layout, ...v } of VEHICLES) {
    const l = layoutIds.get(layout)!;
    const data = { ...v, status: v.status ?? 'ACTIVE', layoutId: l.id, capacity: l.capacity };
    await prisma.vehicle.upsert({ where: { plate: v.plate }, create: data, update: data });
  }

  const today = dateInBuenosAires();
  for (const d of DRIVERS) {
    const user = await prisma.user.upsert({
      where: { email: d.email },
      create: {
        email: d.email,
        fullName: d.fullName,
        role: 'DRIVER',
        passwordHash,
        emailVerifiedAt: new Date(),
      },
      update: { fullName: d.fullName, role: 'DRIVER', active: true },
    });
    const profile = {
      licenseNumber: d.license,
      licenseCategory: 'D2',
      licenseExpiresAt: addDays(today, d.days),
    };
    await prisma.driverProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...profile },
      update: profile,
    });
  }

  const stopIds = new Map<string, string>();
  // Every terminal is also a stop with the terminal's place (TerminalsService keeps it in sync).
  for (const { branch: _branch, ...t } of TERMINALS) {
    const terminalId = terminalIds.get(t.name)!;
    const data = { ...t, active: true };
    const row = await prisma.stop.upsert({
      where: { terminalId },
      create: { ...data, terminalId },
      update: data,
    });
    stopIds.set(t.name, row.id);
  }
  const stopData: Prisma.StopUncheckedCreateInput[] = [...STOPS];
  for (const data of stopData) {
    const existing = await prisma.stop.findFirst({ where: { name: data.name, terminalId: null } });
    const row = existing
      ? await prisma.stop.update({ where: { id: existing.id }, data: { ...data, active: true } })
      : await prisma.stop.create({ data });
    stopIds.set(data.name, row.id);
  }

  for (const line of LINES) {
    const l = await prisma.line.upsert({
      where: { code: line.code },
      create: { code: line.code, name: line.name },
      update: { name: line.name, active: true },
    });
    const outbound = line.legs.map(([name, minutes, dwell, fare]) => ({
      stopId: stopIds.get(name)!,
      minutesFromStart: minutes,
      dwellMinutes: dwell,
      fareFromStart: fare,
      boardingAllowed: true,
      alightingAllowed: true,
    }));
    const directions = [
      { direction: 'OUTBOUND' as const, name: line.outbound, stops: outbound },
      { direction: 'RETURN' as const, name: line.return, stops: reverseRouteStops(outbound) },
    ];
    for (const r of directions) {
      const route = await prisma.route.upsert({
        where: { lineId_direction: { lineId: l.id, direction: r.direction } },
        create: { lineId: l.id, direction: r.direction, name: r.name },
        update: { name: r.name, active: true },
      });
      // Same strategy as PUT /routes/:id/stops: rows matched by stop, order checked at commit.
      await prisma.$transaction(async (tx) => {
        await tx.routeStop.deleteMany({
          where: { routeId: route.id, stopId: { notIn: r.stops.map((s) => s.stopId) } },
        });
        for (const [i, s] of r.stops.entries()) {
          const data = {
            ...s,
            stopOrder: i + 1,
            fareFromStart: Number(s.fareFromStart).toFixed(2),
          };
          await tx.routeStop.upsert({
            where: { routeId_stopId: { routeId: route.id, stopId: s.stopId } },
            create: { routeId: route.id, ...data },
            update: data,
          });
        }
      });
    }
  }

  return `${LAYOUTS.length} seat layouts, ${VEHICLES.length} vehicles, ${DRIVERS.length} drivers, ${TERMINALS.length + stopData.length} stops, ${LINES.length} lines with outbound and return`;
}

/**
 * Schedules of the demo. Defaults are chosen so they never overlap: each vehicle and driver
 * runs one trip a day. Some have no defaults (or a driver with an expired license) so the
 * back office shows trips to assign by hand.
 */
const SCHEDULES: {
  line: string;
  direction: 'OUTBOUND' | 'RETURN';
  first: string;
  last?: string;
  every?: number;
  days: number;
  vehicle?: string;
  driver?: string;
}[] = [
  {
    line: 'L1',
    direction: 'OUTBOUND',
    first: '07:00',
    days: ALL_DAYS_MASK,
    vehicle: 'AE123BC',
    driver: 'conductor@demo.com',
  },
  {
    line: 'L1',
    direction: 'OUTBOUND',
    first: '22:30',
    days: ALL_DAYS_MASK,
    vehicle: 'AG654LM',
    driver: 'silvina.paz@demo.com',
  },
  {
    line: 'L1',
    direction: 'RETURN',
    first: '08:00',
    days: ALL_DAYS_MASK,
    vehicle: 'AE456DF',
    driver: 'hector.medina@demo.com',
  },
  { line: 'L2', direction: 'OUTBOUND', first: '08:00', last: '20:00', every: 180, days: 112 },
  {
    line: 'L2',
    direction: 'RETURN',
    first: '18:00',
    days: ALL_DAYS_MASK,
    vehicle: 'AF789GH',
    driver: 'diego.luna@demo.com',
  },
  {
    line: 'L3',
    direction: 'OUTBOUND',
    first: '20:00',
    days: ALL_DAYS_MASK,
    vehicle: 'AG987NP',
    driver: 'carla.ortiz@demo.com',
  },
  { line: 'L3', direction: 'RETURN', first: '19:00', days: 1 | 4 | 16, vehicle: 'AH147QR' },
  { line: 'L4', direction: 'OUTBOUND', first: '09:30', days: WORKDAYS_MASK, vehicle: 'AH258ST' },
  { line: 'L4', direction: 'RETURN', first: '14:00', days: WORKDAYS_MASK },
];

/** Days of trips the seed generates, like the nightly job (TRIP_GENERATION_DAYS). */
const SEED_TRIP_DAYS = 30;

const toTime = (t: string) => new Date(`1970-01-01T${t}:00Z`);

async function seedSchedules(prisma: PrismaClient): Promise<string> {
  const today = dateInBuenosAires();
  const validTo = addDays(today, 180);
  const now = new Date();
  let schedules = 0;
  let trips = 0;
  for (const s of SCHEDULES) {
    const route = await prisma.route.findFirstOrThrow({
      where: { direction: s.direction, line: { code: s.line } },
      include: { stops: { orderBy: { stopOrder: 'desc' }, take: 1 } },
    });
    const vehicle = s.vehicle
      ? await prisma.vehicle.findUniqueOrThrow({ where: { plate: s.vehicle } })
      : null;
    const driver = s.driver
      ? await prisma.user.findUniqueOrThrow({
          where: { email: s.driver },
          include: { driverProfile: true },
        })
      : null;
    const data = {
      routeId: route.id,
      firstDeparture: toTime(s.first),
      lastDeparture: s.last ? toTime(s.last) : null,
      frequencyMinutes: s.every ?? null,
      daysOfWeek: s.days,
      validFrom: addDays(today, 0),
      validTo,
      defaultVehicleId: vehicle?.id ?? null,
      defaultDriverId: driver?.id ?? null,
      active: true,
    };
    const existing = await prisma.schedule.findFirst({
      where: { routeId: route.id, firstDeparture: data.firstDeparture },
    });
    const schedule = existing
      ? await prisma.schedule.update({ where: { id: existing.id }, data })
      : await prisma.schedule.create({ data });
    schedules++;

    const duration = route.stops[0]!.minutesFromStart;
    const planned = expandSchedule(
      {
        firstDeparture: s.first,
        lastDeparture: s.last ?? null,
        frequencyMinutes: s.every ?? null,
        daysOfWeek: s.days,
        validFrom: today,
        validTo: validTo.toISOString().slice(0, 10),
      },
      today,
      addDays(today, SEED_TRIP_DAYS - 1)
        .toISOString()
        .slice(0, 10),
    ).filter((p) => p.departureAt > now);
    const licenseUntil = driver?.driverProfile?.licenseExpiresAt.toISOString().slice(0, 10);
    // Same rules as the generator: an inactive vehicle or an expired license is not assigned.
    const created = await prisma.trip.createMany({
      data: planned.map((p) => ({
        routeId: route.id,
        scheduleId: schedule.id,
        serviceDate: addDays(p.serviceDate, 0),
        departureAt: p.departureAt,
        arrivalAt: new Date(p.departureAt.getTime() + duration * 60_000),
        vehicleId: vehicle?.status === 'ACTIVE' ? vehicle.id : null,
        driverId: driver && licenseUntil && licenseUntil >= p.serviceDate ? driver.id : null,
      })),
      skipDuplicates: true,
    });
    trips += created.count;
  }
  return `${schedules} schedules, ${trips} new trips for the next ${SEED_TRIP_DAYS} days`;
}

// ─── Stage 4: box office sales ────────────────────────────────────────────────

const PASSENGERS = [
  ['Juan', 'Pérez'],
  ['María', 'Gómez'],
  ['Carlos', 'Fernández'],
  ['Laura', 'Martínez'],
  ['Pablo', 'Romero'],
  ['Valeria', 'Díaz'],
  ['Andrés', 'Torres'],
  ['Florencia', 'Ruiz'],
  ['Martín', 'Álvarez'],
  ['Camila', 'Herrera'],
] as const;

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const code = (prefix: 'BL' | 'TK') =>
  `${prefix}-${Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`;

interface SaleSpec {
  seats: number[];
  from: number;
  to: number;
}

/**
 * Paid box office sales on the next L1 07:00 trips, so the seat map shows seats reused by
 * segment (Retiro → Rosario and Rosario → Córdoba on the same seats) and a nearly sold out trip.
 * Trips that already have tickets are left alone, so running it again changes nothing.
 */
async function seedSales(prisma: PrismaClient): Promise<string> {
  const seller = await prisma.user.findUniqueOrThrow({ where: { email: 'vendedor@demo.com' } });
  const route = await prisma.route.findFirstOrThrow({
    where: { direction: 'OUTBOUND', line: { code: 'L1' } },
    include: { stops: { orderBy: { stopOrder: 'asc' } } },
  });
  const trips = await prisma.trip.findMany({
    where: {
      routeId: route.id,
      status: 'SCHEDULED',
      vehicleId: { not: null },
      departureAt: { gt: new Date(Date.now() + 3 * 3_600_000) },
      schedule: { firstDeparture: toTime('07:00') },
    },
    include: {
      vehicle: { include: { layout: { include: { seats: true } } } },
      _count: { select: { tickets: true } },
    },
    orderBy: { departureAt: 'asc' },
    take: 2,
  });
  const rosario = route.stops.find((s) => s.stopOrder === 4) ? 4 : 2;
  const last = route.stops.at(-1)!.stopOrder;

  let purchases = 0;
  let tickets = 0;
  for (const [index, trip] of trips.entries()) {
    if (trip._count.tickets > 0 || !trip.vehicle) continue;
    const numbers = trip.vehicle.layout.seats.map((s) => s.seatNumber).sort((a, b) => a - b);
    const sales: SaleSpec[] =
      index === 0
        ? [
            // Seats 1-2 sold twice (both halves), 3-4 free from Rosario, 5-6 free up to it.
            { seats: numbers.slice(0, 4), from: 1, to: rosario },
            { seats: [...numbers.slice(0, 2), ...numbers.slice(4, 6)], from: rosario, to: last },
            { seats: numbers.slice(6, 8), from: 1, to: last },
          ]
        : // Nearly sold out: everything but the last three seats, in sales of up to five.
          Array.from({ length: Math.ceil((numbers.length - 3) / 5) }, (_, i) => ({
            seats: numbers.slice(0, numbers.length - 3).slice(i * 5, i * 5 + 5),
            from: 1,
            to: last,
          }));

    for (const [n, sale] of sales.entries()) {
      const origin = route.stops.find((s) => s.stopOrder === sale.from)!;
      const destination = route.stops.find((s) => s.stopOrder === sale.to)!;
      const price = segmentPrice(
        origin.fareFromStart.toString(),
        destination.fareFromStart.toString(),
      );
      const buyer = PASSENGERS[n % PASSENGERS.length]!;
      const paidAt = new Date();
      await prisma.purchase.create({
        data: {
          code: code('BL'),
          sellerId: seller.id,
          branchId: seller.branchId,
          channel: 'BOX_OFFICE',
          buyerName: `${buyer[0]} ${buyer[1]}`,
          total: multiplyPrice(price, sale.seats.length),
          status: 'PAID',
          expiresAt: paidAt,
          paidAt,
          tickets: {
            create: sale.seats.map((seatNumber, i) => {
              const [firstName, lastName] = PASSENGERS[(n + i) % PASSENGERS.length]!;
              return {
                code: code('TK'),
                tripId: trip.id,
                seatNumber,
                fromOrder: sale.from,
                toOrder: sale.to,
                originStopId: origin.stopId,
                destinationStopId: destination.stopId,
                passengerFirstName: firstName,
                passengerLastName: lastName,
                docType: 'DNI',
                docNumber: String(30_000_000 + randomInt(9_999_999)),
                price,
                status: 'CONFIRMED',
              };
            }),
          },
        },
      });
      purchases++;
      tickets += sale.seats.length;
    }
  }
  return `${purchases} box office sales (${tickets} tickets)`;
}

// ─── Stage 6: boarding ────────────────────────────────────────────────────────

/**
 * Extra trip of conductor@demo.com leaving about 45 minutes after the seed runs, with box office
 * sales on several segments and a few passengers already on board, so the driver app has a trip
 * inside the boarding window. Tries the shortest routes and the active vehicles until one fits
 * the driver's and vehicle's free time; skipped when the driver already has a trip near now.
 */
async function seedBoardingDemo(prisma: PrismaClient): Promise<string> {
  const driver = await prisma.user.findUniqueOrThrow({ where: { email: 'conductor@demo.com' } });
  const seller = await prisma.user.findUniqueOrThrow({ where: { email: 'vendedor@demo.com' } });
  const now = Date.now();
  const near = await prisma.trip.count({
    where: {
      driverId: driver.id,
      status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
      departureAt: { gt: new Date(now - 3_600_000), lt: new Date(now + 2 * 3_600_000) },
    },
  });
  if (near > 0) return 'boarding demo trip already there';

  const departureAt = new Date(Math.ceil((now + 45 * 60_000) / 300_000) * 300_000);
  const routes = await prisma.route.findMany({
    include: { line: true, stops: { orderBy: { stopOrder: 'asc' } } },
  });
  routes.sort((a, b) => a.stops.at(-1)!.minutesFromStart - b.stops.at(-1)!.minutesFromStart);
  const vehicles = await prisma.vehicle.findMany({
    where: { status: 'ACTIVE' },
    include: { layout: { include: { seats: true } } },
  });

  for (const route of routes) {
    const last = route.stops.at(-1)!;
    for (const vehicle of vehicles) {
      let tripId: string;
      try {
        tripId = (
          await prisma.trip.create({
            data: {
              routeId: route.id,
              vehicleId: vehicle.id,
              driverId: driver.id,
              serviceDate: new Date(`${dateInBuenosAires(departureAt)}T00:00:00Z`),
              departureAt,
              arrivalAt: new Date(departureAt.getTime() + last.minutesFromStart * 60_000),
            },
          })
        ).id;
      } catch (error) {
        // 23P01: the driver or the vehicle is busy then (trips EXCLUDE constraints).
        if (String(error).includes('23P01')) continue;
        throw error;
      }

      const numbers = vehicle.layout.seats.map((s) => s.seatNumber).sort((a, b) => a - b);
      const mid = route.stops[Math.floor(route.stops.length / 2)]!;
      const first = route.stops[0]!;
      const sales: SaleSpec[] = [
        { seats: numbers.slice(0, 6), from: first.stopOrder, to: last.stopOrder },
        { seats: numbers.slice(6, 9), from: first.stopOrder, to: mid.stopOrder },
        { seats: numbers.slice(6, 9), from: mid.stopOrder, to: last.stopOrder },
      ];
      let tickets = 0;
      for (const [n, sale] of sales.entries()) {
        const origin = route.stops.find((s) => s.stopOrder === sale.from)!;
        const destination = route.stops.find((s) => s.stopOrder === sale.to)!;
        const price = segmentPrice(
          origin.fareFromStart.toString(),
          destination.fareFromStart.toString(),
        );
        const buyer = PASSENGERS[(n + 3) % PASSENGERS.length]!;
        const paidAt = new Date();
        await prisma.purchase.create({
          data: {
            code: code('BL'),
            sellerId: seller.id,
            branchId: seller.branchId,
            channel: 'BOX_OFFICE',
            buyerName: `${buyer[0]} ${buyer[1]}`,
            total: multiplyPrice(price, sale.seats.length),
            status: 'PAID',
            expiresAt: paidAt,
            paidAt,
            tickets: {
              create: sale.seats.map((seatNumber, i) => {
                const [firstName, lastName] = PASSENGERS[(n * 3 + i) % PASSENGERS.length]!;
                // The first two passengers of the trip are already on board.
                const boarded = n === 0 && i < 2;
                return {
                  code: code('TK'),
                  tripId,
                  seatNumber,
                  fromOrder: sale.from,
                  toOrder: sale.to,
                  originStopId: origin.stopId,
                  destinationStopId: destination.stopId,
                  passengerFirstName: firstName,
                  passengerLastName: lastName,
                  docType: 'DNI',
                  docNumber: String(30_000_000 + randomInt(9_999_999)),
                  price,
                  status: 'CONFIRMED',
                  ...(boarded
                    ? {
                        boardingStatus: 'BOARDED' as const,
                        boardedAt: paidAt,
                        boardedStopOrder: sale.from,
                      }
                    : {}),
                };
              }),
            },
          },
        });
        tickets += sale.seats.length;
      }
      return `boarding demo trip ${route.line.code} at ${departureAt.toISOString()} (${tickets} tickets)`;
    }
  }
  return 'boarding demo trip skipped: the demo driver has no free time now';
}

// ─── Stage 7: trip control and incidents ──────────────────────────────────────

/**
 * A trip in progress right now, so the back office has something live: another driver left the
 * first stop a while ago, went through the stops up to the middle one (arriving 12 minutes late
 * there) and is on the road to the next. Passengers on board, two no shows, and two incidents
 * (one resolved). Skipped when there is already a trip in progress. The demo driver keeps the
 * trip of the boarding demo to start it from the app.
 */
async function seedTripControlDemo(prisma: PrismaClient): Promise<string> {
  if ((await prisma.trip.count({ where: { status: 'IN_PROGRESS' } })) > 0) {
    return 'trip in progress already there';
  }
  const drivers = await prisma.user.findMany({
    where: { role: 'DRIVER', active: true, email: { not: 'conductor@demo.com' } },
  });
  const operator = await prisma.user.findUniqueOrThrow({ where: { email: 'operador@demo.com' } });
  const seller = await prisma.user.findUniqueOrThrow({ where: { email: 'vendedor@demo.com' } });
  const routes = await prisma.route.findMany({
    include: { line: true, stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } } },
  });
  // The most stops first: the timeline shows more.
  routes.sort((a, b) => b.stops.length - a.stops.length);
  const vehicles = await prisma.vehicle.findMany({
    where: { status: 'ACTIVE' },
    include: { layout: { include: { seats: true } } },
  });
  const now = Date.now();
  const minute = 60_000;

  for (const route of routes) {
    const stops = route.stops;
    const last = stops.at(-1)!;
    const midIndex = Math.floor((stops.length - 1) / 2);
    const mid = stops[midIndex]!;
    if (midIndex === 0 || last.minutesFromStart - mid.minutesFromStart < 60) continue;
    // Left the middle stop (12 minutes late) 25 minutes ago.
    const midDeparture = now - 25 * minute;
    const departureAt = new Date(
      Math.floor(
        (midDeparture - 12 * minute - (mid.minutesFromStart + mid.dwellMinutes) * minute) / minute,
      ) * minute,
    );
    for (const driver of drivers) {
      for (const vehicle of vehicles) {
        let tripId: string;
        try {
          tripId = (
            await prisma.trip.create({
              data: {
                routeId: route.id,
                vehicleId: vehicle.id,
                driverId: driver.id,
                serviceDate: new Date(`${dateInBuenosAires(departureAt)}T00:00:00Z`),
                departureAt,
                arrivalAt: new Date(departureAt.getTime() + last.minutesFromStart * minute),
                status: 'IN_PROGRESS',
                actualDepartureAt: departureAt,
              },
            })
          ).id;
        } catch (error) {
          // 23P01: the driver or the vehicle is busy then (trips EXCLUDE constraints).
          if (String(error).includes('23P01')) continue;
          throw error;
        }

        // Delay grows along the way: on time at the start, 12 minutes at the middle stop.
        const delayAt = (i: number) => Math.round((12 * i) / midIndex);
        await prisma.tripStopEvent.createMany({
          data: stops.map((rs, i) => {
            const scheduledArrival = new Date(departureAt.getTime() + rs.minutesFromStart * minute);
            if (i > midIndex) return { tripId, routeStopId: rs.id, scheduledArrival };
            const arrival = new Date(scheduledArrival.getTime() + delayAt(i) * minute);
            const departure =
              i === midIndex
                ? new Date(midDeparture)
                : new Date(arrival.getTime() + (i === 0 ? 0 : rs.dwellMinutes) * minute);
            return {
              tripId,
              routeStopId: rs.id,
              scheduledArrival,
              actualArrival: arrival,
              actualDeparture: departure,
            };
          }),
        });

        const numbers = vehicle.layout.seats.map((s) => s.seatNumber).sort((a, b) => a - b);
        const first = stops[0]!;
        // On board to the end, two no shows at the first stop, and a few who got off already.
        const sales: (SaleSpec & { boarding: 'BOARDED' | 'NO_SHOW' | 'ALIGHTED' })[] = [
          {
            seats: numbers.slice(0, 8),
            from: first.stopOrder,
            to: last.stopOrder,
            boarding: 'BOARDED',
          },
          {
            seats: numbers.slice(8, 10),
            from: first.stopOrder,
            to: last.stopOrder,
            boarding: 'NO_SHOW',
          },
          {
            seats: numbers.slice(10, 13),
            from: first.stopOrder,
            to: mid.stopOrder,
            boarding: 'ALIGHTED',
          },
          {
            seats: numbers.slice(10, 13),
            from: mid.stopOrder,
            to: last.stopOrder,
            boarding: 'BOARDED',
          },
        ];
        for (const [n, sale] of sales.entries()) {
          const origin = stops.find((s) => s.stopOrder === sale.from)!;
          const destination = stops.find((s) => s.stopOrder === sale.to)!;
          const price = segmentPrice(
            origin.fareFromStart.toString(),
            destination.fareFromStart.toString(),
          );
          const buyer = PASSENGERS[(n + 5) % PASSENGERS.length]!;
          const paidAt = new Date(departureAt.getTime() - 2 * 24 * 60 * minute);
          const boardedAt = new Date(departureAt.getTime() + origin.minutesFromStart * minute);
          await prisma.purchase.create({
            data: {
              code: code('BL'),
              sellerId: seller.id,
              branchId: seller.branchId,
              channel: 'BOX_OFFICE',
              buyerName: `${buyer[0]} ${buyer[1]}`,
              total: multiplyPrice(price, sale.seats.length),
              status: 'PAID',
              expiresAt: paidAt,
              paidAt,
              tickets: {
                create: sale.seats.map((seatNumber, i) => {
                  const [firstName, lastName] = PASSENGERS[(n * 4 + i + 2) % PASSENGERS.length]!;
                  return {
                    code: code('TK'),
                    tripId,
                    seatNumber,
                    fromOrder: sale.from,
                    toOrder: sale.to,
                    originStopId: origin.stopId,
                    destinationStopId: destination.stopId,
                    passengerFirstName: firstName,
                    passengerLastName: lastName,
                    docType: 'DNI',
                    docNumber: String(30_000_000 + randomInt(9_999_999)),
                    price,
                    status: 'CONFIRMED',
                    boardingStatus: sale.boarding,
                    ...(sale.boarding === 'NO_SHOW'
                      ? {}
                      : { boardedAt, boardedStopOrder: sale.from }),
                    ...(sale.boarding === 'ALIGHTED'
                      ? {
                          alightedAt: new Date(
                            departureAt.getTime() + destination.minutesFromStart * minute,
                          ),
                        }
                      : {}),
                  };
                }),
              },
            },
          });
        }

        const roadStop = stops[Math.max(1, midIndex - 1)]!;
        await prisma.incident.createMany({
          data: [
            {
              tripId,
              reportedById: driver.id,
              type: 'ROAD',
              description: 'Banquina en obra antes de la parada, se avanza a paso de hombre.',
              routeStopId: roadStop.id,
              createdAt: new Date(departureAt.getTime() + roadStop.minutesFromStart * minute),
              resolvedAt: new Date(
                departureAt.getTime() + (roadStop.minutesFromStart + 40) * minute,
              ),
              resolvedById: operator.id,
            },
            {
              tripId,
              reportedById: driver.id,
              type: 'DELAY',
              description: 'Control vehicular en la ruta: esperamos unos minutos para pasar.',
              delayMinutes: 12,
              routeStopId: mid.id,
              createdAt: new Date(midDeparture - 10 * minute),
            },
          ],
        });
        return `trip in progress ${route.line.code} (${driver.fullName}, 12 min late, 2 incidents)`;
      }
    }
  }
  return 'trip in progress skipped: no driver and vehicle free now';
}

// ─── Stage 5: payments and online purchases ───────────────────────────────────

/** Same format as the API's `newQrNonce` (tickets/qr.ts). */
const qrNonce = () => randomBytes(12).toString('base64url');

/**
 * Cash payments and QR nonces for the paid box office sales that have none (also the ones an
 * older seed created), so their tickets can be shown, printed and scanned.
 */
async function seedBoxOfficePayments(prisma: PrismaClient): Promise<number> {
  const unpaid = await prisma.purchase.findMany({
    where: { channel: 'BOX_OFFICE', status: 'PAID', payments: { none: {} } },
    select: { id: true, total: true, sellerId: true },
  });
  for (const p of unpaid) {
    await prisma.payment.create({
      data: {
        purchaseId: p.id,
        provider: 'CASH',
        providerRef: `CASH-${p.id}`,
        status: 'APPROVED',
        amount: p.total,
        amountReceived: p.total,
        recordedById: p.sellerId,
      },
    });
  }
  const tickets = await prisma.ticket.findMany({
    where: { status: 'CONFIRMED', qrNonce: null, purchase: { status: 'PAID' } },
    select: { id: true },
  });
  for (const t of tickets) {
    await prisma.ticket.update({ where: { id: t.id }, data: { qrNonce: qrNonce() } });
  }
  return unpaid.length;
}

/**
 * Two online purchases of cliente@demo.com paid with Mercado Pago (simulated), on the first
 * trip with a vehicle and no tickets at least three days ahead: one paid, and one with a ticket cancelled and refunded at the
 * policy's percentage. Skipped when the customer already has purchases.
 */
async function seedOnlinePurchases(prisma: PrismaClient): Promise<number> {
  const customer = await prisma.user.findUniqueOrThrow({ where: { email: 'cliente@demo.com' } });
  if ((await prisma.purchase.count({ where: { userId: customer.id } })) > 0) return 0;
  const settings = await prisma.companySettings.findUniqueOrThrow({ where: { id: 1 } });
  const trip = await prisma.trip.findFirst({
    where: {
      status: 'SCHEDULED',
      vehicleId: { not: null },
      // Far enough to be inside the cancellation window.
      departureAt: { gt: new Date(Date.now() + 3 * 86_400_000) },
      tickets: { none: {} },
    },
    include: {
      route: { include: { stops: { orderBy: { stopOrder: 'asc' } } } },
      vehicle: { include: { layout: { include: { seats: true } } } },
    },
    orderBy: { departureAt: 'asc' },
  });
  if (!trip?.vehicle) return 0;
  const route = trip.route;
  const seats = trip.vehicle.layout.seats.map((s) => s.seatNumber).sort((a, b) => a - b);
  const origin = route.stops[0]!;
  const destination = route.stops.at(-1)!;
  const price = segmentPrice(origin.fareFromStart.toString(), destination.fareFromStart.toString());
  const paidAt = new Date(Date.now() - 2 * 86_400_000);

  const specs = [
    { seats: [seats[9]!], cancel: 0, passengers: [['Sofía', 'Benítez']] },
    {
      seats: [seats[10]!, seats[11]!],
      cancel: 1,
      passengers: [
        ['Sofía', 'Benítez'],
        ['Tomás', 'Benítez'],
      ],
    },
  ];
  for (const [n, spec] of specs.entries()) {
    const total = multiplyPrice(price, spec.seats.length);
    const refund = percentOf(price, Number(settings.refundPercent));
    const cancelledAt = new Date(paidAt.getTime() + 86_400_000);
    const purchase = await prisma.purchase.create({
      data: {
        code: code('BL'),
        userId: customer.id,
        channel: 'ONLINE',
        buyerEmail: customer.email,
        buyerName: customer.fullName,
        total,
        status: spec.cancel ? 'PARTIALLY_REFUNDED' : 'PAID',
        expiresAt: paidAt,
        mpOrderId: `ORDSEED${n}${trip.id.slice(0, 8).toUpperCase()}`,
        paidAt,
        createdAt: paidAt,
        tickets: {
          create: spec.seats.map((seatNumber, i) => {
            const cancelled = i < spec.cancel;
            const [firstName, lastName] = spec.passengers[i]!;
            return {
              code: code('TK'),
              tripId: trip.id,
              seatNumber,
              fromOrder: origin.stopOrder,
              toOrder: destination.stopOrder,
              originStopId: origin.stopId,
              destinationStopId: destination.stopId,
              passengerFirstName: firstName!,
              passengerLastName: lastName!,
              docType: 'DNI' as const,
              docNumber: String(30_000_000 + randomInt(9_999_999)),
              price,
              status: cancelled ? ('CANCELLED' as const) : ('CONFIRMED' as const),
              qrNonce: cancelled ? null : qrNonce(),
              cancelledAt: cancelled ? cancelledAt : null,
              refundAmount: cancelled ? refund : null,
            };
          }),
        },
      },
    });
    const payment = await prisma.payment.create({
      data: {
        purchaseId: purchase.id,
        provider: 'MERCADO_PAGO',
        providerRef: `PAYSEED${n}${purchase.id.slice(0, 8).toUpperCase()}`,
        status: 'APPROVED',
        amount: total,
        createdAt: paidAt,
      },
    });
    if (spec.cancel) {
      await prisma.refund.create({
        data: {
          purchaseId: purchase.id,
          paymentId: payment.id,
          amount: refund,
          reason: 'Cancelación de 1 boleto',
          status: 'DONE',
          providerRef: `REFSEED${purchase.id.slice(0, 8).toUpperCase()}`,
          requestedById: customer.id,
          createdAt: cancelledAt,
        },
      });
    }
  }
  return specs.length;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL to run the seed.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    const company = {
      legalName: 'Ruta Nacional Transporte S.A.',
      tradeName: 'Ruta Nacional',
      taxId: '30-71234567-8',
      email: 'contacto@rutanacional.example',
      phone: '0810-555-7882',
      cancelPolicy:
        'Podés cancelar hasta 24 horas antes de la salida. Te reintegramos el 80 % del valor del boleto.',
    };
    await prisma.companySettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...company },
      update: company,
    });

    const branchIds = new Map<string, string>();
    for (const b of BRANCHES) {
      const existing = await prisma.branch.findFirst({ where: { name: b.name } });
      const row = existing
        ? await prisma.branch.update({ where: { id: existing.id }, data: { ...b, active: true } })
        : await prisma.branch.create({ data: b });
      branchIds.set(b.name, row.id);
    }

    const terminalIds = new Map<string, string>();
    for (const { branch, ...t } of TERMINALS) {
      const data = {
        ...t,
        branchId: branch ? (branchIds.get(branch) ?? null) : null,
        active: true,
      };
      const existing = await prisma.terminal.findFirst({ where: { name: t.name } });
      const row = existing
        ? await prisma.terminal.update({ where: { id: existing.id }, data })
        : await prisma.terminal.create({ data });
      terminalIds.set(t.name, row.id);
    }

    const passwordHash = await hash(DEMO_PASSWORD);
    const now = new Date();
    for (const u of USERS) {
      const data = {
        fullName: u.fullName,
        role: u.role,
        branchId: u.branch ? (branchIds.get(u.branch) ?? null) : null,
        passwordHash,
        active: true,
        emailVerifiedAt: now,
      };
      await prisma.user.upsert({
        where: { email: u.email },
        create: { email: u.email, ...data },
        update: data,
      });
    }

    const stage2 = await seedFleetAndNetwork(prisma, passwordHash, terminalIds);
    const stage3 = await seedSchedules(prisma);
    const stage4 = await seedSales(prisma);
    const boarding = await seedBoardingDemo(prisma);
    const tracking = await seedTripControlDemo(prisma);
    const cashPayments = await seedBoxOfficePayments(prisma);
    const online = await seedOnlinePurchases(prisma);

    console.log(
      `Seed: company, ${BRANCHES.length} branches, ${TERMINALS.length} terminals, ${USERS.length} demo users, ${stage2}, ${stage3}, ${stage4}, ${cashPayments} cash payments, ${online} online purchases, ${boarding}, ${tracking}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
