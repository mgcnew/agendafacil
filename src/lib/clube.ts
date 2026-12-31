import type { SupabaseClient } from "@supabase/supabase-js";

export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

/** [1,2,3,4] → "seg a qui"; [0..6] → "todos os dias"; [1,3] → "seg, qua" */
export function diasTexto(dias: number[]): string {
  const d = [...dias].sort((a, b) => a - b);
  if (d.length === 7) return "todos os dias";
  const seguidos = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (seguidos && d.length > 2) return `${DIAS[d[0]]} a ${DIAS[d[d.length - 1]]}`;
  return d.map((x) => DIAS[x]).join(", ");
}

/** "2027-02-15" → "15/02" (sem fuso: é data de calendário). */
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export type LinhaCobertura = {
  line_id: string | null;
  service_id: string | null;
  name: string;
  price: number;
  source: "club" | "package" | null;
  reason: "not_in_plan" | "chair_rent" | "weekday" | "limit" | "interval" | "open" | "late" | null;
  plan: string | null;
  used: number | null;
  total: number | null;
};
export type Cobertura = { id: string; covered: number; lines: LinhaCobertura[] };

/** Por que o Clube não paga este serviço. Fora do plano não é aviso: é extra. */
const MOTIVO: Record<string, string> = {
  weekday: "fora dos dias do plano",
  limit: "os usos do mês acabaram",
  interval: "ainda não passou o intervalo mínimo do plano",
  open: "ela já tem outro horário aberto pelo plano",
  late: "mensalidade atrasada",
  chair_rent: "este profissional fica fora do Clube",
};

/**
 * Lança se falhar, de propósito: cobrar sem saber do pacote ou do Clube faria a
 * recepção pedir de novo o que a cliente já pagou.
 */
export async function coberturaDoAtendimento(supabase: SupabaseClient, id: string, extras: string[] = []): Promise<Cobertura> {
  const { data, error } = await supabase.rpc("appointment_coverage" as never, { p_appointment: id, p_extra: extras } as never);
  if (error || !data) throw error ?? new Error("sem_resposta");
  return data as Cobertura;
}

/** Coberturas dos horários abertos do período, por agendamento. Falhou → sem selo. */
export async function selosDoPeriodo(supabase: SupabaseClient, salonId: string, de: string, ate: string): Promise<Map<string, Cobertura>> {
  const { data, error } = await supabase.rpc("coverage_badges" as never, { p_salon: salonId, p_from: de, p_to: ate } as never);
  if (error || !Array.isArray(data)) return new Map();
  return new Map((data as Cobertura[]).map((c) => [c.id, c]));
}

/** "Clube 2/4", "Pacote 1/5" ou null. O número já conta este atendimento. */
export function seloCobertura(c: Cobertura | undefined | null): string | null {
  const l = c?.lines.find((x) => x.source);
  if (!l) return null;
  const nome = l.source === "club" ? "Clube" : "Pacote";
  return l.total == null ? nome : `${nome} ${Number(l.used) + 1}/${l.total}`;
}

/** Motivo de cobrar normal de quem é assinante, para avisar antes. */
export function avisoCobertura(c: Cobertura | undefined | null): string | null {
  const l = c?.lines.find((x) => !x.source && x.reason && MOTIVO[x.reason]);
  return l ? `${l.name}: ${MOTIVO[l.reason!]}. Cobrar normal.` : null;
}

/** O que sobra para o salão com `usos` atendimentos no mês (antes de produtos e tarifas). */
export function sobraDoPlano(preco: number, comissao: number, usos: number): number {
  return Math.round((preco - comissao * usos) * 100) / 100;
}

export type SituacaoAssinante = "ok" | "vence" | "atrasado" | "cancelado";
/** Situação pelo primeiro dia sem benefício (`renova`) e o dia de hoje, ambos "AAAA-MM-DD". */
export function situacaoAssinante(status: string, renova: string, hoje: string): SituacaoAssinante {
  if (status === "cancelled") return "cancelado";
  const faltam = diasEntre(hoje, renova);
  return faltam <= 0 ? "atrasado" : faltam <= 3 ? "vence" : "ok";
}
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

// ── Link da cliente ──────────────────────────────────────────────────────────

export type MeuClube = {
  plan: string;
  starts_on: string;
  renews_on: string;
  cancelled: boolean;
  weekdays: number[];
  cancel_hours: number;
  min_interval_days: number;
  /** profissionais que não atendem pelo Clube */
  members_off: string[];
  items: { service_id: string; name: string; total: number | null; used: number; booked: number; last_used: string | null }[];
};

/**
 * Quais serviços escolhidos entram no plano naquele dia. Só para avisar o preço
 * antes: quem decide é o banco, na hora de finalizar.
 */
export function incluidosNoPlano(c: MeuClube | null, servicos: string[], dia: string, membro: string | null): Set<string> {
  const fora = new Set<string>();
  if (!c || dia < c.starts_on || dia >= c.renews_on) return fora;
  if (!c.weekdays.includes(new Date(`${dia}T12:00:00Z`).getUTCDay())) return fora;
  if (membro && c.members_off.includes(membro)) return fora;
  return new Set(servicos.filter((s) => {
    const i = c.items.find((x) => x.service_id === s);
    if (!i) return false;
    if (i.total == null ? i.booked > 0 : i.used + i.booked >= i.total) return false;
    return !(c.min_interval_days > 0 && i.last_used && Math.abs(diasEntre(i.last_used, dia)) < c.min_interval_days);
  }));
}
