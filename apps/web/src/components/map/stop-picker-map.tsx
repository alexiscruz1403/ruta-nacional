'use client';

import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, useMap, useMapEvents } from 'react-leaflet';
import { OsmTiles } from './leaflet-base';
import { ARGENTINA_CENTER, type LatLng } from './map-points';

// A pin drawn with CSS (globals.css .map-pin): no image files and token colors.
const pin = L.divIcon({
  className: 'map-pin',
  html: '<span></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

interface Props {
  value: LatLng | null;
  onPick(point: LatLng): void;
}

/** Click the map or drag the pin to set the coordinates of a stop or terminal. */
export function StopPickerMap({ value, onPick }: Props) {
  return (
    <MapContainer
      center={value ?? ARGENTINA_CENTER}
      zoom={value ? 14 : 5}
      scrollWheelZoom={false}
      className="map-frame h-[260px]"
    >
      <OsmTiles />
      <ClickToPick onPick={onPick} />
      <Follow value={value} />
      {value ? <DraggablePin value={value} onPick={onPick} /> : null}
    </MapContainer>
  );
}

function ClickToPick({ onPick }: { onPick(point: LatLng): void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Follows the coordinates, picked on the map or typed in the inputs. */
function Follow({ value }: { value: LatLng | null }) {
  const map = useMap();
  const last = useRef<LatLng | null>(value);
  useEffect(() => {
    if (!value) return;
    const prev = last.current;
    last.current = value;
    if (prev && prev.lat === value.lat && prev.lng === value.lng) return;
    // The first point zooms in so it can be adjusted; later ones only pan when out of view.
    if (!prev) map.setView(value, Math.max(map.getZoom(), 13));
    else if (!map.getBounds().contains(value)) map.setView(value, map.getZoom());
  }, [map, value]);
  return null;
}

function DraggablePin({ value, onPick }: Props & { value: LatLng }) {
  const handlers = useMemo(
    () => ({
      dragend: (e: L.LeafletEvent) => {
        const p = (e.target as L.Marker).getLatLng();
        onPick({ lat: p.lat, lng: p.lng });
      },
    }),
    [onPick],
  );
  return (
    <Marker
      position={value}
      icon={pin}
      draggable
      eventHandlers={handlers}
      title="Ubicación de la parada"
    />
  );
}
