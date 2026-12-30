/** Every sound is synthesised here, so there are no audio files to load or license. */

// C major pentatonic: any run of these sounds good over all four finish chords.
const SCALE = [0, 2, 4, 7, 9];
// Clean reps walk round C, Am, F, G, so a long session turns into a tune.
const CHORDS = [
  [0, 4, 7, 12],
  [-3, 0, 4, 9],
  [-7, 0, 5, 9],
  [-5, 2, 7, 11],
];
const hz = (semitone: number) => 523.25 * 2 ** (semitone / 12);

let ctx: AudioContext | undefined;
let out: GainNode | undefined;
let noise: AudioBuffer | undefined;
let volume = 0.8;

/** Browsers only allow audio after a tap or key press, so call this from one. */
export function unlock(): void {
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      const limiter = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = volume;
      out.connect(limiter).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    // No audio on this device: the app still works silently.
  }
}

export function setVolume(value: number): void {
  volume = value;
  if (out) out.gain.value = value;
}

function tone(freq: number, level: number, length: number, type: OscillatorType, delay = 0, slideTo?: number) {
  if (!ctx || !out || !volume) return;
  const at = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(level, at + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

/** Wooden piece-on-board knock. */
function knock(level: number, pitch: number) {
  if (!ctx || !out || !noise || !volume) return;
  const at = ctx.currentTime;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();
  src.buffer = noise;
  filter.type = 'bandpass';
  filter.frequency.value = pitch * 7;
  filter.Q.value = 1.1;
  env.gain.setValueAtTime(level, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  src.connect(filter).connect(env).connect(out);
  src.start(at);
  tone(pitch, level * 0.9, 0.09, 'sine', 0, pitch * 0.6);
}

export const sound = {
  /** `run` is how many correct moves in a row this rep; `combo` adds sparkle. */
  move(run: number, combo: number, capture: boolean) {
    knock(capture ? 0.95 : 0.7, capture ? 190 : 240);
    const step = Math.min(run - 1, 11);
    const note = SCALE[step % 5] + 12 * Math.floor(step / 5);
    const heat = Math.min(combo / 40, 1);
    tone(hz(note), 0.13, 0.22, 'triangle');
    if (heat > 0.1) tone(hz(note + 12), 0.05 * heat, 0.3, 'sine', 0.015);
  },
  reply(capture: boolean) {
    knock(capture ? 0.55 : 0.38, capture ? 160 : 185);
  },
  finish(cleanRep: number, clean: boolean) {
    const chord = CHORDS[Math.max(cleanRep - 1, 0) % CHORDS.length];
    chord.forEach((n, i) => tone(hz(n), clean ? 0.12 : 0.06, 0.45, 'triangle', 0.05 + i * 0.045));
    if (clean) tone(hz(chord[0] - 24), 0.2, 0.4, 'sine', 0.05);
  },
  levelUp() {
    [0, 4, 7, 12, 16, 19].forEach((n, i) => tone(hz(n), 0.1, 0.5, 'triangle', 0.2 + i * 0.06));
  },
  miss() {
    tone(196, 0.16, 0.16, 'sine', 0, 147);
  },
};

export function buzz(on: boolean, pattern: number | number[]): void {
  if (!on) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported here.
  }
}
