import type { LatLng } from "./ports";

const METERS_PER_DEG_LAT = 111_320;

/** Anillo cerrado [lng, lat] que aproxima un círculo. */
export function circle(center: LatLng, radiusMeters: number, steps = 48): number[][] {
  const metersPerDegLng = METERS_PER_DEG_LAT * Math.cos((center.lat * Math.PI) / 180);
  const ring: number[][] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    ring.push([
      center.lng + (radiusMeters * Math.cos(angle)) / metersPerDegLng,
      center.lat + (radiusMeters * Math.sin(angle)) / METERS_PER_DEG_LAT,
    ]);
  }
  ring.push(ring[0]);
  return ring;
}

function inRing(point: LatLng, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > point.lat !== yj > point.lat && point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Punto dentro de un MultiPolygon, respetando huecos. */
export function inMultiPolygon(point: LatLng, shape: GeoJSON.MultiPolygon | null): boolean {
  if (!shape) return false;
  return shape.coordinates.some(
    ([outer, ...holes]) => inRing(point, outer) && !holes.some((hole) => inRing(point, hole)),
  );
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function toHHMM(total: number): string {
  const t = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
