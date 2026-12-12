/**
 * صوتُ الطاولات (القاعدة ٥٥٩) — **بقرار المالك**: موسيقى هادئة ومؤثّراتٌ للحركات، ولكلٍّ زرُّه في رأس
 * اللعبة. **نغماتٌ مركّبةٌ لا ملفّات** كصوت التطبيق (القاعدة ٣٦): WebAudio يُنشأ عند أوّل لمسة لا قبلها،
 * ومن طلب «قلّل الحركة» يبدأ صامتاً. والموسيقى حلقةٌ حماسيّةٌ تُولَّد (القاعدة ٥٦٠)، أو ملفٌّ يُرفع من اللوحة.
 */
export type SoundPrefs = { music: boolean; sfx: boolean };
export type Sfx = "tap" | "place" | "roll" | "land" | "hop" | "card" | "turn" | "win" | "lose" | "error" | "pop" | "capture";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
export const prefs: SoundPrefs = { music: true, sfx: true };
/** مستوى الموسيقى تحت المؤثّرات — أخفضُ من الحلقة الحماسيّة (٠٫٢) بقرار المالك (القاعدة ٥٦٨). */
// أعلى بنحو ٩ ديسيبل (القاعدة ٥٧٥) — **بقرار المالك**: «جدّاً منخفض». والأصواتُ القصيرة على حالها.
const MUSIC_LEVEL = 0.42;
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
  musicBus.gain.value = prefs.music ? MUSIC_LEVEL : 0;
  /*
    الموسيقى تمرّ بمرشّحٍ يقصّ الحدّة وصدىً خفيف (القاعدة ٥٦٨): الحدّةُ فوق ألفين ونصف هي ما يُسمع
    مزعجاً بعد دقائق، والصدى يجعل النغماتِ القليلة غرفةً لا نقراتٍ عارية.
  */
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 2400;
  soft.Q.value = 0.4;
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.32;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.28;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  musicBus.connect(soft);
  soft.connect(master);
  soft.connect(echo);
  echo.connect(feedback).connect(echo);
  echo.connect(wet).connect(master);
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

/** موسيقى مرفوعةٌ من اللوحة (القاعدة ٥٦٠) تحلّ محلّ المولَّدة — تُعاد بلا نهاية وتتبع زرَّها. */
let track: HTMLAudioElement | null = null;
let trackUrl = "";
export function setMusicUrl(url: string) {
  if (url === trackUrl) return;
  trackUrl = url;
  track?.pause();
  track = null;
  if (url) {
    track = new Audio(url);
    track.loop = true;
    track.volume = 0.55;
  }
  if (prefs.music && ctx) {
    stopMusic();
    startMusic();
  }
}

export function setKind(k: string) {
  if (k === kind) return;
  kind = k;
}

export function setPrefs(next: Partial<SoundPrefs>) {
  Object.assign(prefs, next);
  const c = ctx;
  if (c && musicBus && sfxBus) {
    musicBus.gain.setTargetAtTime(prefs.music ? MUSIC_LEVEL : 0, c.currentTime, 0.25);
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

const noiseCache = new Map<number, AudioBuffer>();
function noise(at: number, dur: number, gain: number, hp = 900, bus: GainNode | null = sfxBus) {
  const c = ctx!;
  // ضجيجٌ لكلّ طولٍ يُصنع مرّة: الإيقاعُ يطلبه عشرَ مرّاتٍ في الثانية.
  const k = Math.round(dur * 1000);
  let buf = noiseCache.get(k);
  if (!buf) {
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noiseCache.set(k, buf);
  }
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

// ── الموسيقى: حلقةٌ دافئةٌ هادئة تُولَّد (القاعدة ٥٦٨) ────────────────────────
/**
 * **بقرار المالك** بعد أن قُرئت الحماسيّةُ (القاعدة ٥٦٠) مزعجة: كان فيها لحنٌ بموجةٍ مربّعة وتصفيقٌ
 * وصنجٌ على كلّ ثُمن — حدّةٌ لا تهدأ. صارت حلقةً دافئة: وترٌ ليّنٌ يتنفّس، وباصٌ على الأوّل والثالث،
 * وطبلةٌ خفيفة، وجملةٌ لحنيّةٌ نقريّة كالقانون تتكرّر بتنويعٍ لا عشوائيّةٌ في كلّ خطوة، والهاتُ
 * همسٌ لا صنج. أبطأ (٨٨–٩٨) ونغماتُها جيبيّةٌ ومثلّثة، وكلُّها خلف مرشّحٍ وصدى.
 */
const MOODS: Record<string, { root: number; scale: number[]; bpm: number }> = {
  LUDO: { root: 262, scale: [0, 2, 4, 7, 9], bpm: 94 },
  JACKAROO: { root: 247, scale: [0, 2, 4, 7, 9], bpm: 92 },
  BALOOT: { root: 220, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 88 },
  XO: { root: 294, scale: [0, 2, 4, 7, 9], bpm: 96 },
  CONNECT4: { root: 277, scale: [0, 2, 4, 7, 9], bpm: 96 },
  DOTS: { root: 233, scale: [0, 2, 5, 7, 9], bpm: 90 },
  LETTERS: { root: 208, scale: [0, 3, 5, 7, 10], bpm: 98 },
};
/** أربعُ مازوراتٍ تدور: الأولى، فالسادسة، فالرابعة، فالخامسة — دافئةٌ لا تتوتّر. */
const PROG = [0, 9, 5, 7];
const KICK = [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0];
/** الجملةُ: درجاتُ السلّم على ستّ عشريّات المازورة، و-١ سكوت — تتكرّر وتتنوّع في المازورة الرابعة. */
const PHRASE = [2, -1, -1, 4, -1, 3, -1, -1, 1, -1, 2, -1, -1, -1, 0, -1];
const ANSWER = [4, -1, -1, 3, -1, 2, -1, 1, 2, -1, -1, -1, 0, -1, -1, -1];
let timer = 0;
let nextAt = 0;
let step = 0;
const hz = (root: number, semi: number) => root * Math.pow(2, semi / 12);

function kick(at: number) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(110, at);
  o.frequency.exponentialRampToValueAtTime(48, at + 0.14);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.45, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
  o.connect(g).connect(musicBus!);
  o.start(at);
  o.stop(at + 0.32);
}

/** نقرةٌ كالقانون: مثلّثةٌ تنطفئ سريعاً، ومعها أوكتافُها الجيبيّ همساً. */
function pluck(freq: number, at: number, dur: number, gain: number) {
  tone(freq, at, dur, { type: "triangle", gain, bus: musicBus, attack: 0.004 });
  tone(freq * 2, at, dur * 0.6, { type: "sine", gain: gain * 0.25, bus: musicBus, attack: 0.004 });
}

function startMusic() {
  if (!prefs.music) return;
  if (track) {
    stopSynth();
    void track.play().catch(() => {});
    return;
  }
  if (timer || !ctx) return;
  nextAt = ctx.currentTime + 0.1;
  timer = window.setInterval(schedule, 120);
  schedule();
}
function stopSynth() {
  clearInterval(timer);
  timer = 0;
}
function stopMusic() {
  stopSynth();
  track?.pause();
}
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  if (document.hidden) {
    void ctx.suspend();
    track?.pause();
  } else {
    void ctx.resume();
    if (prefs.music) void track?.play().catch(() => {});
  }
});

function schedule() {
  const c = ctx!;
  const mood = MOODS[kind] ?? MOODS.XO;
  const six = 60 / mood.bpm / 4;
  while (nextAt < c.currentTime + 0.35) {
    const bar = Math.floor(step / 16) % PROG.length;
    const s16 = step % 16;
    const root = PROG[bar];
    if (KICK[s16]) kick(nextAt);
    // همسٌ على الثاني والرابع لا صنجٌ على كلّ ثُمن.
    if (s16 === 4 || s16 === 12) noise(nextAt, 0.05, 0.08, 5200, musicBus);
    // الباص: الجذرُ على الأوّل والثالث، طويلٌ ليّن.
    if (s16 === 0 || s16 === 8) tone(hz(mood.root / 4, root), nextAt, six * 7, { type: "sine", gain: 0.32, bus: musicBus, attack: 0.02 });
    // الوترُ يتنفّس: يدخل ببطء أوّلَ المازورة ويبقى.
    if (s16 === 0) {
      for (const n of [0, 4, 7]) tone(hz(mood.root / 2, root + n), nextAt, six * 15, { type: "sine", gain: 0.06, bus: musicBus, attack: 0.35 });
    }
    // الجملةُ ثمّ جوابُها: تتكرّر فتُحفظ، وتتنوّع فلا تُملّ.
    const line = bar === 3 ? ANSWER : PHRASE;
    const deg = line[s16];
    if (deg >= 0) {
      const semi = mood.scale[deg % mood.scale.length] + (bar === 1 ? 2 : 0);
      pluck(hz(mood.root, semi), nextAt, six * 3, 0.1);
    }
    nextAt += six;
    step++;
  }
}
