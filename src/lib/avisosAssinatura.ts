import { graceUntil } from "@/lib/asaasBilling";

type Assinatura = { status: string; trial_ends_at: string; current_period_end: string | null };
export type AvisoAssinatura = { id: string; message: string; link_label: string };

/** Dias antes do fim em que o aviso reaparece, mesmo para quem dispensou o anterior. */
const FIM_DO_ACESSO = [7, 3, 1];
const MENSALIDADE = 3;

const diaBR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const curto = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/** Diferença em dias de calendário no Brasil: "amanhã" não depende da hora. */
export function diasAte(iso: string, agora: Date = new Date()): number {
  return Math.round((Date.parse(diaBR(new Date(iso))) - Date.parse(diaBR(agora))) / 86_400_000);
}

const quando = (dias: number, fim: Date) =>
  dias <= 0 ? `hoje (${curto(fim)})` : dias === 1 ? `amanhã (${curto(fim)})` : `em ${dias} dias (${curto(fim)})`;

/** Menor marco já alcançado: com 5 dias vale o de 7; com 2, o de 3. */
const marco = (dias: number) => FIM_DO_ACESSO.filter((m) => dias <= m).at(-1) ?? null;

/**
 * Aviso de assinatura no topo do painel, só para o dono. Um por vez.
 * `temAssinatura` = existe assinatura no Asaas. Salão em cortesia fica `active`
 * sem ela e não recebe aviso de vencimento.
 */
export function avisoAssinatura(
  s: Assinatura,
  temAssinatura: boolean,
  agora: Date = new Date(),
): AvisoAssinatura | null {
  const atraso = graceUntil(s, agora);
  if (atraso && (s.status === "past_due" || temAssinatura)) {
    return {
      // Dispensar vale só por hoje: amanhã o aviso volta.
      id: `atraso-${diaBR(agora)}`,
      message: `Ainda não recebemos o pagamento da sua assinatura. O painel continua liberado até ${curto(new Date(atraso))}. Depois, ele e o agendamento online ficam pausados até o pagamento.`,
      link_label: "Ver pagamento",
    };
  }

  const fimIso = s.status === "trialing" ? s.trial_ends_at : s.current_period_end;
  if (!fimIso || new Date(fimIso) <= agora) return null;
  const fim = new Date(fimIso);
  const dias = diasAte(fimIso, agora);

  if (temAssinatura && (s.status === "active" || s.status === "trialing")) {
    if (dias > MENSALIDADE) return null;
    return {
      id: `vence-${diaBR(fim)}`,
      message: `Sua mensalidade vence ${quando(dias, fim)}. Se você já pagou com cartão antes, a cobrança é automática.`,
      link_label: "Ver assinatura",
    };
  }

  const m = marco(dias);
  if (m === null) return null;
  if (s.status === "trialing") {
    return {
      id: `teste-${diaBR(fim)}-${m}`,
      message: `Seu teste grátis termina ${quando(dias, fim)}. Escolha um plano para continuar usando o painel.`,
      link_label: "Ver planos",
    };
  }
  if (s.status === "canceled") {
    return {
      id: `fim-${diaBR(fim)}-${m}`,
      message: `Sua assinatura foi cancelada e o acesso ao painel termina ${quando(dias, fim)}. Baixe uma cópia dos seus dados ou volte a assinar.`,
      link_label: "Ver opções",
    };
  }
  return null;
}
