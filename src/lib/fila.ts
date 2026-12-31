import { formatDuration, formatTime } from "@/lib/utils";

/** Fila de senhas: tipos e textos divididos entre o celular da cliente, o painel e o telão. */

export type EstadoSenha = "waiting" | "called" | "serving" | "done" | "left" | "no_show" | "removed";

/** Liberada pela plataforma para este salão e ligada por ele. */
export const usaFila = (s: { queue_available: boolean; queue_enabled: boolean }) => !!s.queue_available && !!s.queue_enabled;

/** O que `public_queue_info` devolve. */
export type InfoFila = {
  enabled: boolean;
  open: boolean;
  via_link?: boolean;
  now?: string;
  accepting?: boolean;
  /** O código do QR confere, ou o salão libera pelo link. */
  allowed?: boolean;
  waiting?: number;
  full?: boolean;
  too_late?: boolean;
  est_at?: string | null;
  tolerance?: number;
  /** Quem está atendendo a fila agora. */
  members?: string[];
};

/** O que `public_queue_mine` devolve. */
export type MinhaSenha = {
  now: string;
  number: number;
  state: EstadoSenha;
  skips: number;
  calls: number;
  ahead: number;
  est_at: string | null;
  member: string;
  services: string;
  on_my_way: boolean;
  push: boolean;
  notify_ahead: number;
  tolerance: number;
};

export type MembroFila = {
  id: string;
  name: string;
  photo_url: string | null;
  on: boolean;
  joined: boolean;
  /** Tem serviços marcados: já vem escolhido ao abrir a fila. */
  serves: boolean;
  serving: { id: string; client: string; since: string; until: string; price: number | null; services: string; number: number | null } | null;
  called: { id: string; called_at: string; calls: number; skips: number; can_skip: boolean } | null;
  next: { at: string; client: string } | null;
};
export type SenhaFila = {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  state: "waiting" | "called";
  minutes: number;
  member_id: string | null;
  called_member_id: string | null;
  created_at: string;
  on_my_way: boolean;
  skips: number;
  est_at: string | null;
  services: string;
  /** Já tem horário hoje com o mesmo celular. Só a equipe vê. */
  booked_at: string | null;
  client: { id: string; name: string } | null;
};
export type Desistencia = { id: string; number: number; name: string; left_at: string; called_member_id: string | null; services: string };
export type QuadroFila = {
  now: string;
  open: boolean;
  accepting: boolean;
  tolerance: number;
  max: number;
  done: number;
  gone: number;
  members: MembroFila[];
  tickets: SenhaFila[];
  /** Quem desistiu hoje pelo celular, do mais recente para o mais antigo. */
  left?: Desistencia[];
};
export type Chamada = { called: boolean; ticket_id: string; number: number; name: string; minutes?: number; next_at?: string; next_client?: string | null };
export type TelaTV =
  | { open: false }
  | { open: true; accepting: boolean; code: string; waiting: number; calls: { id: string; number: number; name: string; member: string; state: EstadoSenha; calls: number }[] };

/** Minutos entre dois horários do servidor: o relógio do celular pode estar errado. */
export const minutosAte = (iso: string, agora: string) => Math.max(0, Math.round((Date.parse(iso) - Date.parse(agora)) / 60_000));

const de5 = (n: number) => Math.round(n / 5) * 5;

/**
 * A espera é sempre uma faixa: 10% a menos até 25% a mais, de 5 em 5 minutos.
 * Um número exato viraria promessa. Valores iniciais, a ajustar no piloto.
 */
export function faixaEspera(min: number): { de: number; ate: number } | null {
  if (min < 5) return null;
  const de = de5(min * 0.9);
  return { de, ate: Math.max(de + 5, de5(min * 1.25)) };
}

/** "entre 1h10 e 1h35"; perto de zero, "menos de 5 min"; sem previsão, null. */
export function textoEspera(estimado: string | null | undefined, agora: string | undefined): string | null {
  if (!estimado || !agora) return null;
  const f = faixaEspera(minutosAte(estimado, agora));
  return f ? `entre ${formatDuration(f.de)} e ${formatDuration(f.ate)}` : "menos de 5 min";
}

/** "por volta de 15:40", de 5 em 5 minutos. */
export function horaPrevista(estimado: string | null): string | null {
  if (!estimado) return null;
  const passo = 5 * 60_000;
  return formatTime(new Date(Math.ceil(Date.parse(estimado) / passo) * passo).toISOString());
}

/** Desistências que ainda merecem aviso: da última meia hora e não fechadas neste aparelho. */
export const desistenciasNovas = (q: Pick<QuadroFila, "now" | "left">, vistas: string[]) =>
  (q.left ?? []).filter((d) => !vistas.includes(d.id) && Date.parse(q.now) - Date.parse(d.left_at) < 30 * 60_000);

const diaBR = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
/** "15:40" ou "amanhã às 11:00": o próximo marcado pode estar a até 24 horas daqui. */
export const horaMarcada = (iso: string, agora: string) => (diaBR(iso) === diaBR(agora) ? "" : "amanhã às ") + formatTime(iso);

export const pessoas = (n: number) => (n === 1 ? "1 pessoa" : `${n} pessoas`);

/** Endereço que vai no QR. O código muda em "Gerar novo QR" e o antigo para de valer. */
export const linkDoQr = (origem: string, slug: string, codigo: string) => `${origem}/${slug}/senha?c=${codigo}`;

export const mensagemVez = (nome: string, numero: number, salao: string) =>
  `Olá, ${nome.split(" ")[0]}! É a vez da sua senha ${numero} em ${salao}. Você está por perto?`;

/** Atrasado há mais de 1 hora: provavelmente alguém esqueceu de finalizar. */
export const esqueceuDeFinalizar = (ate: string, agora: string) => Date.parse(agora) - Date.parse(ate) > 60 * 60_000;

const ERROS: Record<string, string> = {
  queue_disabled: "A fila de senhas não está disponível neste salão.",
  queue_closed: "A fila está fechada no momento.",
  queue_full: "A fila está cheia agora. Tente de novo daqui a pouco.",
  queue_too_late: "Não dá mais tempo de atender hoje. Agende para outro dia.",
  queue_code_invalid: "Este QR não vale mais. Peça o novo no balcão.",
  queue_name_required: "Informe o nome.",
  phone_in_queue: "Este celular já tem uma senha na fila.",
  telefone_invalido: "Confira o celular: precisa ser um número com DDD.",
  queue_device: "Seu navegador está bloqueando o que a senha precisa. Saia do modo privado ou peça a senha no balcão.",
  invalid_services: "Um dos serviços não está mais disponível. Escolha de novo.",
  invalid_member: "Esse profissional não está atendendo a fila agora. Escolha outro.",
  queue_no_members: "Escolha pelo menos um profissional.",
  queue_member_off: "Esse profissional não está na fila de hoje.",
  queue_already_called: "Já existe uma senha chamada para esse profissional.",
  queue_nobody: "Ninguém na fila para esse profissional.",
  queue_changed: "A fila mudou agora há pouco. Confira e tente de novo.",
  queue_too_early: "Espere o tempo de tolerância antes de passar a vez.",
  invalid_client: "Esse cadastro não existe mais.",
  forbidden: "Você não tem permissão para isso.",
};
export function erroDaFila(e: { message?: string } | null | undefined, padrao = "Não deu certo. Verifique a internet e tente de novo."): string {
  const m = e?.message ?? "";
  const k = Object.keys(ERROS).find((x) => m.includes(x));
  return k ? ERROS[k] : padrao;
}
