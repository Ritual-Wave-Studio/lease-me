# Lease.me

Lease.me te ayuda a encontrar depa en renta en la Ciudad de México a partir de los lugares a los que vas seguido.
Marcas tus lugares en el mapa, dices qué buscas y un equipo de agentes lee anuncios de varios portales, los verifica y te los entrega como cartas con trayectos reales, costos y lo que falta confirmar.
Al final te deja un mensaje listo por cada depa que te gustó. Tú lo envías: la app no manda nada sola.

Proyecto del Deskathon 2026.

## Qué hay en este repo

| Carpeta | Qué es |
|---|---|
| `web/` | El front: React, TypeScript y Vite. Cinco pantallas: Lugares, Ficha, Misión, Cartas y Expediente. |
| `shared/` | Tipos del contrato entre front y API, y las reglas puras (match, tráfico, mediana, zonas, costo de entrada). Lo usan los dos lados. |
| `fixtures/` | Una misión grabada con datos inventados, para que el front funcione sin API. |
| `api/` | La API (Node, TypeScript, Fastify). Todavía no existe; va aquí. |
| `docs/` | Spec y plan de implementación. |

## Cómo correrlo

Hace falta Node 22 o más reciente.

```bash
npm install
npm run dev -w web     # abre http://localhost:5173
npm test               # pruebas de shared, fixtures y web
npm run build -w web   # compila el front a web/dist
```

Sin configurar nada, el front reproduce la misión grabada de `fixtures/mission-demo.json`. Para verla completa, agrega dos lugares en el mapa, continúa a la Ficha y lanza la misión.

## Variables de entorno del front

Van en `web/.env.local` (hay un ejemplo en `web/.env.example`).

| Variable | Para qué |
|---|---|
| `VITE_API_URL` | Vacía: usa la misión grabada. Con una URL: habla con la API. |
| `VITE_MAP_STYLE` | Opcional. URL de un estilo de MapLibre. Con `blank` usa un fondo liso que no necesita red. Por omisión usa el estilo Positron de OpenFreeMap. |

Ninguna llave de API vive en el navegador. Las de Firecrawl, Google Routes, Mapbox y Anthropic son de la API.

## Despliegue del front

`npm run build -w web` y luego `npm run start -w web`, que sirve `web/dist` en el puerto de `$PORT` (así lo espera Railway).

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


`Card` puede traer `messageEn`, la traducción del mensaje al inglés. Es opcional: si falta, el front no muestra traducción. El mensaje siempre se envía en español.

El front tolera que se corte el SSE: avisa, conserva lo que ya llegó y al reintentar pide `/replay`. Los eventos se identifican por `seq`, así que repetirlos no duplica cartas.

## Sobre los datos de ejemplo

Todo lo que hay en `fixtures/` es inventado: títulos, precios, colonias aproximadas y enlaces a `example.com`. No hay teléfonos, nombres de anunciantes ni fotos de anuncios reales, y una prueba (`fixtures/test/anonymized.test.ts`) lo vigila. Si cambias la misión grabada, edita `fixtures/scripts/build-demo.ts` y corre `npm run build -w fixtures`.
