import { randomUUID } from 'node:crypto';
import {
  DEMO_USERS,
  type LatLngTuple,
  addDays,
  dateInBuenosAires,
  expandSchedule,
  numberSeats,
  reverseRouteStops,
  zonedToUtc,
} from '@boleteria/shared';
import { type Prisma } from '../../../generated/prisma/client';
import { type Random, between, pick } from '../random';
import { planLoad, planResolution, planTrip } from '../trip-plan';
import { LAYOUTS } from './layouts-data';
import { DEMO_DRIVER_LINE, LINES, type LayoutName, STOPS, TERMINALS, daysOf } from './network-data';
import { emailName, staffPerson } from './people-data';
import { rotate } from './rotation';
import {
  type Sale,
  type SalesContext,
  type SalesRows,
  type SeedAccount,
  type SeedBranch,
  type SeedStop,
  type SeedTrip,
  addSale,
  sellTrip,
} from './sales';

/** Days of finished trips behind today. */
export const HISTORY_DAYS = 7;
/** Days of trips from today on, like the nightly generator (TRIP_GENERATION_DAYS). */
export const FUTURE_DAYS = 30;
/** Rest of a bus between two trips; longer than any delay. */
const VEHICLE_REST = 90;
/** The short line turns around in a quarter of an hour, and its delays are shorter. */
const SHORT_REST = 15;
/** A driver sleeps after a trip of more than five hours. */
const DRIVER_SLEEP = 480;
const REFUND_PERCENT = 80;
const CUSTOMERS = 40;

/** Trips whose sales go in each batch. */
const TRIPS_PER_BATCH = 60;

/** Every row of the demo, ready for createMany. The ids are set here, so it needs no database. */
export interface DemoData {
  companySettings: Prisma.CompanySettingsCreateManyInput[];
  branches: Prisma.BranchCreateManyInput[];
  users: Prisma.UserCreateManyInput[];
  driverProfiles: Prisma.DriverProfileCreateManyInput[];
  terminals: Prisma.TerminalCreateManyInput[];
  stops: Prisma.StopCreateManyInput[];
  seatLayouts: Prisma.SeatLayoutCreateManyInput[];
  seatLayoutDecks: Prisma.SeatLayoutDeckCreateManyInput[];
  layoutSeats: Prisma.LayoutSeatCreateManyInput[];
  vehicles: (Prisma.VehicleCreateManyInput & { id: string })[];
  lines: Prisma.LineCreateManyInput[];
  routes: Prisma.RouteCreateManyInput[];
  routeStops: Prisma.RouteStopCreateManyInput[];
  routeLegs: Prisma.RouteLegCreateManyInput[];
  schedules: Prisma.ScheduleCreateManyInput[];
  trips: Prisma.TripCreateManyInput[];
  tripStopEvents: Prisma.TripStopEventCreateManyInput[];
  incidents: Prisma.IncidentCreateManyInput[];
  auditLogs: Prisma.AuditLogCreateManyInput[];
  /**
   * The sales, with the log of their trips, in batches: tens of thousands of rows at once do not
   * fit in the memory of the API's container. It can be read only once.
   */
  sales: Iterable<SalesRows>;
}

export interface BuildOptions {
  now: Date;
  passwordHash: string;
  /** Traced roads, by `from>to` stop names of the outbound route. */
  paths: ReadonlyMap<string, LatLngTuple[]>;
  random?: Random;
}

const COMPANY = {
  id: 1,
  legalName: 'Ruta Nacional Transporte S.A.',
  tradeName: 'Ruta Nacional',
  taxId: '30-71234567-8',
  email: 'contacto@rutanacional.example',
  phone: '0810-555-7882',
  refundPercent: REFUND_PERCENT,
  cancelPolicy:
    'Podés cancelar hasta 24 horas antes de la salida. Te reintegramos el 80 % del valor del boleto.',
};

/** Drivers with a name of their own; the rest come from the staff list. */
const NAMED_DRIVERS = [
  { email: 'hector.medina@demo.com', fullName: 'Héctor Medina', license: 'B-18220415', days: 820 },
  { email: 'silvina.paz@demo.com', fullName: 'Silvina Paz', license: 'B-25117890', days: 380 },
  // About to expire, but still valid for every trip already loaded.
  { email: 'diego.luna@demo.com', fullName: 'Diego Luna', license: 'B-22904561', days: 35 },
] as const;
/** Expired license: shows the warning and never gets a trip. */
const EXPIRED_DRIVER = {
  email: 'carla.ortiz@demo.com',
  fullName: 'Carla Ortiz',
  license: 'B-27330218',
  days: -12,
} as const;

const CANCEL_REASONS = [
  'Corte de ruta por nieve en el camino.',
  'Desperfecto mecánico de la unidad, sin reemplazo disponible.',
  'Medida de fuerza del personal de la terminal.',
] as const;

const dbDate = (day: string) => new Date(`${day}T00:00:00Z`);
const dbTime = (time: string) => new Date(`1970-01-01T${time}:00Z`);
const minutesAfter = (date: Date, minutes: number) => new Date(+date + minutes * 60_000);

const PLATE_LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
/** `AE123BC`: the current Argentine format, different for every n. */
function plateOf(n: number): string {
  const letter = (i: number) => PLATE_LETTERS[i % PLATE_LETTERS.length]!;
  const digits = String((n * 137 + 123) % 1000).padStart(3, '0');
  return `A${'EFGH'[n % 4]!}${digits}${letter(n * 5 + 1)}${letter(n * 3 + 2)}`;
}

/** The whole demo as it is at `now`. */
export function buildDemo({
  now,
  passwordHash,
  paths,
  random = Math.random,
}: BuildOptions): DemoData {
  const today = dateInBuenosAires(now);
  const firstDay = addDays(today, -HISTORY_DAYS);
  const lastDay = addDays(today, FUTURE_DAYS - 1);
  const historyStart = zonedToUtc(firstDay, '00:00');
  // The company was set up the day before the history starts.
  const setupAt = minutesAfter(historyStart, -14 * 60);

  const data: DemoData = {
    companySettings: [COMPANY],
    branches: [],
    users: [],
    driverProfiles: [],
    terminals: [],
    stops: [],
    seatLayouts: [],
    seatLayoutDecks: [],
    layoutSeats: [],
    vehicles: [],
    lines: [],
    routes: [],
    routeStops: [],
    routeLegs: [],
    schedules: [],
    trips: [],
    tripStopEvents: [],
    incidents: [],
    auditLogs: [],
    sales: [],
  };

  // ─── Setup log ──────────────────────────────────────────────────────────────
  let setupMinute = 0;
  const setup = (
    userId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    meta: Prisma.InputJsonValue,
  ) =>
    data.auditLogs.push({
      userId,
      action,
      entity,
      entityId,
      meta,
      createdAt: minutesAfter(setupAt, (setupMinute += 2)),
    });

  // ─── Staff, branches and terminals ──────────────────────────────────────────
  let staffCount = 0;
  const addUser = (
    user: Pick<Prisma.UserCreateManyInput, 'email' | 'fullName' | 'role'> & {
      branchId?: string | null;
    },
  ): string => {
    const id = randomUUID();
    data.users.push({
      ...user,
      id,
      passwordHash,
      emailVerifiedAt: setupAt,
      createdAt: setupAt,
      lastLoginAt:
        user.role === 'CUSTOMER' ? null : minutesAfter(now, -between(random, 30, 20 * 60)),
    });
    return id;
  };
  const fullName = (n: number) => {
    const p = staffPerson(n);
    return `${p.firstName} ${p.lastName}`;
  };
  const demoUser = (role: string) => DEMO_USERS.find((u) => u.role === role)!;

  const { email: adminEmail, fullName: adminName } = demoUser('ADMIN');
  const adminId = addUser({ email: adminEmail, fullName: adminName, role: 'ADMIN' });
  const branchByCity = new Map<string, SeedBranch>();
  const operatorByEmail: { email: string; id: string }[] = [];
  const stopIds = new Map<string, { id: string; city: string }>();

  for (const { branch, slug, ...place } of TERMINALS) {
    const branchId = randomUUID();
    data.branches.push({
      id: branchId,
      name: branch.name,
      city: place.city,
      address: branch.address,
      phone: branch.phone,
    });
    setup(adminId, 'CREATED', 'branches', branchId, { name: branch.name });
    const staff = (role: 'OPERATOR' | 'SELLER', prefix: string) => {
      const demo = demoUser(role);
      const user = slug
        ? { email: `${prefix}.${slug}@demo.com`, fullName: fullName(staffCount++) }
        : { email: demo.email, fullName: demo.fullName };
      const id = addUser({ ...user, role, branchId });
      setup(adminId, 'CREATED', 'users', id, { ...user, role });
      return { id, email: user.email };
    };
    operatorByEmail.push(staff('OPERATOR', 'operador'));
    branchByCity.set(place.city, { id: branchId, sellerId: staff('SELLER', 'vendedor').id });

    const terminalId = randomUUID();
    data.terminals.push({ id: terminalId, branchId, ...place });
    setup(adminId, 'CREATED', 'terminals', terminalId, { name: place.name });
    // Every terminal is also a stop with the terminal's place (TerminalsService keeps it in sync).
    const stopId = randomUUID();
    data.stops.push({ id: stopId, terminalId, ...place });
    stopIds.set(place.name, { id: stopId, city: place.city });
  }
  for (const place of STOPS) {
    const id = randomUUID();
    data.stops.push({ id, ...place });
    stopIds.set(place.name, { id, city: place.city });
  }
  // The simulation picks the operator of an incident from the same list, by email.
  operatorByEmail.sort((a, b) => (a.email < b.email ? -1 : 1));
  const operatorId = operatorByEmail.find((o) => o.email === demoUser('OPERATOR').email)!.id;

  const demoCustomer = demoUser('CUSTOMER');
  const demoAccount: SeedAccount = {
    id: addUser({ email: demoCustomer.email, fullName: demoCustomer.fullName, role: 'CUSTOMER' }),
    email: demoCustomer.email,
    fullName: demoCustomer.fullName,
  };
  const customers: SeedAccount[] = Array.from({ length: CUSTOMERS }, (_, i) => {
    // Far from the staff's numbers, so nobody shares a name.
    const person = staffPerson(900 + i);
    const account = {
      email: `${emailName(person)}@correo.example`,
      fullName: `${person.firstName} ${person.lastName}`,
    };
    return { ...account, id: addUser({ ...account, role: 'CUSTOMER' }) };
  });

  // ─── Fleet ──────────────────────────────────────────────────────────────────
  const layouts = new Map<LayoutName, { id: string; capacity: number }>();
  for (const layout of LAYOUTS) {
    const id = randomUUID();
    const seats = numberSeats(layout.seats);
    layouts.set(layout.name, { id, capacity: seats.length });
    data.seatLayouts.push({ id, name: layout.name });
    data.seatLayoutDecks.push(...layout.decks.map((d, i) => ({ layoutId: id, deck: i + 1, ...d })));
    data.layoutSeats.push(...seats.map((s) => ({ ...s, layoutId: id })));
    setup(operatorId, 'CREATED', 'seat_layouts', id, { name: layout.name, capacity: seats.length });
  }
  const addVehicle = (
    name: LayoutName,
    status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE' = 'ACTIVE',
  ): { id: string; capacity: number } => {
    const n = data.vehicles.length;
    const layout = layouts.get(name)!;
    const { models } = LAYOUTS.find((l) => l.name === name)!;
    const [brand, model] = models[n % models.length]!;
    const vehicle = {
      id: randomUUID(),
      plate: plateOf(n),
      internalNumber: String(101 + n),
      brand,
      model,
      year: 2017 + ((n * 5) % 9),
      layoutId: layout.id,
      capacity: layout.capacity,
      status,
    };
    data.vehicles.push(vehicle);
    setup(operatorId, 'CREATED', 'vehicles', vehicle.id, {
      plate: vehicle.plate,
      internalNumber: vehicle.internalNumber,
    });
    return { id: vehicle.id, capacity: layout.capacity };
  };

  let driverCount = 0;
  const addDriver = (d: { email: string; fullName: string; license: string; days: number }) => {
    const id = addUser({ email: d.email, fullName: d.fullName, role: 'DRIVER' });
    data.driverProfiles.push({
      userId: id,
      licenseNumber: d.license,
      licenseCategory: 'D2',
      licenseExpiresAt: dbDate(addDays(today, d.days)),
    });
    setup(operatorId, 'CREATED', 'drivers', id, { fullName: d.fullName });
    return id;
  };
  const nextDriver = (): string => {
    const named = NAMED_DRIVERS[driverCount++];
    if (named) return addDriver(named);
    const n = staffCount++;
    return addDriver({
      email: `${emailName(staffPerson(n))}@demo.com`,
      fullName: fullName(n),
      license: `B-${28_000_000 + n * 7919}`,
      days: 120 + ((n * 37) % 1300),
    });
  };

  // ─── Lines, schedules and trips ─────────────────────────────────────────────
  const trips: { trip: SeedTrip; load: readonly [number, number] }[] = [];
  const generatedByDay = new Map<string, number>();

  for (const line of LINES) {
    const lineId = randomUUID();
    data.lines.push({ id: lineId, code: line.code, name: line.name });
    setup(operatorId, 'CREATED', 'lines', lineId, { code: line.code, name: line.name });

    const outbound = line.legs.map(([name, minutesFromStart, dwellMinutes, fareFromStart]) => ({
      name,
      stopId: stopIds.get(name)!.id,
      city: stopIds.get(name)!.city,
      minutesFromStart,
      dwellMinutes,
      fareFromStart,
      boardingAllowed: true,
      alightingAllowed: true,
    }));
    const planned: {
      from: 'A' | 'B';
      scheduleId: string;
      routeId: string;
      stops: SeedStop[];
      serviceDate: string;
      departureAt: Date;
      arrivalAt: Date;
    }[] = [];
    const lineSchedules: Prisma.ScheduleCreateManyInput[] = [];

    for (const direction of ['OUTBOUND', 'RETURN'] as const) {
      const routeId = randomUUID();
      const out = direction === 'OUTBOUND';
      data.routes.push({ id: routeId, lineId, direction, name: out ? line.outbound : line.return });
      const stops = (out ? outbound : reverseRouteStops(outbound)).map((s, i) => ({
        ...s,
        id: randomUUID(),
        stopOrder: i + 1,
        fareFromStart: s.fareFromStart.toFixed(2),
      }));
      data.routeStops.push(
        ...stops.map(({ name: _name, city: _city, ...s }) => ({ ...s, routeId })),
      );
      for (const [i, to] of stops.entries()) {
        const from = stops[i - 1];
        if (!from) continue;
        // The way back follows the same road.
        const path = out
          ? paths.get(`${from.name}>${to.name}`)
          : paths.get(`${to.name}>${from.name}`)?.toReversed();
        if (!path?.length) continue;
        data.routeLegs.push({
          routeId,
          fromStopId: from.stopId,
          toStopId: to.stopId,
          points: path,
          source: 'AUTO',
        });
      }

      for (const d of out ? line.departures.outbound : line.departures.return) {
        const times = {
          firstDeparture: d.first,
          lastDeparture: d.last ?? null,
          frequencyMinutes: d.every ?? null,
          daysOfWeek: daysOf(d),
          validFrom: firstDay,
          validTo: addDays(today, 180),
        };
        const scheduleId = randomUUID();
        lineSchedules.push({
          id: scheduleId,
          routeId,
          ...times,
          firstDeparture: dbTime(times.firstDeparture),
          lastDeparture: times.lastDeparture ? dbTime(times.lastDeparture) : null,
          validFrom: dbDate(times.validFrom),
          validTo: dbDate(times.validTo),
        });
        for (const p of expandSchedule(times, firstDay, lastDay)) {
          planned.push({
            from: out ? 'A' : 'B',
            scheduleId,
            routeId,
            stops,
            serviceDate: p.serviceDate,
            departureAt: p.departureAt,
            arrivalAt: minutesAfter(p.departureAt, stops.at(-1)!.minutesFromStart),
          });
        }
      }
    }

    const isDemoLine = line.code === DEMO_DRIVER_LINE;
    const duration = line.legs.at(-1)![1];
    const vehicleTurns = rotate(planned, isDemoLine ? SHORT_REST : VEHICLE_REST);
    const driverTurns = rotate(
      planned,
      isDemoLine ? SHORT_REST : duration > 300 ? DRIVER_SLEEP : VEHICLE_REST,
    );
    const vehicles = Array.from({ length: vehicleTurns.count }, (_, i) =>
      addVehicle(line.layouts[i % line.layouts.length]!),
    );
    const demoDriver = demoUser('DRIVER');
    const drivers = Array.from({ length: driverTurns.count }, (_, i) =>
      isDemoLine && i === 0
        ? addDriver({
            email: demoDriver.email,
            fullName: demoDriver.fullName,
            license: 'B-20481733',
            days: 540,
          })
        : nextDriver(),
    );

    for (const [i, p] of planned.entries()) {
      const vehicle = vehicles[vehicleTurns.units[i]!]!;
      const driverId = drivers[driverTurns.units[i]!]!;
      const id = randomUUID();
      generatedByDay.set(p.serviceDate, (generatedByDay.get(p.serviceDate) ?? 0) + 1);
      data.trips.push({
        id,
        routeId: p.routeId,
        scheduleId: p.scheduleId,
        vehicleId: vehicle.id,
        driverId,
        serviceDate: dbDate(p.serviceDate),
        departureAt: p.departureAt,
        arrivalAt: p.arrivalAt,
        status: 'SCHEDULED',
        createdAt: setupAt,
      });
      const schedule = lineSchedules.find((s) => s.id === p.scheduleId)!;
      schedule.defaultVehicleId ??= vehicle.id;
      schedule.defaultDriverId ??= driverId;
      trips.push({
        load: line.load,
        trip: {
          id,
          lineCode: line.code,
          departureAt: p.departureAt,
          stops: p.stops,
          plan: planTrip({ id, departureAt: p.departureAt, stops: p.stops }),
          cancelled: null,
          capacity: vehicle.capacity,
          taken: new Map(),
        },
      });
    }
    data.schedules.push(...lineSchedules);
  }

  // Spare units and the driver who has to renew the license.
  addVehicle('Semicama 44');
  addVehicle('Doble piso 60');
  addVehicle('Mixto 49', 'MAINTENANCE');
  addVehicle('Semicama 44', 'MAINTENANCE');
  addVehicle('Semicama 44', 'INACTIVE');
  addDriver(EXPIRED_DRIVER);

  for (let day = firstDay; day <= today; day = addDays(day, 1)) {
    const createdAt = day === firstDay ? minutesAfter(setupAt, 600) : zonedToUtc(day, '03:00');
    if (createdAt > now) continue;
    const to = addDays(day, FUTURE_DAYS - 1);
    data.auditLogs.push({
      userId: day === firstDay ? operatorId : null,
      action: 'TRIPS_GENERATED',
      entity: 'schedules',
      meta: {
        from: day,
        to,
        // The first run fills the month and each night adds one day.
        created:
          day === firstDay
            ? [...generatedByDay].reduce((n, [d, count]) => (d <= to ? n + count : n), 0)
            : (generatedByDay.get(to) ?? 0),
        unassigned: 0,
        schedules: data.schedules.length,
      },
      createdAt,
    });
  }

  // ─── What happened on each trip up to now ───────────────────────────────────
  const tripRows = new Map(data.trips.map((t) => [t.id, t]));
  const tripMeta = ({ lineCode, departureAt, stops }: SeedTrip) => ({
    lineCode,
    departureAt: departureAt.toISOString(),
    origin: stops[0]!.city,
    destination: stops.at(-1)!.city,
  });

  const past = trips.filter(
    ({ trip }) => trip.lineCode !== DEMO_DRIVER_LINE && trip.plan.finishedAt < now,
  );
  for (const reason of CANCEL_REASONS) {
    if (past.length === 0) break;
    const { trip } = pick(random, past);
    trip.cancelled = { at: minutesAfter(trip.departureAt, -between(random, 120, 480)), reason };
  }

  for (const { trip } of trips) {
    const row = tripRows.get(trip.id)!;
    if (trip.cancelled) {
      row.status = 'CANCELLED';
      row.cancelReason = trip.cancelled.reason;
      continue;
    }
    const { plan } = trip;
    const left = plan.stops[0]!.departureAt!;
    if (left > now) continue;

    const finished = plan.finishedAt <= now;
    const arrivedAt = plan.stops.at(-1)!.arrivalAt;
    row.status = finished ? 'FINISHED' : 'IN_PROGRESS';
    row.actualDepartureAt = left;
    row.actualArrivalAt = arrivedAt <= now ? arrivedAt : null;

    const upToNow = (d: Date | null) => (d && d <= now ? d : null);
    for (const [i, s] of trip.stops.entries()) {
      const event = plan.stops[i]!;
      data.tripStopEvents.push({
        tripId: trip.id,
        routeStopId: s.id,
        scheduledArrival: minutesAfter(trip.departureAt, s.minutesFromStart),
        actualArrival: upToNow(event.arrivalAt),
        actualDeparture: upToNow(event.departureAt),
      });
    }

    for (const incident of plan.incidents) {
      if (incident.reportedAt > now) continue;
      const id = randomUUID();
      const { operator, resolvedAt } = planResolution({ id, createdAt: incident.reportedAt });
      const resolvedById = operatorByEmail[operator % operatorByEmail.length]!.id;
      const resolved = resolvedAt <= now;
      data.incidents.push({
        id,
        tripId: trip.id,
        reportedById: row.driverId!,
        type: incident.type,
        description: incident.description,
        delayMinutes: incident.delayMinutes,
        routeStopId: trip.stops.find((s) => s.stopOrder === incident.stopOrder)!.id,
        createdAt: incident.reportedAt,
        ...(resolved ? { resolvedAt, resolvedById } : {}),
      });
      if (!resolved) continue;
      data.auditLogs.push({
        userId: resolvedById,
        action: 'RESOLVED',
        entity: 'incidents',
        entityId: id,
        meta: { type: incident.type, tripId: trip.id, ...tripMeta(trip) },
        createdAt: resolvedAt,
      });
    }
  }

  const ctx: Omit<SalesContext, 'rows'> = {
    now,
    random,
    refundPercent: REFUND_PERCENT,
    auditFrom: historyStart,
    customers,
    branchesOf: (trip) =>
      trip.stops.flatMap((s) => {
        const branch = branchByCity.get(s.city);
        return branch ? [branch] : [];
      }),
    allBranches: [...branchByCity.values()],
    codes: new Set(),
  };
  const emptyRows = (): SalesRows => ({
    purchases: [],
    tickets: [],
    payments: [],
    refunds: [],
    auditLogs: [],
  });

  /** STARTED, FINISHED or CANCELLED, as the services log them. */
  const logTrip = (trip: SeedTrip, rows: SalesRows) => {
    const own = rows.tickets.filter((t) => t.tripId === trip.id);
    const add = (action: string, createdAt: Date, userId: string, extra: object) => {
      if (createdAt > now) return;
      const meta = { ...tripMeta(trip), ...extra };
      rows.auditLogs.push({
        userId,
        action,
        entity: 'trips',
        entityId: trip.id,
        meta,
        createdAt,
      });
    };
    if (trip.cancelled) {
      const refunded = own.filter((t) => t.status === 'CANCELLED');
      add('CANCELLED', trip.cancelled.at, operatorId, {
        reason: trip.cancelled.reason,
        purchases: new Set(refunded.map((t) => t.purchaseId)).size,
        refunded: refunded.reduce((n, t) => n + Number(t.refundAmount), 0).toFixed(2),
      });
      return;
    }
    const driverId = tripRows.get(trip.id)!.driverId!;
    const noShow = own.filter((t) => t.boardingStatus === 'NO_SHOW').length;
    add('STARTED', trip.plan.stops[0]!.departureAt!, driverId, { noShow });
    add('FINISHED', trip.plan.finishedAt, driverId, { noShow });
  };

  data.sales = (function* () {
    let rows = emptyRows();
    const forCustomer = demoCustomerSales(
      trips.map((t) => t.trip),
      demoAccount,
      now,
    );
    for (const [i, { trip, load }] of trips.entries()) {
      for (const sale of forCustomer.get(trip) ?? []) addSale(trip, sale, { ...ctx, rows });
      sellTrip(trip, planLoad(trip.id, load), { ...ctx, rows });
      logTrip(trip, rows);
      trip.taken.clear();
      if ((i + 1) % TRIPS_PER_BATCH === 0) {
        yield rows;
        rows = emptyRows();
      }
    }
    yield rows;
  })();
  return data;
}

/** Purchases of cliente@demo.com: a coming trip, one partly refunded and one already made. */
function demoCustomerSales(
  trips: readonly SeedTrip[],
  account: SeedAccount,
  now: Date,
): Map<SeedTrip, Sale[]> {
  const [firstName = '', lastName = ''] = account.fullName.split(' ');
  const passengers = [
    { firstName, lastName },
    { firstName: 'Tomás', lastName },
  ];
  const day = 86_400_000;
  const l1 = trips.filter((t) => t.lineCode === 'L1' && !t.cancelled);
  const ahead = (days: number) => l1.find((t) => +t.departureAt > +now + days * day);
  const sales = new Map<SeedTrip, Sale[]>();
  const sell = (trip: SeedTrip | undefined, seats: number[], daysBefore: number, cancel = 0) => {
    if (!trip) return;
    // Bought days ago, and always before the trip.
    const paidAt = new Date(Math.min(+now, +trip.departureAt) - daysBefore * day);
    sales.set(trip, [
      { from: 1, to: trip.stops.length, seats, paidAt, branch: null, account, passengers, cancel },
    ]);
  };
  sell(ahead(3), [9], 2);
  sell(ahead(6), [9, 10], 1, 1);
  sell(
    l1.find((t) => t.plan.finishedAt < now),
    [9, 10],
    4,
  );
  return sales;
}
