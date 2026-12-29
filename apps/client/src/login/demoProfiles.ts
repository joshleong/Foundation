/** Made-up browser profiles, for the design page. */
import type { BrowserProfile } from "./browsers";

export const DEMO_PROFILES: BrowserProfile[] = [
  ["Profile 2", "Ada at work", "ada@example.co"],
  ["Default", "Ada", "ada.lovelace@example.com"],
  ["Profile 4", "Workshop", "workshop@example.co"],
  ["Profile 5", "Lab", "lab@example.org"],
  ["Profile 6", "Club", "club@example.net"],
  ["Profile 1", "Guest", ""],
].map(([dir, name, email], i) => ({ browser: "chrome", browserName: "Chrome", dir, name, email, active: 100 - i }));
