import { request } from "@playwright/test";

import { readReusableBootstrapCredentials, writeE2eCredentials } from "./support/e2e-state.js";
import { assertBootstrapE2eTarget } from "./support/e2e-target.js";

const baseURL = process.env.STEADYMAG_E2E_BASE_URL ?? "http://studio.localhost:8081";
const configuredEmail = process.env.STEADYMAG_E2E_EMAIL;
const configuredPassword = process.env.STEADYMAG_E2E_PASSWORD;
const allowRemoteBootstrap = process.env.STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP === "true";

export default async function globalSetup(): Promise<void> {
  if (Boolean(configuredEmail) !== Boolean(configuredPassword)) {
    throw new Error("Set both STEADYMAG_E2E_EMAIL and STEADYMAG_E2E_PASSWORD, or neither for a fresh disposable stack.");
  }

  const api = await request.newContext({ baseURL });
  try {
    const availability = await api.get("/api/bootstrap-available");
    if (!availability.ok()) {
      throw new Error(`Could not check bootstrap availability at ${baseURL} (${availability.status()}).`);
    }
    const { available } = await availability.json() as { available?: unknown };
    if (typeof available !== "boolean") {
      throw new Error(`Bootstrap availability response at ${baseURL} is invalid.`);
    }

    if (!available) {
      if (!configuredEmail || !configuredPassword) {
        const generatedCredentials = await readReusableBootstrapCredentials(baseURL);
        if (generatedCredentials) return;
        throw new Error(
          "The target already has an owner. Run against a clean disposable stack or supply STEADYMAG_E2E_EMAIL and STEADYMAG_E2E_PASSWORD."
        );
      }
      await writeE2eCredentials({
        email: configuredEmail,
        password: configuredPassword,
        source: "environment",
        targetOrigin: new URL(baseURL).origin
      });
      return;
    }

    assertBootstrapE2eTarget(baseURL, allowRemoteBootstrap);
    const runId = `${Date.now().toString(36)}-${process.pid.toString(36)}`;
    const email = configuredEmail ?? `e2e-${runId}@steadymag.test`;
    const password = configuredPassword ?? `steadymag-e2e-${runId}-password`;
    const bootstrap = await api.post("/api/bootstrap", {
      data: { email, password, workspaceName: `SteadyMag E2E ${runId}` }
    });
    if (!bootstrap.ok()) {
      throw new Error(`Could not bootstrap the disposable E2E owner at ${baseURL} (${bootstrap.status()}).`);
    }
    await writeE2eCredentials({
      email,
      password,
      source: "bootstrap",
      targetOrigin: new URL(baseURL).origin
    });
  } finally {
    await api.dispose();
  }
}
