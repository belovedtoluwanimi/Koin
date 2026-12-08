import { redirect } from "next/navigation";
import { listMyOrganizations, requireUserPage } from "@/server/authz/context";
import { myNetworks } from "@/server/services/networks";

/** Signed-in entry point: go to the user's church, or create one. */
export default async function AppEntry() {
  const user = await requireUserPage("/app");
  const orgs = await listMyOrganizations(user.id);
  if (orgs.length === 0) {
    // Someone who only runs a network (and was taken off their church's team) goes to the network.
    const [network] = await myNetworks(user.id);
    redirect(network ? `/networks/${network.slug}` : "/onboarding");
  }
  redirect(`/w/${orgs[0]!.slug}`);
}
