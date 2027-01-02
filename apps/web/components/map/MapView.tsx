import React, { lazy, Suspense, useEffect, useState } from "react";
import { MapViewProps } from "@/types/map";

//Leaflet Map Integration (Lazy Loaded)
const MapInner = lazy(() => import("../../components/map/GlobalMapInner"));

export function MapView({
  latitude,
  longitude,
  onLocationChange,
  focusKey,
  focusZoom,
  dragging,
  dragStart,
  dragCurrent,
  onPinDragStart,
  onPinDrag,
}: MapViewProps) {
  const [mounted, setMounted] = useState<boolean>(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <div className="h-[233px] w-full animate-pulse rounded-[10px] bg-linear-to-br from-secondary via-muted to-secondary" />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="h-[233px] w-full animate-pulse rounded-[10px] bg-linear-to-br from-secondary via-muted to-secondary" />
      }
    >
      <div className="relative h-[233px] w-full overflow-hidden rounded-[10px]">
        <MapInner
          latitude={latitude}
          longitude={longitude}
          onLocationChange={onLocationChange}
          focusKey={focusKey}
          focusZoom={focusZoom}
          dragging={dragging}
          dragStart={dragStart}
          dragCurrent={dragCurrent}
          onPinDragStart={onPinDragStart}
          onPinDrag={onPinDrag}
        />
      </div>
    </Suspense>
  );
}
