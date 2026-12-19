'use client';

import L from 'leaflet';
import { useEffect } from 'react';
import { MapContainer, Marker, Polyline, Tooltip, useMap } from 'react-leaflet';
import { OsmTiles } from './leaflet-base';
import { ARGENTINA_CENTER, type LatLng, type RoutePoint } from './map-points';

const numbered = (order: number, end: boolean) =>
  L.divIcon({
    className: end ? 'map-stop map-stop-end' : 'map-stop',
    html: `<span>${order}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

/**
 * The route as a line with its stops numbered by stop_order. `path` is the real line through
 * the waypoints of each leg; without it the stops are joined straight.
 */
export function RouteMap({ points, path }: { points: RoutePoint[]; path?: LatLng[] }) {
  const line = path ?? points;
  return (
    <MapContainer
      center={points[0] ?? ARGENTINA_CENTER}
      zoom={6}
      scrollWheelZoom={false}
      className="map-frame h-[320px]"
    >
      <OsmTiles />
      <FitTo points={points} />
      {line.length > 1 ? (
        <Polyline
          positions={line}
          // A creation option: pathOptions go through setStyle, which ignores className.
          className="map-route"
          pathOptions={{ weight: 4 }}
        />
      ) : null}
      {points.map((p, i) => (
        <Marker
          key={`${p.order}-${p.name}`}
          position={p}
          icon={numbered(p.order, i === 0 || i === points.length - 1)}
          keyboard={false}
        >
          <Tooltip direction="top" offset={[0, -12]}>
            {p.order}. {p.name}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}

function FitTo({ points }: { points: RoutePoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0]!, 12);
    else map.fitBounds(L.latLngBounds(points), { padding: [28, 28] });
  }, [map, points]);
  return null;
}
