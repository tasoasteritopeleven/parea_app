let googleMapsAuthFailed = false;
const authFailureListeners = new Set<() => void>();

/** Unified Google Maps API key — supports both env var names from .env.example and legacy code. */
export function getGoogleMapsApiKey(): string {
  const env = import.meta.env;
  return (
    env.VITE_GOOGLE_MAPS_API_KEY ||
    env.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
    ''
  );
}

export function isGoogleMapsConfigured(): boolean {
  return getGoogleMapsApiKey().length > 10 && !googleMapsAuthFailed;
}

export function hasGoogleMapsAuthFailed(): boolean {
  return googleMapsAuthFailed;
}

export function markGoogleMapsAuthFailed(): void {
  if (googleMapsAuthFailed) return;
  googleMapsAuthFailed = true;
  authFailureListeners.forEach((fn) => fn());
}

export function subscribeGoogleMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

