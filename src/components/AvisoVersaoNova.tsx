"use client";

import { useEffect, useState } from "react";
import { ehVersaoAntiga } from "@/lib/versaoNova";

/**
 * Clicar em algo que só carrega na hora (gerar PDF, abrir um modal) numa aba
 * antiga falha fora do alcance do error.tsx, e o clique parecia não fazer
 * nada. Aqui NÃO recarrega sozinho: a pessoa pode estar no meio de um
 * formulário.
 */
export function AvisoVersaoNova() {
  const [mostrar, setMostrar] = useState(false);

  useEffect(() => {
    const naPromessa = (e: PromiseRejectionEvent) => { if (ehVersaoAntiga(e.reason)) setMostrar(true); };
    const noErro = (e: ErrorEvent) => { if (ehVersaoAntiga(e.error)) setMostrar(true); };
    window.addEventListener("unhandledrejection", naPromessa);
    window.addEventListener("error", noErro);
    return () => {
      window.removeEventListener("unhandledrejection", naPromessa);
      window.removeEventListener("error", noErro);
    };
  }, []);

  if (!mostrar) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[100] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-neutral-900 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-sm text-white">
      <span>Saiu uma versão nova do sistema.</span>
      <button type="button" onClick={() => window.location.reload()} className="font-semibold underline underline-offset-2">
        Atualizar agora
      </button>
    </div>
  );
}
