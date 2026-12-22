'use client';

import dynamic from 'next/dynamic';
import { Notice } from '@/components/ui/notice';

// Leaflet touches window on import: the maps only load in the browser.
const loading = (height: string) =>
  function MapLoading() {
    return <div aria-hidden className={`skeleton ${height} w-full`} />;
  };

/** The code of the maps is not saved with the pages: without signal it may not be there. */
function MapUnavailable() {
  return (
    <Notice tone="info" title="El mapa necesita conexión">
      Recargá la pantalla cuando vuelva la señal.
    </Notice>
  );
}

export const StopPickerMap = dynamic(
  () => import('./stop-picker-map').then((m) => m.StopPickerMap).catch(() => MapUnavailable),
  { ssr: false, loading: loading('h-[260px]') },
);

export const RouteMap = dynamic(
  () => import('./route-map').then((m) => m.RouteMap).catch(() => MapUnavailable),
  {
    ssr: false,
    loading: loading('h-[320px]'),
  },
);

export const RoutePathMap = dynamic(
  () => import('./route-path-map').then((m) => m.RoutePathMap).catch(() => MapUnavailable),
  {
    ssr: false,
    loading: loading('h-[420px]'),
  },
);
