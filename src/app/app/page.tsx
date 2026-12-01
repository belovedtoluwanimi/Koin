import { redirect } from "next/navigation";
import { listMyOrganizations, requireUserPage } from "@/server/authz/context";

/** Signed-in entry point: go to the user's church, or create one. */
export default async function AppEntry() {
  const user = await requireUserPage("/app");
  const orgs = await listMyOrganizations(user.id);
  if (orgs.length === 0) redirect("/onboarding");
  redirect(`/w/${orgs[0]!.slug}`);
}
