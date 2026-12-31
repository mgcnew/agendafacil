"use client";

import { useEffect, useRef, useState } from "react";
import { SpeakerHigh } from "@phosphor-icons/react/dist/ssr";
import { QrCode } from "@/components/QrCode";
import { prepararSom, tocarCampainha } from "@/lib/campainha";
import { linkDoQr, type TelaTV } from "@/lib/fila";
import type { TVItem } from "./AgendaTV";

/** O telão com a fila aberta: a senha chamada enorme, e só o primeiro nome. */
export function FilaTV({ tela, slug, origem, marcados }: { tela: Extract<TelaTV, { open: true }>; slug: string; origem: string; marcados: TVItem[] }) {
  const [som, setSom] = useState(false);
  const [atual, ...anteriores] = tela.calls;
  const chamando = atual?.state === "called";

  // Chamou ou chamou de novo: toca. Na abertura da tela, não.
  const chave = atual ? `${atual.id}:${atual.calls}` : "";
  const ouvida = useRef(chave);
  useEffect(() => {
    if (chave === ouvida.current) return;
    ouvida.current = chave;
    if (chamando) tocarCampainha();
  }, [chave, chamando]);

  async function ligarSom() {
    const ok = await prepararSom();
    setSom(ok);
    if (ok) tocarCampainha();
  }

  return (
    <div className="mt-8 grid flex-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-6">
        <section aria-live="assertive" className={`grid flex-1 place-content-center rounded-[var(--radius)] p-8 text-center ${chamando ? "bg-primary text-primary-foreground" : "border border-border bg-card"}`}>
          {atual ? (
            <div key={chave} className="zl-fade">
              <p className="text-3xl font-semibold">{chamando ? "Senha" : "Última chamada"}</p>
              <p className="font-display text-[clamp(8rem,22vw,20rem)] font-bold leading-none tabular-nums">{atual.number}</p>
              <p className="font-display text-5xl font-bold">{atual.name}</p>
              {atual.member && <p className="mt-3 text-3xl">com {atual.member}</p>}
            </div>
          ) : (
            <p className="text-3xl text-muted-foreground">A primeira senha aparece aqui.</p>
          )}
        </section>
        {anteriores.length > 0 && (
          <section aria-label="Últimas chamadas" className="grid grid-cols-3 gap-4">
            {anteriores.map((c) => (
              <div key={c.id} className="rounded-[var(--radius)] border border-border bg-card px-5 py-3">
                <p className="font-display text-4xl font-bold tabular-nums">{c.number}</p>
                <p className="truncate text-xl text-muted-foreground">{c.name}{c.member && ` · ${c.member}`}</p>
              </div>
            ))}
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <div className="rounded-[var(--radius)] border border-border bg-card p-5 text-center">
          {tela.accepting ? (
            <>
              <p className="text-2xl font-bold">Pegue sua senha</p>
              <QrCode texto={linkDoQr(origem, slug, tela.code)} className="mx-auto mt-3 w-full max-w-64" />
              <p className="mt-3 text-base text-muted-foreground">Aponte a câmera do celular</p>
            </>
          ) : (
            <p className="text-2xl font-bold">Não há mais senhas por hoje</p>
          )}
        </div>
        <div className="rounded-[var(--radius)] border border-border bg-card p-5 text-center">
          <p className="font-display text-6xl font-bold tabular-nums">{tela.waiting}</p>
          <p className="text-xl text-muted-foreground">{tela.waiting === 1 ? "pessoa esperando" : "pessoas esperando"}</p>
        </div>
        {marcados.length > 0 && (
          <div className="rounded-[var(--radius)] border border-border bg-card p-5">
            <p className="text-lg font-semibold">Horários marcados</p>
            <ul className="mt-2 space-y-1 text-lg">
              {marcados.slice(0, 3).map((a) => (
                <li key={a.id} className="truncate"><b className="tabular-nums">{a.time}</b> {a.client.split(" ")[0]}</li>
              ))}
            </ul>
          </div>
        )}
        {!som && (
          <button type="button" onClick={ligarSom} className="flex w-full items-center justify-center gap-2 rounded-[var(--radius)] border border-border px-4 py-3 text-lg font-medium hover:bg-muted">
            <SpeakerHigh className="h-6 w-6" /> Ligar som
          </button>
        )}
      </aside>
    </div>
  );
}
