"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, MapPin, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  PlaceSearchError,
  fetchPlaceDetails,
  fetchPlaceSuggestions,
  newPlaceSessionToken,
  type PlaceDetails,
  type PlaceSuggestion,
} from "@/lib/places";

const DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 3;

/**
 * Searchable Area / Locality field backed by Google Places (New) via the
 * API proxy (see lib/places.ts). Typing searches (debounced, abortable,
 * stale responses ignored); picking a suggestion fetches Place Details
 * with the same session token — which is also what makes the session's
 * autocomplete requests free — then hands the place to the parent form.
 * Any edit to the text after a selection invalidates that selection in
 * the parent (see LocationFields).
 */
export default function PlaceAutocompleteInput({
  value,
  selectedPlaceId,
  formattedAddress,
  cityId,
  cityName,
  invalid = false,
  onChangeText,
  onPlaceSelected,
}: {
  value: string;
  selectedPlaceId: string;
  formattedAddress: string;
  cityId: string;
  cityName: string;
  invalid?: boolean;
  onChangeText: (value: string) => void;
  onPlaceSelected: (place: PlaceDetails) => void;
}) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [searchError, setSearchError] = useState("");

  const sessionTokenRef = useRef(newPlaceSessionToken());
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasSelection = Boolean(selectedPlaceId);
  const query = value.trim();
  const searching =
    Boolean(cityId) && !hasSelection && query.length >= MIN_QUERY_LENGTH;
  const showPanel =
    open &&
    Boolean(cityId) &&
    !hasSelection &&
    (loading || searchError !== "" || suggestions.length > 0 || searching);

  // A new city starts a fresh Places billing session.
  useEffect(() => {
    sessionTokenRef.current = newPlaceSessionToken();
    requestIdRef.current += 1;
    abortRef.current?.abort();
    setSuggestions([]);
    setSearchError("");
    setLoading(false);
    setHighlighted(-1);
  }, [cityId]);

  // Debounced suggestion fetch. Skipped while a place is selected (the
  // text is then the selected label, not a query) and for short queries.
  useEffect(() => {
    if (!cityId || hasSelection || query.length < MIN_QUERY_LENGTH) {
      setLoading(false);
      if (!hasSelection) setSuggestions([]);
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await createClient().auth.getSession();
          const accessToken = data.session?.access_token;
          if (!accessToken)
            throw new Error("Your session expired. Please sign in again.");
          const results = await fetchPlaceSuggestions(
            query,
            cityId,
            sessionTokenRef.current,
            accessToken,
            controller.signal,
          );
          if (requestIdRef.current !== requestId) return; // stale
          setSuggestions(results);
          setSearchError("");
          setHighlighted(results.length > 0 ? 0 : -1);
        } catch (error) {
          if (controller.signal.aborted || requestIdRef.current !== requestId)
            return;
          setSuggestions([]);
          setSearchError(
            error instanceof Error
              ? error.message
              : "Location search is temporarily unavailable. Please try again.",
          );
        } finally {
          if (requestIdRef.current === requestId) setLoading(false);
        }
      })();
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cityId, hasSelection, query]);

  const selectSuggestion = async (suggestion: PlaceSuggestion) => {
    if (selectingId) return;
    setSelectingId(suggestion.placeId);
    setSearchError("");
    try {
      const { data } = await createClient().auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken)
        throw new Error("Your session expired. Please sign in again.");
      const place = await fetchPlaceDetails(
        suggestion.placeId,
        cityId,
        sessionTokenRef.current,
        accessToken,
      );
      // Session complete: rotate so the next search starts a new one.
      sessionTokenRef.current = newPlaceSessionToken();
      requestIdRef.current += 1;
      abortRef.current?.abort();
      setSuggestions([]);
      setOpen(false);
      onPlaceSelected(place);
    } catch (error) {
      const message =
        error instanceof PlaceSearchError &&
        error.code === "LOCATION_OUTSIDE_CITY"
          ? `That location is outside ${cityName || "the selected city"}. Please pick a suggestion within the city you chose.`
          : error instanceof Error
            ? error.message
            : "Location search is temporarily unavailable. Please try again.";
      setSearchError(message);
      setOpen(true);
    } finally {
      setSelectingId(null);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setOpen(true);
      setHighlighted((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setOpen(true);
      setHighlighted(
        (current) => (current - 1 + suggestions.length) % suggestions.length,
      );
    } else if (
      event.key === "Enter" &&
      open &&
      highlighted >= 0 &&
      suggestions[highlighted]
    ) {
      event.preventDefault();
      void selectSuggestion(suggestions[highlighted]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const busy = loading || selectingId !== null;

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <div
        className={`flex h-[48px] items-center gap-[8px] rounded-[12px] border bg-[#f5f5f5] px-[12px] shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] transition-colors ${
          invalid
            ? "border-[#e7000b]"
            : "border-[#e5e5e5] focus-within:border-[#f54900]"
        } ${!cityId ? "opacity-60" : ""}`}
      >
        <Search className="h-4 w-4 shrink-0 text-[#737373]" aria-hidden />
        <input
          ref={inputRef}
          value={value}
          disabled={!cityId}
          onChange={(event) => {
            setOpen(true);
            onChangeText(event.target.value);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={
            cityId
              ? "Search a locality, society, building or landmark"
              : "Select a city first"
          }
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="place-autocomplete-listbox"
          aria-activedescendant={
            highlighted >= 0 && suggestions[highlighted]
              ? `place-option-${suggestions[highlighted].placeId}`
              : undefined
          }
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-[#0a0a0a] outline-none placeholder:text-[#737373] disabled:cursor-not-allowed"
        />
        {busy ? (
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-[#737373]"
            aria-hidden
          />
        ) : hasSelection ? (
          <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-[#067647]">
            <Check className="h-4 w-4" aria-hidden />
            Selected
          </span>
        ) : null}
      </div>

      {showPanel ? (
        <div
          id="place-autocomplete-listbox"
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-[6px] max-h-[280px] overflow-y-auto rounded-[12px] border border-[#e5e5e5] bg-white py-[6px] shadow-[0px_12px_28px_rgba(0,0,0,0.14)]"
        >
          {searchError ? (
            <p
              role="alert"
              className="px-[12px] py-[8px] text-[13px] leading-5 text-[#e7000b]"
            >
              {searchError}
            </p>
          ) : loading ? (
            <p className="flex items-center gap-2 px-[12px] py-[8px] text-[13px] text-[#737373]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Searching locations…
            </p>
          ) : suggestions.length === 0 ? (
            <p className="px-[12px] py-[8px] text-[13px] leading-5 text-[#737373]">
              No locations found{cityName ? ` within ${cityName}` : ""}. Try a
              society, building, or landmark name.
            </p>
          ) : (
            suggestions.map((suggestion, index) => (
              <button
                key={suggestion.placeId}
                id={`place-option-${suggestion.placeId}`}
                type="button"
                role="option"
                aria-selected={index === highlighted}
                onMouseDown={(event) => {
                  event.preventDefault();
                  void selectSuggestion(suggestion);
                }}
                onMouseEnter={() => setHighlighted(index)}
                className={`flex w-full items-start gap-[8px] px-[12px] py-[8px] text-left transition-colors ${
                  index === highlighted ? "bg-[#fff0ea]" : "bg-white"
                }`}
              >
                <MapPin
                  className="mt-[2px] h-4 w-4 shrink-0 text-[#f54900]"
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] leading-5 text-[#0a0a0a]">
                    {suggestion.mainText ?? suggestion.text}
                  </span>
                  {(suggestion.secondaryText ?? suggestion.text) &&
                  (suggestion.secondaryText ?? suggestion.text) !==
                    (suggestion.mainText ?? suggestion.text) ? (
                    <span className="block truncate text-[12px] leading-4 text-[#737373]">
                      {suggestion.secondaryText ?? suggestion.text}
                    </span>
                  ) : null}
                </span>
                {selectingId === suggestion.placeId ? (
                  <Loader2
                    className="mt-[2px] h-4 w-4 shrink-0 animate-spin text-[#f54900]"
                    aria-hidden
                  />
                ) : null}
              </button>
            ))
          )}
        </div>
      ) : null}

      {searchError && !showPanel ? (
        <p
          role="alert"
          className="mt-[6px] text-[13px] leading-5 text-[#e7000b]"
        >
          {searchError}
        </p>
      ) : null}

      {hasSelection && formattedAddress && formattedAddress !== value ? (
        <p className="mt-[6px] text-[12px] leading-4 text-[#737373]">
          {formattedAddress}
        </p>
      ) : null}
    </div>
  );
}
