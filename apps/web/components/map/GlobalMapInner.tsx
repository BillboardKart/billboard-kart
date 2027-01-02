"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { useEffect, useMemo, useRef } from "react";
import { CARTO_ATTRIBUTION, getCartoTileUrl } from "@/lib/map";

interface MapInnerProps {
  latitude: number;
  longitude: number;
  onLocationChange: (lat: number, lng: number) => void;
  focusKey?: number;
  focusZoom?: number;
  dragging?: boolean;
  dragStart?: [number, number] | null;
  dragCurrent?: [number, number] | null;
  onPinDragStart?: (lat: number, lng: number) => void;
  onPinDrag?: (lat: number, lng: number) => void;
}

// Helper component to handle map click events for selecting locations
function LocationPicker({
  onLocationChange,
}: {
  onLocationChange: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onLocationChange(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

// Helper component to dynamically re-center map when coordinates change externally
function MapViewController({
  latitude,
  longitude,
  focusKey,
  focusZoom,
}: {
  latitude: number;
  longitude: number;
  focusKey?: number;
  focusZoom?: number;
}) {
  const map = useMap();
  const previousFocusKey = useRef(focusKey);
  // A focusKey bump (e.g. a fresh Places selection) zooms to the point;
  // plain coordinate changes (pin drags) only re-center at current zoom.
  useEffect(() => {
    if (focusKey === undefined || focusKey === previousFocusKey.current) return;
    previousFocusKey.current = focusKey;
    if (!isNaN(latitude) && !isNaN(longitude)) {
      map.setView([latitude, longitude], focusZoom ?? map.getZoom(), {
        animate: true,
      });
    }
  }, [focusKey, focusZoom, latitude, longitude, map]);
  useEffect(() => {
    if (!isNaN(latitude) && !isNaN(longitude)) {
      map.setView([latitude, longitude], map.getZoom(), {
        animate: true,
      });
    }
  }, [latitude, longitude, map]);
  return null;
}

// Figma pin (976:1053): 20px #f54900 body, white pin glyph, triangular tip
// whose bottom point is the exact coordinate. The 44x51 icon box is a larger
// invisible touch target; the visual pin sits at its bottom centre with the
// tip point on iconAnchor. The .bk-pin inner div lifts/scales while dragging
// (see globals.css) — swapping the icon mid-drag would break Leaflet dragging.
const pinIcon = L.divIcon({
  className: "bk-pin-icon",
  iconSize: [44, 51],
  iconAnchor: [22, 50],
  html: `<div class="bk-pin" style="position:absolute;left:50%;bottom:1px;width:20px;height:27px;margin-left:-10px;">
    <div style="position:absolute;left:0;top:0;width:20px;height:20px;border-radius:18px;background:#f54900;box-shadow:0 2px 4px rgba(8,8,8,0.19);display:flex;align-items:center;justify-content:center;">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M16 8C16 12.2 10 16.6 10 16.6C10 16.6 4 12.2 4 8C4 6.4087 4.63214 4.88258 5.75736 3.75736C6.88258 2.63214 8.4087 2 10 2C11.5913 2 13.1174 2.63214 14.2426 3.75736C15.3679 4.88258 16 6.4087 16 8Z" stroke="white" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 8C12 9.10457 11.1046 10 10 10C8.89543 10 8 9.10457 8 8C8 6.89543 8.89543 6 10 6C11.1046 6 12 6.89543 12 8Z" stroke="white" stroke-width="1.5"/></svg>
    </div>
    <svg style="position:absolute;left:2px;top:17px;" width="16" height="10" viewBox="0 0 16 10" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M2 1H14L8 9L2 1Z" fill="#f54900"/></svg>
  </div>`,
});

// Exact drop point while dragging: dashed path origin + white/black circle
// with crosshair at the landing point, joined to the lifted pin by a 28px
// vertical alignment guide (Figma 976:1092-1095).
const dropPointIcon = L.divIcon({
  className: "bk-pin-icon",
  iconSize: [35, 35],
  iconAnchor: [18, 16],
  html: `<div style="position:relative;width:35px;height:35px;">
    <div style="position:absolute;left:17.25px;top:-12px;width:1.5px;height:28px;background:#0a0a0a;"></div>
    <div style="position:absolute;left:8.5px;top:6.5px;width:16px;height:16px;border-radius:50%;background:#ffffff;border:1.5px solid #0a0a0a;box-shadow:0 2px 8px rgba(8,8,8,0.22);"></div>
    <div style="position:absolute;left:12.5px;top:15.25px;width:11px;height:1.5px;background:#0a0a0a;"></div>
    <div style="position:absolute;left:17.25px;top:10.5px;width:1.5px;height:11px;background:#0a0a0a;"></div>
  </div>`,
});

export default function MapInner({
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
}: MapInnerProps) {
  const markerRef = useRef<L.Marker | null>(null);

  // Memoized so drag-state re-renders (dragCurrent updates) don't re-apply
  // the stale prop position via Marker.setLatLng and snap the pin back.
  const position = useMemo(
    () => [latitude, longitude] as [number, number],
    [latitude, longitude],
  );

  // The marker icon may not be in the DOM yet when this runs on mount
  // (react-leaflet adds it in a later effect), so retry via rAF while dragging.
  useEffect(() => {
    let raf = 0;
    const apply = () => {
      const el = markerRef.current?.getElement();
      const pin = el?.querySelector(".bk-pin");
      if (pin) {
        pin.classList.toggle("is-dragging", !!dragging);
      } else if (dragging) {
        raf = requestAnimationFrame(apply);
      }
    };
    if (dragging) {
      raf = requestAnimationFrame(apply);
    } else {
      apply();
    }
    return () => cancelAnimationFrame(raf);
  }, [dragging]);

  const center: [number, number] = [
    !isNaN(latitude) ? latitude : 19.076,
    !isNaN(longitude) ? longitude : 72.8777,
  ];

  const showDragOverlays = !!dragging && !!dragStart && !!dragCurrent;

  return (
    <MapContainer
      center={center}
      zoom={14}
      zoomControl={false}
      scrollWheelZoom={true}
      className="h-full w-full"
      style={{
        height: "100%",
        width: "100%",
        background: "var(--surface)",
        zIndex: 0,
      }}
    >
      <TileLayer attribution={CARTO_ATTRIBUTION} url={getCartoTileUrl()} />
      <LocationPicker onLocationChange={onLocationChange} />
      <MapViewController
        latitude={latitude}
        longitude={longitude}
        focusKey={focusKey}
        focusZoom={focusZoom}
      />

      {!isNaN(latitude) && !isNaN(longitude) && (
        <Marker
          ref={markerRef}
          position={position}
          icon={pinIcon}
          draggable={true}
          autoPan={true}
          autoPanSpeed={10}
          title="Billboard location pin — drag to move"
          eventHandlers={{
            dragstart: (e) => {
              const p = (e.target as L.Marker).getLatLng();
              onPinDragStart?.(p.lat, p.lng);
            },
            drag: (e) => {
              const p = (e.target as L.Marker).getLatLng();
              onPinDrag?.(p.lat, p.lng);
            },
            dragend: (e) => {
              const marker = e.target as L.Marker;
              const p = marker.getLatLng();
              onLocationChange(p.lat, p.lng);
            },
          }}
        />
      )}

      {showDragOverlays && (
        <>
          <Polyline
            positions={[dragStart, dragCurrent]}
            pathOptions={{
              color: "#161616",
              weight: 2,
              dashArray: "1 7",
              lineCap: "round",
            }}
            interactive={false}
          />
          <CircleMarker
            center={dragStart}
            radius={5}
            pathOptions={{
              color: "#f54900",
              weight: 2,
              fillColor: "#ffffff",
              fillOpacity: 1,
            }}
            interactive={false}
          />
          <Marker
            position={dragCurrent}
            icon={dropPointIcon}
            interactive={false}
            keyboard={false}
          />
        </>
      )}
    </MapContainer>
  );
}
