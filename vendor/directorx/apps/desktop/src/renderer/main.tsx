import "@fontsource-variable/instrument-sans";
import "@xyflow/react/dist/base.css";
import "./styles/tokens.css";
import "./styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { TipProvider } from "./components/NodeInfo";
import { prepareL2Mannequin } from "./previs/load-l2-mannequin";

// Pointer focus gets the surface change; keyboard focus keeps a visible ring. Text fields otherwise receive
// :focus-visible on a mouse click too, which reads as a permanent coloured outline around every input.
const root = document.documentElement;
root.dataset.inputModality = "pointer";
window.addEventListener("pointerdown", () => (root.dataset.inputModality = "pointer"), { capture: true });
window.addEventListener("keydown", (e) => {
  if (e.key === "Tab") root.dataset.inputModality = "keyboard";
}, { capture: true });

const app = createRoot(document.getElementById("root")!);
void prepareL2Mannequin().then(() => app.render(
  <StrictMode>
    {/* One provider for every tooltip and node card: once one is open, moving to the next opens it at once. They are
        read, not used, so they close as the pointer leaves: moving down the library switches cards without lag. */}
    <TipProvider delayDuration={380} skipDelayDuration={400} disableHoverableContent>
      <App />
    </TipProvider>
  </StrictMode>,
));
