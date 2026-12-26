/**
 * The lock's marimba: nine bars of C pentatonic, struck with Web Audio. Each bar is its fundamental with
 * a rosewood bar's two inharmonic partials (3.93 and 9.5 times it), the mallet's breath of noise, and a
 * decay that shortens as the pitch climbs. The Airform data room's instrument, retold.
 */
/** the pads in reading order, numbered 1 to 9: high at the left of the top row, low in the middle */
const BARS = [
  { name: "D", octave: 5, freq: 587.33 },
  { name: "E", octave: 5, freq: 659.25 },
  { name: "G", octave: 5, freq: 783.99 },
  { name: "G", octave: 4, freq: 392 },
  { name: "A", octave: 4, freq: 440 },
  { name: "C", octave: 5, freq: 523.25 },
  { name: "C", octave: 4, freq: 261.63 },
  { name: "D", octave: 4, freq: 293.66 },
  { name: "E", octave: 4, freq: 329.63 },
] as const;
export const BAR_NAMES = BARS.map((b) => b.name);

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let breath: AudioBuffer | null = null;

function ready(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof AudioContext === "undefined") return null;
  ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  master.connect(comp).connect(ctx.destination);
  out = master;
  const n = Math.floor(ctx.sampleRate * 0.03);
  breath = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = breath.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  return ctx;
}

function sound(a: AudioContext, partials: [freq: number, amp: number, decay: number][], gain: number, noise: [freq: number, gain: number], delay: number) {
  const t = a.currentTime + 0.004 + delay;
  const bar = a.createGain();
  bar.gain.value = gain;
  bar.connect(out!);
  for (const [freq, amp, decay] of partials) {
    const osc = a.createOscillator();
    osc.frequency.value = freq;
    const g = a.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(amp * 0.001, t + decay);
    osc.connect(g).connect(bar);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }
  const src = a.createBufferSource();
  src.buffer = breath;
  const band = a.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = noise[0];
  band.Q.value = 0.8;
  const g = a.createGain();
  g.gain.value = noise[1];
  src.connect(band).connect(g).connect(bar);
  src.start(t);
}

/** the first press on a page wakes the sound; a note asked for meanwhile waits for it rather than being lost */
function play(fn: (a: AudioContext) => void) {
  const a = ready();
  if (!a) return;
  if (a.state === "running") fn(a);
  else void a.resume().then(() => fn(a), () => {});
}

export function strike(bar: number, velocity = 0.8, delay = 0) {
  const b = BARS[bar];
  if (!b) return;
  play((a) =>
    sound(
      a,
      [
        [b.freq, 1, Math.max(0.3, 1.9 - (b.octave - 4) * 0.35)],
        [b.freq * 3.93, 0.28 + velocity * 0.22, 0.32],
        [b.freq * 9.5, 0.06 + velocity * 0.1, 0.09],
      ],
      0.55 * (0.35 + velocity * 0.65),
      [Math.min(9000, b.freq * 4 + 1500 * velocity), 0.18 * velocity],
      delay,
    ),
  );
}
/** the tune that wasn't it: two low knocks, damped */
export const thud = () => play((a) => [0, 0.11].forEach((d) => sound(a, [[131 - d * 200, 0.9, 0.16]], 0.5, [420, 0.5], d)));
/** the way in: up the bars */
export const opened = () => [6, 8, 4, 1, 2].forEach((b, i) => strike(b, 0.42 + i * 0.07, i * 0.07));
/** a card drawn out of the stack, or dropped back into it */
export const card = (up: boolean) => play((a) => sound(a, [[up ? 520 : 390, 0.12, 0.05]], 0.35, [up ? 2600 : 1500, 0.5], 0));
