import { useMemo } from "react";
import { TopBar } from "./components/TopBar";
import { createMissionClient } from "./data/missionClient";
import { Cartas } from "./screens/Cartas";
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
      {state.step === "cartas" && <Cartas />}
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
