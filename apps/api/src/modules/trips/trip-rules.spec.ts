import { describe, expect, it } from 'vitest';
import { describeTrip, driverIssue, overlapIssue, vehicleIssue } from './trip-rules';

const at = (iso: string) => new Date(iso);

describe('vehicleIssue', () => {
  it('only accepts active vehicles', () => {
    expect(vehicleIssue({ status: 'ACTIVE' })).toBeNull();
    expect(vehicleIssue({ status: 'MAINTENANCE' })?.code).toBe('vehicle_maintenance');
    expect(vehicleIssue({ status: 'INACTIVE' })?.code).toBe('vehicle_inactive');
  });
});

describe('driverIssue', () => {
  const driver = {
    active: true,
    role: 'DRIVER' as const,
    driverProfile: { licenseExpiresAt: at('2026-12-24T00:00:00Z') },
  };

  it('accepts a license valid through its expiry day', () => {
    expect(driverIssue(driver, '2026-12-24')).toBeNull();
    expect(driverIssue(driver, '2026-12-25')?.code).toBe('license_expired');
  });

  it('rejects inactive users, other roles and missing licenses', () => {
    expect(driverIssue({ ...driver, active: false }, '2026-12-01')?.code).toBe('driver_inactive');
    expect(driverIssue({ ...driver, role: 'SELLER' }, '2026-12-01')?.code).toBe('driver_inactive');
    expect(driverIssue({ ...driver, driverProfile: null }, '2026-12-01')?.code).toBe(
      'license_missing',
    );
  });
});

describe('overlapIssue', () => {
  const busy = [
    {
      id: 'trip-1',
      lineCode: 'L1',
      departureAt: at('2026-12-24T09:00:00Z'),
      arrivalAt: at('2026-12-24T13:00:00Z'),
    },
  ];

  it('names the trip that takes the same time', () => {
    const issue = overlapIssue(busy, at('2026-12-24T12:00:00Z'), at('2026-12-24T15:00:00Z'));
    expect(issue).toEqual({
      code: 'overlap',
      message: 'Ya tiene el viaje L1 del 24/12 a las 06:00 en ese horario.',
      conflictTripId: 'trip-1',
    });
  });

  it('lets a trip start when the previous one arrives', () => {
    expect(overlapIssue(busy, at('2026-12-24T13:00:00Z'), at('2026-12-24T16:00:00Z'))).toBeNull();
  });
});

describe('describeTrip', () => {
  it('uses the Argentine day and time', () => {
    expect(describeTrip({ lineCode: 'L2', departureAt: at('2026-12-25T02:30:00Z') })).toBe(
      'L2 del 24/12 a las 23:30',
    );
  });
});
