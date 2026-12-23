import type { Json } from "@/lib/database.types";

/**
 * Foto de capa do link de agendamento.
 *
 * Mora em `salons.theme.capa` (jsonb que o `public_salon` já devolve) como
 * CAMINHO no bucket `logos`, nunca como endereço completo: a troca de endereços
 * da ida para a VPS só alcança colunas de texto, e um link gravado aqui dentro
 * continuaria apontando para a nuvem.
 */
const BUCKET = "logos";

type Objeto = { [k: string]: Json | undefined };

function objeto(theme: Json | null | undefined): Objeto {
  return theme && typeof theme === "object" && !Array.isArray(theme) ? theme : {};
}

/** Endereço público da capa, ou null quando o salão não tem. */
export function capaUrl(theme: Json | null | undefined): string | null {
  const capa = objeto(theme).capa;
  // Só o formato que nós gravamos: `<id do salão>-capa?v=<versão>`.
  if (typeof capa !== "string" || !/^[\w-]+\?v=\d+$/.test(capa)) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${capa}`;
}

/** Devolve o `theme` com a capa trocada (ou sem ela), preservando o resto. */
export function comCapa(theme: Json | null | undefined, capa: string | null): Json {
  const novo = { ...objeto(theme) };
  if (capa) novo.capa = capa;
  else delete novo.capa;
  return novo;
}
