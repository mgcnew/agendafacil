"use client";

import { useEffect, useRef, useState } from "react";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { Button } from "@/components/ui";
import { tablistKeys } from "@/lib/tablistKeys";
import { createClient } from "@/lib/supabase/client";
import { formatBRL, formatDate, cn } from "@/lib/utils";
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  CaretDown,
  Check,
  ClockAfternoon,
  WhatsappLogo,
  Warning,
  XCircle,
  ClockCounterClockwise,
  UserMinus,
  MagnifyingGlass,
  CircleNotch,
  Sparkle,
  SealPercent,
} from "@phosphor-icons/react/dist/ssr";

// Piso mínimo pra sugerir campanha de reativação — abaixo disso, o grupo é
// pequeno demais pra justificar uma campanha (chamar 1 a 1 já resolve).
const REACTIVATION_CAMPAIGN_MIN_INACTIVE = 5;

type WinbackClient = {
  client_id: string;
  name: string;
  phone: string | null;
  last_at: string | null;
  recent?: number;
  total_no_shows?: number;
  visits?: number;
};
type Bucket = "no_shows" | "cancelled" | "inactive";
type WinbackData = Record<Bucket, WinbackClient[]>;
type Campaign = { id: string; name: string; discount_percent: number };
type CampaignPerformance = { campaign_id: string; bookings: number; revenue: number; discount_given: number };

const TABS: { id: Bucket; label: string; icon: React.ElementType }[] = [
  { id: "no_shows", label: "Faltaram", icon: XCircle },
  { id: "cancelled", label: "Cancelaram", icon: ClockCounterClockwise },
  { id: "inactive", label: "Inativos", icon: UserMinus },
];

const WINDOW_OPTIONS = [30, 60, 90, 180];
const INACTIVE_OPTIONS = [30, 45, 60, 90];

/** Colunas da lista a partir do tablet; cabeçalho e linhas usam a mesma grade. */
const LIST_COLS = "sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_4.5rem_7.5rem] sm:items-center sm:gap-4";

const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

function waLink(phone: string | null, text: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  // Quase todo cadastro vem como (11) 99100-0001 — DDD + número, sem o 55 do
  // país. Exigir os 12 dígitos aqui fazia a tela dizer "sem telefone" pra
  // cliente que o resto do painel (aniversário, Gestor) chamava numa boa.
  if (digits.length < 10) return null;
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

/**
 * Estado do envio de cada cliente. Vive por client_id, não por linha: o dono
 * troca de aba enquanto a mensagem entra na fila, e o resultado precisa
 * continuar lá quando ele voltar.
 */
type SendState =
  | { status: "sending" }
  | { status: "sent"; preview: string; foraJanela: boolean }
  | { status: "error"; message: string };

/**
 * Motivos que o RPC devolve, em português. São recusas previstas — "esse
 * cliente pediu para não receber" não é falha, é resposta —, então a tela
 * explica em vez de mostrar erro genérico.
 */
const SEND_ERRORS: Record<string, string> = {
  opt_out: "Esse cliente pediu para não receber mensagens. Dá pra religar na ficha dele.",
  sem_telefone: "O telefone cadastrado não é um celular válido.",
  ja_chamado:
    "Você já chamou esse cliente nos últimos 21 dias. Insistir antes disso costuma virar bloqueio, não retorno.",
  limite_semanal:
    "Esse cliente já recebeu 4 mensagens do salão nesta semana — é o limite que protege o número de ser bloqueado.",
  sem_template: "Não há mensagem cadastrada para esse caso.",
  cliente_invalido: "Cliente não encontrado neste salão.",
};

/**
 * Resultado do envio, embaixo da linha do cliente.
 *
 * O sucesso mostra a mensagem inteira, e não só um "enviado": é o que prova
 * ao dono que o texto citou a data, o serviço e o profissional daquela pessoa
 * — a diferença entre confiar no sistema e ir conferir no celular.
 */
function SendFeedback({ state }: { state: SendState | undefined }) {
  if (!state || state.status === "sending") return null;

  if (state.status === "error") {
    return (
      <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-[var(--radius)] bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
        <Warning aria-hidden className="h-3.5 w-3.5 shrink-0 mt-px" /> {state.message}
      </p>
    );
  }

  return (
    <div role="status" className="mt-2 rounded-[var(--radius)] border border-emerald-500/25 bg-emerald-500/[0.07] px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        {state.foraJanela ? (
          <>
            <ClockAfternoon aria-hidden className="h-3.5 w-3.5 shrink-0" /> Na fila — sai a partir das 8h
          </>
        ) : (
          <>
            <Check aria-hidden className="h-3.5 w-3.5 shrink-0" /> Enviado pelo WhatsApp do salão
          </>
        )}
      </p>
      {state.preview && (
        <p className="mt-1.5 whitespace-pre-line border-l-2 border-emerald-500/30 pl-2.5 text-xs leading-relaxed text-muted-foreground">
          {state.preview}
        </p>
      )}
    </div>
  );
}

type PriorityPick = { client: WinbackClient; bucket: Bucket; headline: string };

/**
 * Escolhe 1 cliente pra destacar no banner — regra direta, sem IA/LLM.
 * Prioridade: cliente fiel que sumiu > risco de falta recorrente > qualquer
 * um dos baldes (fallback, pra sempre ter algo útil quando existir dado).
 */
function pickPriority(data: WinbackData): PriorityPick | null {
  const inactiveByVisits = [...data.inactive].sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0));
  const loyalGone = inactiveByVisits[0];
  if (loyalGone && (loyalGone.visits ?? 0) >= 3) {
    return {
      client: loyalGone,
      bucket: "inactive",
      headline: `${firstName(loyalGone.name)} já veio ${loyalGone.visits}x aqui e sumiu${loyalGone.last_at ? ` desde ${formatDate(loyalGone.last_at)}` : ""}. Vale chamar primeiro.`,
    };
  }

  const riskyByFaults = [...data.no_shows].sort((a, b) => (b.total_no_shows ?? 0) - (a.total_no_shows ?? 0));
  const risky = riskyByFaults[0];
  if (risky && (risky.total_no_shows ?? 0) >= 2) {
    return {
      client: risky,
      bucket: "no_shows",
      headline: `${firstName(risky.name)} já faltou ${risky.total_no_shows} vezes. Uma confirmação por WhatsApp pode evitar a próxima.`,
    };
  }

  if (loyalGone) {
    return { client: loyalGone, bucket: "inactive", headline: `${firstName(loyalGone.name)} está sumido${loyalGone.last_at ? ` desde ${formatDate(loyalGone.last_at)}` : ""}. Bora chamar de volta?` };
  }
  if (risky) {
    return { client: risky, bucket: "no_shows", headline: `${firstName(risky.name)} faltou recentemente. Quer remarcar?` };
  }
  const cancelledFirst = data.cancelled[0];
  if (cancelledFirst) {
    return { client: cancelledFirst, bucket: "cancelled", headline: `${firstName(cancelledFirst.name)} cancelou e ainda não remarcou.` };
  }
  return null;
}

export function RecuperarManager({
  salonId, initialData, campaigns, performance, salonName, slug,
  whatsappReady, canConnectWhatsApp,
}: {
  salonId: string;
  initialData: WinbackData;
  campaigns: Campaign[];
  performance: Record<string, CampaignPerformance>;
  salonName: string;
  slug: string;
  whatsappReady: boolean;
  canConnectWhatsApp: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const [sendState, setSendState] = useState<Record<string, SendState>>({});
  const [tab, setTab] = useState<Bucket>("no_shows");
  const [couponId, setCouponId] = useState<string>("");
  const [query, setQuery] = useState("");
  const [windowDays, setWindowDays] = useState(60);
  const [inactiveDays, setInactiveDays] = useState(45);
  const [data, setData] = useState<WinbackData>(initialData);
  const [loading, setLoading] = useState(false);
  // No celular o período fica num botão ao lado da busca, como no Estoque.
  const [periodOpen, setPeriodOpen] = useState(false);
  const periodRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!periodOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!periodRef.current?.contains(e.target as Node)) setPeriodOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPeriodOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [periodOpen]);

  // Re-busca quando o período muda (pula a 1ª render — initialData já usa 60/45).
  const didMount = useRef(false);
  useEffect(() => {
    if (!didMount.current) { didMount.current = true; return; }
    let active = true;
    setLoading(true);
    supabase
      .rpc("marketing_winback" as never, {
        p_salon: salonId, p_window_days: windowDays, p_inactive_days: inactiveDays,
      } as never)
      .then(({ data: d }) => {
        if (!active) return;
        setData((d as unknown as WinbackData) ?? { no_shows: [], cancelled: [], inactive: [] });
        setLoading(false);
      });
    return () => { active = false; };
  }, [supabase, salonId, windowDays, inactiveDays]);

  const coupon = campaigns.find((c) => c.id === couponId) ?? null;
  const q = query.toLowerCase().trim();

  function message(c: WinbackClient, bucket: Bucket = tab): string {
    const couponTxt = coupon
      ? ` Use o cupom *${coupon.name}* e ganhe ${coupon.discount_percent}% de desconto na sua próxima visita!`
      : "";
    const base =
      bucket === "no_shows"
        ? `Oi ${firstName(c.name)}! Sentimos sua falta no seu horário aqui no ${salonName}. Sem problema — quer remarcar?`
        : bucket === "cancelled"
        ? `Oi ${firstName(c.name)}! Vimos que seu horário no ${salonName} foi cancelado. Bora reagendar um novo?`
        : `Oi ${firstName(c.name)}! Faz um tempinho que você não aparece aqui no ${salonName} 😊 Que tal marcar um horário?`;
    const bookingUrl =
      typeof window !== "undefined" ? `${window.location.origin}/${slug}` : "";
    return base + couponTxt + (bookingUrl ? `\n\nAgende aqui: ${bookingUrl}` : "");
  }

  /** Caminho manual: abre o WhatsApp Web/app com o texto pronto. */
  function openWhatsApp(c: WinbackClient, bucket: Bucket = tab) {
    const link = waLink(c.phone, message(c, bucket));
    if (!link) return;
    window.open(link, "_blank", "noopener,noreferrer");
    // Registra o contato pra o Gestor Zulan não sugerir reativar de novo
    // logo em seguida — dá um tempo (7 dias) antes de voltar a avisar.
    supabase.from("clients").update({ last_contacted_at: new Date().toISOString() }).eq("id", c.client_id).then();
  }

  /**
   * Caminho automático: enfileira pelo número do próprio salão.
   *
   * A mensagem NÃO é montada aqui. Quem monta é o banco, que enxerga a data
   * real da falta, o serviço e o profissional daquela pessoa — o texto do
   * front (`message`) é genérico por natureza, só sabe o nome e o balde.
   *
   * Sem instância conectada, cai no wa.me em silêncio: o dono quer chamar o
   * cliente, não descobrir por que não deu.
   */
  async function chamar(c: WinbackClient, bucket: Bucket = tab) {
    if (!whatsappReady) return openWhatsApp(c, bucket);

    setSendState((s) => ({ ...s, [c.client_id]: { status: "sending" } }));

    const { data, error } = await supabase.rpc("whatsapp_winback_send" as never, {
      p_salon: salonId,
      p_client: c.client_id,
      p_bucket: bucket,
      p_campaign: couponId || null,
    } as never);

    const res = (data ?? null) as { ok: boolean; reason?: string; preview?: string; fora_janela?: boolean } | null;

    if (error || !res) {
      setSendState((s) => ({
        ...s,
        [c.client_id]: { status: "error", message: "Não deu para enviar agora. Tente de novo." },
      }));
      return;
    }

    if (res.ok) {
      setSendState((s) => ({
        ...s,
        [c.client_id]: { status: "sent", preview: res.preview ?? "", foraJanela: !!res.fora_janela },
      }));
      return;
    }

    // Desconectou entre o carregamento da página e o clique.
    if (res.reason === "nao_conectado") {
      setSendState((s) => {
        const next = { ...s };
        delete next[c.client_id];
        return next;
      });
      openWhatsApp(c, bucket);
      return;
    }

    setSendState((s) => ({
      ...s,
      [c.client_id]: {
        status: "error",
        message: SEND_ERRORS[res.reason ?? ""] ?? "Não deu para enviar agora.",
      },
    }));
  }

  const priorityPick = pickPriority(data);
  const suggestCampaign = data.inactive.length >= REACTIVATION_CAMPAIGN_MIN_INACTIVE;

  // O destaque só vale na aba dele: "comece pelo Marcos" enquanto se olha
  // Cancelaram, com o Marcos em Faltaram, não ajuda ninguém.
  const destaqueId = priorityPick?.bucket === tab ? priorityPick.client.client_id : null;

  // A prioridade sobe pro topo em vez de virar card acima da lista.
  const list = data[tab]
    .filter((c) => !q || c.name.toLowerCase().includes(q))
    .sort((a, b) =>
      a.client_id === destaqueId ? -1 : b.client_id === destaqueId ? 1 : 0,
    );

  return (
    <div className="space-y-6 zl-fade isolate">
      <header>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
          <ArrowCounterClockwise className="h-6 w-6 text-primary" /> Recuperar clientes
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {whatsappReady
            ? "Traga de volta quem faltou, cancelou ou está sumido. Cada mensagem sai do número do salão, escrita para aquela pessoa."
            : "Traga de volta quem faltou, cancelou ou está sumido — com uma mensagem pronta no WhatsApp."}
        </p>
      </header>

      {/* Sem instância conectada o botão continua funcionando (abre o WhatsApp
          Web), então isto é convite, não bloqueio. */}
      {!whatsappReady && canConnectWhatsApp && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius)] border border-border bg-muted/40 px-3.5 py-2.5 text-sm">
          <WhatsappLogo className="h-4 w-4 shrink-0 text-emerald-600" />
          <span className="text-muted-foreground">
            Chamar abre o WhatsApp para você enviar na mão.
          </span>
          <Link
            href={`/painel/${slug}/configuracoes?tab=whatsapp`}
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            Conectar o número do salão <ArrowSquareOut className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* A prioridade virou a PRIMEIRA LINHA da lista, não um card acima dela.
          O card repetia a função da lista logo abaixo — dizia "chame o Marcos"
          com o Marcos aparecendo de novo três centímetros depois. Agora a
          resposta e a ação moram no mesmo lugar.

          Sobrou só a sugestão de campanha, que é de outra natureza: fala do
          GRUPO (dezenas de inativos), não de uma pessoa da lista, e só aparece
          a partir de 5 — é episódica de verdade. */}
      {suggestCampaign && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius)] border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-sm">
          <UserMinus className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <b>{data.inactive.length} clientes</b> inativos há mais de {inactiveDays} dias — chamar um a
            um dá trabalho.
          </span>
          <Link
            href={`/painel/${slug}/campanhas?nova=1&nome=${encodeURIComponent("Volta pra cá")}&desconto=15`}
            className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
          >
            <SealPercent aria-hidden className="h-3.5 w-3.5" /> Criar campanha
          </Link>
        </div>
      )}

      {/* Cupom de retorno (opcional) */}
      {campaigns.length > 0 && (
        <div role="group" aria-label="Anexar cupom à mensagem" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Anexar cupom:</span>
          <button
            type="button"
            onClick={() => setCouponId("")}
            aria-pressed={couponId === ""}
            className={`rounded-full border px-3 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              couponId === "" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
            }`}
          >
            Sem cupom
          </button>
          {campaigns.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCouponId(c.id)}
              aria-pressed={couponId === c.id}
              className={`rounded-full border px-3 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                couponId === c.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
              }`}
            >
              {c.name} · {c.discount_percent}%
            </button>
          ))}
        </div>
      )}

      {/* Resultado do cupom escolhido — fecha o loop "chamei com esse cupom, quanto voltou" */}
      {coupon && (
        <p className="text-xs text-muted-foreground -mt-3">
          {performance[coupon.id] && performance[coupon.id].bookings > 0 ? (
            <>
              Esse cupom já gerou <strong className="text-foreground">{performance[coupon.id].bookings}</strong> agendamento{performance[coupon.id].bookings === 1 ? "" : "s"} e{" "}
              <strong className="text-foreground">{formatBRL(performance[coupon.id].revenue)}</strong> em receita.
            </>
          ) : (
            "Esse cupom ainda não tem agendamento registrado."
          )}
        </p>
      )}

      {/* Busca + período */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="busca-recuperar" className="sr-only">Buscar cliente por nome</label>
          <MagnifyingGlass aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            id="busca-recuperar"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome…"
            className="w-full h-10 pl-9 pr-4 rounded-[var(--radius)] border border-border bg-card text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
          />
        </div>
        <div ref={periodRef} className="relative shrink-0 sm:hidden">
          <button
            type="button"
            onClick={() => setPeriodOpen((o) => !o)}
            aria-expanded={periodOpen}
            aria-controls="periodo-recuperar"
            aria-label={`${tab === "inactive" ? "Inativo há mais de" : "Últimos"} ${tab === "inactive" ? inactiveDays : windowDays} dias. Trocar período`}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius)] border border-border px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <ClockCounterClockwise aria-hidden className="h-4 w-4 text-muted-foreground" />
            {tab === "inactive" ? `+${inactiveDays}` : windowDays} dias
            <CaretDown aria-hidden className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", periodOpen && "rotate-180")} />
          </button>
          {periodOpen && (
            <div
              id="periodo-recuperar"
              role="group"
              aria-label={tab === "inactive" ? "Inativo há mais de quantos dias" : "Janela de quantos dias"}
              className="absolute right-0 top-full z-30 mt-2 w-52 rounded-[var(--radius)] border border-border bg-card p-2 shadow-lg"
            >
              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {tab === "inactive" ? "Inativo há mais de" : "Últimos"}
              </p>
              {(tab === "inactive" ? INACTIVE_OPTIONS : WINDOW_OPTIONS).map((d) => {
                const on = (tab === "inactive" ? inactiveDays : windowDays) === d;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      if (tab === "inactive") setInactiveDays(d); else setWindowDays(d);
                      setPeriodOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-[calc(var(--radius)-2px)] px-2.5 py-2 text-left text-sm transition hover:bg-muted",
                      on && "font-medium text-primary",
                    )}
                  >
                    {d} dias
                    {on && <Check aria-hidden className="h-4 w-4" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {/* Quatro opções curtas: pílulas no mesmo padrão do cupom logo
            acima, em vez do select nativo que o sistema desenha do seu
            jeito (lista azul, fora do tema). */}
        <div
          role="group"
          aria-label={tab === "inactive" ? "Inativo há mais de quantos dias" : "Janela de quantos dias"}
          className="hidden sm:flex items-center gap-2 shrink-0"
        >
          <span className="text-xs font-medium text-muted-foreground">
            {tab === "inactive" ? "Inativo há mais de:" : "Últimos:"}
          </span>
          {(tab === "inactive" ? INACTIVE_OPTIONS : WINDOW_OPTIONS).map((d) => {
            const on = (tab === "inactive" ? inactiveDays : windowDays) === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => (tab === "inactive" ? setInactiveDays(d) : setWindowDays(d))}
                aria-pressed={on}
                className={cn(
                  "rounded-full border px-3 py-1 max-lg:min-h-9 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                  on ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted",
                )}
              >
                {d} dias
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabs — três colunas iguais em vez de largura pelo conteúdo, que no
          celular empurrava "Inativos" pra fora da tela. O ícone sai no
          celular: com o rótulo ao lado ele não informa nada, e é justamente a
          largura que estava faltando. */}
      <div
        role="tablist"
        aria-label="Clientes para recuperar"
        onKeyDown={tablistKeys(TABS.map((t) => t.id), tab, setTab)}
        className="grid grid-cols-3 border-b border-border"
      >
        {TABS.map((t) => {
          const count = data[t.id].length;
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1.5 border-b-2 -mb-px px-1 py-2.5 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] sm:text-sm ${
                on ? "border-primary text-primary" : "border-transparent text-muted-foreground"
              }`}
            >
              <t.icon aria-hidden className="hidden h-4 w-4 shrink-0 sm:block" />
              <span className="truncate">{t.label}</span>
              {count > 0 && (
                <span className="shrink-0 rounded-full bg-secondary text-secondary-foreground text-[10px] font-bold px-1.5 py-0.5 leading-none">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Lista */}
      {loading ? (
        <div className="grid place-items-center py-16">
          <CircleNotch className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
          <ArrowCounterClockwise className="h-8 w-8 mx-auto text-muted-foreground" />
          <p className="text-sm text-muted-foreground mt-3">
            {q
              ? "Nenhum cliente encontrado com esse nome."
              : tab === "no_shows"
              ? "Ninguém faltou no período. 🎉"
              : tab === "cancelled"
              ? "Nenhum cancelamento em aberto para recuperar."
              : "Nenhum cliente inativo no período."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div aria-hidden className={cn("hidden px-3.5 text-xs font-medium text-muted-foreground", LIST_COLS)}>
            <span>Cliente</span>
            <span>{tab === "inactive" ? "Última visita" : tab === "no_shows" ? "Faltou em" : "Cancelou em"}</span>
            <span className="text-right">{tab === "inactive" ? "Visitas" : "Faltas"}</span>
            <span />
          </div>
          {list.map((c) => {
            const hasPhone = waLink(c.phone, "") !== null;
            const risky = (c.total_no_shows ?? 0) >= 2;
            const send = sendState[c.client_id];
            const destaque = c.client_id === destaqueId;
            return (
              <div
                key={c.client_id}
                className={`rounded-[var(--radius)] border bg-card p-3.5 ${
                  destaque ? "border-primary/35 ring-1 ring-primary/15" : "border-border"
                }`}
              >
                <div className={cn("flex items-center gap-3", LIST_COLS)}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium truncate">{c.name}</p>
                      {destaque && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          <Sparkle aria-hidden className="h-3 w-3" weight="fill" /> Comece por aqui
                        </span>
                      )}
                      {risky && (
                        <span className={cn(
                          "inline-flex items-center gap-1 text-[11px] font-medium rounded-full bg-red-500/12 text-red-600 px-2 py-0.5",
                          // Nas abas de falta/cancelamento a coluna Faltas já mostra o número.
                          tab !== "inactive" && "sm:hidden",
                        )}>
                          <Warning aria-hidden className="h-3 w-3" /> {c.total_no_shows} faltas
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 sm:hidden">
                      {tab === "inactive"
                        ? `Última visita ${c.last_at ? formatDate(c.last_at) : "—"}${c.visits ? ` · ${c.visits} visita${c.visits > 1 ? "s" : ""}` : ""}`
                        : `${tab === "no_shows" ? "Faltou" : "Cancelou"} em ${c.last_at ? formatDate(c.last_at) : "—"}`}
                      {!hasPhone && " · sem telefone"}
                    </p>
                    {/* O porquê do destaque acompanha a pessoa, em vez de morar
                        num card separado que repetia o nome dela logo acima. */}
                    {destaque && priorityPick && (
                      <p className="mt-1 text-xs text-primary">{priorityPick.headline}</p>
                    )}
                  </div>
                  <span className="hidden sm:block text-sm tabular-nums">
                    {c.last_at ? formatDate(c.last_at) : <span className="text-muted-foreground">—</span>}
                  </span>
                  <span className={cn(
                    "hidden sm:block text-sm tabular-nums text-right",
                    tab !== "inactive" && risky && "font-semibold text-red-600",
                  )}>
                    {(tab === "inactive" ? c.visits : c.total_no_shows) ?? <span className="text-muted-foreground">—</span>}
                  </span>
                  <div className="flex flex-col items-end gap-0.5 sm:justify-self-end">
                  <Button
                    size="sm"
                    variant="outline"
                    // Já chamado nesta sessão não volta a ficar clicável: o RPC
                    // recusaria de qualquer jeito (21 dias), e um botão que
                    // aceita clique pra depois dizer não é pior que um desligado.
                    disabled={!hasPhone || !!send}
                    onClick={() => void chamar(c)}
                    // Um "Chamar" por cliente: sem o nome, são vinte botões
                    // idênticos. E o travado precisa dizer por que travou.
                    aria-label={
                      !hasPhone
                        ? `${c.name} não tem telefone cadastrado`
                        : send?.status === "sent"
                          ? `${c.name} já foi chamada`
                          : `Chamar ${c.name} no WhatsApp`
                    }
                    className="shrink-0 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                  >
                    {send?.status === "sending" ? (
                      <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />
                    ) : send?.status === "sent" ? (
                      <Check aria-hidden className="h-4 w-4" />
                    ) : (
                      <WhatsappLogo aria-hidden className="h-4 w-4" />
                    )}
                    {send?.status === "sent" ? "Chamado" : "Chamar"}
                  </Button>
                  {!hasPhone && <span className="hidden sm:block text-[11px] text-muted-foreground">sem telefone</span>}
                  </div>
                </div>
                <SendFeedback state={send} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
