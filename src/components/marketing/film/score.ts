/**
 * A quiet, warm pad that follows the film's scenes. The browser plays it live
 * with Web Audio (muted until the viewer turns sound on); the renderer
 * synthesizes the same chords offline for the MP4's soundtrack.
 */
import { DURATION, SCENES, sceneAt } from "./timeline";

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// D major, gentle voice-leading. MIDI note numbers.
const CHORDS_MIDI: number[][] = [
  [50, 57, 64, 66, 69], // Dmaj9-ish — every Sunday
  [47, 54, 57, 62, 66], // Bm7 — the cracks
  [43, 50, 59, 62, 66], // Gmaj7 — one body
  [42, 57, 62, 64, 69], // D/F# — welcomed
  [40, 55, 59, 62, 66], // Em9 — belonging
  [47, 54, 61, 62, 66], // Bm(add9) — carried
  [43, 50, 57, 59, 66], // Gmaj9 — the one
  [38, 50, 57, 64, 66, 69], // D — KOIN
];
export const CHORDS = CHORDS_MIDI.map((c) => c.map(hz));

const ATTACK = 2.6;
const RELEASE = 3.2;
const VOICE = 0.055;

/* ── Live (Web Audio) ───────────────────────────────────────── */

type Voice = { scene: number; gain: GainNode; oscs: OscillatorNode[] };

export class LiveScore {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: Voice | null = null;

  /** Call every frame (cheap when nothing changes). */
  update(t: number, audible: boolean) {
    if (!audible) {
      if (this.ctx && this.master) {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(0, now, 0.15);
        this.release(now);
      }
      return;
    }
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(comp);
    }
    const ctx = this.ctx;
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    if (this.master!.gain.value < 0.99) this.master!.gain.setTargetAtTime(1, now, 0.4);
    const s = sceneAt(t);
    if (this.voice?.scene === s) return;
    this.release(now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(VOICE, now + ATTACK);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    lp.Q.value = 0.3;
    gain.connect(lp).connect(this.master!);
    const oscs: OscillatorNode[] = [];
    CHORDS[s]!.forEach((f, k) => {
      for (const [type, detune, level] of [
        ["sine", -4, 1],
        ["triangle", 5, 0.35],
      ] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        o.detune.value = detune + k;
        const g = ctx.createGain();
        g.gain.value = level / (k === 0 ? 0.8 : 1.6);
        o.connect(g).connect(gain);
        o.start(now);
        oscs.push(o);
      }
    });
    this.voice = { scene: s, gain, oscs };
  }

  private release(now: number) {
    const v = this.voice;
    if (!v) return;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setValueAtTime(v.gain.gain.value, now);
    v.gain.gain.linearRampToValueAtTime(0, now + 1.6);
    v.oscs.forEach((o) => o.stop(now + 1.7));
    this.voice = null;
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.voice = null;
  }
}

/* ── Offline (for the MP4) ──────────────────────────────────── */

/** Interleaved stereo float samples for the whole film. */
export function synthesize(sampleRate = 44100): Float32Array {
  const n = Math.ceil(DURATION * sampleRate);
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  SCENES.forEach((sc, s) => {
    const a = sc.start;
    const b = Math.min(DURATION, sc.end + RELEASE * 0.5);
    const i0 = Math.floor(a * sampleRate);
    const i1 = Math.min(n, Math.ceil((b + RELEASE) * sampleRate));
    CHORDS[s]!.forEach((f, k) => {
      const lvl = VOICE / (k === 0 ? 0.8 : 1.6);
      const fl = f * Math.pow(2, (-4 + k) / 1200);
      const fr = f * Math.pow(2, (5 + k) / 1200);
      for (let i = i0; i < i1; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, (t - a) / ATTACK) * (t > sc.end ? Math.max(0, 1 - (t - sc.end) / RELEASE) : 1);
        if (env <= 0) continue;
        const pl = 2 * Math.PI * fl * (t - a);
        const pr = 2 * Math.PI * fr * (t - a);
        // sine + a soft triangle (first odd harmonics)
        const tri = (p: number) => (Math.sin(p) - Math.sin(3 * p) / 9 + Math.sin(5 * p) / 25) * 0.81;
        outL[i] += env * lvl * (Math.sin(pl) + 0.35 * tri(pr));
        outR[i] += env * lvl * (Math.sin(pr) + 0.35 * tri(pl));
      }
    });
  });
  // One-pole low-pass, fade in/out, gentle normalisation.
  const k = Math.exp((-2 * Math.PI * 1400) / sampleRate);
  let yl = 0,
    yr = 0,
    peak = 0;
  for (let i = 0; i < n; i++) {
    yl = (1 - k) * outL[i]! + k * yl;
    yr = (1 - k) * outR[i]! + k * yr;
    const t = i / sampleRate;
    const fade = Math.min(1, t / 1.5, (DURATION - t) / 3);
    outL[i] = yl * fade;
    outR[i] = yr * fade;
    peak = Math.max(peak, Math.abs(outL[i]!), Math.abs(outR[i]!));
  }
  const gain = peak > 0 ? 0.32 / peak : 1;
  const inter = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    inter[i * 2] = outL[i]! * gain;
    inter[i * 2 + 1] = outR[i]! * gain;
  }
  return inter;
}
