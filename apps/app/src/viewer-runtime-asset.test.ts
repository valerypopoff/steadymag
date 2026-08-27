import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { describe, expect, it } from "vitest";

import { loadViewerRuntimeAssetFromEntry, ViewerRuntimeAssetError } from "./viewer-runtime-asset.js";

describe("Viewer runtime asset", () => {
  it("reads only the manifest-selected runtime beside the built renderer", async () => {
    await withRendererBuild(async ({ entry, staticDirectory }) => {
      await writeFile(join(staticDirectory, "viewer-runtime-manifest.json"), JSON.stringify({
        "src/viewer-runtime.ts": { file: "viewer-runtime-a1b2c3.js" }
      }));
      await writeFile(join(staticDirectory, "viewer-runtime-a1b2c3.js"), "export {};\n");

      await expect(loadViewerRuntimeAssetFromEntry(entry)).resolves.toMatchObject({
        fileName: "viewer-runtime-a1b2c3.js",
        filePath: join(staticDirectory, "viewer-runtime-a1b2c3.js"),
        url: "/viewer-runtime/viewer-runtime-a1b2c3.js"
      });
    });
  });

  it("rejects a manifest path that escapes the static artifact directory", async () => {
    await withRendererBuild(async ({ entry, staticDirectory }) => {
      await writeFile(join(staticDirectory, "viewer-runtime-manifest.json"), JSON.stringify({
        "src/viewer-runtime.ts": { file: "../viewer-runtime-unsafe.js" }
      }));

      await expect(loadViewerRuntimeAssetFromEntry(entry)).rejects.toBeInstanceOf(ViewerRuntimeAssetError);
    });
  });

  it("rejects a directory disguised as the JavaScript runtime asset", async () => {
    await withRendererBuild(async ({ entry, staticDirectory }) => {
      await mkdir(join(staticDirectory, "viewer-runtime-not-a-file.js"));
      await writeFile(join(staticDirectory, "viewer-runtime-manifest.json"), JSON.stringify({
        "src/viewer-runtime.ts": { file: "viewer-runtime-not-a-file.js" }
      }));

      await expect(loadViewerRuntimeAssetFromEntry(entry)).rejects.toBeInstanceOf(ViewerRuntimeAssetError);
    });
  });
});

const withRendererBuild = async (
  action: (build: { entry: string; staticDirectory: string }) => Promise<void>
): Promise<void> => {
  const directory = await mkdtemp(join(tmpdir(), "steadymag-viewer-runtime-"));
  const rendererDirectory = join(directory, "renderer");
  const staticDirectory = join(rendererDirectory, "static");
  const entry = join(rendererDirectory, "index.js");
  try {
    await mkdir(staticDirectory, { recursive: true });
    await writeFile(entry, "export {};\n");
    await action({ entry, staticDirectory });
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
};
