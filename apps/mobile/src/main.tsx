import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@foundation/ui/tokens.css";
import "./shell.css";
import { setNight } from "@foundation/ui";
import { App } from "./App.tsx";
import { PhoneFrame, isSimulator } from "./sim/PhoneFrame.tsx";

// the phone has no orb: day and night follow the phone's own setting, live
const dark = window.matchMedia("(prefers-color-scheme: dark)");
setNight(dark.matches, false);
dark.addEventListener("change", (e) => setNight(e.matches, false));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isSimulator() ? (
      <PhoneFrame>
        <App />
      </PhoneFrame>
    ) : (
      <App />
    )}
  </StrictMode>,
);
