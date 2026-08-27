import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import { mayReuseGeneratedE2eCredentials } from "./e2e-target.js";

export interface E2eCredentials {
  email: string;
  password: string;
  source: "bootstrap" | "environment";
  targetOrigin: string;
}

const statePath = process.env.STEADYMAG_E2E_STATE_PATH
  ? resolve(process.env.STEADYMAG_E2E_STATE_PATH)
  : resolve(process.cwd(), ".cache", "steadymag-e2e-state.json");

export const writeE2eCredentials = async (credentials: E2eCredentials): Promise<void> => {
  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, `${JSON.stringify(credentials, null, 2)}\n`, "utf8");
};

export const readE2eCredentials = async (): Promise<E2eCredentials> => {
  try {
    const parsed = JSON.parse(await readFile(statePath, "utf8")) as Partial<E2eCredentials>;
    if (typeof parsed.email !== "string" || typeof parsed.password !== "string" || typeof parsed.targetOrigin !== "string") {
      throw new Error("E2E credentials file is incomplete.");
    }
    if (parsed.source !== "bootstrap" && parsed.source !== "environment") {
      throw new Error("E2E credentials file has an unknown source.");
    }
    return parsed as E2eCredentials;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`E2E setup did not provide credentials at ${statePath}: ${detail}`);
  }
};

export const readReusableBootstrapCredentials = async (baseURL: string): Promise<E2eCredentials | null> => {
  try {
    const credentials = await readE2eCredentials();
    return mayReuseGeneratedE2eCredentials(baseURL, credentials.targetOrigin, credentials.source)
      ? credentials
      : null;
  } catch {
    return null;
  }
};
