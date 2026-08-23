import { createDatabase } from "./client.js";
import { PostgresAssetRepository } from "./asset-repository.js";
import { AuthService } from "../services/auth-service.js";
import { PostgresProjectRepository } from "./project-repository.js";
import { AssetService } from "../services/asset-service.js";
import { ProjectService } from "../services/project-service.js";
import { S3ObjectStorage } from "../storage/object-storage.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to seed the database");
}

const email = process.env.SEED_OWNER_EMAIL;
const password = process.env.SEED_OWNER_PASSWORD;
if (!email || !password) {
  throw new Error("Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD before seeding");
}

const { db, pool } = createDatabase(connectionString);
const auth = new AuthService(db);
const assets = new AssetService(new PostgresAssetRepository(db), new S3ObjectStorage({
  endpoint: requiredEnvironment("S3_ENDPOINT"),
  region: process.env.S3_REGION ?? "us-east-1",
  bucket: process.env.S3_BUCKET ?? "steadymag-media",
  accessKeyId: requiredEnvironment("S3_ACCESS_KEY_ID"),
  secretAccessKey: requiredEnvironment("S3_SECRET_ACCESS_KEY"),
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false"
}));
const projects = new ProjectService(new PostgresProjectRepository(db), assets);

try {
  if (!await auth.canBootstrap()) {
    throw new Error("Database already has an owner; refusing to seed another one");
  }
  const identity = await auth.bootstrap({ email, password, workspaceName: "SteadyMag workspace" });
  await assets.ensureStorage();
  const seedAsset = await assets.createSeedImage(identity.workspaceId, identity.userId);
  await projects.createSeededProject(identity.workspaceId, seedAsset.assetVersionId);
  console.log("Seeded owner and Field Notes project.");
} finally {
  await pool.end();
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required to seed media storage`);
  return value;
}
