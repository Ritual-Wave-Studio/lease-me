# Lease.me — Spec de producto (Deskathon 2026)

> Versión 0.4 · 10-dic-2026 · Entrega: **sábado 12-dic, 12:00 p.m. (hora de México)**
> Diseño de referencia: página "D · Baraja en escritorio" del canvas
> https://claude.ai/artifact/Q3rMFk87Cvc2JrEGPrBq8j
>
> Los números que aparecen en el diseño (precios, minutos, conteos) son de ejemplo.
> Se aprobó el spec el 10-dic con los ajustes de esta versión. Solo faltan el nombre del repo y las llaves de API (sección 12).

## Cambios contra la v0.3

Se aprobó la v0.3 el 10-dic con cinco ajustes:

1. La mediana se calcula con todos los anuncios leídos de la colonia (o alcaldía), ya sin duplicados entre portales y antes de filtrar por presupuesto (sección 6.1).
2. El precio que se compara contra el presupuesto es renta más mantenimiento, cuando el anuncio lo dice (sección 6.1).
3. Niveles de tráfico: ligero < 1.25, moderado < 1.5, pesado < 2.0, muy pesado ≥ 2.0 (sección 6.3).
4. Los minutos a pie de "vida cerca" salen de la distancia en línea recta a 80 m por minuto; 10 min son unos 800 m (sección 6.1).
5. En el duelo, "requisitos" se separa en dos criterios: "pendientes" y "sin aval" (sección 6.5).

También quedó aprobado: Pincali como portal 4 y Trovit de reserva (sección 7.1), los valores de 30 y 45 min, las fórmulas de la sección 6 con estos ajustes y Postgres en Supabase (sección 10.1).

Lo que ya venía de antes: estilo "baraja" en escritorio, zona azul, chips de 3 estados, misión con repetición desde caché, "no dice" como preguntas del mensaje, WhatsApp solo si hay teléfono, un solo repo, varios portales, tráfico solo en auto, salida calculada hacia atrás en Google Routes, fixtures anonimizados, Railway, back en Node con TypeScript, duelo y panel "Mis depas" al final. Fuera del alcance: nota de voz, dibujo de zonas, PDF, logros, modo venta, GDL.

## 1. En una frase

Pones en un mapa los lugares de tu vida, dices qué necesitas y un equipo de agentes sale a buscar. Te regresa las mejores rentas ya verificadas, con trayecto real en hora pico, lo que hay alrededor y el mensaje listo para contactar.

**No es un chat, es un encargo.** Lo pides una vez, ves a los agentes trabajar y recibes un resultado terminado.

## 2. Usuarios

| Perfil | Lo que necesita | Detalle clave |
|---|---|---|
| Mexicano que se muda | Cerca de su vida diaria, dentro de presupuesto | Trayecto real, mascotas, estacionamiento |
| Extranjero que llega a CDMX | Zona caminable, entender el proceso | Interfaz en inglés, explicación de aval, depósito y póliza |

## 3. Rúbrica y cómo se cubre

| Criterio | Pts | Cómo lo gana Lease.me |
|---|---|---|
| Resultado de punta a punta | 30 | De pines en el mapa a un shortlist verificado con mensajes y ruta de visitas |
| Los agentes hacen el trabajo | 25 | 6 agentes visibles que buscan, leen, verifican, miden y ordenan |
| Para el consumidor | 20 | Sin texto obligatorio: mapa, ficha y cartas. Español e inglés |
| Originalidad | 15 | Cartas con stats, duelo, antifraude, hora pico contra sin tráfico, zona azul |
| Video y descripción | 10 | Mapa, misión, cartas, duelo, expediente |
| Extra Deska | +10 | Panel "Mis depas" (sección 9) |

## 4. Experiencia

Cinco pasos con barra superior fija: 1 Lugares, 2 Ficha, 3 Misión, 4 Cartas, 5 Expediente. El duelo se abre desde Cartas.

### 4.1 Lugares

- Mapa de CDMX. El usuario suelta anclas (trabajo, gym, pareja…) con hora de llegada y medio de transporte.
- Dos controles: **trayecto ideal** (por defecto 30 min) y **aguanto hasta** (por defecto 45 min).
- **Zona dorada**: donde todas las anclas quedan dentro del trayecto ideal.
- **Zona azul**: el anillo entre el ideal y el máximo. No es la ideal, pero suele ser más barata. Se puede apagar.
- Tarjeta comparativa: renta mediana de los anuncios en cada zona.
- El mapa pinta las zonas sin tráfico, como guía, y lo dice. La zona real de cada carta se decide con el tiempo medido (sección 6.2).

### 4.2 Ficha

- Presupuesto, recámaras, baños, m² mínimos.
- Chips con 3 estados: apagado, **me gustaría** (suma al match), **indispensable** (si no cumple o no dice, ver 6.1). Chips: mascota chica, mascota grande, amueblado, estacionamiento, terraza o jardín, elevador o planta baja, sin aval.
- Botón "Lanzar misión".

### 4.3 Misión

- Seis agentes con estado y contador: Explorador, Lector, Verificador, Trayectos, Vecindario, Curador.
- Las cartas van apareciendo conforme pasan la verificación. Los descartados se pueden abrir para ver la razón.
- Se puede tocar cada agente para ver qué hizo y con qué fuente.
- Pausar y repetir. La repetición lee los eventos guardados de la misión (sirve para el video y para no gastar APIs).

### 4.4 Cartas

- Mano ordenada por match, separada en zona dorada y zona azul.
- Carta con pestañas:
  - **Resumen**: trayecto en hora pico, precio contra la mediana de su colonia, mascotas, requisitos, lo que el anuncio no dice. En cartas azules, primero "ahorras $X al mes a cambio de Y min más por viaje" contra la mejor carta dorada.
  - **Dinero**: renta, mantenimiento, depósito, costo de entrada, precio por m².
  - **Trayectos**: ida y regreso a cada ancla y horas a la semana. Si el medio es auto: tiempo en hora pico, cuánto sería sin tráfico, nivel de tráfico de la ruta y una alternativa sin auto. En transporte público, bici o a pie se muestra solo el tiempo.
  - **Anuncio**: fuente, fecha, quién publica, citas textuales.
  - **Match**: desglose del puntaje.
- Mapa con dos vistas: **Barrio a pie** (anillos de 5 y 10 min, lugares por categoría: súper y tiendas, transporte, parques, salud, para tu perro, cafés y comida) y **Trayectos** (ruta a cada ancla y todas las cartas numeradas).
- Acciones: me gusta, descartar, duelo.

### 4.5 Duelo

- Dos cartas lado a lado, criterio por criterio: precio, trayecto, lo que cuesta el tráfico (solo si el medio es auto), vida cerca, m², pendientes, sin aval, costo de entrada.
- Tocar un criterio lo hace valer doble. El marcador y el veredicto se recalculan.
- El veredicto sale de una función determinista; el LLM solo redacta la frase.

### 4.6 Expediente

- Las cartas que te gustaron, con un mensaje listo por cada una, en español, que pregunta lo que el anuncio no dice.
- **Abrir en WhatsApp** (`wa.me`) solo si el anuncio trae teléfono. Si no, **copiar y abrir anuncio**.
- Ruta de visitas ordenada para un día, exportable a `.ics`.
- Qué revisar en la visita (armado con los "no dice") y cuánto necesitas para entrar.
- Enlace para compartir con roomie o pareja (solo lectura).
- En inglés: se muestra la traducción del mensaje, pero se envía en español. Guía breve de aval, póliza, depósito y mantenimiento, con fuentes; no es asesoría legal.

## 5. Agentes

El orquestador corre el Explorador y luego, por propiedad: Lector → Verificador → (Trayectos ∥ Vecindario) → Curador. Cada agente publica eventos de progreso que el front pinta en la Misión.

| Agente | Hace | Herramientas | Sale |
|---|---|---|---|
| Orquestador | Convierte anclas + ficha en plan: colonias de zona dorada y azul, consultas | LLM | Plan de búsqueda |
| Explorador | Busca anuncios en los portales de la sección 7.1 | Firecrawl | Anuncios crudos |
| Lector | Normaliza cada anuncio y cita el texto que respalda cada atributo | LLM con salida estructurada | Propiedad + evidencia |
| Verificador | Precio muy abajo de la mediana, frases de riesgo, duplicados dentro de un portal y entre portales | Reglas + LLM | ok / sospechoso / duplicado, con razón |
| Trayectos | Minutos a cada ancla a su hora de llegada y de regreso; con y sin tráfico si es auto | Google Routes API | Trayectos por ancla |
| Vecindario | Lugares cercanos y minutos a pie | OpenStreetMap (Overpass) | POIs por categoría |
| Curador | Match, orden, explicación, duelo, mensajes, ruta de visitas | Función determinista + LLM para redactar | Cartas + expediente |

**Regla de oro:** todo dato mostrado tiene fuente (enlace, cita o API). Si no se sabe, se muestra "no dice" y se agrega como pregunta al mensaje. Nunca se inventa.

## 6. Reglas de cálculo

Todas viven en `shared/` como funciones puras y se construyen con pruebas primero. Fórmulas aprobadas el 10-dic.

### 6.1 Match

`match = redondear(40·trayecto + 25·precio + 20·vida cerca + 15·deseables)`. Cada parte va de 0 a 1.

- **Trayecto**: `t` = minutos a la peor ancla (la de mayor tiempo, sección 6.3). Vale 1 si `t ≤ ideal`; 0 si `t ≥ máximo`; entre ambos, `(máximo − t) / (máximo − ideal)`. Con 30 y 45: 30 min vale 1, 37.5 vale 0.5, 45 vale 0.
- **Precio**: promedio de dos mitades.
  - El precio que se compara es `renta + mantenimiento` cuando el anuncio dice el mantenimiento; si no lo dice, solo la renta, y el mantenimiento va como pregunta al mensaje.
  - Contra el presupuesto: 1 si `precio ≤ 0.85·presupuesto`; 0 si `precio = presupuesto`; lineal entre ambos. Arriba del presupuesto la carta no entra.
  - Contra la mediana: `d = precio / mediana − 1`. Vale 1 si `d ≤ −0.20`; 0 si `d ≥ +0.20`; lineal entre ambos (en la mediana vale 0.5).
  - La mediana se calcula con todos los anuncios leídos de la colonia en la misión, ya sin duplicados entre portales y antes de filtrar por presupuesto. Se usa la de la colonia si tiene 5 anuncios o más; si no, la de la alcaldía, calculada igual. Si tampoco hay 5 en la alcaldía, la mitad de mediana se omite y precio vale solo la mitad de presupuesto. La carta dice cuál se usó.
- **Vida cerca**: categorías con al menos un lugar a 10 min a pie, entre 10 (súper y tiendas, centros comerciales, transporte, parques, farmacias, hospitales y clínicas, escuelas, gimnasios, mascotas, y cafés y comida). Todas cuentan igual. Los minutos a pie son la distancia en línea recta entre 80 m por minuto, así que 10 min son unos 800 m.
- **Deseables**: chips "me gustaría" que el anuncio cumple, entre los marcados. Si no hay ninguno marcado, vale 1. Un "me gustaría" que el anuncio no dice cuenta como no cumplido.
- **Indispensables**: si el anuncio dice que no cumple, la carta queda fuera. Si no dice, la carta se queda, marcada "por confirmar", y la pregunta va al mensaje.
- El LLM explica el número; no lo decide.

### 6.2 Zonas

Entradas: las anclas (cada una con hora de llegada y medio), el **trayecto ideal** (30 min por defecto) y el **máximo** (45 min por defecto). Los dos valores son únicos para todas las anclas, el máximo siempre es mayor que el ideal y su tope es 60 min.

**En el mapa (guía, sin tráfico):**

- Por cada ancla se piden dos isócronas con su medio: una al ideal y otra al máximo.
- Zona dorada del mapa = intersección de las isócronas al ideal de todas las anclas.
- Zona azul del mapa = intersección de las isócronas al máximo, menos la dorada.
- Con una sola ancla, las zonas son sus dos isócronas.
- Si la intersección dorada queda vacía, se avisa ("tus lugares quedan lejos entre sí") y se busca solo en la azul. Si la azul también queda vacía, no se puede lanzar la misión y se pide subir el máximo o quitar un ancla.
- El servicio de isócronas no cubre transporte público. Para un ancla en transporte se dibuja un círculo aproximado (12 km/h en línea recta) y se etiqueta como aproximado.

**Dónde se busca:** en las colonias que tocan la zona dorada o la azul del mapa. Como el mapa no cuenta el tráfico, esa área siempre es igual o más grande que la real, así que no se pierden candidatos.

**Zona de cada carta (la que cuenta):** con `t` = minutos medidos a la peor ancla:

- `t ≤ ideal`: dorada.
- `ideal < t ≤ máximo`: azul.
- `t > máximo`: fuera. Se descarta con la razón "queda a X min de tu ancla Y" y se puede ver en los descartados.

Si la carta está dentro de la zona dorada del mapa pero su tiempo medido la deja en azul, la carta lo avisa: "en el mapa se ve dorada; con tráfico queda en azul".

**Comparación de una carta azul:** contra la carta dorada de mayor match: ahorro al mes (diferencia de renta) y minutos extra por viaje. Si no hay cartas doradas, no se muestra.

### 6.3 Trayectos y tráfico

- Se mide un trayecto de ida por ancla, para llegar a su hora de llegada, y uno de regreso, saliendo a las 18:30 por defecto. Se usa el siguiente martes, miércoles o jueves como fecha.
- Para match y zonas, el tiempo de cada ancla es el de ida.
- **Auto**: Google Routes devuelve en una sola consulta `duration` (con tráfico) y `staticDuration` (sin tráfico). Se guardan como `minutes` y `freeFlowMinutes`.
  - Google Routes ignora la hora de llegada cuando el medio no es transporte público (confirmado en su referencia de `computeRoutes`). Por eso la salida se calcula hacia atrás: primera consulta saliendo a `llegada − máximo`; si el resultado difiere en más de 10 min de ese supuesto, segunda consulta saliendo a `llegada − resultado`. Máximo dos consultas por ida.
  - Costo del tráfico = `minutes − freeFlowMinutes`. Nivel según `minutes / freeFlowMinutes`: ligero < 1.25, moderado < 1.5, pesado < 2.0, muy pesado ≥ 2.0.
- **Transporte público**: Google Routes sí acepta hora de llegada. Se guarda solo `minutes`.
- **Bici y a pie**: una consulta, solo `minutes`.
- Fuera del auto no hay `freeFlowMinutes` ni nivel de tráfico, y la interfaz no los muestra.

### 6.4 Costo de entrada

Primer mes + depósito. Si el anuncio no dice el depósito, se estima un mes y se etiqueta "desde" y "estimado".

### 6.5 Duelo

- Criterios: precio (gana el menor), trayecto (menor), costo del tráfico (menor; solo si las dos cartas tienen ancla en auto), vida cerca (más categorías), m² (mayor), pendientes (gana la que tiene menos indispensables por confirmar), sin aval (gana la que no pide aval; si ninguna o las dos lo piden, o alguna no lo dice, empate), costo de entrada (menor).
- En cada criterio la carta mejor gana 1 punto; si empatan, 0.5 cada una. Un criterio tocado por el usuario vale 2 (1 cada una si empatan).
- Gana quien sume más. Si el total empata, gana la de mayor match; si sigue el empate, se declara empate.
- El veredicto es determinista; el LLM solo redacta la frase.

## 7. Fuentes de datos

| Dato | Fuente | Respaldo | Nota |
|---|---|---|---|
| Anuncios | Ver 7.1 | | Volumen bajo, caché, siempre enlazar al original |
| Trayectos | Google Routes API (`computeRoutes`) | Mapbox Directions | Por validar: llave, cuota y precio de las consultas con tráfico |
| Isócronas | Mapbox Isochrone | OpenRouteService | Sin tráfico; no cubre transporte público |
| Lugares | OpenStreetMap / Overpass | Google Places | |
| Tipo de cambio | Banxico FIX | | Solo interfaz en inglés |

### 7.1 Portales de anuncios

Investigado el 10-dic con Einstein y con una lectura de prueba de la página de listados de cada portal con Firecrawl (una sola página, sin trucos para saltar bloqueos).

| Portal | ¿Se lee con Firecrawl? | Qué trae el listado | Decisión |
|---|---|---|---|
| Inmuebles24 | Sí (probado antes: unos 30 anuncios por página) | Precio, m², recámaras, estacionamiento, colonia, descripción | Portal 1 |
| Lamudi | Sí en la prueba | Precio, m², recámaras, baños, estacionamientos, colonia y alcaldía, descripción, anunciante | Portal 2 |
| Vivanuncios | Sí en la prueba | Precio, m², recámaras, estacionamiento, colonia, descripción. El título reporta unas 18,600 propiedades en renta en CDMX (todos los tipos) | Portal 3 |
| Propiedades.com | No: devolvió una verificación de "no soy un robot" | Según Einstein, unos 8,500 departamentos en renta en CDMX | Fuera |
| Mercado Libre Inmuebles | No: pide iniciar sesión | Según Einstein, unos 4,600 departamentos en renta en CDMX | Fuera |
| Pincali (portal público de EasyBroker) | Sí en la prueba, sin verificación ni inicio de sesión. La dirección de easybroker.com redirige a pincali.com | Precio, operación, tipo, recámaras, baños, m², calle, colonia y alcaldía, título. El estacionamiento no viene en la tarjeta. El título reporta unos 5,566 departamentos en renta en CDMX | Portal 4 |
| Trovit | Sí en la prueba, sin verificación ni inicio de sesión | Precio, alcaldía, recámaras, baños, m², etiquetas (estacionamiento, mascotas, amueblado), antigüedad del anuncio, anunciante, fragmento de descripción. El título reporta unos 3,232 departamentos en renta en CDMX | Reserva: es agregador y repite anuncios de otros portales. Solo se usa si los otros cuatro traen pocos anuncios |
| Facebook Marketplace y grupos | No evaluado: requiere sesión | Sin datos estructurados | Fuera |

- No se intenta saltar verificaciones ni inicios de sesión. Portal que bloquea, portal que no se usa.
- Trovit y EasyBroker se probaron después (10-dic, una página de listados cada uno).
  - Trovit es un agregador del mismo grupo que Lamudi (Lifull Connect). El primer anuncio de la prueba era el mismo que en Lamudi, los enlaces pasan por una redirección de Trovit hacia el portal de origen y se coló una oficina entre los departamentos. Si se usa, sirve para descubrir anuncios y hay que quitar duplicados contra los otros portales y filtrar por tipo.
  - La API de EasyBroker no sirve para buscar en el mercado: solo da acceso a las propiedades de la cuenta propia, pide una cuenta de paga con llave y su ambiente de pruebas trae datos ficticios. Lo que sí se puede leer es Pincali, su portal público.
- Homie, Segundamano, Mitula y Metros Cúbicos: Einstein no encontró información y no se probaron.
- Sin verificar: términos de uso y `robots.txt` de los portales elegidos (incluidos Pincali y Trovit), y si existe API o feed oficial. Hay que revisarlos antes de publicar. Mientras tanto: volumen bajo, caché, enlace al anuncio original y sin republicar fotos.
- Vivanuncios e Inmuebles24 comparten muchos anuncios, así que el Verificador deduplica entre portales (misma colonia, precio y m², y descripción muy parecida).
- Cada portal tiene su propio parser de listado, con fixtures y pruebas. Las coordenadas no vienen en el listado: se obtienen geocodificando colonia y calle.
- Expediente de la investigación: sesión de Einstein `45ae0c97-5d7f-4bff-9c86-6e0cde634a4e`.

## 8. Alcance

### Orden de construcción

Primero el producto básico, de punta a punta:

1. Reglas en `shared/` (match, zonas, tráfico, costo de entrada) con pruebas.
2. Misión con fixtures: Lector, Verificador, Curador y eventos por SSE, con repetición desde caché.
3. Lugares con anclas, zona dorada y zona azul (CDMX).
4. Ficha con chips de 3 estados.
5. Cartas con pestañas, tráfico, lugares cercanos y match.
6. Expediente: mensajes, `.ics`, qué revisar, costo de entrada.
7. APIs reales: Firecrawl, Google Routes, Mapbox, Overpass.
8. Toggle ES/EN.
9. Despliegue en Railway, README y repo público.

Al final, si alcanza el tiempo:

10. Duelo.
11. Panel de Deska "Mis depas".

El video de 2 min se graba con lo que esté terminado.

### Si sobra tiempo

Fotos repetidas por hash, incidencia reportada por colonia, enlace para compartir, guardia nocturna.

### Fuera a propósito

- Nota de voz, dibujo de zonas, PDF, logros, modo venta, GDL.
- No reserva, no cobra, no firma. **No manda mensajes solo.**
- No da asesoría legal. No es un chat.

## 9. Panel de Deska (+10)

Va al final del orden de construcción. Sin cambios contra la v0.1: panel "Mis depas" sin `network`, con `add_candidate`, `mark_candidate`, `add_visit` y `read_shortlist`, guardando en `deska.storage`. El agente corre la misión con un script del repo y agrega cartas al panel. `add_candidate` suma dos campos: `zone` y `trafficCostMin`.

## 10. Arquitectura

### 10.0 Reparto del trabajo

Decisión del equipo (10-dic): nosotros hacemos el front y el equipo de API hace la API. Primero se construye el front y después se conecta con la API.

#### Quién hace qué

- **Front (nosotros)**: carpeta `web/`. Las cinco pantallas (Lugares, Ficha, Misión, Cartas, Expediente), el mapa, el toggle ES/EN y, al final, el duelo.
- **API**: carpeta `api/`. Los endpoints, los seis agentes, la lectura de portales, Google Routes, Mapbox, Overpass y la base de datos.
- **Contrato (compartido)**: carpeta `shared/`. Los tipos del modelo de datos y las reglas de cálculo (match, zonas, tráfico, costo de entrada, duelo) como funciones puras con pruebas. Lo usan los dos lados, así el front y la API calculan lo mismo.
- **Fixtures**: carpeta `fixtures/`. Una misión completa grabada (anuncios anonimizados y sus eventos). El front trabaja contra ella mientras la API no existe.

#### Cómo se conectan

```
Navegador
  web/  (React + Vite + TypeScript, MapLibre GL)
    |  usa tipos y reglas de shared/
    |
    |  HTTP + SSE
    v
  api/  (Node + TypeScript, Fastify)  -- la hace el equipo de API
    |  usa tipos y reglas de shared/
    |-- agentes (Claude con tool use)
    |     Explorador -> Lector -> Verificador -> Trayectos y Vecindario -> Curador
    |-- Firecrawl (portales), Google Routes (trayectos), Mapbox (isócronas), Overpass (lugares)
    v
  Postgres en Supabase
    listings, commutes, pois, missions, mission_events
```

#### Contrato entre el front y la API

- `POST /missions`: recibe las anclas y la ficha (`Anchor[]` y `Criteria`) y devuelve `mission_id`.
- `GET /missions/{id}/events`: eventos de la misión en vivo por SSE. Cada evento es un `MissionEvent` (misión, número de orden, hora, agente, tipo y datos).
- `GET /missions/{id}`: el resultado terminado, con las cartas (`Card[]`) y los descartados.
- `GET /missions/{id}/replay`: los mismos eventos, leídos de la base, para repetir la misión sin gastar APIs.
- Las formas de `Anchor`, `Criteria`, `Card`, `Commute`, `Poi`, `Duel` y `MissionEvent` son las del modelo de datos del spec v0.4 y viven en `shared/`. Si alguno de los dos lados necesita cambiarlas, se cambia primero ahí.

#### Cómo avanza el front sin la API

- El front lee los datos por una sola capa (un cliente de misión). Esa capa tiene dos fuentes: la misión grabada de `fixtures/` y la API real.
- Mientras el equipo de API construye la API, el front usa la misión grabada, que emite los mismos `MissionEvent` con el mismo ritmo que la real.
- Para sincronizar con la API solo se cambia la fuente a la URL de la API. Las pantallas no cambian.
- Las isócronas del mapa (zona dorada y azul) las pide la API a Mapbox; el front solo las pinta. Así ninguna llave queda en el navegador, salvo la del mapa base.

#### Por definir con el equipo de API

- Decidido (10-dic): la API va en el mismo repo (carpeta `api/`). Los tipos y reglas de `shared/` se importan directo, sin publicar un paquete.
- La lista exacta de tipos de evento de la misión (por ejemplo: agente inició, anuncio leído, anuncio descartado, carta lista, misión terminada).
- Quién graba la primera misión de `fixtures/`.

### Estructura

Un repo:

```
leaseme/
  web/      React + Vite + TypeScript, MapLibre GL, i18n ES/EN
  api/      API y agentes
  shared/   tipos y reglas puras (match, zonas, tráfico, duelo, costo de entrada)
  deska/    panel "Mis depas"
  fixtures/ anuncios y respuestas reales guardadas
```

- **API**: Node + TypeScript con Fastify. `POST /missions` → `mission_id`; `GET /missions/{id}/events` (SSE); `GET /missions/{id}`; `GET /missions/{id}/replay` (SSE desde caché).
- **Agentes**: Claude con tool use; herramientas Firecrawl, Google Routes, Mapbox, Overpass.
- **Despliegue**: Railway, dos servicios desde el mismo repo (`web/` estático y `api/`).
- **Calidad**: TDD. Pruebas primero en `shared/`, en el parser del Lector y en el Verificador, con fixtures.

### 10.1 Base de datos

Postgres en Supabase, en un proyecto propio.

- `listings`: anuncio normalizado por portal y id de origen, con fecha de lectura (caché de 24 h).
- `commutes`: por origen, ancla, medio, sentido y hora (caché de 7 días).
- `pois`: por celda del mapa y categoría (caché de 30 días).
- `missions`: anclas, ficha, estado y resultado.
- `mission_events`: eventos en orden, para pintar la misión y para repetirla.

### 10.2 Fixtures anonimizados

El repo es público, así que los anuncios guardados para pruebas no llevan datos de personas:

- Sin teléfonos, correos ni nombres de quien publica. Queda solo el tipo: particular o inmobiliaria.
- Sin número exterior ni interior; la ubicación se redondea a unos 100 m.
- Sin fotos ni sus URL. La URL del anuncio se cambia por una de ejemplo.
- Los teléfonos y correos dentro de la descripción se sustituyen por `[teléfono]` y `[correo]`.
- Una prueba recorre `fixtures/` y falla si encuentra un patrón de teléfono, correo o URL de portal.

### Modelo de datos

```ts
Anchor   { id, label, kind, lat, lng, arriveAt: "09:00", mode: "car"|"transit"|"bike"|"walk" }
Criteria { maxPrice, beds, baths, minM2, idealMin: 30, maxMin: 45,
           chips: Record<ChipId, "off"|"nice"|"must"> }
Listing  { id, source, sourceId, url, title, price, m2, beds, baths, parking, lat, lng, colonia,
           photos[], description, phone?, deposit?, maintenance?, publishedAt?, publisher? }
Evidence { field, value: string | "no_dice", quote?, apiSource? }
Check    { status: "ok"|"suspicious"|"duplicate", reasons[] }
Commute  { anchorId, mode, direction: "to"|"from", departAt, minutes,
           freeFlowMinutes?, trafficLevel?: "light"|"moderate"|"heavy"|"very_heavy" }  // los dos últimos solo en auto
Poi      { category: "shop"|"mall"|"transit"|"park"|"pharmacy"|"hospital"|"school"|"gym"|"pet"|"food", name, lat, lng, walkMin }
Card     { listing, evidence[], check, commutes[], pois[], zone: "gold"|"blue", zoneShifted: boolean,
           match, matchParts: { commute, price, nearby, nice }, pending: ChipId[],
           median: { amount, scope: "colonia"|"alcaldia" } | null, entryCost: { amount, estimated }, why, message, questions[] }
Duel     { a, b, weights: Record<CriterionId, 1|2>, score: [number, number], verdict }
MissionEvent { missionId, seq, at, agent, type, payload }
```

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| El portal bloquea el scrape | Caché de anuncios reales; repetición de misión para el video |
| Cuota o costo de Google Routes (hasta dos consultas por ida en auto) | Límite de cartas por misión; medir solo las que pasan la verificación; caché |
| Datos inexactos | Cita en cada dato; "no dice" en vez de adivinar |
| Tiempo | Orden de construcción: reglas en `shared/`, luego misión con fixtures, luego UI, al final APIs reales |

## 12. Preguntas abiertas

1. ¿Qué llaves hay ya (Firecrawl, Google Routes, Mapbox, Anthropic) y con qué cuotas?
2. ¿Nombre del repo?
