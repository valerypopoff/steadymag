const valueAt = (record, path) => path.reduce((value, key) => (
  value !== null && typeof value === "object" && key in value ? value[key] : undefined
), record);

const numeric = (report, path, failures) => {
  const value = valueAt(report, path);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    failures.push(`Missing finite numeric profile value: ${path.join(".")}.`);
    return null;
  }
  return value;
};

const nonNegativeNumeric = (report, path, failures) => {
  const value = numeric(report, path, failures);
  if (value !== null && value < 0) {
    failures.push(`Profile value must be non-negative: ${path.join(".")}.`);
    return null;
  }
  return value;
};

const budgetNumeric = (budget, path, failures) => {
  const value = valueAt(budget, path);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    failures.push(`Budget must declare a finite non-negative value for ${path.join(".")}.`);
    return null;
  }
  return value;
};

const requireMaximum = (actual, maximum, label, failures) => {
  if (actual > maximum) failures.push(`${label} was ${actual}, above its ${maximum} budget.`);
};

const requireMinimum = (actual, minimum, label, failures) => {
  if (actual < minimum) failures.push(`${label} was ${actual}, below its ${minimum} requirement.`);
};

export const validateLibraryProfileBudget = (budget) => {
  const failures = [];
  if (budget?.schemaVersion !== 1) {
    failures.push("Library profile budget must declare schemaVersion 1.");
  }

  const projectCount = budgetNumeric(budget, ["fixture", "projectCount"], failures);
  const viewportWidth = budgetNumeric(budget, ["fixture", "viewport", "width"], failures);
  const viewportHeight = budgetNumeric(budget, ["fixture", "viewport", "height"], failures);
  if (projectCount !== null && (!Number.isInteger(projectCount) || projectCount < 1)) {
    failures.push("Budget fixture.projectCount must be a positive integer.");
  }
  for (const [label, value] of [["fixture.viewport.width", viewportWidth], ["fixture.viewport.height", viewportHeight]]) {
    if (value !== null && (!Number.isInteger(value) || value < 1)) {
      failures.push(`Budget ${label} must be a positive integer.`);
    }
  }

  budgetNumeric(budget, ["timings", "maximumLibraryStatusReadyAfterSignInMs"], failures);
  budgetNumeric(budget, ["timings", "maximumFullScrollTraversalMs"], failures);
  for (const section of ["initial", "afterScroll"]) {
    for (const metric of [
      "maximumResourceCount",
      "maximumResourceTransferBytes",
      "maximumUsedHeapBytes",
      "maximumLongTaskCount",
      "maximumLongTaskDurationMs"
    ]) {
      budgetNumeric(budget, [section, metric], failures);
    }
  }

  budgetNumeric(budget, ["initial", "maximumIframeRequestCount"], failures);
  const minimumAfterScrollIframes = budgetNumeric(budget, ["afterScroll", "minimumIframeRequestCount"], failures);
  const maximumAfterScrollIframes = budgetNumeric(budget, ["afterScroll", "maximumIframeRequestCount"], failures);
  if (minimumAfterScrollIframes !== null && maximumAfterScrollIframes !== null && minimumAfterScrollIframes > maximumAfterScrollIframes) {
    failures.push("Budget afterScroll.minimumIframeRequestCount cannot exceed afterScroll.maximumIframeRequestCount.");
  }
  return failures;
};

const validateMetrics = (report, budget, section, failures) => {
  const metrics = valueAt(report, [section]);
  if (metrics === null || typeof metrics !== "object") {
    failures.push(`Missing ${section} metrics.`);
    return;
  }

  const expectedProjectCount = budget.fixture.projectCount;
  const cardCount = nonNegativeNumeric(metrics, ["projectCardCount"], failures);
  const iframeElementCount = nonNegativeNumeric(metrics, ["iframeElementCount"], failures);
  if (cardCount !== null && cardCount !== expectedProjectCount) {
    failures.push(`${section} project-card count was ${cardCount}, expected ${expectedProjectCount}.`);
  }
  if (iframeElementCount !== null && iframeElementCount !== expectedProjectCount) {
    failures.push(`${section} iframe-element count was ${iframeElementCount}, expected ${expectedProjectCount}.`);
  }

  const resourceCount = nonNegativeNumeric(metrics, ["resourceCount"], failures);
  const transferBytes = nonNegativeNumeric(metrics, ["resourceTransferBytes"], failures);
  const usedHeap = nonNegativeNumeric(metrics, ["heapBytes", "used"], failures);
  const longTaskCount = nonNegativeNumeric(metrics, ["longTaskCount"], failures);
  const longTaskDuration = nonNegativeNumeric(metrics, ["longTaskDurationMs"], failures);
  // A missing initiator count is not zero requests. Treat it as a failed
  // measurement so a browser/API change cannot make the initial lazy-load
  // budget pass simply by omitting that telemetry field.
  const requestCount = nonNegativeNumeric(metrics, ["resourceInitiators", "iframe"], failures);

  if (resourceCount !== null) requireMaximum(resourceCount, budget[section].maximumResourceCount, `${section} resource count`, failures);
  if (transferBytes !== null) requireMaximum(transferBytes, budget[section].maximumResourceTransferBytes, `${section} resource transfer bytes`, failures);
  if (usedHeap !== null) requireMaximum(usedHeap, budget[section].maximumUsedHeapBytes, `${section} used heap bytes`, failures);
  if (longTaskCount !== null) requireMaximum(longTaskCount, budget[section].maximumLongTaskCount, `${section} long-task count`, failures);
  if (longTaskDuration !== null) requireMaximum(longTaskDuration, budget[section].maximumLongTaskDurationMs, `${section} long-task duration`, failures);
  if (requestCount !== null) {
    requireMaximum(requestCount, budget[section].maximumIframeRequestCount, `${section} preview-iframe requests`, failures);
    if ("minimumIframeRequestCount" in budget[section]) {
      requireMinimum(requestCount, budget[section].minimumIframeRequestCount, `${section} preview-iframe requests`, failures);
    }
  }
};

export const validateLibraryProfile = (report, budget) => {
  const failures = validateLibraryProfileBudget(budget);
  if (failures.length > 0) return failures;
  if (report?.fixture?.projectCount !== budget?.fixture?.projectCount) {
    failures.push(`Profile fixture has ${report?.fixture?.projectCount ?? "no"} projects; budget requires ${budget?.fixture?.projectCount ?? "a configured"} projects.`);
  }

  const viewport = report?.environment?.viewport;
  if (viewport?.width !== budget?.fixture?.viewport?.width || viewport?.height !== budget?.fixture?.viewport?.height) {
    failures.push(`Profile viewport was ${viewport?.width ?? "?"}x${viewport?.height ?? "?"}; budget requires ${budget?.fixture?.viewport?.width ?? "?"}x${budget?.fixture?.viewport?.height ?? "?"}.`);
  }

  const ready = nonNegativeNumeric(report, ["timings", "libraryReadyAfterSignInMs"], failures);
  const traversal = nonNegativeNumeric(report, ["timings", "fullScrollTraversalMs"], failures);
  if (ready !== null) requireMaximum(ready, budget.timings.maximumLibraryStatusReadyAfterSignInMs, "Library status-ready time", failures);
  if (traversal !== null) requireMaximum(traversal, budget.timings.maximumFullScrollTraversalMs, "Full scroll traversal time", failures);

  validateMetrics(report, budget, "initial", failures);
  validateMetrics(report, budget, "afterScroll", failures);
  return failures;
};

export const assertLibraryProfileWithinBudget = (report, budget) => {
  const failures = validateLibraryProfile(report, budget);
  if (failures.length > 0) {
    throw new Error([
      "100-project library performance budget exceeded.",
      ...failures,
      "Capture a Playwright trace, identify the responsible route or request, and either fix the regression or approve a documented replacement budget with equivalent evidence."
    ].join(" "));
  }
};
