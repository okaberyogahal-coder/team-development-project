import type { Metadata } from "next";
import { AuthShell } from "../components/AuthShell";
import { SignupForm } from "../components/SignupForm";
import { getCurrentAccountIdentity } from "../../server/auth/server";
import { redirect } from "next/navigation";
import { accountDestination, accountDestinationHref, accountDestinationLabel, accountFlowHref, profileReturn } from "../../shared/account-navigation";
import { materialDestination } from "../../shared/materials";
export const metadata: Metadata = { title: "アカウント作成 | ミライフ ME LIFE" };
export default async function SignupPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const query = await searchParams;
  const next = accountDestination(query.next);
  const after = profileReturn(query.after);
  const material = materialDestination(query.material, query.section, query.from);
  if (await getCurrentAccountIdentity()) redirect(accountDestinationHref(next ?? 'account', after, material));
  const destination = next ?? 'plaza';
  return <AuthShell><SignupForm
    destinationHref={accountDestinationHref(destination, after, material)}
    destinationLabel={accountDestinationLabel(destination)}
    loginHref={accountFlowHref('/login', next, after, material)}
    registeredLoginHref={accountFlowHref('/login', destination, after, material)}
  /></AuthShell>;
}
