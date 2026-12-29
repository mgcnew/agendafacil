import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cobra um atendimento (finaliza + registra no caixa, com desconto/split).
 * Usado tanto pelo Caixa quanto pela Agenda — mesma função, mesmo
 * comportamento, pra não haver discrepância entre os dois fluxos de
 * fechamento.
 */
export type ResultadoCobranca = {
  stock_warnings?: string[];
  cash_recorded?: boolean;
  amount?: number;
};

/**
 * Finalizou o atendimento mas a receita NÃO entrou no caixa, porque não havia
 * caixa aberto na hora. O `charge_appointment` sempre avisou isso no retorno
 * (`cash_recorded`), e ninguém lia: o atendimento saía como concluído, o
 * dinheiro não aparecia em lugar nenhum e a tela dizia que deu tudo certo.
 *
 * O valor zero não conta — aí não havia nada a lançar, e avisar seria ruído.
 */
export function receitaNaoEntrouNoCaixa(r: ResultadoCobranca | null): boolean {
  return r?.cash_recorded === false && Number(r?.amount ?? 0) > 0;
}

export async function chargeAppointment(
  supabase: SupabaseClient,
  appointmentId: string,
  payment: string,
  discount: number,
  splits?: { method: string; amount: number }[],
  rewardId?: string | null,
  uso?: { saldo: number; troco: number },
): Promise<ResultadoCobranca | null> {
  const params: Record<string, unknown> = {
    p_appointment: appointmentId,
    p_discount: discount || 0,
  };
  if (rewardId) params.p_reward = rewardId;
  if (uso?.saldo) params.p_credit = uso.saldo;
  if (uso?.troco) params.p_change = uso.troco;
  if (splits && splits.length > 1) {
    params.p_splits = splits;
  } else {
    params.p_payment_method = payment;
  }
  const { data, error } = await supabase.rpc("charge_appointment" as never, params as never);
  if (error) throw error;
  return data as ResultadoCobranca | null;
}

/** Vale de conquista da cliente, como o caixa recebe do banco. */
export type ValeConquista = {
  id: string;
  title: string;
  label: string;
  type: "percent" | "amount" | "service";
  value: number;
  service_id: string | null;
  service_name: string | null;
  /** preço do serviço grátis neste atendimento (null = não está nele) */
  service_price: number | null;
  expires_at: string;
};

/** Vales que a cliente deste atendimento pode usar agora. Falha → lista vazia. */
export async function valesDoAtendimento(
  supabase: SupabaseClient,
  appointmentId: string,
): Promise<ValeConquista[]> {
  const { data, error } = await supabase.rpc("appointment_rewards" as never, { p_appointment: appointmentId } as never);
  if (error || !Array.isArray(data)) return [];
  return data as ValeConquista[];
}

/**
 * Quanto o vale desconta, para mostrar antes de cobrar. O banco recalcula
 * na hora de finalizar (é o valor que vale). `extras` são serviços somados
 * agora no caixa, que ainda não estão no atendimento. Null = o serviço
 * grátis não está neste atendimento.
 */
export function descontoDoVale(
  v: ValeConquista,
  total: number,
  extras: { service_id: string; price: number }[] = [],
): number | null {
  let d: number | null;
  if (v.type === "percent") d = Math.round(total * Number(v.value)) / 100;
  else if (v.type === "amount") d = Number(v.value);
  else {
    const noAtendimento = v.service_price != null ? Number(v.service_price) : null;
    const extra = extras.filter((e) => e.service_id === v.service_id).map((e) => e.price);
    const precos = [...(noAtendimento != null ? [noAtendimento] : []), ...extra];
    d = precos.length ? Math.max(...precos) : null;
  }
  return d == null ? null : Math.min(d, total);
}

/** Os vales no formato do modal de cobrança (desconto já calculado). */
export function valesParaCobranca(
  vales: ValeConquista[],
  total: number,
  extras: { service_id: string; price: number }[] = [],
) {
  return vales.map((v) => {
    const discount = descontoDoVale(v, total, extras);
    return {
      id: v.id,
      title: v.title,
      label: v.label,
      discount,
      motivo: discount == null ? `Coloque ${v.service_name ?? "o serviço"} no atendimento para usar.` : undefined,
    };
  });
}

/** Adiciona um serviço extra ao atendimento (soma no total_price; comissão é calculada normalmente ao finalizar). */
export async function addAppointmentService(
  supabase: SupabaseClient,
  appointmentId: string,
  serviceId: string,
): Promise<void> {
  const { error } = await supabase.rpc("add_appointment_service" as never, {
    p_appointment: appointmentId,
    p_service_id: serviceId,
  } as never);
  if (error) throw error;
}
