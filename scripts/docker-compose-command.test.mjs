import { describe, expect, it } from "vitest";

import { developmentComposeArgs, findDockerCompose } from "./docker-compose-command.mjs";

describe("Docker Compose command resolution", () => {
  it("prefers Docker's Compose plugin when it is available", () => {
    const probes = [];
    const command = findDockerCompose((candidate) => {
      probes.push(candidate.command);
      return candidate.command === "docker";
    });

    expect(command).toEqual({ command: "docker", args: ["compose"] });
    expect(probes).toEqual(["docker"]);
  });

  it("falls back to the standalone Compose executable", () => {
    const command = findDockerCompose((candidate) => candidate.command === "docker-compose");
    expect(command).toEqual({ command: "docker-compose", args: [] });
  });

  it("keeps dev lifecycle actions on exactly the same named compose stack", () => {
    expect(developmentComposeArgs("up", "-d", "--wait")).toEqual([
      "-p", "steadymag-dev", "-f", "compose.dev.yaml", "up", "-d", "--wait"
    ]);
    expect(developmentComposeArgs("down")).toEqual([
      "-p", "steadymag-dev", "-f", "compose.dev.yaml", "down"
    ]);
  });
});
