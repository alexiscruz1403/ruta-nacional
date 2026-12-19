'use client';

import 'leaflet/dist/leaflet.css';
import { TileLayer } from 'react-leaflet';

/** OpenStreetMap tiles with their attribution; dark mode dims them with a CSS filter. */
export function OsmTiles() {
  return (
    <TileLayer
      className="map-tiles"
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      maxZoom={19}
    />
  );
}
