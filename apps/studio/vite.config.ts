import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const appOrigin = process.env.STEADYMAG_APP_ORIGIN ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  build: {
    // Public project media keeps the stable `/media/*` URL owned by the App.
    // The Studio bundle must not collide with that route at the Caddy boundary.
    assetsDir: "studio-assets"
  },
  server: {
    proxy: {
      "/api": appOrigin,
      "/fonts": appOrigin,
      "/health": appOrigin
    }
  }
});
