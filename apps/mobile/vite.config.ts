import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `tauri ios dev` sets TAURI_DEV_HOST to this computer's LAN address so the phone can load the dev server
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    // above 15000: Windows reserves blocks of 1024 to 15000 on this project's computers
    port: 15470,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 15471 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
