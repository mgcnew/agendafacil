"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/utils";
import type { BackupInfo } from "@/lib/backup/regras";
import { CheckCircle, CircleNotch, DownloadSimple, HardDrives, Warning } from "@phosphor-icons/react/dist/ssr";

const quando = (iso: string) => `${formatDate(iso)} às ${formatTime(iso)}`;
const tamanho = (b: number) =>
  `${(b / 1_048_576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

/** Cópia completa do sistema, para guardar fora do servidor. */
export function BackupPanel({ backup }: { backup: BackupInfo | null }) {
  const router = useRouter();
  const [fase, setFase] = useState<"parado" | "baixando" | "pronto">("parado");
  const [err, setErr] = useState<string | null>(null);

  async function baixar() {
    setFase("baixando"); setErr(null);
    try {
      const r = await fetch("/admin/backup", { method: "POST" });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        throw new Error(j?.error || "Não foi possível baixar a cópia.");
      }
      const arquivo = await r.blob();
      // Conexão cortada pode terminar sem erro: arquivo menor não serve.
      if (arquivo.size !== Number(r.headers.get("content-length"))) throw new Error("O arquivo veio incompleto. Baixe de novo.");
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = r.headers.get("content-disposition")?.match(/filename="(.+)"/)?.[1] ?? "zulan-backup.tar.gz";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setFase("pronto");
      router.refresh();
    } catch (e) {
      setFase("parado");
      setErr(e instanceof TypeError ? "A conexão caiu. Tente de novo." : (e as Error).message);
    }
  }

  return (
    <section className="rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5" aria-labelledby="titulo-backup">
      <h2 id="titulo-backup" className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <HardDrives aria-hidden className="h-4 w-4 text-primary" /> Cópia de segurança
      </h2>
      {!backup ? (
        <p className="text-sm text-muted-foreground">Nenhuma cópia disponível neste servidor.</p>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1 text-sm">
            <p>Última cópia: <strong>{quando(backup.feitoEm)}</strong> ({tamanho(backup.bytes)})</p>
            <p className="text-muted-foreground">
              {backup.baixadoEm ? `Baixada pela última vez em ${quando(backup.baixadoEm)}.` : "Você ainda não baixou nenhuma cópia."}
            </p>
            {backup.atrasado && (
              <p role="alert" className="flex items-start gap-1.5 text-red-600">
                <Warning aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> A cópia automática não rodou na última noite.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Tem dados pessoais de todos os salões. Guarde em um computador com senha e não envie a ninguém.
            </p>
          </div>
          <div className="shrink-0">
            <Button onClick={baixar} disabled={fase === "baixando"} className="w-full sm:w-auto">
              {fase === "baixando"
                ? <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />
                : <DownloadSimple aria-hidden className="h-4 w-4" />}
              {fase === "baixando" ? "Baixando…" : "Baixar cópia"}
            </Button>
          </div>
        </div>
      )}
      {fase === "pronto" && (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-sm text-emerald-700">
          <CheckCircle aria-hidden className="h-4 w-4" weight="fill" /> Cópia baixada. Ela está na pasta Downloads.
        </p>
      )}
      {err && <p role="alert" className="mt-3 text-sm text-red-600">{err}</p>}
    </section>
  );
}

/** Lembrete semanal, na primeira aba. */
export function BackupLembrete({ backup, onAbrir }: { backup: BackupInfo | null; onAbrir: () => void }) {
  if (!backup || !(backup.lembrar || backup.atrasado)) return null;
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-[var(--radius)] border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm">
        <Warning aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        {backup.atrasado
          ? "A cópia de segurança automática não rodou na última noite."
          : backup.baixadoEm
            ? `Faz mais de uma semana que você não baixa a cópia de segurança (última em ${formatDate(backup.baixadoEm)}).`
            : "Você ainda não guardou uma cópia de segurança fora do servidor."}
      </p>
      <Button variant="outline" onClick={onAbrir} className="shrink-0">
        <HardDrives aria-hidden className="h-4 w-4" /> Ver cópia de segurança
      </Button>
    </div>
  );
}
