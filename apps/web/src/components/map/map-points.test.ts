import { type RouteStop } from '@boleteria/shared';
import { formatCoordinate, parseCoordinate, pointOf, routePoints } from './map-points';

const stop = (order: number, name: string, lat: string | null, lng: string | null): RouteStop => ({
  id: `rs${order}`,
  stopId: `s${order}`,
  stopName: name,
  city: name,
  province: 'Buenos Aires',
  isTerminal: false,
  lat,
  lng,
  stopOrder: order,
  minutesFromStart: order * 60,
  dwellMinutes: 0,
  fareFromStart: '0.00',
  boardingAllowed: true,
  alightingAllowed: true,
});

describe('map points', () => {
  it('parses typed coordinates and rejects the out of range ones', () => {
    expect(parseCoordinate(' -34,5889 ', 90)).toBe(-34.5889);
    expect(parseCoordinate('', 90)).toBeNull();
    expect(parseCoordinate('abc', 90)).toBeNull();
    expect(parseCoordinate('-91', 90)).toBeNull();
    expect(pointOf('-34.6', null)).toBeNull();
    expect(pointOf('-34.6', '-58.4')).toEqual({ lat: -34.6, lng: -58.4 });
    expect(formatCoordinate(-34.58891234)).toBe('-34.588912');
  });

  it('orders the route by stop_order and counts the stops without coordinates', () => {
    const { points, missing } = routePoints([
      stop(3, 'Rosario', '-32.9419', '-60.6639'),
      stop(1, 'Retiro', '-34.5889', '-58.3746'),
      stop(2, 'Zárate', null, null),
    ]);
    expect(points.map((p) => [p.order, p.name, p.lat])).toEqual([
      [1, 'Retiro', -34.5889],
      [3, 'Rosario', -32.9419],
    ]);
    expect(missing).toEqual(['Zárate']);
  });
});
