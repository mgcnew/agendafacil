"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Label } from "@/components/ui";
import { AnimatePresence } from "framer-motion";
import { Switch } from "@/components/Switch";
import { MotionModal } from "@/components/MotionModal";
import { Calendar as DatePicker } from "@/components/Calendar";
import { formatBRL, cn } from "@/lib/utils";
import type { Tables } from "@/lib/database.types";
import {
  Calendar,
  CaretDown,
  Check,
  ChartLineUp,
  CircleNotch,
  Info,
  PencilSimple,
  Plus,
  Power,
  Tag,
  Trash,
  Warning,
  X,
} from "@phosphor-icons/react/dist/ssr";

type Campaign = Tables<"campaigns">;
type Svc = { id: string; name: string; price: number; price_type: string | null };
type CampSvc = { campaign_id: string; service_id: string };
type Performance = { campaign_id: string; bookings: number; revenue: number; discount_given: number };

// Data de hoje (YYYY-MM-DD) em componentes locais — o navegador do salão está no Brasil.
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtDate(s: string) {
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}

type StatusKey = "active" | "scheduled" | "ended" | "paused";
function statusOf(c: Campaign): { key: StatusKey; label: string; cls: string } {
  const today = todayStr();
  if (!c.is_active) return { key: "paused", label: "Pausada", cls: "bg-muted text-muted-foreground" };
  if (c.starts_on && c.starts_on > today) return { key: "scheduled", label: "Agendada", cls: "bg-blue-500/12 text-blue-600" };
  if (c.ends_on && c.ends_on < today) return { key: "ended", label: "Encerrada", cls: "bg-muted text-muted-foreground" };
  return { key: "active", label: "Ativa", cls: "bg-emerald-500/12 text-emerald-600" };
}

// Data em que a atribuição de campanha por agendamento passou a ser gravada (migration campaign_performance_attribution).
const PERFORMANCE_SINCE = "2026-07-01";

function periodLabel(c: Campaign) {
  if (!c.starts_on && !c.ends_on) return "Sem prazo";
  if (c.starts_on && c.ends_on) return `${fmtDate(c.starts_on)} – ${fmtDate(c.ends_on)}`;
  if (c.starts_on) return `A partir de ${fmtDate(c.starts_on)}`;
  return `Até ${fmtDate(c.ends_on!)}`;
}

/** Colunas no desktop largo (a tabela tem muitas): cabeçalho e linhas usam a
 *  mesma grade para alinhar. Abaixo disso fica o cartão com o rodapé. */
const CAMPAIGN_COLS = "xl:grid xl:grid-cols-[minmax(0,1fr)_11.5rem_5rem_4.5rem_6.5rem_6.5rem_7.5rem] xl:gap-4";

export function CampaignsManager({
  salonId, initial, services, campaignServices, performance,
}: {
  salonId: string;
  initial: Campaign[];
  services: Svc[];
  campaignServices: CampSvc[];
  performance: Record<string, Performance>;
}) {
  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState<{ name: string; discount: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Abre o editor já preenchido quando vem da sugestão de "dia frio" (Temperatura)
  useEffect(() => {
    if (searchParams.get("nova")) {
      setPrefill({
        name: searchParams.get("nome") ?? "",
        discount: searchParams.get("desconto") ?? "",
      });
      setCreating(true);
      router.replace(pathname, { scroll: false }); // limpa a URL
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const svcCount = (id: string) => campaignServices.filter((cs) => cs.campaign_id === id).length;

  async function toggleActive(c: Campaign) {
    setErr(null);
    const { error } = await supabase.from("campaigns").update({ is_active: !c.is_active }).eq("id", c.id);
    if (error) { setErr("Não foi possível atualizar a campanha."); return; }
    router.refresh();
  }

  async function remove(c: Campaign) {
    if (!confirm(`Excluir a campanha "${c.name}"?`)) return;
    setErr(null);
    const { error } = await supabase.from("campaigns").delete().eq("id", c.id);
    if (error) { setErr("Não foi possível excluir a campanha."); return; }
    router.refresh();
  }

  return (
    <div className="space-y-6 zl-fade isolate">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Campanhas</h1>
          <p className="text-muted-foreground text-sm">
            Aplique descontos por período sem mexer no preço de cada serviço.
          </p>
        </div>
        <Button onClick={() => { setCreating(true); setErr(null); }}>
          <Plus className="h-4 w-4" /> Nova campanha
        </Button>
      </div>

      {err && (
        <div role="alert" className="flex items-center gap-2 rounded-[var(--radius)] border border-red-300 bg-red-50 text-red-700 p-3 text-sm">
          <Warning className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {initial.length > 0 && (
        <div className="flex items-start gap-2 rounded-[var(--radius)] border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          Agendamentos, receita e desconto concedido são medidos a partir de {fmtDate(PERFORMANCE_SINCE)}. Campanhas encerradas antes disso não têm dado retroativo.
        </div>
      )}

      {initial.length === 0 ? (
        <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
          <Tag className="h-8 w-8 mx-auto text-muted-foreground" />
          <p className="text-sm text-muted-foreground mt-3">Nenhuma campanha ainda.</p>
          <p className="text-xs text-muted-foreground mt-1">
            Crie uma promoção de feriado ou data especial em poucos toques.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div aria-hidden className={cn("hidden px-4 text-xs font-medium text-muted-foreground", CAMPAIGN_COLS)}>
            <span className="pl-[3.75rem]">Campanha</span>
            <span>Período</span>
            <span>Serviços</span>
            <span className="text-right">Agend.</span>
            <span className="text-right">Receita</span>
            <span className="text-right">Desconto</span>
            <span className="text-right">Ações</span>
          </div>
          {initial.map((c) => {
            const st = statusOf(c);
            const muted = st.key === "ended" || st.key === "paused";
            const perf = performance[c.id];
            const hasData = !!perf && perf.bookings > 0;
            return (
              <Card key={c.id} className={cn("p-4", muted && "opacity-70")}>
                <div className={cn("flex items-center gap-4 xl:items-center", CAMPAIGN_COLS)}>
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                  <span className="grid place-items-center h-11 w-11 rounded-full bg-primary/10 text-primary font-display font-bold shrink-0">
                    -{Number(c.discount_percent)}%
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium truncate">{c.name}</p>
                      <span className={cn("text-[10px] font-medium rounded-full px-2 py-0.5", st.cls)}>{st.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5 xl:hidden">
                      <Calendar aria-hidden className="h-3 w-3" /> {periodLabel(c)}
                      {" · "}
                      {c.scope === "all" ? "Todos os serviços" : `${svcCount(c.id)} serviço(s)`}
                    </p>
                  </div>
                  </div>
                  <span className="hidden xl:block text-sm tabular-nums whitespace-nowrap">{periodLabel(c)}</span>
                  <span className="hidden xl:block text-sm">
                    {c.scope === "all" ? "Todos" : svcCount(c.id)}
                  </span>
                  <span className="hidden xl:block text-sm tabular-nums text-right">
                    {hasData ? perf.bookings : <span className="text-muted-foreground">—</span>}
                  </span>
                  <span className="hidden xl:block text-sm tabular-nums text-right">
                    {hasData ? formatBRL(perf.revenue) : <span className="text-muted-foreground">—</span>}
                  </span>
                  <span className="hidden xl:block text-sm tabular-nums text-right">
                    {hasData ? formatBRL(perf.discount_given) : <span className="text-muted-foreground">—</span>}
                  </span>
                  <div className="flex items-center justify-end gap-0">
                  {/* Um botão de liga/desliga cujo único sinal era a cor do
                      ícone — verde ou cinza. Quem não separa os dois não sabia
                      se a campanha estava no ar. */}
                  <button
                    type="button"
                    onClick={() => toggleActive(c)}
                    aria-pressed={c.is_active}
                    aria-label={`${c.name}: ${c.is_active ? "ativa" : "pausada"}`}
                    title={c.is_active ? "Pausar campanha" : "Ativar campanha"}
                    className={cn(
                      "grid h-9 w-9 place-items-center rounded-[var(--radius)] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                      c.is_active ? "text-emerald-600" : "text-muted-foreground",
                    )}
                  >
                    <Power aria-hidden className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditing(c); setErr(null); }}
                    aria-label={`Editar a campanha ${c.name}`}
                    className="grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <PencilSimple aria-hidden className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    aria-label={`Excluir a campanha ${c.name}`}
                    className="grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <Trash aria-hidden className="h-4 w-4" />
                  </button>
                  </div>
                </div>

                {hasData ? (
                  <p className="xl:hidden mt-3 pt-3 border-t border-border/60 text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                    <ChartLineUp aria-hidden className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span><strong className="text-foreground">{perf.bookings}</strong> agendamento{perf.bookings === 1 ? "" : "s"}</span>
                    <span>·</span>
                    <span><strong className="text-foreground">{formatBRL(perf.revenue)}</strong> em receita</span>
                    <span>·</span>
                    <span><strong className="text-foreground">{formatBRL(perf.discount_given)}</strong> de desconto concedido</span>
                  </p>
                ) : (st.key === "active" || st.key === "scheduled") ? (
                  <p className="xl:hidden mt-3 pt-3 border-t border-border/60 text-xs text-muted-foreground">
                    Ainda sem agendamentos com esta campanha.
                  </p>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {(creating || editing) && (
          <CampaignEditor
            key="editor"
            salonId={salonId}
            services={services}
            campaign={editing}
            prefillName={prefill?.name}
            prefillDiscount={prefill?.discount}
            initialServiceIds={editing ? campaignServices.filter((cs) => cs.campaign_id === editing.id).map((cs) => cs.service_id) : []}
            onClose={() => { setCreating(false); setEditing(null); setPrefill(null); }}
            onSaved={() => { setCreating(false); setEditing(null); setPrefill(null); router.refresh(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── Editor ───────────────────────── */
function CampaignEditor({
  salonId, services, campaign, initialServiceIds, onClose, onSaved, prefillName, prefillDiscount,
}: {
  salonId: string;
  services: Svc[];
  campaign: Campaign | null;
  initialServiceIds: string[];
  onClose: () => void;
  onSaved: () => void;
  prefillName?: string;
  prefillDiscount?: string;
}) {
  const supabase = createClient();
  const [name, setName] = useState(campaign?.name ?? prefillName ?? "");
  const [discount, setDiscount] = useState(
    campaign ? String(campaign.discount_percent).replace(".", ",") : (prefillDiscount ?? ""),
  );
  const [scope, setScope] = useState<"all" | "services">(campaign?.scope === "services" ? "services" : "all");
  const [selected, setSelected] = useState<string[]>(initialServiceIds);
  const [startsOn, setStartsOn] = useState(campaign?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(campaign?.ends_on ?? "");
  const [active, setActive] = useState(campaign?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [openCal, setOpenCal] = useState<"start" | "end" | null>(null);

  function toggleSvc(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  const pct = parseFloat(discount.replace(",", ".")) || 0;

  async function save() {
    if (!name.trim()) { setErr("Dê um nome à campanha."); return; }
    if (pct <= 0 || pct > 100) { setErr("Informe um desconto entre 1 e 100%."); return; }
    if (scope === "services" && selected.length === 0) { setErr("Escolha ao menos um serviço."); return; }
    if (startsOn && endsOn && startsOn > endsOn) { setErr("A data de início é depois da data de fim."); return; }
    setBusy(true);
    setErr(null);

    const payload = {
      salon_id: salonId,
      name: name.trim(),
      discount_percent: pct,
      scope,
      starts_on: startsOn || null,
      ends_on: endsOn || null,
      is_active: active,
    };

    let campId = campaign?.id;
    if (campaign) {
      const { error } = await supabase.from("campaigns").update(payload).eq("id", campaign.id);
      if (error) { setErr("Não foi possível salvar. Tente novamente."); setBusy(false); return; }
    } else {
      const { data, error } = await supabase.from("campaigns").insert(payload).select("id").single();
      if (error || !data) { setErr("Não foi possível criar a campanha. Tente novamente."); setBusy(false); return; }
      campId = data.id;
    }

    // sincroniza serviços específicos (apaga e reinsere conforme escopo)
    const { error: delErr } = await supabase.from("campaign_services").delete().eq("campaign_id", campId!);
    if (delErr) { setErr("Campanha salva, mas os serviços não foram atualizados. Edite novamente."); setBusy(false); return; }

    if (scope === "services" && selected.length) {
      const rows = selected.map((sid) => ({ salon_id: salonId, campaign_id: campId!, service_id: sid }));
      const { error: insErr } = await supabase.from("campaign_services").insert(rows);
      if (insErr) { setErr("Campanha salva, mas os serviços não foram atualizados. Edite novamente."); setBusy(false); return; }
    }

    onSaved();
  }

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-lg mx-auto max-h-[90vh] overflow-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-display text-lg font-bold">{campaign ? "Editar campanha" : "Nova campanha"}</h3>
          <button
            type="button" onClick={onClose} aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="camp-nome">Nome</Label>
            <Input id="camp-nome" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Promoção de Feriado" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="camp-desconto">Desconto (%)</Label>
            <Input id="camp-desconto" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="20" inputMode="decimal" />
          </div>

          <div className="space-y-1.5">
            <Label id="camp-escopo-rot">Aplica em</Label>
            <div role="group" aria-labelledby="camp-escopo-rot" className="grid grid-cols-2 gap-2">
              {(["all", "services"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScope(s)}
                  aria-pressed={scope === s}
                  className={cn(
                    "rounded-[var(--radius)] border px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                    scope === s ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-foreground/25",
                  )}
                >
                  {s === "all" ? "Todos os serviços" : "Serviços específicos"}
                </button>
              ))}
            </div>
          </div>

          {scope === "services" && (
            <div className="space-y-1.5">
              <Label id="camp-svc-rot">Serviços ({selected.length})</Label>
              <div role="group" aria-labelledby="camp-svc-rot" className="space-y-1.5 max-h-52 overflow-auto rounded-[var(--radius)] border border-border p-2">
                {services.map((s) => {
                  const on = selected.includes(s.id);
                  const onReq = s.price_type === "on_request";
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={onReq}
                      onClick={() => toggleSvc(s.id)}
                      className={cn(
                        "w-full flex items-center justify-between rounded-[var(--radius)] border p-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                        onReq ? "opacity-50 cursor-not-allowed border-border" : on ? "border-primary bg-secondary/40" : "border-border hover:border-foreground/20",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden className={cn("grid place-items-center h-5 w-5 rounded border shrink-0", on ? "bg-primary border-primary text-primary-foreground" : "border-border")}>
                          {on && <Check className="h-3.5 w-3.5" />}
                        </span>
                        {s.name}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {onReq ? "Sob consulta" : (
                          <>
                            {formatBRL(Number(s.price))}
                            {pct > 0 && <span className="text-primary font-medium"> → {formatBRL(Number(s.price) * (1 - pct / 100))}</span>}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">Serviços “sob consulta” não recebem desconto.</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Período (opcional)</Label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOpenCal((v) => (v === "start" ? null : "start"))}
                aria-expanded={openCal === "start"}
                className={cn(
                  "h-11 flex items-center justify-between rounded-[var(--radius)] border bg-card px-3.5 text-sm transition",
                  openCal === "start" ? "border-primary" : "border-border hover:border-foreground/25",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className={cn("truncate", !startsOn && "text-muted-foreground")}>
                    {startsOn ? fmtDate(startsOn) : "Início"}
                  </span>
                </span>
                <CaretDown className={cn("h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform", openCal === "start" && "rotate-180")} />
              </button>
              <button
                type="button"
                onClick={() => setOpenCal((v) => (v === "end" ? null : "end"))}
                aria-expanded={openCal === "end"}
                className={cn(
                  "h-11 flex items-center justify-between rounded-[var(--radius)] border bg-card px-3.5 text-sm transition",
                  openCal === "end" ? "border-primary" : "border-border hover:border-foreground/25",
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className={cn("truncate", !endsOn && "text-muted-foreground")}>
                    {endsOn ? fmtDate(endsOn) : "Fim"}
                  </span>
                </span>
                <CaretDown className={cn("h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform", openCal === "end" && "rotate-180")} />
              </button>
            </div>
            {openCal === "start" && (
              <DatePicker value={startsOn} onChange={(d) => { setStartsOn(d); setOpenCal(null); }} className="mt-1.5" />
            )}
            {openCal === "end" && (
              <DatePicker value={endsOn} onChange={(d) => { setEndsOn(d); setOpenCal(null); }} min={startsOn || undefined} className="mt-1.5" />
            )}
            {(startsOn || endsOn) && (
              <button
                type="button"
                onClick={() => { setStartsOn(""); setEndsOn(""); setOpenCal(null); }}
                className="text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                Limpar datas
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground -mt-2">
            Sem datas, a campanha vale enquanto estiver ativa.
          </p>

          <div className="flex items-center gap-2.5">
            <Switch checked={active} onChange={setActive} label="Campanha ativa" />
            <span className="text-sm">Campanha ativa</span>
          </div>

          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

          <div className="flex gap-2 pt-1">
            <Button onClick={save} disabled={busy} className="flex-1">
              {busy && <CircleNotch className="h-4 w-4 animate-spin" />} {campaign ? "Salvar" : "Criar campanha"}
            </Button>
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          </div>
        </div>
      </Card>
    </MotionModal>
  );
}
