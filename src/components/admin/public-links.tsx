import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { CopyField } from "./kit";

/** Server component: public form links with QR codes rendered on the server. */
export async function PublicLinks({ baseUrl, slug, enabled, giving = false, memberApp = false }: { baseUrl: string; slug: string; enabled: boolean; giving?: boolean; memberApp?: boolean }) {
  const links = [
    { key: "connect", title: "Connect card", description: "For visitors on Sunday. Starts their follow-up journey.", url: `${baseUrl}/c/${slug}/connect` },
    { key: "prayer", title: "Prayer request", description: "Anyone can share a request — anonymously if they wish.", url: `${baseUrl}/c/${slug}/prayer` },
    ...(memberApp ? [{ key: "members", title: "Member app", description: "Members sign in with a code to see news, events, their groups, prayer and giving.", url: `${baseUrl}/m/${slug}` }] : []),
    ...(giving ? [{ key: "give", title: "Give online", description: "Tithes and offerings, paid into your church's own Paystack.", url: `${baseUrl}/c/${slug}/give` }] : []),
  ];
  const withQr = await Promise.all(
    links.map(async (l) => ({
      ...l,
      svg: await QRCode.toString(l.url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f1412", light: "#ffffff" } }),
    })),
  );
  return (
    <div className="flex flex-col gap-4">
      {!enabled && (
        <p className="rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">Public forms are currently turned off. Turn them on in Settings above for these links to accept responses.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {withQr.map((l) => (
          <Card key={l.key} className="flex flex-col gap-4 p-5">
            <div className="flex items-start gap-4">
              <div
                className="size-28 shrink-0 rounded-md border border-sand-200 bg-surface p-1 [&_svg]:size-full"
                role="img"
                aria-label={`QR code for the ${l.title.toLowerCase()} link`}
                dangerouslySetInnerHTML={{ __html: l.svg }}
              />
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold">{l.title}</h3>
                <p className="mt-1 text-[13px] text-sand-500">{l.description}</p>
                <a
                  href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(l.svg)}`}
                  download={`${slug}-${l.key}-qr.svg`}
                  className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald-700 hover:underline"
                >
                  <Download className="size-3.5" /> Download QR (SVG)
                </a>
              </div>
            </div>
            <CopyField value={l.url} label={`${l.title} link`} />
          </Card>
        ))}
      </div>
    </div>
  );
}
