import { useMemo } from "react";
import { AuthGate } from "./components/AuthGate";
import { TopBar } from "./components/TopBar";
import { createAuth, type Auth } from "./data/auth";
import { createMissionClient } from "./data/missionClient";
import { createPlaceSearch } from "./data/placeSearch";
import { isDeska } from "./lib/deska";
import { Duelo } from "./screens/Duelo";
import { Cartas } from "./screens/Cartas";
import { Expediente } from "./screens/Expediente";
import { Ficha } from "./screens/Ficha";
import { Lugares } from "./screens/Lugares";
import { Mision } from "./screens/Mision";
import { StoreProvider, useStore } from "./state/store";

// Buscar lugares por nombre: solo con el token público de Mapbox.
const placeSearch = createPlaceSearch(import.meta.env.VITE_MAPBOX_TOKEN as string | undefined);

// Dentro del panel Leaseme de Deska (y con API real) se ofrece pasar las cartas a Mis depas.
const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
const deska = apiUrl && isDeska(window.location.search) ? { apiUrl } : undefined;

function Screen({ auth }: { auth: Auth | null }) {
  const { state } = useStore();
  const client = useMemo(() => createMissionClient(auth ? () => auth.token() : undefined), [auth]);
  return (
    <main className="screen" data-step={state.step}>
      {state.step === "lugares" && <Lugares client={client} placeSearch={placeSearch} />}
      {state.step === "ficha" && <Ficha client={client} />}
      {state.step === "mision" && <Mision client={client} />}
      {state.step === "cartas" && (state.duel ? <Duelo client={client} /> : <Cartas client={client} deska={deska} />)}
      {state.step === "expediente" && <Expediente />}
    </main>
  );
}

export default function App() {
  const auth = useMemo(() => createAuth(), []);
  return (
    <StoreProvider>
      <div className="app">
        <TopBar />
        <AuthGate auth={auth}>
          <Screen auth={auth} />
        </AuthGate>
      </div>
    </StoreProvider>
  );
}
