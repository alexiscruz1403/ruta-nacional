import { describe, expect, it } from 'vitest';
import { type Busy } from '../trips/assignment.service';
import { assignDefaults } from './trip-generator.service';

const vehicle = { id: 'v1', status: 'ACTIVE' } as never;
const driver = {
  id: 'd1',
  active: true,
  role: 'DRIVER',
  driverProfile: { licenseExpiresAt: new Date('2027-12-31T00:00:00Z') },
} as never;

const trip = (departure: string, hours = 4) => {
  const departureAt = new Date(departure);
  return {
    scheduleId: 's1',
    routeId: 'r1',
    serviceDate: departure.slice(0, 10),
    departureAt,
    arrivalAt: new Date(departureAt.getTime() + hours * 3_600_000),
  };
};

const emptyBusy = (): Busy => ({ byVehicle: new Map(), byDriver: new Map() });

describe('assignDefaults', () => {
  it('takes the defaults when they are free', () => {
    const t = assignDefaults(
      trip('2026-12-24T09:00:00Z'),
      { defaultVehicle: vehicle, defaultDriver: driver },
      emptyBusy(),
      'L1',
    );
    expect(t).toMatchObject({ vehicleId: 'v1', driverId: 'd1' });
  });

  it('leaves the next trip of the same batch unassigned when it overlaps', () => {
    const busy = emptyBusy();
    const defaults = { defaultVehicle: vehicle, defaultDriver: driver };
    assignDefaults(trip('2026-12-24T09:00:00Z'), defaults, busy, 'L1');
    const second = assignDefaults(trip('2026-12-24T10:00:00Z'), defaults, busy, 'L1');
    expect(second).toMatchObject({ vehicleId: null, driverId: null });
    const third = assignDefaults(trip('2026-12-24T13:00:00Z'), defaults, busy, 'L1');
    expect(third).toMatchObject({ vehicleId: 'v1', driverId: 'd1' });
  });

  it('skips a vehicle in maintenance and an expired license', () => {
    const t = assignDefaults(
      trip('2028-01-10T09:00:00Z'),
      { defaultVehicle: { id: 'v2', status: 'MAINTENANCE' } as never, defaultDriver: driver },
      emptyBusy(),
      'L1',
    );
    expect(t).toMatchObject({ vehicleId: null, driverId: null });
  });
});
