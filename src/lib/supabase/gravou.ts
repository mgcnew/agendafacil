/** Disparado na janela quando o navegador grava algo que outra página mostra. */
export const AVISO_GRAVOU = "zulan:gravou";

/** Marcas de leitura: mudam o tempo todo e não aparecem em outra página. */
const SO_LEITURA = new Set(["notifications", "push_subscriptions"]);
/** Funções do banco que gravam. As de consulta também são POST, por isso vão pelo nome. */
const GRAVA = /^(add|cash_sell|charge|create|pay|redeem|refund|register|reopen|reschedule|reverse|sell|set|swap)_/;

export function ehGravacao(url: string, metodo = "GET"): boolean {
  if (metodo === "GET" || metodo === "HEAD") return false;
  const caminho = url.split("?")[0].split("/rest/v1/")[1];
  if (!caminho) return false;
  if (caminho.startsWith("rpc/")) return GRAVA.test(caminho.slice(4));
  return !SO_LEITURA.has(caminho);
}

export const fetchQueAvisa: typeof fetch = async (entrada, opcoes) => {
  const r = await fetch(entrada, opcoes);
  const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  if (r.ok && typeof window !== "undefined" && ehGravacao(url, opcoes?.method)) window.dispatchEvent(new Event(AVISO_GRAVOU));
  return r;
};
