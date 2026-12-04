import { Fragment, type ReactNode } from "react";

const URL_RE = /(https?:\/\/[^\s]+)/g;

/** WhatsApp-style formatting: *bold*, _italic_, and links. Text only, so nothing a user types can become HTML. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(URL_RE).forEach((part, i) => {
    if (i % 2 === 1) {
      const clean = part.replace(/[).,!?]+$/, "");
      out.push(
        <a key={`${key}-u${i}`} href={clean} target="_blank" rel="noopener noreferrer" className="break-all text-emerald-700 underline">
          {clean}
        </a>,
        part.slice(clean.length),
      );
      return;
    }
    part.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).forEach((seg, j) => {
      if (/^\*[^*]+\*$/.test(seg)) out.push(<strong key={`${key}-b${i}-${j}`}>{seg.slice(1, -1)}</strong>);
      else if (/^_[^_]+_$/.test(seg)) out.push(<em key={`${key}-i${i}-${j}`}>{seg.slice(1, -1)}</em>);
      else if (seg) out.push(seg);
    });
  });
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <div className={className}>
      {paragraphs.map((p, i) => (
        <p key={i} className={i ? "mt-3" : undefined}>
          {p.split("\n").map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(line, `${i}-${j}`)}
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}
