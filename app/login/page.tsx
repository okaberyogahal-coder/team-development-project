import type { Metadata } from "next";
import { AuthShell } from "../components/AuthShell";
import { LocalDemoLoginForm } from "../components/LocalDemoLoginForm";
import { LoginForm } from "../components/LoginForm";
import { getCurrentUser } from "../../server/auth/server";
import { redirect } from "next/navigation";
export const metadata: Metadata = { title: "ログイン | ミライフ ME LIFE" };
export default async function LoginPage({searchParams}: {searchParams: Promise<{next?: string}>}) {
  const {next} = await searchParams;
  if (process.env.NODE_ENV === "development" && process.env.MILIFE_AI_NAVI_DEMO === "local") {
    return <AuthShell><LocalDemoLoginForm returnToNavi={next === "ai-navi"} /></AuthShell>;
  }
  const destination = next === "plaza-navi" ? "/plaza?navi=1" : next === "ai-navi" ? "/ai-navi" : undefined;
  if (await getCurrentUser()) redirect(destination ?? "/account");
  return <AuthShell><LoginForm destination={destination} /></AuthShell>;
}
