/**
 * صوتُ الطاولات (القاعدة ٥٥٩) — **بقرار المالك**: موسيقى هادئة ومؤثّراتٌ للحركات، ولكلٍّ زرُّه في رأس
 * اللعبة. **نغماتٌ مركّبةٌ لا ملفّات** كصوت التطبيق (القاعدة ٣٦): WebAudio يُنشأ عند أوّل لمسة لا قبلها،
 * ومن طلب «قلّل الحركة» يبدأ صامتاً. والموسيقى حلقةٌ تُولَّد: أوتارٌ ناعمة ونقراتٌ خفيفة على سلّمٍ خماسيّ،
 * بمقامٍ لكلّ لعبة، وصوتُها تحت المؤثّرات بكثير فلا تتعب الأذن.
 */
export type SoundPrefs = { music: boolean; sfx: boolean };
export type Sfx = "tap" | "place" | "roll" | "land" | "hop" | "card" | "turn" | "win" | "lose" | "error" | "pop" | "capture";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
export const prefs: SoundPrefs = { music: true, sfx: true };
let kind = "XO";
let last = 0;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC() as AudioContext;
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = prefs.music ? 0.16 : 0;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = prefs.sfx ? 0.55 : 0;
  sfxBus.connect(master);
  return ctx;
}

/** أوّلُ لمسةٍ تفتح الصوت — المتصفّحاتُ لا تسمح بغيرها. */
export function unlock() {
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  if (prefs.music) startMusic();
}
document.addEventListener("pointerdown", unlock, { capture: true, passive: true });

export function setKind(k: string) {
  if (k === kind) return;
  kind = k;
}

export function setPrefs(next: Partial<SoundPrefs>) {
  Object.assign(prefs, next);
  const c = ctx;
  if (c && musicBus && sfxBus) {
    musicBus.gain.setTargetAtTime(prefs.music ? 0.16 : 0, c.currentTime, 0.25);
    sfxBus.gain.setTargetAtTime(prefs.sfx ? 0.55 : 0, c.currentTime, 0.05);
  }
  if (prefs.music && c) startMusic();
  if (!prefs.music) stopMusic();
}

function tone(freq: number, at: number, dur: number, opts: { type?: OscillatorType; gain?: number; bus?: GainNode | null; glide?: number; attack?: number } = {}) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "triangle";
  o.frequency.setValueAtTime(freq, at);
  if (opts.glide) o.frequency.exponentialRampToValueAtTime(opts.glide, at + dur);
  const peak = opts.gain ?? 0.3;
  const a = opts.attack ?? 0.008;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(opts.bus ?? sfxBus!);
  o.start(at);
  o.stop(at + dur + 0.05);
}

function noise(at: number, dur: number, gain: number, hp = 900, bus: GainNode | null = sfxBus) {
  const c = ctx!;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(bus!);
  src.start(at);
}

/** مؤثّرُ حركة — لا يتداخل اثنان في وميضٍ واحد (٤٠ مللي). */
export function sfx(name: Sfx) {
  if (!prefs.sfx) return;
  const c = audio();
  if (!c || c.state !== "running") return;
  const now = c.currentTime;
  if (name !== "hop" && name !== "roll" && performance.now() - last < 40) return;
  last = performance.now();
  switch (name) {
    case "tap": tone(880, now, 0.07, { type: "sine", gain: 0.18 }); break;
    case "pop": tone(660, now, 0.09, { type: "sine", gain: 0.22, glide: 990 }); break;
    case "place": tone(520, now, 0.12, { gain: 0.3, glide: 780 }); tone(1040, now + 0.03, 0.08, { type: "sine", gain: 0.1 }); break;
    case "hop": tone(700 + Math.random() * 120, now, 0.06, { type: "sine", gain: 0.16 }); break;
    case "roll": for (let i = 0; i < 6; i++) noise(now + i * 0.07 + Math.random() * 0.02, 0.04, 0.35, 1800); break;
    case "land": tone(180, now, 0.18, { type: "sine", gain: 0.45, glide: 90 }); noise(now, 0.05, 0.25, 1200); break;
    case "card": noise(now, 0.09, 0.4, 2500); tone(320, now, 0.06, { type: "sine", gain: 0.08 }); break;
    case "capture": tone(440, now, 0.12, { gain: 0.3, glide: 220 }); tone(330, now + 0.1, 0.16, { gain: 0.28, glide: 165 }); break;
    case "turn": tone(784, now, 0.16, { type: "sine", gain: 0.2 }); tone(1175, now + 0.12, 0.22, { type: "sine", gain: 0.18 }); break;
    case "error": tone(300, now, 0.14, { type: "square", gain: 0.08, glide: 220 }); break;
    case "win": [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, now + i * 0.1, 0.32, { gain: 0.26 })); break;
    case "lose": [440, 392, 349, 262].forEach((f, i) => tone(f, now + i * 0.14, 0.3, { type: "sine", gain: 0.2 })); break;
  }
}

// ── الموسيقى: حلقةٌ تُولَّد ──────────────────────────────────────────────
/** مقامُ كلّ لعبة: الجذرُ وسلّمُه الخماسيّ وسرعتُه. */
const MOODS: Record<string, { root: number; scale: number[]; bpm: number }> = {
  LUDO: { root: 262, scale: [0, 2, 4, 7, 9], bpm: 96 },
  JACKAROO: { root: 247, scale: [0, 2, 4, 7, 9], bpm: 92 },
  BALOOT: { root: 220, scale: [0, 3, 5, 7, 10], bpm: 76 },
  XO: { root: 294, scale: [0, 2, 4, 7, 9], bpm: 88 },
  CONNECT4: { root: 277, scale: [0, 2, 4, 7, 9], bpm: 90 },
  DOTS: { root: 233, scale: [0, 2, 5, 7, 9], bpm: 84 },
  LETTERS: { root: 208, scale: [0, 3, 5, 7, 10], bpm: 100 },
};
const PROG = [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 7, 11]];
let timer = 0;
let nextAt = 0;
let step = 0;
const hz = (root: number, semi: number) => root * Math.pow(2, semi / 12);

function startMusic() {
  if (timer || !ctx || !prefs.music) return;
  nextAt = ctx.currentTime + 0.1;
  timer = window.setInterval(schedule, 120);
  schedule();
}
function stopMusic() {
  clearInterval(timer);
  timer = 0;
}
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else void ctx.resume();
});

function schedule() {
  const c = ctx!;
  const mood = MOODS[kind] ?? MOODS.XO;
  const beat = 60 / mood.bpm / 2;
  while (nextAt < c.currentTime + 0.4) {
    const bar = Math.floor(step / 8) % PROG.length;
    const inBar = step % 8;
    if (inBar === 0) {
      // وترٌ ناعمٌ لكلّ مازورة
      for (const n of PROG[bar]) tone(hz(mood.root / 2, n), nextAt, beat * 8.4, { type: "sine", gain: 0.12, bus: musicBus, attack: 0.35 });
      tone(hz(mood.root / 4, PROG[bar][0]), nextAt, beat * 7, { type: "triangle", gain: 0.16, bus: musicBus, attack: 0.05 });
    }
    // نقراتٌ على السلّم الخماسيّ — بعضُ الخطوات صامتةٌ فلا تُقرأ آلةً تكرّر نفسها
    if ((step * 7 + bar) % 3 !== 1) {
      const deg = mood.scale[(step * 3 + bar * 2) % mood.scale.length];
      const oct = inBar % 4 === 3 ? 12 : 0;
      tone(hz(mood.root, deg + oct), nextAt, beat * 1.6, { type: "sine", gain: 0.1, bus: musicBus });
    }
    if (inBar % 4 === 2) noise(nextAt, 0.03, 0.05, 5000, musicBus);
    nextAt += beat;
    step++;
  }
}
