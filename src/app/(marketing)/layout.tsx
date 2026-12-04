import { MarketingFooter } from "@/components/marketing/footer";
import { MarketingNav } from "@/components/marketing/nav";
import { SessionProvider } from "@/components/marketing/session";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <div className="min-h-dvh bg-ivory text-ink">
        <a
          href="#content"
          className="theme-light sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-ivory"
        >
          Skip to content
        </a>
        <MarketingNav />
        <main id="content" className="overflow-x-clip">
          {children}
        </main>
        <MarketingFooter />
      </div>
    </SessionProvider>
  );
}
