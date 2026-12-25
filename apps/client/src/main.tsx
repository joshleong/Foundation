import "./rafshim";
// the backend seam's guard: no call reaches Josh's servers (src/backend/guard.ts)
import "./backend/boot";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { installRemoteImages } from "./utils/markdown";
import { installGridRefs } from "./engine/gridRefs";
import { reloadOnMissingPart } from "./lib/staleParts";

// a picture from elsewhere in rendered text loads only when a person presses "Load image" on it
installRemoteImages();
// formulas can read notes, cards' ports and sections by name (engine/gridRefs.ts)
installGridRefs();
// a page older than its server loads again when a part it asks for is gone (lib/staleParts.ts)
reloadOnMissingPart(window);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
