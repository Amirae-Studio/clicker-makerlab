// Synthetic MX profiles. The jacket snap precedes the housing impact on clicky switches.
// Brown has a subdued tactile bump, while the linear switches have only the impact.
export const switches = {
  Blue:  { type: "Clicky",  color: "#3983ed", snapHz: 8200, snap: 0.56, bodyHz: 1320, body: 0.25, rebound: 0.60 },
  Brown: { type: "Tactile", color: "#99603b", snapHz: 3200, snap: 0.08, bodyHz: 1540, body: 0.25, rebound: 0.64 },
  Black: { type: "Linear",  color: "#292830", snapHz: 0,    snap: 0,    bodyHz: 1120, body: 0.24, rebound: 0.78 },
  Red:   { type: "Linear",  color: "#ed4455", snapHz: 0,    snap: 0,    bodyHz: 1450, body: 0.18, rebound: 0.58 },
  White: { type: "Clicky",  color: "#ffffff", snapHz: 6250, snap: 0.22, bodyHz: 1240, body: 0.24, rebound: 0.72 },
  Green: { type: "Clicky",  color: "#16a574", snapHz: 7200, snap: 0.44, bodyHz: 1180, body: 0.31, rebound: 0.80 },
};
export type SwitchName = keyof typeof switches;
type Stroke = "down" | "up";

// Each contact excites a few rapidly decaying resonances. A short burst of
// noise gives the plastic some texture without a sustained electronic note.
export function renderStroke(name: SwitchName, stroke: Stroke, rate: number) {
  const p = switches[name];
  const up = stroke === "up";
  const samples = new Float32Array(Math.ceil(rate * 0.095));
  function hit(offset: number, hz: number, level: number, decay: number) {
    const start = Math.round(offset * rate);
    const step = 2 * Math.PI * hz / rate;
    // Excite a narrow band with short, irregular impulses as the parts collide.
    const radius = Math.exp(-step / 13);
    const feedback = 2 * radius * Math.cos(step);
    let prev = 0, older = 0;
    const fade = Math.exp(-1 / (decay * rate));
    let amplitude = level;
    for (let i = 0; i + start < samples.length && amplitude > 0.00002; i++) {
      const value = feedback * prev - radius * radius * older + Math.random() - 0.5;
      const noise = (value - older) * Math.sqrt(1 - radius);
      older = prev;
      prev = value;
      samples[start + i] += amplitude * (0.32 * Math.sin(step * i) + noise);
      amplitude *= fade;
    }
  }

  const contact = up ? 0.019 : 0.016;
  const level = p.body * (up ? p.rebound : 1);
  const pitch = p.bodyHz * (up ? 1.32 : 1);
  const snap = p.snap * (up ? 0.24 : 1);
  if (snap) {
    hit(0.003, p.snapHz, snap, 0.004);
    hit(0.005, p.snapHz * 0.81, snap * 0.48, 0.003);
    hit(0.010, p.snapHz * 0.57, snap * 0.28, 0.005);
  }
  hit(contact, pitch, level, 0.004);
  hit(contact, pitch * 2.35, level * (up ? 0.72 : 0.37), 0.002);
  hit(contact + 0.001, up ? 920 : 320, level * (up ? 0.4 : 0.55), 0.006);
  hit(contact + 0.003, pitch * 0.76, level * 0.45, 0.006);
  hit(contact + 0.006, pitch * 3.1, level * 0.22, 0.01);
  hit(contact + 0.009, 1770, level * 0.10, 0.016);
  // Faint early reflections from the shell, with no sustained ringing.
  for (const seconds of [0.0043, 0.0097, 0.0163]) {
    const delay = Math.round(seconds * rate);
    for (let i = delay; i < samples.length; i++) samples[i] += samples[i - delay] * 0.16;
  }
  // Keep release levels consistent across random impulses and device sample rates.
  const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  const gain = Math.hypot(level * 0.09, snap * 0.075) / rms;
  for (let i = 0; i < samples.length; i++) {
    const fade = Math.min(1, (samples.length - 1 - i) / (0.004 * rate));
    samples[i] = Math.tanh(samples[i] * gain) * fade;
  }
  return samples;
}

let context: AudioContext | undefined;
const buffers = new Map<string, AudioBuffer>();

// Start inside the user gesture. The audio clock keeps short taps audible
// even if the display drops frames while the 3D model is assembling.
export function clickSound(name: SwitchName, stroke: Stroke, delayMs = 0) {
  if (typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = context ??= new AC({ latencyHint: "interactive" });
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    const key = name + stroke;
    let buffer = buffers.get(key);
    if (!buffer) {
      const data = renderStroke(name, stroke, ctx.sampleRate);
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data, 0);
      buffers.set(key, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 0.975 + Math.random() * 0.05;
    source.connect(ctx.destination);
    source.start(ctx.currentTime + delayMs / 1000);
  } catch {
    // Audio may be unavailable. Keep the mechanical interaction usable.
  }
}
