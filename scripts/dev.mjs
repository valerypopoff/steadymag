import { spawn, spawnSync } from "node:child_process";
import { developmentComposeArgs, findDockerCompose } from "./docker-compose-command.mjs";

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const useWindowsShell = process.platform === "win32";
const dockerCompose = findDockerCompose();
const appPort = process.env.APP_PORT ?? "3000";
const appOrigin = process.env.STEADYMAG_APP_ORIGIN ?? `http://localhost:${appPort}`;
const developmentEnvironment = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://steadymag:steadymag-development-only@127.0.0.1:55432/steadymag",
  SESSION_SECRET: process.env.SESSION_SECRET ?? "steadymag-local-development-session-secret-change-before-shared-use",
  APP_PORT: appPort,
  COOKIE_SECURE: process.env.COOKIE_SECURE ?? "false",
  PUBLIC_VIEWER_ORIGIN: process.env.PUBLIC_VIEWER_ORIGIN ?? appOrigin,
  STEADYMAG_APP_ORIGIN: appOrigin,
  S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://127.0.0.1:58333",
  S3_REGION: process.env.S3_REGION ?? "us-east-1",
  S3_BUCKET: process.env.S3_BUCKET ?? "steadymag-media",
  S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID ?? "admin",
  S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY ?? "admin",
  S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE ?? "true"
};

const developmentChildren = [];
let stopping = false;

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => stopChildren());
}

try {
  await runChecked(dockerCompose.command, [...dockerCompose.args, ...developmentComposeArgs("up", "-d", "--wait")], "Starting development services");
  await runChecked(pnpm, ["-r", "--workspace-concurrency=1", "build"], "Building workspace dependencies");
  await runChecked(pnpm, ["--filter", "@steadymag/app", "db:migrate"], "Applying database migrations");

  developmentChildren.push(
    start(pnpm, ["--filter", "@steadymag/app", "dev"], "App"),
    start(pnpm, ["--filter", "@steadymag/studio", "dev"], "Studio")
  );
  console.log("\nSteadyMag development is ready:");
  console.log("  Studio: http://localhost:5173");
  console.log(`  Viewer: ${appOrigin}/p/field-notes\n`);

  const result = await Promise.race(developmentChildren.map((child) => waitForClose(child)));
  if (!stopping) {
    throw new Error(`${result.label} stopped unexpectedly (${formatResult(result)})`);
  }
} catch (error) {
  if (!stopping) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
} finally {
  stopChildren();
}

function start(command, args, label) {
  const child = spawn(command, args, {
    env: developmentEnvironment,
    shell: useWindowsShell,
    stdio: "inherit"
  });
  child.label = label;
  return child;
}

async function runChecked(command, args, label) {
  const child = start(command, args, label);
  const result = await waitForClose(child);
  if (result.code !== 0 || result.signal) {
    throw new Error(`${label} failed (${formatResult(result)})`);
  }
}

function waitForClose(child) {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ label: child.label, code, signal }));
  });
}

function stopChildren() {
  if (stopping) return;
  stopping = true;
  for (const child of developmentChildren) {
    if (child.killed || child.pid === undefined) continue;
    if (process.platform === "win32") {
      // pnpm.cmd runs beneath cmd.exe on Windows. Killing only that wrapper can
      // orphan tsx/vite and make the next `npm run dev` fail on occupied ports.
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  }
}

function formatResult(result) {
  return result.signal ? `signal ${result.signal}` : `exit code ${result.code}`;
}
