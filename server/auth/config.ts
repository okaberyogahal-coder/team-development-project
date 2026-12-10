import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { MIN_PASSWORD_LENGTH } from "../../shared/auth/validation";

export function authOrigins() {
  const configured = process.env.BETTER_AUTH_URL || "http://localhost:3002";
  const url = new URL(configured);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Authentication requires HTTPS outside localhost.");
  }
  const origins = [url.origin];
  if (local) {
    for (const hostname of ["localhost", "127.0.0.1"]) {
      const alias = new URL(url.origin);
      alias.hostname = hostname;
      origins.push(alias.origin);
    }
  }
  return { baseURL: url.origin, origins: [...new Set(origins)], secure: url.protocol === "https:" };
}

const defaultTrustedProxies = [
  "10.0.0.0/8",
  "100.64.0.0/10",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  "::1/128",
  "fc00::/7",
];

export function readTrustedProxies() {
  const extra = (process.env.TRUSTED_PROXIES || "")
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean);
  return extra.length ? [...new Set([...defaultTrustedProxies, ...extra])] : defaultTrustedProxies;
}

type CachedAuth = { key: string; instance: ReturnType<typeof createAuthInstance> };
const authCache = new WeakMap<object, CachedAuth>();

function createAuthInstance(
  database: PrismaClient | Prisma.TransactionClient,
  transaction: boolean,
  secret: string,
  baseURL: string,
  origins: string[],
  secure: boolean,
  trustedProxies: string[],
) {
  return betterAuth({
    appName: "ミライフ",
    baseURL,
    secret,
    trustedOrigins: origins,
    database: prismaAdapter(database, { provider: "postgresql", transaction }),
    user: {
      modelName: "User",
      additionalFields: {
        status: { type: "string", input: false },
        deletedAt: { type: "date", input: false },
      },
    },
    account: { modelName: "AuthAccount" },
    verification: { modelName: "AuthVerification" },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: false,
    },
    session: {
      modelName: "AuthSession",
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true, storage: "database", modelName: "AuthRateLimit", window: 60, max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 30 },
        // Keep Better Auth's table pruner cutoff >= 600s so shared signup buckets are not pruned early.
        "/sign-up/email": { window: 600, max: 30 },
      },
    },
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "melife",
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
        trustedProxies,
      },
    },
    databaseHooks: {
      session: {
        create: { before: async session => {
          const user = await database.user.findUnique({ where: { id: session.userId }, select: { status: true, deletedAt: true } });
          if (!user || user.deletedAt || user.status === "SUSPENDED") {
            throw new APIError("UNAUTHORIZED", { message: "ログインできません。" });
          }
        } },
        update: { before: async session => {
          if (!session.userId) return;
          const user = await database.user.findUnique({ where: { id: session.userId }, select: { status: true, deletedAt: true } });
          if (!user || user.deletedAt || user.status === "SUSPENDED") return false;
        } },
      },
    },
    logger: { disabled: true },
  });
}

export function createAuth(database: PrismaClient | Prisma.TransactionClient, transaction = true) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set BETTER_AUTH_SECRET to a random value of at least 32 characters.");
  const { baseURL, origins, secure } = authOrigins();
  const trustedProxies = readTrustedProxies();
  if (!transaction) return createAuthInstance(database, false, secret, baseURL, origins, secure, trustedProxies);
  const key = `${baseURL}\0${secret}\0${trustedProxies.join(",")}`;
  const cached = authCache.get(database);
  if (cached && cached.key === key) return cached.instance;
  const instance = createAuthInstance(database, true, secret, baseURL, origins, secure, trustedProxies);
  authCache.set(database, { key, instance });
  return instance;
}
