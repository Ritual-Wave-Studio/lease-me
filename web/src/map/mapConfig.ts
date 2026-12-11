/** Qué biblioteca y estilo de mapa usar. */
export type MapConfig =
  | { provider: "mapbox"; token: string; style: string }
  | { provider: "maplibre"; style: string };

type Env = Record<string, string | undefined>;

const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";
const MAPBOX_LIGHT = "mapbox://styles/mapbox/light-v11";

/**
 * Con VITE_MAPBOX_TOKEN (público, pk.) el mapa es de Mapbox: sus términos piden mostrar
 * las isócronas en su mapa. Sin token, MapLibre con OpenFreeMap. VITE_MAP_STYLE=blank: fondo liso sin red.
 */
export function mapConfig(env: Env): MapConfig {
  const style = env.VITE_MAP_STYLE || undefined; // vacía cuenta como no puesta
  const token = env.VITE_MAPBOX_TOKEN;
  if (style === "blank") return { provider: "maplibre", style: "blank" };
  if (token && token.startsWith("pk.")) {
    // Mapbox solo carga sus propios estilos.
    return { provider: "mapbox", token, style: style?.startsWith("mapbox://") ? style : MAPBOX_LIGHT };
  }
  return { provider: "maplibre", style: style ?? OPENFREEMAP };
}
