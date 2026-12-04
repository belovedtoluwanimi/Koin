/**
 * One frame of the KOIN story film. A pure function of `t`: no hooks, no
 * effects, no CSS transitions — so the player, the reduced-motion storyboard
 * and the MP4 renderer all draw exactly the same picture for the same time.
 */
import { useId, type CSSProperties, type ReactNode } from "react";
import { DEFAULT_PATHWAY } from "@/lib/constants";
import { cn } from "@/lib/utils";
import f from "./film.module.css";
import { DURATION, GROUP_CENTER, H, MARK_GEOMETRY, PATH, SCENES, W, captionState, clamp01, frameAt, lerp, out, seg, window01 } from "./timeline";

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

/** Visibility of an overlay card: rises in, settles, fades out. */
function cardStyle(t: number, a: number, b: number, from: "up" | "right" = "up"): CSSProperties {
  const o = window01(t, a, b, 0.9, 0.7);
  const e = seg(t, a, a + 1.1, out);
  const d = (1 - e) * 2.4;
  return {
    opacity: o,
    transform: from === "up" ? `translate3d(0, ${d}em, 0) scale(${lerp(0.97, 1, e)})` : `translate3d(${d}em, 0, 0)`,
    visibility: o <= 0.001 ? "hidden" : undefined,
  };
}

function Card({ x, y, w, style, children, className }: { x: number; y: number; w: number; style: CSSProperties; children: ReactNode; className?: string }) {
  return (
    <div className={cn(f.card, className)} style={{ left: pct(x, W), top: pct(y, H), width: `${w / 10}em`, ...style }}>
      {children}
    </div>
  );
}

function Check({ on }: { on: number }) {
  return (
    <span className={f.check} style={{ "--on": on } as CSSProperties} aria-hidden>
      <svg viewBox="0 0 12 12">
        <path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - on} />
      </svg>
    </span>
  );
}

function Avatars({ names, t, at }: { names: string[]; t: number; at: number }) {
  return (
    <span className={f.avatars}>
      {names.map((n, i) => (
        <span key={n} className={f.avatar} style={{ opacity: seg(t, at + i * 0.12, at + i * 0.12 + 0.5), "--h": (i * 47) % 360 } as CSSProperties}>
          {n[0]}
        </span>
      ))}
    </span>
  );
}

function Overlay({ t }: { t: number }) {
  const name = "Ada Okafor";
  const typed = name.slice(0, Math.round(seg(t, 32.6, 33.8, (p) => p) * name.length));
  const praying = Math.round(lerp(1, 23, seg(t, 57.4, 62, (p) => p)));
  const pathDone = Math.floor(seg(t, 46.4, 51, (p) => p) * 3.999);
  return (
    <>
      {/* 4 · Welcomed: connect card, then WhatsApp */}
      <Card x={930} y={86} w={500} style={cardStyle(t, 31.4, 41)}>
        <div className={f.cardHead}>
          <span className={f.qr} aria-hidden>
            {Array.from({ length: 25 }, (_, i) => (
              <span key={i} style={{ opacity: [0, 1, 4, 5, 6, 8, 12, 14, 16, 18, 19, 20, 22, 24].includes(i) ? 1 : 0.15 }} />
            ))}
          </span>
          <div>
            <p className={f.kicker}>Grace City Church</p>
            <p className={f.title}>Connect card</p>
          </div>
        </div>
        <div className={f.field}>
          <span className={f.label}>Name</span>
          <span className={f.input}>
            {typed}
            <span className={f.caret} style={{ opacity: t > 32.4 && t < 34.4 && Math.floor(t * 2.4) % 2 === 0 ? 1 : 0 }} />
          </span>
        </div>
        <div className={f.row}>
          <Check on={seg(t, 34, 34.5)} /> First time with us
        </div>
        <div className={f.row}>
          <Check on={seg(t, 34.4, 34.9)} /> Best way to reach me: WhatsApp
        </div>
      </Card>
      <Card x={990} y={392} w={480} className={f.chat} style={cardStyle(t, 35.6, 41)}>
        <div className={f.chatHead}>
          <span className={f.avatar} style={{ "--h": 160 } as CSSProperties}>
            R
          </span>
          <div>
            <p className={f.title} style={{ fontSize: "1.6em" }}>
              Ruth · Grace City Church
            </p>
            <p className={f.kicker} style={{ textTransform: "none", letterSpacing: 0 }}>
              WhatsApp · follow-up team
            </p>
          </div>
        </div>
        <p className={f.bubble} style={{ opacity: seg(t, 36.3, 36.9) }}>
          Hi Ada! It was so good to have you with us on Sunday. I&rsquo;m Ruth — could I buy you a coffee this week?
        </p>
        <p className={cn(f.bubble, f.bubbleThem)} style={{ opacity: seg(t, 38.2, 38.8) }}>
          I&rsquo;d really love that.
        </p>
      </Card>

      {/* 5 · Belonging: group, then pathway */}
      <Card x={930} y={96} w={520} style={cardStyle(t, 41.8, 52)}>
        <p className={f.kicker}>Groups</p>
        <p className={f.title}>Tuesday Home Group · Yaba</p>
        <div className={f.row} style={{ justifyContent: "space-between" }}>
          <Avatars names={["Ada", "Femi", "Joy", "Kemi", "Tunde", "Esther", "Sam"]} t={t} at={42.4} />
          <span className={f.badge} style={{ opacity: seg(t, 43.4, 44) }}>
            Ada joined
          </span>
        </div>
      </Card>
      <Card x={930} y={318} w={520} style={cardStyle(t, 45.8, 52)}>
        <div className={f.row} style={{ justifyContent: "space-between", marginTop: 0 }}>
          <div>
            <p className={f.kicker}>Discipleship pathway</p>
            <p className={f.title}>{DEFAULT_PATHWAY.name}</p>
          </div>
          <span className={f.badge}>Mentor · Grace A.</span>
        </div>
        {DEFAULT_PATHWAY.steps.slice(0, 4).map((s, i) => (
          <div key={s} className={f.row} style={{ opacity: i <= pathDone ? 1 : 0.55 }}>
            <Check on={i < pathDone ? 1 : i === pathDone ? seg(t, 46.4 + (i + 1) * 1.15 - 0.4, 46.4 + (i + 1) * 1.15) : 0} />
            Week {i + 1}: {s}
          </div>
        ))}
        <div className={f.progress}>
          <span style={{ width: `${lerp(8, 62, seg(t, 46.4, 51))}%` }} />
        </div>
      </Card>

      {/* 6 · Carried: who needs attention, care, prayer */}
      <Card x={930} y={86} w={540} style={cardStyle(t, 52.8, 63)}>
        <p className={f.kicker}>This week · needs attention</p>
        <div className={f.attention}>
          <span className={f.bar} />
          <div style={{ flex: 1 }}>
            <p className={f.title} style={{ fontSize: "1.8em" }}>
              Ada Okafor
            </p>
            <p className={f.muted}>Missed three Sundays · her group leader noted a hard season</p>
          </div>
        </div>
        <div className={f.row} style={{ justifyContent: "space-between" }}>
          <span className={f.badge} style={{ opacity: seg(t, 54.6, 55.2) }}>
            Care case · Pastor David
          </span>
          <span className={f.private} style={{ opacity: seg(t, 55.2, 55.8) }}>
            <svg viewBox="0 0 12 12" aria-hidden>
              <rect x="2.5" y="5.5" width="7" height="5" rx="1" fill="currentColor" />
              <path d="M4 5.5V4a2 2 0 014 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            Private notes
          </span>
        </div>
      </Card>
      <Card x={990} y={346} w={480} style={cardStyle(t, 56.8, 63)}>
        <p className={f.kicker}>Prayer request · care team only</p>
        <p className={f.quote}>&ldquo;Please pray for my family as we grieve my father.&rdquo;</p>
        <div className={f.row} style={{ justifyContent: "space-between" }}>
          <span className={f.muted}>
            <span className={f.tabular}>{praying}</span> people praying
          </span>
          <span className={f.button}>I prayed</span>
        </div>
      </Card>

      {/* 7 · The one */}
      <Card x={930} y={150} w={520} style={cardStyle(t, 64.4, 71.8)}>
        <p className={f.kicker}>Follow-up · new visitor</p>
        <div className={f.attention}>
          <span className={cn(f.avatar, f.avatarLg)} style={{ "--h": 30 } as CSSProperties}>
            T
          </span>
          <div style={{ flex: 1 }}>
            <p className={f.title} style={{ fontSize: "1.8em" }}>
              Tobi · first visit today
            </p>
            <p className={f.muted}>Welcome message queued for the morning</p>
          </div>
        </div>
        <div className={f.row}>
          <Check on={seg(t, 66.6, 67.2)} />
          <span>
            Assigned to <strong style={{ color: "var(--f-ada)", fontWeight: 600 }}>Ada</strong>, follow-up volunteer
          </span>
        </div>
      </Card>
    </>
  );
}

function Caption({ t, i }: { t: number; i: number }) {
  const sc = SCENES[i]!;
  const { o, wordsAt } = captionState(t, i);
  if (o <= 0.001) return null;
  const words = sc.headline.split(" ");
  const last = i === SCENES.length - 1;
  return (
    <div className={cn(f.caption, last && f.captionEnd)} style={{ opacity: o }} aria-hidden>
      {!last && (
        <p className={f.chapter}>
          <span>{String(i + 1).padStart(2, "0")}</span> {sc.chapter}
        </p>
      )}
      <p className={f.headline}>
        {words.map((w, k) => {
          const p = seg(t, wordsAt + k * 0.09, wordsAt + k * 0.09 + 0.7, out);
          return (
            <span key={k} style={{ opacity: p, transform: `translate3d(0, ${(1 - p) * 0.3}em, 0)`, filter: p < 1 ? `blur(${((1 - p) * 0.08).toFixed(3)}em)` : undefined }}>
              {w}{" "}
            </span>
          );
        })}
      </p>
      <p className={f.body} style={{ opacity: seg(t, wordsAt + 0.6, wordsAt + 1.5), transform: `translate3d(0, ${(1 - seg(t, wordsAt + 0.6, wordsAt + 1.5, out)) * 0.6}em, 0)` }}>
        {sc.body}
      </p>
    </div>
  );
}

/** `liftCaptions` raises the in-frame captions above a visible control bar. */
export function FilmStage({
  t,
  theme,
  className,
  captions = true,
  liftCaptions = false,
}: {
  t: number;
  theme?: "light" | "dark";
  className?: string;
  captions?: boolean;
  liftCaptions?: boolean;
}) {
  const fr = frameAt(t);
  const { origin, scale } = MARK_GEOMETRY;
  const wordmark = seg(t, 78.2, 79.6, out);
  const cam = fr.camera;
  const uid = useId().replace(/:/g, "");
  const id = (n: string) => `${n}-${uid}`;
  return (
    <div className={cn(f.stage, className)} data-theme={theme} aria-hidden>
      <div className={f.world} style={{ transform: `scale(${cam.s.toFixed(4)})` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className={f.svg}>
          <defs>
            <radialGradient id={id("film-glow-ada")}>
              <stop offset="0%" stopColor="var(--f-ada)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--f-ada)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={id("film-glow-dot")}>
              <stop offset="0%" stopColor="var(--f-dot)" stopOpacity="0.4" />
              <stop offset="100%" stopColor="var(--f-dot)" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={id("film-beam")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--f-light)" stopOpacity="0.9" />
              <stop offset="100%" stopColor="var(--f-light)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Light from the front of the room */}
          {fr.crossLight > 0.001 && (
            <g opacity={fr.crossLight * 0.7}>
              <ellipse cx="800" cy="40" rx="420" ry="190" fill={`url(#${id("film-glow-dot")})`} opacity="0.5" />
              <rect x="798.5" y="38" width="3" height="128" rx="1.5" fill={`url(#${id("film-beam")})`} />
              <rect x="768" y="70" width="64" height="3" rx="1.5" fill="var(--f-light)" opacity="0.7" />
            </g>
          )}

          {fr.koinonia > 0.001 && (
            <text x="800" y="420" textAnchor="middle" className={f.koinonia} opacity={fr.koinonia * 0.075}>
              koinonia
            </text>
          )}

          {/* Home group ring */}
          {fr.groupRing > 0.001 && (
            <g opacity={fr.groupRing}>
              <circle cx={GROUP_CENTER[0]} cy={GROUP_CENTER[1]} r={lerp(60, 96, fr.groupRing)} fill="var(--f-ada)" fillOpacity="0.06" stroke="var(--f-ada)" strokeOpacity="0.5" strokeDasharray="3 7" strokeWidth="1.6" />
            </g>
          )}

          {/* Discipleship pathway steps */}
          {fr.pathLit.some((v) => v > 0) && (
            <g>
              <path
                d={`M${GROUP_CENTER[0]} ${GROUP_CENTER[1]} ${PATH.map((p) => `L${p[0]} ${p[1]}`).join(" ")}`}
                fill="none"
                stroke="var(--f-ada)"
                strokeWidth="2"
                strokeDasharray="2 7"
                strokeLinecap="round"
                opacity={Math.max(...fr.pathLit) * 0.6}
              />
              {PATH.map((p, k) => (
                <g key={k} opacity={fr.pathLit[k]!}>
                  <circle cx={p[0]} cy={p[1]} r={lerp(6, 13, fr.pathLit[k]!)} fill="var(--f-bg2)" stroke="var(--f-ada)" strokeWidth="1.8" />
                  <circle cx={p[0]} cy={p[1]} r={4} fill="var(--f-ada)" />
                </g>
              ))}
            </g>
          )}

          {fr.ripples.map((r, k) => (
            <circle key={k} cx={r.x} cy={r.y} r={r.r} fill="none" stroke="var(--f-ada)" strokeWidth="1.5" opacity={r.o} />
          ))}

          <g strokeLinecap="round">
            {fr.edges.map((e, k) => (
              <line
                key={k}
                x1={e.a[0].toFixed(1)}
                y1={e.a[1].toFixed(1)}
                x2={e.b[0].toFixed(1)}
                y2={e.b[1].toFixed(1)}
                stroke={e.gold ? "var(--f-ada)" : "var(--f-line)"}
                strokeWidth={e.gold ? 2 : 1.3}
                opacity={e.gold ? e.o * 0.75 : e.o}
              />
            ))}
          </g>

          {fr.dots.map((d, k) =>
            d.glow > 0.01 ? (
              <circle key={`g${k}`} cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r={d.r * 4.2} fill={d.color === "ada" ? `url(#${id("film-glow-ada")})` : `url(#${id("film-glow-dot")})`} opacity={d.glow * d.o} />
            ) : null,
          )}
          {fr.dots.map((d, k) =>
            d.o > 0.005 && d.r > 0.2 ? <circle key={k} cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r={d.r.toFixed(2)} fill={`var(--f-${d.color})`} opacity={clamp01(d.o)} /> : null,
          )}

          {/* The KOIN mark resolves out of the people who make it. */}
          {fr.markSolid > 0.001 && (
            <g transform={`translate(${origin[0]} ${origin[1]}) scale(${scale})`} opacity={fr.markSolid}>
              <rect x="4.5" y="4.5" width="5" height="23" rx="2.5" fill="var(--f-mark)" />
              <path d="M25 6.5C16 7 11 11 11 16s5 9 14 9.5" fill="none" stroke="var(--f-mark)" strokeWidth="5" strokeLinecap="round" />
              <circle cx="21" cy="16" r="3.4" fill="var(--f-circle)" />
            </g>
          )}
        </svg>

        <div className={f.overlay}>
          {fr.labels.map((l, k) => (
            <span key={k} className={cn(f.pill, l.side === "l" && f.pillLeft)} style={{ left: pct(l.x, W), top: pct(l.y, H), opacity: l.o }}>
              {l.text}
            </span>
          ))}
          <Overlay t={t} />
          {wordmark > 0.001 && (
            <div className={f.wordmark} style={{ opacity: wordmark, transform: `translate3d(-50%, ${(1 - wordmark) * 1.2}em, 0)` }}>
              <span>KOIN</span>
              <small>No one walks alone.</small>
            </div>
          )}
        </div>
      </div>
      {captions && (
        <div className={cn(f.overlay, f.captions, liftCaptions && f.lifted)}>
          {SCENES.map((_, i) => (
            <Caption key={i} t={t} i={i} />
          ))}
        </div>
      )}
      <div className={f.vignette} />
      {t >= DURATION && <span className={f.ended} />}
    </div>
  );
}

/** Caption text for small screens, rendered under the picture (same timing). */
export function FilmCaption({ t }: { t: number }) {
  const i = frameAt(t).scene;
  const sc = SCENES[i]!;
  const { o } = captionState(t, i);
  return (
    <div className={f.captionBar} style={{ opacity: Math.max(0.15, o) }}>
      <p className={f.chapterBar}>
        {String(i + 1).padStart(2, "0")} · {sc.chapter}
      </p>
      <p className="font-serif text-[22px] leading-[1.1] text-ink">{sc.headline}</p>
      <p className="mt-1.5 text-[14px] leading-snug text-sand-600">{sc.body}</p>
    </div>
  );
}
