// Responde las acciones del MCP del panel. Puro: recibe el tablero y devuelve el nuevo y la respuesta.
import { addCandidate, markCandidate, addVisit, shortlist } from "./board.js";

const written = (board) => ({ board, result: { ok: true, revision: String(board.revision) } });
const missing = (board) => ({ board, result: { ok: false, error: "not_found" } });

export function handleAction(board, action, input) {
  switch (action) {
    case "add_candidate":
      return written(addCandidate(board, input).board);
    case "mark_candidate": {
      const next = markCandidate(board, input.id, input.status);
      return next ? written(next) : missing(board);
    }
    case "add_visit": {
      const next = addVisit(board, input.id, input.at);
      return next ? written(next) : missing(board);
    }
    case "read_shortlist": {
      const all = shortlist(board);
      return {
        board,
        result: {
          total: all.length,
          candidates: all.slice(0, 50).map((c) => ({
            id: c.id,
            title: c.title,
            price: c.price,
            colonia: c.colonia,
            url: c.url,
            match: c.match,
            status: c.status,
            ...(c.visit ? { visit: c.visit } : {}),
            commuteMin: c.commuteMin,
            zone: c.zone,
          })),
        },
      };
    }
    default:
      return { board, result: { ok: false, error: "invalid" } };
  }
}
