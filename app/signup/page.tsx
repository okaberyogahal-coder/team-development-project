import type { Metadata } from "next";
import { AuthShell } from "../components/AuthShell";
import { SignupForm } from "../components/SignupForm";
import { getCurrentUser } from "../../server/auth/server";
import { redirect } from "next/navigation";
import { accountDestination, accountDestinationHref, accountDestinationLabel, accountFlowHref, profileReturn } from "../../shared/account-navigation";
export const metadata: Metadata = { title: "アカウント作成 | ミライフ ME LIFE" };
export default async function SignupPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const query = await searchParams;
  const next = accountDestination(query.next);
  const after = profileReturn(query.after);
  if (await getCurrentUser()) redirect(accountDestinationHref(next ?? 'account', after));
  const destination = next ?? 'plaza';
  return <AuthShell><SignupForm
    destinationHref={accountDestinationHref(destination, after)}
    destinationLabel={accountDestinationLabel(destination)}
    loginHref={accountFlowHref('/login', next, after)}
    registeredLoginHref={accountFlowHref('/login', destination, after)}
  /></AuthShell>;
}
