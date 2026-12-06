import type { Metadata } from "next";
import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";
import { listMyOrganizations, requireUserPage } from "@/server/authz/context";
import { CreateChurchForm } from "./form";

export const metadata: Metadata = { title: "Create your church", robots: { index: false } };

export default async function OnboardingPage() {
  const user = await requireUserPage("/onboarding");
  const orgs = await listMyOrganizations(user.id);
  return (
    <div className="flex min-h-dvh flex-col bg-ivory px-5 py-8 sm:px-10">
      <KoinLogo />
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
        <p className="mb-3 text-[13px] font-medium text-emerald-700">Step 2 of 10 · Your church</p>
        <h1 className="text-[28px] font-semibold tracking-tight">Create your church workspace</h1>
        <p className="mt-1.5 mb-8 text-[15px] text-sand-600">
          A private, secure space for your team. Everything you add stays within your church.
        </p>
        <CreateChurchForm />
        {orgs.length > 0 && (
          <p className="mt-8 text-center text-sm text-sand-600">
            Or go back to{" "}
            <Link className="text-emerald-700 hover:underline" href={`/w/${orgs[0]!.slug}`}>
              {orgs[0]!.name}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
