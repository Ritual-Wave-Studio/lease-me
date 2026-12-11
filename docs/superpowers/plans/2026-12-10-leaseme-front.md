# Lease.me Front Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir el front de Lease.me (Lugares, Ficha, Misión, Cartas, Expediente y, al final, Duelo) y las reglas compartidas, funcionando de punta a punta contra una misión grabada, listo para conectarse a la API cambiando una variable.

**Architecture:** Un repo con workspaces de npm. `shared/` tiene los tipos del contrato y las reglas de cálculo como funciones puras. `web/` es una app React que lee todo por una sola interfaz, `MissionClient`, con dos implementaciones: una que reproduce la misión grabada de `fixtures/` y otra que habla con la API por HTTP y SSE. La carpeta `api/` es de el equipo de API y este plan no la toca.

**Tech Stack:** TypeScript, npm workspaces, Vitest, React + Vite, React Testing Library, MapLibre GL JS. Sin router ni librería de estado: un reducer con contexto. Sin librería de i18n: dos diccionarios.

**Spec:** `docs/spec/leaseme-spec-v0.4.md` (se copia al repo en la Task 1). Diseño de referencia: página "D · Baraja en escritorio" de https://claude.ai/artifact/Q3rMFk87Cvc2JrEGPrBq8j

## Global Constraints

- Entrega: sábado 12-dic-2026, 12:00 p.m. hora de México. Duelo va al final; si no alcanza, se entrega sin él.
- TDD en todo: prueba que falla, código mínimo, prueba que pasa, commit.
- Toda regla de cálculo vive en `shared/` como función pura. El front no recalcula nada por su cuenta y el LLM nunca decide números.
- Estilo D: fondo claro `#FAF8F2`, violeta `#5B3DF5`, lima `#C6F432`, bordes negros de 2px, tipografías Bricolage Grotesque (títulos) y DM Sans (texto). Sin emojis.
- Dato desconocido se muestra como "no dice" (`"no_dice"` en datos). Nunca se inventa ni se muestra `NaN`, `undefined` o `null`.
- El tráfico (tiempo sin tráfico y nivel) solo existe y solo se muestra cuando el medio es auto.
- WhatsApp solo si el anuncio trae teléfono; si no, "copiar y abrir anuncio". La app nunca envía mensajes sola.
- Fixtures anonimizados: sin teléfonos, correos, nombres de quien publica, número exterior, fotos ni URL real de portal.
- Ninguna llave de API en el navegador, salvo la del mapa base si hiciera falta. El mapa base usa el estilo `https://tiles.openfreemap.org/styles/positron`, que no pide llave; verificar que carga antes de la Task 7 y, si no, avisar a el equipo.
- Textos de interfaz en español e inglés. El mensaje al arrendador siempre se envía en español.
- Versiones: usar las estables actuales al instalar y consultar su documentación antes de escribir código contra ellas (Vite, React, Vitest, MapLibre).
- No se hace commit a `main` de trabajo a medias: cada task termina con pruebas en verde.

## Contrato con la API

Lo que el front espera. Los tipos están en `shared/src/types.ts`.

- `POST /zones` con `{ anchors: Anchor[], idealMin: number, maxMin: number }` devuelve `Zones`. **Es un endpoint nuevo respecto al spec v0.4**: hace falta porque las isócronas las pide la API, no el navegador.
- `POST /missions` con `{ anchors: Anchor[], criteria: Criteria }` devuelve `{ missionId: string }`.
- `GET /missions/{id}/events` es SSE; cada mensaje lleva en `data` un `MissionEvent` en JSON.
- `GET /missions/{id}` devuelve `MissionResult`.
- `GET /missions/{id}/replay` es SSE con los mismos eventos, leídos de la base.

Tipos de evento propuestos (`MissionEvent.type` y su `payload`):

| type | payload |
|---|---|
| `mission_started` | `{ colonias: string[] }` |
| `agent_status` | `{ status: "working" \| "done", count: number, note?: string }` |
| `listing_found` | `{ listingId: string, source: string, title: string }` |
| `listing_discarded` | `{ listingId: string, title: string, status: "suspicious" \| "duplicate" \| "out_of_zone" \| "must_not_met", reason: string }` |
| `card_ready` | `{ card: Card }` |
| `mission_done` | `{ cards: number, discarded: number }` |
| `mission_error` | `{ message: string }` |

`agent` es uno de `"orchestrator" | "explorer" | "reader" | "verifier" | "commutes" | "neighborhood" | "curator"`.

## Review Focus

1. Anclas muy lejos entre sí: la zona dorada queda vacía. Se espera el aviso "tus lugares quedan lejos entre sí" y que la misión se pueda lanzar solo con azul; si la azul también queda vacía, el botón de lanzar queda deshabilitado con la razón. (Task 7)
2. Anuncio que no dice mantenimiento, depósito o teléfono. Se espera "no dice" en pantalla, costo de entrada marcado "desde / estimado", botón "copiar y abrir anuncio" en lugar de WhatsApp, y ningún `NaN`. (Tasks 3, 10, 11)
3. Misión que termina con cero cartas. Se espera una pantalla de Cartas con explicación y los descartados visibles, no una mano vacía sin texto. (Task 10)
4. La conexión SSE se cae o llega `mission_error` a media misión. Se espera un aviso con botón de reintentar, conservando las cartas que ya habían llegado. (Tasks 6, 9)
5. Trayecto en auto con `freeFlowMinutes` 0 o ausente. Se espera que no haya división entre cero y que la carta muestre solo el tiempo, sin nivel de tráfico. (Tasks 1, 10)

## File Structure

```
package.json                      workspaces: shared, web
docs/spec/leaseme-spec-v0.4.md
shared/
  package.json  tsconfig.json  vitest.config.ts
  src/types.ts                    modelo de datos y eventos
  src/traffic.ts  src/walk.ts     tráfico; distancia y minutos a pie
  src/match.ts                    partes del match y total
  src/median.ts                   mediana por colonia o alcaldía
  src/zones.ts                    zona de una carta, peor ancla, comparación azul
  src/entryCost.ts                costo de entrada
  src/duel.ts                     duelo
  src/index.ts                    reexporta todo
  test/*.test.ts
fixtures/
  mission-demo.json               anclas, ficha, zonas, eventos y resultado
  test/anonymized.test.ts
web/
  package.json  vite.config.ts  index.html
  src/main.tsx  src/App.tsx
  src/styles/tokens.css
  src/state/store.tsx             reducer + contexto
  src/i18n/es.ts  en.ts  index.ts
  src/data/missionClient.ts       interfaz y selector
  src/data/fixtureClient.ts  apiClient.ts
  src/lib/whatsapp.ts  ics.ts  visitRoute.ts  format.ts
  src/components/TopBar.tsx  MapView.tsx  Chip3.tsx  CardView.tsx  HandList.tsx  AgentRow.tsx
  src/screens/Lugares.tsx  Ficha.tsx  Mision.tsx  Cartas.tsx  Expediente.tsx  Duelo.tsx
  src/**/*.test.ts(x)             junto a cada archivo
```

`MapView.tsx` es un envoltorio delgado de MapLibre y no lleva pruebas unitarias (jsdom no tiene WebGL). En las pruebas de pantallas se sustituye con `vi.mock`. La lógica que alimenta el mapa (qué polígonos y qué pines) se prueba en las pantallas.

---

### Task 1: Workspace, tipos del contrato, tráfico y minutos a pie

**Files:**
- Create: `package.json`, `.gitignore`, `docs/spec/leaseme-spec-v0.4.md`, `shared/package.json`, `shared/tsconfig.json`, `shared/vitest.config.ts`, `shared/src/types.ts`, `shared/src/traffic.ts`, `shared/src/walk.ts`, `shared/src/index.ts`
- Test: `shared/test/traffic.test.ts`, `shared/test/walk.test.ts`

**Interfaces:**
- Produces (`shared/src/types.ts`), copiados del modelo de datos del spec con estos añadidos: `Listing.alcaldia: string`; `Card.id: string`; `Zones`; `MissionResult`; `Discarded`; `AgentId`; `MissionEvent` como unión por `type` según la tabla del contrato.

```ts
export type Mode = "car" | "transit" | "bike" | "walk";
export type ChipId = "pet_small" | "pet_large" | "furnished" | "parking" | "terrace" | "elevator" | "no_aval";
export type ChipState = "off" | "nice" | "must";
export type TrafficLevel = "light" | "moderate" | "heavy" | "very_heavy";
export type Zone = "gold" | "blue";
export interface Zones { gold: GeoJSON.MultiPolygon | null; blue: GeoJSON.MultiPolygon | null; approximateAnchorIds: string[] }
export interface Discarded { listingId: string; title: string; status: "suspicious" | "duplicate" | "out_of_zone" | "must_not_met"; reason: string }
export interface MissionResult { missionId: string; status: "running" | "done" | "error"; cards: Card[]; discarded: Discarded[] }
```

- Produces: `trafficLevel(minutes: number, freeFlowMinutes?: number): TrafficLevel | null`, `trafficCost(minutes: number, freeFlowMinutes?: number): number | null`, `haversineMeters(a: {lat:number,lng:number}, b: {lat:number,lng:number}): number`, `walkMinutes(meters: number): number`.

- [ ] **Step 1: Crear el workspace.** `package.json` raíz con `"private": true`, `"workspaces": ["shared", "web"]` y script `"test": "npm test --workspaces --if-present"`. `shared/package.json` con nombre `@leaseme/shared`, `"type": "module"`, `"main": "src/index.ts"` y script `"test": "vitest run"`. Copiar el spec desde `/mnt/project-files/leaseme/leaseme-spec-v0.4.md`.
- [ ] **Step 2: Escribir las pruebas que fallan**

```ts
// traffic.test.ts
expect(trafficLevel(24, 20)).toBe("light");        // 1.2
expect(trafficLevel(25, 20)).toBe("moderate");     // 1.25 exacto ya es moderado
expect(trafficLevel(29, 20)).toBe("moderate");     // 1.45
expect(trafficLevel(30, 20)).toBe("heavy");        // 1.5
expect(trafficLevel(39, 20)).toBe("heavy");        // 1.95
expect(trafficLevel(40, 20)).toBe("very_heavy");   // 2.0
expect(trafficLevel(30, 0)).toBeNull();
expect(trafficLevel(30, undefined)).toBeNull();
expect(trafficCost(39, 19)).toBe(20);
expect(trafficCost(39, undefined)).toBeNull();
// walk.test.ts
expect(walkMinutes(800)).toBe(10);
expect(walkMinutes(400)).toBe(5);
expect(walkMinutes(100)).toBe(2);                  // redondea hacia arriba: 1.25 -> 2
expect(haversineMeters({lat:19.4326,lng:-99.1332},{lat:19.4326,lng:-99.1332})).toBe(0);
expect(haversineMeters({lat:19.4326,lng:-99.1332},{lat:19.4416,lng:-99.1332})).toBeCloseTo(1000, -2);
```

- [ ] **Step 3:** Correr `npm test -w shared`. Esperado: FAIL, módulos no encontrados.
- [ ] **Step 4:** Implementar `types.ts`, `traffic.ts`, `walk.ts` (80 m por minuto, `Math.ceil`) e `index.ts`.
- [ ] **Step 5:** Correr `npm test -w shared`. Esperado: PASS.
- [ ] **Step 6:** Commit `feat(shared): tipos del contrato, tráfico y minutos a pie`.

### Task 2: Match

**Files:**
- Create: `shared/src/match.ts`
- Test: `shared/test/match.test.ts`

**Interfaces:**
- Consumes: tipos de Task 1.
- Produces:

```ts
export function commuteScore(worstMinutes: number, idealMin: number, maxMin: number): number;
export function comparablePrice(listing: Pick<Listing, "price" | "maintenance">): number;
export function priceScore(price: number, budget: number, median: number | null): number;
export function nearbyScore(pois: Poi[]): number;
export type ChipFacts = Record<ChipId, "yes" | "no" | "no_dice">;
export function niceScore(chips: Record<ChipId, ChipState>, facts: ChipFacts): number;
export function mustCheck(chips: Record<ChipId, ChipState>, facts: ChipFacts): { excluded: boolean; pending: ChipId[] };
export function matchScore(parts: { commute: number; price: number; nearby: number; nice: number }): number;
```

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
expect(commuteScore(30, 30, 45)).toBe(1);
expect(commuteScore(37.5, 30, 45)).toBe(0.5);
expect(commuteScore(45, 30, 45)).toBe(0);
expect(commuteScore(60, 30, 45)).toBe(0);
expect(commuteScore(10, 30, 45)).toBe(1);

expect(comparablePrice({ price: 18000, maintenance: 1500 })).toBe(19500);
expect(comparablePrice({ price: 18000 })).toBe(18000);

// presupuesto 20000: 17000 (85%) vale 1, 20000 vale 0, 18500 vale 0.5
// mediana 20000: 16000 (-20%) vale 1, 20000 vale 0.5, 24000 (+20%) vale 0
expect(priceScore(17000, 20000, 17000)).toBeCloseTo(0.75);   // (1 + 0.5) / 2
expect(priceScore(18500, 20000, 18500)).toBeCloseTo(0.5);    // (0.5 + 0.5) / 2
expect(priceScore(16000, 20000, 20000)).toBeCloseTo(1);      // (1 + 1) / 2
expect(priceScore(18500, 20000, null)).toBeCloseTo(0.5);     // sin mediana: solo presupuesto
expect(priceScore(20000, 20000, 10000)).toBeCloseTo(0);      // (0 + 0) / 2

const poi = (category: Poi["category"], walkMin: number): Poi => ({ category, name: "x", lat: 0, lng: 0, walkMin });
expect(nearbyScore([poi("shop", 4), poi("park", 10), poi("food", 11)])).toBeCloseTo(2 / 6);
expect(nearbyScore([])).toBe(0);

// niceScore: marcados "nice" que cumplen entre los marcados; "no_dice" cuenta como no cumplido
// 2 marcados (parking: yes, terrace: no_dice) -> 0.5 ; ninguno marcado -> 1
// mustCheck: must + "no" -> excluded true ; must + "no_dice" -> pending [chip], excluded false
expect(matchScore({ commute: 1, price: 0.5, nearby: 0.5, nice: 1 })).toBe(78);   // 40 + 12.5 + 10 + 15 = 77.5 -> 78
expect(matchScore({ commute: 0, price: 0, nearby: 0, nice: 0 })).toBe(0);
```

Escribir los casos de `niceScore` y `mustCheck` descritos en el comentario como aserciones reales, con un helper que arme `chips` y `facts` completos.

- [ ] **Step 2:** Correr `npm test -w shared -- match`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. Todas las partes se recortan a `[0, 1]`. `matchScore` usa pesos 40, 25, 20, 15 y `Math.round`.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(shared): match`.

### Task 3: Mediana, zonas y costo de entrada

**Files:**
- Create: `shared/src/median.ts`, `shared/src/zones.ts`, `shared/src/entryCost.ts`
- Test: `shared/test/median.test.ts`, `shared/test/zones.test.ts`, `shared/test/entryCost.test.ts`

**Interfaces:**
- Consumes: `comparablePrice` de Task 2.
- Produces:

```ts
export function medianFor(listing: Pick<Listing, "colonia" | "alcaldia">, all: Listing[]): { amount: number; scope: "colonia" | "alcaldia" } | null;
export function worstAnchor(commutes: Commute[]): { anchorId: string; minutes: number } | null;   // solo direction "to"
export function zoneFor(worstMinutes: number, idealMin: number, maxMin: number): Zone | "out";
export function blueComparison(blue: Card, cards: Card[]): { savingsPerMonth: number; extraMinutes: number } | null;
export function entryCost(listing: Pick<Listing, "price" | "deposit">): { amount: number; estimated: boolean };
```

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
// median: usa comparablePrice de cada anuncio. `all` ya viene sin duplicados y sin filtrar por presupuesto.
// 5 anuncios en "Del Valle" con precios 10,12,14,16,18 mil -> { amount: 14000, scope: "colonia" }
// 4 en la colonia y 6 en la alcaldía -> scope "alcaldia" con la mediana de los 6
// 6 anuncios (número par) -> promedio de los dos centrales
// 3 en la colonia y 4 en la alcaldía -> null
expect(zoneFor(30, 30, 45)).toBe("gold");
expect(zoneFor(31, 30, 45)).toBe("blue");
expect(zoneFor(45, 30, 45)).toBe("blue");
expect(zoneFor(46, 30, 45)).toBe("out");
// worstAnchor: con trayectos "to" de 22 y 39 y un "from" de 50 -> { anchorId del de 39, minutes: 39 }; [] -> null
// blueComparison: azul de 14700 y 39 min contra doradas de match 90 (18000, 22 min) y match 80 (15000, 20 min)
//   -> compara contra la de match 90: { savingsPerMonth: 3300, extraMinutes: 17 }; sin doradas -> null
expect(entryCost({ price: 18000, deposit: 18000 })).toEqual({ amount: 36000, estimated: false });
expect(entryCost({ price: 18000 })).toEqual({ amount: 36000, estimated: true });
```

Convertir los comentarios en aserciones con datos armados en la prueba.

- [ ] **Step 2:** Correr `npm test -w shared`. Esperado: FAIL en los tres archivos nuevos.
- [ ] **Step 3:** Implementar. Umbral de mediana: 5 anuncios. `blueComparison` usa `listing.price` para el ahorro y el tiempo de la peor ancla de cada carta para los minutos.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(shared): mediana, zonas y costo de entrada`.

### Task 4: Misión grabada y prueba de anonimización

**Files:**
- Create: `fixtures/mission-demo.json`, `fixtures/package.json`, `fixtures/test/anonymized.test.ts`, `fixtures/test/shape.test.ts`
- Modify: `package.json` (agregar `fixtures` a workspaces)

**Interfaces:**
- Consumes: tipos y reglas de `shared`.
- Produces: `fixtures/mission-demo.json` con forma `{ anchors: Anchor[], criteria: Criteria, zones: Zones, events: MissionEvent[], result: MissionResult }`.

Contenido: 2 anclas en CDMX (una en auto, llegada 09:00; una en transporte, 08:30), ficha con presupuesto 20000 e ideal 30 / máximo 45, 6 cartas (4 doradas, 2 azules) en colonias reales, 4 descartados (uno por cada `status`), y la secuencia de eventos completa con `at` relativos en milisegundos desde el inicio, que dure unos 40 segundos. Los datos son inventados pero verosímiles; cada carta debe ser coherente con las reglas de `shared`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
// anonymized.test.ts: lee todos los .json de fixtures/ como texto
expect(text).not.toMatch(/\b\d{2}[\s-]?\d{4}[\s-]?\d{4}\b/);                 // teléfonos de 10 dígitos
expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);                          // correos
expect(text).not.toMatch(/inmuebles24|lamudi|vivanuncios|pincali|trovit/i);   // URL o nombre de dominio de portal en url
// shape.test.ts
// - cada card: match === matchScore(card.matchParts)
// - cada card: zone === zoneFor(worstAnchor(card.commutes).minutes, 30, 45)
// - cada commute con mode distinto de "car" no tiene freeFlowMinutes ni trafficLevel
// - events ordenados por seq sin huecos; el último es mission_done
// - los card_ready de events corresponden uno a uno con result.cards
// - al menos una carta tiene phone ausente y al menos una tiene deposit y maintenance ausentes
```

`Listing.source` usa valores neutros (`"portal_1"` a `"portal_4"`) y `url` usa `https://example.com/anuncio/<id>`.

- [ ] **Step 2:** Correr `npm test -w fixtures`. Esperado: FAIL, archivo no encontrado.
- [ ] **Step 3:** Escribir `mission-demo.json`. Ajustar hasta que las dos pruebas pasen.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(fixtures): misión grabada anonimizada`.

### Task 5: App base, estilos, pasos, estado e idioma

**Files:**
- Create: `web/` con Vite (plantilla React + TypeScript), `web/src/styles/tokens.css`, `web/src/state/store.tsx`, `web/src/i18n/es.ts`, `web/src/i18n/en.ts`, `web/src/i18n/index.ts`, `web/src/components/TopBar.tsx`, `web/src/App.tsx`
- Test: `web/src/state/store.test.ts`, `web/src/i18n/i18n.test.ts`, `web/src/components/TopBar.test.tsx`

**Interfaces:**
- Produces:

```ts
export type Step = "lugares" | "ficha" | "mision" | "cartas" | "expediente";
export interface State {
  step: Step; lang: "es" | "en";
  anchors: Anchor[]; criteria: Criteria; zones: Zones | null;
  mission: { id: string | null; status: "idle" | "running" | "paused" | "done" | "error"; events: MissionEvent[]; cards: Card[]; discarded: Discarded[]; error: string | null };
  liked: string[]; dismissed: string[]; selectedCardId: string | null; duel: { a: string; b: string } | null;
}
export type Action =
  | { type: "go"; step: Step } | { type: "setLang"; lang: "es" | "en" }
  | { type: "addAnchor"; anchor: Anchor } | { type: "updateAnchor"; anchor: Anchor } | { type: "removeAnchor"; id: string }
  | { type: "setCriteria"; patch: Partial<Criteria> } | { type: "cycleChip"; chip: ChipId }
  | { type: "setZones"; zones: Zones | null }
  | { type: "missionStarted"; id: string } | { type: "missionEvent"; event: MissionEvent } | { type: "missionReset" }
  | { type: "setMissionStatus"; status: State["mission"]["status"]; error?: string }
  | { type: "like"; cardId: string } | { type: "dismiss"; cardId: string } | { type: "select"; cardId: string | null }
  | { type: "openDuel"; a: string; b: string } | { type: "closeDuel" };
export const initialState: State;
export function reducer(state: State, action: Action): State;
export function StoreProvider(props: { children: React.ReactNode; initial?: State }): JSX.Element;
export function useStore(): { state: State; dispatch: React.Dispatch<Action> };
export function t(lang: "es" | "en", key: keyof typeof es, vars?: Record<string, string | number>): string;
```

- [ ] **Step 1:** Crear `web/` con la plantilla oficial de Vite para React + TypeScript, agregar Vitest con entorno jsdom, React Testing Library y `@leaseme/shared` como dependencia del workspace. Agregar `web` a workspaces.
- [ ] **Step 2: Escribir las pruebas que fallan**

```ts
// store.test.ts
// cycleChip: off -> nice -> must -> off
// setCriteria con maxMin <= idealMin: maxMin queda en idealMin + 5; maxMin > 60 queda en 60
// missionEvent card_ready agrega a mission.cards; listing_discarded agrega a mission.discarded;
//   mission_done pone status "done"; mission_error pone status "error" y conserva las cartas ya recibidas
// un evento con seq ya visto se ignora (la repetición no duplica cartas)
// like agrega a liked y quita de dismissed; dismiss hace lo contrario
// missionReset limpia mission, liked y dismissed pero conserva anchors y criteria
// i18n.test.ts
expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
expect(t("es", "blue_tradeoff", { savings: "$3,300", minutes: 17 })).toBe("Ahorras $3,300 al mes a cambio de 17 min más por viaje");
// TopBar.test.tsx
// muestra los 5 pasos numerados; el paso actual tiene aria-current="step";
// "cartas" y "expediente" están deshabilitados mientras mission.status no sea "done";
// el botón de idioma cambia ES/EN
```

- [ ] **Step 3:** Correr `npm test -w web`. Esperado: FAIL.
- [ ] **Step 4:** Implementar. `tokens.css` define las variables de color, borde y tipografía de Global Constraints. `initialState.criteria`: `maxPrice 20000, beds 1, baths 1, minM2 40, idealMin 30, maxMin 45`, todos los chips en `"off"`. `App.tsx` pinta `TopBar` y la pantalla del paso actual.
- [ ] **Step 5:** Correr de nuevo. Esperado: PASS. Correr `npm run build -w web`. Esperado: compila sin errores.
- [ ] **Step 6:** Commit `feat(web): app base, estado, pasos e idioma`.

### Task 6: MissionClient, con misión grabada y con API

**Files:**
- Create: `web/src/data/missionClient.ts`, `web/src/data/fixtureClient.ts`, `web/src/data/apiClient.ts`
- Test: `web/src/data/fixtureClient.test.ts`, `web/src/data/apiClient.test.ts`

**Interfaces:**
- Produces:

```ts
export interface MissionStream { pause(): void; resume(): void; close(): void }
export interface MissionClient {
  getZones(anchors: Anchor[], idealMin: number, maxMin: number): Promise<Zones>;
  startMission(anchors: Anchor[], criteria: Criteria): Promise<{ missionId: string }>;
  streamEvents(missionId: string, onEvent: (e: MissionEvent) => void, onError: (message: string) => void, opts?: { replay?: boolean }): MissionStream;
  getResult(missionId: string): Promise<MissionResult>;
}
export function createMissionClient(): MissionClient;   // apiClient si import.meta.env.VITE_API_URL existe; si no, fixtureClient
export function createFixtureClient(opts?: { speed?: number }): MissionClient;
export function createApiClient(baseUrl: string): MissionClient;
```

- [ ] **Step 1: Escribir las pruebas que fallan** (con `vi.useFakeTimers()`)

```ts
// fixtureClient
// - getZones devuelve las zones del fixture
// - streamEvents entrega los eventos en orden de seq respetando `at`; con speed 10 la misión termina en la décima parte
// - pause() detiene la entrega; resume() continúa desde donde iba, sin repetir ni saltar eventos
// - close() no entrega nada más
// - getResult devuelve result del fixture
// apiClient (con fetch y EventSource simulados)
// - getZones hace POST a `${baseUrl}/zones` con { anchors, idealMin, maxMin }
// - startMission hace POST a `${baseUrl}/missions` con { anchors, criteria }
// - streamEvents abre `${baseUrl}/missions/m1/events`, o `/replay` si opts.replay
// - un mensaje con JSON inválido se ignora y no rompe el stream
// - el evento error de EventSource llama onError("connection_lost") una sola vez y cierra
// - una respuesta HTTP no exitosa rechaza con Error que incluye el status
```

- [ ] **Step 2:** Correr `npm test -w web -- data`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. En `apiClient`, `pause` y `resume` guardan en cola los eventos recibidos durante la pausa y los entregan al reanudar.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(web): cliente de misión con fixture y API`.

### Task 7: Lugares

**Files:**
- Create: `web/src/components/MapView.tsx`, `web/src/screens/Lugares.tsx`
- Test: `web/src/screens/Lugares.test.tsx`

**Interfaces:**
- Consumes: `useStore`, `MissionClient.getZones`, `t`.
- Produces:

```ts
export interface MapPin { id: string; lat: number; lng: number; label: string; kind: "anchor" | "card" | "poi"; active?: boolean }
export interface MapViewProps {
  pins: MapPin[]; zones?: Zones | null; showBlue?: boolean; rings?: { lat: number; lng: number; minutes: number[] } | null;
  routes?: GeoJSON.LineString[]; onMapClick?: (p: { lat: number; lng: number }) => void; onPinClick?: (id: string) => void;
}
export function MapView(props: MapViewProps): JSX.Element;
export function Lugares(props: { client: MissionClient }): JSX.Element;
```

- [ ] **Step 1: Escribir las pruebas que fallan** (con `vi.mock("../components/MapView")` que pinta un div con los props serializados y un botón que dispara `onMapClick`)

```ts
// - clic en el mapa abre el formulario de ancla (etiqueta, hora de llegada, medio); al guardar aparece en la lista y como pin
// - cambiar "trayecto ideal" o "aguanto hasta", o editar anclas, vuelve a pedir getZones (con espera de 400 ms entre cambios)
// - zones.gold === null y zones.blue !== null: muestra "Tus lugares quedan lejos entre sí" y "Continuar" sigue habilitado
// - zones.gold === null y zones.blue === null: "Continuar" deshabilitado y texto que pide subir el máximo o quitar un ancla
// - sin anclas: "Continuar" deshabilitado
// - un ancla listada en zones.approximateAnchorIds muestra la etiqueta "aproximado"
// - el interruptor de zona azul pasa showBlue=false al mapa
// - getZones rechaza: muestra aviso con botón "Reintentar" y no borra las anclas
// - "Continuar" despacha go("ficha")
```

- [ ] **Step 2:** Correr `npm test -w web -- Lugares`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `Lugares` y `MapView`. `MapView` centra en CDMX (`[-99.1332, 19.4326]`, zoom 11), pinta dorada con `#F5B83D` y azul con `#3D7BF5` a 35% de opacidad, y avisa en una nota que las zonas son sin tráfico. Layout: mapa a la izquierda, panel lateral de 420px.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS. Abrir `npm run dev -w web` y comprobar a ojo que el mapa carga y las zonas del fixture se ven.
- [ ] **Step 5:** Commit `feat(web): pantalla Lugares`.

### Task 8: Ficha

**Files:**
- Create: `web/src/components/Chip3.tsx`, `web/src/screens/Ficha.tsx`
- Test: `web/src/screens/Ficha.test.tsx`

**Interfaces:**
- Consumes: `useStore`, `MissionClient.startMission`.
- Produces: `Chip3(props: { label: string; state: ChipState; onCycle: () => void })`, `Ficha(props: { client: MissionClient })`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
// - presupuesto, recámaras, baños y m² mínimos editan criteria; presupuesto vacío o 0 deshabilita "Lanzar misión"
// - cada chip cicla apagado -> me gustaría -> indispensable -> apagado y su estado se lee con aria-label
// - los 7 chips del spec aparecen: mascota chica, mascota grande, amueblado, estacionamiento, terraza o jardín, elevador o planta baja, sin aval
// - "Lanzar misión" llama startMission(anchors, criteria), despacha missionStarted(id) y go("mision")
// - startMission rechaza: muestra el error y se queda en Ficha
```

- [ ] **Step 2:** Correr `npm test -w web -- Ficha`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. El mapa sigue visible a la izquierda con anclas y zonas.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(web): pantalla Ficha`.

### Task 9: Misión

**Files:**
- Create: `web/src/components/AgentRow.tsx`, `web/src/screens/Mision.tsx`
- Test: `web/src/screens/Mision.test.tsx`

**Interfaces:**
- Consumes: `MissionClient.streamEvents`, acciones `missionEvent`, `setMissionStatus`, `missionReset`.
- Produces: `Mision(props: { client: MissionClient })`.

- [ ] **Step 1: Escribir las pruebas que fallan** (cliente falso que entrega eventos a mano)

```ts
// - muestra los 6 agentes visibles (Explorador, Lector, Verificador, Trayectos, Vecindario, Curador) con estado y contador según el último agent_status
// - cada card_ready agrega una carta mini a la lista y un pin al mapa
// - cada listing_discarded suma al contador de descartados; al abrirlos se ve título y razón
// - tocar un agente muestra sus notas (note de sus agent_status) en orden
// - "Pausar" llama stream.pause() y pone status "paused"; "Continuar" llama resume()
// - mission_done habilita "Ver cartas", que despacha go("cartas")
// - onError("connection_lost") o mission_error: aviso con "Reintentar"; las cartas ya recibidas siguen en pantalla;
//   "Reintentar" vuelve a abrir el stream con { replay: true } y no duplica cartas
// - "Repetir" despacha missionReset conservando el id y abre el stream con { replay: true }
// - al desmontar llama stream.close()
```

- [ ] **Step 2:** Correr `npm test -w web -- Mision`. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS. En `npm run dev`, recorrer Lugares, Ficha y Misión con el fixture de principio a fin.
- [ ] **Step 5:** Commit `feat(web): pantalla Misión`.

### Task 10: Cartas

**Files:**
- Create: `web/src/lib/format.ts`, `web/src/components/CardView.tsx`, `web/src/components/HandList.tsx`, `web/src/screens/Cartas.tsx`
- Test: `web/src/lib/format.test.ts`, `web/src/components/CardView.test.tsx`, `web/src/screens/Cartas.test.tsx`

**Interfaces:**
- Consumes: `blueComparison`, `worstAnchor`, `trafficCost`, `entryCost` de `shared`.
- Produces:

```ts
export function money(amount: number | undefined | null, lang: "es" | "en"): string;   // "$18,000" o "no dice" / "not stated"
export function minutes(n: number | undefined | null, lang: "es" | "en"): string;      // "39 min" o "no dice"
export function CardView(props: { card: Card; allCards: Card[]; anchors: Anchor[] }): JSX.Element;
export function HandList(props: { cards: Card[]; selectedId: string | null; onSelect: (id: string) => void }): JSX.Element;
export function Cartas(): JSX.Element;
```

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
expect(money(18000, "es")).toBe("$18,000");
expect(money(undefined, "es")).toBe("no dice");
expect(money(null, "en")).toBe("not stated");
// HandList: dos grupos con encabezado "Zona dorada" y "Zona azul", cada uno ordenado por match descendente;
//   las cartas en dismissed no aparecen
// CardView, pestañas Resumen / Dinero / Trayectos / Anuncio / Match:
// - Resumen de carta azul empieza con el texto de blue_tradeoff con los valores de blueComparison; si es null, no aparece
// - Resumen con zoneShifted: muestra "En el mapa se ve dorada; con tráfico queda en azul"
// - Resumen lista card.pending como "por confirmar"
// - Dinero: renta, mantenimiento, depósito, costo de entrada y precio por m²; sin depósito muestra "desde" y "estimado";
//   sin mantenimiento muestra "no dice"; ningún texto contiene "NaN" ni "undefined"
// - Trayectos, ancla en auto: minutos, "Sin tráfico serían N", nivel de tráfico y minutos que cuesta el tráfico
// - Trayectos, ancla en auto sin freeFlowMinutes: solo minutos, sin nivel
// - Trayectos, ancla en transporte: solo minutos; no existe el texto "tráfico" en esa fila
// - Anuncio: fuente, fecha, tipo de anunciante, citas de evidence y enlace "Ver anuncio original" con target _blank
// - Match: las cuatro partes con sus pesos (40, 25, 20, 15) y el total; dice qué mediana se usó (colonia o alcaldía) o que no hubo
// Cartas:
// - selecciona por defecto la carta dorada de mayor match
// - "Me gusta" y "Descartar" despachan like / dismiss; "Duelo" abre un selector de rival y despacha openDuel
// - interruptor del mapa entre "Barrio a pie" (anillos de 5 y 10 min y POIs filtrables por las 6 categorías) y "Trayectos" (todas las cartas numeradas)
// - cero cartas: muestra "No encontramos rentas que cumplan" con la lista de descartados y botón para volver a Ficha
// - "Ir al expediente" deshabilitado hasta que haya al menos una carta en liked
```

- [ ] **Step 2:** Correr `npm test -w web -- Cartas CardView format`. Esperado: FAIL.
- [ ] **Step 3:** Implementar siguiendo el layout de D4 del canvas: mano a la izquierda, carta al centro, mapa a la derecha.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(web): pantalla Cartas`.

### Task 11: Expediente

**Files:**
- Create: `web/src/lib/whatsapp.ts`, `web/src/lib/ics.ts`, `web/src/lib/visitRoute.ts`, `web/src/screens/Expediente.tsx`
- Test: `web/src/lib/whatsapp.test.ts`, `web/src/lib/ics.test.ts`, `web/src/lib/visitRoute.test.ts`, `web/src/screens/Expediente.test.tsx`

**Interfaces:**
- Produces:

```ts
export function whatsappUrl(phone: string, message: string): string;                       // https://wa.me/52XXXXXXXXXX?text=...
export function visitRoute(cards: Card[]): Card[];                                         // vecino más cercano, empezando por la de mayor match
export function buildIcs(visits: { title: string; address: string; start: Date; durationMin: number }[]): string;
export function Expediente(): JSX.Element;
```

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
expect(whatsappUrl("55 1234 5678", "Hola, ¿sigue disponible?")).toBe("https://wa.me/525512345678?text=Hola%2C%20%C2%BFsigue%20disponible%3F");
expect(whatsappUrl("+52 55 1234 5678", "a")).toBe("https://wa.me/525512345678?text=a");
// visitRoute: con 3 cartas, empieza por la de mayor match y sigue con la más cercana por haversineMeters; [] -> []
// buildIcs: empieza con "BEGIN:VCALENDAR", un VEVENT por visita con DTSTART en UTC, SUMMARY y LOCATION;
//   comas, punto y coma y saltos de línea escapados; líneas terminadas en \r\n
// Expediente:
// - una sección por carta en liked, con card.message en un textarea editable
// - con listing.phone: botón "Abrir en WhatsApp" con href de whatsappUrl; sin phone: no existe ese botón y hay "Copiar y abrir anuncio"
// - "Copiar y abrir anuncio" copia el mensaje al portapapeles y abre listing.url
// - en inglés: muestra la traducción debajo y la nota "El mensaje se envía en español"; el textarea sigue en español
// - "Qué revisar en la visita" lista card.questions; "Cuánto necesitas para entrar" usa card.entryCost con "estimado" cuando aplica
// - "Descargar ruta (.ics)" genera el archivo con visitas de 45 min cada hora desde las 10:00 del siguiente sábado
// - sin cartas en liked: texto que manda de regreso a Cartas
```

En el fixture los teléfonos no existen, así que estas pruebas arman sus propias cartas con un teléfono ficticio dentro del test.

- [ ] **Step 2:** Correr `npm test -w web -- Expediente whatsapp ics visitRoute`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. La traducción al inglés del mensaje viene en `card.messageEn` si la API la manda; agregar `messageEn?: string` a `Card` en `shared/src/types.ts` y al fixture. Si falta, no se muestra traducción.
- [ ] **Step 4:** Correr `npm test`. Esperado: PASS en los tres workspaces.
- [ ] **Step 5:** Commit `feat(web): pantalla Expediente`.

### Task 12: Despliegue del front y README

**Files:**
- Create: `README.md`, `web/.env.example`
- Modify: `web/package.json`

- [ ] **Step 1:** `web/.env.example` con `VITE_API_URL=` vacío y un comentario: vacío usa la misión grabada; con URL usa la API.
- [ ] **Step 2:** Agregar a `web/package.json` el script `"start": "vite preview --host 0.0.0.0 --port $PORT"`.
- [ ] **Step 3:** `README.md`: qué es Lease.me en tres líneas, cómo correrlo (`npm install`, `npm run dev -w web`, `npm test`), cómo se conecta la API (`VITE_API_URL`), el contrato con la API copiado de este plan, y la nota de que los fixtures son datos inventados.
- [ ] **Step 4:** Correr `npm ci && npm test && npm run build -w web`. Esperado: todo en verde.
- [ ] **Step 5:** Commit `docs: README y configuración de despliegue del front`. El servicio en Railway lo crea el equipo o se crea cuando él lo pida.

### Task 13 (al final, si alcanza el tiempo): Duelo

**Files:**
- Create: `shared/src/duel.ts`, `web/src/screens/Duelo.tsx`
- Test: `shared/test/duel.test.ts`, `web/src/screens/Duelo.test.tsx`

**Interfaces:**
- Produces:

```ts
export type CriterionId = "price" | "commute" | "traffic" | "nearby" | "m2" | "pending" | "no_aval" | "entry";
export interface DuelRow { id: CriterionId; a: number | null; b: number | null; winner: "a" | "b" | "tie"; weight: 1 | 2 }
export function duel(a: Card, b: Card, weights: Partial<Record<CriterionId, 1 | 2>>, avalFacts: { a: "yes" | "no" | "no_dice"; b: "yes" | "no" | "no_dice" }): { rows: DuelRow[]; score: [number, number]; winner: "a" | "b" | "tie" };
```

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
// - price, commute, entry, pending: gana el menor; nearby, m2: gana el mayor
// - traffic solo aparece si las dos cartas tienen un trayecto "to" en auto con freeFlowMinutes
// - no_aval: gana la que no pide aval; las dos lo piden, ninguna lo pide, o alguna "no_dice" -> tie
// - cada fila da 1 punto al ganador y 0.5 a cada una en empate; con weight 2 da 2, o 1 a cada una en empate
// - empate de puntos: gana la de mayor match; mismo match -> "tie"
// - ejemplo completo con dos cartas armadas a mano y score esperado [4.5, 2.5]
// Duelo.tsx: dos cartas lado a lado; tocar una fila alterna su peso entre 1 y 2 y el marcador cambia;
//   selector para cambiar de rival; "Cerrar" despacha closeDuel
```

- [ ] **Step 2:** Correr `npm test`. Esperado: FAIL en los archivos nuevos.
- [ ] **Step 3:** Implementar. `avalFacts` sale de `card.evidence` con `field === "no_aval"`. La frase del veredicto viene de la API (`Duel.verdict`); en modo fixture se arma con una plantilla de i18n.
- [ ] **Step 4:** Correr de nuevo. Esperado: PASS.
- [ ] **Step 5:** Commit `feat: duelo`.

---

## Fuera de este plan

- `api/`, agentes, portales, Google Routes, Mapbox, Overpass y Supabase: los hace el equipo de API.
- Panel de Deska "Mis depas": va después del duelo, en un plan aparte.
- Enlace para compartir, tipo de cambio Banxico y guía de aval en inglés: dependen de la API; se agregan al conectar.
- Video y descripción de entrega.
