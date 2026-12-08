import "server-only";
import type { PrismaClient } from "../../generated/prisma/client";
import { getSharedDatabase } from "./connection";

/** Lazy initialization keeps static builds independent of live database credentials. */
export function getDatabase(): PrismaClient {
  return getSharedDatabase();
}
