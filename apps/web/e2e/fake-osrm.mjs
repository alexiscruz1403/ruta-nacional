// Stand-in for OSRM's /route/v1/driving in the browser e2e (the API traces routes through it).
// Answers a curved road between the two points, like apps/api/test/fake-osrm.ts.
import { createServer } from 'node:http';

const port = Number(process.env.FAKE_OSRM_PORT ?? 4798);

createServer((req, res) => {
  if (req.url === '/health') return res.writeHead(200).end('ok');
  const match = /\/route\/v1\/driving\/([-\d.]+),([-\d.]+);([-\d.]+),([-\d.]+)/.exec(req.url ?? '');
  if (!match) return res.writeHead(404).end();
  const [lng1, lat1, lng2, lat2] = match.slice(1).map(Number);
  const coordinates = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return [lng1 + (lng2 - lng1) * t + Math.sin(t * Math.PI) * 0.05, lat1 + (lat2 - lat1) * t];
  });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ code: 'Ok', routes: [{ geometry: { coordinates } }] }));
}).listen(port, '127.0.0.1');
