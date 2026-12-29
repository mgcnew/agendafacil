import { parse, toStr } from "./shared";

/**
 * Dias que a agenda já buscou, e como juntar uma busca nova ao que está na
 * tela. Dia, semana e mês leem a MESMA lista: trocar de visão só mostra outro
 * pedaço dela, sem apagar a tela para buscar de novo.
 */
export type Visao = "dia" | "semana" | "mes";

const mais = (d: string, n: number) => {
  const x = parse(d);
  x.setDate(x.getDate() + n);
  return toStr(x);
};

/** Dias que a visão mostra. O mês são as 6 semanas da grade, com as pontas dos vizinhos. */
export function diasDaVisao(visao: Visao, data: string): string[] {
  if (visao === "dia") return [data];
  const base = visao === "semana" ? data : data.slice(0, 8) + "01";
  // Semana de segunda a domingo, igual à grade.
  const inicio = mais(base, -((parse(base).getDay() + 6) % 7));
  return Array.from({ length: visao === "semana" ? 7 : 42 }, (_, i) => mais(inicio, i));
}

/** Começo do primeiro dia e fim do último, em ISO, para a busca. */
export function limites(dias: string[]) {
  return {
    ini: new Date(dias[0] + "T00:00:00").toISOString(),
    fim: new Date(dias[dias.length - 1] + "T23:59:59.999").toISOString(),
  };
}

export const diaDe = (iso: string) => toStr(new Date(iso));

type ComInicio = { id: string; starts_at: string };
type ComPeriodo = ComInicio & { ends_at: string };

const emOrdem = <T extends ComInicio>(l: T[]) =>
  l.sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));

/** A busca manda nos dias dela: some o que saiu dali, e quem mudou de dia não duplica. */
export function juntarHorarios<T extends ComInicio>(atual: T[], novos: T[], dias: string[]): T[] {
  const alvo = new Set(dias);
  const ids = new Set(novos.map((a) => a.id));
  return emOrdem([...atual.filter((a) => !ids.has(a.id) && !alvo.has(diaDe(a.starts_at))), ...novos]);
}

const cruza = (b: ComPeriodo, dias: string[]) => {
  const ini = new Date(dias[0] + "T00:00:00").getTime();
  const fim = new Date(dias[dias.length - 1] + "T23:59:59.999").getTime();
  return new Date(b.starts_at).getTime() <= fim && new Date(b.ends_at).getTime() >= ini;
};

/** Bloqueio pode atravessar dias, então conta quem encosta no período. */
export function juntarBloqueios<T extends ComPeriodo>(atual: T[], novos: T[], dias: string[]): T[] {
  const ids = new Set(novos.map((b) => b.id));
  return emOrdem([...atual.filter((b) => !ids.has(b.id) && !cruza(b, dias)), ...novos]);
}

/** Busca antecipada: só acrescenta. O que já está na tela é mais novo do que ela. */
export function acrescentar<T extends ComInicio>(atual: T[], novos: T[]): T[] {
  const ids = new Set(atual.map((a) => a.id));
  return emOrdem([...atual, ...novos.filter((a) => !ids.has(a.id))]);
}

export function horariosDos<T extends ComInicio>(lista: T[], dias: string[]): T[] {
  const alvo = new Set(dias);
  return lista.filter((a) => alvo.has(diaDe(a.starts_at)));
}

export const bloqueiosDos = <T extends ComPeriodo>(lista: T[], dias: string[]): T[] =>
  lista.filter((b) => cruza(b, dias));
