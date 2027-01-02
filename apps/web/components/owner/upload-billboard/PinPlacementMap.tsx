"use client";

import { useEffect, useState } from "react";
import { MapView } from "@/components/map/MapView";

// Pin-placement states from Figma 976:1053 ("Exact location · Map pin states"):
// ready -> dragging -> confirm -> (Confirm location) -> ready at new spot.
// Coordinates stay committed to the form on drop/tap (existing behaviour);
// confirming is the explicit acknowledgement that settles the pin.
type PinPhase = "ready" | "dragging" | "confirm";

const INSTRUCTION: Record<PinPhase, string> = {
  ready: "Drag the pin to the exact location.",
  dragging: "Release to place the pin.",
  confirm: "Is this the right spot?",
};

function formatCoordinates(lat: number, lng: number): string {
  const la = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}`;
  const lo = `${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? "E" : "W"}`;
  return `${la}, ${lo}`;
}

export default function PinPlacementMap({
  latitude,
  longitude,
  landmark = "",
  focusKey,
  focusZoom,
  onLocationChange,
}: {
  latitude: number;
  longitude: number;
  landmark?: string;
  focusKey?: number;
  focusZoom?: number;
  onLocationChange: (lat: number, lng: number) => void;
}) {
  const [phase, setPhase] = useState<PinPhase>("ready");
  const [dragStart, setDragStart] = useState<[number, number] | null>(null);
  const [dragCurrent, setDragCurrent] = useState<[number, number] | null>(null);

  // A fresh Places selection drops the pin at the new suggested spot.
  useEffect(() => {
    setPhase("ready");
    setDragStart(null);
    setDragCurrent(null);
  }, [focusKey]);

  const handleCommit = (lat: number, lng: number) => {
    setDragStart(null);
    setDragCurrent(null);
    setPhase("confirm");
    onLocationChange(lat, lng);
  };

  const landmarkSuffix = landmark.trim() ? ` · ${landmark.trim()}` : "";

  return (
    <div className="flex flex-col gap-[8px]">
      <div className="relative">
        <MapView
          latitude={latitude}
          longitude={longitude}
          onLocationChange={handleCommit}
          focusKey={focusKey}
          focusZoom={focusZoom}
          dragging={phase === "dragging"}
          dragStart={dragStart}
          dragCurrent={dragCurrent}
          onPinDragStart={(lat, lng) => {
            setDragStart([lat, lng]);
            setDragCurrent([lat, lng]);
            setPhase("dragging");
          }}
          onPinDrag={(lat, lng) => setDragCurrent([lat, lng])}
        />
        <div className="pointer-events-none absolute left-[12px] top-[12px] z-[1000] max-w-[calc(100%-24px)] rounded-[7px] bg-white px-[10px] py-[7px] shadow-[0px_2px_8px_0px_rgba(8,8,8,0.18)]">
          <p className="whitespace-nowrap text-[12px] font-semibold leading-[normal] text-[#0a0a0a]">
            {INSTRUCTION[phase]}
          </p>
        </div>
      </div>

      <div className="flex min-h-[40px] items-center gap-[8px]">
        {phase === "ready" && (
          <>
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              className="shrink-0"
              aria-hidden="true"
            >
              <path
                d="M2 7.33333L14.6667 1.33333L8.66667 14L7.33333 8.66667L2 7.33333V7.33333"
                stroke="#737373"
                strokeWidth="1.33333"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <p className="min-w-0 flex-1 truncate text-[12px] leading-[normal] text-[#737373]">
              {formatCoordinates(latitude, longitude)}
              {landmarkSuffix}
            </p>
          </>
        )}
        {phase === "dragging" && (
          <p className="min-w-0 flex-1 text-[12px] leading-[normal] text-[#737373]">
            The crosshair marks where the pin will land.
          </p>
        )}
        {phase === "confirm" && (
          <>
            <p className="min-w-0 flex-1 text-[12px] leading-[normal] text-[#737373]">
              You can still move the pin.
            </p>
            <button
              type="button"
              onClick={() => setPhase("ready")}
              className="flex h-[40px] shrink-0 items-center justify-center rounded-[8px] bg-[#0a0a0a] px-[16px] text-[14px] font-medium leading-[normal] text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f54900]"
            >
              Confirm location
            </button>
          </>
        )}
      </div>
    </div>
  );
}
