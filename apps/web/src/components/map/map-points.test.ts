import { type RouteStop } from '@boleteria/shared';
import {
  formatCoordinate,
  insertWaypoint,
  parseCoordinate,
  pathLegs,
  pointOf,
  routePath,
  routePoints,
} from './map-points';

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

describe('route path', () => {
  const stops = [
    stop(1, 'Retiro', '-34.5', '-58.4'),
    stop(2, 'Zárate', '-34.1', '-59.0'),
    stop(3, 'Rosario', '-32.9', '-60.6'),
  ];

  it('draws straight legs until they have waypoints', () => {
    expect(routePath(stops, []).map((p) => [p.lat, p.lng])).toEqual([
      [-34.5, -58.4],
      [-34.1, -59],
      [-32.9, -60.6],
    ]);
    const path = routePath(stops, [
      { fromStopId: 's2', toStopId: 's3', points: [[-33.5, -59.9]], source: 'AUTO' },
    ]);
    expect(path.map((p) => p.lat)).toEqual([-34.5, -34.1, -33.5, -32.9]);
  });

  it('ignores waypoints of stops that are no longer next to each other', () => {
    const path = routePath(stops, [
      { fromStopId: 's1', toStopId: 's3', points: [[-33, -60]], source: 'MANUAL' },
    ]);
    expect(path).toHaveLength(3);
  });

  it('lists the legs with their state and skips nothing', () => {
    const legs = pathLegs(stops, [
      { fromStopId: 's1', toStopId: 's2', points: [[-34.3, -58.7]], source: 'AUTO' },
    ]);
    expect(legs.map((l) => [l.fromName, l.toName, l.source, l.points.length])).toEqual([
      ['Retiro', 'Zárate', 'AUTO', 1],
      ['Zárate', 'Rosario', null, 0],
    ]);
  });

  it('inserts a clicked point in the closest segment of the leg', () => {
    const [leg] = pathLegs(stops, [
      {
        fromStopId: 's1',
        toStopId: 's2',
        points: [
          [-34.4, -58.5],
          [-34.2, -58.9],
        ],
        source: 'AUTO',
      },
    ]);
    // Between the two waypoints.
    expect(insertWaypoint(leg!, { lat: -34.3, lng: -58.7 })).toEqual([
      [-34.4, -58.5],
      [-34.3, -58.7],
      [-34.2, -58.9],
    ]);
    // Near the first stop: before every waypoint.
    expect(insertWaypoint(leg!, { lat: -34.46, lng: -58.44 })[0]).toEqual([-34.46, -58.44]);
    // Near the last stop: after them.
    expect(insertWaypoint(leg!, { lat: -34.12, lng: -58.98 }).at(-1)).toEqual([-34.12, -58.98]);
  });
});
