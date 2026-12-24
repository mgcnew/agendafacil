"use client";

import { TelaDeErro } from "@/components/TelaDeErro";

/** Falha fora do painel, ou no próprio layout do painel. */
export default function Erro({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return <TelaDeErro error={error} retry={unstable_retry} telaCheia />;
}
