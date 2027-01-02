"use client";

import { useEffect, useRef, useState } from "react";
import { Field, TextInput } from "./ui";
import PlaceAutocompleteInput from "./PlaceAutocompleteInput";
import PinPlacementMap from "./PinPlacementMap";
import { BillboardFormState } from "@/types/owner";
import {
  deriveAreaLabel,
  deriveLandmarkCandidate,
  type PlaceDetails,
} from "@/lib/places";

export default function LocationFields({
  form,
  updateField,
  errors,
  cityId = "",
  cityName = "",
  mapCenterLat = null,
  mapCenterLng = null,
}: {
  form: BillboardFormState;
  updateField: <K extends keyof BillboardFormState>(
    key: K,
    value: BillboardFormState[K],
  ) => void;
  errors: Record<string, string>;
  cityId?: string;
  cityName?: string;
  mapCenterLat?: number | null;
  mapCenterLng?: number | null;
}) {
  // Bumping focusKey when a fresh place is selected makes the Leaflet map
  // zoom to it; pin drags only re-center (see GlobalMapInner).
  const [focusKey, setFocusKey] = useState(0);
  const previousPlaceId = useRef(form.googlePlaceId);
  useEffect(() => {
    if (form.googlePlaceId && !previousPlaceId.current) {
      setFocusKey((current) => current + 1);
    }
    previousPlaceId.current = form.googlePlaceId;
  }, [form.googlePlaceId]);

  // Editing the search text after a selection invalidates that selection:
  // the typed text alone is not a verified location.
  const handleAreaTextChange = (value: string) => {
    updateField("area", value);
    if (form.googlePlaceId) {
      updateField("googlePlaceId", "");
      updateField("formattedAddress", "");
      updateField("latitude", "");
      updateField("longitude", "");
    }
  };

  const handlePlaceSelected = (place: PlaceDetails) => {
    updateField("googlePlaceId", place.placeId);
    updateField("formattedAddress", place.formattedAddress);
    updateField("area", deriveAreaLabel(place));
    updateField("latitude", place.latitude.toFixed(6));
    updateField("longitude", place.longitude.toFixed(6));
    // Landmark is filled only when Google returned a premise/subpremise
    // component and the owner has not typed one yet; it stays editable.
    const landmarkCandidate = deriveLandmarkCandidate(place);
    if (landmarkCandidate && !form.landmark.trim()) {
      updateField("landmark", landmarkCandidate);
    }
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-[24px]">
        <Field
          label="Area / Locality"
          required
          error={errors.area}
          className="flex-1"
        >
          <div data-error={!!errors.area}>
            <PlaceAutocompleteInput
              value={form.area}
              selectedPlaceId={form.googlePlaceId}
              formattedAddress={form.formattedAddress}
              cityId={cityId}
              cityName={cityName}
              invalid={!!errors.area}
              onChangeText={handleAreaTextChange}
              onPlaceSelected={handlePlaceSelected}
            />
          </div>
        </Field>
        <Field
          label="Landmark"
          required
          error={errors.landmark}
          className="flex-1"
        >
          <div data-error={!!errors.landmark}>
            <TextInput
              value={form.landmark}
              onChange={(v) => updateField("landmark", v)}
              placeholder="e.g. Near Central Mall"
              invalid={!!errors.landmark}
            />
          </div>
        </Field>
      </div>

      <div className="flex flex-col sm:flex-row gap-[16px]">
        <Field label="Latitude" className="flex-1">
          <TextInput
            value={form.latitude}
            onChange={(v) => updateField("latitude", v)}
            placeholder="e.g. 28.6139"
          />
        </Field>
        <Field label="Longitude" className="flex-1">
          <TextInput
            value={form.longitude}
            onChange={(v) => updateField("longitude", v)}
            placeholder="e.g. 77.2090"
          />
        </Field>
      </div>

      <div className="flex flex-col gap-[16px]">
        <div className="flex items-center gap-[12px]">
          <div className="flex-1 h-px bg-[#e5e5e5]" />
          <span className="text-[14px] text-[#737373]">or</span>
          <div className="flex-1 h-px bg-[#e5e5e5]" />
        </div>
        <Field label="Paste Google Maps link">
          <TextInput
            value={form.mapsLink}
            onChange={(v) => updateField("mapsLink", v)}
            placeholder="e.g. https://maps.google.com/..."
            rounded="rounded-[8px]"
          />
        </Field>
      </div>

      <Field label={<span className="font-semibold">Pin location on map</span>}>
        <PinPlacementMap
          latitude={parseFloat(form.latitude) || mapCenterLat || 19.076}
          longitude={parseFloat(form.longitude) || mapCenterLng || 72.8777}
          landmark={form.landmark}
          onLocationChange={(lat, lng) => {
            updateField("latitude", lat.toFixed(4));
            updateField("longitude", lng.toFixed(4));
          }}
          focusKey={focusKey}
          focusZoom={15}
        />
      </Field>
    </>
  );
}
