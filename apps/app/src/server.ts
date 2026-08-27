import { createDatabase } from "./db/client.js";
import { PostgresAssetRepository } from "./db/asset-repository.js";
import { PostgresProjectRepository } from "./db/project-repository.js";
import { createApp } from "./app.js";
import { AuthService } from "./services/auth-service.js";
import { AssetService } from "./services/asset-service.js";
import { ProjectService } from "./services/project-service.js";
import { S3ObjectStorage } from "./storage/object-storage.js";
import { loadViewerRuntimeAsset } from "./viewer-runtime-asset.js";

const connectionString = requiredEnvironment("DATABASE_URL");
const sessionSecret = requiredEnvironment("SESSION_SECRET");
const port = Number(process.env.APP_PORT ?? "3000");
const { db, pool } = createDatabase(connectionString);
const viewerRuntime = await loadViewerRuntimeAsset();
const assets = new AssetService(new PostgresAssetRepository(db), new S3ObjectStorage({
  endpoint: requiredEnvironment("S3_ENDPOINT"),
  region: process.env.S3_REGION ?? "us-east-1",
  bucket: process.env.S3_BUCKET ?? "steadymag-media",
  accessKeyId: requiredEnvironment("S3_ACCESS_KEY_ID"),
  secretAccessKey: requiredEnvironment("S3_SECRET_ACCESS_KEY"),
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false"
}));
await assets.ensureStorage();
const app = await createApp({
  auth: new AuthService(db),
  assets,
  projects: new ProjectService(new PostgresProjectRepository(db), assets),
  sessionSecret,
  cookieSecure: process.env.COOKIE_SECURE === "true",
  publicViewerOrigin: process.env.PUBLIC_VIEWER_ORIGIN ?? "http://viewer.localhost",
  viewerRuntime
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
