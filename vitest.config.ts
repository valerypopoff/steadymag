import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const workspaceSource = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@steadymag/document-model/geometry": workspaceSource("./packages/document-model/src/geometry.ts"),
      "@steadymag/document-model/layout-scale": workspaceSource("./packages/document-model/src/layout-scale.ts"),
      "@steadymag/document-model/resolve-page": workspaceSource("./packages/document-model/src/resolve-page.ts"),
      "@steadymag/document-model": workspaceSource("./packages/document-model/src/index.ts"),
      "@steadymag/font-catalog": workspaceSource("./packages/font-catalog/src/index.ts"),
      "@steadymag/renderer/viewer-page": workspaceSource("./packages/renderer/src/viewer-page.tsx"),
      "@steadymag/renderer/text-shadow-effects": workspaceSource("./packages/renderer/src/text-shadow-effects.ts"),
      "@steadymag/renderer": workspaceSource("./packages/renderer/src/index.ts"),
      "@steadymag/test-fixtures": workspaceSource("./packages/test-fixtures/src/index.ts")
    }
  },
  test: {
    include: ["packages/**/*.test.{ts,tsx}", "apps/**/*.test.{ts,tsx}", "e2e/support/**/*.test.ts", "scripts/**/*.test.mjs"],
    environment: "node",
    coverage: {
      reporter: ["text", "html"]
    }
  }
});
