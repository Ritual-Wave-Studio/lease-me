import type { Anchor } from "@leaseme/shared";
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { circle } from "../geo";
import type { ZoneProvider } from "../ports";
import { reachMeters } from "./estimateRoutes";

const asShape = (coords: MultiPolygon): GeoJSON.MultiPolygon | null =>
  coords.length === 0 ? null : { type: "MultiPolygon", coordinates: coords };

/** Lo que se alcanza desde un ancla en esos minutos, como círculo aproximado. */
export const anchorDisk = (a: Anchor, minutes: number): MultiPolygon => [
  [circle(a, reachMeters(a.mode, minutes)) as [number, number][]],
];

function intersect(shapes: MultiPolygon[]): MultiPolygon {
  if (shapes.length === 0) return [];
  return shapes.length === 1 ? shapes[0] : polygonClipping.intersection(shapes[0], ...shapes.slice(1));
}

/**
 * Dorada: intersección de lo que cada ancla alcanza al ideal.
 * Azul: intersección al máximo, menos la dorada.
 */
export function combineZones(ideal: MultiPolygon[], max: MultiPolygon[]): { gold: GeoJSON.MultiPolygon | null; blue: GeoJSON.MultiPolygon | null } {
  const gold = intersect(ideal);
  const all = intersect(max);
  const blue = gold.length === 0 ? all : all.length === 0 ? [] : polygonClipping.difference(all, gold);
  return { gold: asShape(gold), blue: asShape(blue) };
}

export type { MultiPolygon, Polygon };

/** Zonas como círculos por ancla, sin servicio de isócronas. Todas las anclas se declaran aproximadas. */
export function circleZones(): ZoneProvider {
  return {
    async zones(anchors, idealMin, maxMin) {
      const { gold, blue } = combineZones(
        anchors.map((a) => anchorDisk(a, idealMin)),
        anchors.map((a) => anchorDisk(a, maxMin)),
      );
      return { gold, blue, approximateAnchorIds: anchors.map((a) => a.id) };
    },
  };
}
