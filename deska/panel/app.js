// Panel "Mis depas": guarda en deska.storage y responde las acciones del MCP.
import { EMPTY, markCandidate, addVisit, removeCandidate } from "./board.js";
import { handleAction } from "./actions.js";

const KEY = "board";
const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const STATUS_LABEL = { me_gusta: "Me gusta", visitar: "Visitar", descartado: "Descartar" };

let board = EMPTY;
let previous = null; // un paso para deshacer lo que hizo la persona o un agente
let filter = "todos";
const imageUrls = new Map();

const load = async () => (await deska.storage.get(KEY)) ?? EMPTY;
const visible = () => deska.place !== "connector";

async function save(next, undoable = true) {
  if (!next) return;
  if (undoable) previous = board;
  board = next;
  await deska.storage.set(KEY, next);
  if (visible()) render();
  offerShortlist();
}

// Escuchar antes de ready: la página puede haber arrancado oculta para una llamada en espera.
deska.on("agent.action", async ({ callId, action, input }) => {
  let result;
  try {
    board = await load();
    const data = { ...input };
    if (action === "add_candidate" && data.image instanceof Blob) {
      data.imageId = (await deska.files.put(data.image)).id;
    }
    delete data.image;
    const out = handleAction(board, action, data);
    result = out.result;
    if (out.board !== board) await save(out.board);
  } catch {
    result = { ok: false, error: "failed" };
  }
  await deska.agent.respond(callId, result).catch((err) => console.warn(action, err?.code));
});

deska.on("agent.connected", ({ tasks }) => {
  $("mcp-off").hidden = tasks > 0;
});

/** Ofrece la lista de "me gusta" y "visitar" para mandarla a una tarea con Send to task. */
function offerShortlist() {
  const picked = board.candidates.filter((c) => c.status === "me_gusta" || c.status === "visitar");
  const text = picked.length
    ? `Mis depas elegidos en Leaseme:\n${picked
        .map((c) => `- ${c.title} (${c.colonia}), ${money.format(c.price)}, match ${c.match}%${c.visit ? `, visita ${c.visit.replace("T", " ")}` : ""}: ${c.url}`)
        .join("\n")}\nRedacta los mensajes para los anunciantes.`
    : "";
  deska.agent?.offer?.({ text: text.slice(0, 8000) }).catch(() => {});
}

async function imageFor(c) {
  if (!c.imageId) return null;
  if (!imageUrls.has(c.imageId)) {
    const blob = await deska.files.get(c.imageId).catch(() => null);
    imageUrls.set(c.imageId, blob ? URL.createObjectURL(blob) : null);
  }
  return imageUrls.get(c.imageId);
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}

function cardView(c) {
  const card = el("article", { class: "card", "data-status": c.status });
  imageFor(c).then((url) => url && card.prepend(el("img", { src: url, alt: "" })));
  card.append(
    el("div", { class: "row" }, el("p", { class: "title" }, c.title), el("span", { class: "match" }, `${c.match}%`)),
    el(
      "div",
      { class: "row" },
      el("span", { class: "price" }, money.format(c.price)),
      c.m2 ? el("span", {}, `${c.m2} m²`) : null,
      el("span", {}, c.colonia),
    ),
    el(
      "div",
      { class: "row" },
      c.zone ? el("span", { class: `chip ${c.zone}` }, c.zone === "gold" ? "Zona dorada" : "Zona azul") : null,
      c.commuteMin ? el("span", { class: "chip" }, `${c.commuteMin} min en hora pico`) : null,
      c.trafficCostMin ? el("span", { class: "chip" }, `+${c.trafficCostMin} min por tráfico`) : null,
    ),
    c.why ? el("p", { class: "why" }, c.why) : null,
  );
  const actions = el("div", { class: "actions" });
  for (const status of ["me_gusta", "visitar", "descartado"]) {
    const on = c.status === status;
    actions.append(
      el("button", { type: "button", "aria-pressed": String(on), onclick: () => save(markCandidate(board, c.id, on ? "nuevo" : status)) }, STATUS_LABEL[status]),
    );
  }
  actions.append(
    el("button", {
      type: "button",
      onclick: async (e) => {
        try {
          await deska.clipboard.write(c.url);
          e.target.textContent = "Copiado";
        } catch {
          e.target.textContent = "No se pudo copiar";
        }
      },
    }, "Copiar enlace"),
    el("button", { type: "button", onclick: () => save(removeCandidate(board, c.id)) }, "Quitar"),
  );
  const when = el("input", { type: "datetime-local", value: c.visit ?? "", "aria-label": `Visita a ${c.title}` });
  when.addEventListener("change", () => when.value && save(addVisit(board, c.id, when.value.slice(0, 16))));
  card.append(actions, el("label", { class: "visit" }, "Visita", when));
  return card;
}

function render() {
  const list = $("list");
  const shown = board.candidates
    .filter((c) => filter === "todos" || c.status === filter)
    .toSorted((a, b) => b.match - a.match);
  list.replaceChildren(...(shown.length ? shown.map(cardView) : [$("empty").content.cloneNode(true)]));
  const live = board.candidates.filter((c) => c.status !== "descartado").length;
  $("count").textContent = board.candidates.length ? `${live} en juego` : "";
  $("undo").hidden = previous === null;
}

$("tabs").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  for (const b of $("tabs").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
  render();
});

$("undo").addEventListener("click", async () => {
  if (!previous) return;
  const back = previous;
  previous = null;
  await save(back, false);
});

// Al volver a la vista, releer: otra copia oculta pudo haber escrito.
deska.on("visibility", async ({ visible: on }) => {
  if (!on) return;
  board = await load();
  render();
});

await deska.ready();
board = await load();
if (visible()) render();
