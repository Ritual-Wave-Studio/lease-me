import { haversineMeters, type Mode } from "@leaseme/shared";
import { toMinutes } from "../geo";
import type { LatLng, RouteProvider, RouteQuery } from "../ports";

// Estimación por distancia, para trabajar sin llave de Google Routes.
// No mide tráfico real: lo aproxima con la hora y un factor fijo por par de puntos.
const DETOUR = 1.35; // las calles no van en línea recta
const SPEED_KMH: Record<Mode, number> = { car: 24, transit: 17, bike: 13, walk: 4.8 };
const OVERHEAD_MIN: Record<Mode, number> = { car: 0, transit: 8, bike: 0, walk: 0 };

/** Metros en línea recta que se alcanzan en esos minutos, sin tráfico. */
export function reachMeters(mode: Mode, minutes: number): number {
  const moving = Math.max(0, minutes - OVERHEAD_MIN[mode]);
  return ((moving / 60) * SPEED_KMH[mode] * 1000) / DETOUR;
}

function freeMinutes(from: LatLng, to: LatLng, mode: Mode): number {
  const km = (haversineMeters(from, to) * DETOUR) / 1000;
  return (km / SPEED_KMH[mode]) * 60 + OVERHEAD_MIN[mode];
}

/** Número fijo entre 0 y 1 para un par de puntos: unas rutas cargan más tráfico que otras. */
function pairWeight(a: LatLng, b: LatLng): number {
  const text = [a, b].map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).sort().join("|");
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

function trafficFactor(q: RouteQuery): number {
  const hour = toMinutes(q.arriveAt ?? q.departAt ?? "12:00") / 60;
  const peak = (hour >= 7 && hour <= 10) || (hour >= 17 && hour <= 20.5);
  if (peak) return 1.3 + 0.6 * pairWeight(q.from, q.to);
  if (hour >= 22 || hour < 6) return 1;
  return 1.15;
}

export function estimateRoutes(): RouteProvider {
  return {
    label: "estimación por distancia",
    async route(q) {
      const free = Math.max(1, freeMinutes(q.from, q.to, q.mode));
      if (q.mode !== "car") return { minutes: Math.round(free) };
      const freeFlowMinutes = Math.round(free);
      return { minutes: Math.max(freeFlowMinutes, Math.round(free * trafficFactor(q))), freeFlowMinutes };
    },
  };
}
