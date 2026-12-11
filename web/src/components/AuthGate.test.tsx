import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Auth } from "../data/auth";
import { renderWithStore } from "../test/harness";
import { AuthGate } from "./AuthGate";

function fakeAuth(opts: { signedIn?: boolean; password?: string } = {}) {
  let signedIn = opts.signedIn ?? false;
  const listeners = new Set<(v: boolean) => void>();
  const set = (v: boolean) => {
    signedIn = v;
    for (const l of listeners) l(v);
  };
  const auth: Auth = {
    token: async () => (signedIn ? "tok" : null),
    signIn: vi.fn(async (_email: string, password: string) => {
      if (password !== (opts.password ?? "secreta")) return "login_failed" as const;
      set(true);
      return null;
    }),
    signOut: vi.fn(async () => set(false)),
    onChange: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  return auth;
}

const app = <p>La app</p>;

describe("AuthGate", () => {
  it("sin autenticación configurada muestra la app tal cual", () => {
    renderWithStore(<AuthGate auth={null}>{app}</AuthGate>);
    expect(screen.getByText("La app")).toBeInTheDocument();
  });

  it("sin sesión pide correo y contraseña y no muestra la app", async () => {
    renderWithStore(<AuthGate auth={fakeAuth()}>{app}</AuthGate>);
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.queryByText("La app")).not.toBeInTheDocument();
  });

  it("con la contraseña correcta entra a la app", async () => {
    const auth = fakeAuth();
    renderWithStore(<AuthGate auth={auth}>{app}</AuthGate>);
    await userEvent.type(await screen.findByLabelText("Correo"), "jueces@example.com");
    await userEvent.type(screen.getByLabelText("Contraseña"), "secreta");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("La app")).toBeInTheDocument();
    expect(auth.signIn).toHaveBeenCalledWith("jueces@example.com", "secreta");
  });

  it("con la contraseña equivocada dice por qué y se queda en el inicio de sesión", async () => {
    renderWithStore(<AuthGate auth={fakeAuth()}>{app}</AuthGate>);
    await userEvent.type(await screen.findByLabelText("Correo"), "jueces@example.com");
    await userEvent.type(screen.getByLabelText("Contraseña"), "otra");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Correo o contraseña incorrectos");
    expect(screen.queryByText("La app")).not.toBeInTheDocument();
  });

  it("con sesión abierta muestra la app y deja salir", async () => {
    const auth = fakeAuth({ signedIn: true });
    renderWithStore(<AuthGate auth={auth}>{app}</AuthGate>);
    expect(await screen.findByText("La app")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Salir" }));
    await waitFor(() => expect(screen.queryByText("La app")).not.toBeInTheDocument());
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("si entrar truena, avisa y deja volver a intentar", async () => {
    const auth = fakeAuth();
    auth.signIn = vi.fn(async () => { throw new Error("red"); });
    renderWithStore(<AuthGate auth={auth}>{app}</AuthGate>);
    await userEvent.type(await screen.findByLabelText("Correo"), "jueces@example.com");
    await userEvent.type(screen.getByLabelText("Contraseña"), "secreta");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo conectar");
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
  });

  it("si el servicio no responde no culpa a la contraseña", async () => {
    const auth = fakeAuth();
    auth.signIn = vi.fn(async () => "login_unreachable" as const);
    renderWithStore(<AuthGate auth={auth}>{app}</AuthGate>);
    await userEvent.type(await screen.findByLabelText("Correo"), "jueces@example.com");
    await userEvent.type(screen.getByLabelText("Contraseña"), "secreta");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo conectar");
  });

  it("si no se puede leer la sesión muestra el inicio de sesión en vez de una página en blanco", async () => {
    const auth = fakeAuth();
    auth.token = async () => { throw new Error("almacenamiento"); };
    renderWithStore(<AuthGate auth={auth}>{app}</AuthGate>);
    expect(await screen.findByLabelText("Correo")).toBeInTheDocument();
  });
});
