import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getDatabase } from "../db/client";
import { createAuth } from "./config";
import { readAccountIdentity, readAccountSession, readAccountWorldSession } from "./session";

export function getAuth() { return createAuth(getDatabase()); }

export const getCurrentAccountIdentity = cache(async () => {
  return readAccountIdentity(await headers(), getDatabase);
});

export const getCurrentWorldSession = cache(async () => {
  return readAccountWorldSession(await headers(), getDatabase);
});

export async function getCurrentWorldUser() {
  return (await getCurrentWorldSession())?.user ?? null;
}

export const getCurrentUserWithSession = cache(async () => {
  return readAccountSession(await headers(), getDatabase);
});

export async function getCurrentUser() {
  return (await getCurrentUserWithSession())?.user ?? null;
}
