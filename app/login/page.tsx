import type { Metadata } from "next";
import { AuthShell } from "../components/AuthShell";
import { LocalDemoLoginForm } from "../components/LocalDemoLoginForm";
import { LoginForm } from "../components/LoginForm";
import { getCurrentUser } from "../../server/auth/server";
import { redirect } from "next/navigation";
import { accountDestination, accountDestinationHref, accountFlowHref, profileReturn } from "../../shared/account-navigation";
export const metadata: Metadata = { title: "ログイン | ミライフ ME LIFE" };
export default async function LoginPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const query = await searchParams;
  const next = accountDestination(query.next);
  if (process.env.NODE_ENV === "development" && process.env.MILIFE_AI_NAVI_DEMO === "local") {
    return <AuthShell><LocalDemoLoginForm returnToNavi={next === "ai-navi" || next === "plaza-navi"} /></AuthShell>;
  }
  const after = profileReturn(query.after);
  const destination = accountDestinationHref(next ?? 'account', after);
  if (await getCurrentUser()) redirect(destination);
  return <AuthShell><LoginForm destination={destination} signupHref={accountFlowHref('/signup', next, after)} /></AuthShell>;
}
