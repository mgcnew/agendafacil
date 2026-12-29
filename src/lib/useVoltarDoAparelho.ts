import { useEffect, useRef, useState } from "react";

type Vigia = { onclose: (() => void) | null; destroy: () => void };

/**
 * Botão voltar do Android enquanto algo está aberto na tela. Usa o CloseWatcher
 * do navegador, que não mexe no histórico. Onde ele não existe (iPhone,
 * navegador antigo), nada muda.
 */
export function useVoltarDoAparelho(ativo: boolean, aoVoltar: () => void) {
  const acao = useRef(aoVoltar);
  useEffect(() => { acao.current = aoVoltar; });
  // Cada vigia vale para um toque só: usado, entra outro no lugar.
  const [vez, setVez] = useState(0);
  useEffect(() => {
    const CloseWatcher = (window as unknown as { CloseWatcher?: new () => Vigia }).CloseWatcher;
    if (!ativo || !CloseWatcher) return;
    const vigia = new CloseWatcher();
    vigia.onclose = () => { setVez((n) => n + 1); acao.current(); };
    return () => { vigia.onclose = null; vigia.destroy(); };
  }, [ativo, vez]);
}
