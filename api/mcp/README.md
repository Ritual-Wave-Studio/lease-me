# @leaseme/mcp — conector MCP de Leaseme

Las mismas acciones de la app, para que Claude, ChatGPT o Deska las usen desde su propia interfaz.

| Tool | Qué hace | Gasta |
|---|---|---|
| `lanzar_mision` | Lanza una búsqueda con anclas (lugares) y ficha (presupuesto, recámaras, chips). | Sí: aparta $0.50 del tope diario |
| `estado_mision` | Eventos de la misión desde `desde_seq`: qué hace cada agente. | No |
| `cartas` | Resumen de las cartas y de los descartados con su motivo. | No |
| `carta` | Una carta completa: evidencia con cita por dato, trayectos, costo de entrada, mensaje sugerido. | No |
| `duelo` | Compara dos cartas criterio por criterio, con pesos 1 o 2. | No |
| `expediente` | Las cartas guardadas de la misión. | No |
| `repetir_mision` | Corre de nuevo la misión con las mismas anclas y ficha. | Sí |

**Alcance cerrado:** no hay tools para enviar mensajes, reservar ni pagar; una prueba lo vigila. El contacto con el arrendador lo hace la persona.

**Errores declarados:** cada tool devuelve `isError: true` con `structuredContent.error.codigo` (`entrada`, `no_existe`, `tope_diario`, `servicio`). El servidor nunca se cae por una tool.

## Transporte

Streamable HTTP en `POST /mcp`, respuestas JSON (sin flujo SSE; `GET` → 405). Versiones de protocolo: 2025-06-18, 2025-03-26, 2024-11-05.
Autenticación: `Authorization: Bearer <token>`. Los tokens válidos salen de la variable `LEASEME_MCP_TOKENS` de la API (separados por coma). Sin tokens configurados no entra nadie.

## Conectarlo

El token no va en este repo: se pide al equipo.

**Claude Code**

```bash
claude mcp add --transport http leaseme https://<api-de-leaseme>/mcp --header "Authorization: Bearer $LEASEME_MCP_TOKEN"
```

**Deska / cualquier cliente MCP con cabeceras:** URL `https://<api-de-leaseme>/mcp` y cabecera `Authorization: Bearer <token>`.

**claude.ai y ChatGPT (conectores personalizados):** piden OAuth. Está planeado (pantalla de inicio con la cuenta de los jueces); mientras tanto se usa desde Claude Code o Deska.

## Montarlo en la API

Ya está montado: `api/src/http/app.ts` lo monta cuando la API tiene `LEASEME_MCP_TOKENS`. `ServicioMision` y `GastoDiario` los implementa `api/src/mcp/servicio.ts` sobre el mismo almacén y el mismo lanzador de misiones que usa la app, así una misión lanzada desde el conector se ve igual en `/missions/{id}`. El tope diario se lleva en memoria (`LEASEME_TOPE_DIARIO_USD`, 25 por omisión) y se reinicia con el día de CDMX o al reiniciar la API.

El conector no depende de Fastify. Fuera de Fastify sirve `manejarHttp(servidor, tokens)`, que recibe un `Request` y devuelve un `Response` estándar.

## Pruebas

```bash
npm test   # node --test, sin red
```
