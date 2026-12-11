/** La web vive dentro del panel Leaseme de Deska cuando la abre con ?desde=deska. */
export function isDeska(search: string): boolean {
  return new URLSearchParams(search).get("desde") === "deska";
}

/**
 * Pedido para un agente en Deska: trae las cartas de esta misión y las agrega a Mis depas.
 * Devuelve null si no hay una API con dirección completa o un id usable, para no mandar al
 * agente a la misión grabada por error.
 */
export function misDepasPrompt({ apiUrl, missionId, top }: { apiUrl: string; missionId: string; top: number }): string | null {
  let url: URL;
  try {
    url = new URL(apiUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const api = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  const id = missionId.replace(/[^A-Za-z0-9_-]/g, "");
  if (!id) return null;
  const n = Math.max(1, Math.min(50, Math.trunc(top)));
  return (
    `Corre \`npm run mision -w deska -- --api ${api} --mission ${id} --top ${n}\` ` +
    `en el repo de Leaseme y agrega cada carta al panel Mis depas con add_candidate.`
  );
}
