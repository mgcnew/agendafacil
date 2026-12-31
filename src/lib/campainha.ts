/**
 * Dois toques curtos, feitos na hora, sem arquivo de som. O navegador só deixa
 * tocar depois de um toque da pessoa na página: chame `prepararSom` num clique.
 */
let ctx: AudioContext | null = null;

export async function prepararSom(): Promise<boolean> {
  try {
    ctx ??= new AudioContext();
    await ctx.resume();
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function tocarCampainha() {
  if (!ctx || ctx.state !== "running") return;
  for (const [i, hz] of [880, 660].entries()) {
    const t = ctx.currentTime + i * 0.35;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.65);
  }
}
