/** Calls `onStep` every frame with how far along it is, from 0 to 1. Returns how to stop it. */
export function animate(duration: number, onStep: (t: number) => void): () => void {
  let start: number | null = null;
  let frame = requestAnimationFrame(function step(now) {
    start ??= now;
    const t = Math.min(1, (now - start) / duration);
    onStep(t);
    if (t < 1) frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}
