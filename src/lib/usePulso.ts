import { useCallback, useEffect, useRef } from "react";

/**
 * Relê de tempos em tempos enquanto a tela está à vista, e na hora em que ela
 * volta. Uma leitura por vez: com a rede lenta os pedidos não se acumulam.
 * Devolve a função que relê já.
 */
export function usePulso(ler: () => Promise<void>, ms: number, ativo = true): () => Promise<void> {
  const acao = useRef(ler);
  useEffect(() => { acao.current = ler; });
  const lendo = useRef<Promise<void> | null>(null);

  const agora = useCallback(async () => {
    // Quem acabou de mexer quer o estado de depois, não o de uma leitura que já ia no meio.
    if (lendo.current) await lendo.current;
    lendo.current ??= acao.current().catch(() => {}).finally(() => { lendo.current = null; });
    await lendo.current;
  }, []);

  useEffect(() => {
    if (!ativo) return;
    const passo = () => { if (document.visibilityState === "visible" && !lendo.current) void agora(); };
    passo();
    const t = setInterval(passo, ms);
    document.addEventListener("visibilitychange", passo);
    window.addEventListener("online", passo);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", passo);
      window.removeEventListener("online", passo);
    };
  }, [ativo, ms, agora]);

  return agora;
}
