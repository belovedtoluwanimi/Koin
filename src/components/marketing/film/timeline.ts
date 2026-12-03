/**
 * The KOIN story film, as pure data + pure functions of time.
 *
 * Every frame is computed from `t` (seconds) alone — no hidden state, no CSS
 * transitions — so the same frame renders identically in the browser player,
 * in the static storyboard (prefers-reduced-motion) and in the frame-by-frame
 * MP4 render (scripts/render-story.ts).
 *
 * Design space: 1600 × 900 (16:9).
 */

/** The rendered film (scripts/render-story.ts). */
export const FILM_SRC = "/media/koin-story.mp4";
export const FILM_POSTER = "/media/koin-story-poster.jpg";

export const W = 1600;
export const H = 900;

export type Scene = {
  id: string;
  chapter: string;
  start: number;
  end: number;
  headline: string;
  body: string;
  /** A representative moment, used for storyboard stills and chapter thumbnails. */
  still: number;
};

export const SCENES: Scene[] = [
  {
    id: "sunday",
    chapter: "Every Sunday",
    start: 0,
    end: 9,
    still: 7.5,
    headline: "Every Sunday, people walk through your doors.",
    body: "Each one carries a story — a first visit, a new baby, a quiet heartache.",
  },
  {
    id: "cracks",
    chapter: "The cracks",
    start: 9,
    end: 19,
    still: 16,
    headline: "But some slip through the cracks.",
    body: "Not because no one cares — because no one knew.",
  },
  {
    id: "body",
    chapter: "One body",
    start: 19,
    end: 30,
    still: 28,
    headline: "The church was never meant to be a crowd. It’s a body.",
    body: "“If one member suffers, all suffer together.” — 1 Corinthians 12:26",
  },
  {
    id: "welcomed",
    chapter: "Welcomed",
    start: 30,
    end: 41,
    still: 39.5,
    headline: "Meet Ada. Sunday was her first visit.",
    body: "She scans the QR code on her seat. By Monday, Ruth from the follow-up team has welcomed her on WhatsApp.",
  },
  {
    id: "belonging",
    chapter: "Belonging",
    start: 41,
    end: 52,
    still: 50.5,
    headline: "She finds her people.",
    body: "A home group on Tuesdays. A discipleship pathway, step by step, with a mentor beside her.",
  },
  {
    id: "carried",
    chapter: "Carried",
    start: 52,
    end: 63,
    still: 61,
    headline: "When life gets hard, she isn’t missed.",
    body: "Her pastor sees who needs attention. The care team reaches out, and the prayer team carries her.",
  },
  {
    id: "the-one",
    chapter: "The one",
    start: 63,
    end: 72,
    still: 70.5,
    headline: "And one day, Ada welcomes someone new.",
    body: "Like the shepherd who goes after the one — a fellowship that always makes room for one more.",
  },
  {
    id: "koin",
    chapter: "KOIN",
    start: 72,
    end: 82,
    still: 81.5,
    headline: "Every person known. No one missed.",
    body: "Church connection, made intentional.",
  },
];

export const DURATION = SCENES[SCENES.length - 1]!.end;

export function sceneAt(t: number): number {
  for (let i = SCENES.length - 1; i >= 0; i--) if (t >= SCENES[i]!.start) return i;
  return 0;
}

/* ── Math helpers ───────────────────────────────────────────── */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
export const inOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
export const out = (p: number) => 1 - Math.pow(1 - p, 3);
export const sine = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2;
/** 0→1 progress of t through [a, b], eased. */
export const seg = (t: number, a: number, b: number, e: (p: number) => number = inOut) => e(clamp01((t - a) / (b - a)));
/** Fades in over [a, a+fi] and out over [b-fo, b]. */
export const window01 = (t: number, a: number, b: number, fi = 0.8, fo = 0.8) => Math.min(seg(t, a, a + fi, out), 1 - seg(t, b - fo, b, sine));

type Pt = [number, number];
const mix = (a: Pt, b: Pt, p: number): Pt => [lerp(a[0], b[0], p), lerp(a[1], b[1], p)];

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/* ── The cast ───────────────────────────────────────────────── */

/** Members of the congregation are 1..59; 0 is Ada; 60 is the newcomer. */
export const ADA = 0;
export const NEW = 60;
export const COUNT = 61;
export const LOST = [14, 33, 52] as const;
export const LOST_LABELS = ["First visit · no one called", "Missed six Sundays · no one noticed", "Grieving · alone"];

const rand = rng(1337);
const SEEDS = Array.from({ length: COUNT }, () => ({
  sx: 90 + rand() * 1420,
  sy: 70 + rand() * 600,
  phase: rand() * Math.PI * 2,
  speed: 0.35 + rand() * 0.45,
  size: 0.8 + rand() * 0.45,
  tone: rand(),
  stagger: rand(),
}));

/** Scene 1: pews — five gentle arcs facing the front. */
const CONGREGATION: Pt[] = (() => {
  const out: Pt[] = [];
  const rows = [9, 11, 12, 13, 14];
  const r2 = rng(5);
  rows.forEach((n, k) => {
    const radius = 250 + k * 64;
    for (let j = 0; j < n; j++) {
      const a = ((36 + (108 * (j + 0.5)) / n) * Math.PI) / 180;
      out.push([800 + Math.cos(a) * radius + (r2() - 0.5) * 10, 128 + Math.sin(a) * radius + (r2() - 0.5) * 10]);
    }
  });
  return out; // 59 points
})();

/** Scene 3: one body — a sunflower (phyllotaxis) disc, every member near others. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
function disc(cx: number, cy: number, c: number): Pt[] {
  return Array.from({ length: 59 }, (_, k) => {
    const r = c * Math.sqrt(k + 0.6);
    const a = k * GOLDEN;
    return [cx + Math.cos(a) * r * 1.18, cy + Math.sin(a) * r] as Pt;
  });
}
const BODY = disc(800, 350, 35);
/** Scenes 4–7: the same body, smaller and to the left, leaving room for the product cards. */
const BODY_L = disc(452, 360, 27.5);

/** Neighbours in the body (k-nearest, deduped). Indices refer to members 1..59. */
export const BODY_EDGES: [number, number][] = (() => {
  const out: [number, number][] = [];
  const seen = new Set<string>();
  BODY.forEach((a, i) => {
    const near = BODY.map((b, j) => [j, Math.hypot(a[0] - b[0], a[1] - b[1])] as const)
      .filter(([j]) => j !== i)
      .sort((x, y) => x[1] - y[1])
      .slice(0, 3);
    for (const [j, d] of near) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (d < 120 && !seen.has(key)) {
        seen.add(key);
        out.push([i + 1, j + 1]);
      }
    }
  });
  // Draw from the centre outwards.
  return out.sort((x, y) => Math.min(x[0], x[1]) - Math.min(y[0], y[1]));
})();

/* Ada's journey anchors (in the left-hand body). */
const DOOR: Pt = [150, 330];
const RUTH = (() => {
  // The member nearest the door: Ruth, from the follow-up team.
  let best = 1;
  BODY_L.forEach((p, k) => {
    if (Math.hypot(p[0] - DOOR[0], p[1] - DOOR[1]) < Math.hypot(BODY_L[best - 1]![0] - DOOR[0], BODY_L[best - 1]![1] - DOOR[1])) best = k + 1;
  });
  return best;
})();
const GROUP_C: Pt = [372, 486];
const nearest = (pt: Pt, n: number, exclude: number[] = []) =>
  BODY_L.map((p, k) => [k + 1, Math.hypot(p[0] - pt[0], p[1] - pt[1])] as const)
    .filter(([k]) => !exclude.includes(k) && !(LOST as readonly number[]).includes(k))
    .sort((a, b) => a[1] - b[1])
    .slice(0, n)
    .map(([k]) => k);
export const GROUP = nearest(GROUP_C, 6, [RUTH]);
const CENTER: Pt = [452, 360];
export const CARE = nearest(CENTER, 3, [...GROUP, RUTH]);
export const PATH: Pt[] = [
  [398, 452],
  [440, 430],
  [470, 398],
  [462, 360],
];
export { RUTH };
const ARRIVE: Pt = [140, 250];
const ADA_HOME: Pt = [290, 300];
const ADA_HOME_NEAR = nearest(ADA_HOME, 3);

/* Scene 8: the KOIN mark — a K whose arm curves into an embrace around one person. */
const MARK_S = 13;
const MARK_O: Pt = [800 - 16 * MARK_S, 300 - 16 * MARK_S];
const mk = (x: number, y: number): Pt => [MARK_O[0] + x * MARK_S, MARK_O[1] + y * MARK_S];
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, s: number): Pt {
  const u = 1 - s;
  return [
    u * u * u * p0[0] + 3 * u * u * s * p1[0] + 3 * u * s * s * p2[0] + s * s * s * p3[0],
    u * u * u * p0[1] + 3 * u * u * s * p1[1] + 3 * u * s * s * p2[1] + s * s * s * p3[1],
  ];
}
function arcPoint(s: number): { p: Pt; n: Pt } {
  // M25 6.5 C16 7 11 11 11 16 s5 9 14 9.5  (second control reflected: 11 21)
  const f = (v: number): Pt => (v < 0.5 ? bez([25, 6.5], [16, 7], [11, 11], [11, 16], v * 2) : bez([11, 16], [11, 21], [16, 25], [25, 25.5], v * 2 - 1));
  const a = f(Math.max(0, s - 0.004));
  const b = f(Math.min(1, s + 0.004));
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { p: f(s), n: [-(b[1] - a[1]) / len, (b[0] - a[0]) / len] };
}
export const MARK_DOT_R = 10;
const MARK: Pt[] = (() => {
  const pts: Pt[] = new Array(COUNT);
  // Stem: 2 columns × 11
  const stem: Pt[] = [];
  for (let r = 0; r < 11; r++) for (const x of [5.95, 8.05]) stem.push(mk(x, 6.1 + r * 1.98));
  // Arm: 2 rows × 19 (Ada sits in the middle of the embrace)
  const arm: Pt[] = [];
  for (let k = 0; k < 19; k++) {
    const { p, n } = arcPoint(0.02 + (0.96 * k) / 18);
    for (const o of [-1.05, 1.05]) arm.push(mk(p[0] + n[0] * o, p[1] + n[1] * o));
  }
  const adaSlot = 19; // inner row, middle of the arm
  pts[ADA] = arm[adaSlot]!;
  const rest = [...stem, ...arm.filter((_, k) => k !== adaSlot)]; // 22 + 37 = 59
  for (let i = 1; i <= 59; i++) pts[i] = rest[i - 1]!;
  pts[NEW] = mk(21, 16);
  return pts;
})();

const MARK_EDGES: [number, number][] = [];
for (let i = 0; i < COUNT - 1; i++)
  for (let j = i + 1; j < COUNT - 1; j++) if (Math.hypot(MARK[i]![0] - MARK[j]![0], MARK[i]![1] - MARK[j]![1]) < 31) MARK_EDGES.push([i, j]);

/* ── Frame state ────────────────────────────────────────────── */

export type Dot = { x: number; y: number; r: number; o: number; color: "dot" | "dot2" | "dot3" | "ada" | "new" | "dim"; glow: number };
export type Edge = { a: Pt; b: Pt; o: number; gold?: boolean };
export type Frame = {
  t: number;
  scene: number;
  dots: Dot[];
  edges: Edge[];
  labels: { x: number; y: number; text: string; o: number; side: "l" | "r" }[];
  ripples: { x: number; y: number; r: number; o: number }[];
  /** Group ring, pathway steps, the KOIN mark etc. */
  groupRing: number;
  pathLit: number[];
  markSolid: number;
  koinonia: number;
  crossLight: number;
  camera: { s: number; x: number; y: number };
};

/** Base formation of a congregation member at time t (before Ada-specific overrides). */
function memberPos(i: number, t: number): Pt {
  const s = SEEDS[i]!;
  const st = s.stagger;
  let p: Pt = [s.sx, s.sy];
  p = mix(p, CONGREGATION[i - 1]!, seg(t, 1.2 + st * 1.6, 6.6 + st * 1.4));
  const lost = (LOST as readonly number[]).indexOf(i);
  if (lost >= 0) {
    const away: Pt[] = [
      [150, 150],
      [1460, 200],
      [1380, 600],
    ];
    p = mix(p, away[lost]!, seg(t, 10.5 + lost * 1.4, 15.5 + lost * 1.2, sine));
  }
  p = mix(p, BODY[i - 1]!, seg(t, 19.3 + st * 1.2, 22.3 + st * 1.1));
  p = mix(p, BODY_L[i - 1]!, seg(t, 29.6 + st * 0.8, 32.4 + st * 0.8));
  // Belonging: the home group gathers around Ada, then settles back.
  const g = GROUP.indexOf(i);
  if (g >= 0) {
    const a = (g / GROUP.length) * Math.PI * 2 + 0.4;
    p = mix(p, [GROUP_C[0] + Math.cos(a) * 62, GROUP_C[1] + Math.sin(a) * 52], seg(t, 42 + g * 0.18, 44.2 + g * 0.18));
    p = mix(p, BODY_L[i - 1]!, seg(t, 47.6, 50));
  }
  // Carried: the care team draws close.
  const c = CARE.indexOf(i);
  if (c >= 0) {
    const a = -Math.PI / 2 + (c - 1) * 1.15 + Math.PI;
    p = mix(p, [PATH[3]![0] + Math.cos(a) * 50, PATH[3]![1] + Math.sin(a) * 44], seg(t, 54.2 + c * 0.3, 56.4 + c * 0.3));
    p = mix(p, BODY_L[i - 1]!, seg(t, 62, 64.5));
  }
  p = mix(p, MARK[i]!, seg(t, 72.2 + st * 1.6, 76.2 + st * 1.2));
  return p;
}

function adaPos(t: number): Pt {
  let p: Pt = [-60, 240];
  p = mix(p, ARRIVE, seg(t, 30.4, 32.6, out));
  p = mix(p, DOOR, seg(t, 35.4, 37.4));
  p = mix(p, GROUP_C, seg(t, 41.4, 43.6));
  for (let k = 0; k < PATH.length; k++) p = mix(p, PATH[k]!, seg(t, 46.2 + k * 1.15, 47 + k * 1.15));
  p = mix(p, ADA_HOME, seg(t, 65.6, 68));
  p = mix(p, MARK[ADA]!, seg(t, 72.6, 76.4));
  return p;
}

function newPos(t: number): Pt {
  let p: Pt = [-60, 330];
  p = mix(p, [190, 304], seg(t, 63.6, 66.4, out));
  p = mix(p, [236, 300], seg(t, 68, 70));
  p = mix(p, MARK[NEW]!, seg(t, 72.4, 76.6));
  return p;
}

function drift(i: number, t: number, amp: number): Pt {
  const s = SEEDS[i]!;
  return [Math.sin(t * s.speed + s.phase) * amp, Math.cos(t * s.speed * 0.8 + s.phase * 1.3) * amp * 0.8];
}

export function frameAt(tRaw: number): Frame {
  const t = Math.max(0, Math.min(DURATION, tRaw));
  const scene = sceneAt(t);
  // Scattered people wander; gathered people breathe; the mark is still.
  const amp = lerp(lerp(lerp(26, 4, seg(t, 2, 7)), 3, seg(t, 20, 25)), 0, seg(t, 74, 77));
  const toMark = seg(t, 72.4, 77);
  const markSolid = seg(t, 77.2, 79.4);
  const dimAll = lerp(1, 0.55, seg(t, 30, 32)) + (1 - lerp(1, 0.55, seg(t, 30, 32))) * toMark;

  const dots: Dot[] = [];
  for (let i = 1; i <= 59; i++) {
    const s = SEEDS[i]!;
    const [x, y] = memberPos(i, t);
    const [dx, dy] = drift(i, t, amp);
    const lost = (LOST as readonly number[]).indexOf(i);
    let o = lerp(0.25, 1, seg(t, 0.2 + s.stagger, 2.5 + s.stagger)) * dimAll;
    let color: Dot["color"] = s.tone < 0.55 ? "dot" : s.tone < 0.85 ? "dot2" : "dot3";
    let glow = 0;
    if (lost >= 0) {
      const away = seg(t, 10.5 + lost * 1.4, 15.5 + lost * 1.2);
      const back = seg(t, 19.3, 22.6);
      o *= lerp(1, 0.4, away * (1 - back));
      if (away > 0.2 && back < 0.8) color = "dim";
      glow = seg(t, 20.4, 22.4, out) * (1 - seg(t, 26, 28));
    }
    const inGroup = GROUP.includes(i) ? window01(t, 42, 50, 1.2, 1.6) : 0;
    const inCare = CARE.includes(i) ? window01(t, 54.2, 64, 1.2, 1.6) : 0;
    const highlight = Math.max(inGroup, inCare, i === RUTH ? window01(t, 35, 41, 1, 1.2) : 0);
    o = lerp(o, 1, highlight);
    if (highlight > 0.5) color = "dot";
    const r = lerp(lerp(7.2 * s.size, MARK_DOT_R, toMark), 0.1, markSolid) * (1 + highlight * 0.25);
    dots.push({ x: x + dx, y: y + dy, r, o: o * (1 - markSolid * 0.85), color, glow });
  }

  // Ada: gold, a little larger. Dims in the hard season, restored by the church.
  {
    const [x, y] = adaPos(t);
    const [dx, dy] = drift(ADA, t, amp * 0.4);
    const hard = window01(t, 53, 61.5, 1.6, 2.2);
    const present = seg(t, 30.4, 31.6);
    const r = lerp(lerp(lerp(11, 8.5, hard), MARK_DOT_R, toMark), 0.1, markSolid);
    dots.push({ x: x + dx, y: y + dy, r, o: present * lerp(1, 0.55, hard) * (1 - markSolid * 0.85), color: "ada", glow: present * (1 - hard * 0.7) * (1 - toMark) });
  }
  // The newcomer: grey until welcomed; becomes the one held at the heart of the mark.
  {
    const [x, y] = newPos(t);
    const welcomed = seg(t, 68.6, 70.4);
    const present = seg(t, 63.6, 64.6);
    const r = lerp(lerp(8, 9, welcomed), 3.4 * MARK_S, seg(t, 74.6, 78.4));
    dots.push({ x, y, r, o: present, color: welcomed > 0.5 ? "dot" : "new", glow: welcomed * (1 - toMark) * 0.8 });
  }
  // Put Ada and the newcomer at their proper indices (0 and 60): members are 1..59.
  const ordered: Dot[] = [dots[59]!, ...dots.slice(0, 59), dots[60]!];

  // Edges.
  const edges: Edge[] = [];
  const bodyA = seg(t, 22.4, 24) * (1 - seg(t, 72.2, 74.2));
  if (bodyA > 0) {
    const n = BODY_EDGES.length;
    BODY_EDGES.forEach(([i, j], k) => {
      const draw = seg(t, 22.6 + (k / n) * 4.2, 23.8 + (k / n) * 4.2, out);
      if (draw <= 0) return;
      const a = ordered[i]!,
        b = ordered[j]!;
      edges.push({ a: [a.x, a.y], b: [lerp(a.x, b.x, draw), lerp(a.y, b.y, draw)], o: bodyA * lerp(1, 0.55, seg(t, 30, 32)) });
    });
  }
  const ada = ordered[ADA]!;
  const link = (j: number, o: number, gold = true, draw = 1) => {
    if (o <= 0.01) return;
    const b = ordered[j]!;
    edges.push({ a: [ada.x, ada.y], b: [lerp(ada.x, b.x, draw), lerp(ada.y, b.y, draw)], o: gold ? o : o * 2, gold });
  };
  link(RUTH, window01(t, 37, 65.4, 1, 1.2), true, seg(t, 36.6, 37.8, out));
  GROUP.forEach((g, k) => link(g, window01(t, 43.2 + k * 0.15, 65, 0.8, 1.2) * lerp(0.9, 0.45, seg(t, 48, 50)), true, seg(t, 43 + k * 0.15, 44.4 + k * 0.15, out)));
  CARE.forEach((c, k) => link(c, window01(t, 55.4 + k * 0.3, 65.2, 0.8, 1.2), true, seg(t, 55.2 + k * 0.3, 56.6 + k * 0.3, out)));
  // Settled in the body, Ada is woven into it: links to her new neighbours.
  ADA_HOME_NEAR.forEach((j, k) => link(j, window01(t, 67.6 + k * 0.2, 72.6, 1, 0.8) * 0.5, false, seg(t, 67.4 + k * 0.2, 68.6 + k * 0.2, out)));
  link(NEW, window01(t, 68.4, 73, 0.8, 0.8), true, seg(t, 68.2, 69.6, out));
  // Mark edges: neighbours along the stem and the arm.
  const markA = seg(t, 75.4, 77) * (1 - markSolid);
  if (markA > 0) for (const [i, j] of MARK_EDGES) edges.push({ a: [ordered[i]!.x, ordered[i]!.y], b: [ordered[j]!.x, ordered[j]!.y], o: markA * 0.8 });

  // Labels on the three who slip away.
  const labels = LOST.map((i, k) => {
    const d = ordered[i]!;
    const o = window01(t, 12 + k * 1.4, 19.6, 0.9, 0.9);
    return { x: d.x, y: d.y, text: LOST_LABELS[k]!, o, side: (d.x > 800 ? "l" : "r") as "l" | "r" };
  }).filter((l) => l.o > 0.01);

  // Prayer ripples: the whole body carrying Ada.
  const ripples: Frame["ripples"] = [];
  for (let k = 0; k < 4; k++) {
    const p = (t - 57.2 - k * 1.1) / 3.2;
    if (p > 0 && p < 1) ripples.push({ x: PATH[3]![0], y: PATH[3]![1], r: lerp(20, 230, out(p)), o: (1 - p) * 0.55 });
  }
  // A welcome ripple when Ada joins and when the newcomer is welcomed.
  for (const [at, pt] of [
    [37.2, DOOR],
    [69.2, [236, 300] as Pt],
  ] as const) {
    const p = (t - at) / 2.4;
    if (p > 0 && p < 1) ripples.push({ x: pt[0], y: pt[1], r: lerp(12, 120, out(p)), o: (1 - p) * 0.6 });
  }

  const pathLit = PATH.map((_, k) => seg(t, 46.6 + k * 1.15, 47.2 + k * 1.15) * (1 - seg(t, 51.2, 52.6)));

  // Camera: a slow push-in through the story, a gentle pull-back for the mark.
  const push = lerp(1, 1.06, seg(t, 0, 18, sine));
  const s = lerp(lerp(push, 1, seg(t, 19, 23)), 1.03, seg(t, 23, 30, sine));
  const s2 = lerp(lerp(s, 1, seg(t, 30, 32)), 1.035, seg(t, 32, 70, sine));
  const camera = { s: lerp(s2, 1, seg(t, 72, 76)), x: 0, y: 0 };

  return {
    t,
    scene,
    dots: ordered,
    edges,
    labels,
    ripples,
    groupRing: window01(t, 42.4, 48.4, 1.2, 1.4),
    pathLit,
    markSolid,
    koinonia: window01(t, 22.5, 30.4, 1.6, 1.2),
    crossLight: window01(t, 1, 20, 2.5, 2.5),
    camera,
  };
}

/** Pure caption/overlay timing. */
export function captionState(t: number, i: number) {
  const sc = SCENES[i]!;
  const last = i === SCENES.length - 1;
  // The closing line waits for the mark to resolve.
  const a = last ? 78.6 : sc.start + (i === 0 ? 0.6 : 0.5);
  const b = last ? DURATION + 10 : sc.end - 0.2;
  return { o: window01(t, a, b, 0.9, 0.7), wordsAt: a };
}

export const MARK_GEOMETRY = { origin: MARK_O, scale: MARK_S };
export const GROUP_CENTER = GROUP_C;

export function formatTime(s: number) {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

/** Formations shared with the scroll-assembled "one body" art on the home page. */
export const FORMATIONS = {
  scatter: SEEDS.map((s) => [s.sx, s.sy] as Pt),
  body: BODY,
  mark: MARK,
  markEdges: MARK_EDGES,
  tone: SEEDS.map((s) => s.tone),
  size: SEEDS.map((s) => s.size),
};
