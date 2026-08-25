import { afterEach, describe, expect, it, vi } from "vitest";

import { createClientId } from "./client-id.js";

describe("createClientId", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses randomUUID when the browser exposes it", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "browser-id" });

    expect(createClientId()).toBe("browser-id");
  });

  it("constructs a v4 ID when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(0);
        return bytes;
      }
    });

    expect(createClientId()).toBe("00000000-0000-4000-8000-000000000000");
  });
});
