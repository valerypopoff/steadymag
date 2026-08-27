import { describe, expect, it } from "vitest";

import {
  assertBootstrapE2eTarget,
  mayBootstrapE2eTarget,
  mayReuseGeneratedE2eCredentials
} from "./e2e-target.js";

describe("E2E bootstrap target guard", () => {
  it.each([
    "http://localhost:8081",
    "http://studio.localhost:8081",
    "http://127.0.0.1:8081",
    "http://[::1]:8081"
  ])("allows an empty local target: %s", (baseURL) => {
    expect(mayBootstrapE2eTarget(baseURL, false)).toBe(true);
    expect(() => assertBootstrapE2eTarget(baseURL, false)).not.toThrow();
  });

  it("requires an acknowledgement before it bootstraps an empty remote target", () => {
    expect(mayBootstrapE2eTarget("https://staging.example.test", false)).toBe(false);
    expect(() => assertBootstrapE2eTarget("https://staging.example.test", false)).toThrow(/ALLOW_REMOTE_BOOTSTRAP/);
    expect(mayBootstrapE2eTarget("https://staging.example.test", true)).toBe(true);
  });

  it("reuses generated credentials only for the exact same local target", () => {
    expect(mayReuseGeneratedE2eCredentials(
      "http://studio.localhost:8081",
      "http://studio.localhost:8081",
      "bootstrap"
    )).toBe(true);
    expect(mayReuseGeneratedE2eCredentials(
      "http://studio.localhost:8081",
      "http://studio.localhost:80",
      "bootstrap"
    )).toBe(false);
    expect(mayReuseGeneratedE2eCredentials(
      "https://staging.example.test",
      "https://staging.example.test",
      "bootstrap"
    )).toBe(false);
    expect(mayReuseGeneratedE2eCredentials(
      "http://studio.localhost:8081",
      "http://studio.localhost:8081",
      "environment"
    )).toBe(false);
  });
});
