import { createDatabase } from "./db/client.js";
import { PostgresProjectRepository } from "./db/project-repository.js";
import { createApp } from "./app.js";
import { AuthService } from "./services/auth-service.js";
import { ProjectService } from "./services/project-service.js";

const connectionString = requiredEnvironment("DATABASE_URL");
const sessionSecret = requiredEnvironment("SESSION_SECRET");
const port = Number(process.env.APP_PORT ?? "3000");
const { db, pool } = createDatabase(connectionString);
const app = await createApp({
  auth: new AuthService(db),
  projects: new ProjectService(new PostgresProjectRepository(db)),
  sessionSecret,
  cookieSecure: process.env.COOKIE_SECURE === "true",
  publicViewerOrigin: process.env.PUBLIC_VIEWER_ORIGIN ?? "http://viewer.localhost"
});

const stop = async (): Promise<void> => {
  await app.close();
  await pool.end();
};
process.once("SIGINT", () => void stop());
process.once("SIGTERM", () => void stop());

await app.listen({ host: "0.0.0.0", port });

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}
