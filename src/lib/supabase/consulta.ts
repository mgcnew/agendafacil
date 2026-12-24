/**
 * Leitura do banco sem engolir falha nem cortar lista.
 *
 * O supabase-js não lança: devolve `{ data: null, error }`. Quem só lia `data`
 * mostrava "nenhum agendamento" quando, na verdade, a conexão tinha caído.
 */

export class FalhaDeConexao extends Error {
  constructor(detalhe?: string) {
    super(detalhe ? `Falha ao falar com o banco: ${detalhe}` : "Falha ao falar com o banco");
    this.name = "FalhaDeConexao";
  }
}

type Resposta = { error: { message?: string } | null; status: number };

function ehResposta(r: unknown): r is Resposta {
  return typeof r === "object" && r !== null && "error" in r && "status" in r;
}

/**
 * A consulta falhou por queda (sem rede, servidor fora, tempo esgotado)?
 * Negativa de permissão (4xx) não conta: várias telas pedem dados que a pessoa
 * pode não ter direito de ver, e nesse caso a parte some da tela de propósito.
 */
export function caiu(r: unknown): boolean {
  return ehResposta(r) && !!r.error && (r.status === 0 || r.status === 429 || r.status >= 500);
}

function conferir(r: unknown) {
  if (caiu(r)) throw new FalhaDeConexao((r as Resposta).error?.message);
}

/** `Promise.all` que lança se alguma consulta caiu, em vez de seguir com vazio. */
export async function carregar<T extends readonly unknown[] | []>(
  consultas: T,
): Promise<{ -readonly [P in keyof T]: Awaited<T[P]> }> {
  const respostas = await Promise.all(consultas);
  respostas.forEach(conferir);
  return respostas as { -readonly [P in keyof T]: Awaited<T[P]> };
}

/** O mesmo, para uma consulta só. */
export async function carregarUma<T>(consulta: PromiseLike<T>): Promise<T> {
  const r = await consulta;
  conferir(r);
  return r;
}

/** Lança em QUALQUER erro. Para dinheiro: melhor sem número do que número errado. */
export async function exigir<T extends Resposta>(consulta: PromiseLike<T>): Promise<T> {
  const r = await consulta;
  if (r.error) throw new FalhaDeConexao(r.error.message);
  return r;
}

/** O servidor (PostgREST) nunca devolve mais que isto por pedido, sem avisar. */
export const LIMITE_POR_PEDIDO = 1000;

/**
 * Traz a lista inteira, em páginas. A consulta precisa de ordem ÚNICA (termine
 * com `.order("id")`), senão uma linha pode repetir ou sumir entre páginas.
 */
export async function buscarTodos<T, R extends Resposta & { data: T[] | null }>(
  pagina: (de: number, ate: number) => PromiseLike<R & { data: T[] | null }>,
): Promise<{ data: T[] | null; error: R["error"]; status: number }> {
  const linhas: T[] = [];
  for (;;) {
    const de = linhas.length;
    const r = await pagina(de, de + LIMITE_POR_PEDIDO - 1);
    // Metade da lista é pior que nenhuma: devolve o erro, sem dados.
    if (r.error) return { data: null, error: r.error, status: r.status };
    const veio = r.data ?? [];
    for (const l of veio) linhas.push(l);
    if (veio.length < LIMITE_POR_PEDIDO) return { data: linhas, error: null, status: r.status };
  }
}
