import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const appOrigin = process.env.STEADYMAG_APP_ORIGIN ?? "http://localhost:3000";

export const studioAppProxy = (origin: string): Record<string, string> => ({
  "/api": origin,
  "/fonts": origin,
  // Preview HTML is proxied through Vite, so its content-hashed Scale Layout
  // runtime must be proxied too. Otherwise the iframe asks Vite for the module
  // and receives the Studio application instead of the App's immutable runtime
  // artifact.
  "/viewer-runtime": origin,
  "/health": origin
});

export default defineConfig({
  plugins: [react()],
  build: {
    // Public project media keeps the stable `/media/*` URL owned by the App.
    // The Studio bundle must not collide with that route at the Caddy boundary.
    assetsDir: "studio-assets",
    manifest: true
  },
  server: {
    proxy: studioAppProxy(appOrigin)
  }
});
