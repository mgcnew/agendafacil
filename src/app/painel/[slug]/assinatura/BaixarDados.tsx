"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle, CircleNotch, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { Button, Card, Input } from "@/components/ui";

/** Cópia dos dados do salão em planilhas. Só para o dono, com ou sem acesso ao painel. */
export function BaixarDados({ slug }: { slug: string }) {
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState("");
  const [fase, setFase] = useState<"parado" | "baixando" | "pronto">("parado");
  const [erro, setErro] = useState<string | null>(null);

  async function baixar(e: FormEvent) {
    e.preventDefault();
    if (!senha) {
      setErro("Digite sua senha.");
      return;
    }
    setFase("baixando");
    setErro(null);
    try {
      const r = await fetch(`/painel/${slug}/dados`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senha }),
      });
      // Sessão vencida: o proxy manda para o login, e a página dele viria como "arquivo".
      if (r.redirected) throw new Error("Sua sessão terminou. Entre de novo para baixar.");
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        throw new Error(j?.error || "Não foi possível baixar os dados.");
      }
      // Se o servidor falhar no meio, a leitura quebra aqui e nada é salvo.
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = r.headers.get("content-disposition")?.match(/filename="(.+)"/)?.[1] ?? "zulan-dados.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setSenha("");
      setAberto(false);
      setFase("pronto");
    } catch (e) {
      setFase("parado");
      setErro(e instanceof TypeError ? "A conexão caiu. Tente de novo." : (e as Error).message);
    }
  }

  return (
    <Card id="meus-dados" className="w-full max-w-md scroll-mt-24 p-6">
      <h2 className="font-display text-xl font-bold">Baixar meus dados</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Um arquivo ZIP com planilhas de clientes, agendamentos, serviços, pacotes, financeiro e fichas de anamnese, e
        também as fotos. Você pode baixar quando quiser, mesmo sem assinatura.
      </p>

      {fase === "pronto" && !aberto && (
        <p role="status" className="mt-3 flex items-start gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" weight="fill" /> Pronto. O arquivo está nos
          downloads deste aparelho.
        </p>
      )}

      {aberto ? (
        <form onSubmit={baixar} className="mt-4">
          <label htmlFor="senha-dados" className="text-sm font-medium text-foreground">
            Confirme sua senha
          </label>
          <Input
            id="senha-dados"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            aria-describedby="senha-dados-ajuda"
            className="mt-1.5"
          />
          <p id="senha-dados-ajuda" className="mt-1 text-xs text-muted-foreground">
            O arquivo tem dados pessoais e de saúde das clientes. Guarde em um lugar seguro e não envie a ninguém.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={fase === "baixando"}>
              {fase === "baixando" ? (
                <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />
              ) : (
                <DownloadSimple aria-hidden className="h-4 w-4" />
              )}
              {fase === "baixando" ? "Preparando…" : "Baixar"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={fase === "baixando"}
              onClick={() => {
                setAberto(false);
                setSenha("");
                setErro(null);
              }}
            >
              Voltar
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" className="mt-4 w-full" onClick={() => setAberto(true)}>
          <DownloadSimple aria-hidden className="h-4 w-4" /> Baixar meus dados
        </Button>
      )}
      {erro && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{erro}</p>}
    </Card>
  );
}
