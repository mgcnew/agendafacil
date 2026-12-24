"use client";

import { useEffect, useRef, useTransition } from "react";
import { ArrowClockwise, WifiSlash } from "@phosphor-icons/react/dist/ssr";
import { Button, Card } from "@/components/ui";
import { ehVersaoAntiga, podeRecarregar } from "@/lib/versaoNova";

/** De quanto em quanto tempo tenta sozinha (a TV da recepção não tem quem clique). */
const TENTAR_MS = 20_000;

/**
 * O que aparece quando uma tela não carrega. Antes a falha virava lista vazia,
 * e a pessoa achava que os dados tinham sumido.
 */
export function TelaDeErro({
  error,
  retry,
  telaCheia = false,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  telaCheia?: boolean;
}) {
  const [tentando, startTransition] = useTransition();
  const versaoAntiga = ehVersaoAntiga(error);

  const retryRef = useRef(retry);
  useEffect(() => { retryRef.current = retry; }, [retry]);

  useEffect(() => {
    console.error(error);
    if (versaoAntiga && podeRecarregar(window.sessionStorage, Date.now())) window.location.reload();
  }, [error, versaoAntiga]);

  useEffect(() => {
    if (versaoAntiga) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => retryRef.current());
    }, TENTAR_MS);
    return () => window.clearInterval(id);
  }, [versaoAntiga]);

  return (
    <div className={telaCheia ? "grid min-h-dvh w-full place-items-center bg-background p-5 text-foreground" : ""}>
      <Card role="alert" className={`mx-auto w-full max-w-lg p-8 text-center ${telaCheia ? "" : "mt-8"}`}>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-primary">
          <WifiSlash aria-hidden className="h-7 w-7" weight="fill" />
        </span>
        <h1 className="mt-5 font-display text-xl font-bold">
          {versaoAntiga ? "Saiu uma versão nova" : "Não conseguimos carregar esta tela"}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          {versaoAntiga
            ? "Recarregue a página para continuar."
            : "Os dados não foram perdidos: a conexão falhou no caminho. Verifique sua internet. Vamos continuar tentando."}
        </p>
        <Button
          className="mx-auto mt-6"
          disabled={tentando}
          onClick={() => (versaoAntiga ? window.location.reload() : startTransition(() => retry()))}
        >
          <ArrowClockwise aria-hidden className={`h-4 w-4 ${tentando ? "animate-spin" : ""}`} />
          {versaoAntiga ? "Recarregar" : "Tentar de novo"}
        </Button>
      </Card>
    </div>
  );
}
