import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Card } from "@leaseme/shared";
import { anchorsDemo, card, commute, listing } from "../test/cards";
import { CardView } from "./CardView";

const gold = card({ id: "g", match: 90, commutes: [commute({ minutes: 20 })] });
const blue = card({
  id: "b",
  zone: "blue",
  match: 64,
  listing: listing({ id: "l2", price: 14700, m2: 64, maintenance: 500, deposit: 14700 }),
  commutes: [
    commute({ minutes: 39, freeFlowMinutes: 19, trafficLevel: "very_heavy" }),
    commute({ anchorId: "a2", mode: "transit", minutes: 24 }),
  ],
  entryCost: { amount: 29400, estimated: false },
});

const show = (c: Card, all: Card[] = [c], tab?: string) => {
  render(<CardView card={c} allCards={all} anchors={anchorsDemo} lang="es" />);
  if (tab) fireEvent.click(screen.getByRole("tab", { name: tab }));
  return screen.getByRole("tabpanel");
};

describe("CardView", () => {
  it("tiene las cinco pestañas y abre en Resumen", () => {
    show(gold);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Resumen",
      "Dinero",
      "Trayectos",
      "Anuncio",
      "Match",
    ]);
    expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  });

  it("Resumen de una carta azul abre con lo que ahorra y lo que cuesta contra la mejor dorada", () => {
    const panel = show(blue, [gold, blue]);
    expect(panel).toHaveTextContent("Ahorras $3,300 al mes a cambio de 19 min más por viaje");
  });

  it("Resumen de una carta azul sin doradas no inventa la comparación", () => {
    expect(show(blue, [blue])).not.toHaveTextContent("Ahorras");
  });

  it("Resumen avisa cuando el tráfico la movió de zona", () => {
    expect(show({ ...blue, zoneShifted: true }, [gold, blue])).toHaveTextContent(
      "En el mapa se ve dorada; con tráfico queda en azul",
    );
  });

  it("Resumen muestra la seguridad de la colonia con su número y la fuente", () => {
    const c = card({
      safety: {
        level: "alta",
        colonia: "Roma Norte",
        alcaldia: "CUAUHTEMOC",
        crimes: 1380,
        ratePer10k: 1906.3,
        period: "2024",
        crimeTypes: "robos y lesiones",
        source: "Fiscalía CDMX",
      },
    });
    const panel = show(c);
    const stat = within(panel).getByRole("group", { name: "Seguridad" });
    expect(stat).toHaveTextContent("Alta");
    expect(stat).toHaveTextContent("1,380 delitos violentos en 2024");
    expect(stat).toHaveTextContent("Roma Norte");
    expect(within(panel).getByText(/Fiscalía CDMX/)).toBeInTheDocument();
  });

  it("sin datos de seguridad lo dice en vez de inventar", () => {
    const panel = show(card({ safety: null }));
    expect(within(panel).getByRole("group", { name: "Seguridad" })).toHaveTextContent("Sin datos");
  });

  it("Resumen da los tres datos clave: trayecto más largo, entrada y vida cerca", () => {
    const c = card({
      commutes: [commute({ minutes: 22 }), commute({ anchorId: "a2", mode: "transit", minutes: 29 })],
      pois: [
        { category: "park", name: "P", lat: 0, lng: 0, walkMin: 6 },
        { category: "park", name: "P2", lat: 0, lng: 0, walkMin: 4 },
        { category: "food", name: "F", lat: 0, lng: 0, walkMin: 10 },
        { category: "shop", name: "S", lat: 0, lng: 0, walkMin: 14 },
      ],
    });
    const panel = show(c);
    expect(within(panel).getByRole("group", { name: "Trayecto más largo" })).toHaveTextContent("29 min");
    expect(within(panel).getByRole("group", { name: "Trayecto más largo" })).toHaveTextContent("Casa de Dani");
    expect(within(panel).getByRole("group", { name: "Para entrar" })).toHaveTextContent("$36,000");
    expect(within(panel).getByRole("group", { name: "Vida cerca" })).toHaveTextContent("2 de 10");
  });

  it("Trayectos con un ancla que la app no conoce le pone un nombre genérico, no su id", () => {
    const panel = show(card({ commutes: [commute({ anchorId: "zz9" })] }), undefined, "Trayectos");
    expect(within(panel).getByRole("listitem", { name: "Lugar 1" })).toBeInTheDocument();
    expect(panel).not.toHaveTextContent("zz9");
  });

  it("Resumen compara el precio contra la mediana de su colonia", () => {
    const cheap = card({ listing: listing({ price: 16200 }), median: { amount: 18000, scope: "colonia" } });
    expect(show(cheap)).toHaveTextContent("10% abajo de la mediana de la colonia ($18,000)");
  });

  it("Resumen dice cuando está arriba de la mediana de la alcaldía", () => {
    const dear = card({ listing: listing({ price: 19800 }), median: { amount: 18000, scope: "alcaldia" } });
    expect(show(dear)).toHaveTextContent("10% arriba de la mediana de la alcaldía ($18,000)");
  });

  it("Resumen sin mediana no compara el precio", () => {
    expect(show(card()).textContent).not.toMatch(/mediana|NaN/);
  });

  it("Trayectos suma las horas a la semana de ida y regreso, cinco días", () => {
    const c = card({ commutes: [commute({ minutes: 39 }), commute({ direction: "from", minutes: 43 })] });
    const panel = show(c, undefined, "Trayectos");
    expect(within(panel).getByRole("listitem", { name: "Trabajo" })).toHaveTextContent("6.8 h a la semana");
  });

  it("Trayectos sin regreso no inventa las horas a la semana", () => {
    const panel = show(card({ commutes: [commute({ minutes: 39 })] }), undefined, "Trayectos");
    expect(panel.textContent).not.toMatch(/a la semana/);
  });

  it("Resumen lista lo que el anuncio no dice como por confirmar", () => {
    const panel = show(card({ pending: ["no_aval", "pet_small"] }));
    expect(panel).toHaveTextContent("Por confirmar");
    expect(panel).toHaveTextContent("Sin aval");
    expect(panel).toHaveTextContent("Mascota chica");
  });

  it("Dinero muestra renta, mantenimiento, depósito, entrada y precio por m²", () => {
    const panel = show(blue, [blue], "Dinero");
    expect(panel).toHaveTextContent("$14,700");
    expect(panel).toHaveTextContent("$500");
    expect(panel).toHaveTextContent("$29,400");
    expect(panel).toHaveTextContent("$230");
    expect(panel).not.toHaveTextContent("estimado");
  });

  it("Dinero sin depósito ni mantenimiento dice 'revisar en el anuncio' y marca la entrada como estimada", () => {
    const panel = show(card(), undefined, "Dinero");
    expect(within(panel).getAllByText("revisar en el anuncio")).toHaveLength(2);
    expect(panel).toHaveTextContent("desde $36,000");
    expect(panel).toHaveTextContent("estimado");
    expect(panel.textContent).not.toMatch(/NaN|undefined/);
  });

  it("Dinero con 0 m² no divide entre cero", () => {
    const panel = show(card({ listing: listing({ m2: 0 }) }), undefined, "Dinero");
    expect(panel.textContent).not.toMatch(/NaN|Infinity|∞/);
  });

  it("Trayectos en auto: minutos, sin tráfico, nivel y lo que cuesta el tráfico", () => {
    const panel = show(blue, [blue], "Trayectos");
    const row = within(panel).getByRole("listitem", { name: "Trabajo" });
    expect(row).toHaveTextContent("39 min");
    expect(row).toHaveTextContent("Sin tráfico serían 19 min");
    expect(row).toHaveTextContent("Tráfico muy pesado");
    expect(row).toHaveTextContent("El tráfico te cuesta 20 min");
  });

  it("Trayectos en auto sin dato de tráfico: solo minutos", () => {
    const panel = show(card({ commutes: [commute({ minutes: 31 })] }), undefined, "Trayectos");
    const row = within(panel).getByRole("listitem", { name: "Trabajo" });
    expect(row).toHaveTextContent("31 min");
    expect(row.textContent).not.toMatch(/ráfico|NaN/);
  });

  it("Trayectos en transporte: solo minutos, nada de tráfico", () => {
    const panel = show(blue, [blue], "Trayectos");
    const row = within(panel).getByRole("listitem", { name: "Casa de Dani" });
    expect(row).toHaveTextContent("24 min");
    expect(row.textContent).not.toMatch(/ráfico/);
  });

  it("Anuncio: fuente, fecha, anunciante, citas y enlace al original en otra pestaña", () => {
    const c = card({
      listing: listing({ publishedAt: "2026-12-02", publisher: "particular" }),
      evidence: [
        { field: "pet_small", value: "yes", quote: "Acepta mascotas" },
        { field: "no_aval", value: "no_dice" },
      ],
    });
    const panel = show(c, undefined, "Anuncio");
    expect(panel).toHaveTextContent("portal_1");
    expect(panel).toHaveTextContent("2026-12-02");
    expect(panel).toHaveTextContent("Particular");
    expect(panel).toHaveTextContent("Acepta mascotas");
    const link = within(panel).getByRole("link", { name: "Ver anuncio original" });
    expect(link).toHaveAttribute("href", "https://example.com/anuncio/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("Anuncio sin fecha ni anunciante dice 'revisar en el anuncio'", () => {
    const panel = show(card(), undefined, "Anuncio");
    expect(within(panel).getAllByText("revisar en el anuncio")).toHaveLength(2);
  });

  it("Match: las cuatro partes con sus pesos, el total y la mediana usada", () => {
    const c = card({
      match: 64,
      matchParts: { commute: 0.4, price: 0.662, nearby: 0.8333, nice: 1 },
      median: { amount: 14200, scope: "colonia" },
    });
    const panel = show(c, undefined, "Match");
    for (const weight of ["40", "25", "20", "15"]) expect(panel).toHaveTextContent(weight);
    expect(within(panel).getByRole("listitem", { name: "Trayecto" })).toHaveTextContent("16 de 40");
    expect(within(panel).getByRole("listitem", { name: "Precio" })).toHaveTextContent("17 de 25");
    expect(panel).toHaveTextContent("64");
    expect(panel).toHaveTextContent("Mediana de la colonia: $14,200");
  });

  it("Match sin mediana lo dice", () => {
    expect(show(card(), undefined, "Match")).toHaveTextContent("No hubo suficientes anuncios para calcular la mediana");
  });

  it("al cambiar de carta vuelve a Resumen", () => {
    const { rerender } = render(<CardView card={gold} allCards={[gold, blue]} anchors={anchorsDemo} lang="es" />);
    fireEvent.click(screen.getByRole("tab", { name: "Dinero" }));
    rerender(<CardView card={blue} allCards={[gold, blue]} anchors={anchorsDemo} lang="es" />);
    expect(screen.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
  });
});
