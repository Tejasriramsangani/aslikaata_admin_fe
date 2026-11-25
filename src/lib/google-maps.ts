export interface LatLng {
  lat(): number;
  lng(): number;
}
export interface Point {
  lat: number;
  lng: number;
}
export interface MapsListener {
  remove(): void;
}
export interface GoogleMap {
  getCenter(): LatLng | undefined;
  setCenter(point: Point): void;
  setZoom(zoom: number): void;
  addListener(event: string, callback: () => void): MapsListener;
}
export interface GoogleMarker {
  setMap(map: GoogleMap | null): void;
  setPosition(position: Point): void;
  setTitle(title: string): void;
  addListener(event: string, callback: () => void): MapsListener;
}
export interface GoogleInfoWindow {
  open(options?: { map?: GoogleMap; anchor?: GoogleMarker }): void;
  close(): void;
  setContent(content: string | HTMLElement): void;
}
export interface GoogleMaps {
  LatLng: new (latitude: number, longitude: number) => LatLng;
  Map: new (
    container: HTMLElement,
    options: {
      center: Point;
      zoom: number;
      disableDefaultUI?: boolean;
      gestureHandling?: string;
      mapId?: string;
    },
  ) => GoogleMap;
  Marker: new (options: {
    map: GoogleMap;
    position: Point;
    title?: string;
    icon?: string | { url: string; scaledSize?: { width: number; height: number } };
  }) => GoogleMarker;
  InfoWindow: new (options?: { content?: string | HTMLElement }) => GoogleInfoWindow;
  event: {
    clearInstanceListeners(instance: GoogleMap | GoogleMarker): void;
    trigger(instance: GoogleMap | GoogleMarker, event: string): void;
  };
}

declare global {
  interface Window {
    google?: { maps: GoogleMaps };
    asliGoogleMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

let loadingPromise: Promise<GoogleMaps> | null = null;
let authorizationFailed = false;

export function loadGoogleMaps(): Promise<GoogleMaps> {
  if (authorizationFailed) {
    return Promise.reject(
      new Error(
        'Google Maps authorization failed. Correct key restrictions for this origin, then reload.',
      ),
    );
  }
  if (typeof window !== 'undefined' && window.google?.maps?.Map) {
    return Promise.resolve(window.google.maps);
  }
  if (loadingPromise) return loadingPromise;

  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) {
    return Promise.reject(
      new Error('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not configured.'),
    );
  }

  loadingPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Window not available'));
      return;
    }

    const script = document.createElement('script');
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Google Maps script load timed out.'));
    }, 10000);

    const cleanup = () => {
      window.clearTimeout(timer);
      delete window.asliGoogleMapsReady;
      delete window.gm_authFailure;
    };

    window.asliGoogleMapsReady = () => {
      cleanup();
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        reject(new Error('Google Maps loaded but maps object missing.'));
      }
    };

    window.gm_authFailure = () => {
      authorizationFailed = true;
      cleanup();
      reject(new Error('Google Maps authentication failed.'));
    };

    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&callback=asliGoogleMapsReady`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      cleanup();
      loadingPromise = null;
      reject(new Error('Failed to load Google Maps script.'));
    };

    document.head.appendChild(script);
  });

  return loadingPromise;
}
