import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Public project media keeps the stable `/assets/*` URL owned by the App.
    // The Studio bundle must not collide with that route at the Caddy boundary.
    assetsDir: "studio-assets"
  },
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/health": "http://localhost:3000"
    }
  }
});
