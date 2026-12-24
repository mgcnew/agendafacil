"use client";

import { TelaDeErro } from "@/components/TelaDeErro";

/** Falha numa tela do painel: o menu continua de pé e só o conteúdo troca. */
export default function Erro({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return <TelaDeErro error={error} retry={unstable_retry} />;
}
