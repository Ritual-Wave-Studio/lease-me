const EARTH_RADIUS_M = 6371000;
const WALK_METERS_PER_MINUTE = 80;

export interface LatLng {
  lat: number;
  lng: number;
}

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distancia en línea recta, en metros. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Minutos a pie a 80 m por minuto, redondeados hacia arriba. */
export function walkMinutes(meters: number): number {
  return Math.ceil(meters / WALK_METERS_PER_MINUTE);
}
