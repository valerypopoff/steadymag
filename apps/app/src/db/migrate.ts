import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";

import { createDatabase } from "./client.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run database migrations");
}

const { db, pool } = createDatabase(connectionString);

try {
  // In development this module is src/db/migrate.ts; in Docker it is
  // dist/db/migrate.js while the checked-in SQL files remain under src/db.
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../src/db/migrations", import.meta.url)) });
  console.log("Database migrations complete.");
} finally {
  await pool.end();
}
