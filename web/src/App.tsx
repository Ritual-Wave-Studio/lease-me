import { useMemo } from "react";
import { TopBar } from "./components/TopBar";
import { createMissionClient } from "./data/missionClient";
import { Duelo } from "./screens/Duelo";
import { Cartas } from "./screens/Cartas";
import { Expediente } from "./screens/Expediente";
import { Ficha } from "./screens/Ficha";
import { Lugares } from "./screens/Lugares";
import { Mision } from "./screens/Mision";
import { StoreProvider, useStore } from "./state/store";

function Screen() {
  const { state } = useStore();
  const client = useMemo(() => createMissionClient(), []);
  return (
    <main className="screen" data-step={state.step}>
      {state.step === "lugares" && <Lugares client={client} />}
      {state.step === "ficha" && <Ficha client={client} />}
      {state.step === "mision" && <Mision client={client} />}
      {state.step === "cartas" && (state.duel ? <Duelo /> : <Cartas />)}
      {state.step === "expediente" && <Expediente />}
    </main>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <div className="app">
        <TopBar />
        <Screen />
      </div>
    </StoreProvider>
  );
}
