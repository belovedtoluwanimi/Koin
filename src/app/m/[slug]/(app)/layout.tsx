import { redirect } from "next/navigation";
import { MemberNav } from "@/components/member/nav";
import { getMember } from "@/server/member/auth";

/** Every page in here needs a signed-in member of this church. */
export default async function MemberAppLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(await getMember(slug))) redirect(`/m/${slug}/login`);
  return (
    <>
      <main className="flex-1 pt-8 pb-28">{children}</main>
      <MemberNav slug={slug} />
    </>
  );
}
