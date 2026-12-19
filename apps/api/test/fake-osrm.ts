import { type Server, createServer } from 'node:http';

export const FAKE_OSRM_PORT = 4799;

/**
 * A tiny stand-in for OSRM's /route/v1/driving: answers a curved road between the two points
 * (21 points, bending about 5 km off the straight line), or 500 while `failing` is on.
 */
export function startFakeOsrm(port = FAKE_OSRM_PORT) {
  const state = { failing: false, calls: 0 };
  const server: Server = createServer((req, res) => {
    state.calls++;
    const match = /\/route\/v1\/driving\/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)/.exec(
      req.url ?? '',
    );
    if (state.failing || !match) {
      res.writeHead(500).end();
      return;
    }
    const [lng1, lat1, lng2, lat2] = match.slice(1).map(Number) as [number, number, number, number];
    const coordinates = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return [lng1 + (lng2 - lng1) * t + Math.sin(t * Math.PI) * 0.05, lat1 + (lat2 - lat1) * t];
    });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: 'Ok', routes: [{ geometry: { coordinates } }] }));
  });
  const ready = new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { state, ready, close: () => new Promise<void>((r) => server.close(() => r())) };
}
