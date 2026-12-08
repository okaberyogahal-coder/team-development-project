import type { Metadata } from "next";
import { AuthShell } from "../components/AuthShell";
import { LocalDemoLoginForm } from "../components/LocalDemoLoginForm";
import { LoginForm } from "../components/LoginForm";
import { getCurrentAccountIdentity } from "../../server/auth/server";
import { redirect } from "next/navigation";
import { accountDestination, accountDestinationHref, accountFlowHref, profileReturn } from "../../shared/account-navigation";
import { materialDestination } from "../../shared/materials";
export const metadata: Metadata = { title: "ログイン | ミライフ ME LIFE" };
export default async function LoginPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const query = await searchParams;
  const next = accountDestination(query.next);
  if (process.env.NODE_ENV === "development" && process.env.MILIFE_AI_NAVI_DEMO === "local") {
    const instructor = query.next === "ai-instructor" && process.env.MILIFE_AI_INSTRUCTOR_DEMO === "local";
    const destination = instructor ? "/ai-instructor" : next === "ai-navi" || next === "plaza-navi" ? "/ai-navi" : "/avatar";
    return <AuthShell><LocalDemoLoginForm destination={destination} /></AuthShell>;
  }
  const after = profileReturn(query.after);
  const material = materialDestination(query.material, query.section, query.from);
  const destination = accountDestinationHref(next ?? 'account', after, material);
  if (await getCurrentAccountIdentity()) redirect(destination);
  return <AuthShell><LoginForm destination={destination} signupHref={accountFlowHref('/signup', next, after, material)} /></AuthShell>;
}
