import type * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { Zones } from "@leaseme/shared";
import { mapConfig } from "../map/mapConfig";

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: "anchor" | "card" | "poi";
  active?: boolean;
}

export interface MapViewProps {
  pins: MapPin[];
  zones?: Zones | null;
  showBlue?: boolean;
  /** Anillos de minutos a pie alrededor de un punto. */
  rings?: { lat: number; lng: number; minutes: number[] } | null;
  routes?: GeoJSON.LineString[];
  /** Centra el mapa aquí cuando cambia. */
  focus?: { lat: number; lng: number; zoom: number } | null;
  onMapClick?: (p: { lat: number; lng: number }) => void;
  onPinClick?: (id: string) => void;
}

/** Fondo liso, para demos sin red: VITE_MAP_STYLE=blank. */
const BLANK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#EFEDE6" } }],
};
const CONFIG = mapConfig(import.meta.env as Record<string, string | undefined>);

type MapLib = typeof maplibregl;

/** Carga la biblioteca de mapa que toca: Mapbox con token, MapLibre sin él. Las dos tienen la misma API para lo que usamos. */
async function loadLib(): Promise<MapLib> {
  if (CONFIG.provider === "mapbox") {
    const [{ default: mapboxgl }] = await Promise.all([import("mapbox-gl"), import("mapbox-gl/dist/mapbox-gl.css")]);
    mapboxgl.accessToken = CONFIG.token;
    return mapboxgl as unknown as MapLib;
  }
  const [lib, worker] = await Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]);
  lib.setWorkerUrl(worker.default);
  return lib;
}
const CDMX: [number, number] = [-99.1332, 19.4326];
const GOLD = "#F5B83D";
const BLUE = "#3D7BF5";
const VIOLET = "#5B3DF5";
const WALK_METERS_PER_MIN = 80;

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

const feature = (geometry: GeoJSON.Geometry | null | undefined): GeoJSON.Feature[] =>
  geometry ? [{ type: "Feature", properties: {}, geometry }] : [];

/** Círculo de `meters` de radio como polígono de 48 lados. */
function circle(lat: number, lng: number, meters: number): GeoJSON.Polygon {
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return { type: "Polygon", coordinates: [ring] };
}

const SOURCES = ["blue", "gold", "rings", "routes"] as const;

function addLayers(map: maplibregl.Map) {
  for (const id of SOURCES) map.addSource(id, { type: "geojson", data: collection([]) });
  map.addLayer({ id: "blue-fill", type: "fill", source: "blue", paint: { "fill-color": BLUE, "fill-opacity": 0.35 } });
  map.addLayer({ id: "blue-line", type: "line", source: "blue", paint: { "line-color": BLUE, "line-width": 2 } });
  map.addLayer({ id: "gold-fill", type: "fill", source: "gold", paint: { "fill-color": GOLD, "fill-opacity": 0.35 } });
  map.addLayer({ id: "gold-line", type: "line", source: "gold", paint: { "line-color": GOLD, "line-width": 2.5 } });
  map.addLayer({
    id: "rings-line",
    type: "line",
    source: "rings",
    paint: { "line-color": VIOLET, "line-width": 1.5, "line-dasharray": [2, 2] },
  });
  map.addLayer({
    id: "routes-line",
    type: "line",
    source: "routes",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": VIOLET, "line-width": 4 },
  });
}

export function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const libRef = useRef<MapLib | null>(null);
  const latest = useRef(props);
  latest.current = props;

  const { pins, zones, showBlue = true, rings, routes, focus } = props;
  const focusKey = focus ? `${focus.lat},${focus.lng},${focus.zoom}` : "";

  useEffect(() => {
    let map: maplibregl.Map | null = null;
    let gone = false;
    void loadLib()
      .then((lib) => {
        if (gone || !container.current) return;
        libRef.current = lib;
        try {
          map = new lib.Map({
            container: container.current,
            style: CONFIG.style === "blank" ? BLANK_STYLE : CONFIG.style,
            center: CDMX,
            zoom: 11,
            // Mapbox pide su atribución visible: se pide explícita para no depender de su valor por omisión.
            attributionControl: (CONFIG.provider === "mapbox" ? true : { compact: true }) as maplibregl.MapOptions["attributionControl"],
          });
        } catch {
          // Sin WebGL no hay mapa, pero el panel lateral sigue funcionando.
          return;
        }
        const m = map;
        m.addControl(new lib.NavigationControl({ showCompass: false }), "top-left");
        m.on("load", () => {
          addLayers(m);
          mapRef.current = m;
          draw(m, latest.current);
          const f = latest.current.focus;
          if (f) m.jumpTo({ center: [f.lng, f.lat], zoom: f.zoom });
        });
        m.on("click", (e) => latest.current.onMapClick?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
      })
      .catch(() => {
        // Sin biblioteca de mapa (red caída): el panel lateral sigue funcionando.
      });
    return () => {
      gone = true;
      mapRef.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    if (mapRef.current) draw(mapRef.current, latest.current);
  }, [zones, showBlue, rings, routes]);

  useEffect(() => {
    const f = latest.current.focus;
    if (mapRef.current && f) mapRef.current.easeTo({ center: [f.lng, f.lat], zoom: f.zoom, duration: 600 });
  }, [focusKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    drawPins(map, libRef.current!, markers.current, latest.current);
  }, [pins]);

  function draw(map: maplibregl.Map, p: MapViewProps) {
    const set = (id: (typeof SOURCES)[number], features: GeoJSON.Feature[]) =>
      (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(collection(features));
    set("gold", feature(p.zones?.gold));
    set("blue", (p.showBlue ?? true) ? feature(p.zones?.blue) : []);
    set(
      "rings",
      p.rings
        ? p.rings.minutes.flatMap((m) => feature(circle(p.rings!.lat, p.rings!.lng, m * WALK_METERS_PER_MIN)))
        : [],
    );
    set("routes", (p.routes ?? []).flatMap((r) => feature(r)));
    drawPins(map, libRef.current!, markers.current, p);
  }

  return <div ref={container} className="map" role="application" aria-label="Mapa" />;
}

function drawPins(map: maplibregl.Map, lib: MapLib, markers: maplibregl.Marker[], p: MapViewProps) {
  for (const m of markers.splice(0)) m.remove();
  for (const pin of p.pins) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `pin pin--${pin.kind}${pin.active ? " pin--active" : ""}`;
    el.textContent = pin.label;
    el.title = pin.label;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      p.onPinClick?.(pin.id);
    });
    markers.push(new lib.Marker({ element: el, anchor: "bottom" }).setLngLat([pin.lng, pin.lat]).addTo(map));
  }
}
