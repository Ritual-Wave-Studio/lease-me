import { describe, expect, it } from "vitest";
import { whatsappUrl } from "./whatsapp";

describe("whatsappUrl", () => {
  it("antepone 52 a un número de diez dígitos y codifica el mensaje", () => {
    expect(whatsappUrl("55 1234 5678", "Hola, ¿sigue disponible?")).toBe(
      "https://wa.me/525512345678?text=Hola%2C%20%C2%BFsigue%20disponible%3F",
    );
  });
  it("no duplica la lada de país", () => {
    expect(whatsappUrl("+52 55 1234 5678", "a")).toBe("https://wa.me/525512345678?text=a");
    expect(whatsappUrl("+52 1 55 1234 5678", "a")).toBe("https://wa.me/525512345678?text=a");
  });
  it("un número que no se entiende no da enlace", () => {
    expect(whatsappUrl("llamar a oficina", "a")).toBeNull();
    expect(whatsappUrl("1234", "a")).toBeNull();
  });
});
