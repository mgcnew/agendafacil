"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Card } from "@/components/ui";
import { MotionModal } from "@/components/MotionModal";
import { DateStrip } from "@/components/DateStrip";
import { cn } from "@/lib/utils";
import { toStr, type Pro } from "./shared";
import type { ReschedulableAppt } from "./RescheduleAppointment";
import { ArrowsDownUp, CircleNotch, Warning, X } from "@phosphor-icons/react/dist/ssr";

/**
 * Trocar dois clientes de lugar. Cada um leva o próprio serviço, preço, sinal
 * e fotos; o que troca é dia, horário e profissional.
 *
 * A prévia e a gravação são a MESMA função do banco (swap_appointments), então
 * o que a tela mostra é o que acontece.
 */
type Lado = { starts_at: string; ends_at: string; member_id: string };
type Conflito = { who: "a" | "b"; kind: "busy" | "blocked" | "client_busy"; name?: string; starts_at: string; ends_at: string };
type Previa = {
  a: Lado; b: Lado;
  conflicts: Conflito[];
  warnings: { who: "a" | "b"; kind: "off_hours" | "not_offered" }[];
  can_force: boolean;
};
type Outro = ReschedulableAppt & { appointment_services: { name: string }[] | null };

const ERROS: Record<string, string> = {
  slot_taken: "A agenda mudou e a troca não cabe mais. Veja o aviso acima.",
  changed: "Um desses horários acabou de mudar. Feche e abra de novo para ver a agenda atual.",
  same_slot: "Os dois já estão no mesmo horário.",
  not_reschedulable: "Um desses agendamentos já foi atendido ou cancelado.",
  home_not_swappable: "Atendimento em domicílio não entra na troca. Use Remarcar.",
  forbidden: "Você não tem permissão para trocar esses horários.",
  not_found: "Um desses agendamentos não existe mais.",
};
const mensagem = (e: { message?: string }) => {
  const k = Object.keys(ERROS).find((x) => e.message?.includes(x));
  return k ? ERROS[k] : "Não deu para trocar. Verifique a internet e tente de novo.";
};

const hm = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dia = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", {
    weekday: "short", day: "numeric", month: "short", timeZone: "America/Sao_Paulo",
  }).replace(/\./g, "");
const nomeDe = (a: { clients: { full_name: string } | null }) => a.clients?.full_name ?? "Cliente";

export function SwapAppointment({ appt, salonId, pros, canChangePro, onClose, onDone }: {
  appt: ReschedulableAppt;
  salonId: string;
  pros: Pro[];
  /** gerencia a agenda: pode trocar entre profissionais e encaixar */
  canChangePro: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const hoje = toStr(new Date());
  const diaAtual = toStr(new Date(appt.starts_at));
  const [date, setDate] = useState(diaAtual < hoje ? hoje : diaAtual);
  const [tentativa, setTentativa] = useState(0);
  const chave = `${date}|${tentativa}`;
  const [lista, setLista] = useState<{ chave: string; itens: Outro[]; falhou: boolean } | null>(null);
  const [outro, setOutro] = useState<Outro | null>(null);
  const [previa, setPrevia] = useState<{ id: string; dados: Previa | null; erro: string | null } | null>(null);
  const [avisarA, setAvisarA] = useState(true);
  const [avisarB, setAvisarB] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    let q = supabase
      .from("appointments")
      .select("id, starts_at, ends_at, member_id, clients(full_name, phone), appointment_services(name)")
      .eq("salon_id", salonId)
      .in("status", ["pending", "confirmed"])
      .eq("service_mode", "salon")
      .neq("id", appt.id)
      .gte("starts_at", new Date(`${date}T00:00:00-03:00`).toISOString())
      .lte("starts_at", new Date(`${date}T23:59:59-03:00`).toISOString())
      .order("starts_at");
    if (!canChangePro) q = q.eq("member_id", appt.member_id);
    q.then(({ data, error }) => {
      if (vivo) setLista({ chave, itens: (data as unknown as Outro[]) ?? [], falhou: !!error });
    });
    return () => { vivo = false; };
  }, [supabase, salonId, date, chave, appt.id, appt.member_id, canChangePro]);

  const chamar = (b: Outro, extra: Record<string, unknown> = {}) =>
    supabase.rpc("swap_appointments" as never, {
      p_a: appt.id, p_b: b.id, p_a_start: appt.starts_at, p_b_start: b.starts_at, ...extra,
    } as never);

  async function escolher(b: Outro) {
    setOutro(b); setPrevia(null); setErr(null);
    const { data, error } = await chamar(b);
    setPrevia({ id: b.id, dados: error ? null : (data as unknown as Previa), erro: error ? mensagem(error) : null });
  }

  const p = outro && previa?.id === outro.id ? previa : null;
  const dados = p?.dados ?? null;
  const conflito = (dados?.conflicts.length ?? 0) > 0;

  async function confirmar() {
    if (!outro || !dados) return;
    setBusy(true); setErr(null);
    const { error } = await chamar(outro, {
      p_apply: true, p_force: conflito,
      p_notify_a: avisarA && !!appt.clients?.phone, p_notify_b: avisarB && !!outro.clients?.phone,
    });
    setBusy(false);
    if (error) {
      // A agenda mudou entre a prévia e o toque: mostra o conflito novo.
      if (error.message?.includes("slot_taken")) await escolher(outro);
      setErr(mensagem(error));
      return;
    }
    onDone();
  }

  const proNome = (id: string) => pros.find((x) => x.id === id)?.name ?? "";
  const carregando = lista?.chave !== chave;
  const nomes = { a: nomeDe(appt), b: outro ? nomeDe(outro) : "" };
  const motivo = (c: Conflito) => {
    const faixa = `${hm(c.starts_at)} às ${hm(c.ends_at)}`;
    if (c.kind === "busy") return `${nomes[c.who]} ficaria em cima de ${c.name} (${faixa}).`;
    if (c.kind === "blocked") return `${nomes[c.who]} cairia em um horário bloqueado (${faixa}).`;
    return `${nomes[c.who]} já tem outro horário marcado (${faixa}).`;
  };

  const linha = (a: ReschedulableAppt, novo: Lado) => (
    <div className="py-2.5">
      <p className="font-medium text-sm">{nomeDe(a)}</p>
      <p className="text-sm">
        <span className="text-muted-foreground line-through">{dia(a.starts_at)} · {hm(a.starts_at)}</span>
        {" → "}
        <span className="font-semibold">{dia(novo.starts_at)} · {hm(novo.starts_at)} às {hm(novo.ends_at)}</span>
      </p>
      {novo.member_id !== a.member_id && (
        <p className="text-xs text-muted-foreground">Passa para {proNome(novo.member_id)}</p>
      )}
    </div>
  );

  return (
    <MotionModal onClose={busy ? undefined : onClose} lado>
      <Card className="w-full sm:max-w-lg mx-auto max-h-[92dvh] flex flex-col overflow-hidden p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-lg font-bold">Trocar com outro cliente</h3>
          <button
            type="button" onClick={onClose} aria-label="Fechar" disabled={busy}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-5 py-5 space-y-5">
          <div className="rounded-[var(--radius)] bg-secondary border border-border px-3.5 py-3 text-sm">
            <p className="font-medium">{nomeDe(appt)}</p>
            <p className="text-muted-foreground text-xs mt-0.5 first-letter:uppercase">
              {dia(appt.starts_at)} · {hm(appt.starts_at)}{proNome(appt.member_id) && ` · ${proNome(appt.member_id)}`}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Trocar com quem?</p>
            <DateStrip value={date} onChange={(d) => { setDate(d); setOutro(null); setErr(null); }} />
            {carregando ? (
              <p role="status" className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground">
                <CircleNotch aria-hidden className="h-3.5 w-3.5 animate-spin" /> Buscando os horários do dia…
              </p>
            ) : lista.falhou ? (
              <p role="alert" className="rounded-[var(--radius)] border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                Não conseguimos carregar os horários.{" "}
                <button type="button" className="font-semibold text-primary underline" onClick={() => setTentativa((t) => t + 1)}>
                  Tentar de novo
                </button>
              </p>
            ) : lista.itens.length === 0 ? (
              <p className="rounded-[var(--radius)] border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                Nenhum outro cliente para trocar neste dia. Escolha outra data.
              </p>
            ) : (
              <div role="radiogroup" aria-label="Clientes do dia" className="space-y-1.5">
                {lista.itens.map((b) => {
                  const on = outro?.id === b.id;
                  return (
                    <button
                      key={b.id} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => escolher(b)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-[var(--radius)] border px-3.5 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                        on ? "border-primary bg-primary/5" : "border-border hover:border-foreground/25",
                      )}
                    >
                      <span className="w-12 shrink-0 text-sm font-semibold tabular-nums">{hm(b.starts_at)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{nomeDe(b)}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[b.appointment_services?.map((s) => s.name).join(", "), proNome(b.member_id)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 max-h-[60%] overflow-auto border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {outro && !p && (
            <p role="status" className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <CircleNotch aria-hidden className="h-3.5 w-3.5 animate-spin" /> Conferindo se cabe…
            </p>
          )}
          {p?.erro && <p role="alert" className="mb-2 text-sm text-red-600">{p.erro}</p>}
          {outro && dados && (
            <div className="mb-3">
              <div className="divide-y divide-border">
                {linha(appt, dados.a)}
                {linha(outro, dados.b)}
              </div>
              {conflito && (
                <div role="alert" className="mt-1 rounded-[var(--radius)] border border-red-300 bg-red-500/5 px-3 py-2 text-xs space-y-1">
                  {dados.conflicts.map((c, i) => (
                    <p key={i} className="flex gap-1.5"><Warning aria-hidden className="h-3.5 w-3.5 shrink-0 text-red-600" />{motivo(c)}</p>
                  ))}
                </div>
              )}
              {dados.warnings.length > 0 && (
                <div className="mt-1 px-1 text-xs text-amber-700 space-y-1">
                  {dados.warnings.map((w, i) => (
                    <p key={i}>
                      {w.kind === "off_hours"
                        ? `${nomes[w.who]} ficaria fora do horário de trabalho.`
                        : `${proNome(dados[w.who].member_id) || "A profissional"} não está marcada para fazer o serviço de ${nomes[w.who]}.`}
                    </p>
                  ))}
                </div>
              )}
              {(appt.clients?.phone || outro.clients?.phone) && (
                <fieldset className="mt-3 text-sm">
                  <legend className="text-xs text-muted-foreground">Avisar pelo WhatsApp, se estiver conectado:</legend>
                  <div className="flex flex-wrap gap-x-5 gap-y-1">
                    {([[appt, avisarA, setAvisarA], [outro, avisarB, setAvisarB]] as const).map(([a, on, set]) => a.clients?.phone && (
                      <label key={a.id} className="flex min-h-9 items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
                        {nomeDe(a)}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          )}
          {err && <p role="alert" className="mb-2 text-sm text-red-600">{err}</p>}
          <Button
            className="w-full rounded-full" onClick={confirmar}
            disabled={busy || !dados || (conflito && !dados.can_force)}
          >
            {busy ? <CircleNotch aria-hidden className="h-4 w-4 animate-spin" /> : <ArrowsDownUp aria-hidden className="h-4 w-4" />}
            {busy ? "Trocando…"
              : !outro ? "Escolha um cliente"
              : conflito ? (dados?.can_force ? "Trocar mesmo assim (encaixe)" : "Não cabe na agenda")
              : "Confirmar troca"}
          </Button>
        </div>
      </Card>
    </MotionModal>
  );
}
