import type { Anchor } from "@leaseme/shared";
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { circle } from "../geo";
import type { ZoneProvider } from "../ports";
import { reachMeters } from "./estimateRoutes";

const asShape = (coords: MultiPolygon): GeoJSON.MultiPolygon | null =>
  coords.length === 0 ? null : { type: "MultiPolygon", coordinates: coords };

function reach(anchors: Anchor[], minutes: number): MultiPolygon {
  const disks = anchors.map((a): Polygon => [circle(a, reachMeters(a.mode, minutes)) as [number, number][]]);
  if (disks.length === 0) return [];
  return disks.length === 1 ? [disks[0]] : polygonClipping.intersection(disks[0], ...disks.slice(1));
}

/**
 * Zonas como círculos por ancla, sin servicio de isócronas.
 * Dorada: intersección al ideal. Azul: intersección al máximo, menos la dorada.
 * Todas las anclas se declaran aproximadas.
 */
export function circleZones(): ZoneProvider {
  return {
    async zones(anchors, idealMin, maxMin) {
      const gold = reach(anchors, idealMin);
      const max = reach(anchors, maxMin);
      const blue = gold.length === 0 ? max : max.length === 0 ? [] : polygonClipping.difference(max, gold);
      return { gold: asShape(gold), blue: asShape(blue), approximateAnchorIds: anchors.map((a) => a.id) };
    },
  };
}
