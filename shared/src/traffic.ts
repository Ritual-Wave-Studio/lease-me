import type { TrafficLevel } from "./types";

/** Nivel de tráfico según minutos en hora pico entre minutos sin tráfico. Solo aplica en auto. */
export function trafficLevel(minutes: number, freeFlowMinutes?: number): TrafficLevel | null {
  if (!freeFlowMinutes || freeFlowMinutes <= 0) return null;
  const ratio = minutes / freeFlowMinutes;
  if (ratio < 1.25) return "light";
  if (ratio < 1.5) return "moderate";
  if (ratio < 2) return "heavy";
  return "very_heavy";
}

/** Minutos que cuesta el tráfico en un trayecto. */
export function trafficCost(minutes: number, freeFlowMinutes?: number): number | null {
  if (!freeFlowMinutes || freeFlowMinutes <= 0) return null;
  return minutes - freeFlowMinutes;
}
