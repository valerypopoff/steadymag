import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import { chromium } from "@playwright/test";

import { assertLibraryProfileWithinBudget, validateLibraryProfileBudget } from "./library-profile-budget.mjs";

const baseUrl = process.env.STEADYMAG_PROFILE_BASE_URL ?? "http://studio.localhost:8082";
const requestedProjectCount = Number.parseInt(process.env.STEADYMAG_PROFILE_PROJECT_COUNT ?? "100", 10);
const outputPath = resolve(process.env.STEADYMAG_PROFILE_OUTPUT ?? "performance/baselines/library-100-local.json");
const budgetPath = resolve(process.env.STEADYMAG_PROFILE_BUDGET ?? "performance/baselines/library-100-budget.json");
const tracePath = outputPath.replace(/\.json$/i, ".trace.zip");
const localHostnames = new Set(["localhost", "127.0.0.1", "[::1]"]);
const budget = JSON.parse(readFileSync(budgetPath, "utf8"));
const budgetProjectCount = budget?.fixture?.projectCount;
const budgetValidationFailures = validateLibraryProfileBudget(budget);

if (!Number.isInteger(requestedProjectCount) || requestedProjectCount < 1) {
  throw new Error("STEADYMAG_PROFILE_PROJECT_COUNT must be a positive integer.");
}
if (budgetValidationFailures.length > 0) {
  throw new Error(`Invalid library profile budget at ${budgetPath}: ${budgetValidationFailures.join(" ")}`);
}
if (requestedProjectCount !== budgetProjectCount) {
  throw new Error(`The ${budgetProjectCount}-project budget cannot validate a ${requestedProjectCount}-project profile. Supply a matching STEADYMAG_PROFILE_BUDGET before starting the disposable stack.`);
}

const profileTarget = new URL(baseUrl);
if (!localHostnames.has(profileTarget.hostname.toLowerCase()) && !profileTarget.hostname.endsWith(".localhost")) {
  throw new Error("The library profiler only runs against a local disposable target. Do not point it at a shared or remote instance.");
}

const profileRunId = `profile-${Date.now().toString(36)}`;
const email = `${profileRunId}@steadymag.invalid`;
const password = "steadymag-profile-password";

const request = async (path, init = {}) => fetch(new URL(path, baseUrl), init);
const json = async (response, action) => {
  if (!response.ok) throw new Error(`${action} failed (${response.status}): ${await response.text()}`);
  return response.json();
};

const bootstrap = async () => {
  const availability = await json(await request("/api/bootstrap-available"), "Read bootstrap availability");
  if (availability.available !== true) {
    throw new Error("The profile target already has an owner. Start a fresh `steadymag-profile` Compose stack; this script never mutates a human-owned workspace.");
  }
  const response = await request("/api/bootstrap", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, workspaceName: "Profile workspace" })
  });
  await json(response, "Bootstrap profile workspace");
  const setCookie = response.headers.get("set-cookie");
  const session = setCookie?.match(/steadymag_session=([^;]+)/)?.[1];
  if (!session) throw new Error("Bootstrap profile workspace did not return a session cookie.");
  return `steadymag_session=${session}`;
};

const createProjects = async (cookie) => {
  const headers = { "content-type": "application/json", cookie };
  for (let index = 2; index <= requestedProjectCount; index += 1) {
    await json(await request("/api/projects", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: `Profile project ${String(index).padStart(3, "0")}`, collectionId: null })
    }), `Create profile project ${index}`);
  }
  return json(await request("/api/projects", { headers: { cookie } }), "Read profile project list");
};

// Refuse a nonfresh target before starting a browser or producing an artifact.
// The profile uses normal creation routes only after that guard succeeds.
const cookie = await bootstrap();
const projects = await createProjects(cookie);
if (!Array.isArray(projects.projects) || projects.projects.length !== requestedProjectCount) {
  throw new Error(`Expected ${requestedProjectCount} profile projects, received ${Array.isArray(projects.projects) ? projects.projects.length : "an invalid response"}.`);
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ colorScheme: "light", deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });
  let tracing = false;
  try {
    await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
    tracing = true;
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__steadymagProfileLongTasks = [];
    try {
      new PerformanceObserver((entries) => {
        window.__steadymagProfileLongTasks.push(...entries.getEntries().map((entry) => ({ duration: entry.duration, startTime: entry.startTime })));
      }).observe({ type: "longtask", buffered: true });
    } catch {
      // Long Tasks is a diagnostic enhancement, not a requirement for the
      // profile to run on every Chromium build.
    }
  });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  const navigationStart = performance.now();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Your projects" }).waitFor();
  await page.getByRole("status").filter({ hasText: `${requestedProjectCount} projects in this workspace.` }).waitFor();
  const libraryReadyAfterSignInMs = performance.now() - navigationStart;
  // Capture the settled lazy-load window rather than an arbitrary point in the
  // browser's frame scheduling queue. Interaction timing remains separate.
  await page.waitForLoadState("networkidle");
  const initial = await page.evaluate(readProfileMetrics);

  const scrollStart = performance.now();
  const scrollHeight = await page.evaluate(() => document.scrollingElement?.scrollHeight ?? 0);
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  for (let top = 0; top < scrollHeight; top += Math.max(1, Math.floor(viewportHeight * 0.8))) {
    await page.evaluate((targetTop) => window.scrollTo(0, targetTop), top);
    await page.waitForTimeout(175);
  }
  const scrollTraversalMs = performance.now() - scrollStart;
  const afterScroll = await page.evaluate(readProfileMetrics);

  const report = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    profileRunId,
    environment: {
      baseUrl,
      browser: browser.version(),
      userAgent: await page.evaluate(() => navigator.userAgent),
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1
    },
    fixture: {
      projectCount: projects.projects.length,
      projectComposition: "1 seeded Field Notes project plus 99 blank projects",
      cleanup: "docker compose -p steadymag-profile -f compose.yaml -f compose.profile.yaml down -v"
    },
    budgetFile: basename(budgetPath),
    timings: {
      libraryReadyAfterSignInMs: Math.round(libraryReadyAfterSignInMs),
      fullScrollTraversalMs: Math.round(scrollTraversalMs)
    },
    initial,
    afterScroll,
    cpu: {
      directBrowserCpuPercent: null,
      rationale: "The browser exposes no portable in-page CPU-percent API; the raw Playwright trace records browser work for inspection."
    },
    traceFile: basename(tracePath)
  };
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  assertLibraryProfileWithinBudget(report, budget);
  console.log(`Wrote workspace profile to ${outputPath}`);
  } finally {
    if (tracing) {
      mkdirSync(dirname(tracePath), { recursive: true });
      await context.tracing.stop({ path: tracePath });
    }
    await context.close();
  }
} finally {
  await browser.close();
}

function readProfileMetrics() {
  const resources = performance.getEntriesByType("resource").map((entry) => ({
    initiatorType: entry.initiatorType,
    name: entry.name,
    transferSize: entry.transferSize
  }));
  const memory = performance.memory;
  const longTasks = window.__steadymagProfileLongTasks ?? [];
  return {
    projectCardCount: document.querySelectorAll(".project-card").length,
    iframeElementCount: document.querySelectorAll(".project-thumbnail iframe").length,
    resourceCount: resources.length,
    resourceTransferBytes: resources.reduce((total, entry) => total + entry.transferSize, 0),
    resourceInitiators: resources.reduce((counts, entry) => ({
      ...counts,
      [entry.initiatorType]: (counts[entry.initiatorType] ?? 0) + 1
    }), {}),
    heapBytes: memory ? { used: memory.usedJSHeapSize, total: memory.totalJSHeapSize, limit: memory.jsHeapSizeLimit } : null,
    longTaskCount: longTasks.length,
    longTaskDurationMs: Math.round(longTasks.reduce((total, entry) => total + entry.duration, 0))
  };
}
