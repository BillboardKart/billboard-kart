// types/map.ts
export interface MapViewProps {
  latitude: number;
  longitude: number;
  onLocationChange: (lat: number, lng: number) => void;
  /** Increment to animate the map to (latitude, longitude) at focusZoom. */
  focusKey?: number;
  focusZoom?: number;
}
