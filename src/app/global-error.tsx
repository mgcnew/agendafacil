"use client";

import "./globals.css";
import { TelaDeErro } from "@/components/TelaDeErro";

/** Último recurso: a falha foi no layout raiz, então a página inteira é esta. */
export default function ErroGlobal({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body>
        <TelaDeErro error={error} retry={unstable_retry} telaCheia />
      </body>
    </html>
  );
}
