import type { SupabaseClient } from "@supabase/supabase-js";
import { coberturaDoAtendimento, type Cobertura } from "@/lib/clube";

/** Sinal e saldo que a cliente tem na hora de cobrar um atendimento. */
export type ContaCliente = {
  /** saldo guardado, disponível para usar */
  saldo: number;
  /** sinal já pago por este agendamento */
  sinal: number;
  /** false = agendamento sem ficha de cliente: não há onde guardar troco */
  temCliente: boolean;
  /** o que o Clube ou um pacote paga */
  cobertura?: Cobertura;
};

export type SituacaoSinal = {
  client_id: string | null;
  balance: number;
  /** o salão pede sinal? */
  enabled: boolean;
  cancel_hours: number;
  suggested: number;
  deposit: {
    id: string;
    amount: number;
    status: "held" | "used" | "credited" | "forfeited";
    method: string;
    cancel_hours: number;
    created_at: string;
  } | null;
};

/**
 * Lança se falhar, de propósito: cobrar sem saber do sinal faria a recepção
 * pedir de novo o que a cliente já pagou.
 */
export async function situacaoSinal(supabase: SupabaseClient, appointmentId: string): Promise<SituacaoSinal> {
  const { data, error } = await supabase.rpc("appointment_credit" as never, { p_appointment: appointmentId } as never);
  if (error || !data) throw error ?? new Error("sem_resposta");
  return data as SituacaoSinal;
}

export async function contaDoAtendimento(supabase: SupabaseClient, appointmentId: string, extras: string[] = []): Promise<ContaCliente> {
  const [s, cobertura] = await Promise.all([
    situacaoSinal(supabase, appointmentId),
    coberturaDoAtendimento(supabase, appointmentId, extras),
  ]);
  return {
    saldo: Math.max(0, Number(s.balance)),
    sinal: s.deposit?.status === "held" ? Number(s.deposit.amount) : 0,
    temCliente: !!s.client_id,
    cobertura,
  };
}

const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100);

/**
 * Divide a conta entre sinal, saldo e o que falta receber. Tudo em centavos:
 * em reais, 0,1 + 0,2 deixava um resto que travava o botão. O banco refaz a
 * conta e recusa se não bater.
 *
 * `servicos` é a parte que sinal e saldo podem pagar (produtos do caixa são
 * vendidos à parte).
 */
export function dividirConta({ total, servicos, desconto, conta, usarSaldo }: {
  total: number;
  servicos: number;
  desconto: number;
  conta: ContaCliente | null;
  usarSaldo: boolean;
}) {
  const desc = Math.min(centavos(desconto), centavos(total));
  const produtos = Math.max(0, centavos(total) - centavos(servicos));
  const serv = Math.max(0, centavos(servicos) - desc);
  const sinal = Math.min(centavos(conta?.sinal ?? 0), serv);
  const sobraSinal = centavos(conta?.sinal ?? 0) - sinal;
  const podeUsar = Math.min(centavos(conta?.saldo ?? 0), serv - sinal);
  const saldo = usarSaldo ? podeUsar : 0;
  const faltaServicos = serv - sinal - saldo;
  return {
    liquido: (serv + produtos) / 100,
    sinal: sinal / 100,
    /** sinal maior que a conta: vira saldo */
    sobraSinal: sobraSinal / 100,
    podeUsar: podeUsar / 100,
    saldo: saldo / 100,
    falta: (faltaServicos + produtos) / 100,
    faltaServicos: faltaServicos / 100,
  };
}

/** Cobrança paga com dinheiro que já tinha entrado no caixa antes. */
export const jaRecebidoAntes = (metodo: string | null | undefined) => metodo === "saldo" || metodo === "sinal";

/** "24 horas", "1 hora", "3 dias" */
export function prazoTexto(horas: number): string {
  if (horas >= 48 && horas % 24 === 0) return `${horas / 24} dias`;
  return horas === 1 ? "1 hora" : `${horas} horas`;
}

/** O que acontece com o sinal se a própria cliente cancelar agora. */
export function sinalAoCancelar(startsAt: string, cancelHours: number, agora = Date.now()): "saldo" | "salao" {
  return agora <= new Date(startsAt).getTime() - cancelHours * 3_600_000 ? "saldo" : "salao";
}
