import { describe, expect, it } from "vitest";

import { studioAppProxy } from "./vite.config.js";

describe("studioAppProxy", () => {
  it("keeps Scale Layout Preview's shared runtime on the App origin", () => {
    const appOrigin = "http://app.test";

    expect(studioAppProxy(appOrigin)).toEqual({
      "/api": appOrigin,
      "/fonts": appOrigin,
      "/viewer-runtime": appOrigin,
      "/health": appOrigin
    });
  });
});
