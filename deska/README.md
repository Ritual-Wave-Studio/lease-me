# Leaseme en Deska

Dos community panels. Van separados porque Deska no deja que un panel con acciones para agentes use red ni muestre otras páginas ([panel.json, agent](https://deska.dev/docs/panel-manifest#agent)).

| Panel | Carpeta | Qué hace |
| --- | --- | --- |
| Leaseme | `deska/app/` | La app completa: lugares, mapa con zona dorada y azul, misión en vivo, cartas, duelo y expediente. |
| Mis depas | `deska/panel/` | Tablero de candidatos con 4 acciones que cualquier agente de Deska puede usar. |

## Instalar los dos

1. En Deska abre el Marketplace › *Yours* › *My panels* › *Create a panel*.
2. Elige *Load a folder* y escoge `deska/app/`. Aparece el panel Leaseme con la app.
3. Repite con `deska/panel/` para Mis depas. Al instalarlo, permite su MCP para que los agentes puedan usarlo.

## Panel Leaseme

Muestra la web desplegada con `deska.embed`, debajo de una barra con *Recargar* y *Abrir en el navegador*. Pide `signedInEmbeds` para que la sesión se quede entre cargas (en una carpeta cargada funciona desde ya; en el Marketplace, después de que Deska revise la versión). Si la app pide iniciar sesión, usa la cuenta de los jueces.

Flujo sugerido en el escritorio: Leaseme a un lado, Mis depas al otro y una terminal con un agente. Buscas en Leaseme y, en Cartas, el cuadro *Pásalas a Mis depas* te da el pedido listo para el agente, con el id de tu misión: corre `npm run mision -w deska` contra la API y agrega cada carta con `add_candidate`. Ese cuadro solo aparece cuando la web se abre desde el panel (`?desde=deska`).

## Panel Mis depas

Tablero de departamentos candidatos sobre el escritorio de Deska. Un agente corre la misión de Leaseme y agrega las cartas al panel; tú marcas "me gusta", "visitar" o "descartar", agendas visitas y mandas tu lista corta a una tarea con **Send to task** para que redacte los mensajes.

Con *Try an action* puedes probar `add_candidate` a mano.

El panel no usa red: Deska no permite `network` en un panel con acciones para agentes. Todo se guarda en `deska.storage` y las imágenes en `deska.files`.

### Acciones para agentes

| Acción | Tipo | Qué hace |
| --- | --- | --- |
| `add_candidate` | escritura | Agrega una carta (título, precio, m², colonia, url, match, por qué, trayecto, zona, costo del tráfico e imagen opcional). Si la url ya está, la actualiza. |
| `mark_candidate` | escritura | Cambia el estado: `nuevo`, `me_gusta`, `visitar` o `descartado`. |
| `add_visit` | escritura | Agenda la visita (`AAAA-MM-DDTHH:MM`) y pasa el candidato a `visitar`. |
| `read_shortlist` | lectura | Devuelve los candidatos en juego, del mejor match al peor. |

### Llevar una misión al panel

```bash
# Cartas de la misión grabada
npm run mision -w deska -- --top 5

# Cartas de una misión real de la API
npm run mision -w deska -- --api https://tu-api --mission <id>
```

El script imprime un JSON con una entrada por carta, lista para `add_candidate`. En una tarea de Deska basta con pedir: "Corre `npm run mision -w deska -- --top 5` y agrega cada carta a Mis depas".

## Pruebas

```bash
npm test -w deska
```

Prueban que los dos `panel.json` cumplan las reglas de Deska (incluidos los esquemas de las acciones), la lógica del tablero, las respuestas de las acciones y que las cartas de la misión quepan en el esquema de `add_candidate`.
