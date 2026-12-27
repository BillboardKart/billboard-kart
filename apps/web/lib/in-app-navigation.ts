/**
 * In-tab marker set by TopNav on mount. Lets history-aware controls tell
 * "arrived via in-app navigation" (safe to router.back()) from a direct or
 * external landing (back would leave the app). sessionStorage is per-tab,
 * so a fresh tab / direct link starts unmarked.
 *
 * Kept in its own module (not lib/navigation.ts) so Turbopack dev servers
 * with a stale navigation chunk can't serve a bundle missing these exports.
 */
const IN_APP_NAVIGATION_KEY = "billboardkart:in-app-navigation";

export function markInAppNavigation() {
  try {
    sessionStorage.setItem(IN_APP_NAVIGATION_KEY, "1");
  } catch {
    // sessionStorage unavailable (private mode / SSR) — back falls back.
  }
}

export function hasInAppNavigation(): boolean {
  try {
    if (sessionStorage.getItem(IN_APP_NAVIGATION_KEY) === "1") return true;
    // Hard navigation from another in-app page carries a same-origin
    // referrer; soft navigations don't update document.referrer, which is
    // what the marker above covers.
    if (document.referrer) {
      return new URL(document.referrer).origin === window.location.origin;
    }
  } catch {
    // fall through to the safe fallback
  }
  return false;
}
