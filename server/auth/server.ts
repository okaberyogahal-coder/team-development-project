import "server-only";
import { headers } from "next/headers";
import { getDatabase } from "../db/client";
import { createAuth } from "./config";
import { readAccountSession } from "./session";

export function getAuth() { return createAuth(getDatabase()); }

export async function getCurrentUserWithSession() {
  return readAccountSession(await headers(), getDatabase);
}

export async function getCurrentUser() {
  return (await getCurrentUserWithSession())?.user ?? null;
}
