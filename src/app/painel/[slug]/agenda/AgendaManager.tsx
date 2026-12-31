"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useSyncExternalStore, Fragment, type CSSProperties } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { AnimatePresence } from "framer-motion";
import { MotionModal } from "@/components/MotionModal";
import { formatBRL } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { Enums } from "@/lib/database.types";
import { HEALTH_CONDITIONS } from "@/lib/anamnesis";
import { PaymentPickerModal } from "@/components/PaymentPickerModal";
import { useConta } from "@/components/useConta";
import { CoberturaCobranca } from "@/components/CoberturaCobranca";
import { mensagemRpc } from "@/lib/erroSupabase";
import { SinalCard } from "./SinalCard";
import {
  chargeAppointment as chargeAppointmentRpc,
  addAppointmentService as addAppointmentServiceRpc,
  receitaNaoEntrouNoCaixa,
  valesDoAtendimento,
  valesParaCobranca,
  type ResultadoCobranca,
  type ValeConquista,
} from "@/lib/checkout";
import { EsqueletoAgenda } from "./EsqueletoAgenda";
import { AgendaSignalsBanner, waPhone, type TodaySignals, type LateClient } from "@/components/AgendaSignalsBanner";
import { CreateAppointment } from "./CreateAppointment";
import { WaitlistModal, type WaitlistPrefill } from "./WaitlistModal";
import { PALETTE, ProAvatar } from "./ProAvatar";
import { HomeVisitCard, type HomeVisitConfig } from "./HomeVisitCard";
import { RescheduleAppointment } from "./RescheduleAppointment";
import { SwapAppointment } from "./SwapAppointment";
import {
  acrescentar, bloqueiosDos, diasDaVisao, horariosDos, juntarBloqueios, juntarHorarios, limites, type Visao,
} from "./janela";
import { buscarBaseSinais, buscarEspera, buscarHorarios, type Abertura, type BaseSinais } from "./abertura";
import { DAY_SHORT, MONTH_NAMES, parse, toStr, type Client, type HomeConfig, type Pro, type Service } from "./shared";
import {
  ArrowsDownUp,
  ArrowSquareOut,
  CalendarX,
  Eye,
  CaretLeft,
  CaretRight,
  ChatCircle,
  CircleNotch,
  Clock,
  ClockCounterClockwise,
  Heart,
  House,
  Lock,
  Minus,
  Monitor,
  Phone,
  Plus,
  Scissors,
  Warning,
  X,
} from "@phosphor-icons/react/dist/ssr";

// ── Types ──────────────────────────────────────────────────────
type View = "dia" | "semana" | "mes";
type Status = Enums<"appointment_status">;

const NO_SERVICE_COLOR = "#94a3b8"; // cinza neutro para serviço sem cor
export type Appt    = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  status: Status;
  total_price: number;
  member_id: string;
  client_id: string | null;
  notes: string | null;
  clients: { full_name: string; phone: string | null; alert_summary: string | null; photo_url: string | null } | null;
  salon_members: { display_name: string | null } | null;
  appointment_services?: { service_id: string | null }[] | null;
  inspiration_gallery_ids?: string[] | null;
  service_mode?: string | null;
  travel_km?: number | null;
  travel_minutes?: number | null;
  travel_fee?: number | null;
  home_address?: string | null;
  home_quote_at?: string | null;
  appointment_deposits?: { status: string; amount: number }[] | null;
  color?: string;
  payment_method?: string | null;
  /** "Clube 2/4" ou "Pacote 1/5", enquanto o horário está aberto */
  selo?: string | null;
  /** por que o Clube não paga (atrasado, dia fora do plano…) */
  avisoPlano?: string | null;
};
type ApptService = { id: string; name: string; price: number; duration_min: number };
/** Amostra mínima de atendimentos concluídos naquele horário p/ confiar na média (evita estimativa enganosa). */
const MIN_REVENUE_SAMPLES = 3;
export type Block = { id: string; member_id: string | null; starts_at: string; ends_at: string; reason: string | null };
export type WaitlistEntry = {
  id: string;
  client_id: string;
  member_id: string | null;
  service_ids: string[];
  preferred_date: string;
  notes: string | null;
  clients: { full_name: string; phone: string | null } | null;
};
type HistoryAppt = {
  id: string;
  starts_at: string;
  status: string;
  total_price: number;
  salon_members: { display_name: string | null } | null;
  appointment_services: { name: string }[];
};
type ClientAnamnesis = {
  [key: string]: unknown;
  is_pregnant: boolean;
  is_breastfeeding: boolean;
  has_diabetes: boolean;
  has_hypertension: boolean;
  has_heart_condition: boolean;
  has_coagulation_issue: boolean;
  has_epilepsy: boolean;
  has_cancer_treatment: boolean;
  has_thyroid: boolean;
  allergies: string | null;
  medications: string | null;
  recent_procedures: string | null;
  skin_hair_notes: string | null;
  general_notes: string | null;
};

// ── Constants ──────────────────────────────────────────────────
const STATUS_META: Record<Status, { label: string; dot: string }> = {
  pending:     { label: "Aguardando",   dot: "#f59e0b" },
  confirmed:   { label: "Confirmado",   dot: "#10b981" },
  in_progress: { label: "Em andamento", dot: "#3b82f6" },
  completed:   { label: "Concluído",    dot: "#9ca3af" },
  cancelled:   { label: "Cancelado",    dot: "#ef4444" },
  no_show:     { label: "Faltou",       dot: "#e11d48" },
};

const STATUS_LIST = Object.entries(STATUS_META) as [Status, { label: string; dot: string }][];

const DAY_LONG   = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];

const DEFAULT_START = 7;
const DEFAULT_END   = 21;
const CELL_H        = 64;

type Bounds = { start: number; end: number };

function hourBounds(items: { starts_at: string; ends_at: string | null }[]): Bounds {
  let start = DEFAULT_START;
  let end   = DEFAULT_END;
  for (const a of items) {
    const s = new Date(a.starts_at);
    const e = a.ends_at ? new Date(a.ends_at) : s;
    start = Math.min(start, s.getHours());
    end   = Math.max(end, e.getHours() + (e.getMinutes() > 0 ? 1 : 0));
  }
  return { start: Math.max(0, start), end: Math.min(24, Math.max(end, start + 1)) };
}

function hoursOf(b: Bounds) {
  return Array.from({ length: b.end - b.start }, (_, i) => b.start + i);
}
const totalHeight = (b: Bounds) => (b.end - b.start) * CELL_H;

// ── Date helpers ───────────────────────────────────────────────
const isToday = (s: string) => s === toStr(new Date());

/** "Hoje" / "Amanhã" / "Sex, 31/07" — usado na lista de espera, que passou a
 *  cobrir mais de um dia e precisa dizer de qual dia é cada pessoa. */
function rotuloDia(s: string) {
  const hoje = toStr(new Date());
  if (s === hoje) return "Hoje";
  if (s === addDays(hoje, 1)) return "Amanhã";
  const d = parse(s);
  return `${DAY_SHORT[d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function addDays(s: string, n: number) {
  const d = parse(s); d.setDate(d.getDate() + n); return toStr(d);
}
function startOfWeek(s: string) {
  const d = parse(s);
  const diff = d.getDay() === 0 ? -6 : 1 - d.getDay();
  d.setDate(d.getDate() + diff);
  return toStr(d);
}
function getWeekDays(s: string): string[] {
  const mon = startOfWeek(s);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}
function getMonthGrid(year: number, month: number): string[][] {
  const first = new Date(year, month, 1);
  const startOff = first.getDay() === 0 ? 6 : first.getDay() - 1;
  const cursor = new Date(year, month, 1 - startOff);
  return Array.from({ length: 6 }, () =>
    Array.from({ length: 7 }, () => { const s = toStr(cursor); cursor.setDate(cursor.getDate() + 1); return s; })
  );
}
function datePart(iso: string) { return toStr(new Date(iso)); }
function fmtHM(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}
function fmtDate(iso: string) {
  const d = new Date(iso);
  return `${DAY_SHORT[d.getDay()]}, ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]}`;
}
/** Converte posição Y (px) dentro da grade em horário "HH:mm", arredondando a 30 min. */
function yToTime(y: number, hourStart: number) {
  const totalMin = (y / CELL_H + hourStart) * 60;
  const rounded = Math.round(totalMin / 30) * 30;
  const clamped = Math.max(0, Math.min(23 * 60 + 30, rounded));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}
function inCurrentMonth(s: string, y: number, m: number) {
  const d = parse(s); return d.getFullYear() === y && d.getMonth() === m;
}

// ── Appointment layout helpers ─────────────────────────────────
function apptTop(a: Appt, hourStart: number) {
  const d = new Date(a.starts_at);
  return Math.max(0, (d.getHours() + d.getMinutes() / 60 - hourStart) * CELL_H);
}
function apptH(a: Appt) {
  if (!a.ends_at) return CELL_H;
  const mins = (new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000;
  return Math.max(28, (mins / 60) * CELL_H);
}
function apptEndMs(a: Appt) {
  const s = new Date(a.starts_at).getTime();
  return a.ends_at ? new Date(a.ends_at).getTime() : s + 60 * 60000;
}
/**
 * Empacota agendamentos que se sobrepõem no tempo em "faixas" lado a lado
 * (mesma técnica de calendários) — evita que fiquem um por cima do outro numa
 * coluna estreita. Retorna, por id: a faixa (lane) e o total de faixas do
 * cluster de sobreposição. Sem sobreposição → 1 faixa (largura cheia).
 */
function packLanes(appts: Appt[]): Map<string, { lane: number; lanes: number }> {
  const res = new Map<string, { lane: number; lanes: number }>();
  const sorted = [...appts].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime() || apptEndMs(a) - apptEndMs(b),
  );
  let cluster: Appt[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const n = Math.max(1, laneEnds.length);
    for (const a of cluster) { const r = res.get(a.id); if (r) r.lanes = n; }
    cluster = []; laneEnds = []; clusterEnd = -Infinity;
  };
  for (const a of sorted) {
    const s = new Date(a.starts_at).getTime();
    const e = apptEndMs(a);
    if (cluster.length && s >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e); } else laneEnds[lane] = e;
    res.set(a.id, { lane, lanes: laneEnds.length });
    cluster.push(a);
    clusterEnd = Math.max(clusterEnd, e);
  }
  flush();
  return res;
}
// Estilo de posição horizontal de um agendamento dentro da coluna, conforme a faixa.
function laneStyle(lane: number, lanes: number): CSSProperties {
  const wPct = 100 / lanes;
  return { left: `calc(${lane * wPct}% + 1px)`, width: `calc(${wPct}% - 3px)` };
}
function getColor(pros: Pro[], memberId: string) {
  const idx = pros.findIndex(p => p.id === memberId);
  return pros[idx]?.color ?? PALETTE[Math.max(0, idx) % PALETTE.length];
}

// Avatar do cliente: foto (registro) ou inicial. Usa o mesmo fallback neutro
// da ficha do cliente (bg-secondary), pra não confundir com a cor do profissional.
function ClientAvatar({ name, photoUrl, size = 32 }: { name: string | null | undefined; photoUrl: string | null | undefined; size?: number }) {
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photoUrl} alt={name ?? "Cliente"} className="rounded-full object-cover shrink-0"
        style={{ width: size, height: size }} />
    );
  }
  return (
    <span className="rounded-full grid place-items-center bg-secondary text-secondary-foreground font-semibold shrink-0"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
      {(name ?? "?").charAt(0).toUpperCase()}
    </span>
  );
}

// ── Bloqueios de horário (almoço, intervalo, compromisso) ──────
function rangeTop(startIso: string, hourStart: number) {
  const d = new Date(startIso);
  return Math.max(0, (d.getHours() + d.getMinutes() / 60 - hourStart) * CELL_H);
}
function rangeH(startIso: string, endIso: string) {
  const mins = (new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000;
  return Math.max(16, (mins / 60) * CELL_H);
}
/** Bloqueios que se aplicam a uma coluna de profissional num dia. */
function blocksFor(blocks: Block[], memberId: string | null, day: string) {
  return blocks.filter(
    b => datePart(b.starts_at) === day && (b.member_id === null || b.member_id === memberId),
  );
}

const BLOCK_STRIPES =
  "repeating-linear-gradient(45deg, rgba(100,116,139,0.16), rgba(100,116,139,0.16) 6px, rgba(100,116,139,0.06) 6px, rgba(100,116,139,0.06) 12px)";

function BlockCard({ b, canManage, onDelete }: {
  b: Block; canManage: boolean; onDelete: (b: Block) => void;
}) {
  return (
    <button
      type="button"
      onClick={canManage ? (e) => { e.stopPropagation(); onDelete(b); } : undefined}
      aria-label={
        canManage
          ? `Remover bloqueio${b.reason ? ` — ${b.reason}` : ""}`
          : `Horário bloqueado${b.reason ? ` — ${b.reason}` : ""}`
      }
      title={canManage ? "Clique para remover o bloqueio" : (b.reason ?? "Horário bloqueado")}
      className={cn(
        "absolute inset-0 rounded-[6px] overflow-hidden text-left border border-slate-300/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        canManage ? "cursor-pointer" : "cursor-default",
      )}
      style={{ background: BLOCK_STRIPES }}
    >
      <div className="px-2 py-1 h-full flex flex-col gap-0.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600">
          <Lock aria-hidden className="h-2.5 w-2.5 shrink-0" /> Bloqueado
        </span>
        {b.reason && <span className="text-[11px] text-slate-600/90 truncate leading-tight">{b.reason}</span>}
      </div>
    </button>
  );
}

const seloAberto = (a: Appt) => (a.status === "pending" || a.status === "confirmed" || a.status === "in_progress" ? a.selo ?? null : null);

/** "Sinal pago" / "Sem sinal", só enquanto o horário ainda vai acontecer. */
function seloSinal(a: Appt, pedeSinal: boolean): "Sinal pago" | "Sem sinal" | null {
  if (a.status !== "pending" && a.status !== "confirmed") return null;
  if (a.appointment_deposits?.some((d) => d.status === "held")) return "Sinal pago";
  return pedeSinal && Number(a.total_price) > 0 ? "Sem sinal" : null;
}

// ── Appointment card (grid block, opens detail modal on click) ─
// `compact` = card baixo (pouca altura) → 1 linha. `narrow` = faixa estreita
// (sobreposição, comum com serviços curtos tipo manicure) → empilha hora +
// nome em 2 linhas bem pequenas, mas NUNCA esconde o nome (era o que
// deixava o card ilegível no desktop pra atendimentos curtos).
function ApptCard({ a, color, compact = false, narrow = false, pedeSinal = false, onOpen }: {
  /** o salão pede sinal: avisa quem ainda não pagou */
  pedeSinal?: boolean;
  a: Appt; color: string; compact?: boolean; narrow?: boolean; onOpen: () => void;
}) {
  const st = STATUS_META[a.status];
  const h = apptH(a);
  const name = a.clients?.full_name ?? "Cliente";
  const emCasa = a.service_mode === "home";
  // Pedido sem quilometragem = cliente esperando o valor do deslocamento.
  const aguardandoKm = emCasa && a.travel_km == null;
  // Valor enviado e sem resposta ainda. Sem isto o selo diria "Em casa" para
  // uma viagem que a cliente talvez recuse — o mesmo problema que o orçamento
  // veio resolver, só que na varredura do dia.
  const aguardandoResposta = emCasa && a.status === "pending" && a.home_quote_at != null;
  // Coberto pelo Clube ou pacote não precisa de sinal: um selo só, o que informa.
  const plano = seloAberto(a);
  const selo = plano ? null : seloSinal(a, pedeSinal);
  const timeLabel = narrow || compact
    ? fmtHM(a.starts_at)
    : `${fmtHM(a.starts_at)}${a.ends_at ? ` – ${fmtHM(a.ends_at)}` : ""}`;
  // Estreito sempre empilha (2 linhas bem pequenas cabem melhor que uma linha
  // longa "hh:mm · Nome" em ~60-80px de largura); baixo-mas-largo continua
  // preferindo 1 linha combinada, que economiza altura sem sacrificar nome.
  const stacked = narrow || !compact;
  const settled = a.status === "completed" || a.status === "cancelled" || a.status === "no_show";
  const crossed = a.status === "cancelled" || a.status === "no_show";
  // Passou do horário e ninguém deu baixa: o mesmo âmbar do "dar baixa" da
  // Visão geral, pra a pendência saltar na varredura da grade.
  const overdue = (a.status === "pending" || a.status === "confirmed") &&
    new Date(a.starts_at).getTime() < new Date().getTime();

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={
        `${name} às ${fmtHM(a.starts_at)} — ${st.label}` +
        (emCasa ? " — em domicílio" : "") +
        // O aria-label substitui todo o conteúdo do botão: sem repetir aqui,
        // o selo e o ícone de restrição existiriam só para quem enxerga.
        (aguardandoKm
          ? " — falta o valor do deslocamento"
          : aguardandoResposta
          ? " — aguardando a cliente responder ao valor"
          : "") +
        (selo ? ` — ${selo.toLowerCase()}` : "") +
        (plano ? ` — ${plano}` : "") +
        (a.clients?.alert_summary ? ` — atenção: ${a.clients.alert_summary}` : "")
      }
      title={
        emCasa
          ? `${name} — atendimento em domicílio` +
            (aguardandoKm
              ? " (falta definir o valor do deslocamento)"
              : aguardandoResposta
              ? " (aguardando a cliente responder ao valor)"
              : "")
          : undefined
      }
      className={cn(
        "absolute inset-0 rounded-[6px] cursor-pointer overflow-hidden text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        settled && "opacity-55",
        overdue && "ring-2 ring-inset ring-amber-500/70",
      )}
      style={{
        borderLeft: `3px solid ${color}`,
        background: color + (settled ? "14" : "26"),
        // Hachura diagonal só em domicílio. O bloco já usa a cor da
        // profissional, então cor não estava disponível como sinal — a
        // textura sobrevive ao card de 40px, onde não cabe texto nenhum.
        backgroundImage: emCasa
          ? `repeating-linear-gradient(45deg, transparent 0 5px, ${color}33 5px 10px)`
          : undefined,
      }}
    >
      <div className={cn("h-full flex flex-col justify-start overflow-hidden py-1", narrow ? "px-1" : "px-2 gap-0.5")}>
        {stacked ? (
          <>
            <p className={cn(
              "font-semibold truncate leading-tight flex items-center gap-1",
              narrow ? "text-[9px]" : "text-[11px]",
            )}>
              {a.clients?.alert_summary && (
                <Warning aria-hidden className="h-2.5 w-2.5 text-red-500 shrink-0" />
              )}
              {/* Sai do salão: precisa saltar aos olhos na varredura do dia,
                  senão a profissional só descobre o deslocamento na hora. */}
              {emCasa && (
                <House
                  aria-hidden
                  className={cn("shrink-0 text-primary", narrow ? "h-2.5 w-2.5" : "h-3 w-3")}
                  weight="fill"
                />
              )}
              <span className="truncate text-foreground/80 min-w-0">{timeLabel}</span>
            </p>
            <p className={cn("font-semibold text-foreground truncate leading-tight", narrow ? "text-[9px] mt-0.5" : "text-[12px] mt-0.5", crossed && "line-through")}>
              {name}
            </p>
          </>
        ) : (
          /* Card baixo, sem sobreposição: cabe 1 linha combinando hora + nome. */
          <p className="font-medium truncate leading-tight text-[11px] text-foreground/90 flex items-center gap-1">
            {a.clients?.alert_summary && (
              <Warning aria-hidden className="h-2.5 w-2.5 text-red-500 shrink-0" />
            )}
            {emCasa && (
              <House aria-hidden className="h-3 w-3 shrink-0 text-primary" weight="fill" />
            )}
            <span className="truncate min-w-0">
              <span className="font-semibold">{fmtHM(a.starts_at)}</span>{" · "}{name}
            </span>
          </p>
        )}
        {h > 58 && !compact && !narrow && (
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            {emCasa && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                <House className="h-2.5 w-2.5" weight="fill" />
                {aguardandoKm ? "Falta o valor" : aguardandoResposta ? "Aguardando resposta" : "Em casa"}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground/75">
              <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: st.dot }} />
              {st.label}
            </span>
            {plano && (
              <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{plano}</span>
            )}
            {selo && (
              <span className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                selo === "Sinal pago" ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-900",
              )}>
                {selo}
              </span>
            )}
          </span>
        )}
      </div>
    </button>
  );
}

/** Conclusão de R$ 0 não passa pelo caixa, então não há o que estornar lá. */
function DesfazerCobertura({ appt, pode, onFeito }: { appt: Appt; pode: boolean; onFeito: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nome = appt.payment_method === "clube" ? "Clube" : "pacote";
  async function desfazer() {
    if (!confirm(`Desfazer? O uso volta para o ${nome} e o atendimento fica sem cobrança.`)) return;
    setBusy(true); setErr(null);
    const { error } = await createClient().rpc("undo_coverage" as never, { p_appointment: appt.id } as never);
    setBusy(false);
    if (error) { setErr(mensagemRpc(error, "Não foi possível desfazer. Tente novamente.")); return; }
    onFeito();
  }
  return (
    <div className="rounded-[var(--radius)] bg-secondary border border-border px-3 py-2.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span>Concluído pelo {nome}</span>
        {pode && (
          <button type="button" onClick={desfazer} disabled={busy} className="rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
            {busy ? "Desfazendo…" : "Desfazer"}
          </button>
        )}
      </div>
      {err && <p role="alert" className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}

// ── Appointment detail modal ───────────────────────────────────
function ApptDetailModal({
  appt, color, salonId, slug, onClose, onStatusChange, onFinalize, onReschedule, onSwap,
  homeVisit, canManage, onTravelSaved, podeReceber, versaoSinal, onSinalMudou,
}: {
  onSinalMudou: () => void;
  /** pode registrar sinal (mexe no caixa) */
  podeReceber: boolean;
  /** muda quando o status foi gravado: o sinal pode ter ganhado destino */
  versaoSinal: number;
  appt: Appt; color: string; salonId: string; slug: string;
  onClose: () => void;
  onStatusChange: (s: Status) => void;
  onFinalize: () => void;
  /** Ausente quando quem vê não pode remarcar este horário. */
  onReschedule?: () => void;
  /** Trocar de lugar com outro cliente (domicílio não entra). */
  onSwap?: () => void;
  homeVisit?: HomeVisitConfig;
  canManage?: boolean;
  onTravelSaved: (r: { km: number; taxa: number; minutos: number | null; aguardando: boolean }) => void;
}) {
  const supabase = createClient();
  const st = STATUS_META[appt.status];

  const [services, setServices]       = useState<ApptService[] | null>(null);
  const [history, setHistory]         = useState<HistoryAppt[] | null>(null);
  const [anamnesis, setAnamnesis]     = useState<ClientAnamnesis | null | "empty">(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showAnam, setShowAnam]       = useState(false);
  const [inspiration, setInspiration] = useState<{ id: string; url: string; caption: string | null }[]>([]);
  const [lightbox, setLightbox]       = useState<string | null>(null);

  // Fotos de inspiração escolhidas pela cliente na galeria (leitura pública).
  useEffect(() => {
    const ids = appt.inspiration_gallery_ids ?? [];
    if (ids.length === 0) return;
    supabase
      .from("salon_gallery")
      .select("id, url, caption")
      .in("id", ids)
      .then(({ data }) => setInspiration((data as { id: string; url: string; caption: string | null }[]) ?? []));
  }, [appt.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch services on mount
  useEffect(() => {
    supabase
      .from("appointment_services")
      .select("id, name, price, duration_min")
      .eq("appointment_id", appt.id)
      .then(({ data }) => setServices((data as ApptService[]) ?? []));
  }, [appt.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch history when expanded
  useEffect(() => {
    if (!showHistory || !appt.client_id || history !== null) return;
    let q = supabase
      .from("appointments")
      .select("id, starts_at, status, total_price, salon_members(display_name), appointment_services(name)")
      .eq("salon_id", salonId)
      .eq("client_id", appt.client_id);
    // Enquanto o atendimento ainda não aconteceu, não listar ele mesmo como
    // "visita passada". Já finalizado, ele é uma visita de verdade — inclui.
    if (appt.status !== "completed") q = q.neq("id", appt.id);
    q
      .order("starts_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setHistory((data as unknown as HistoryAppt[]) ?? []));
  }, [showHistory]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch anamnesis when expanded
  useEffect(() => {
    if (!showAnam || !appt.client_id || anamnesis !== null) return;
    supabase
      .from("client_anamnesis")
      .select("*")
      .eq("client_id", appt.client_id)
      .maybeSingle()
      .then(({ data }) => setAnamnesis(data ? (data as unknown as ClientAnamnesis) : "empty"));
  }, [showAnam]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFinished    = appt.status === "completed" || appt.status === "cancelled" || appt.status === "no_show";
  const phone         = waPhone(appt.clients?.phone);

  /** Abre o WhatsApp do cliente com a confirmação do horário pronta. */
  function remindWhatsApp() {
    const first = (appt.clients?.full_name ?? "").split(" ")[0];
    const svcNames = (services ?? []).map((s) => s.name).join(", ");
    const msg =
      `Oi${first ? ` ${first}` : ""}! Passando para confirmar seu horário ` +
      `${fmtDate(appt.starts_at)} às ${fmtHM(appt.starts_at)}` +
      `${svcNames ? ` — ${svcNames}` : ""}. Está confirmado? 💇`;
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank", "noopener");
  }

  return (
    <MotionModal onClose={onClose} lado>
      <div className="w-full sm:max-w-md mx-auto max-h-[90vh] overflow-y-auto bg-card rounded-t-2xl sm:rounded-[var(--radius)] shadow-2xl flex flex-col lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-card flex items-center justify-between px-5 pt-4 pb-3 border-b border-border">
          <h3 className="font-display text-lg font-bold">Agendamento</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* ── Cliente ─────────────────────────────────────── */}
          <div className="flex items-center gap-3">
            <ClientAvatar name={appt.clients?.full_name} photoUrl={appt.clients?.photo_url} size={44} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm truncate">{appt.clients?.full_name ?? "Cliente"}</p>
              {appt.clients?.phone && (
                <a
                  href={`tel:${appt.clients.phone}`}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <Phone className="h-3 w-3" /> {appt.clients.phone}
                </a>
              )}
            </div>
            {appt.client_id && (
              <Link
                href={`/painel/${slug}/clientes/${appt.client_id}`}
                className="flex items-center gap-1 text-xs text-primary hover:underline shrink-0"
                onClick={onClose}
              >
                Ver ficha <ArrowSquareOut className="h-3 w-3" />
              </Link>
            )}
          </div>

          {/* ── Alerta de anamnese ──────────────────────────── */}
          {appt.clients?.alert_summary && (
            <div className="flex items-start gap-2 rounded-[var(--radius)] bg-red-500/10 border border-red-300/40 text-red-700 px-3 py-2.5">
              <Warning className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold mb-0.5">Atenção — restrições</p>
                <p className="text-xs">{appt.clients.alert_summary}</p>
              </div>
            </div>
          )}

          {/* ── Data / horário / profissional ───────────────── */}
          <div className="rounded-[var(--radius)] bg-secondary border border-border px-3.5 py-3 space-y-1.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground text-xs">Data</span>
              <span className="font-medium">
                {fmtDate(appt.starts_at)}
                {" · "}{fmtHM(appt.starts_at)}{appt.ends_at ? ` – ${fmtHM(appt.ends_at)}` : ""}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground text-xs">Profissional</span>
              <span className="flex items-center gap-1.5 font-medium">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ background: color }} />
                {appt.salon_members?.display_name ?? "—"}
              </span>
            </div>
            {appt.notes && (
              <div className="flex items-start justify-between gap-2 pt-0.5 border-t border-border/60 mt-1">
                <span className="text-muted-foreground text-xs shrink-0 mt-0.5">Obs.</span>
                <span className="text-xs text-right">{appt.notes}</span>
              </div>
            )}
          </div>

          {/* ── Domicílio ───────────────────────────────────── */}
          {appt.service_mode === "home" && homeVisit && (
            <HomeVisitCard
              appointmentId={appt.id}
              endereco={appt.home_address ?? null}
              km={appt.travel_km == null ? null : Number(appt.travel_km)}
              taxa={Number(appt.travel_fee ?? 0)}
              minutos={appt.travel_minutes == null ? null : Number(appt.travel_minutes)}
              config={homeVisit}
              podeEditar={!!canManage && !isFinished}
              // Só é espera de verdade enquanto está pendente: respondeu SIM,
              // o status muda e o aviso some sozinho.
              aguardandoDesde={appt.status === "pending" ? appt.home_quote_at ?? null : null}
              onSalvo={onTravelSaved}
              onConfirmar={() => onStatusChange("confirmed")}
            />
          )}

          {/* ── Serviços ────────────────────────────────────── */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Serviços</p>
            {services === null ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <CircleNotch className="h-3.5 w-3.5 animate-spin" /> Carregando…
              </div>
            ) : services.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">Sem serviços registrados.</p>
            ) : (
              <div className="rounded-[var(--radius)] bg-secondary border border-border px-3.5 py-3 space-y-1.5">
                {services.map(s => (
                  <div key={s.id} className="flex items-center justify-between text-sm">
                    <span className="flex-1 min-w-0 truncate">{s.name}</span>
                    <span className="text-xs text-muted-foreground mx-2 shrink-0">{s.duration_min} min</span>
                    <span className="font-medium shrink-0">{formatBRL(Number(s.price))}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-border pt-2 mt-0.5">
                  <span className="text-xs text-muted-foreground">Total</span>
                  <span className="font-display font-bold text-primary">{formatBRL(Number(appt.total_price))}</span>
                </div>
              </div>
            )}
          </div>

          {!isFinished && (appt.selo || appt.avisoPlano) && (
            <div className="space-y-2 text-sm">
              {appt.selo && <p className="rounded-[var(--radius)] bg-emerald-500/12 px-3 py-2 text-emerald-700"><b>{appt.selo}</b>: já pago, não cobrar de novo.</p>}
              {appt.avisoPlano && <p className="rounded-[var(--radius)] bg-amber-500/12 px-3 py-2 text-amber-700">{appt.avisoPlano}</p>}
            </div>
          )}
          {appt.status === "completed" && (appt.payment_method === "clube" || appt.payment_method === "pacote") && (
            <DesfazerCobertura appt={appt} pode={podeReceber} onFeito={() => { onClose(); onSinalMudou(); }} />
          )}

          {/* ── Sinal ───────────────────────────────────────── */}
          <SinalCard
            key={`sinal-${appt.id}`}
            appointmentId={appt.id}
            status={appt.status}
            versao={versaoSinal}
            onMudou={onSinalMudou}
            podeReceber={podeReceber}
            podeDecidir={podeReceber || !!canManage}
          />

          {/* ── Inspiração da cliente (fotos que ela marcou na galeria) ── */}
          {inspiration.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-primary" weight="fill" /> Inspiração da cliente
              </p>
              <div className="flex gap-2 flex-wrap">
                {inspiration.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setLightbox(g.url)}
                    title={g.caption ?? "Ver foto"}
                    className="relative h-20 w-20 rounded-[var(--radius)] overflow-hidden border border-border hover:opacity-90 transition"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.url} alt={g.caption ?? "Inspiração"} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── Status e ações ──────────────────────────────── */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</p>
            <div className="flex items-center gap-2.5 rounded-[var(--radius)] bg-secondary border border-border px-3 h-9">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: st.dot }} />
              <Select
                value={appt.status}
                onValueChange={(v) => onStatusChange(v as Status)}
                className="flex-1 bg-transparent border-0 h-full text-xs font-medium shadow-none outline-none"
              >
                {STATUS_LIST.map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
              </Select>
            </div>

            {!isFinished && (
              <div className="grid grid-cols-1 gap-2">
                {appt.clients?.phone && (
                  <Button variant="outline" onClick={remindWhatsApp} className="w-full">
                    <ChatCircle className="h-4 w-4" /> Lembrar pelo WhatsApp
                  </Button>
                )}
                {onReschedule && (appt.status === "pending" || appt.status === "confirmed") && (
                  <Button variant="outline" onClick={onReschedule} className="w-full">
                    <ClockCounterClockwise className="h-4 w-4" /> Remarcar
                  </Button>
                )}
                {onSwap && (appt.status === "pending" || appt.status === "confirmed") && (
                  <Button variant="outline" onClick={onSwap} className="w-full">
                    <ArrowsDownUp className="h-4 w-4" /> Trocar com outro cliente
                  </Button>
                )}
                <Button onClick={onFinalize} className="w-full">
                  <Scissors className="h-4 w-4" /> Finalizar atendimento
                </Button>
              </div>
            )}
          </div>

          {/* ── Histórico da cliente ────────────────────────── */}
          {appt.client_id && (
            <div className="border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setShowHistory(v => !v)}
                className="w-full flex items-center justify-between text-sm font-medium hover:text-foreground/80"
              >
                <span>Histórico da cliente</span>
                <CaretRight className={cn("h-4 w-4 text-muted-foreground transition-transform", showHistory && "rotate-90")} />
              </button>

              {showHistory && (
                <div className="mt-3 space-y-1.5">
                  {history === null ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                      <CircleNotch className="h-3 w-3 animate-spin" /> Carregando…
                    </div>
                  ) : history.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sem atendimentos anteriores.</p>
                  ) : (
                    history.map(h => {
                      const hst = STATUS_META[h.status as Status] ?? { dot: "#9ca3af", label: h.status };
                      const names = (h.appointment_services ?? []).map(s => s.name).join(", ");
                      return (
                        <div key={h.id} className="flex items-start gap-2 text-xs py-1.5 border-b border-border/50 last:border-0">
                          <span className="h-1.5 w-1.5 rounded-full shrink-0 mt-1.5" style={{ background: hst.dot }} />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium">{fmtDate(h.starts_at)} · {fmtHM(h.starts_at)}</p>
                            {names && <p className="text-muted-foreground truncate">{names}</p>}
                            {h.salon_members?.display_name && (
                              <p className="text-muted-foreground">{h.salon_members.display_name}</p>
                            )}
                          </div>
                          <span className="font-medium shrink-0">{formatBRL(Number(h.total_price))}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Anamnese ────────────────────────────────────── */}
          {appt.client_id && (
            <div className="border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setShowAnam(v => !v)}
                className="w-full flex items-center justify-between text-sm font-medium hover:text-foreground/80"
              >
                <span>Anamnese</span>
                <CaretRight className={cn("h-4 w-4 text-muted-foreground transition-transform", showAnam && "rotate-90")} />
              </button>

              {showAnam && (
                <div className="mt-3 space-y-3">
                  {anamnesis === null ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                      <CircleNotch className="h-3 w-3 animate-spin" /> Carregando…
                    </div>
                  ) : anamnesis === "empty" ? (
                    <p className="text-xs text-muted-foreground">Anamnese não preenchida.</p>
                  ) : (
                    <>
                      {/* Condições de saúde */}
                      <div className="flex flex-wrap gap-1.5">
                        {HEALTH_CONDITIONS.map(c => {
                          const active = !!anamnesis[c.key as keyof ClientAnamnesis];
                          if (!active) return null;
                          return (
                            <span
                              key={c.key}
                              className={cn(
                                "inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full",
                                c.critical
                                  ? "bg-red-500/10 text-red-700 border border-red-300/40"
                                  : "bg-amber-500/10 text-amber-700 border border-amber-300/40",
                              )}
                            >
                              {c.critical && <Warning className="h-2.5 w-2.5" />}
                              {c.label}
                            </span>
                          );
                        })}
                        {!HEALTH_CONDITIONS.some(c => !!anamnesis[c.key as keyof ClientAnamnesis]) && (
                          <span className="text-xs text-muted-foreground">Sem condições registradas.</span>
                        )}
                      </div>

                      {/* Campos de texto */}
                      {[
                        { label: "Alergias", value: anamnesis.allergies },
                        { label: "Medicamentos", value: anamnesis.medications },
                        { label: "Procedimentos recentes", value: anamnesis.recent_procedures },
                        { label: "Cabelo / pele", value: anamnesis.skin_hair_notes },
                        { label: "Observações gerais", value: anamnesis.general_notes },
                      ].filter(f => f.value).map(f => (
                        <div key={f.label}>
                          <p className="text-[11px] font-semibold text-muted-foreground mb-0.5">{f.label}</p>
                          <p className="text-xs">{f.value}</p>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox da foto de inspiração */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            onClick={() => setLightbox(null)}
            className="absolute top-4 right-4 p-2 text-white/70 hover:text-white transition"
            aria-label="Fechar"
          >
            <X className="h-6 w-6" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="Inspiração" className="max-h-full max-w-full object-contain rounded-lg" />
        </div>
      )}
    </MotionModal>
  );
}

// Abre a grade já no ponto que interessa: hoje, na linha de agora; em outro
// dia, no primeiro atendimento. Antes abria sempre no topo e o dia "começava"
// em horas vazias, com o que importava fora da tela.
function useScrollToY(ref: React.RefObject<HTMLDivElement | null>, y: number | null, key: string) {
  // Antes de pintar: num efeito comum a grade aparecia no topo e pulava.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || y === null) return;
    el.scrollTo({ top: Math.max(0, y - 96) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

// ── Day View ───────────────────────────────────────────────────
const COL_W_DAY = 160;

function DayView({ date, appts, blocks, pros, activePros, canManageSchedule, canCreate = true, myMemberId, pedeSinal, onApptClick, onSlotClick, onDeleteBlock }: {
  date: string; appts: Appt[]; blocks: Block[]; pros: Pro[]; activePros: Pro[];
  canManageSchedule: boolean; canCreate?: boolean; myMemberId?: string; pedeSinal: boolean;
  onApptClick: (a: Appt) => void;
  onSlotClick: (date: string, proId: string, time: string) => void;
  onDeleteBlock: (b: Block) => void;
}) {
  const canDelBlock = (b: Block) => canManageSchedule || (!!myMemberId && b.member_id === myMemberId);
  const cols = activePros.length > 0 ? activePros : pros;
  const bounds  = hourBounds([...appts, ...blocks]);
  const hours   = hoursOf(bounds);
  const totalH  = totalHeight(bounds);
  const now = new Date();
  const todayLine = isToday(date)
    ? ((now.getHours() + now.getMinutes() / 60 - bounds.start) * CELL_H)
    : null;
  const nCols   = Math.max(1, cols.length);
  const minW    = 56 + nCols * COL_W_DAY;
  const isEmpty = appts.length === 0;
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusY = todayLine !== null
    ? todayLine
    : appts.length > 0 ? Math.min(...appts.map((a) => apptTop(a, bounds.start))) : null;
  useScrollToY(scrollRef, focusY, date);

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card h-full flex flex-col overflow-hidden">
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto scroll-thin relative">
        {/* Sticky column headers */}
        <div className="flex sticky top-0 z-20 bg-card border-b border-border" style={{ minWidth: minW }}>
          <div className="w-14 shrink-0 sticky left-0 z-30 bg-card" />
          {cols.map((p) => (
            <div key={p.id}
              className="py-2 px-1 flex items-center justify-center gap-1.5 border-l border-border"
              style={{ minWidth: COL_W_DAY, flex: 1 }}
            >
              <ProAvatar pro={p} size={24} />
              <span className="text-sm font-medium truncate">{p.name}</span>
            </div>
          ))}
        </div>

        {/* Time grid */}
        <div className="flex" style={{ minHeight: totalH, minWidth: minW }}>
          <div className="w-14 shrink-0 sticky left-0 z-10 bg-card border-r border-border" style={{ height: totalH }}>
            {hours.map(h => (
              <div key={h} className="absolute w-full" style={{ top: (h - bounds.start) * CELL_H }}>
                <span className="absolute -top-2.5 left-1 text-[10px] text-muted-foreground select-none">
                  {String(h).padStart(2,"0")}:00
                </span>
              </div>
            ))}
          </div>

          {cols.map((p) => {
            const proAppts = appts.filter(a => a.member_id === p.id);
            return (
              <div key={p.id}
                className="relative border-l border-border cursor-pointer"
                style={{ height: totalH, minWidth: COL_W_DAY, flex: 1 }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onSlotClick(date, p.id, yToTime(e.clientY - rect.top, bounds.start));
                }}
                title="Clique para agendar neste horário"
              >
                {hours.map(h => (
                  <Fragment key={h}>
                    <div className="absolute w-full border-t border-border/40"
                      style={{ top: (h - bounds.start) * CELL_H }} />
                    <div className="absolute w-full border-t border-dashed border-border/20"
                      style={{ top: (h - bounds.start) * CELL_H + CELL_H / 2 }} />
                  </Fragment>
                ))}
                {todayLine !== null && todayLine >= 0 && todayLine <= totalH && (
                  <div className="absolute w-full z-20 pointer-events-none" style={{ top: todayLine }}>
                    <div className="absolute -left-1 top-[-4px] h-2 w-2 rounded-full bg-primary" />
                    <div className="border-t-2 border-primary w-full" />
                  </div>
                )}
                {blocksFor(blocks, p.id, date).map(b => (
                  <div key={b.id} className="absolute left-1 right-1 z-[5]"
                    style={{ top: rangeTop(b.starts_at, bounds.start), height: rangeH(b.starts_at, b.ends_at) }}>
                    <BlockCard b={b} canManage={canDelBlock(b)} onDelete={onDeleteBlock} />
                  </div>
                ))}
                {(() => {
                  const lanes = packLanes(proAppts);
                  return proAppts.map(a => {
                    const top = apptTop(a, bounds.start);
                    const h   = apptH(a);
                    const ln  = lanes.get(a.id) ?? { lane: 0, lanes: 1 };
                    return (
                      <div key={a.id} className="absolute z-10" style={{ top, height: h, ...laneStyle(ln.lane, ln.lanes) }}
                        onClick={(e) => e.stopPropagation()}>
                        <ApptCard a={a} pedeSinal={pedeSinal} color={a.color ?? NO_SERVICE_COLOR} compact={h < 44} narrow={ln.lanes > 1} onOpen={() => onApptClick(a)} />
                      </div>
                    );
                  });
                })()}
              </div>
            );
          })}
        </div>

        {isEmpty && <EmptyDay canCreate={canCreate} />}
      </div>
    </div>
  );
}

// ── Mobile: lista cronológica do dia (mais confortável que a grade) ──
function AgendaList({ date, appts, blocks, pros, activePros, canManageSchedule, canCreate = true, myMemberId, pedeSinal, onApptClick, onNewAppt, onDeleteBlock }: {
  date: string; appts: Appt[]; blocks: Block[]; pros: Pro[]; activePros: Pro[];
  canManageSchedule: boolean; canCreate?: boolean; myMemberId?: string; pedeSinal: boolean;
  onApptClick: (a: Appt) => void;
  onNewAppt: (date: string) => void;
  onDeleteBlock: (b: Block) => void;
}) {
  const canDelBlock = (b: Block) => canManageSchedule || (!!myMemberId && b.member_id === myMemberId);
  // Filtra pelo dia mostrado — na visão Dia `appts` já vem de um só dia (no-op),
  // mas na Semana recebe a semana inteira, então o filtro é o que separa cada dia.
  const visible = appts
    .filter(a =>
      datePart(a.starts_at) === date &&
      (activePros.length === 0 || activePros.some(p => p.id === a.member_id)),
    )
    .slice()
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const visibleBlocks = (activePros.length > 0
    ? blocks.filter(b => b.member_id === null || activePros.some(p => p.id === b.member_id))
    : blocks
  ).filter(b => datePart(b.starts_at) === date);

  // Mescla atendimentos e bloqueios em ordem cronológica.
  const rows = [
    ...visible.map(a => ({ kind: "appt" as const, at: a.starts_at, appt: a })),
    ...visibleBlocks.map(b => ({ kind: "block" as const, at: b.starts_at, block: b })),
  ].sort((x, y) => x.at.localeCompare(y.at));

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card h-full flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 overflow-auto scroll-thin">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-16">
            <CalendarX className="h-8 w-8 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium text-muted-foreground">Nenhum agendamento</p>
            {canCreate && (
              <Button variant="outline" size="sm" className="mt-4" onClick={() => onNewAppt(date)}>
                <Plus aria-hidden className="h-4 w-4" /> Novo agendamento
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map(row => {
              if (row.kind === "block") {
                const b = row.block;
                const canDel = canDelBlock(b);
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={canDel ? () => onDeleteBlock(b) : undefined}
                      className={cn(
                        "w-full flex items-center gap-3 px-3.5 py-3 text-left",
                        canDel && "hover:bg-muted/50 transition",
                      )}
                    >
                      <div className="shrink-0 text-center w-14">
                        <p className="text-sm font-semibold leading-tight">{fmtHM(b.starts_at)}</p>
                        <p className="text-[11px] text-muted-foreground">{fmtHM(b.ends_at)}</p>
                      </div>
                      <span className="h-9 w-1 rounded-full shrink-0 bg-slate-300" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate flex items-center gap-1 text-slate-600">
                          <Lock className="h-3.5 w-3.5 shrink-0" /> Horário bloqueado
                        </p>
                        {b.reason && <p className="text-xs text-muted-foreground truncate">{b.reason}</p>}
                      </div>
                    </button>
                  </li>
                );
              }
              const a = row.appt;
              const color = a.color ?? getColor(pros, a.member_id);
              const st = STATUS_META[a.status];
              const plano = seloAberto(a);
              const selo = plano ? null : seloSinal(a, pedeSinal);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onApptClick(a)}
                    className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-muted/50 transition"
                  >
                    {/* Faixa de horário */}
                    <div className="shrink-0 text-center w-14">
                      <p className="text-sm font-semibold leading-tight">{fmtHM(a.starts_at)}</p>
                      {a.ends_at && <p className="text-[11px] text-muted-foreground">{fmtHM(a.ends_at)}</p>}
                    </div>
                    {/* Barra colorida do profissional */}
                    <span className="h-9 w-1 rounded-full shrink-0" style={{ background: color }} />
                    {/* Foto do cliente (ou inicial) */}
                    <ClientAvatar name={a.clients?.full_name} photoUrl={a.clients?.photo_url} size={36} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate flex items-center gap-1">
                        {a.clients?.alert_summary && <Warning className="h-3.5 w-3.5 text-red-500 shrink-0" />}
                        {a.clients?.full_name ?? "Cliente"}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {a.salon_members?.display_name ?? "—"}
                        {plano && <span className="font-medium text-emerald-700">{" · "}{plano}</span>}
                        {selo && (
                          <span className={selo === "Sinal pago" ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>
                            {" · "}{selo}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold">{formatBRL(Number(a.total_price))}</p>
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: st.dot }} />
                        {st.label}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Mobile: faixa de dias da semana (seletor) ──────────────────
// Em vez de espremer 7 colunas num celular, o usuário toca no dia e vê a lista
// cronológica dele (AgendaList) logo abaixo — sem rolagem horizontal e sem a
// grade alta que prendia o scroll mostrando só a 1ª hora.
function WeekStrip({ days, selected, appts, activePros, onSelect }: {
  days: string[]; selected: string; appts: Appt[]; activePros: Pro[];
  onSelect: (d: string) => void;
}) {
  const countFor = (day: string) =>
    appts.filter(a =>
      datePart(a.starts_at) === day &&
      (activePros.length === 0 || activePros.some(p => p.id === a.member_id)),
    ).length;

  return (
    <div className="grid grid-cols-7 gap-1 rounded-[var(--radius)] border border-border bg-card p-1.5">
      {days.map(day => {
        const d     = parse(day);
        const today = isToday(day);
        const isSel = day === selected;
        const n     = countFor(day);
        return (
          <button
            key={day}
            type="button"
            onClick={() => onSelect(day)}
            aria-pressed={isSel}
            className={cn(
              "flex flex-col items-center gap-1 rounded-[var(--radius)] py-1.5 transition",
              isSel ? "bg-primary/10" : "hover:bg-muted/60",
            )}
          >
            <span className={cn(
              "text-[10px] uppercase tracking-wide",
              isSel ? "text-primary font-semibold" : "text-muted-foreground",
            )}>
              {DAY_SHORT[d.getDay()]}
            </span>
            <span className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold",
              isSel
                ? "bg-primary text-primary-foreground"
                : today ? "text-primary ring-1 ring-primary/40" : "text-foreground",
            )}>
              {d.getDate()}
            </span>
            <span className={cn(
              "h-1.5 w-1.5 rounded-full",
              n > 0 ? (isSel ? "bg-primary" : "bg-primary/50") : "bg-transparent",
            )} />
          </button>
        );
      })}
    </div>
  );
}

function EmptyDay({ canCreate = true }: { canCreate?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 top-12 flex flex-col items-center justify-center text-center px-6">
      <CalendarX className="h-8 w-8 text-muted-foreground/50" />
      <p className="mt-3 text-sm font-medium text-muted-foreground">Nenhum agendamento</p>
      {canCreate && <p className="text-xs text-muted-foreground/70">Clique em &quot;Novo agendamento&quot; para começar.</p>}
    </div>
  );
}

// ── Week View ──────────────────────────────────────────────────
const COL_W_WEEK = 116;

function WeekView({ date, appts, blocks, pros, activePros, canManageSchedule, canCreate = true, myMemberId, pedeSinal, onApptClick, onDayClick, onSlotClick, onDeleteBlock }: {
  date: string; appts: Appt[]; blocks: Block[]; pros: Pro[]; activePros: Pro[];
  canManageSchedule: boolean; canCreate?: boolean; myMemberId?: string; pedeSinal: boolean;
  onApptClick: (a: Appt) => void;
  onDayClick: (d: string) => void;
  onSlotClick: (date: string, time: string) => void;
  onDeleteBlock: (b: Block) => void;
}) {
  const canDelBlock = (b: Block) => canManageSchedule || (!!myMemberId && b.member_id === myMemberId);
  const days     = getWeekDays(date);
  const now      = new Date();
  const todayStr = toStr(now);
  const minW     = 56 + 7 * COL_W_WEEK;
  const visible  = activePros.length > 0
    ? appts.filter(a => activePros.some(p => p.id === a.member_id))
    : appts;
  const visibleBlocks = activePros.length > 0
    ? blocks.filter(b => b.member_id === null || activePros.some(p => p.id === b.member_id))
    : blocks;
  const bounds   = hourBounds([...visible, ...visibleBlocks]);
  const hours    = hoursOf(bounds);
  const totalH   = totalHeight(bounds);
  const isEmpty  = visible.length === 0;
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekNowY = days.includes(todayStr)
    ? (now.getHours() + now.getMinutes() / 60 - bounds.start) * CELL_H
    : null;
  const focusY = weekNowY !== null
    ? weekNowY
    : visible.length > 0 ? Math.min(...visible.map((a) => apptTop(a, bounds.start))) : null;
  useScrollToY(scrollRef, focusY, days[0] ?? date);

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card h-full flex flex-col overflow-hidden">
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto scroll-thin relative">
        {/* Sticky day headers */}
        <div className="flex sticky top-0 z-20 bg-card border-b border-border" style={{ minWidth: minW }}>
          <div className="w-14 shrink-0 sticky left-0 z-30 bg-card" />
          {days.map((day) => {
            const d     = parse(day);
            const today = isToday(day);
            return (
              <button
                key={day}
                onClick={() => onDayClick(day)}
                className="py-2 text-center border-l border-border hover:bg-muted/50 transition"
                style={{ minWidth: COL_W_WEEK, flex: 1 }}
              >
                <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
                  {DAY_SHORT[d.getDay()]}
                </p>
                <span className={cn(
                  "inline-flex items-center justify-center h-7 w-7 rounded-full text-sm font-bold mt-0.5",
                  today ? "bg-primary text-primary-foreground" : "text-foreground",
                )}>
                  {d.getDate()}
                </span>
              </button>
            );
          })}
        </div>

        {/* Time grid */}
        <div className="flex" style={{ minHeight: totalH, minWidth: minW }}>
          <div className="w-14 shrink-0 sticky left-0 z-10 bg-card border-r border-border" style={{ height: totalH }}>
            {hours.map(h => (
              <div key={h} className="absolute w-full" style={{ top: (h - bounds.start) * CELL_H }}>
                <span className="absolute -top-2.5 left-1 text-[10px] text-muted-foreground select-none">
                  {String(h).padStart(2,"0")}:00
                </span>
              </div>
            ))}
          </div>

          {days.map((day) => {
            const isT      = day === todayStr;
            const dayAppts = visible.filter(a => datePart(a.starts_at) === day);
            const nowLine  = isT
              ? ((now.getHours() + now.getMinutes() / 60 - bounds.start) * CELL_H)
              : null;

            return (
              <div key={day}
                className={cn("relative border-l border-border cursor-pointer", isT && "bg-primary/[0.03]")}
                style={{ height: totalH, minWidth: COL_W_WEEK, flex: 1 }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onSlotClick(day, yToTime(e.clientY - rect.top, bounds.start));
                }}
                title="Clique para agendar neste horário"
              >
                {hours.map(h => (
                  <Fragment key={h}>
                    <div className="absolute w-full border-t border-border/40"
                      style={{ top: (h - bounds.start) * CELL_H }} />
                    <div className="absolute w-full border-t border-dashed border-border/20"
                      style={{ top: (h - bounds.start) * CELL_H + CELL_H / 2 }} />
                  </Fragment>
                ))}
                {nowLine !== null && nowLine >= 0 && nowLine <= totalH && (
                  <div className="absolute w-full z-20 pointer-events-none" style={{ top: nowLine }}>
                    <div className="absolute -left-1 top-[-4px] h-2 w-2 rounded-full bg-primary" />
                    <div className="border-t-2 border-primary w-full" />
                  </div>
                )}
                {visibleBlocks.filter(b => datePart(b.starts_at) === day).map(b => (
                  <div key={b.id} className="absolute left-0.5 right-0.5 z-[5]"
                    style={{ top: rangeTop(b.starts_at, bounds.start), height: rangeH(b.starts_at, b.ends_at) }}>
                    <BlockCard b={b} canManage={canDelBlock(b)} onDelete={onDeleteBlock} />
                  </div>
                ))}
                {(() => {
                  const lanes = packLanes(dayAppts);
                  return dayAppts.map(a => {
                    const color = a.color ?? getColor(pros, a.member_id);
                    const top   = apptTop(a, bounds.start);
                    const h     = apptH(a);
                    const ln    = lanes.get(a.id) ?? { lane: 0, lanes: 1 };
                    return (
                      <div key={a.id} className="absolute z-10" style={{ top, height: h, ...laneStyle(ln.lane, ln.lanes) }}
                        onClick={(e) => e.stopPropagation()}>
                        <ApptCard a={a} pedeSinal={pedeSinal} color={color} compact={h < 40} narrow={ln.lanes > 1}
                          onOpen={() => onApptClick(a)} />
                      </div>
                    );
                  });
                })()}
              </div>
            );
          })}
        </div>

        {isEmpty && <EmptyDay canCreate={canCreate} />}
      </div>
    </div>
  );
}

// ── Month View ─────────────────────────────────────────────────
function MonthView({ date, appts, pros, activePros, onDayClick, onNewAppt, canCreate = true }: {
  date: string; appts: Appt[]; pros: Pro[]; activePros: Pro[];
  onDayClick: (d: string) => void;
  onNewAppt: (d: string) => void;
  canCreate?: boolean;
}) {
  const d     = parse(date);
  const year  = d.getFullYear();
  const month = d.getMonth();
  const grid  = getMonthGrid(year, month);
  const MAX   = 3;

  const filtered = activePros.length > 0
    ? appts.filter(a => activePros.some(p => p.id === a.member_id))
    : appts;

  return (
    <div className="rounded-[var(--radius)] border border-border bg-card overflow-hidden select-none">
      {/* Weekday header */}
      <div className="grid grid-cols-7 border-b border-border">
        {/* A grade começa na segunda, como a visão de semana. */}
        {[...DAY_SHORT.slice(1), DAY_SHORT[0]].map(n => (
          <div key={n} className="py-2 text-center text-xs font-medium text-muted-foreground">
            {n}
          </div>
        ))}
      </div>

      {/* Weeks */}
      {grid.map((week, wi) => (
        <div key={wi} className="grid grid-cols-7">
          {week.map((day, di) => {
            const dayAppts = filtered.filter(a => datePart(a.starts_at) === day);
            const overflow = Math.max(0, dayAppts.length - MAX);
            const inMonth  = inCurrentMonth(day, year, month);
            const today    = isToday(day);

            return (
              <div
                key={day}
                onClick={() => onDayClick(day)}
                className={cn(
                  "group relative min-h-[90px] p-1.5 border-b border-border cursor-pointer",
                  "hover:bg-muted/40 transition",
                  di < 6 && "border-r",
                  wi === 5 && "border-b-0",
                  !inMonth && "bg-muted/20",
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className={cn(
                    "h-6 w-6 flex items-center justify-center rounded-full text-sm font-medium",
                    today
                      ? "bg-primary text-primary-foreground"
                      : inMonth ? "text-foreground" : "text-muted-foreground",
                  )}>
                    {parse(day).getDate()}
                  </span>
                  {canCreate && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onNewAppt(day); }}
                      // No toque não existe hover: o botão ficaria invisível
                      // e roubaria o toque do dia. Lá, tocar no dia já abre.
                      className="opacity-0 group-hover:opacity-100 h-5 w-5 flex pointer-coarse:hidden items-center justify-center rounded text-muted-foreground hover:text-foreground transition"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Celular: a célula tem ~50px — o texto virava "16:…". Bolinhas
                    na cor de cada atendimento dizem quanto o dia está cheio;
                    tocar abre o dia. */}
                {dayAppts.length > 0 && (
                  <div className="sm:hidden flex flex-wrap gap-1 px-0.5" aria-label={`${dayAppts.length} agendamento${dayAppts.length === 1 ? "" : "s"}`}>
                    {dayAppts.slice(0, 6).map(a => (
                      <span key={a.id} className="h-1.5 w-1.5 rounded-full" style={{ background: a.color ?? getColor(pros, a.member_id) }} />
                    ))}
                    {dayAppts.length > 6 && <span className="text-[9px] leading-none text-muted-foreground">+{dayAppts.length - 6}</span>}
                  </div>
                )}
                <div className="hidden sm:block space-y-0.5">
                  {dayAppts.slice(0, MAX).map(a => {
                    const color = a.color ?? getColor(pros, a.member_id);
                    return (
                      <div
                        key={a.id}
                        className="w-full truncate text-left text-[11px] font-medium px-1.5 py-0.5 rounded-[3px] text-foreground pointer-events-none"
                        style={{ background: color + "1f", borderLeft: `2px solid ${color}` }}
                      >
                        {a.clients?.alert_summary && (
                          <Warning className="inline h-2.5 w-2.5 text-red-500 mr-0.5 -mt-0.5" />
                        )}
                        {fmtHM(a.starts_at)} {a.clients?.full_name ?? "Cliente"}
                      </div>
                    );
                  })}
                  {overflow > 0 && (
                    <p className="text-[11px] text-muted-foreground px-1.5 pointer-events-none">
                      +{overflow} mais
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Contas do aviso "De olho na agenda". Roda no navegador: usa a hora de quem vê. */
function montarSinais(base: BaseSinais): TodaySignals {
  const list = base.hoje;
  const now = Date.now();
  const cancelled = list.filter((a) => a.status === "cancelled").length;
  const lateClients: LateClient[] = list
    .filter((a) => (a.status === "pending" || a.status === "confirmed") && new Date(a.starts_at).getTime() < now)
    .map((a) => ({
      id: a.id,
      name: a.clients?.full_name ?? "Cliente",
      phone: a.clients?.phone ?? null,
      time: fmtHM(a.starts_at),
    }));

  // Conta horários livres distintos (mesmo slot pode aparecer p/ + de 1 profissional).
  const slots = new Set<string>();
  for (const livres of base.livres) for (const slot of livres) slots.add(slot);

  // Ticket médio por hora, só usado quando há amostra mínima (evita estimativa enganosa).
  const hourAvg = new Map<number, number>();
  for (const row of base.receita) {
    if (row.sample_count >= MIN_REVENUE_SAMPLES) hourAvg.set(row.hour_bucket, Number(row.avg_ticket));
  }

  // Estimativa: para cada profissional, soma o ticket médio dos horários livres
  // SEM sobreposição (o RPC de disponibilidade avança de 15 em 15 min, então slots
  // consecutivos se sobrepõem — sem essa deduplicação a estimativa ficaria inflada).
  let estimatedRevenue = 0;
  let hasEstimate = false;
  for (const livres of base.livres) {
    const proSlots = livres.slice().sort();
    let blockedUntil = -Infinity;
    for (const iso of proSlots) {
      const t = new Date(iso).getTime();
      if (t < blockedUntil) continue;
      blockedUntil = t + 30 * 60000;
      const avg = hourAvg.get(new Date(iso).getHours());
      if (avg !== undefined) { estimatedRevenue += avg; hasEstimate = true; }
    }
  }

  const homeRequests = base.domicilio.map((a) => ({
    id: a.id,
    name: a.clients?.full_name ?? "Cliente",
    time: fmtHM(a.starts_at),
    date: a.starts_at,
  }));

  const homeQuotes = base.orcamentos.map((a) => ({
    id: a.id,
    name: a.clients?.full_name ?? "Cliente",
    phone: a.clients?.phone ?? null,
    time: fmtHM(a.starts_at),
    date: a.starts_at,
  }));

  return {
    cancelled, lateClients, emptySlots: slots.size,
    homeRequests, homeQuotes,
    estimatedRevenue: hasEstimate ? estimatedRevenue : null,
  };
}

/** Mantém o valor anterior enquanto o conteúdo for igual. */
function useEstavel<T>(valor: T): T {
  const [atual, setAtual] = useState(valor);
  if (atual === valor || JSON.stringify(atual) === JSON.stringify(valor)) return atual;
  setAtual(valor);
  return valor;
}

const semInscricao = () => () => {};

// ── Main component ─────────────────────────────────────────────
const SEM_ATUALIZAR = "Não deu para atualizar a agenda. Os horários na tela podem estar desatualizados.";

export function AgendaManager({
  salonId, slug, pros: prosNovos, services: servicosNovos, clients: initialClients, discounts = {}, abertura = null,
  canManageSchedule = false, myMemberId, canDiscount = false, maxDiscountPercent = 0, podeReceber = false, pedeSinal = false,
  canManageAppointments = true, canViewAllAppointments = true, homeVisit, homeConfig,
}: {
  salonId: string; slug: string; pros: Pro[]; services: Service[]; clients: Client[];
  /** Horários e avisos de hoje, vindos com a página. Sem isso, a tela busca ao abrir. */
  abertura?: Abertura | null;
  discounts?: Record<string, number>;
  canManageSchedule?: boolean;
  /** appointments.manage — sem ela, a agenda vira só leitura. */
  canManageAppointments?: boolean;
  /** appointments.view_all — sem ela, o RLS já entrega só os próprios. */
  canViewAllAppointments?: boolean;
  myMemberId?: string;
  canDiscount?: boolean;
  maxDiscountPercent?: number;
  /** permissão de caixa: registra sinal */
  podeReceber?: boolean;
  /** o salão pede sinal para garantir a vaga */
  pedeSinal?: boolean;
  /** Tarifa e endereço do salão — só usados em agendamento de domicílio. */
  homeVisit?: HomeVisitConfig;
  /** Tarifa pra tela de criar agendamento. Desligada, a escolha nem aparece. */
  homeConfig?: HomeConfig;
}) {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [view, setView]             = useState<View>("dia");
  const [date, setDate]             = useState(() => toStr(new Date()));
  const [selectedPros, setSelected] = useState<string[]>([]);
  // Atualizar a página traz listas iguais em objetos novos; sem isto, tudo que
  // depende delas seria buscado de novo.
  const pros = useEstavel(prosNovos);
  const services = useEstavel(servicosNovos);

  // Cor de cada serviço, para colorir os eventos por serviço.
  const serviceColor = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of services) if (s.color) m[s.id] = s.color;
    return m;
  }, [services]);

  // Cor do evento = cor do 1º serviço do atendimento; sem cor de serviço, a da
  // profissional. Antes caía no cinza — e como quase nenhum salão colore os
  // serviços, a grade inteira ficava cinza e nada se distinguia.
  const apptColor = useCallback((a: Appt): string => {
    const sid = a.appointment_services?.find((x) => x.service_id && serviceColor[x.service_id])?.service_id;
    return (sid && serviceColor[sid]) || getColor(pros, a.member_id);
  }, [serviceColor, pros]);

  // Só serve se for o mesmo dia, no mesmo fuso, de quem está olhando.
  const [pronta] = useState(() =>
    abertura && abertura.dia === date && abertura.ini === limites([date]).ini ? abertura : null);
  const [appts, setAppts]           = useState<Appt[]>(() =>
    (pronta?.horarios.appts ?? []).map((a) => ({ ...a, color: apptColor(a) })));
  const [blocks, setBlocks]         = useState<Block[]>(() => pronta?.horarios.blocks ?? []);
  // Dias já buscados. `appts` e `blocks` guardam todos eles, e cada visão mostra
  // o seu pedaço: entre dia, semana e mês nada é apagado para buscar de novo.
  const [cobertos, setCobertos]     = useState<ReadonlySet<string>>(() => new Set(pronta ? [pronta.dia] : []));
  const [falhou, setFalhou]         = useState(false);
  const [blocking, setBlocking]     = useState(false);
  const [creating, setCreating]     = useState(false);
  const [createDate, setCreateDate] = useState(date);
  const [createPro, setCreatePro]   = useState<string | undefined>(undefined);
  const [createTime, setCreateTime] = useState<string | undefined>(undefined);
  const [createClientId, setCreateClientId] = useState<string | undefined>(undefined);
  const [detailAppt, setDetailAppt] = useState<Appt | null>(null);
  const [finalizing, setFinalizing] = useState<Appt | null>(null);
  const [rescheduling, setRescheduling] = useState<Appt | null>(null);
  const [swapping, setSwapping] = useState<Appt | null>(null);
  const [waitlist, setWaitlist]     = useState<WaitlistEntry[]>(() => pronta?.espera ?? []);
  const esperaRef = useRef<HTMLDivElement>(null);
  const [removingWaitlistId, setRemovingWaitlistId] = useState<string | null>(null);
  // Falhas de gravação. A tela é otimista em tudo (status, bloqueio, espera):
  // sem isto, o desfazer acontecia sozinho e ninguém entendia por quê.
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [convertingWaitlistId, setConvertingWaitlistId] = useState<string | null>(null);
  const [addingWaitlist, setAddingWaitlist] = useState<WaitlistPrefill | null>(null);

  /** Abre o modal de criação, opcionalmente já com profissional, horário e cliente. */
  const openCreate = useCallback((d: string, pro?: string, time?: string, clientId?: string) => {
    // Trava num lugar só: criar tem várias portas (botão, clique no horário
    // vazio, lista de espera, link com ?cliente=) e esquecer uma delas
    // devolveria o formulário pra quem não pode salvar.
    if (!canManageAppointments) return;
    setCreateDate(d);
    setCreatePro(pro);
    setCreateTime(time);
    setCreateClientId(clientId);
    setCreating(true);
  }, [canManageAppointments]);

  const openedFromUrl = useRef(false);
  useEffect(() => {
    if (openedFromUrl.current) return;
    if (searchParams.get("novo") === "1") {
      openedFromUrl.current = true;
      openCreate(toStr(new Date()), undefined, undefined, searchParams.get("cliente") ?? undefined);
      router.replace(pathname, { scroll: false });
    }
  }, [searchParams, router, pathname, openCreate]);

  const activePros = useMemo(
    () => (selectedPros.length === 0 ? [] : pros.filter(p => selectedPros.includes(p.id))),
    [pros, selectedPros],
  );

  const dias = useMemo(() => diasDaVisao(view, date), [view, date]);
  const pronto = dias.every((d) => cobertos.has(d));
  // Dias ainda não buscados: a tela segue com o que mostrava até chegarem.
  const [ultimo, setUltimo] = useState<{ view: Visao; date: string } | null>(null);
  if (pronto && (ultimo?.view !== view || ultimo.date !== date)) setUltimo({ view, date });
  const naTela = pronto || !ultimo ? { view, date } : ultimo;
  const loading = !pronto && !falhou;

  // Dia selecionado na visão semanal do celular (faixa de dias + lista). Fica
  // separado de `date` (âncora da semana) pra tocar num dia não refazer a busca
  // da semana inteira. Guardamos só a escolha explícita; o dia efetivo é
  // derivado — se a escolha não pertence à semana exibida (troca de semana),
  // recai em "hoje" (se estiver na semana) ou no 1º dia. Derivar evita
  // efeito/refetch e não dispara o lint de setState em efeito.
  const weekDays = useMemo(() => getWeekDays(naTela.date), [naTela.date]);
  const [weekDayPick, setWeekDayPick] = useState<string | null>(null);
  const weekDay = weekDayPick && weekDays.includes(weekDayPick)
    ? weekDayPick
    : weekDays.includes(toStr(new Date())) ? toStr(new Date()) : weekDays[0];

  // Sou um profissional com coluna na agenda? (posso bloquear meu próprio horário)
  const iAmPro = !!myMemberId && pros.some(p => p.id === myMemberId);
  const canBlock = canManageSchedule || iAmPro;

  const cobertosRef = useRef(cobertos);
  useEffect(() => { cobertosRef.current = cobertos; }, [cobertos]);

  const buscar = useCallback(async (quais: string[]) => {
    const { ini, fim } = limites(quais);
    const r = await buscarHorarios(supabase, salonId, ini, fim);
    return r && { ...r, appts: r.appts.map((a) => ({ ...a, color: apptColor(a) })) };
  }, [supabase, salonId, apptColor]);

  // Só a última busca vale: com atualização ao vivo e troca de dia, a resposta
  // de um dia anterior podia chegar depois e tomar a tela.
  const pedidoRef = useRef(0);
  /** Confere os dias da visão. `silencioso`: ninguém pediu, então falha não vira aviso. */
  const load = useCallback(async (silencioso = false) => {
    const pedido = ++pedidoRef.current;
    if (!silencioso) setFalhou(false);
    const r = await buscar(dias);
    if (pedido !== pedidoRef.current) return;
    if (!r) {
      // Dias que já estão na tela ficam; dias nunca vistos avisam, não mostram vazio.
      if (!dias.every((d) => cobertosRef.current.has(d))) setFalhou(true);
      else if (!silencioso) setErroAcao(SEM_ATUALIZAR);
      return;
    }
    setFalhou(false);
    setErroAcao((e) => (e === SEM_ATUALIZAR ? null : e));
    setAppts((l) => juntarHorarios(l, r.appts, dias));
    setBlocks((l) => juntarBloqueios(l, r.blocks, dias));
    setCobertos((c) => new Set([...c, ...dias]));
  }, [buscar, dias]);

  // Já abriu com horários: confere por trás, sem alarde se falhar.
  const primeira = useRef(!!pronta);
  useEffect(() => { load(primeira.current); primeira.current = false; }, [load]);

  // Com a visão pronta, busca por trás o mês inteiro: dia, semana e mês da
  // mesma data passam a abrir na hora.
  const mes = date.slice(0, 7);
  useEffect(() => {
    if (!pronto) return;
    const doMes = diasDaVisao("mes", mes + "-01");
    if (doMes.every((d) => cobertosRef.current.has(d))) return;
    let vale = true;
    const espera = window.setTimeout(async () => {
      const r = await buscar(doMes);
      if (!vale || !r) return;
      const faltavam = doMes.filter((d) => !cobertosRef.current.has(d));
      setAppts((l) => acrescentar(l, horariosDos(r.appts, faltavam)));
      setBlocks((l) => acrescentar(l, r.blocks));
      setCobertos((c) => new Set([...c, ...doMes]));
    }, 300);
    return () => { vale = false; window.clearTimeout(espera); };
  }, [pronto, mes, buscar]);

  const loadWaitlist = useCallback(async () => {
    const r = await buscarEspera(supabase, salonId, toStr(new Date()));
    if (r) setWaitlist(r);
  }, [supabase, salonId]);

  async function removeWaitlistEntry(id: string) {
    if (!window.confirm("Remover essa pessoa da lista de espera?")) return;
    setRemovingWaitlistId(id);
    setErroAcao(null);
    const { error } = await supabase.from("appointment_waitlist").delete().eq("id", id);
    setRemovingWaitlistId(null);
    if (error) {
      setErroAcao("Não deu para remover da lista de espera. Tente de novo.");
      return;
    }
    loadWaitlist();
  }

  function convertWaitlistEntry(w: WaitlistEntry) {
    setConvertingWaitlistId(w.id);
    openCreate(w.preferred_date, w.member_id ?? undefined, undefined, w.client_id);
  }

  // Sinais de "hoje" — independentes da view/data navegada (banner sempre
  // reflete o dia atual, mesmo se o usuário estiver olhando outro mês).
  const [todaySignals, setTodaySignals] = useState<TodaySignals | null>(() => pronta && montarSinais(pronta.sinais));
  const loadTodaySignals = useCallback(async () => {
    const hoje = toStr(new Date());
    const { ini, fim } = limites([hoje]);
    const base = await buscarBaseSinais(supabase, salonId, pros.map((p) => p.id), hoje, ini, fim);
    // Não veio: fica o aviso anterior.
    if (base) setTodaySignals(montarSinais(base));
  }, [supabase, salonId, pros]);

  // Na abertura, aviso, espera e agenda entram juntos: chegando depois, o aviso
  // empurrava a agenda bem na hora do toque. Se ele demorar, a agenda não espera.
  const [abriu, setAbriu] = useState(!!pronta);
  // No HTML do servidor a hora sairia no fuso dele: a grade só entra no navegador.
  const noNavegador = useSyncExternalStore(semInscricao, () => true, () => false);
  const extrasRef = useRef<Promise<unknown> | null>(null);
  useEffect(() => {
    extrasRef.current = Promise.allSettled([loadTodaySignals(), loadWaitlist()]);
  }, [loadTodaySignals, loadWaitlist]);
  useEffect(() => {
    if (abriu || loading) return;
    let vale = true;
    const abrir = () => { if (vale) setAbriu(true); };
    const limite = window.setTimeout(abrir, 1200);
    extrasRef.current?.then(abrir);
    return () => { vale = false; window.clearTimeout(limite); };
  }, [abriu, loading]);

  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);
  const loadTodaySignalsRef = useRef(loadTodaySignals);
  useEffect(() => { loadTodaySignalsRef.current = loadTodaySignals; }, [loadTodaySignals]);
  const blocksRef = useRef(blocks);
  useEffect(() => { blocksRef.current = blocks; }, [blocks]);
  useEffect(() => {
    // Um agendamento só gera várias mudanças seguidas; espera assentar e busca
    // uma vez.
    let espera: number | undefined;
    const atualizar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        loadRef.current(true);
        loadTodaySignalsRef.current();
      }, 400);
    };
    let jaConectou = false;
    const channel = supabase
      .channel(`agenda:${salonId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "appointments", filter: `salon_id=eq.${salonId}` },
        atualizar,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "schedule_blocks", filter: `salon_id=eq.${salonId}` },
        atualizar,
      )
      .on(
        // Linha apagada chega só com o id, então o filtro por salão não pega.
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "schedule_blocks" },
        (m) => { if (blocksRef.current.some((b) => b.id === m.old.id)) atualizar(); },
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // Reconectou: o que mudou enquanto estava fora não é reenviado.
        if (jaConectou) atualizar();
        jaConectou = true;
      });
    // Celular bloqueado suspende a conexão: ao voltar, confere.
    let saiuEm = 0;
    const aoVoltar = () => {
      if (document.visibilityState === "hidden") saiuEm = Date.now();
      else if (saiuEm && Date.now() - saiuEm > 15_000) atualizar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearTimeout(espera);
      document.removeEventListener("visibilitychange", aoVoltar);
      supabase.removeChannel(channel);
    };
  }, [supabase, salonId]);

  const [versaoSinal, setVersaoSinal] = useState(0);
  async function onStatusChange(a: Appt, status: Status) {
    if (status === "completed") {
      setDetailAppt(null);
      setFinalizing(a);
      return;
    }
    const prev = a.status;
    setErroAcao(null);
    // Optimistic update
    setAppts(list => list.map(x => x.id === a.id ? { ...x, status } : x));
    if (detailAppt?.id === a.id) setDetailAppt(d => d ? { ...d, status } : d);
    const { error } = await supabase.from("appointments").update({ status }).eq("id", a.id);
    if (error) {
      setAppts(list => list.map(x => x.id === a.id ? { ...x, status: prev } : x));
      if (detailAppt?.id === a.id) setDetailAppt(d => d ? { ...d, status: prev } : d);
      // O card voltava ao estado anterior sem explicação — parecia que o
      // clique não tinha pegado, e a pessoa clicava de novo.
      setErroAcao(
        `Não deu para mudar o status de ${a.clients?.full_name ?? "cliente"}. Verifique a conexão e tente de novo.`,
      );
      return;
    }
    setVersaoSinal((v) => v + 1);
  }

  async function deleteBlock(b: Block) {
    if (!confirm("Remover este bloqueio? O horário volta a ficar disponível.")) return;
    const prev = blocks;
    setErroAcao(null);
    setBlocks(list => list.filter(x => x.id !== b.id));
    const { error } = await supabase.from("schedule_blocks").delete().eq("id", b.id);
    if (error) {
      setBlocks(prev);
      setErroAcao("Não deu para remover o bloqueio. Tente de novo.");
    }
  }

  function navigate(n: number) {
    if (view === "dia")    setDate(d => addDays(d, n));
    if (view === "semana") setDate(d => addDays(d, n * 7));
    if (view === "mes") {
      setDate(d => {
        const dt = parse(d); dt.setMonth(dt.getMonth() + n); return toStr(dt);
      });
    }
  }

  function togglePro(id: string) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  const title = useMemo(() => {
    const d = parse(date);
    if (view === "dia") {
      return `${DAY_LONG[d.getDay()]}, ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]} de ${d.getFullYear()}`;
    }
    if (view === "semana") {
      const days = getWeekDays(date);
      const s = parse(days[0]), e = parse(days[6]);
      return s.getMonth() === e.getMonth()
        ? `${s.getDate()}–${e.getDate()} de ${MONTH_NAMES[s.getMonth()]} ${s.getFullYear()}`
        : `${s.getDate()} ${MONTH_NAMES[s.getMonth()].slice(0,3)} – ${e.getDate()} ${MONTH_NAMES[e.getMonth()].slice(0,3)} ${e.getFullYear()}`;
    }
    return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }, [view, date]);

  const diasNaTela = useMemo(() => diasDaVisao(naTela.view, naTela.date), [naTela.view, naTela.date]);
  const apptsNaTela = useMemo(() => horariosDos(appts, diasNaTela), [appts, diasNaTela]);
  const blocksNaTela = useMemo(() => bloqueiosDos(blocks, diasNaTela), [blocks, diasNaTela]);

  const detailColor = detailAppt ? (detailAppt.color ?? getColor(pros, detailAppt.member_id)) : "#6366f1";

  return (
    <div className="flex flex-col gap-3 sm:h-full zl-fade isolate">
      {/* ── Header ─────────────────────────────────────────────────────
          No celular tudo isto empilhava: título, seletor de visão, navegação
          de data, Modo TV, Bloquear e Novo agendamento — seis faixas antes de
          aparecer um horário sequer. Agora são duas, as ações secundárias
          viram ícone e a principal desce pro botão flutuante, que fica no
          alcance do polegar em vez de comer altura do topo. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold">Agenda</h1>
          <p className="text-sm text-muted-foreground">{title}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Modo TV abre uma tela pra espelhar em monitor: no celular não
              tem uso, e ocupava uma faixa inteira. */}
          <a
            href={`/tv/${slug}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Abre uma tela de próximos atendimentos, pra espelhar num monitor"
            className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-[var(--radius)] border border-border hover:bg-muted transition"
          >
            <Monitor aria-hidden className="h-4 w-4" /> Modo TV
          </a>

          {canBlock && (
            <>
              <button
                onClick={() => setBlocking(true)}
                // Cadeado sozinho não dizia o que faz; com o nome cabe no
                // cabeçalho e ninguém precisa adivinhar.
                className="lg:hidden inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium transition active:bg-muted"
              >
                <Lock aria-hidden className="h-4 w-4" /> Bloquear
              </button>
              <Button variant="outline" className="hidden lg:inline-flex" onClick={() => setBlocking(true)}>
                <Lock aria-hidden className="h-4 w-4" /> Bloquear
              </Button>
            </>
          )}

          {canManageAppointments && (
            <>
              <button
                onClick={() => setAddingWaitlist({ date })}
                className="lg:hidden inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium transition active:bg-muted"
              >
                <Clock aria-hidden className="h-4 w-4" /> Espera
              </button>
              <Button variant="outline" className="hidden lg:inline-flex" onClick={() => setAddingWaitlist({ date })}>
                <Clock aria-hidden className="h-4 w-4" /> Lista de espera
              </Button>
            </>
          )}

          {canManageAppointments && (
            <Button className="hidden lg:inline-flex" onClick={() => openCreate(date)}>
              <Plus aria-hidden className="h-4 w-4" /> Novo agendamento
            </Button>
          )}
        </div>
      </div>

      {/* Visão + navegação de data numa linha só. No celular o seletor ocupa
          a largura livre e "Hoje" só aparece quando há pra onde voltar —
          botão que não faz nada é ruído. */}
      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="Modo de visualização"
          className="flex flex-1 lg:flex-none rounded-[var(--radius)] border border-border overflow-hidden text-sm"
        >
          {(["dia","semana","mes"] as View[]).map(v => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={v === view}
              className={cn(
                "flex-1 lg:flex-none px-3 py-1.5 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]",
                v === view
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground/70 hover:bg-muted",
              )}
            >
              {v === "dia" ? "Dia" : v === "semana" ? "Semana" : "Mês"}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label={view === "mes" ? "Mês anterior" : view === "semana" ? "Semana anterior" : "Dia anterior"}
            className="h-9 w-9 flex items-center justify-center rounded-[var(--radius)] border border-border transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <CaretLeft aria-hidden className="h-4 w-4" />
          </button>
          {date !== toStr(new Date()) && (
            <button
              type="button"
              onClick={() => setDate(toStr(new Date()))}
              className="h-9 px-3 text-sm font-medium rounded-[var(--radius)] border border-border transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              Hoje
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate(1)}
            aria-label={view === "mes" ? "Próximo mês" : view === "semana" ? "Próxima semana" : "Próximo dia"}
            className="h-9 w-9 flex items-center justify-center rounded-[var(--radius)] border border-border transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <CaretRight aria-hidden className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Gravação que não colou. Fica antes da agenda porque é onde o olho
          volta depois de clicar num card. */}
      {erroAcao && (
        <div role="alert" className="flex items-start gap-2 rounded-[var(--radius)] border border-red-300/60 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700">
          <Warning aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{erroAcao}</span>
          <button
            type="button" onClick={() => setErroAcao(null)} aria-label="Dispensar aviso"
            className="shrink-0 rounded p-0.5 hover:bg-red-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sem appointments.view_all o RLS já entrega só os próprios horários.
          A tela ficava parecendo vazia sem explicar por quê — a pessoa
          concluía que os agendamentos tinham sumido. */}
      {!canViewAllAppointments && (
        <p className="flex items-center gap-2 rounded-[var(--radius)] border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
          <Eye aria-hidden className="h-4 w-4 shrink-0" />
          Você está vendo apenas os seus atendimentos. Para ver a agenda toda,
          peça a permissão &quot;Ver todos os agendamentos&quot;.
        </p>
      )}

      {!abriu || !noNavegador ? <EsqueletoAgenda /> : (<>
      {/* ── Sinais de hoje (cancelamento, atraso, vazios) ─── */}
      <AgendaSignalsBanner
        signals={todaySignals}
        slug={slug}
        waiting={waitlist.length}
        onShowWaitlist={
          waitlist.length > 0
            ? () => esperaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
            : undefined
        }
      />

      {/* ── Lista de espera ─────────────────────────────── */}
      {waitlist.length > 0 && (
        <Card ref={esperaRef} className="p-4 space-y-3 border-amber-300/60 bg-amber-500/5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold flex items-center gap-1.5 text-amber-700">
              <Clock aria-hidden className="h-4 w-4" />
              {waitlist.length === 1 ? "1 pessoa esperando vaga" : `${waitlist.length} pessoas esperando vaga`}
            </p>
            {canManageAppointments && (
              <button
                type="button"
                onClick={() => setAddingWaitlist({ date })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
              >
                <Plus aria-hidden className="h-3.5 w-3.5" /> Adicionar
              </button>
            )}
          </div>
          <div className="space-y-2">
            {waitlist.map((w) => {
              const proName = w.member_id ? pros.find((p) => p.id === w.member_id)?.name : null;
              const svcNames = w.service_ids
                .map((id) => services.find((s) => s.id === id)?.name)
                .filter(Boolean)
                .join(", ");
              return (
                <div key={w.id} className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border bg-card p-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{w.clients?.full_name ?? "Cliente"}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {/* Agora que a lista passa de um dia, o dia PRECISA
                          aparecer — sem ele não dá pra saber pra quando a
                          pessoa está esperando. */}
                      {rotuloDia(w.preferred_date)}
                      {" · "}
                      {proName ?? "Qualquer profissional"}{svcNames ? ` · ${svcNames}` : ""}
                      {w.clients?.phone ? ` · ${w.clients.phone}` : ""}
                    </p>
                    {w.notes && <p className="text-xs text-muted-foreground italic truncate">“{w.notes}”</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" onClick={() => convertWaitlistEntry(w)}>Agendar</Button>
                    <button
                      onClick={() => removeWaitlistEntry(w.id)}
                      disabled={removingWaitlistId === w.id}
                      aria-label="Remover da lista de espera"
                      className="grid place-items-center h-8 w-8 rounded-full text-muted-foreground transition hover:text-red-600 hover:bg-red-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-50"
                    >
                      <X aria-hidden className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ── Professional filter ─────────────────────────── */}
      {pros.length > 1 && (
        <div role="group" aria-label="Filtrar por profissional" className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
          <span className="text-xs text-muted-foreground shrink-0">Profissional:</span>
          <button
            type="button"
            onClick={() => setSelected([])}
            aria-pressed={selectedPros.length === 0}
            className={cn(
              "text-xs px-2.5 py-1 max-lg:min-h-9 max-lg:px-3 rounded-full border font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
              "shrink-0",
              selectedPros.length === 0
                ? "bg-foreground text-background border-foreground"
                : "border-border hover:border-foreground/30 text-foreground",
            )}
          >
            Todas
          </button>
          {pros.map(p => {
            const color  = getColor(pros, p.id);
            const active = selectedPros.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => togglePro(p.id)}
                // A cor da pastilha é a da profissional — só ela não diz se o
                // filtro está ligado, e algumas paletas quase não mudam o fundo.
                aria-pressed={active}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 text-xs pl-1 pr-2.5 py-0.5 max-lg:min-h-9 max-lg:pl-1.5 max-lg:pr-3 rounded-full border font-medium text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                  active ? "" : "border-border hover:border-foreground/30",
                )}
                style={active ? { background: color + "22", borderColor: color } : {}}
              >
                <ProAvatar pro={p} size={18} />
                {p.name}
              </button>
            );
          })}
        </div>
      )}

      {/* ── Calendar body ────────────────────────────────── */}
      {/* Só escurece se a espera passar de um instante: aviso curto demais pisca. */}
      <div
        aria-busy={loading}
        className={cn(
          "flex-1 min-h-0 transition-opacity",
          loading ? "pointer-events-none opacity-50 delay-300 duration-200" : "duration-100",
        )}
      >
        {loading && !ultimo ? (
          <div role="status" className="flex h-full items-center justify-center">
            <CircleNotch aria-hidden className="h-6 w-6 animate-spin text-muted-foreground" />
            <span className="sr-only">Carregando a agenda…</span>
          </div>
        ) : falhou && !pronto ? (
          <Card role="alert" className="mx-auto mt-6 max-w-md p-8 text-center">
            <Warning aria-hidden className="mx-auto h-7 w-7 text-amber-600" />
            <p className="mt-3 font-semibold">Não conseguimos carregar a agenda</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Os agendamentos continuam salvos. Verifique a internet e tente de novo.
            </p>
            <Button className="mx-auto mt-4" onClick={() => { load(); loadTodaySignals(); loadWaitlist(); }}>
              Tentar de novo
            </Button>
          </Card>
        ) : naTela.view === "mes" ? (
          <MonthView
            date={naTela.date} appts={apptsNaTela} pros={pros} activePros={activePros}
            onDayClick={d => { setDate(d); setView("dia"); }}
            onNewAppt={d => openCreate(d)} canCreate={canManageAppointments}
          />
        ) : naTela.view === "semana" ? (
          <>
            {/* Mobile: faixa de dias + lista cronológica do dia escolhido */}
            <div className="sm:hidden h-full flex flex-col gap-3">
              <WeekStrip
                days={weekDays} selected={weekDay} appts={apptsNaTela} activePros={activePros}
                onSelect={setWeekDayPick}
              />
              <div className="flex-1 min-h-0">
                <AgendaList
                  pedeSinal={pedeSinal}
                  date={weekDay} appts={apptsNaTela} blocks={blocksNaTela} pros={pros} activePros={activePros}
                  canManageSchedule={canManageSchedule} canCreate={canManageAppointments} myMemberId={myMemberId}
                  onApptClick={a => setDetailAppt(a)}
                  onNewAppt={d => openCreate(d)}
                  onDeleteBlock={deleteBlock}
                />
              </div>
            </div>
            {/* Desktop: grade da semana */}
            <div className="hidden sm:block h-full">
              <WeekView
                pedeSinal={pedeSinal}
                date={naTela.date} appts={apptsNaTela} blocks={blocksNaTela} pros={pros} activePros={activePros}
                canManageSchedule={canManageSchedule} canCreate={canManageAppointments} myMemberId={myMemberId}
                onApptClick={a => setDetailAppt(a)}
                onDayClick={d => { setDate(d); setView("dia"); }}
                onSlotClick={(d, time) => openCreate(d, undefined, time)}
                onDeleteBlock={deleteBlock}
              />
            </div>
          </>
        ) : (
          <>
            {/* Mobile: lista cronológica · Desktop: grade por profissional */}
            <div className="sm:hidden h-full">
              <AgendaList
                pedeSinal={pedeSinal}
                date={naTela.date} appts={apptsNaTela} blocks={blocksNaTela} pros={pros} activePros={activePros}
                canManageSchedule={canManageSchedule} canCreate={canManageAppointments} myMemberId={myMemberId}
                onApptClick={a => setDetailAppt(a)}
                onNewAppt={d => openCreate(d)}
                onDeleteBlock={deleteBlock}
              />
            </div>
            <div className="hidden sm:block h-full">
              <DayView
                pedeSinal={pedeSinal}
                date={naTela.date} appts={apptsNaTela} blocks={blocksNaTela} pros={pros} activePros={activePros}
                canManageSchedule={canManageSchedule} canCreate={canManageAppointments} myMemberId={myMemberId}
                onApptClick={a => setDetailAppt(a)}
                onSlotClick={(d, proId, time) => openCreate(d, proId, time)}
                onDeleteBlock={deleteBlock}
              />
            </div>
          </>
        )}
      </div>

      </>)}

      {/* ── Appointment detail modal ──────────────────────── */}
      <AnimatePresence>
        {detailAppt && (
          <ApptDetailModal
            key="detail"
            appt={detailAppt}
            color={detailColor}
            salonId={salonId}
            slug={slug}
            onClose={() => setDetailAppt(null)}
            onStatusChange={s => onStatusChange(detailAppt, s)}
            onFinalize={() => { setDetailAppt(null); setFinalizing(detailAppt); }}
            onReschedule={
              canManageAppointments || detailAppt.member_id === myMemberId
                ? () => { setDetailAppt(null); setRescheduling(detailAppt); }
                : undefined
            }
            onSwap={
              detailAppt.service_mode !== "home" && (canManageAppointments || detailAppt.member_id === myMemberId)
                ? () => { setDetailAppt(null); setSwapping(detailAppt); }
                : undefined
            }
            homeVisit={homeVisit}
            canManage={canManageAppointments}
            podeReceber={podeReceber}
            versaoSinal={versaoSinal}
            onSinalMudou={() => load(true)}
            onTravelSaved={({ km, taxa, minutos, aguardando }) => {
              // A taxa entra no total: sem atualizar aqui, a ficha mostraria o
              // valor antigo até recarregar a página.
              //
              // `aguardando` decide o status: enviar o valor não confirma mais
              // nada — quem confirma é a cliente, respondendo SIM. Só quando
              // não houve como perguntar (sem WhatsApp conectado) o
              // agendamento passa a confirmado na hora, como antes.
              const patch = (a: Appt): Appt => ({
                ...a,
                travel_km: km,
                travel_fee: taxa,
                travel_minutes: minutos,
                total_price: Number(a.total_price) - Number(a.travel_fee ?? 0) + taxa,
                home_quote_at: aguardando ? new Date().toISOString() : a.home_quote_at,
                status: !aguardando && a.status === "pending" ? "confirmed" : a.status,
              });
              setAppts(list => list.map(x => (x.id === detailAppt.id ? patch(x) : x)));
              setDetailAppt(d => (d ? patch(d) : d));
              // Os bloqueios de ida e volta nascem no banco; sem recarregar,
              // a grade não os mostraria até a próxima visita à página.
              load();
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Create modal ──────────────────────────────────── */}
      <AnimatePresence>
        {creating && (
          <CreateAppointment
            key="create"
            salonId={salonId} pros={pros} services={services} clients={initialClients}
            discounts={discounts}
            homeConfig={homeConfig}
            date={createDate}
            initialPro={createPro}
            initialTime={createTime}
            initialClient={createClientId}
            onClose={() => { setCreating(false); setConvertingWaitlistId(null); }}
            onWaitlist={convertingWaitlistId ? undefined : (p) => { setCreating(false); setAddingWaitlist(p); }}
            onCreated={() => {
              setCreating(false);
              load();
              if (convertingWaitlistId) {
                const id = convertingWaitlistId;
                setConvertingWaitlistId(null);
                supabase.from("appointment_waitlist").update({ status: "converted" }).eq("id", id).then(() => loadWaitlist());
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Pôr na lista de espera ─────────────────────────── */}
      <AnimatePresence>
        {addingWaitlist && (
          <WaitlistModal
            key="waitlist"
            salonId={salonId} pros={pros} services={services} clients={initialClients}
            prefill={addingWaitlist}
            onClose={() => setAddingWaitlist(null)}
            onCreated={() => { setAddingWaitlist(null); loadWaitlist(); }}
          />
        )}
      </AnimatePresence>

      {/* ── Bloquear horário ──────────────────────────────── */}
      <AnimatePresence>
        {blocking && (
          <BlockModal
            key="block"
            salonId={salonId}
            pros={pros}
            date={date}
            selfOnly={!canManageSchedule}
            myMemberId={myMemberId}
            onClose={() => setBlocking(false)}
            onCreated={() => { setBlocking(false); load(); }}
          />
        )}
      </AnimatePresence>

      {/* ── Remarcar ──────────────────────────────────────── */}
      <AnimatePresence>
        {rescheduling && (
          <RescheduleAppointment
            key="remarcar"
            appt={rescheduling}
            salonId={salonId}
            pros={pros}
            canChangePro={canManageAppointments}
            onClose={() => { const a = rescheduling; setRescheduling(null); setDetailAppt(a); }}
            onDone={(r) => {
              const id = rescheduling.id;
              setAppts(list => list.map(x => x.id === id
                ? { ...x, starts_at: r.starts_at, ends_at: r.ends_at, member_id: r.member_id, status: r.status as Status }
                : x));
              setRescheduling(null);
              // Profissional nova, bloqueios de deslocamento que andaram junto:
              // a grade relê do banco.
              load();
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Trocar com outro cliente ──────────────────────── */}
      <AnimatePresence>
        {swapping && (
          <SwapAppointment
            key="trocar"
            appt={swapping}
            salonId={salonId}
            pros={pros}
            canChangePro={canManageAppointments}
            onClose={() => { const a = swapping; setSwapping(null); setDetailAppt(a); }}
            onDone={() => { setSwapping(null); load(); }}
          />
        )}
      </AnimatePresence>

      {/* ── Finalizar atendimento ─────────────────────────── */}
      <AnimatePresence>
        {finalizing && (
          <FinalizeModal
            key="finalize"
            appt={finalizing}
            services={services}
            canDiscount={canDiscount}
            maxDiscountPercent={maxDiscountPercent}
            onClose={() => setFinalizing(null)}
            onDone={() => { setFinalizing(null); load(); }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}

// ── Finalizar atendimento ──────────────────────────────────────
function FinalizeModal({
  appt, services, canDiscount, maxDiscountPercent, onClose, onDone,
}: {
  appt: Appt; services: Service[]; canDiscount: boolean; maxDiscountPercent: number;
  onClose: () => void; onDone: () => void;
}) {
  const supabase = createClient();
  const [warn, setWarn]     = useState<string[] | null>(null);
  const [semCaixa, setSemCaixa] = useState(false);
  const [items, setItems]   = useState<ApptService[] | null>(null);
  // Serviço extra pedido em cima da hora (ex.: "veio pro corte, pediu barba
  // também") — fica só no estado local; vira linha em appointment_services só
  // ao confirmar, junto com o resto do fechamento.
  const [extra, setExtra]           = useState<{ service: Service; qty: number }[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [svcQuery, setSvcQuery]     = useState("");
  const [payModalOpen, setPayModalOpen] = useState(false);
  // Vales de conquista da cliente (recompensas).
  const [vales, setVales] = useState<ValeConquista[]>([]);
  const { conta, contaFalhou, recarregarConta } = useConta(supabase, appt.id, extra.flatMap((i) => Array<string>(i.qty).fill(i.service.id)));

  useEffect(() => {
    let vivo = true;
    valesDoAtendimento(supabase, appt.id).then((v) => { if (vivo) setVales(v); });
    return () => { vivo = false; };
  }, [appt.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    supabase
      .from("appointment_services")
      .select("id, name, price, duration_min")
      .eq("appointment_id", appt.id)
      .then(({ data }) => setItems((data as ApptService[]) ?? []));
  }, [appt.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const extraTotal = extra.reduce((s, i) => s + Number(i.service.price) * i.qty, 0);
  const total = Number(appt.total_price) + extraTotal;
  const coberto = Number(conta?.cobertura?.covered ?? 0);

  function addExtra(s: Service) {
    setExtra(prev => {
      const idx = prev.findIndex(i => i.service.id === s.id);
      if (idx !== -1) return prev.map((i, j) => j === idx ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { service: s, qty: 1 }];
    });
    setPickerOpen(false); setSvcQuery("");
  }

  // Mesma função usada pelo Caixa — mesmo comportamento (desconto, split,
  // registro no caixa), pra fechar pela Agenda não divergir do Caixa.
  async function confirmPayment(
    pay: string,
    discount: number,
    splits?: { method: string; amount: number }[],
    rewardId?: string | null,
    uso?: { saldo: number; troco: number },
    pagoPeloPlano?: number,
  ) {
    for (const item of extra) {
      for (let i = 0; i < item.qty; i++) {
        await addAppointmentServiceRpc(supabase, appt.id, item.service.id);
      }
    }
    let data: ResultadoCobranca | null;
    try {
      data = await chargeAppointmentRpc(supabase, appt.id, pay, discount, splits, rewardId, uso, pagoPeloPlano);
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? "";
      if (msg.includes("already_finalized")) {
        throw new Error("Esse atendimento já foi cobrado. Se precisar refazer, estorne no Caixa primeiro.");
      }
      throw e;
    }
    const warnings = data?.stock_warnings ?? [];
    const foraDoCaixa = receitaNaoEntrouNoCaixa(data);
    if (warnings.length > 0 || foraDoCaixa) {
      setPayModalOpen(false);
      setWarn(warnings.length > 0 ? warnings : null);
      setSemCaixa(foraDoCaixa);
      return;
    }
    onDone();
  }

  const filteredServices = svcQuery.trim()
    ? services.filter(s => s.name.toLowerCase().includes(svcQuery.toLowerCase()))
    : services;
  const itemNames = [...(items ?? []).map(i => i.name), ...extra.map(i => `${i.service.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`)];

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:overflow-y-auto lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-display text-lg font-bold">Finalizar atendimento</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm text-muted-foreground">
          {appt.clients?.full_name ?? "Cliente"} · {fmtHM(appt.starts_at)}
        </p>

        {warn || semCaixa ? (
          <div className="mt-4 space-y-4">
            {semCaixa && (
              <div role="alert" className="rounded-[var(--radius)] bg-amber-500/12 text-amber-700 p-3 text-sm flex gap-2">
                <Warning className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  Atendimento concluído, mas o <b>caixa está fechado</b> — o valor
                  não entrou no faturamento do dia. Abra o caixa e lance o
                  recebimento pelo Financeiro.
                </div>
              </div>
            )}
            {warn && (
              <div className="rounded-[var(--radius)] bg-amber-500/12 text-amber-700 p-3 text-sm flex gap-2">
                <Warning className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  Atendimento finalizado. O estoque ficou negativo de:{" "}
                  <b>{warn.join(", ")}</b>. Reponha quando puder.
                </div>
              </div>
            )}
            <Button className="w-full" onClick={onDone}>Entendi</Button>
          </div>
        ) : (
          <>
            {/* Itens do atendimento + serviço extra */}
            <div className="mt-4 rounded-[var(--radius)] border border-border divide-y divide-border overflow-hidden">
              {(items ?? []).map(it => (
                <div key={it.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="truncate">{it.name}</span>
                  <span className="font-medium tabular-nums shrink-0 ml-2">{formatBRL(Number(it.price))}</span>
                </div>
              ))}
              {/* A taxa está dentro de total_price (o caixa precisa cobrar
                  certo), mas não é appointment_service — sem esta linha a soma
                  dos itens visíveis não bate com o Total e parece defeito.
                  Aparece separada também porque não entra em comissão. */}
              {Number(appt.travel_fee ?? 0) > 0 && (
                <div className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="flex items-center gap-1.5 truncate">
                    <House className="h-3.5 w-3.5 text-primary shrink-0" />
                    Deslocamento
                    {appt.travel_km != null && (
                      <span className="text-xs text-muted-foreground">
                        ({Number(appt.travel_km).toLocaleString("pt-BR")} km)
                      </span>
                    )}
                  </span>
                  <span className="font-medium tabular-nums shrink-0 ml-2">
                    {formatBRL(Number(appt.travel_fee))}
                  </span>
                </div>
              )}
              {extra.map(item => (
                <div key={item.service.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="text-sm flex-1 min-w-0 truncate">{item.service.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => item.qty > 1 && setExtra(p => p.map(i => i.service.id === item.service.id ? { ...i, qty: i.qty - 1 } : i))}
                      disabled={item.qty <= 1}
                      className="h-5 w-5 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="text-xs font-medium w-4 text-center tabular-nums">{item.qty}</span>
                    <button
                      onClick={() => setExtra(p => p.map(i => i.service.id === item.service.id ? { ...i, qty: i.qty + 1 } : i))}
                      className="h-5 w-5 grid place-items-center rounded border border-border hover:bg-muted transition"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="text-sm font-medium tabular-nums w-14 text-right shrink-0">
                    {formatBRL(Number(item.service.price) * item.qty)}
                  </span>
                  <button onClick={() => setExtra(p => p.filter(i => i.service.id !== item.service.id))}
                    className="h-5 w-5 grid place-items-center text-muted-foreground hover:text-red-600 transition shrink-0">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setPickerOpen(v => !v)}
                className="w-full flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/5 transition"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar serviço
              </button>
              {pickerOpen && (
                <div className="p-3 space-y-2 bg-muted/30">
                  <Input autoFocus value={svcQuery} onChange={e => setSvcQuery(e.target.value)} placeholder="Buscar serviço…" />
                  <div className="max-h-40 overflow-auto space-y-1">
                    {filteredServices.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-2">Nada encontrado.</p>
                    ) : filteredServices.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => addExtra(s)}
                        className="w-full flex items-center justify-between rounded border border-border px-2.5 py-1.5 text-sm hover:border-primary hover:bg-primary/5 transition"
                      >
                        <span className="truncate">{s.name}</span>
                        <span className="text-muted-foreground shrink-0 ml-2">{formatBRL(Number(s.price))}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <CoberturaCobranca cobertura={conta?.cobertura} />
            <div className="flex items-center justify-between rounded-[var(--radius)] bg-secondary border border-border px-4 py-3 mt-3">
              <span className="text-sm text-muted-foreground">Total</span>
              <span className="font-display text-xl font-bold text-primary">{formatBRL(Math.max(0, total - coberto))}</span>
            </div>

            {contaFalhou && (
              <p role="alert" className="text-sm text-red-600 mt-3">
                Não deu para conferir o que ela já pagou. Verifique a internet antes de cobrar.
              </p>
            )}
            <div className="flex gap-2 mt-5">
              {contaFalhou ? (
                <Button onClick={recarregarConta} variant="outline" className="flex-1">Tentar de novo</Button>
              ) : (
                <Button onClick={() => setPayModalOpen(true)} disabled={total <= 0 || !conta} className="flex-1">
                  {!conta && <CircleNotch className="h-4 w-4 animate-spin" />} Continuar
                </Button>
              )}
              <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-3 text-center">
              A receita entra no caixa (se aberto), comissão e baixa de estoque automáticas — mesmo fluxo do Caixa.
            </p>
          </>
        )}
      </Card>

      {/* Mesmo modal de pagamento do Caixa: desconto, split, troco. */}
      <AnimatePresence>
        {payModalOpen && (
          <PaymentPickerModal
            key="pay"
            title={appt.clients?.full_name ?? "Cliente"}
            subtitle={itemNames.join(", ")}
            total={total}
            confirmLabel="Receber"
            allowDiscount={canDiscount}
            maxDiscountPercent={maxDiscountPercent}
            allowSplit
            conta={conta}
            vales={valesParaCobranca(
              vales,
              Math.max(0, total - coberto),
              extra.map((i) => ({ service_id: i.service.id, price: Number(i.service.price) })),
              conta?.cobertura?.lines,
            )}
            onClose={() => setPayModalOpen(false)}
            onConfirm={confirmPayment}
          />
        )}
      </AnimatePresence>
    </MotionModal>
  );
}

// ── Bloquear horário ───────────────────────────────────────────
function BlockModal({
  salonId, pros, date: initialDate, selfOnly = false, myMemberId, onClose, onCreated,
}: {
  salonId: string; pros: Pro[]; date: string;
  selfOnly?: boolean; myMemberId?: string;
  onClose: () => void; onCreated: () => void;
}) {
  const supabase = createClient();
  // selfOnly: profissional só pode bloquear a própria agenda.
  const [memberId, setMemberId] = useState<string>(selfOnly ? (myMemberId ?? "") : ""); // "" = todos
  const myName = pros.find(p => p.id === myMemberId)?.name ?? "Você";
  const [date, setDate]         = useState(initialDate);
  const [startT, setStartT]     = useState("12:00");
  const [endT, setEndT]         = useState("13:00");
  const [reason, setReason]     = useState("");
  const [busy, setBusy]         = useState(false);
  const [err, setErr]           = useState<string | null>(null);

  async function save() {
    const startsAt = new Date(`${date}T${startT}:00`);
    const endsAt   = new Date(`${date}T${endT}:00`);
    if (!(endsAt > startsAt)) { setErr("O fim precisa ser depois do início."); return; }
    setBusy(true); setErr(null);
    const { error } = await supabase.from("schedule_blocks").insert({
      salon_id: salonId,
      member_id: memberId || null,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      reason: reason.trim() || null,
    });
    setBusy(false);
    if (error) {
      setErr(
        error.message.includes("permission") || error.code === "42501"
          ? "Você não tem permissão para bloquear horários."
          : "Não foi possível bloquear. Tente novamente.",
      );
      return;
    }
    onCreated();
  }

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-sm mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:overflow-y-auto lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-display text-lg font-bold flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary" /> Bloquear horário
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm text-muted-foreground">
          Almoço, intervalo, compromisso… O horário some da agenda online.
        </p>

        <div className="space-y-4 mt-4">
          <div className="space-y-1.5">
            <Label>Profissional</Label>
            {selfOnly ? (
              <div className="h-11 flex items-center rounded-[var(--radius)] border border-border bg-secondary/40 px-3.5 text-sm text-muted-foreground">
                {myName} · seu horário
              </div>
            ) : (
              <Select value={memberId} onValueChange={setMemberId}>
                <option value="">Todos (salão inteiro)</option>
                {pros.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Data</Label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Início</Label>
              <Input type="time" value={startT} onChange={e => setStartT(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Fim</Label>
              <Input type="time" value={endT} onChange={e => setEndT(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Motivo (opcional)</Label>
            <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: Almoço, médico, reunião" />
          </div>

          {err && <p className="text-sm text-red-600">{err}</p>}

          <div className="flex gap-2 pt-1">
            <Button onClick={save} disabled={busy} className="flex-1">
              {busy ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Bloquear
            </Button>
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          </div>
        </div>
      </Card>
    </MotionModal>
  );
}

// ── Create Appointment Modal ───────────────────────────────────
