"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapContainer, Marker, TileLayer } from "react-leaflet";

import { CARTO_ATTRIBUTION, getCartoTileUrl } from "@/lib/map";

/**
 * Read-only location map for the admin review screen (Figma 291:828,
 * Location card: h224 stage, single 32px pin). Leaflet is loaded lazily
 * by AdminBillboardLocationMap so it never runs during SSR.
 */
const pinIcon = L.divIcon({
  className: "admin-billboard-location-pin",
  iconSize: [32, 40],
  iconAnchor: [16, 38],
  html: `<svg width="32" height="40" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 28.5C12 28.5 2.5 17.8 2.5 11.4C2.5 5.2 6.7 1 12 1C17.3 1 21.5 5.2 21.5 11.4C21.5 17.8 12 28.5 12 28.5Z" fill="#f54900" stroke="#ffffff" stroke-width="1.5"/><circle cx="12" cy="11.2" r="4" fill="#ffffff"/></svg>`,
});

export default function AdminBillboardLocationMapInner({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <MapContainer
      center={[latitude, longitude]}
      zoom={15}
      zoomControl={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      dragging={false}
      className="h-full w-full"
      style={{
        height: "100%",
        width: "100%",
        background: "#f5f5f5",
        zIndex: 0,
      }}
    >
      <TileLayer attribution={CARTO_ATTRIBUTION} url={getCartoTileUrl()} />
      <Marker position={[latitude, longitude]} icon={pinIcon} />
    </MapContainer>
  );
}
