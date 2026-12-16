import { getDatabase } from "../../../../server/db/client";
import { getAuth } from "../../../../server/auth/server";
import { allowAuthAttempt, authJson, checkOrigin, clientIpFromHeaders } from "../../../../server/auth/http";

export const runtime = "nodejs";

function readDemoCredentials() {
  const email = process.env.TUTORIAL_DEMO_EMAIL?.trim() ?? "";
  const password = process.env.TUTORIAL_DEMO_PASSWORD ?? "";
  if (!email || !password) return null;
  return { email, password };
}

export async function GET() {
  return authJson({ available: readDemoCredentials() !== null });
}

export async function POST(request: Request) {
  if (!checkOrigin(request)) {
    return authJson({ message: "この画面からもう一度操作してください。" }, 403);
  }
  const credentials = readDemoCredentials();
  if (!credentials) {
    return authJson({ message: "体験用アカウントでのログインは現在設定されていません。" }, 503);
  }
  try {
    const database = getDatabase();
    const clientIp = clientIpFromHeaders(request.headers);
    if (clientIp && !await allowAuthAttempt(database, "tutorial-demo-login-ip", clientIp, 30, 600)) {
      return authJson({ message: "しばらく待ってから、もう一度お試しください。" }, 429, { "Retry-After": "600" });
    }
    const signIn = await getAuth().api.signInEmail({
      body: { email: credentials.email, password: credentials.password },
      headers: request.headers,
      asResponse: true,
    });
    if (!signIn.ok) {
      return authJson({ message: "体験アカウントでのログインに失敗しました。" }, 503);
    }
    const response = authJson({ ok: true });
    for (const cookie of signIn.headers.getSetCookie()) {
      response.headers.append("Set-Cookie", cookie);
    }
    return response;
  } catch {
    return authJson({ message: "ログイン処理を一時的に利用できません。しばらく待ってからもう一度お試しください。" }, 503);
  }
}
