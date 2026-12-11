import { TopBar } from "./components/TopBar";
import { StoreProvider, useStore } from "./state/store";

function Screen() {
  const { state } = useStore();
  return <main className="screen" data-step={state.step} />;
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
