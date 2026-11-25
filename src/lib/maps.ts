export interface MapsTarget {
  address?: string;
  locality?: string;
  latitude?: number;
  longitude?: number;
}

export const hasPin = (lat?: number, lng?: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  !(lat === 0 && lng === 0) &&
  Math.abs(lat!) <= 90 &&
  Math.abs(lng!) <= 180;

/**
 * Generates an external Google Maps directions URL from user/driver location to target destination.
 * Uses exact GPS coordinates if available; falls back to formatted text address.
 */
export function directionsUrl(stop: MapsTarget): string {
  const text = [stop.address, stop.locality].filter((v) => v && v !== '—').join(', ');
  const destination = hasPin(stop.latitude, stop.longitude)
    ? `${stop.latitude},${stop.longitude}`
    : encodeURIComponent(text);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

/**
 * Generates an external Google Maps search / pin URL for viewing a single location.
 */
export function mapSearchUrl(stop: MapsTarget): string {
  const text = [stop.address, stop.locality].filter((v) => v && v !== '—').join(', ');
  const query = hasPin(stop.latitude, stop.longitude)
    ? `${stop.latitude},${stop.longitude}`
    : encodeURIComponent(text);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function openDirections(stop: MapsTarget): void {
  if (typeof window !== 'undefined') {
    window.open(directionsUrl(stop), '_blank', 'noopener,noreferrer');
  }
}

export function openMapSearch(stop: MapsTarget): void {
  if (typeof window !== 'undefined') {
    window.open(mapSearchUrl(stop), '_blank', 'noopener,noreferrer');
  }
}
