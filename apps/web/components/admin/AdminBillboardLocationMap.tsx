"use client";

import { lazy, Suspense, useEffect, useState } from "react";

// Mirrors the MapView pattern: Leaflet touches `window`, so mount-guard
// the lazy import instead of letting it render on the server.
const MapInner = lazy(() => import("./AdminBillboardLocationMapInner"));

export function AdminBillboardLocationMap({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div className="h-full w-full animate-pulse bg-secondary" />;
  }

  return (
    <Suspense
      fallback={<div className="h-full w-full animate-pulse bg-secondary" />}
    >
      <MapInner latitude={latitude} longitude={longitude} />
    </Suspense>
  );
}
