// Time in ms. Even a tap shorter than one frame completes a downstroke.
export const MIN_PRESS_MS = 42;
export type Press = { downAt: number; upAt: number };

export function pressDepth(press: Press | null, now: number) {
  if (!press) return 0;
  const down = Math.min(1, Math.max(0, (now - press.downAt) / 24));
  if (now < press.upAt) return down * down;
  const up = (now - press.upAt) / 30;
  if (up < 1) return 1 - up * up;
  // A small, silent rebound against the top stop.
  if (up < 2) return 0.05 * Math.sin(Math.PI * (up - 1));
  return 0;
}
