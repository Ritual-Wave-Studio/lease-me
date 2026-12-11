/** La web vive dentro del panel Leaseme de Deska cuando la abre con ?desde=deska. */
export function isDeska(search: string): boolean {
  return new URLSearchParams(search).get("desde") === "deska";
}

/** Pedido para un agente en Deska: trae las cartas de esta misión y las agrega a Mis depas. */
export function misDepasPrompt({ apiUrl, missionId, top }: { apiUrl: string; missionId: string; top: number }): string {
  const url = new URL(apiUrl);
  const api = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  const id = missionId.replace(/[^A-Za-z0-9_-]/g, "");
  const n = Math.max(1, Math.min(50, Math.trunc(top)));
  return (
    `Corre \`npm run mision -w deska -- --api ${api} --mission ${id} --top ${n}\` ` +
    `en el repo de Leaseme y agrega cada carta al panel Mis depas con add_candidate.`
  );
}
