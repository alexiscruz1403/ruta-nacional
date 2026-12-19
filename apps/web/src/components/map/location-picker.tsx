'use client';

import { useCallback } from 'react';
import { StopPickerMap } from './index';
import { type LatLng, formatCoordinate, pointOf } from './map-points';

// The form schema preprocesses the inputs, so their typed value is unknown.
const asText = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : null);

interface Props {
  lat: unknown;
  lng: unknown;
  onPick(lat: string, lng: string): void;
}

/**
 * Map above the latitude and longitude inputs: both stay in sync. The inputs remain the
 * accessible way to load the coordinates; the map is a faster one.
 */
export function LocationPicker({ lat, lng, onPick }: Props) {
  const value = pointOf(asText(lat), asText(lng));
  const pick = useCallback(
    (p: LatLng) => onPick(formatCoordinate(p.lat), formatCoordinate(p.lng)),
    [onPick],
  );
  return (
    <div className="flex flex-col gap-2">
      <span className="label-caps">Ubicación en el mapa</span>
      <div data-testid="location-map">
        <StopPickerMap value={value} onPick={pick} />
      </div>
      <p className="text-[13px] text-ink-3">
        {value
          ? 'Arrastrá el marcador o hacé clic en otro punto para corregirla.'
          : 'Hacé clic en el mapa para cargar la latitud y la longitud.'}
      </p>
    </div>
  );
}
