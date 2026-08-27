import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const manifestEntry = "src/viewer-runtime.ts";

export interface ViewerRuntimeAsset {
  fileName: string;
  filePath: string;
  url: string;
}

export class ViewerRuntimeAssetError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ViewerRuntimeAssetError";
  }
}

/**
 * Locates the runtime produced by `@steadymag/renderer`'s Vite build. The
 * manifest is the one source of the content-hashed URL; no route guesses a
 * name or serves an arbitrary path from disk.
 */
export const loadViewerRuntimeAsset = async (): Promise<ViewerRuntimeAsset> => {
  // `createRequire().resolve()` selects the `require` condition and therefore
  // cannot resolve this ESM-only package. `import.meta.resolve()` uses the
  // package's published `import` export in both local Node and the App image.
  const rendererEntry = fileURLToPath(import.meta.resolve("@steadymag/renderer"));
  return loadViewerRuntimeAssetFromEntry(rendererEntry);
};

/**
 * Loads a runtime beside a built renderer entry. This explicit seam keeps the
 * manifest validation independently testable without changing production
 * package resolution.
 */
export const loadViewerRuntimeAssetFromEntry = async (rendererEntry: string): Promise<ViewerRuntimeAsset> => {
  const staticDirectory = resolve(dirname(rendererEntry), "static");
  const manifestPath = resolve(staticDirectory, "viewer-runtime-manifest.json");
  if (!existsSync(manifestPath)) {
    throw new ViewerRuntimeAssetError(`Viewer runtime manifest is missing at ${manifestPath}. Run the renderer build and deploy its static assets with the App.`);
  }

  let manifest: Record<string, { file?: unknown }>;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, { file?: unknown }>;
  } catch (error) {
    throw new ViewerRuntimeAssetError(`Viewer runtime manifest at ${manifestPath} is unreadable: ${error instanceof Error ? error.message : String(error)}`);
  }
  const file = manifest[manifestEntry]?.file;
  if (typeof file !== "string" || !file.endsWith(".js")) {
    throw new ViewerRuntimeAssetError(`Viewer runtime manifest at ${manifestPath} has no JavaScript entry for ${manifestEntry}.`);
  }

  const filePath = resolve(staticDirectory, file);
  if (!isWithin(staticDirectory, filePath) || basename(filePath) !== file || !isRegularFile(filePath)) {
    throw new ViewerRuntimeAssetError(`Viewer runtime asset ${file} referenced by ${manifestPath} is missing or unsafe.`);
  }
  return { fileName: file, filePath, url: `/viewer-runtime/${encodeURIComponent(file)}` };
};

const isWithin = (directory: string, candidate: string): boolean => {
  const candidateRelativePath = relative(directory, candidate);
  return candidateRelativePath !== "" &&
    !isAbsolute(candidateRelativePath) &&
    candidateRelativePath !== ".." &&
    !candidateRelativePath.startsWith(`..${sep}`);
};

const isRegularFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
