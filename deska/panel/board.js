// Lógica del tablero "Mis depas", sin DOM ni Deska, para poder probarla.
// Cada función devuelve un tablero nuevo: el anterior queda igual y se puede deshacer.

export const STATUSES = ["nuevo", "me_gusta", "visitar", "descartado"];
export const EMPTY = Object.freeze({ candidates: Object.freeze([]), revision: 0 });

const bump = (board, candidates) => ({ candidates, revision: board.revision + 1 });

function newId(board) {
  const used = new Set(board.candidates.map((c) => c.id));
  let n = board.revision + 1;
  while (used.has(`d${n}`)) n++;
  return `d${n}`;
}

/** Agrega un candidato; si su url ya está, lo actualiza y conserva estado y visita. */
export function addCandidate(board, input) {
  const known = board.candidates.find((c) => c.url === input.url);
  if (known) {
    const updated = { ...known, ...input, id: known.id, status: known.status, visit: known.visit };
    return { board: bump(board, board.candidates.map((c) => (c.id === known.id ? updated : c))), id: known.id };
  }
  const id = newId(board);
  const candidate = { ...input, id, status: "nuevo", visit: null, addedAt: new Date().toISOString() };
  return { board: bump(board, [...board.candidates, candidate]), id };
}

function change(board, id, patch) {
  if (!board.candidates.some((c) => c.id === id)) return null;
  return bump(board, board.candidates.map((c) => (c.id === id ? { ...c, ...patch } : c)));
}

/** Cambia el estado; fuera de "visitar" ya no hay visita agendada. */
export const markCandidate = (board, id, status) =>
  STATUSES.includes(status) ? change(board, id, status === "visitar" ? { status } : { status, visit: null }) : null;

/** Agenda la visita y pasa el candidato a "visitar"; sin fecha, la borra. Un descartado no se revive. */
export function addVisit(board, id, at) {
  const c = board.candidates.find((x) => x.id === id);
  if (!c || c.status === "descartado") return null;
  return change(board, id, at ? { visit: at, status: "visitar" } : { visit: null });
}

export const removeCandidate = (board, id) => bump(board, board.candidates.filter((c) => c.id !== id));

/** Los que siguen en juego, del mejor match al peor. */
export const shortlist = (board) =>
  board.candidates.filter((c) => c.status !== "descartado").toSorted((a, b) => b.match - a.match);
