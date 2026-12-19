'use client';

import dynamic from 'next/dynamic';

// Leaflet touches window on import: the maps only load in the browser.
const loading = (height: string) =>
  function MapLoading() {
    return <div aria-hidden className={`skeleton ${height} w-full`} />;
  };

export const StopPickerMap = dynamic(
  () => import('./stop-picker-map').then((m) => m.StopPickerMap),
  { ssr: false, loading: loading('h-[260px]') },
);

export const RouteMap = dynamic(() => import('./route-map').then((m) => m.RouteMap), {
  ssr: false,
  loading: loading('h-[320px]'),
});

export const RoutePathMap = dynamic(() => import('./route-path-map').then((m) => m.RoutePathMap), {
  ssr: false,
  loading: loading('h-[420px]'),
});
