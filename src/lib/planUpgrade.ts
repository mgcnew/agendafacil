import { statusForPaymentEvent } from "./asaasBilling";
import { PLANS, type PlanId } from "./plans";

/**
 * Subir de plano no meio do mês: cobra na hora a diferença dos dias que faltam,
 * numa cobrança avulsa, e o plano novo só libera quando ela é paga. Regras puras.
 */

/** Menor cobrança que o Asaas aceita. Diferença abaixo disso não é cobrada. */
const MIN_CHARGE = 5;
const DAY = 86_400_000;

const brDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Diferença a pagar (R$) e quantos dias ela cobre. value 0 = sobe sem cobrar. */
export function upgradeCost(
  from: PlanId,
  to: PlanId,
  sub: { trial_ends_at: string | null; current_period_end: string | null },
  now: Date = new Date(),
): { value: number; days: number } {
  if (!sub.current_period_end) return { value: 0, days: 0 };
  const end = brDay(new Date(sub.current_period_end));
  // Quem pagou antes de o teste acabar tem dias grátis pela frente: não contam.
  const start = Math.max(now.getTime(), sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : 0);
  // Dias de calendário em Brasília: contar horas cobrava um pedaço de dia a mais.
  const days = Math.max(0, Math.round((Date.parse(end) - Date.parse(brDay(new Date(start)))) / DAY));
  // Tamanho do último mês pago (28 a 31 dias).
  const [y, m, d] = end.split("-").map(Number);
  const lastDayPrev = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const cycle = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, m - 2, Math.min(d, lastDayPrev))) / DAY);
  // Mais de um mês é possível: a renovação pode ter sido paga adiantada.
  const value = Math.round(((PLANS[to].value - PLANS[from].value) * days * 100) / cycle) / 100;
  return { value: value < MIN_CHARGE ? 0 : value, days };
}

/** Vencimento da diferença: 3 dias, sem passar do fim do período. YYYY-MM-DD em Brasília. */
export function upgradeDueDate(periodEnd: string, now: Date = new Date()): string {
  return brDay(new Date(Math.min(now.getTime() + 3 * DAY, Date.parse(periodEnd))));
}

/**
 * Referência da cobrança no Asaas. Leva o fim do período para que um aviso
 * atrasado (cartão avisa de novo ~30 dias depois) não suba o plano no mês seguinte.
 */
export function upgradeReference(salonId: string, from: PlanId, to: PlanId, periodEnd: string): string {
  return `${upgradePrefix(salonId)}${from}:${to}:${brDay(new Date(periodEnd))}`;
}

export const upgradePrefix = (salonId: string) => `upgrade:${salonId}:`;

export function parseUpgradeReference(ref: string | null | undefined) {
  const m = /^upgrade:([0-9a-f-]{36}):(\w+):(\w+):(\d{4}-\d{2}-\d{2})$/.exec(ref ?? "");
  if (!m || !(m[2] in PLANS) || !(m[3] in PLANS)) return null;
  return { salonId: m[1], from: m[2] as PlanId, to: m[3] as PlanId, period: m[4] };
}

/**
 * Plano que o aviso sobre a diferença manda gravar. null = nada a fazer.
 * Repetir o mesmo aviso devolve o mesmo plano, para refazer o que tiver falhado.
 */
export function planForUpgradeEvent(
  row: { plan: string; pending_plan: string | null; current_period_end: string | null },
  ref: { from: PlanId; to: PlanId; period: string },
  event: string | undefined,
): PlanId | null {
  if (!row.current_period_end || brDay(new Date(row.current_period_end)) !== ref.period) return null;
  const status = statusForPaymentEvent(event);
  if (status === "active") {
    // Já subiu e agendou a descida: o segundo aviso não desfaz o agendamento.
    if (row.plan === ref.to) return row.pending_plan ? null : ref.to;
    return row.plan === ref.from ? ref.to : null;
  }
  // Estorno da diferença: volta ao plano de antes, a assinatura continua.
  if (status === "canceled") return row.plan === ref.to || row.plan === ref.from ? ref.from : null;
  return null;
}
