'use client';

import { type LatLngTuple } from '@boleteria/shared';
import L, { type LeafletMouseEvent } from 'leaflet';
import { useEffect, useRef } from 'react';
import { MapContainer, Marker, Polyline, Tooltip, useMap } from 'react-leaflet';
import { OsmTiles } from './leaflet-base';
import {
  ARGENTINA_CENTER,
  type LatLng,
  type PathLeg,
  type RoutePoint,
  insertWaypoint,
  legLine,
} from './map-points';

const numbered = (order: number, end: boolean) =>
  L.divIcon({
    className: end ? 'map-stop map-stop-end' : 'map-stop',
    html: `<span>${order}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

const waypoint = L.divIcon({
  className: 'map-waypoint',
  html: '<span></span>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

interface Props {
  stops: RoutePoint[];
  legs: PathLeg[];
  selected: string | null;
  onSelect(key: string): void;
  onChange(key: string, points: LatLngTuple[]): void;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Editor of the route path: a click on a leg chooses it; on the chosen leg a click adds a
 * waypoint, a handle drags to move it and a click on a handle removes it.
 */
export function RoutePathMap({ stops, legs, selected, onSelect, onChange }: Props) {
  const chosen = legs.find((l) => l.key === selected);
  return (
    <MapContainer
      center={stops[0] ?? ARGENTINA_CENTER}
      zoom={6}
      scrollWheelZoom
      doubleClickZoom={false}
      className="map-frame h-[420px]"
    >
      <OsmTiles />
      <FitOnce stops={stops} />
      {chosen && legLine(chosen).length > 1 ? (
        <Polyline
          key={`${chosen.key}-halo`}
          positions={legLine(chosen)}
          className="map-route-halo"
          pathOptions={{ weight: 13 }}
          interactive={false}
        />
      ) : null}
      {legs.map((leg) => {
        const line = legLine(leg);
        if (line.length < 2) return null;
        const isChosen = leg.key === selected;
        return (
          <Polyline
            // className is a creation option: a new key redraws the leg with its new style.
            key={`${leg.key}-${isChosen ? 'on' : 'off'}`}
            positions={line}
            className={isChosen ? 'map-route-selected' : 'map-route-muted'}
            pathOptions={{ weight: isChosen ? 7 : 5 }}
            eventHandlers={{
              click: (e: LeafletMouseEvent) => {
                L.DomEvent.stopPropagation(e);
                if (!isChosen) onSelect(leg.key);
                else onChange(leg.key, insertWaypoint(leg, e.latlng));
              },
            }}
          >
            {isChosen ? null : (
              <Tooltip sticky>
                {leg.fromName} → {leg.toName}
              </Tooltip>
            )}
          </Polyline>
        );
      })}
      {chosen?.points.map((p, i) => (
        <Marker
          // Index keys: the handles have no identity of their own and redraw on every change.
          key={`${chosen.key}-${i}-${p[0]}-${p[1]}`}
          position={{ lat: p[0], lng: p[1] }}
          icon={waypoint}
          draggable
          keyboard={false}
          eventHandlers={{
            dragend: (e) => {
              const at = (e.target as L.Marker).getLatLng();
              const points = [...chosen.points];
              points[i] = [round(at.lat), round(at.lng)];
              onChange(chosen.key, points);
            },
            click: () =>
              onChange(
                chosen.key,
                chosen.points.filter((_, j) => j !== i),
              ),
          }}
        />
      ))}
      {stops.map((p, i) => (
        <Marker
          key={`${p.order}-${p.name}`}
          position={p}
          icon={numbered(p.order, i === 0 || i === stops.length - 1)}
          interactive={false}
          keyboard={false}
        />
      ))}
    </MapContainer>
  );
}

/** Frames the stops once: later edits must not move the map under the cursor. */
function FitOnce({ stops }: { stops: LatLng[] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || stops.length === 0) return;
    done.current = true;
    if (stops.length === 1) map.setView(stops[0]!, 12);
    else map.fitBounds(L.latLngBounds(stops), { padding: [28, 28] });
  }, [map, stops]);
  return null;
}
