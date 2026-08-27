import { spawnSync } from "node:child_process";
import { composeSpawnOptions, developmentComposeArgs, findDockerCompose } from "./docker-compose-command.mjs";

const dockerCompose = findDockerCompose();
const result = spawnSync(
  dockerCompose.command,
  [...dockerCompose.args, ...developmentComposeArgs("down")],
  composeSpawnOptions
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
