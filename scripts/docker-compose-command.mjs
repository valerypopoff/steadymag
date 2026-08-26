import { spawnSync } from "node:child_process";

const useWindowsShell = process.platform === "win32";

/**
 * Prefer Docker's Compose plugin, but support Docker Desktop installations
 * that provide the standalone binary instead.
 */
export const findDockerCompose = () => {
  const candidates = [
    { command: "docker", args: ["compose"] },
    { command: "docker-compose", args: [] }
  ];
  for (const candidate of candidates) {
    const result = spawnSync(candidate.command, [...candidate.args, "version"], {
      shell: useWindowsShell,
      stdio: "ignore"
    });
    if (result.status === 0) return candidate;
  }
  // Preserve Docker's normal diagnostic when neither supported command exists.
  return candidates[0];
};

export const composeSpawnOptions = { shell: useWindowsShell, stdio: "inherit" };
