// Panel "Leaseme": muestra la app completa con deska.embed, debajo de una barra mínima.
import { appUrl } from "./url.js";

const $ = (id) => document.getElementById(id);
const say = (text) => ($("status").textContent = text);
let embed = null;

async function show() {
  say("Cargando…");
  try {
    if (embed) await embed.remove();
    embed = await deska.embed.attach($("app"), appUrl());
    say("");
  } catch (err) {
    embed = null;
    say(err?.code === "permission_denied"
      ? "Deska no dejó mostrar la app aquí. Ábrela en el navegador."
      : "No se pudo mostrar la app. Prueba Recargar.");
  }
}

$("reload").addEventListener("click", show);
$("open").addEventListener("click", async (event) => {
  event.preventDefault();
  try {
    await deska.openUrl(appUrl());
  } catch {
    say("No se pudo abrir el navegador.");
  }
});

await deska.ready();
await show();
