// Arranque del panel Leaseme, sin tocar el DOM ni el global deska, para poder probarlo.

/** Devuelve show(): (re)muestra la app sobre slot con deska.embed y deja un estado legible. */
export function createShow({ deska, slot, url, say }) {
  let embed = null;
  return async function show() {
    say("Cargando…");
    try {
      if (embed) await embed.remove();
      embed = await deska.embed.attach(slot, url);
      say("");
    } catch (err) {
      embed = null;
      say(err?.code === "permission_denied"
        ? "Deska no dejó mostrar la app aquí. Ábrela en el navegador."
        : "No se pudo mostrar la app. Prueba Recargar.");
    }
  };
}

/** Espera a Deska y muestra la app; si Deska no responde, lo dice en vez de quedarse en blanco. */
export async function start({ deska, slot, url, say, show = createShow({ deska, slot, url, say }) }) {
  try {
    await deska.ready();
  } catch {
    say("No se pudo conectar con Deska. Cierra y vuelve a abrir el panel.");
    return show;
  }
  await show();
  return show;
}
