import { Fragment, type ReactNode } from "react";

type Parts = Record<string, ReactNode | ((chunk: ReactNode) => ReactNode)>;

const TOKEN = /<(\w+)>([\s\S]*?)<\/\1>|\{(\w+)\}/g;

/**
 * Renders a message with styled pieces and React values in it, so translations keep their own word order:
 * rich("Welcome to <em>{name}.</em>", { name: church, em: (c) => <em>{c}</em> }).
 * Works in server and client components. Pass the raw message (t(key) without vars keeps the placeholders).
 */
export function rich(template: string, parts: Parts): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of template.matchAll(TOKEN)) {
    if (m.index > last) out.push(template.slice(last, m.index));
    const [, tag, inner, name] = m;
    if (tag) {
      const p = parts[tag];
      const content = rich(inner ?? "", parts);
      out.push(<Fragment key={i++}>{typeof p === "function" ? p(content) : content}</Fragment>);
    } else if (name) {
      const p = parts[name];
      out.push(<Fragment key={i++}>{p === undefined ? m[0] : typeof p === "function" ? p(name) : p}</Fragment>);
    }
    last = m.index + m[0].length;
  }
  if (last < template.length) out.push(template.slice(last));
  return out.length === 1 ? out[0] : out;
}
