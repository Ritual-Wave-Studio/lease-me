// Arranque del panel Leaseme, sin tocar el DOM ni el global deska, para poder probarlo.

const NO_BRIDGE = "No se pudo conectar con Deska. Cierra y vuelve a abrir el panel.";

/**
 * Devuelve show(): (re)muestra la app sobre slot con deska.embed y deja un estado legible.
 * Las llamadas van una tras otra, así dos Recargar seguidos nunca dejan dos copias.
 */
export function createShow({ deska, slot, url, say }) {
  let embed = null;
  let queue = Promise.resolve();

  async function once() {
    try {
      await deska.ready(); // la misma promesa cada vez: si Deska no está, no se intenta nada
    } catch {
      say(NO_BRIDGE);
      return;
    }
    say("Cargando…");
    try {
      if (embed) {
        await embed.remove();
        embed = null; // solo se olvida cuando de verdad se quitó
      }
      embed = await deska.embed.attach(slot, url);
      say("");
    } catch (err) {
      say(err?.code === "permission_denied"
        ? "Deska no dejó mostrar la app aquí. Ábrela en el navegador."
        : "No se pudo mostrar la app. Prueba Recargar.");
    }
  }

  return () => (queue = queue.then(once, once));
}

/** Muestra la app al abrir el panel; si Deska no responde, lo dice en vez de quedarse en blanco. */
export async function start({ deska, slot, url, say, show = createShow({ deska, slot, url, say }) }) {
  await show();
  return show;
}
