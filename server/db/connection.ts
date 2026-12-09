import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";

const databaseGlobal = globalThis as typeof globalThis & { melifeDatabase?: PrismaClient };

function readPoolMax(): number {
  const raw = process.env.DB_POOL_MAX;
  if (!raw) return 5;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? Math.min(parsed, 20) : 5;
}

/** Each Node process owns a bounded pool. Import client.ts from Next.js server code. */
export function createDatabase(connectionString: string) {
  const url = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  const adapter = new PrismaPg({
    connectionString,
    max: readPoolMax(),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    query_timeout: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  // Callers handle failures; do not automatically log queries or personal data.
  return new PrismaClient({ adapter, log: [], errorFormat: "minimal" });
}

/** Process-wide shared pool used by both Next.js and the custom WebSocket server. */
export function getSharedDatabase(): PrismaClient {
  if (databaseGlobal.melifeDatabase) return databaseGlobal.melifeDatabase;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to access the database.");
  databaseGlobal.melifeDatabase = createDatabase(url);
  return databaseGlobal.melifeDatabase;
}

export async function disconnectSharedDatabase(): Promise<void> {
  const database = databaseGlobal.melifeDatabase;
  if (!database) return;
  databaseGlobal.melifeDatabase = undefined;
  await database.$disconnect();
}
