import { getAuth } from "../../../../server/auth/server";
import { getDatabase } from "../../../../server/db/client";
import { allowAuthAttempt, authJson, checkOrigin, readAuthJson } from "../../../../server/auth/http";
import { readAccountIdentity } from "../../../../server/auth/session";
import { clearMaterialInstructorConversations } from "../../../../server/ai-instructor/pilot-store";
import { normalizeEmail } from "../../../../shared/auth/validation";

export const runtime = "nodejs";

function retryAfterHeader(response: Response) {
  return response.headers.get("retry-after") ?? response.headers.get("x-retry-after");
}

async function handler(request: Request) {
  const path = new URL(request.url).pathname;
  const signIn = path === "/api/auth/sign-in/email" && request.method === "POST";
  const signOut = path === "/api/auth/sign-out" && request.method === "POST";
  const getSession = path === "/api/auth/get-session" && request.method === "GET";
  // Sign-up must pass the atomic profile/consent workflow; other account APIs are not exposed.
  if (!signIn && !signOut && !getSession) return authJson({ message: "この操作は利用できません。" }, 404);
  if (request.method === "POST" && !checkOrigin(request)) return authJson({ message: "この画面からもう一度操作してください。" }, 403);
  try {
    let forwarded = request;
    let signedOutUserId: string | null = null;
    if (signIn) {
      let email: string;
      let password: string;
      try {
        const body = await readAuthJson(request) as Record<string, unknown>;
        email = normalizeEmail(body?.email);
        if (typeof body.password !== "string" || !body.password || body.password.length > 128) throw new Error();
        password = body.password;
      } catch { return authJson({ message: "メールアドレスまたはパスワードを確認してください。" }, 400); }
      if (!await allowAuthAttempt(getDatabase(), "signin", email, 10)) {
        return authJson({ message: "しばらく待ってから、もう一度お試しください。" }, 429, { "Retry-After": "60" });
      }
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      forwarded = new Request(request.url, { method: "POST", headers, body: JSON.stringify({ email, password }) });
    } else if (signOut) {
      // Never forward an unbounded client request body to Better Auth on sign-out.
      await request.body?.cancel().catch(() => {});
      signedOutUserId = (await readAccountIdentity(request.headers, getDatabase).catch(() => null))?.userId ?? null;
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      headers.set("content-type", "application/json");
      forwarded = new Request(request.url, { method: "POST", headers, body: "{}" });
    }
    const result = await getAuth().handler(forwarded);
    const retryAfter = retryAfterHeader(result);
    if (signIn) {
      const message = result.status === 429 ? "しばらく待ってから、もう一度お試しください。" : result.ok ? "ログインしました。" : "メールアドレスまたはパスワードを確認してください。";
      const response = authJson({ message }, result.status);
      if (retryAfter) response.headers.set("Retry-After", retryAfter);
      for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
      return response;
    }
    if (signOut && result.ok && signedOutUserId) {
      clearMaterialInstructorConversations(signedOutUserId);
    }
    // Do not expose the underlying bearer token/session object to browser JavaScript.
    if (getSession) {
      if (!result.ok) {
        return authJson(
          { message: result.status === 429 ? "しばらく待ってから、もう一度お試しください。" : "認証サービスに接続できません。しばらく待ってからお試しください。" },
          result.status === 429 ? 429 : 503,
          retryAfter ? { "Retry-After": retryAfter } : undefined,
        );
      }
      const session = await result.json() as { user?: { id: string; status?: string | null; deletedAt?: string | null } } | null;
      const forwardCookies = (response: Response) => {
        for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
        return response;
      };
      if (!session?.user) return forwardCookies(authJson({ authenticated: false }));
      let authenticated: boolean;
      if (session.user.status !== undefined) {
        authenticated = !session.user.deletedAt && session.user.status !== "SUSPENDED";
      } else {
        const user = await getDatabase().user.findUnique({ where: { id: session.user.id }, select: { deletedAt: true, status: true } });
        authenticated = Boolean(user && !user.deletedAt && user.status !== "SUSPENDED");
      }
      const response = authJson({ authenticated });
      return authenticated ? forwardCookies(response) : response;
    }
    if (retryAfter && !result.headers.has("retry-after")) result.headers.set("Retry-After", retryAfter);
    result.headers.set("Cache-Control", "no-store");
    return result;
  } catch { return authJson({ message: "認証サービスに接続できません。しばらく待ってからお試しください。" }, 503); }
}

export const GET = handler;
export const POST = handler;
