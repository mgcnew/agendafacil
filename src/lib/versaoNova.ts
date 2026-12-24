/**
 * Aba aberta desde antes de uma publicação: ela pede arquivos e ações da
 * versão anterior, que o servidor não tem mais. Não é defeito — recarregar
 * resolve. Reconhece os erros que o Next e o navegador dão nesse caso.
 */
export function ehVersaoAntiga(erro: unknown): boolean {
  if (typeof erro !== "object" || erro === null) return false;
  const { name, message } = erro as { name?: unknown; message?: unknown };
  if (name === "ChunkLoadError" || name === "UnrecognizedActionError") return true;
  return (
    typeof message === "string" &&
    /failed to load chunk|loading (css )?chunk|failed to find server action|server action .* was not found|dynamically imported module|importing a module script failed/i.test(message)
  );
}

const CHAVE = "zulan_recarregou_em";
const INTERVALO_MS = 60_000;

/**
 * Pode recarregar sozinho? No máximo uma vez por minuto: sem o limite, um
 * arquivo que falhasse sempre deixaria a página recarregando sem parar.
 */
export function podeRecarregar(guarda: Pick<Storage, "getItem" | "setItem">, agora: number): boolean {
  try {
    const ultima = Number(guarda.getItem(CHAVE) ?? 0);
    if (agora - ultima < INTERVALO_MS) return false;
    guarda.setItem(CHAVE, String(agora));
    return true;
  } catch {
    return false; // sem armazenamento não há como limitar: deixa o botão
  }
}
