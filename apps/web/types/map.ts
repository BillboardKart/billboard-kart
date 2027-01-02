// types/map.ts
export interface MapViewProps {
  latitude: number;
  longitude: number;
  onLocationChange: (lat: number, lng: number) => void;
  /** Increment to animate the map to (latitude, longitude) at focusZoom. */
  focusKey?: number;
  focusZoom?: number;
  /** Pin-placement drag state (Add Billboard flow). */
  dragging?: boolean;
  dragStart?: [number, number] | null;
  dragCurrent?: [number, number] | null;
  onPinDragStart?: (lat: number, lng: number) => void;
  onPinDrag?: (lat: number, lng: number) => void;
}
