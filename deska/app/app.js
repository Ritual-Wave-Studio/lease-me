// Panel "Leaseme": muestra la app completa con deska.embed, debajo de una barra mínima.
import { appUrl } from "./url.js";
import { createShow, start } from "./start.js";

const $ = (id) => document.getElementById(id);
const say = (text) => ($("status").textContent = text);
const show = createShow({ deska, slot: $("app"), url: appUrl(), say });

$("reload").addEventListener("click", () => void show());
$("open").addEventListener("click", async (event) => {
  event.preventDefault();
  try {
    await deska.openUrl(appUrl());
  } catch {
    say("No se pudo abrir el navegador.");
  }
});

await start({ deska, slot: $("app"), url: appUrl(), say, show });
