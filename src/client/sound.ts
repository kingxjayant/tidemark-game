// Tiny WebAudio synth. No assets, no network — works inside the Reddit webview.
let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 0) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + dur + 0.02);
}

export const sfx = {
  pour: () => tone(240 + Math.random() * 60, 0.09, 'triangle', 0.05, -60),
  plop: () => tone(520, 0.12, 'sine', 0.09, -220),
  tide: () => {
    tone(180, 0.7, 'sine', 0.12, -110);
    setTimeout(() => tone(260, 0.8, 'sine', 0.08, -150), 120);
  },
  star: (i: number) => setTimeout(() => tone(620 + i * 170, 0.22, 'triangle', 0.12, 120), i * 140),
  win: () => {
    [0, 1, 2].forEach((i) => setTimeout(() => tone(520 + i * 130, 0.3, 'triangle', 0.12, 90), i * 120));
  },
  click: () => tone(700, 0.06, 'square', 0.05, -120),
  setMuted: (m: boolean) => {
    muted = m;
  },
  isMuted: () => muted,
};
