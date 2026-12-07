import type { Metadata } from "next";
import { SubmitButton } from "@/components/ui/form";
import { unsubscribeTarget } from "@/server/services/consent";
import { unsubscribeAction } from "./actions";

export const metadata: Metadata = { title: "Email preferences" };

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string; back?: string }> }) {
  const { token } = await params;
  const { back } = await searchParams;
  const target = await unsubscribeTarget(decodeURIComponent(token));

  if (!target) {
    return (
      <>
        <h1 className="text-[28px] font-semibold tracking-tight">This link doesn&apos;t work</h1>
        <p className="mt-1.5 text-[15px] text-sand-600">It may be incomplete. Open the unsubscribe link from the email again, or ask your church to stop emailing you.</p>
      </>
    );
  }

  if (target.done) {
    return (
      <>
        <h1 className="text-[28px] font-semibold tracking-tight">You&apos;re unsubscribed</h1>
        <p className="mt-1.5 mb-8 text-[15px] text-sand-600">
          {target.church} won&apos;t send you emails through KOIN any more, {target.name}. Changed your mind?
        </p>
        <form action={unsubscribeAction.bind(null, token, true)}>
          <SubmitButton variant="secondary">Receive emails again</SubmitButton>
        </form>
      </>
    );
  }

  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">{back ? "You'll receive emails again" : "Stop emails from your church?"}</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">
        {back
          ? `Thank you, ${target.name}. ${target.church} can email you again.`
          : `${target.name}, this stops emails from ${target.church} sent through KOIN. It doesn't remove you from the church's records.`}
      </p>
      {!back && (
        <form action={unsubscribeAction.bind(null, token, false)}>
          <SubmitButton>Unsubscribe</SubmitButton>
        </form>
      )}
    </>
  );
}
