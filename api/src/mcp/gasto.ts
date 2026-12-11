import type { GastoDiario } from "../../mcp/src/servicio.ts";

/** Día calendario en Ciudad de México, p. ej. "2026-12-11". */
const diaCdmx = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

/** Tope de gasto diario en memoria. Se reinicia a medianoche de CDMX y al reiniciar el servicio. */
export function gastoDiario(topeUsd: number, now: () => number = Date.now): GastoDiario {
  let dia = diaCdmx(now());
  let gastado = 0;
  const alDia = () => {
    const hoy = diaCdmx(now());
    if (hoy !== dia) {
      dia = hoy;
      gastado = 0;
    }
  };
  return {
    async cargar(usd) {
      alDia();
      gastado += usd;
      return Math.max(0, topeUsd - gastado);
    },
    async restante() {
      alDia();
      return Math.max(0, topeUsd - gastado);
    },
  };
}
