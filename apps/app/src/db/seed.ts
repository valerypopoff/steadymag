import { createDatabase } from "./client.js";
import { AuthService } from "../services/auth-service.js";
import { PostgresProjectRepository } from "./project-repository.js";
import { ProjectService } from "../services/project-service.js";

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
const projects = new ProjectService(new PostgresProjectRepository(db));

try {
  if (!await auth.canBootstrap()) {
    throw new Error("Database already has an owner; refusing to seed another one");
  }
  const identity = await auth.bootstrap({ email, password, workspaceName: "SteadyMag workspace" });
  await projects.createSeededProject(identity.workspaceId);
  console.log("Seeded owner and Field Notes project.");
} finally {
  await pool.end();
}
