import { describe, expect, it } from "vitest";
import { signInFailure } from "./auth";

describe("signInFailure", () => {
  it("solo las credenciales malas se dicen como correo o contraseña incorrectos", () => {
    expect(signInFailure({ code: "invalid_credentials", status: 400 })).toBe("login_failed");
  });

  it("una red caída o un error del servicio no culpa a la contraseña", () => {
    expect(signInFailure({ code: undefined, status: 0 })).toBe("login_unreachable");
    expect(signInFailure({ code: "unexpected_failure", status: 500 })).toBe("login_unreachable");
  });
});
