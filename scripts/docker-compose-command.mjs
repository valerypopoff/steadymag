import { spawnSync } from "node:child_process";

const useWindowsShell = process.platform === "win32";

/**
 * Prefer Docker's Compose plugin, but support Docker Desktop installations
 * that provide the standalone binary instead.
 */
export const findDockerCompose = (probe = probeCompose) => {
  const candidates = [
    { command: "docker", args: ["compose"] },
    { command: "docker-compose", args: [] }
  ];
  for (const candidate of candidates) {
    if (probe(candidate)) return candidate;
  }
  // Preserve Docker's normal diagnostic when neither supported command exists.
  return candidates[0];
};

export const composeSpawnOptions = { shell: useWindowsShell, stdio: "inherit" };

/** Keeps every local lifecycle command pinned to the named disposable stack. */
export const developmentComposeArgs = (action, ...tail) => [
  "-p", "steadymag-dev", "-f", "compose.dev.yaml", action, ...tail
];

function probeCompose(candidate) {
  const result = spawnSync(candidate.command, [...candidate.args, "version"], {
    shell: useWindowsShell,
    stdio: "ignore"
  });
  return result.status === 0;
}
