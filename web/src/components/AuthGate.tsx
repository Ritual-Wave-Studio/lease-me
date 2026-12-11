import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Auth, SignInFailure } from "../data/auth";
import { t } from "../i18n";
import { useStore } from "../state/store";

/** Sin sesión pide correo y contraseña; con sesión muestra la app. Sin Auth configurado, deja pasar. */
export function AuthGate({ auth, children }: { auth: Auth | null; children: ReactNode }) {
  const { state } = useStore();
  const { lang } = state;
  const [signedIn, setSignedIn] = useState<boolean | null>(auth ? null : true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState<SignInFailure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!auth) return;
    let alive = true;
    auth.token().then(
      (token) => alive && setSignedIn(token !== null),
      () => alive && setSignedIn(false), // sin poder leer la sesión, pedirla de nuevo
    );
    const stop = auth.onChange((value) => alive && setSignedIn(value));
    return () => {
      alive = false;
      stop();
    };
  }, [auth]);

  if (!auth) return <>{children}</>;
  if (signedIn === null) return null;

  if (signedIn) {
    return (
      <>
        <button type="button" className="auth__logout" onClick={() => void auth.signOut()}>
          {t(lang, "logout")}
        </button>
        {children}
      </>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFailed(null);
    const reason = await auth.signIn(email.trim(), password).catch((): SignInFailure => "login_unreachable");
    setBusy(false);
    if (reason) setFailed(reason);
    else setSignedIn(true);
  };

  return (
    <main className="screen auth">
      <form className="auth__card" onSubmit={submit}>
        <h1>{t(lang, "login_title")}</h1>
        <p className="auth__hint">{t(lang, "login_hint")}</p>
        <label>
          {t(lang, "login_email")}
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          {t(lang, "login_password")}
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {failed && <p role="alert" className="auth__error">{t(lang, failed)}</p>}
        <button type="submit" disabled={busy}>{t(lang, busy ? "login_wait" : "login_submit")}</button>
      </form>
    </main>
  );
}
