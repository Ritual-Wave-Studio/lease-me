import { describe, expect, it } from "vitest";
import { dailyLimits } from "../src/http/limits";

describe("dailyLimits", () => {
  it("give devuelve una búsqueda apartada que al final no se lanzó", () => {
    const l = dailyLimits({ perUser: 1, perDay: 1 });
    expect(l.take("ana")).toBe("ok");
    l.give("ana");
    expect(l.take("ana")).toBe("ok");
    expect(l.take("ana")).toBe("user");
  });
  it("el día se reinicia en hora de la CDMX", () => {
    let now = new Date("2026-12-11T05:00:00Z"); // 23:00 del 10 en CDMX
    const l = dailyLimits({ perUser: 1, perDay: 5, now: () => now });
    expect(l.take("ana")).toBe("ok");
    expect(l.take("ana")).toBe("user");
    now = new Date("2026-12-11T07:00:00Z"); // 01:00 del 11
    expect(l.take("ana")).toBe("ok");
  });
});
