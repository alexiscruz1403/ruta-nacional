import { describe, expect, it } from 'vitest';
import {
  createScheduleSchema,
  crossesMidnight,
  describeDays,
  departureTimes,
  expandSchedule,
  generateTripsSchema,
  hasDay,
  toggleDay,
} from './schedules';

const ROUTE = '0d6f3a9e-8a2b-4c1d-9e7f-1a2b3c4d5e6f';
const base = {
  routeId: ROUTE,
  kind: 'FIXED' as const,
  firstDeparture: '07:30',
  daysOfWeek: 127,
  validFrom: '2026-12-01',
  validTo: '2026-12-31',
};

describe('days mask', () => {
  it('uses Monday as bit 0 and Sunday as bit 6', () => {
    expect(hasDay(1, 0)).toBe(true);
    expect(hasDay(64, 6)).toBe(true);
    expect(toggleDay(0, 2)).toBe(4);
    expect(toggleDay(4, 2)).toBe(0);
  });

  it('describes common masks in words', () => {
    expect(describeDays(127)).toBe('Todos los días');
    expect(describeDays(31)).toBe('Lunes a viernes');
    expect(describeDays(96)).toBe('Sáb y dom');
    expect(describeDays(1 | 4 | 16)).toBe('L X V');
  });
});

const timesOf = (s: Parameters<typeof departureTimes>[0]) =>
  departureTimes(s).map((d) => `${d.time}${d.nextDay ? '+1' : ''}`);

describe('departureTimes', () => {
  it('returns one time for a fixed schedule', () => {
    expect(
      timesOf({ firstDeparture: '22:00', lastDeparture: null, frequencyMinutes: null }),
    ).toEqual(['22:00']);
  });

  it('keeps going past midnight when the last departure is earlier than the first', () => {
    const times = timesOf({
      firstDeparture: '07:00',
      lastDeparture: '01:00',
      frequencyMinutes: 60,
    });
    expect(times).toHaveLength(19);
    expect(times.slice(-3)).toEqual(['23:00', '00:00+1', '01:00+1']);
    expect(crossesMidnight({ firstDeparture: '07:00', lastDeparture: '01:00' })).toBe(true);
    expect(crossesMidnight({ firstDeparture: '07:00', lastDeparture: '23:00' })).toBe(false);
  });

  it('includes the last departure when it falls on the step', () => {
    expect(
      timesOf({ firstDeparture: '06:00', lastDeparture: '08:00', frequencyMinutes: 60 }),
    ).toEqual(['06:00', '07:00', '08:00']);
    expect(
      timesOf({ firstDeparture: '06:00', lastDeparture: '07:30', frequencyMinutes: 45 }),
    ).toEqual(['06:00', '06:45', '07:30']);
    expect(
      timesOf({ firstDeparture: '06:00', lastDeparture: '07:00', frequencyMinutes: 45 }),
    ).toEqual(['06:00', '06:45']);
  });
});

describe('expandSchedule', () => {
  const times = { ...base, lastDeparture: null, frequencyMinutes: null };

  it('converts the Argentine wall clock to UTC', () => {
    const [first] = expandSchedule(times, '2026-12-24', '2026-12-24');
    expect(first).toEqual({
      serviceDate: '2026-12-24',
      time: '07:30',
      departureAt: new Date('2026-12-24T10:30:00Z'),
    });
  });

  it('keeps late departures on their service day', () => {
    const [late] = expandSchedule(
      { ...times, firstDeparture: '23:30' },
      '2026-12-24',
      '2026-12-24',
    );
    expect(late!.serviceDate).toBe('2026-12-24');
    expect(late!.departureAt.toISOString()).toBe('2026-12-25T02:30:00.000Z');
  });

  it('only uses the days of the mask', () => {
    // 2026-12-14 is a Monday. Weekend only → Saturday 19 and Sunday 20.
    const days = expandSchedule({ ...times, daysOfWeek: 96 }, '2026-12-14', '2026-12-20');
    expect(days.map((d) => d.serviceDate)).toEqual(['2026-12-19', '2026-12-20']);
  });

  it('clips the range to the validity, both ends inclusive', () => {
    const days = expandSchedule(times, '2026-11-29', '2027-01-02');
    expect(days).toHaveLength(31);
    expect(days[0]!.serviceDate).toBe('2026-12-01');
    expect(days.at(-1)!.serviceDate).toBe('2026-12-31');
  });

  it('repeats every frequency step on each day', () => {
    const days = expandSchedule(
      { ...times, firstDeparture: '06:00', lastDeparture: '07:00', frequencyMinutes: 30 },
      '2026-12-01',
      '2026-12-02',
    );
    expect(days.map((d) => `${d.serviceDate} ${d.time}`)).toEqual([
      '2026-12-01 06:00',
      '2026-12-01 06:30',
      '2026-12-01 07:00',
      '2026-12-02 06:00',
      '2026-12-02 06:30',
      '2026-12-02 07:00',
    ]);
  });

  describe('a service that crosses midnight', () => {
    // Monday to Friday, 22:00 to 01:00 every hour. 2026-12-18 is a Friday.
    const night = {
      ...times,
      firstDeparture: '22:00',
      lastDeparture: '01:00',
      frequencyMinutes: 60,
      daysOfWeek: 31,
    };
    const list = (from: string, to: string, s = night) =>
      expandSchedule(s, from, to).map((d) => `${d.serviceDate} ${d.time}`);

    it('puts the early hours on the next calendar day', () => {
      expect(list('2026-12-18', '2026-12-19')).toEqual([
        '2026-12-18 00:00',
        '2026-12-18 01:00',
        '2026-12-18 22:00',
        '2026-12-18 23:00',
        '2026-12-19 00:00',
        '2026-12-19 01:00',
      ]);
      const [, , , , saturday] = expandSchedule(night, '2026-12-18', '2026-12-19');
      expect(saturday!.departureAt.toISOString()).toBe('2026-12-19T03:00:00.000Z');
    });

    it('applies the days to the day the service starts', () => {
      // Sunday has no service, so Monday 14 has no early hours.
      expect(list('2026-12-14', '2026-12-14')).toEqual(['2026-12-14 22:00', '2026-12-14 23:00']);
    });

    it('includes the early hours of the last valid day', () => {
      const ending = { ...night, validTo: '2026-12-17' };
      expect(list('2026-12-18', '2026-12-18', ending)).toEqual([
        '2026-12-18 00:00',
        '2026-12-18 01:00',
      ]);
    });
  });
});

describe('createScheduleSchema', () => {
  it('drops the frequency of a fixed schedule', () => {
    const parsed = createScheduleSchema.parse({
      ...base,
      lastDeparture: '10:00',
      frequencyMinutes: 30,
    });
    expect(parsed.lastDeparture).toBeNull();
    expect(parsed.frequencyMinutes).toBeNull();
  });

  it('requires the last departure and the step on a frequency schedule', () => {
    const result = createScheduleSchema.safeParse({ ...base, kind: 'FREQUENCY' });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['lastDeparture', 'frequencyMinutes']));
  });

  it('accepts a last departure earlier than the first one: it crosses midnight', () => {
    const result = createScheduleSchema.safeParse({
      ...base,
      kind: 'FREQUENCY',
      lastDeparture: '01:00',
      frequencyMinutes: 30,
    });
    expect(result.success).toBe(true);
  });

  it('rejects the same first and last departure, no days and an inverted validity', () => {
    const result = createScheduleSchema.safeParse({
      ...base,
      kind: 'FREQUENCY',
      lastDeparture: '07:30',
      frequencyMinutes: 30,
      daysOfWeek: 0,
      validTo: '2026-11-30',
    });
    const paths = result.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['lastDeparture', 'daysOfWeek', 'validTo']));
  });
});

describe('generateTripsSchema', () => {
  it('accepts up to 90 days and rejects more', () => {
    const ok = { scheduleIds: [ROUTE], from: '2026-12-01', to: '2027-02-28' };
    expect(generateTripsSchema.safeParse(ok).success).toBe(true);
    expect(generateTripsSchema.safeParse({ ...ok, to: '2027-03-01' }).success).toBe(false);
  });
});
