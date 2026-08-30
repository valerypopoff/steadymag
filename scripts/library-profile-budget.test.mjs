import { describe, expect, it } from "vitest";

import budget from "../performance/baselines/library-100-budget.json" with { type: "json" };
import baseline from "../performance/baselines/library-100-local.json" with { type: "json" };

import { validateLibraryProfile, validateLibraryProfileBudget } from "./library-profile-budget.mjs";

describe("100-project library budget", () => {
  it("accepts the checked-in baseline", () => {
    expect(validateLibraryProfile(baseline, budget)).toEqual([]);
  });

  it("rejects a delivery regression with an actionable metric", () => {
    const report = structuredClone(baseline);
    report.initial.resourceInitiators.iframe = budget.initial.maximumIframeRequestCount + 1;

    expect(validateLibraryProfile(report, budget)).toContain(
      `initial preview-iframe requests was ${budget.initial.maximumIframeRequestCount + 1}, above its ${budget.initial.maximumIframeRequestCount} budget.`
    );
  });

  it("rejects a profile captured with a different fixture size", () => {
    const report = structuredClone(baseline);
    report.fixture.projectCount = budget.fixture.projectCount - 1;

    expect(validateLibraryProfile(report, budget)).toContain(
      `Profile fixture has ${budget.fixture.projectCount - 1} projects; budget requires ${budget.fixture.projectCount} projects.`
    );
  });

  it("rejects missing iframe telemetry instead of treating it as zero requests", () => {
    const report = structuredClone(baseline);
    delete report.initial.resourceInitiators.iframe;

    expect(validateLibraryProfile(report, budget)).toContain(
      "Missing finite numeric profile value: resourceInitiators.iframe."
    );
  });

  it("rejects invalid negative measurements instead of letting them satisfy a maximum", () => {
    const report = structuredClone(baseline);
    report.initial.resourceTransferBytes = -1;

    expect(validateLibraryProfile(report, budget)).toContain(
      "Profile value must be non-negative: resourceTransferBytes."
    );
  });

  it("rejects a malformed budget before it can validate a report", () => {
    const malformedBudget = structuredClone(budget);
    delete malformedBudget.initial.maximumResourceCount;

    expect(validateLibraryProfileBudget(malformedBudget)).toContain(
      "Budget must declare a finite non-negative value for initial.maximumResourceCount."
    );
    expect(validateLibraryProfile(baseline, malformedBudget)).toContain(
      "Budget must declare a finite non-negative value for initial.maximumResourceCount."
    );
  });

  it("rejects a contradictory lazy-delivery budget", () => {
    const malformedBudget = structuredClone(budget);
    malformedBudget.afterScroll.minimumIframeRequestCount = budget.afterScroll.maximumIframeRequestCount + 1;

    expect(validateLibraryProfileBudget(malformedBudget)).toContain(
      "Budget afterScroll.minimumIframeRequestCount cannot exceed afterScroll.maximumIframeRequestCount."
    );
  });
});
