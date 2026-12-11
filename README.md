# Lease.me

Lease.me te ayuda a encontrar depa en renta en la Ciudad de México a partir de los lugares a los que vas seguido.
Marcas tus lugares en el mapa, dices qué buscas y un equipo de agentes lee anuncios de varios portales, los verifica y te los entrega como cartas con trayectos reales, costos y lo que falta confirmar.
Al final te deja un mensaje listo por cada depa que te gustó. Tú lo envías: la app no manda nada sola.

Proyecto del Deskathon 2026.

## Pruébalo

- App: https://web-production-47526042.up.railway.app
- API: https://api-production-4184440d.up.railway.app

Si la app pide iniciar sesión, los jueces tienen una cuenta propia; sus datos se entregan aparte y no están en este repo.

Recorrido sugerido:

1. **Lugares.** Busca por nombre los lugares a los que vas seguido (la oficina, la escuela) y ajusta cuánto aguantas de trayecto. El mapa dibuja la zona dorada (cerca) y la zona azul (más lejos y más barata) con el tráfico de hora pico.
2. **Ficha.** Presupuesto, recámaras y lo que te gustaría o es indispensable.
3. **Misión.** Los agentes leen anuncios de varios portales, los ubican y descartan repetidos o sospechosos. Se ve en vivo.
4. **Cartas.** Filtra por zona dorada o azul. Cada carta trae trayecto con y sin tráfico, costo de entrada, lugares cerca (súper, farmacia, hospital, escuela, gimnasio, transporte y más), seguridad de la colonia y lo que el anuncio no dice.
5. **Duelo.** Pon dos cartas frente a frente.
6. **Expediente.** El mensaje listo para cada depa que te gustó, con las preguntas pendientes. Lo envías tú.

Las misiones viven en memoria: un redespliegue las borra.

## Úsalo dentro de Deska

Leaseme vive en Deska como dos community panels, porque Deska no deja que un panel con acciones para agentes use red ni muestre otras páginas:

- **Leaseme** (`deska/app/`): la app completa dentro de un panel. Lugares, mapa, misión, cartas, duelo y expediente.
- **Mis depas** (`deska/panel/`): el tablero de candidatos. Otros agentes en Deska usan sus acciones: `add_candidate`, `mark_candidate`, `add_visit` y `read_shortlist`.

Para instalarlos, en Deska abre Marketplace › *Yours* › *My panels* › *Create a panel* › *Load a folder* y elige `deska/app/`. Repite con `deska/panel/`. Los detalles están en `deska/README.md`.

## Qué hay en este repo

| Carpeta | Qué es |
|---|---|
| `web/` | El front: React, TypeScript y Vite. Pantallas: Lugares, Ficha, Misión, Cartas (con el Duelo) y Expediente. |
| `shared/` | Tipos del contrato entre front y API, y las reglas puras (match, tráfico, mediana, zonas, costo de entrada). Lo usan los dos lados. |
| `fixtures/` | Una misión grabada con datos inventados, para que el front funcione sin API. |
| `api/` | La API (Node, TypeScript, Fastify): zonas, misiones, eventos en vivo y repetición. Dentro, `api/agents/` (los agentes que leen portales) y `api/mcp/` (conector MCP para usar Leaseme desde un asistente). |
| `deska/` | Los dos paneles de Deska: `app/` (Leaseme completo) y `panel/` (Mis depas, con acciones para agentes), y el script que lleva las cartas de una misión a Mis depas. Ver `deska/README.md`. |
| `docs/` | Spec y plan de implementación. |

## Cómo correrlo

Hace falta Node 22 o más reciente.

```bash
npm install
npm run dev -w web     # abre http://localhost:5173
npm test               # pruebas de shared, fixtures, web y api
npm run dev -w api     # levanta la API en http://localhost:3000
npm run build -w web   # compila el front a web/dist
```

Sin configurar nada, el front reproduce la misión grabada de `fixtures/mission-demo.json`. Para verla completa, agrega dos lugares en el mapa, continúa a la Ficha y lanza la misión.

## La API

Para que el front use la API en vez de la misión grabada, levántala y pon `VITE_API_URL=http://localhost:3000` en `web/.env.local`.

Cada dependencia externa entra por un puerto (`api/src/ports.ts`) y cae a un adaptador sin llaves cuando falta la suya:

| Puerto | Adaptador de hoy | Lo que sigue |
|---|---|---|
| Anuncios | Catálogo de muestra: anuncios inventados de 27 colonias, siempre los mismos. Con `JACOBS_MCP_URL` y `JACOBS_MCP_TOKEN`, los agentes de `api/agents` (Explorador, Lector y Verificador) leen portales reales con el investigador. | Los anuncios reales se ubican por su dirección (Nominatim, sin llave); si no traen dirección, cerca del centro de su colonia. Si al listado le falta precio, m², recámaras o baños, se lee la página del anuncio antes de descartarlo. |
| Trayectos | Con `MAPBOX_TOKEN`, Mapbox Directions: en auto, con tráfico de un martes típico (`driving-traffic`) contra sin tráfico (`driving`); a pie y en bici, sus perfiles. Transporte público y cualquier fallo caen a la estimación por distancia. Sin token, todo es estimado. | |
| Zonas | Con `MAPBOX_TOKEN`, isócronas de Mapbox (hasta 60 min; en auto con tráfico a la hora de salida). Transporte público y fallos usan el círculo y se marcan aproximados. Sin token, círculos. | |
| Lugares cercanos | Archivo incluido `api/data/lugares-cdmx.json`: unos 33 mil lugares de la CDMX de [Overture Maps](https://overturemaps.org) (places, CDLA-Permissive-2.0), generado con `api/data/scripts/lugares.py`. No cuesta por consulta. Con `MAPBOX_TOKEN`, el transporte se pide a Mapbox (una consulta por depa), porque en el archivo hay pocas estaciones. | |
| Seguridad | Archivo incluido `api/data/seguridad-colonias.json`: carpetas de investigación de la Fiscalía de la CDMX ([datos abiertos](https://datos.cdmx.gob.mx/dataset/carpetas-de-investigacion-fgj-de-la-ciudad-de-mexico)) de 2024, ya agregadas por colonia en [jjsantos01/delitos-colonias](https://github.com/jjsantos01/delitos-colonias), con población del IECM 2022. Cuenta solo delitos violentos contra personas (robos con violencia sin contar negocios, homicidios, lesiones intencionales, violación, abuso sexual y secuestro), por cada 10 mil habitantes. Baja es la mitad más tranquila de la ciudad y alta el 10 % más violento. En la ficha, "Evitar colonias muy violentas" (apagada por omisión) hace que la misión no busque en las de incidencia alta. | |
| Misiones | En memoria: se pierden al reiniciar. | Postgres. |

El match, las zonas, la mediana y el costo de entrada se calculan con las reglas de `shared/`, las mismas que usa el front.

Variables de entorno de la API:

| Variable | Para qué |
|---|---|
| `PORT`, `HOST` | Dónde escucha. Por omisión `0.0.0.0:3000`. |
| `CORS_ORIGIN` | Orígenes del front permitidos, separados por coma. Vacía: cualquiera. |
| `MISSION_STEP_MS` | Pausa entre eventos de la misión, para poder seguirla en pantalla. Por omisión 250. |
| `SAFETY` | Con `none` las cartas salen sin seguridad. |
| `JACOBS_MCP_URL`, `JACOBS_MCP_TOKEN` | Con las dos, los anuncios salen del investigador y no del catálogo de muestra. Se buscan hasta 10 colonias por misión, mitad en la zona dorada y mitad en la azul, de las colonias pobladas de toda la CDMX (las de más rentas primero). Se descartan los anuncios que dicen ser de otro estado. Lamudi y Trovit solo se consultan si los otros portales traen menos de 10 anuncios, y la página de un anuncio se lee solo si quedó dentro de tu tiempo máximo. |
| `GEOCODER` | Con `none` no ubica por dirección: todo anuncio real queda cerca del centro de su colonia. |
| `LISTINGS_FACEBOOK` | Con `1` suma Facebook Marketplace como quinta fuente. |
| `LISTINGS_CACHE_DAYS` | Días que se reutiliza una búsqueda de colonia y portal, o la lectura de un anuncio, para cualquier usuario. Por omisión 4; `0` lo apaga. Las lecturas de anuncio duran `LISTINGS_READ_DAYS` (21 por omisión). Sin `SUPABASE_SERVICE_KEY` vive en memoria y un redespliegue lo vacía. |
| `DETAILS` | Con el investigador, la página de cada anuncio se lee al abrir su carta (`POST /missions/:id/cards/:cardId/detail`). Con `mission` se lee durante la misión, como antes. |
| `POIS` | Por omisión, lugares cercanos del archivo `api/data/lugares-cdmx.json` (Overture Maps, sin costo por consulta) y, con `MAPBOX_TOKEN`, Mapbox solo para transporte. `mapbox` pide todo a Mapbox; `none` los apaga. |
| `MISSIONS_PER_USER_DAY` / `MISSIONS_PER_DAY` | Topes diarios de búsquedas: 5 por usuario y 50 en total por omisión. Con `0` en ambas, sin topes. |
| `SUPABASE_SERVICE_KEY` | Llave de servidor de Supabase (secreta, solo en Railway). Con ella y `SUPABASE_URL`, el caché vive en la tabla `leaseme_cache` (`api/supabase/leaseme_cache.sql`) y sobrevive a los despliegues; sin ella, en memoria. También guarda cada anuncio encontrado en `leaseme_listings` (`api/supabase/leaseme_listings.sql`, sin teléfono ni quien publica): una colonia donde se vieron 5 o más anuncios en 30 días y ninguno entra en el presupuesto no se vuelve a buscar. El duelo lee la ficha completa de las dos cartas. Cada misión vuelve a buscar hasta 5 colonias doradas guardadas hace más de 24 h (las 5 primeras) o 48 h (las demás) y marca como "Nuevo" lo que no estaba; las azules no se refrescan. Se piden 30 anuncios por portal. Un trabajo diario (`api/supabase/leaseme_cache_cleanup.sql`, pg_cron) borra la caché vencida. |
| (misión) | Con el caché, la misión trae primero todo lo guardado de tus zonas (hasta 50 cartas por zona, sin costo) y solo busca hasta 10 colonias nuevas si lo guardado da menos de 20 cartas. "Buscar otras" (`criteria.more` y `criteria.excludeListingIds`) busca colonias nuevas y no repite lo ya visto. "Ya se rentó" (`POST /listings/:id/rented`) quita el anuncio para todos. La página completa del anuncio se lee solo con "Ver anuncio completo" o al dar Me gusta. |
| `MISSION_TIMEOUT_MS` | Plazo de la misión. Por omisión 120000 con la muestra y 480000 con el investigador. |
| `LEASEME_MCP_TOKENS` | Tokens del conector MCP, separados por coma. Con al menos uno se monta `/mcp` (ver `api/mcp/README.md`); sin ninguno la ruta no existe. |
| `LEASEME_TOPE_DIARIO_USD` | Tope de gasto diario del conector MCP: cada misión lanzada desde ahí aparta 0.50 USD. Por omisión 25. Se cuenta en memoria y en hora de CDMX. |
| `MAPBOX_TOKEN` | Token de Mapbox para trayectos, isócronas y lugares cercanos. Puede ser uno secreto (`sk.`): se queda en el servidor. |
| `SUPABASE_URL`, `SUPABASE_KEY` | Con las dos, lanzar una misión (`POST /missions`) pide una sesión de Supabase Auth (`Authorization: Bearer`). La llave es la publicable. Leer misiones y sus eventos no la pide: los ids no se adivinan. |

En Railway: `npm run start -w api`.

## Variables de entorno del front

Van en `web/.env.local` (hay un ejemplo en `web/.env.example`).

| Variable | Para qué |
|---|---|
| `VITE_API_URL` | Vacía: usa la misión grabada. Con una URL: habla con la API. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` | Con las dos, la app pide iniciar sesión con correo y contraseña (Supabase Auth) y manda el token al lanzar misiones. Sin ellas, la app queda abierta. |
| `VITE_MAPBOX_TOKEN` | Token público de Mapbox (`pk.`). Con él el mapa es de Mapbox, como piden sus términos para mostrar sus isócronas. Un token `sk.` se ignora. Sin él, MapLibre con OpenFreeMap. |
| `VITE_MAP_STYLE` | Opcional. URL de un estilo (de Mapbox si hay token, de MapLibre si no). Con `blank` usa un fondo liso que no necesita red. |

En el navegador solo van llaves públicas (Supabase publicable y Mapbox `pk.`). Las de Firecrawl, el investigador y Mapbox `sk.` son de la API.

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
