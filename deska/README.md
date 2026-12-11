# Panel "Mis depas" para Deska

Tablero de departamentos candidatos sobre el escritorio de Deska. Un agente corre la misión de Leaseme y agrega las cartas al panel; tú marcas "me gusta", "visitar" o "descartar", agendas visitas y mandas tu lista corta a una tarea con **Send to task** para que redacte los mensajes.

## Instalarlo

1. En Deska abre el Marketplace › *Yours* › *My panels* › *Create a panel*.
2. Elige *Load a folder* y escoge la carpeta `deska/panel/` de este repo.
3. El panel aparece en tu escritorio. Con *Try an action* puedes probar `add_candidate` a mano.

El panel no usa red: Deska no permite `network` en un panel con acciones para agentes. Todo se guarda en `deska.storage` y las imágenes en `deska.files`.

## Acciones para agentes

| Acción | Tipo | Qué hace |
| --- | --- | --- |
| `add_candidate` | escritura | Agrega una carta (título, precio, m², colonia, url, match, por qué, trayecto, zona, costo del tráfico e imagen opcional). Si la url ya está, la actualiza. |
| `mark_candidate` | escritura | Cambia el estado: `nuevo`, `me_gusta`, `visitar` o `descartado`. |
| `add_visit` | escritura | Agenda la visita (`AAAA-MM-DDTHH:MM`) y pasa el candidato a `visitar`. |
| `read_shortlist` | lectura | Devuelve los candidatos en juego, del mejor match al peor. |

## Llevar una misión al panel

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

Prueban la lógica del tablero, las respuestas de las acciones, que `panel.json` cumpla las reglas de Deska para esquemas y que las cartas de la misión quepan en el esquema de `add_candidate`.
