// Dirección de la web de Leaseme que el panel muestra con deska.embed.
export const APP_HOST = "web-production-47526042.up.railway.app";

/** La web, marcada con ?desde=deska para que sepa que vive dentro de un panel. */
export function appUrl() {
  const url = new URL(`https://${APP_HOST}/`);
  url.searchParams.set("desde", "deska");
  return url.toString();
}
