import { describe, expect, it } from "vitest";
import { buildIcs } from "./ics";

const visits = [
  { title: "Visita: Depa, luminoso; dos recámaras", address: "Del Valle\nCDMX", start: new Date(Date.UTC(2026, 11, 12, 16, 0)), durationMin: 45 },
  { title: "Visita: Otro", address: "Narvarte", start: new Date(Date.UTC(2026, 11, 12, 17, 0)), durationMin: 45 },
];

describe("buildIcs", () => {
  const ics = buildIcs(visits);
  it("es un calendario con un evento por visita y líneas CRLF", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.split("\r\n").join("")).not.toContain("\n");
  });
  it("pone inicio y fin en UTC", () => {
    expect(ics).toContain("DTSTART:20261212T160000Z");
    expect(ics).toContain("DTEND:20261212T164500Z");
  });
  it("escapa comas, punto y coma y saltos de línea", () => {
    expect(ics).toContain("SUMMARY:Visita: Depa\\, luminoso\\; dos recámaras");
    expect(ics).toContain("LOCATION:Del Valle\\nCDMX");
  });
  it("cada evento lleva UID distinto", () => {
    const uids = ics.match(/UID:.+/g)!;
    expect(new Set(uids).size).toBe(2);
  });
  it("sin visitas sigue siendo un calendario válido", () => {
    expect(buildIcs([])).toBe("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Lease.me//ES\r\nEND:VCALENDAR\r\n");
  });
});
