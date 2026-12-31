"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { MotionModal } from "@/components/MotionModal";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { createClient } from "@/lib/supabase/client";
import { buscarTodos, caiu } from "@/lib/supabase/consulta";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { tablistKeys } from "@/lib/tablistKeys";
import { formatBRL, formatTime, formatDate } from "@/lib/utils";
import { mensagemRpc } from "@/lib/erroSupabase";
import type { Tables } from "@/lib/database.types";
import {
  ArrowCounterClockwise,
  ArrowLineDown,
  ArrowLineUp,
  CaretLeft,
  CaretRight,
  ChartBar,
  ChatCircle,
  Check,
  CircleNotch,
  ClockCounterClockwise,
  DownloadSimple,
  Lock,
  LockOpen,
  MagnifyingGlass,
  Minus,
  Percent,
  Plus,
  Receipt,
  Sparkle,
  Stack,
  TrendDown,
  TrendUp,
  Users,
  Wallet,
  Warning,
  X,
} from "@phosphor-icons/react/dist/ssr";
import {
  generateReceiptPdf, buildReceiptText, payLabel,
  generateCommissionPdf, buildCommissionText,
  generateClosingReportPdf, buildClosingReportText,
  type ReceiptData, type SalonInfo, type CommissionLine, type CommissionReceiptData, type ClosingReportData, type ReportEntry,
} from "./receipt";
import { FixedCostsPanel, type FixedCost, type ChairRental, type ActivePackageSummary } from "./FixedCostsPanel";
import { Narrator } from "@/components/Narrator";
import { PaymentPickerModal, PAY_META, PICKER_METHODS } from "@/components/PaymentPickerModal";
import { useConta } from "@/components/useConta";
import { CoberturaCobranca } from "@/components/CoberturaCobranca";
import type { Cobertura } from "@/lib/clube";
import { jaRecebidoAntes } from "@/lib/conta";
import {
  chargeAppointment as chargeAppointmentRpc,
  addAppointmentService as addAppointmentServiceRpc,
  valesDoAtendimento,
  valesParaCobranca,
  type ValeConquista,
} from "@/lib/checkout";

type Session = Tables<"cash_sessions">;
type Tx = Tables<"cash_transactions">;
type Comm = { member_id: string; name: string; earned: number; paid: number };
type Period = { label: string; prevCmes: string; nextCmes: string; start: string; end: string; startIso: string; endIso: string };
export type Receivable = { id: string; client: string; member_id: string; total: number; covered?: number; time: string; services: string[] };
export type ResaleProduct = { id: string; name: string; sale_price: number; quantity: number };
export type ServiceCatalogItem = { id: string; name: string; price: number };

function waitMinutes(timeStr: string): number | null {
  const [h, m] = timeStr.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  const now = new Date();
  const sched = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0);
  return Math.floor((now.getTime() - sched.getTime()) / 60_000);
}

/** Colunas da lista de caixas fechados a partir do tablet; cabeçalho e
 *  linhas usam a mesma grade para alinhar. */
const SESSION_COLS = "sm:grid sm:grid-cols-[1rem_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_8.5rem] sm:gap-4";

export function FinanceManager({
  salonId,
  canManage,
  openSession,
  transactions,
  commissions,
  closedSessions,
  operatorNames,
  receivable,
  resaleProducts,
  services,
  canDiscount,
  maxDiscountPercent,
  salon,
  initialTab,
  period,
  fixedCosts,
  chairRentals,
  activePackages,
  canViewCommissions,
  canPayCommission,
  canViewFixed,
  lastMonthRevenue,
  lastMonthLabel,
}: {
  salonId: string;
  canManage: boolean;
  openSession: Session | null;
  transactions: Tx[];
  commissions: Comm[];
  closedSessions: Session[];
  operatorNames: Record<string, string>;
  receivable: Receivable[];
  resaleProducts: ResaleProduct[];
  services: ServiceCatalogItem[];
  canDiscount: boolean;
  maxDiscountPercent: number;
  salon: SalonInfo;
  initialTab: "caixa" | "historico" | "comissoes" | "fixos";
  period: Period;
  fixedCosts: FixedCost[];
  chairRentals: ChairRental[];
  activePackages: ActivePackageSummary;
  canViewCommissions: boolean;
  canPayCommission: boolean;
  canViewFixed: boolean;
  lastMonthRevenue: number;
  lastMonthLabel: string;
}) {
  const supabase = createClient();
  const router = useRouter();
  const pathname = usePathname();
  // Abas visíveis. Caixa e Histórico sempre; Comissões/Fixos dependem de permissão.
  const allowedTabs = (["caixa", "historico", "comissoes", "fixos"] as const).filter(
    (t) =>
      t === "caixa" ||
      t === "historico" ||
      (t === "comissoes" && canViewCommissions) ||
      (t === "fixos" && canViewFixed),
  );
  const safeInitialTab = (allowedTabs as readonly string[]).includes(initialTab) ? initialTab as typeof allowedTabs[number] : "caixa";
  const [tab, setTab] = useState<"caixa" | "historico" | "comissoes" | "fixos">(safeInitialTab);
  // A faixa de abas rola quando não cabe (em 360px "Fixos" fica fora da tela),
  // e nada avisava. A sombra só aparece enquanto ainda há aba escondida —
  // senão ela continuaria apagando a última depois de rolar até o fim.
  const trilhoRef = useRef<HTMLDivElement>(null);
  const [temMaisAbas, setTemMaisAbas] = useState(false);
  const [commModal, setCommModal] = useState<Comm | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState("0");
  const [closing, setClosing] = useState(false);

  const [receiptTx, setReceiptTx] = useState<Tx | null>(null);
  const [selling, setSelling] = useState<ResaleProduct | null>(null);
  const [receberModal, setReceberModal] = useState(false);
  const [lojaOpen, setLojaOpen] = useState(false);
  const [manualModal, setManualModal] = useState(false);
  const [movementsModal, setMovementsModal] = useState(false);
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  // Caixas mais antigos que os 8 que vêm do servidor, buscados sob demanda.
  const [olderSessions, setOlderSessions] = useState<Session[]>([]);
  const [olderNames, setOlderNames] = useState<Record<string, string>>({});
  const [hasMoreSessions, setHasMoreSessions] = useState(closedSessions.length >= 8);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsErr, setSessionsErr] = useState(false);
  const pastSessions = [...closedSessions, ...olderSessions];
  const sessionNames = { ...operatorNames, ...olderNames };
  const [reverseTx, setReverseTx] = useState<Tx | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // ── Checkout PDV (cliente selecionado) ──
  const [checkoutClient, setCheckoutClient] = useState<Receivable | null>(null);
  const [checkoutProds, setCheckoutProds] = useState<{ product: ResaleProduct; qty: number }[]>([]);
  const [checkoutExtraServices, setCheckoutExtraServices] = useState<{ service: ServiceCatalogItem; qty: number }[]>([]);
  const [checkoutPayModal, setCheckoutPayModal] = useState(false);
  // Vales de conquista da cliente em cobrança (guardados por atendimento:
  // trocar de cliente não mostra o vale da anterior).
  const [valesCheckout, setValesCheckout] = useState<{ appt: string; vales: ValeConquista[] } | null>(null);
  const checkoutApptId = checkoutClient?.id ?? null;
  const { conta: contaCheckout, contaFalhou, recarregarConta } = useConta(
    supabase, checkoutApptId, checkoutExtraServices.flatMap((i) => Array<string>(i.qty).fill(i.service.id)));
  function abrirPagamento() {
    if (contaCheckout) { setCheckoutPayModal(true); return; }
    // Sem saber do sinal, a recepção cobraria de novo o que já foi pago.
    showToast(contaFalhou
      ? "Não deu para conferir o que a cliente já pagou. Verifique a internet e toque de novo."
      : "Conferindo o que a cliente já pagou… toque de novo em instantes.");
    if (contaFalhou) recarregarConta();
  }
  useEffect(() => {
    if (!checkoutApptId) return;
    let vivo = true;
    valesDoAtendimento(supabase, checkoutApptId).then((v) => { if (vivo) setValesCheckout({ appt: checkoutApptId, vales: v }); });
    return () => { vivo = false; };
  }, [checkoutApptId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [svcPickerOpen, setSvcPickerOpen] = useState(false);
  // ── Carrinho de produtos avulso (sem cliente) ──
  const [cartItems, setCartItems] = useState<{ product: ResaleProduct; qty: number }[]>([]);
  const [cartPayModal, setCartPayModal] = useState(false);
  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 3500); }
  const checkoutProdTotal = checkoutProds.reduce((s, i) => s + Number(i.product.sale_price) * i.qty, 0);
  const checkoutSvcTotal = checkoutExtraServices.reduce((s, i) => s + Number(i.service.price) * i.qty, 0);
  const checkoutTotal = checkoutClient ? Number(checkoutClient.total) + checkoutProdTotal + checkoutSvcTotal : 0;
  const cartTotal = cartItems.reduce((s, i) => s + Number(i.product.sale_price) * i.qty, 0);
  function startCheckout(r: Receivable) { setCheckoutClient(r); setCheckoutProds([]); setCheckoutExtraServices([]); setReceberModal(false); }
  function cancelCheckout() { setCheckoutClient(null); setCheckoutProds([]); setCheckoutExtraServices([]); }
  function upsertInList(
    list: { product: ResaleProduct; qty: number }[],
    p: ResaleProduct,
  ): { product: ResaleProduct; qty: number }[] {
    // Não deixa pôr no carrinho mais do que há na prateleira; o banco também recusa.
    const stock = Number(p.quantity);
    const idx = list.findIndex((i) => i.product.id === p.id);
    if (idx !== -1) return list.map((i, j) => j === idx && i.qty < stock ? { ...i, qty: i.qty + 1 } : i);
    if (stock < 1) return list;
    return [...list, { product: p, qty: 1 }];
  }
  function addProdToCheckout(p: ResaleProduct) { setCheckoutProds((prev) => upsertInList(prev, p)); }
  function addToCart(p: ResaleProduct) { setCartItems((prev) => upsertInList(prev, p)); }
  function handleSearchProduct(p: ResaleProduct) {
    if (checkoutClient) addProdToCheckout(p); else addToCart(p);
  }
  function addServiceToCheckout(s: ServiceCatalogItem) {
    setCheckoutExtraServices((prev) => {
      const idx = prev.findIndex((i) => i.service.id === s.id);
      if (idx !== -1) return prev.map((i, j) => j === idx ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { service: s, qty: 1 }];
    });
  }

  // Mede se ainda há aba escondida à direita — a sombra depende disso.
  useEffect(() => {
    const trilho = trilhoRef.current;
    if (!trilho) return;
    const medir = () =>
      setTemMaisAbas(trilho.scrollLeft + trilho.clientWidth < trilho.scrollWidth - 4);
    medir();
    trilho.addEventListener("scroll", medir, { passive: true });
    const ro = new ResizeObserver(medir);
    ro.observe(trilho);
    return () => {
      trilho.removeEventListener("scroll", medir);
      ro.disconnect();
    };
  }, []);

  // ── Atalhos de teclado estilo PDV (apenas na aba Caixa com caixa aberto) ──
  useEffect(() => {
    if (tab !== "caixa" || !canManage || !openSession) return;
    const anyModal =
      receberModal || lojaOpen || svcPickerOpen || manualModal || movementsModal ||
      checkoutPayModal || cartPayModal || closing ||
      !!selling || !!selectedSession || !!reverseTx || !!receiptTx || !!commModal;

    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);

      // Esc: fecha qualquer modal; senão cancela checkout/carrinho.
      if (e.key === "Escape") {
        if (anyModal) {
          e.preventDefault();
          setReceberModal(false); setLojaOpen(false); setSvcPickerOpen(false); setManualModal(false);
          setMovementsModal(false); setCheckoutPayModal(false); setCartPayModal(false);
          setClosing(false); setSelling(null); setSelectedSession(null);
          setReverseTx(null); setReceiptTx(null); setCommModal(null);
        } else if (checkoutClient) {
          e.preventDefault(); setCheckoutClient(null); setCheckoutProds([]); setCheckoutExtraServices([]);
        } else if (cartItems.length > 0) {
          e.preventDefault(); setCartItems([]);
        }
        return;
      }

      // Com modal aberto, não dispara as demais ações.
      if (anyModal) return;

      // "/" foca a busca (exceto enquanto digita em outro campo).
      if (e.key === "/" && !typing) {
        e.preventDefault();
        document.getElementById("caixa-search")?.focus();
        return;
      }

      switch (e.key) {
        case "F2": e.preventDefault(); setReceberModal(true); break;
        case "F3": e.preventDefault(); setManualModal(true); break;
        case "F4": e.preventDefault(); setMovementsModal(true); break;
        case "F8":
          if (!checkoutClient && cartItems.length === 0) { e.preventDefault(); setClosing(true); }
          break;
        case "F9":
          if (checkoutClient && checkoutTotal > 0) { e.preventDefault(); abrirPagamento(); }
          else if (cartItems.length > 0 && cartTotal > 0) { e.preventDefault(); setCartPayModal(true); }
          break;
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    tab, canManage, openSession, checkoutClient, cartItems.length,
    checkoutTotal, cartTotal, contaCheckout, contaFalhou,
    receberModal, lojaOpen, svcPickerOpen, manualModal, movementsModal,
    checkoutPayModal, cartPayModal, closing, selling, selectedSession,
    reverseTx, receiptTx, commModal,
  ]);

  // Estorna uma movimentação (cobrança de atendimento volta para "Receber"; avulso é removido).
  async function reverseTransaction(t: Tx) {
    const { error } = await supabase.rpc("reverse_cash_transaction" as never, { p_tx: t.id } as never);
    if (error) throw error;
    router.refresh();
  }

  // Cobra um atendimento do dia com a forma de pagamento (e desconto/splits) escolhidos.
  async function chargeAppointment(
    apptId: string,
    payment: string,
    discount: number,
    splits?: { method: string; amount: number }[],
    rewardId?: string | null,
    uso?: { saldo: number; troco: number },
    coberto?: number,
  ) {
    await chargeAppointmentRpc(supabase, apptId, payment, discount, splits, rewardId, uso, coberto);
    router.refresh();
  }

  // Adiciona um serviço extra ao atendimento (soma no total_price; comissão é
  // calculada normalmente quando o atendimento for finalizado).
  async function addAppointmentService(appointmentId: string, serviceId: string) {
    await addAppointmentServiceRpc(supabase, appointmentId, serviceId);
  }

  // Vende um produto de revenda (entrada + baixa de estoque, sem comissão).
  async function sellProduct(productId: string, qty: number, payment: string) {
    if (!openSession) throw new Error("Caixa fechado.");
    const { error } = await supabase.rpc("cash_sell_product" as never, {
      p_session: openSession.id,
      p_product: productId,
      p_qty: qty,
      p_payment_method: payment,
    } as never);
    if (error) throw error;
    router.refresh();
  }

  async function loadOlderSessions() {
    const last = pastSessions[pastSessions.length - 1];
    if (!last?.closed_at) return;
    setLoadingSessions(true);
    setSessionsErr(false);
    const PAGE = 20;
    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("salon_id", salonId)
      .not("closed_at", "is", null)
      .lt("closed_at", last.closed_at)
      .order("closed_at", { ascending: false })
      .limit(PAGE);
    if (error) { setSessionsErr(true); setLoadingSessions(false); return; }
    const rows = data ?? [];
    const missing = new Set<string>();
    for (const r of rows) {
      for (const id of [r.opened_by, r.closed_by]) if (id && !sessionNames[id]) missing.add(id);
    }
    if (missing.size > 0) {
      const { data: ops } = await supabase
        .from("salon_members")
        .select("profile_id, display_name, profiles(full_name)")
        .eq("salon_id", salonId)
        .in("profile_id", Array.from(missing));
      const found: Record<string, string> = {};
      for (const o of ops ?? []) {
        if (o.profile_id) found[o.profile_id] = o.display_name ?? (o.profiles as { full_name?: string } | null)?.full_name ?? "—";
      }
      setOlderNames((prev) => ({ ...prev, ...found }));
    }
    setOlderSessions((prev) => [...prev, ...rows]);
    setHasMoreSessions(rows.length === PAGE);
    setLoadingSessions(false);
  }

  // ── histórico de diferenças de caixa (base para os narradores de Caixa/Histórico) ──
  const sessionsWithDiff = closedSessions.filter((s) => s.difference != null);
  const historicalAvgAbsDiff = sessionsWithDiff.length > 0
    ? sessionsWithDiff.reduce((s, x) => s + Math.abs(Number(x.difference)), 0) / sessionsWithDiff.length
    : 0;
  const shortfalls = sessionsWithDiff.filter((s) => Number(s.difference) < -0.01);

  const opening0 = openSession ? Number(openSession.opening_amount) : 0;

  // Sangria/Suprimento movem dinheiro físico mas NÃO são receita/despesa: ficam fora do resultado.
  const isCashMove = (x: Tx) => x.category === "sangria" || x.category === "suprimento";

  // totais por forma de pagamento (entradas reais — exclui movimentações de gaveta)
  const sumBy = (t: "income" | "expense", m: string) =>
    transactions.filter((x) => x.type === t && !isCashMove(x) && (x.payment_method ?? "dinheiro") === m).reduce((a, x) => a + Number(x.amount), 0);
  const incomeByMethod = {
    dinheiro: sumBy("income", "dinheiro"),
    pix: sumBy("income", "pix"),
    debito: sumBy("income", "debito"),
    credito: sumBy("income", "credito"),
    cartao: sumBy("income", "cartao"), // legado
  };
  // Cobrança paga com saldo ou sinal não soma: esse dinheiro entrou no dia em que foi recebido.
  const totalIncome = transactions.filter((x) => x.type === "income" && !isCashMove(x) && !jaRecebidoAntes(x.payment_method)).reduce((a, x) => a + Number(x.amount), 0);
  const totalExpense = transactions.filter((x) => x.type === "expense" && !isCashMove(x)).reduce((a, x) => a + Number(x.amount), 0);

  // movimentações de gaveta (afetam só o dinheiro físico)
  const suprimentoTotal = transactions.filter((x) => x.category === "suprimento").reduce((a, x) => a + Number(x.amount), 0);
  const sangriaTotal = transactions.filter((x) => x.category === "sangria").reduce((a, x) => a + Number(x.amount), 0);

  // dinheiro físico esperado na gaveta = abertura + TODAS entradas dinheiro - TODAS saídas dinheiro (inclui sangria/suprimento)
  const cashIn = transactions.filter((x) => x.type === "income" && (x.payment_method ?? "dinheiro") === "dinheiro").reduce((a, x) => a + Number(x.amount), 0);
  const cashOut = transactions.filter((x) => x.type === "expense" && (x.payment_method ?? "dinheiro") === "dinheiro").reduce((a, x) => a + Number(x.amount), 0);
  const expectedCash = opening0 + cashIn - cashOut;

  async function openCash() {
    setBusy(true);
    setErr(null);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("cash_sessions").insert({
      salon_id: salonId,
      opening_amount: parseFloat(opening.replace(",", ".")) || 0,
      opened_by: user?.id ?? null,
    });
    setBusy(false);
    if (error) { setErr("Não foi possível abrir o caixa. Tente novamente."); return; }
    router.refresh();
  }

  // Reabre o último caixa fechado (se não houver caixa aberto).
  async function reopenSession(sessionId: string) {
    const { error } = await supabase.rpc("reopen_cash_session" as never, { p_session: sessionId } as never);
    if (error) throw error;
    router.refresh();
  }

  // Lançamento manual avulso (entrada/saída/sangria/suprimento) — usado pelo ManualModal.
  async function launchManual(t: "income" | "expense", amt: number, m: string, d: string, category?: string) {
    if (!openSession || amt <= 0) return;
    const { error } = await supabase.from("cash_transactions").insert({
      salon_id: salonId,
      session_id: openSession.id,
      type: t,
      amount: amt,
      description: d || null,
      payment_method: m,
      category: category || null,
    });
    if (error) throw error;
    router.refresh();
  }

  return (
    <div className="space-y-6 zl-fade isolate min-h-full flex flex-col">
      <div>
        <h1 className="font-display text-2xl font-bold">Caixa & Comissões</h1>
        <p className="text-muted-foreground text-sm">Controle financeiro do salão.</p>
      </div>

      {err && (
        <div role="alert" className="flex items-center gap-2 rounded-[var(--radius)] border border-red-300 bg-red-50 text-red-700 p-3 text-sm">
          <X aria-hidden className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      <div className="relative border-b border-border">
        {temMaisAbas && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent"
          />
        )}
        <div
          ref={trilhoRef}
          role="tablist"
          aria-label="Seções do financeiro"
          onKeyDown={tablistKeys(allowedTabs, tab, setTab)}
          className="flex gap-1 overflow-x-auto no-scrollbar"
        >
        {allowedTabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`aba-fin-${t}`}
            aria-selected={tab === t}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className={`shrink-0 whitespace-nowrap border-b-2 -mb-px px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${
              tab === t
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "caixa" ? "Caixa" : t === "historico" ? "Caixas anteriores" : t === "comissoes" ? "Comissões" : "Fixos"}
          </button>
        ))}
        </div>
      </div>

      {tab === "caixa" && (
        <div className="space-y-5 flex-1 flex flex-col min-h-0">
          {!openSession ? (
            <Card className="p-6">
              <Wallet className="h-8 w-8 text-primary" />
              <h2 className="font-display text-lg font-semibold mt-3">Caixa fechado</h2>
              <p className="text-sm text-muted-foreground mt-1">Abra o caixa para registrar movimentações.</p>
              {canManage && (
                <div className="flex items-end gap-3 mt-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="op">Valor de abertura (R$)</Label>
                    <Input id="op" value={opening} onChange={(e) => setOpening(e.target.value)} className="w-40" />
                  </div>
                  <Button onClick={openCash} disabled={busy}>
                    {busy && <CircleNotch className="h-4 w-4 animate-spin" />} <LockOpen className="h-4 w-4" /> Abrir caixa
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <>
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <LockOpen className="h-3.5 w-3.5 text-emerald-600" />
                {openSession.opened_by && operatorNames[openSession.opened_by] && (
                  <><strong className="font-medium text-foreground">{operatorNames[openSession.opened_by]}</strong> · </>
                )}
                Caixa aberto em {formatDate(openSession.opened_at)} às {formatTime(openSession.opened_at)}
              </p>
              {canManage && (
                <>
                  {/* Barra de busca unificada: cliente ou produto */}
                  <SearchBar
                    receivable={receivable}
                    products={resaleProducts}
                    onSelectClient={startCheckout}
                    onSelectProduct={handleSearchProduct}
                  />

                  {/* Mobile: ações em linha horizontal logo abaixo da busca */}
                  <div className="flex items-stretch gap-1.5 lg:hidden">
                    <CaixaBar
                      orientation="horizontal"
                      receivableCount={receivable.length}
                      txCount={transactions.length}
                      inCheckout={!!checkoutClient}
                      onReceber={() => setReceberModal(true)}
                      onLancar={() => setManualModal(true)}
                      onHistorico={() => setMovementsModal(true)}
                      onFechar={() => setClosing(true)}
                    />
                  </div>

                  <div className="flex gap-4 flex-1 min-h-0">
                    {/* Zona de trabalho: checkout/carrinho/estado vazio */}
                    <div className="flex-1 min-w-0 flex flex-col">
                      {checkoutClient ? (
                        <CheckoutScreen
                          client={checkoutClient}
                          prods={checkoutProds}
                          onAddProd={() => setLojaOpen(true)}
                          onChangeQty={(id, qty) =>
                            setCheckoutProds((p) => p.map((i) => i.product.id === id ? { ...i, qty } : i))
                          }
                          onRemoveProd={(id) =>
                            setCheckoutProds((p) => p.filter((i) => i.product.id !== id))
                          }
                          extraServices={checkoutExtraServices}
                          onAddService={() => setSvcPickerOpen(true)}
                          onChangeServiceQty={(id, qty) =>
                            setCheckoutExtraServices((p) => p.map((i) => i.service.id === id ? { ...i, qty } : i))
                          }
                          onRemoveService={(id) =>
                            setCheckoutExtraServices((p) => p.filter((i) => i.service.id !== id))
                          }
                          onCancel={cancelCheckout}
                          onConclude={abrirPagamento}
                          total={checkoutTotal}
                          cobertura={contaCheckout?.cobertura ?? null}
                        />
                      ) : cartItems.length > 0 ? (
                        <CartTable
                          items={cartItems}
                          total={cartTotal}
                          onChangeQty={(id, qty) =>
                            setCartItems((p) => p.map((i) => i.product.id === id ? { ...i, qty } : i))
                          }
                          onRemove={(id) => setCartItems((p) => p.filter((i) => i.product.id !== id))}
                          onClear={() => setCartItems([])}
                          onConclude={() => setCartPayModal(true)}
                        />
                      ) : receivable.length > 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-8">
                          <strong className="font-medium text-foreground">{receivable.length}</strong>{" "}
                          cliente{receivable.length > 1 ? "s" : ""} aguardando —{" "}
                          busque pelo nome ou toque em <strong className="font-medium text-foreground">Receber</strong>.
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground text-center py-8">Nenhum cliente aguardando. Use a busca para vender produtos.</p>
                      )}
                    </div>

                    {/* Desktop: trilha de ações vertical à direita (lado oposto à sidebar) */}
                    <aside className="hidden lg:flex shrink-0 sticky top-0 flex-col gap-1.5 self-start">
                      <CaixaBar
                        receivableCount={receivable.length}
                        txCount={transactions.length}
                        inCheckout={!!checkoutClient}
                        onReceber={() => setReceberModal(true)}
                        onLancar={() => setManualModal(true)}
                        onHistorico={() => setMovementsModal(true)}
                        onFechar={() => setClosing(true)}
                      />
                    </aside>
                  </div>
                </>
              )}
            </>
          )}

        </div>
      )}

      {tab === "historico" && (
        <div className="space-y-3">
          {sessionsWithDiff.length >= 3 && (() => {
            let dominantOperator: string | null = null;
            if (shortfalls.length >= 2) {
              const counts = new Map<string, number>();
              for (const s of shortfalls) {
                if (!s.closed_by) continue;
                counts.set(s.closed_by, (counts.get(s.closed_by) ?? 0) + 1);
              }
              const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
              if (top && top[1] / shortfalls.length >= 0.6) dominantOperator = operatorNames[top[0]] ?? null;
            }
            const avgShortfall = shortfalls.length > 0
              ? shortfalls.reduce((s, x) => s + Math.abs(Number(x.difference)), 0) / shortfalls.length
              : 0;
            const lines = shortfalls.length === 0
              ? [`Seus últimos ${sessionsWithDiff.length} fechamentos bateram certo (ou só tiveram sobra) — nenhuma falta de caixa no período.`]
              : [];
            const alert = shortfalls.length >= 2
              ? `Nos últimos ${sessionsWithDiff.length} fechamentos, houve falta de caixa em ${shortfalls.length} deles, média de ${formatBRL(avgShortfall)}.` +
                (dominantOperator ? ` A maioria aconteceu com ${dominantOperator} no fechamento.` : "")
              : undefined;
            return <Narrator lines={lines} alert={alert} />;
          })()}
          {closedSessions.length === 0 ? (
            <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
              <ClockCounterClockwise className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">Nenhum caixa fechado ainda.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <div aria-hidden className={`hidden px-3.5 text-xs font-medium text-muted-foreground ${SESSION_COLS}`}>
                <span />
                <span>Fechado em</span>
                <span className="text-right">Abertura</span>
                <span className="text-right">Esperado</span>
                <span className="text-right">Contado</span>
                <span className="text-right">Resultado</span>
              </div>
              {pastSessions.map((s) => {
                const diff = s.difference == null ? null : Number(s.difference);
                return (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSession(s)}
                    className={`w-full text-left flex items-center gap-3 rounded-[var(--radius)] border border-border bg-card p-3.5 hover:bg-muted/40 transition ${SESSION_COLS}`}
                  >
                    <ChartBar className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">
                        {s.closed_at ? new Date(s.closed_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                      </p>
                      <p className="text-xs text-muted-foreground sm:hidden">
                        Abertura {formatBRL(Number(s.opening_amount))}
                        {s.expected_amount != null && <> · Esperado {formatBRL(Number(s.expected_amount))}</>}
                        {s.closing_amount != null && <> · Contado {formatBRL(Number(s.closing_amount))}</>}
                      </p>
                    </div>
                    <span className="hidden sm:block text-sm tabular-nums text-right">{formatBRL(Number(s.opening_amount))}</span>
                    <span className="hidden sm:block text-sm tabular-nums text-right">
                      {s.expected_amount != null ? formatBRL(Number(s.expected_amount)) : <span className="text-muted-foreground">—</span>}
                    </span>
                    <span className="hidden sm:block text-sm tabular-nums text-right">
                      {s.closing_amount != null ? formatBRL(Number(s.closing_amount)) : <span className="text-muted-foreground">—</span>}
                    </span>
                    {diff == null ? (
                      <span className="hidden sm:block text-right text-sm text-muted-foreground">—</span>
                    ) : (
                      <span className={`justify-self-end text-xs font-semibold rounded-full px-2.5 py-1 shrink-0 tabular-nums ${
                        diff === 0 ? "bg-muted text-muted-foreground"
                        : diff > 0 ? "bg-emerald-500/12 text-emerald-600"
                        : "bg-red-500/12 text-red-600"
                      }`}>
                        {diff === 0 ? "Conferido" : `${diff > 0 ? "Sobra" : "Falta"} ${formatBRL(Math.abs(diff))}`}
                      </span>
                    )}
                  </button>
                );
              })}
              {hasMoreSessions && (
                <div className="pt-2 text-center">
                  <Button variant="outline" onClick={loadOlderSessions} disabled={loadingSessions}>
                    {loadingSessions && <CircleNotch className="h-4 w-4 animate-spin" />} Ver caixas mais antigos
                  </Button>
                  {sessionsErr && <p role="alert" className="mt-2 text-xs text-red-600">Não foi possível carregar. Tente de novo.</p>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal de fechamento com conferência */}
      <AnimatePresence>
        {closing && openSession && (
          <CloseModal
            key="close"
            expectedCash={expectedCash}
            incomeByMethod={incomeByMethod}
            totalIncome={totalIncome}
            totalExpense={totalExpense}
            openingAmount={opening0}
            suprimentoTotal={suprimentoTotal}
            sangriaTotal={sangriaTotal}
            salon={salon}
            openedBy={openSession?.opened_by ? (operatorNames[openSession.opened_by] ?? null) : null}
            openedAt={openSession?.opened_at ?? null}
            historicalAvgAbsDiff={historicalAvgAbsDiff}
            historicalCount={sessionsWithDiff.length}
            entries={transactions.map((t) => ({
              createdAt: t.created_at,
              description: t.description ?? "",
              amount: Number(t.amount),
              type: t.type as "income" | "expense",
              method: t.payment_method,
              category: t.category,
            }))}
            onClose={() => { setClosing(false); router.refresh(); }}
            onConfirm={async (counted) => {
              const { data: { user } } = await supabase.auth.getUser();
              const { error } = await supabase
                .from("cash_sessions")
                .update({
                  closed_at: new Date().toISOString(),
                  closing_amount: counted,
                  expected_amount: expectedCash,
                  difference: counted - expectedCash,
                  closed_by: user?.id ?? null,
                })
                .eq("id", openSession.id);
              if (error) return false;
              return true;
            }}
          />
        )}
      </AnimatePresence>

      {/* Cupom não fiscal */}
      <AnimatePresence>
        {receiptTx && (
          <ReceiptModal key="receipt" tx={receiptTx} salon={salon} onClose={() => setReceiptTx(null)} />
        )}
      </AnimatePresence>

      {/* Modal: lista de clientes a receber (PDV) */}
      <AnimatePresence>
        {receberModal && (
          <ReceberModal
            key="receber"
            receivable={receivable}
            onPick={startCheckout}
            onClose={() => setReceberModal(false)}
          />
        )}
      </AnimatePresence>

      {/* Modal: pagamento do carrinho avulso (produtos sem cliente) */}
      <AnimatePresence>
        {cartPayModal && cartItems.length > 0 && (
          <PaymentPickerModal
            key="cart-pay"
            title="Venda de produtos"
            subtitle={cartItems.map((i) => `${i.product.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}
            total={cartTotal}
            confirmLabel="Cobrar"
            onClose={() => setCartPayModal(false)}
            onConfirm={async (pay) => {
              for (const item of cartItems) {
                await sellProduct(item.product.id, item.qty, pay);
              }
              showToast(`✓ ${formatBRL(cartTotal)} recebido`);
              setCartItems([]);
              setCartPayModal(false);
            }}
          />
        )}
      </AnimatePresence>

      {/* Modal: pagamento do checkout PDV (serviços + produtos) */}
      <AnimatePresence>
        {checkoutPayModal && checkoutClient && contaCheckout && (
          <PaymentPickerModal
            key="checkout-pay"
            title={checkoutClient.client}
            subtitle={[
              ...checkoutClient.services,
              ...checkoutExtraServices.map((i) => `${i.service.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`),
              ...checkoutProds.map((i) => i.product.name),
            ].join(", ")}
            total={checkoutTotal}
            confirmLabel="Receber"
            allowDiscount={canDiscount && checkoutProds.length === 0}
            maxDiscountPercent={maxDiscountPercent}
            allowSplit={checkoutProds.length === 0}
            conta={contaCheckout}
            servicos={Number(checkoutClient.total) + checkoutSvcTotal}
            vales={
              valesCheckout?.appt === checkoutClient.id
                ? valesParaCobranca(
                    valesCheckout.vales,
                    // % vale sobre os serviços; produtos são vendidos à parte.
                    Math.max(0, Number(checkoutClient.total) + checkoutSvcTotal - Number(contaCheckout.cobertura?.covered ?? 0)),
                    checkoutExtraServices.map((i) => ({ service_id: i.service.id, price: Number(i.service.price) })),
                    contaCheckout.cobertura?.lines,
                  )
                : []
            }
            onClose={() => setCheckoutPayModal(false)}
            onConfirm={async (pay, discount, splits, rewardId, uso, coberto) => {
              for (const item of checkoutExtraServices) {
                for (let i = 0; i < item.qty; i++) {
                  await addAppointmentService(checkoutClient.id, item.service.id);
                }
              }
              await chargeAppointment(checkoutClient.id, pay, discount, splits, rewardId, uso, coberto);
              for (const item of checkoutProds) {
                await sellProduct(item.product.id, item.qty, pay);
              }
              showToast(`✓ Conta de ${checkoutClient.client} fechada`);
              cancelCheckout();
              setCheckoutPayModal(false);
            }}
          />
        )}
      </AnimatePresence>

      {/* Vender produto (quantidade + forma de pagamento) */}
      <AnimatePresence>
        {selling && (
          <SellProductModal
            key="sell"
            product={selling}
            onClose={() => setSelling(null)}
            onConfirm={async (qty, pay) => { await sellProduct(selling.id, qty, pay); showToast(`✓ ${selling.name} vendido`); setSelling(null); }}
          />
        )}
      </AnimatePresence>

      {/* Loja (venda de produto com busca) */}
      <AnimatePresence>
        {lojaOpen && (
          <LojaModal
            key="loja"
            products={resaleProducts}
            onPick={(p) => { setLojaOpen(false); checkoutClient ? addProdToCheckout(p) : setSelling(p); }}
            onClose={() => setLojaOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Serviço extra (busca no catálogo do salão) */}
      <AnimatePresence>
        {svcPickerOpen && checkoutClient && (
          <ServicePickerModal
            key="svc-picker"
            services={services}
            onPick={(s) => { setSvcPickerOpen(false); addServiceToCheckout(s); }}
            onClose={() => setSvcPickerOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Lançamento manual */}
      <AnimatePresence>
        {manualModal && (
          <ManualModal
            key="manual"
            onClose={() => setManualModal(false)}
            onLaunch={launchManual}
          />
        )}
      </AnimatePresence>

      {/* Todas as movimentações */}
      <AnimatePresence>
        {movementsModal && (
          <MovementsModal
            key="movs"
            transactions={transactions}
            onReceipt={(t) => { setMovementsModal(false); setReceiptTx(t); }}
            onReverse={canManage ? (t) => { setMovementsModal(false); setReverseTx(t); } : undefined}
            onClose={() => setMovementsModal(false)}
          />
        )}
      </AnimatePresence>

      {/* Confirmação de estorno */}
      <AnimatePresence>
        {reverseTx && (
          <ReverseModal
            key="reverse"
            tx={reverseTx}
            onClose={() => setReverseTx(null)}
            onConfirm={async () => {
              await reverseTransaction(reverseTx);
              showToast("✓ Movimentação estornada");
              setReverseTx(null);
            }}
          />
        )}
      </AnimatePresence>

      {/* Relatório de sessão fechada */}
      <AnimatePresence>
        {selectedSession && (
          <SessionDetailModal
            key="session-detail"
            session={selectedSession}
            salon={salon}
            operatorNames={sessionNames}
            canReopen={canManage && !openSession && selectedSession.id === closedSessions[0]?.id}
            onReopen={async () => {
              await reopenSession(selectedSession.id);
              showToast("✓ Caixa reaberto");
              setSelectedSession(null);
            }}
            onClose={() => setSelectedSession(null)}
          />
        )}
      </AnimatePresence>

      {/* Detalhe / pagamento de comissão */}
      <AnimatePresence>
        {commModal && (
          <CommissionModal
            key="comm"
            salonId={salonId}
            comm={commModal}
            period={period}
            salon={salon}
            canPay={canPayCommission}
            cashOpen={!!openSession}
            onClose={() => setCommModal(null)}
            onPaid={() => { setCommModal(null); router.refresh(); }}
          />
        )}
      </AnimatePresence>

      {tab === "comissoes" && (
        <div className="space-y-4">
          {commissions.length > 0 && (() => {
            const top = commissions[0];
            const totalOutstanding = commissions.reduce((s, c) => s + Math.max(0, c.earned - c.paid), 0);
            const lines = [`Destaque do período: ${top.name}, com ${formatBRL(top.earned)} em comissão apurada.`];
            const alert = totalOutstanding > 0.01
              ? `Você tem ${formatBRL(totalOutstanding)} em comissões apuradas e ainda não pagas neste período.`
              : undefined;
            return <Narrator lines={lines} alert={alert} />;
          })()}
          {/* Navegação de período */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Comissões dos atendimentos concluídos no período.
            </p>
            <div className="flex items-center gap-1">
              <Link
                href={`${pathname}?tab=comissoes&cmes=${period.prevCmes}`}
                className="h-9 w-9 flex items-center justify-center rounded-[var(--radius)] border border-border hover:bg-muted transition"
              >
                <CaretLeft className="h-4 w-4" />
              </Link>
              <span className="text-sm font-medium px-2 min-w-[120px] text-center capitalize">{period.label}</span>
              <Link
                href={`${pathname}?tab=comissoes&cmes=${period.nextCmes}`}
                className="h-9 w-9 flex items-center justify-center rounded-[var(--radius)] border border-border hover:bg-muted transition"
              >
                <CaretRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {commissions.length === 0 ? (
            <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
              <Percent className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">Nenhuma comissão apurada no período.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {commissions.map((c) => {
                const outstanding = Math.max(0, c.earned - c.paid);
                const settled = outstanding < 0.01;
                return (
                  <button
                    key={c.member_id}
                    onClick={() => setCommModal(c)}
                    className="w-full text-left flex items-center gap-3 rounded-[var(--radius)] border border-border bg-card p-4 hover:bg-muted/40 transition"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Apurado {formatBRL(c.earned)}
                        {c.paid > 0 && <> · Pago {formatBRL(c.paid)}</>}
                      </p>
                    </div>
                    {settled ? (
                      <span className="text-xs font-medium rounded-full bg-emerald-500/12 text-emerald-600 px-2.5 py-1 flex items-center gap-1 shrink-0">
                        <Check className="h-3.5 w-3.5" /> Pago
                      </span>
                    ) : (
                      <span className="font-semibold text-primary text-sm shrink-0">{formatBRL(outstanding)}</span>
                    )}
                    <CaretRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            Toque em um profissional para ver o detalhe por serviço, gerar comprovante e pagar. Ao pagar, o valor entra como saída no caixa (se aberto).
          </p>
        </div>
      )}

      {tab === "fixos" && (
        <FixedCostsPanel
          salonId={salonId}
          fixedCosts={fixedCosts}
          chairRentals={chairRentals}
          activePackages={activePackages}
          lastMonthRevenue={lastMonthRevenue}
          lastMonthLabel={lastMonthLabel}
        />
      )}

      {/* Toast de sucesso */}
      <AnimatePresence>
        {toast && (
          <div className="fixed bottom-6 max-lg:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-lg whitespace-nowrap">
            <Check className="h-4 w-4 text-emerald-400 shrink-0" /> {toast}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─────────── Caixa: tiles de ação, linha de movimentação e modais ─────────── */
function ActionTile({
  icon: Icon, label, badge, active, onClick,
}: { icon: React.ElementType; label: string; badge?: number; active?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative flex flex-col items-center justify-center gap-1.5 rounded-[var(--radius)] border p-4 transition ${
        active ? "border-primary bg-primary/5" : "border-border bg-card hover:border-foreground/20"
      }`}
    >
      {badge != null && badge > 0 && (
        <span className="absolute top-1.5 right-1.5 text-[10px] font-bold rounded-full bg-primary text-primary-foreground min-w-[18px] h-[18px] px-1 grid place-items-center">{badge}</span>
      )}
      <Icon className="h-5 w-5 text-primary" />
      <span className="text-xs font-medium">{label}</span>
    </button>
  );
}

/* ── Barra de ações do PDV ──
   Vertical (desktop): trilha compacta estilo caixa de mercado — a tecla de
   função (F2/F3…) é o elemento em destaque, como no teclado de um PDV.
   Horizontal (mobile): tabs compactas com ícone, dividindo a largura. */
function CaixaBar({
  receivableCount, txCount, inCheckout, onReceber, onLancar, onHistorico, onFechar,
  orientation = "vertical",
}: {
  receivableCount: number; txCount: number; inCheckout: boolean;
  onReceber: () => void; onLancar: () => void; onHistorico: () => void; onFechar: () => void;
  orientation?: "vertical" | "horizontal";
}) {
  const actions: { icon: React.ElementType; label: string; key: string; badge?: number; onClick: () => void; highlight?: boolean }[] = [
    { icon: Users,                 label: "Receber",   key: "F2", badge: receivableCount || undefined, onClick: onReceber,   highlight: inCheckout },
    { icon: Plus,                  label: "Lançar",    key: "F3",                                      onClick: onLancar },
    { icon: ClockCounterClockwise, label: "Histórico", key: "F4", badge: txCount || undefined,         onClick: onHistorico },
  ];

  // ── Mobile: barra horizontal (ícone + rótulo, dividindo a largura) ──
  if (orientation === "horizontal") {
    return (
      <>
        {actions.map((a) => (
          <button
            key={a.label}
            onClick={a.onClick}
            title={a.label}
            className={`relative flex-1 flex flex-col items-center justify-center gap-1 rounded-[var(--radius)] border py-2.5 transition ${
              a.highlight ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-muted/60"
            }`}
          >
            {a.badge !== undefined && a.badge > 0 && (
              <span className="absolute top-1 right-1 text-[9px] font-bold rounded-full bg-primary text-primary-foreground min-w-[14px] h-3.5 px-1 grid place-items-center leading-none">
                {a.badge > 9 ? "9+" : a.badge}
              </span>
            )}
            <a.icon className="h-4 w-4 text-primary" />
            <span className="text-[10px] font-medium leading-none mt-0.5 text-muted-foreground">{a.label}</span>
          </button>
        ))}
        <div className="w-px self-stretch bg-border" />
        <button
          onClick={onFechar}
          title="Fechar caixa"
          className="group relative flex-1 flex flex-col items-center justify-center gap-1 rounded-[var(--radius)] border border-border bg-card py-2.5 transition hover:border-red-300 hover:bg-red-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Lock className="h-4 w-4 text-muted-foreground group-hover:text-red-500" />
          <span className="text-[10px] font-medium leading-none mt-0.5 text-muted-foreground group-hover:text-red-500">Fechar</span>
        </button>
      </>
    );
  }

  // ── Desktop: trilha vertical, tecla de função em destaque (keycap) ──
  const keycap = "grid place-items-center h-5 min-w-[26px] px-1 rounded border text-[11px] font-mono font-bold leading-none transition-colors";
  return (
    <>
      {actions.map((a) => (
        <button
          key={a.label}
          onClick={a.onClick}
          title={`${a.label} (${a.key})`}
          className={`group relative flex w-14 flex-col items-center justify-center gap-1 rounded-md border py-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
            a.highlight ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/40 hover:bg-muted/50"
          }`}
        >
          {a.badge !== undefined && a.badge > 0 && (
            <span className="absolute -top-1.5 -right-1.5 text-[9px] font-bold rounded-full bg-primary text-primary-foreground min-w-[16px] h-4 px-1 grid place-items-center leading-none ring-2 ring-background">
              {a.badge > 9 ? "9+" : a.badge}
            </span>
          )}
          <span className={`${keycap} border-border bg-muted text-foreground/75 group-hover:border-primary/50 group-hover:text-primary`}>{a.key}</span>
          <span className="text-[10px] font-semibold leading-none text-muted-foreground group-hover:text-foreground">{a.label}</span>
        </button>
      ))}
      <div className="h-px w-full bg-border my-0.5" />
      <button
        onClick={onFechar}
        title="Fechar caixa (F8)"
        className="group relative flex w-14 flex-col items-center justify-center gap-1 rounded-md border border-border bg-card py-2 transition hover:border-red-300 hover:bg-red-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <span className={`${keycap} border-border bg-muted text-foreground/75 group-hover:border-red-300 group-hover:text-red-500`}>F8</span>
        <span className="text-[10px] font-semibold leading-none text-muted-foreground group-hover:text-red-500">Fechar</span>
      </button>
    </>
  );
}

/* ── Modal: lista de clientes a receber ── */
function ReceberModal({
  receivable, onPick, onClose,
}: { receivable: Receivable[]; onPick: (r: Receivable) => void; onClose: () => void }) {
  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-sm mx-auto max-h-[80vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <h3 className="font-display text-lg font-bold flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> A receber hoje
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-4 overflow-auto">
          {receivable.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhum cliente a receber agora.</p>
          ) : (
            <div className="space-y-2">
              {receivable.map((r) => {
                const wait = waitMinutes(r.time);
                return (
                  <button key={r.id} onClick={() => onPick(r)}
                    className="w-full text-left flex items-center gap-3 rounded-[var(--radius)] border border-border p-3.5 hover:border-primary hover:bg-primary/5 transition">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm">{r.client}</p>
                      {r.services.length > 0 && (
                        <p className="text-xs text-muted-foreground truncate mt-0.5">{r.services.join(", ")}</p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-semibold text-sm text-primary tabular-nums">{formatBRL(Math.max(0, Number(r.total) - Number(r.covered ?? 0)))}</span>
                      {Number(r.covered ?? 0) > 0 && <span className="text-[10px] font-medium text-emerald-700">Clube ou pacote</span>}
                      <span className="text-[11px] text-muted-foreground">{r.time}</span>
                      {wait !== null && wait > 0 && (
                        <span className="text-[10px] bg-amber-500/10 text-amber-700 rounded-full px-1.5 py-0.5 font-medium">
                          {wait} min
                        </span>
                      )}
                      {wait !== null && wait <= 0 && (
                        <span className="text-[10px] bg-emerald-500/10 text-emerald-700 rounded-full px-1.5 py-0.5 font-medium">
                          No horário
                        </span>
                      )}
                    </div>
                    <CaretRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </MotionModal>
  );
}

/* ── Barra de busca unificada: clientes + produtos ── */
function SearchBar({
  receivable, products, onSelectClient, onSelectProduct,
}: {
  receivable: Receivable[];
  products: ResaleProduct[];
  onSelectClient: (r: Receivable) => void;
  onSelectProduct: (p: ResaleProduct) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const lq = q.toLowerCase().trim();
  const matchClients  = lq ? receivable.filter((r) => r.client.toLowerCase().includes(lq))  : [];
  const matchProducts = lq ? products.filter((p) => p.name.toLowerCase().includes(lq)).slice(0, 6) : [];
  const hasResults = matchClients.length > 0 || matchProducts.length > 0;

  useEffect(() => {
    function down(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, []);

  function pick(fn: () => void) { fn(); setQ(""); setOpen(false); }

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <input
          id="caixa-search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => { if (q) setOpen(true); }}
          // O placeholder some assim que a pessoa digita — não serve de nome.
          aria-label="Buscar cliente ou produto"
          placeholder="Buscar cliente ou produto… (/)"
          className="w-full h-10 pl-9 pr-4 rounded-[var(--radius)] border border-border bg-card text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
        />
      </div>

      {open && lq && (
        <div className="absolute top-full left-0 right-0 z-30 mt-1 rounded-[var(--radius)] border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden max-h-72 overflow-y-auto">
          {!hasResults ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum resultado para &ldquo;{q}&rdquo;.</p>
          ) : (
            <>
              {matchClients.length > 0 && (
                <>
                  <p className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Clientes
                  </p>
                  {matchClients.map((r) => {
                    const wait = waitMinutes(r.time);
                    return (
                      <button key={r.id} onClick={() => pick(() => onSelectClient(r))}
                        className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-muted/60 transition text-left">
                        <Users className="h-4 w-4 text-primary shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{r.client}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {r.services.join(", ")} · {r.time}
                            {wait !== null && wait > 0 ? ` · ${wait} min de espera` : ""}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-primary tabular-nums shrink-0">
                          {formatBRL(Math.max(0, Number(r.total) - Number(r.covered ?? 0)))}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
              {matchClients.length > 0 && matchProducts.length > 0 && (
                <div className="border-t border-border my-1 mx-3" />
              )}
              {matchProducts.length > 0 && (
                <>
                  <p className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Produtos
                  </p>
                  {matchProducts.map((p) => (
                    <button key={p.id} onClick={() => pick(() => onSelectProduct(p))}
                      disabled={Number(p.quantity) < 1}
                      className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-muted/60 disabled:opacity-50 disabled:hover:bg-transparent transition text-left">
                      <Stack className="h-4 w-4 text-primary shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{p.name}</p>
                        <p className="text-xs text-muted-foreground">{Number(p.quantity) < 1 ? "Sem estoque" : `${Number(p.quantity)} em estoque`}</p>
                      </div>
                      <span className="text-sm font-semibold text-primary tabular-nums shrink-0">
                        {formatBRL(Number(p.sale_price))}
                      </span>
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Carrinho de produtos avulso (sem cliente vinculado) ── */
function CartTable({
  items, total, onChangeQty, onRemove, onClear, onConclude,
}: {
  items: { product: ResaleProduct; qty: number }[];
  total: number;
  onChangeQty: (id: string, qty: number) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onConclude: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">Carrinho</p>
        <button onClick={onClear}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-red-600 transition">
          <X className="h-3.5 w-3.5" /> Limpar
        </button>
      </div>

      <Card className="p-0 overflow-hidden divide-y divide-border">
        {items.map((item) => (
          <div key={item.product.id} className="flex items-center gap-2 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{item.product.name}</p>
              <p className="text-xs text-muted-foreground">{formatBRL(Number(item.product.sale_price))} × un.</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => item.qty > 1 && onChangeQty(item.product.id, item.qty - 1)}
                disabled={item.qty <= 1}
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-sm font-medium w-5 text-center tabular-nums">{item.qty}</span>
              <button
                onClick={() => onChangeQty(item.product.id, item.qty + 1)}
                disabled={item.qty >= Number(item.product.quantity)}
                aria-label="Mais um"
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <span className="text-sm font-semibold tabular-nums w-16 text-right shrink-0">
              {formatBRL(Number(item.product.sale_price) * item.qty)}
            </span>
            <button onClick={() => onRemove(item.product.id)}
              className="h-6 w-6 grid place-items-center text-muted-foreground hover:text-red-600 transition shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <div className="flex items-center justify-between px-4 py-3.5 bg-secondary/60">
          <span className="font-medium text-sm">Total</span>
          <span className="font-display text-xl font-bold text-primary tabular-nums">{formatBRL(total)}</span>
        </div>
      </Card>

      <Button onClick={onConclude} className="w-full" size="lg">
        <Check className="h-4 w-4" /> Concluir — {formatBRL(total)}
      </Button>
    </div>
  );
}

/* ── Tela de checkout PDV (inline na página) ── */
function CheckoutScreen({
  client, prods, onAddProd, onChangeQty, onRemoveProd,
  extraServices, onAddService, onChangeServiceQty, onRemoveService,
  onCancel, onConclude, total, cobertura,
}: {
  client: Receivable;
  cobertura: Cobertura | null;
  prods: { product: ResaleProduct; qty: number }[];
  onAddProd: () => void;
  onChangeQty: (id: string, qty: number) => void;
  onRemoveProd: (id: string) => void;
  extraServices: { service: ServiceCatalogItem; qty: number }[];
  onAddService: () => void;
  onChangeServiceQty: (id: string, qty: number) => void;
  onRemoveService: (id: string) => void;
  onCancel: () => void;
  onConclude: () => void;
  total: number;
}) {
  const wait = waitMinutes(client.time);
  const serviceTotal = Number(client.total);
  const aReceber = Math.max(0, total - Number(cobertura?.covered ?? 0));

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* Cabeçalho do cliente */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display font-semibold text-base truncate">{client.client}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <ClockCounterClockwise className="h-3 w-3" /> Agendado {client.time}
            </span>
            {wait !== null && wait > 0 && (
              <span className="text-[11px] bg-amber-500/10 text-amber-700 rounded-full px-2 py-0.5 font-medium">
                {wait} min de espera
              </span>
            )}
            {wait !== null && wait <= 0 && (
              <span className="text-[11px] bg-emerald-500/10 text-emerald-700 rounded-full px-2 py-0.5 font-medium">
                No horário
              </span>
            )}
          </div>
        </div>
        <button onClick={onCancel} title="Cancelar (Esc)"
          className="shrink-0 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition mt-0.5">
          <X className="h-3.5 w-3.5" /> Cancelar
          <kbd className="hidden lg:inline text-[9px] font-mono rounded border border-border px-1 leading-none">Esc</kbd>
        </button>
      </div>

      {/* Itens da cobrança */}
      <Card className="p-0 overflow-hidden divide-y divide-border">
        {/* Serviços do agendamento */}
        {client.services.map((s, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <span className="text-sm flex-1 min-w-0 truncate">{s}</span>
            {client.services.length === 1 && (
              <span className="text-sm font-semibold tabular-nums shrink-0">{formatBRL(serviceTotal)}</span>
            )}
          </div>
        ))}
        {client.services.length > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40">
            <span className="text-xs text-muted-foreground">Subtotal serviços</span>
            <span className="text-sm font-semibold tabular-nums">{formatBRL(serviceTotal)}</span>
          </div>
        )}

        {/* Serviços extras adicionados */}
        {extraServices.map((item) => (
          <div key={item.service.id} className="flex items-center gap-2 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{item.service.name}</p>
              <p className="text-xs text-muted-foreground">{formatBRL(Number(item.service.price))} × un.</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => item.qty > 1 && onChangeServiceQty(item.service.id, item.qty - 1)}
                disabled={item.qty <= 1}
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-sm font-medium w-5 text-center tabular-nums">{item.qty}</span>
              <button
                onClick={() => onChangeServiceQty(item.service.id, item.qty + 1)}
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted transition"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <span className="text-sm font-semibold tabular-nums w-16 text-right shrink-0">
              {formatBRL(Number(item.service.price) * item.qty)}
            </span>
            <button onClick={() => onRemoveService(item.service.id)}
              className="h-6 w-6 grid place-items-center text-muted-foreground hover:text-red-600 transition shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {/* Adicionar serviço extra */}
        <button onClick={onAddService}
          className="w-full flex items-center gap-1.5 px-4 py-3 text-xs font-medium text-primary hover:bg-primary/5 transition">
          <Plus className="h-3.5 w-3.5" /> Adicionar serviço
        </button>

        {/* Produtos adicionados */}
        {prods.map((item) => (
          <div key={item.product.id} className="flex items-center gap-2 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{item.product.name}</p>
              <p className="text-xs text-muted-foreground">{formatBRL(Number(item.product.sale_price))} × un.</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => item.qty > 1 && onChangeQty(item.product.id, item.qty - 1)}
                disabled={item.qty <= 1}
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="text-sm font-medium w-5 text-center tabular-nums">{item.qty}</span>
              <button
                onClick={() => onChangeQty(item.product.id, item.qty + 1)}
                disabled={item.qty >= Number(item.product.quantity)}
                aria-label="Mais um"
                className="h-6 w-6 grid place-items-center rounded border border-border hover:bg-muted disabled:opacity-30 transition"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <span className="text-sm font-semibold tabular-nums w-16 text-right shrink-0">
              {formatBRL(Number(item.product.sale_price) * item.qty)}
            </span>
            <button onClick={() => onRemoveProd(item.product.id)}
              className="h-6 w-6 grid place-items-center text-muted-foreground hover:text-red-600 transition shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        {/* Adicionar produto */}
        <button onClick={onAddProd}
          className="w-full flex items-center gap-1.5 px-4 py-3 text-xs font-medium text-primary hover:bg-primary/5 transition">
          <Plus className="h-3.5 w-3.5" /> Adicionar produto
        </button>

        {/* Total */}
        <div className="flex items-center justify-between px-4 py-3.5 bg-secondary/60">
          <span className="font-medium text-sm">Total</span>
          <span className="font-display text-xl font-bold text-primary tabular-nums">{formatBRL(aReceber)}</span>
        </div>
      </Card>
      <CoberturaCobranca cobertura={cobertura} />

      {total <= 0 ? (
        <div className="mt-auto space-y-2">
          <div className="flex items-start gap-2 rounded-[var(--radius)] border border-amber-300 bg-amber-50 text-amber-800 p-3 text-sm">
            <Warning className="h-4 w-4 shrink-0 mt-0.5" />
            <span>Serviço sem valor definido — ajuste o preço do serviço antes de cobrar.</span>
          </div>
          <Button disabled className="w-full" size="lg">
            <Check className="h-4 w-4" /> Concluir — {formatBRL(total)}
          </Button>
        </div>
      ) : (
        <Button onClick={onConclude} className="w-full mt-auto" size="lg" title="Concluir (F9)">
          <Check className="h-4 w-4" /> Concluir — {formatBRL(aReceber)}
          <kbd className="hidden lg:inline ml-1 text-[10px] font-mono font-semibold rounded border border-primary-foreground/30 px-1 py-0.5 leading-none opacity-80">F9</kbd>
        </Button>
      )}
    </div>
  );
}

function TxRow({ t, onReceipt, onReverse }: { t: Tx; onReceipt?: () => void; onReverse?: () => void }) {
  const isCashMove = t.category === "sangria" || t.category === "suprimento";
  const Icon = t.category === "sangria" ? ArrowLineUp
    : t.category === "suprimento" ? ArrowLineDown
    : t.type === "income" ? TrendUp : TrendDown;
  const subtitle = isCashMove
    ? `${t.category === "sangria" ? "Sangria" : "Suprimento"} · ${formatTime(t.created_at)}`
    : `${PAY_META[t.payment_method ?? "dinheiro"]?.label ?? (t.payment_method ?? "—")} · ${formatTime(t.created_at)}`;
  // Numa lista de dez movimentações, "Estornar" sem complemento não diz qual.
  const rotulo = `${t.description || (t.type === "income" ? "entrada" : "saída")} de ${formatBRL(Number(t.amount))}`;
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius)] border border-border bg-card p-3.5">
      <span aria-hidden className={`grid place-items-center h-9 w-9 rounded-full ${t.type === "income" ? "bg-emerald-500/12 text-emerald-600" : "bg-red-500/12 text-red-600"}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{t.description || (t.type === "income" ? "Entrada" : "Saída")}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <span className={`font-semibold text-sm ${t.type === "income" ? "text-emerald-600" : "text-red-600"}`}>
        {t.type === "income" ? "+" : "-"}{formatBRL(Number(t.amount))}
      </span>
      {t.type === "income" && !isCashMove && onReceipt && (
        <button
          type="button" onClick={onReceipt}
          aria-label={`Emitir cupom de ${rotulo}`}
          className="shrink-0 grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <Receipt aria-hidden className="h-4 w-4" />
        </button>
      )}
      {onReverse && (
        <button
          type="button" onClick={onReverse}
          aria-label={`Estornar ${rotulo}`}
          className="shrink-0 grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <ArrowCounterClockwise aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function LojaModal({
  products, onPick, onClose,
}: { products: ResaleProduct[]; onPick: (p: ResaleProduct) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const filtered = products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <h3 className="font-display text-lg font-bold flex items-center gap-2"><Stack className="h-5 w-5 text-primary" /> Loja</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-3 overflow-auto">
          <div className="relative">
            <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto…" className="pl-9" />
          </div>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhum produto de revenda. Cadastre no Estoque marcando &ldquo;para revenda&rdquo;.</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nada encontrado.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {filtered.map((p) => (
                <button key={p.id} onClick={() => onPick(p)}
                  disabled={Number(p.quantity) < 1}
                  className="text-left rounded-[var(--radius)] border border-border p-3 hover:border-primary hover:bg-primary/5 disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent transition">
                  <p className="text-sm font-medium truncate">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{formatBRL(Number(p.sale_price))} · {Number(p.quantity) < 1 ? "sem estoque" : `${Number(p.quantity)} est.`}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>
    </MotionModal>
  );
}

function ServicePickerModal({
  services, onPick, onClose,
}: { services: ServiceCatalogItem[]; onPick: (s: ServiceCatalogItem) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const filtered = services.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <h3 className="font-display text-lg font-bold flex items-center gap-2"><Sparkle className="h-5 w-5 text-primary" /> Serviço extra</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-3 overflow-auto">
          <div className="relative">
            <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar serviço…" className="pl-9" />
          </div>
          {services.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhum serviço cadastrado.</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nada encontrado.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {filtered.map((s) => (
                <button key={s.id} onClick={() => onPick(s)}
                  className="text-left rounded-[var(--radius)] border border-border p-3 hover:border-primary hover:bg-primary/5 transition">
                  <p className="text-sm font-medium truncate">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{formatBRL(Number(s.price))}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>
    </MotionModal>
  );
}

type ManualOp = "suprimento" | "sangria" | "income" | "expense";
const MANUAL_OPS: { key: ManualOp; label: string; hint: string; icon: React.ElementType }[] = [
  { key: "suprimento", label: "Suprimento", hint: "Colocar troco na gaveta", icon: ArrowLineDown },
  { key: "sangria",    label: "Sangria",    hint: "Retirar dinheiro da gaveta", icon: ArrowLineUp },
  { key: "income",     label: "Entrada",    hint: "Outra entrada avulsa", icon: Plus },
  { key: "expense",    label: "Saída",      hint: "Despesa / pagamento", icon: Minus },
];

function ManualModal({
  onClose, onLaunch,
}: { onClose: () => void; onLaunch: (t: "income" | "expense", amt: number, m: string, d: string, category?: string) => Promise<void> }) {
  const [op, setOp] = useState<ManualOp>("suprimento");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("dinheiro");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // sangria/suprimento são sempre em dinheiro físico
  const isCashMove = op === "sangria" || op === "suprimento";
  const txType: "income" | "expense" = op === "suprimento" || op === "income" ? "income" : "expense";
  const category = isCashMove ? op : undefined;
  const current = MANUAL_OPS.find((o) => o.key === op)!;

  async function submit() {
    const amt = parseFloat(amount.replace(",", ".")) || 0;
    if (amt <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      await onLaunch(txType, amt, isCashMove ? "dinheiro" : method, desc || current.label, category);
      onClose();
    } catch {
      setErr("Não foi possível lançar. Tente novamente.");
      setBusy(false);
    }
  }

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:overflow-y-auto lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-lg font-bold flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" /> Movimentar caixa</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {MANUAL_OPS.map((o) => (
              <button
                key={o.key}
                onClick={() => setOp(o.key)}
                className={`flex flex-col items-start gap-1 rounded-[var(--radius)] border p-3 text-left transition ${
                  op === o.key ? "border-primary bg-primary/5" : "border-border hover:border-foreground/20"
                }`}
              >
                <o.icon className={`h-4 w-4 ${op === o.key ? "text-primary" : "text-muted-foreground"}`} />
                <span className="text-sm font-medium">{o.label}</span>
                <span className="text-[10px] text-muted-foreground leading-tight">{o.hint}</span>
              </button>
            ))}
          </div>

          {!isCashMove && (
            <Select value={method} onValueChange={setMethod}>
              <option value="dinheiro">Dinheiro</option>
              <option value="pix">Pix</option>
              <option value="debito">Débito</option>
              <option value="credito">Crédito</option>
            </Select>
          )}

          <Input placeholder="Valor (R$)" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoFocus />
          <Input
            placeholder={op === "sangria" ? "Motivo (ex.: depósito no banco)" : op === "suprimento" ? "Origem (ex.: fundo de troco)" : "Descrição (ex.: pagamento de fornecedor)"}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
          {isCashMove && (
            <p className="text-[11px] text-muted-foreground">
              {op === "sangria"
                ? "A sangria reduz o dinheiro esperado na gaveta, sem afetar o resultado do dia."
                : "O suprimento aumenta o dinheiro esperado na gaveta, sem afetar o resultado do dia."}
            </p>
          )}
          {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
          <Button onClick={submit} disabled={busy || !amount} className="w-full">
            {busy && <CircleNotch className="h-4 w-4 animate-spin" />} <current.icon className="h-4 w-4" /> Confirmar {current.label.toLowerCase()}
          </Button>
        </div>
      </Card>
    </MotionModal>
  );
}

function MovementsModal({
  transactions, onReceipt, onReverse, onClose,
}: { transactions: Tx[]; onReceipt: (t: Tx) => void; onReverse?: (t: Tx) => void; onClose: () => void }) {
  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <h3 className="font-display text-lg font-bold">Movimentações de hoje</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-2 overflow-auto">
          {transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma movimentação ainda.</p>
          ) : transactions.map((t) => (
            <TxRow key={t.id} t={t} onReceipt={() => onReceipt(t)} onReverse={onReverse ? () => onReverse(t) : undefined} />
          ))}
        </div>
      </Card>
    </MotionModal>
  );
}

function ReverseModal({
  tx, onClose, onConfirm,
}: { tx: Tx; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isCharge = !!tx.appointment_id && tx.type === "income";

  async function confirm() {
    setBusy(true);
    setErr(null);
    try {
      await onConfirm();
    } catch (e) {
      setErr(mensagemRpc(e, "Não foi possível estornar. Tente novamente."));
      setBusy(false);
    }
  }

  return (
    <MotionModal onClose={onClose}>
      <Card className="w-full sm:max-w-sm mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)]">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display text-lg font-bold flex items-center gap-2">
            <ArrowCounterClockwise className="h-5 w-5 text-red-600" /> Estornar movimentação
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>

        <div className="rounded-[var(--radius)] bg-secondary border border-border p-3.5 mt-2">
          <p className="text-sm font-medium truncate">{tx.description || (tx.type === "income" ? "Entrada" : "Saída")}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {PAY_META[tx.payment_method ?? "dinheiro"]?.label ?? tx.payment_method} · {formatTime(tx.created_at)}
          </p>
          <p className={`font-display text-xl font-bold mt-1 ${tx.type === "income" ? "text-emerald-600" : "text-red-600"}`}>
            {tx.type === "income" ? "+" : "-"}{formatBRL(Number(tx.amount))}
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-[var(--radius)] bg-amber-500/10 text-amber-800 p-3 mt-3 text-xs">
          <Warning className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {isCharge
              ? "A cobrança será desfeita e o atendimento voltará para a lista de “Receber”, pronto para ser cobrado novamente com a forma correta."
              : "Este lançamento será removido do caixa. Esta ação não pode ser desfeita."}
          </span>
        </div>

        {err && <p role="alert" className="text-sm text-red-600 mt-3">{err}</p>}

        <div className="flex gap-2 mt-4">
          <Button variant="ghost" onClick={onClose} className="flex-1">Cancelar</Button>
          <Button onClick={confirm} disabled={busy} className="flex-1 bg-red-600 hover:bg-red-700 text-white">
            {busy ? <CircleNotch className="h-4 w-4 animate-spin" /> : <ArrowCounterClockwise className="h-4 w-4" />} Estornar
          </Button>
        </div>
      </Card>
    </MotionModal>
  );
}

function SellProductModal({
  product, onClose, onConfirm,
}: {
  product: ResaleProduct;
  onClose: () => void;
  onConfirm: (qty: number, payment: string) => Promise<void>;
}) {
  const [qty, setQty] = useState(1);
  const price = Number(product.sale_price);
  return (
    <PaymentPickerModal
      title={product.name}
      subtitle={`${formatBRL(price)} cada · ${Number(product.quantity)} em estoque`}
      total={price * qty}
      confirmLabel="Vender"
      onClose={onClose}
      onConfirm={(pay) => onConfirm(qty, pay)}
      extra={
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-muted-foreground">Quantidade</span>
          <div className="flex items-center gap-3">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="grid place-items-center h-8 w-8 rounded-full border border-border hover:bg-muted"><Minus className="h-4 w-4" /></button>
            <span className="font-display font-bold w-6 text-center tabular-nums">{qty}</span>
            <button onClick={() => setQty((q) => Math.min(Number(product.quantity), q + 1))}
              disabled={qty >= Number(product.quantity)} aria-label="Mais um"
              className="grid place-items-center h-8 w-8 rounded-full border border-border hover:bg-muted disabled:opacity-30"><Plus className="h-4 w-4" /></button>
          </div>
        </div>
      }
    />
  );
}

// ── Fechamento de caixa com conferência ──────────────────────────
/* ─────────────────── Cupom não fiscal ─────────────────── */
function ReceiptModal({ tx, salon, onClose }: { tx: Tx; salon: SalonInfo; onClose: () => void }) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReceiptData | null>(null);
  const [clientPhone, setClientPhone] = useState<string | null>(null);
  const [busyPdf, setBusyPdf] = useState(false);

  useEffect(() => {
    (async () => {
      let items: { name: string; price: number }[] = [];
      let client: string | null = null;
      let phone: string | null = null;
      let professional: string | null = null;
      if (tx.appointment_id) {
        const [{ data: svcs }, { data: appt }] = await Promise.all([
          supabase.from("appointment_services").select("name, price").eq("appointment_id", tx.appointment_id),
          supabase.from("appointments").select("clients(full_name, phone), salon_members(display_name)").eq("id", tx.appointment_id).maybeSingle(),
        ]);
        items = (svcs ?? []).map((s) => ({ name: s.name, price: Number(s.price) }));
        const c = appt?.clients as { full_name?: string; phone?: string | null } | null;
        client = c?.full_name ?? null;
        phone = c?.phone ?? null;
        professional = (appt?.salon_members as { display_name?: string | null } | null)?.display_name ?? null;
      }
      setClientPhone(phone);
      setData({
        client,
        professional,
        dateTime: `${formatDate(tx.created_at)} ${formatTime(tx.created_at)}`,
        items,
        total: Number(tx.amount),
        paymentMethod: tx.payment_method ?? "dinheiro",
        fileBase: `comprovante-${(client ?? "cliente").toLowerCase().replace(/\s+/g, "-")}-${tx.id.slice(0, 8)}`,
      });
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function downloadPdf() {
    if (!data) return;
    setBusyPdf(true);
    try { await generateReceiptPdf(data, salon); } finally { setBusyPdf(false); }
  }

  const waHref = (() => {
    if (!data || !clientPhone) return null;
    const digits = clientPhone.replace(/\D/g, "");
    if (!digits) return null;
    const full = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${full}?text=${encodeURIComponent(buildReceiptText(data, salon))}`;
  })();

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] overflow-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-lg font-bold flex items-center gap-2">
            <Receipt className="h-5 w-5 text-primary" /> Cupom não fiscal
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
        </div>
        {loading || !data ? (
          <div className="grid place-items-center py-10"><CircleNotch className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <>
            <div className="mx-auto max-w-xs rounded-[var(--radius)] border border-dashed border-border bg-card p-4 text-sm">
              <div className="text-center space-y-0.5">
                {salon.logo_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={salon.logo_url} alt="" className="mx-auto h-12 w-12 rounded-full object-cover mb-1" />
                )}
                <p className="font-display font-bold leading-tight">{salon.name}</p>
                {(salon.phone || salon.address) && (
                  <p className="text-[11px] text-muted-foreground leading-tight">{[salon.phone, salon.address].filter(Boolean).join(" · ")}</p>
                )}
              </div>
              <div className="border-t border-dashed border-border my-2.5" />
              <p className="text-center text-[11px] font-semibold tracking-wide text-muted-foreground">COMPROVANTE DE PAGAMENTO</p>
              <div className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
                <p>Data: {data.dateTime}</p>
                {data.client && <p>Cliente: {data.client}</p>}
                {data.professional && <p>Profissional: {data.professional}</p>}
              </div>
              <div className="border-t border-dashed border-border my-2.5" />
              <div className="space-y-1">
                {data.items.length ? data.items.map((i, idx) => (
                  <div key={idx} className="flex justify-between gap-3"><span className="min-w-0 truncate">{i.name}</span><span className="shrink-0 tabular-nums">{formatBRL(i.price)}</span></div>
                )) : (
                  <div className="flex justify-between gap-3"><span className="min-w-0 truncate">{tx.description || "Recebimento"}</span><span className="shrink-0 tabular-nums">{formatBRL(data.total)}</span></div>
                )}
              </div>
              <div className="border-t border-dashed border-border my-2.5" />
              <div className="flex justify-between font-bold text-base"><span>Total</span><span className="tabular-nums">{formatBRL(data.total)}</span></div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Forma de pagamento: {payLabel(data.paymentMethod)}</p>
              <div className="border-t border-dashed border-border my-2.5" />
              <p className="text-center text-[11px] font-semibold pt-0.5">Obrigado pela preferência!</p>
              <p className="text-center text-[10px] text-muted-foreground">Te esperamos no próximo horário — agende já!</p>
              <p className="text-center text-[10px] text-muted-foreground pt-2">Documento sem valor fiscal</p>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={downloadPdf} disabled={busyPdf} className="flex-1">
                {busyPdf ? <CircleNotch className="h-4 w-4 animate-spin" /> : <DownloadSimple className="h-4 w-4" />} Baixar PDF
              </Button>
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 h-10 rounded-[var(--radius)] bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  <ChatCircle className="h-4 w-4" /> WhatsApp
                </a>
              )}
            </div>
            {!clientPhone && (
              <p className="text-[11px] text-muted-foreground mt-2">
                Sem telefone da cliente para o WhatsApp — baixe o PDF e anexe na conversa.
              </p>
            )}
          </>
        )}
      </Card>
    </MotionModal>
  );
}

/* ─────────────────── Detalhe e pagamento de comissão ─────────────────── */
function CommissionModal({
  salonId,
  comm,
  period,
  salon,
  canPay,
  cashOpen,
  onClose,
  onPaid,
}: {
  salonId: string;
  comm: Comm;
  period: Period;
  salon: SalonInfo;
  canPay: boolean;
  cashOpen: boolean;
  onClose: () => void;
  onPaid: () => void;
}) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState<CommissionLine[]>([]);
  const [falhou, setFalhou] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const outstanding = Math.max(0, comm.earned - comm.paid);
  const settled = outstanding < 0.01;
  const [amount, setAmount] = useState(outstanding.toFixed(2).replace(".", ","));
  const [method, setMethod] = useState<"dinheiro" | "pix">("dinheiro");
  // "1.234,56" e "123.45" valem; com vírgula, ponto é milhar.
  const normalized = amount.includes(",") ? amount.replace(/\./g, "").replace(",", ".") : amount;
  const payAmount = Math.round((parseFloat(normalized) || 0) * 100) / 100;
  const amountError =
    payAmount <= 0 ? "Informe o valor." : payAmount > outstanding + 0.005 ? `O pendente é ${formatBRL(outstanding)}.` : null;

  useEffect(() => {
    (async () => {
      const [svc, red, { data: details }] = await Promise.all([
        buscarTodos((de, ate) =>
          supabase
            .from("appointment_services")
            .select("name, price, commission_amount, commission_percent, covered_by, appointments!inner(starts_at, member_id, status, clients(full_name))")
            .eq("salon_id", salonId)
            .eq("appointments.member_id", comm.member_id)
            .eq("appointments.status", "completed")
            .gte("appointments.starts_at", period.startIso)
            .lte("appointments.starts_at", period.endIso)
            .order("id")
            .range(de, ate),
        ),
        supabase
          .from("package_redemptions")
          .select("used_at, commission_amount, client_packages(name)")
          .eq("salon_id", salonId)
          .eq("member_id", comm.member_id)
          // Uso ligado a um atendimento já está na linha do serviço.
          .is("appointment_id", null)
          .gte("used_at", period.startIso)
          .lte("used_at", period.endIso),
        supabase
          .from("salon_member_details")
          .select("personal_phone")
          .eq("salon_id", salonId)
          .eq("member_id", comm.member_id)
          .maybeSingle(),
      ]);
      // Recibo sem todas as linhas não bate com o total: melhor avisar.
      if (caiu(svc) || caiu(red)) {
        setErr("Não conseguimos carregar o detalhe desta comissão. Verifique a internet, feche e abra de novo.");
        setFalhou(true);
        setLoading(false);
        return;
      }
      const svcRows = svc.data;
      const redRows = red.data;

      const collected: (CommissionLine & { _iso: string })[] = [];
      for (const r of svcRows ?? []) {
        const appt = r.appointments as unknown as { starts_at: string; clients: { full_name: string | null } | null };
        collected.push({
          _iso: appt.starts_at,
          date: formatDate(appt.starts_at).slice(0, 5),
          service: r.covered_by ? `${r.name} (${r.covered_by === "club" ? "Clube" : "pacote"})` : r.name,
          client: appt.clients?.full_name ?? null,
          // No Clube a comissão é um valor fixo; no pacote, sobre o preço dele.
          base: r.covered_by ? undefined : Number(r.price),
          percent: r.covered_by ? undefined : Number(r.commission_percent),
          commission: Number(r.commission_amount),
        });
      }
      for (const r of redRows ?? []) {
        const pkg = r.client_packages as unknown as { name: string | null } | null;
        collected.push({
          _iso: r.used_at,
          date: formatDate(r.used_at).slice(0, 5),
          service: `Pacote: ${pkg?.name ?? "uso"}`,
          commission: Number(r.commission_amount),
        });
      }
      collected.sort((a, b) => a._iso.localeCompare(b._iso));
      setLines(collected.map(({ _iso, ...l }) => l));
      setPhone((details as { personal_phone?: string | null } | null)?.personal_phone ?? null);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const receiptData = (): CommissionReceiptData => ({
    professional: comm.name,
    periodLabel: period.label,
    issuedAt: formatDate(new Date().toISOString()),
    lines,
    total: comm.earned,
    paid: comm.paid,
    outstanding,
    fileBase: `comissao-${comm.name.toLowerCase().replace(/\s+/g, "-")}-${period.start}`,
  });

  async function confirmPay() {
    if (amountError) return;
    setPaying(true);
    setErr(null);
    const { error } = await supabase.rpc("pay_commission", {
      p_salon: salonId,
      p_member: comm.member_id,
      p_amount: payAmount,
      p_period_start: period.start,
      p_period_end: period.end,
      p_payment_method: method,
    });
    setPaying(false);
    if (error) { setErr(mensagemRpc(error, "Não foi possível registrar o pagamento. Tente novamente.")); return; }
    onPaid();
  }

  async function downloadPdf() {
    setBusyPdf(true);
    try { await generateCommissionPdf(receiptData(), salon); } finally { setBusyPdf(false); }
  }

  const waHref = (() => {
    if (!phone || falhou) return null;
    const digits = phone.replace(/\D/g, "");
    if (!digits) return null;
    const full = digits.length <= 11 ? `55${digits}` : digits;
    return `https://wa.me/${full}?text=${encodeURIComponent(buildCommissionText(receiptData(), salon))}`;
  })();

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <Percent className="h-5 w-5 text-primary" /> Comissão
            </h3>
            <p className="text-sm text-muted-foreground truncate">{comm.name} · {period.label}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted shrink-0"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 overflow-auto p-5 space-y-3">
          {err && (
            <div className="flex items-center gap-2 rounded-[var(--radius)] border border-red-300 bg-red-50 text-red-700 p-3 text-sm">
              <X className="h-4 w-4 shrink-0" /> {err}
            </div>
          )}

          {loading ? (
            <div className="grid place-items-center py-10"><CircleNotch className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : falhou ? null : lines.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhum serviço apurado no período.</p>
          ) : (
            <div className="rounded-[var(--radius)] border border-border divide-y divide-border">
              {lines.map((ln, i) => (
                <div key={i} className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{ln.service}</p>
                    <p className="text-xs text-muted-foreground">
                      {ln.date}{ln.client ? ` · ${ln.client}` : ""}
                      {ln.base != null && <> · base {formatBRL(ln.base)}</>}
                      {ln.percent != null && <> · {ln.percent}%</>}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-primary shrink-0 tabular-nums">{formatBRL(ln.commission)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Totais */}
          <div className="rounded-[var(--radius)] bg-secondary border border-border p-4 space-y-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Total apurado</span>
              <span className="font-semibold tabular-nums">{formatBRL(comm.earned)}</span>
            </div>
            {comm.paid > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Já pago</span>
                <span className="tabular-nums">{formatBRL(comm.paid)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold pt-1 border-t border-border">
              <span>A pagar</span>
              <span className="text-primary tabular-nums">{formatBRL(outstanding)}</span>
            </div>
          </div>
        </div>

        {/* Ações */}
        <div className="p-5 pt-3 border-t border-border space-y-2">
          {canPay && !settled && (
            <div className="space-y-3 pb-1">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="comm-amount">Valor a pagar</Label>
                  <Input
                    id="comm-amount"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    inputMode="decimal"
                    aria-invalid={!!amountError}
                    aria-describedby="comm-amount-hint"
                    className="tabular-nums"
                  />
                </div>
                <div role="group" aria-label="Forma de pagamento" className="flex gap-1.5">
                  {(["dinheiro", "pix"] as const).map((m) => {
                    const Meta = PAY_META[m];
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethod(m)}
                        aria-pressed={method === m}
                        className={`flex h-10 items-center gap-1.5 rounded-[var(--radius)] border px-3 text-sm font-medium transition ${
                          method === m ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
                        }`}
                      >
                        <Meta.icon className="h-4 w-4" /> {Meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p id="comm-amount-hint" className={`text-[11px] ${amountError && amount ? "text-red-600" : "text-muted-foreground"}`}>
                {amountError && amount
                  ? amountError
                  : !cashOpen
                    ? "Sem caixa aberto: o pagamento fica só no histórico da comissão."
                    : method === "dinheiro"
                      ? "Sai da gaveta do caixa aberto. Pode pagar só uma parte agora."
                      : "Fica registrado no caixa sem mexer no dinheiro da gaveta."}
              </p>
              <Button onClick={confirmPay} disabled={paying || !!amountError} className="w-full">
                {paying ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Confirmar pagamento de {formatBRL(payAmount)}
              </Button>
            </div>
          )}
          {settled && (
            <p className="text-center text-xs font-medium text-emerald-600 flex items-center justify-center gap-1">
              <Check className="h-4 w-4" /> Comissão deste período já paga
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={downloadPdf} disabled={busyPdf || loading || falhou} className="flex-1">
              {busyPdf ? <CircleNotch className="h-4 w-4 animate-spin" /> : <DownloadSimple className="h-4 w-4" />} Comprovante
            </Button>
            {waHref ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 h-10 flex-1 rounded-[var(--radius)] bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <ChatCircle className="h-4 w-4" /> WhatsApp
              </a>
            ) : (
              <Button variant="ghost" disabled className="flex-1">Sem telefone</Button>
            )}
          </div>
        </div>
      </Card>
    </MotionModal>
  );
}

function ConfRow({ label, expected, counted, diff }: { label: string; expected: number; counted: number | null; diff: number | null }) {
  const d = diff ?? 0;
  const ok = Math.abs(d) < 0.01;
  return (
    <div className={`flex items-center justify-between rounded-[var(--radius)] px-4 py-3 text-sm font-semibold ${
      ok ? "bg-emerald-500/12 text-emerald-600" : d > 0 ? "bg-amber-500/12 text-amber-700" : "bg-red-500/12 text-red-600"
    }`}>
      <div className="space-y-0.5">
        <span className="block">{label}</span>
        {counted != null && (
          <span className="block text-[11px] font-normal opacity-75">
            Contado {formatBRL(counted)} · Esperado {formatBRL(expected)}
          </span>
        )}
      </div>
      <span className="shrink-0">{ok ? "✓ Conferido" : d > 0 ? `Sobra ${formatBRL(d)}` : `Falta ${formatBRL(Math.abs(d))}`}</span>
    </div>
  );
}

function CloseModal({
  expectedCash,
  incomeByMethod,
  totalIncome,
  totalExpense,
  openingAmount,
  suprimentoTotal = 0,
  sangriaTotal = 0,
  salon,
  openedBy = null,
  openedAt = null,
  entries = [],
  historicalAvgAbsDiff = 0,
  historicalCount = 0,
  onClose,
  onConfirm,
}: {
  expectedCash: number;
  incomeByMethod: Record<string, number>;
  totalIncome: number;
  totalExpense: number;
  openingAmount: number;
  suprimentoTotal?: number;
  sangriaTotal?: number;
  salon: SalonInfo;
  openedBy?: string | null;
  openedAt?: string | null;
  entries?: ReportEntry[];
  historicalAvgAbsDiff?: number;
  historicalCount?: number;
  onClose: () => void;
  onConfirm: (counted: number) => Promise<boolean>;
}) {
  const [counted, setCounted] = useState("");
  const [countedDebito, setCountedDebito] = useState("");
  const [countedCredito, setCountedCredito] = useState("");
  const [countedPix, setCountedPix] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<ClosingReportData | null>(null);
  const [busyPdf, setBusyPdf] = useState(false);

  const countedNum = parseFloat(counted.replace(",", ".")) || 0;
  const diff = countedNum - expectedCash;
  const expectedDebito  = incomeByMethod.debito  ?? 0;
  const expectedCredito = incomeByMethod.credito ?? 0;
  const expectedPix     = incomeByMethod.pix     ?? 0;
  const toNum = (s: string) => s !== "" ? (parseFloat(s.replace(",", ".")) || 0) : null;
  const countedDebitoNum  = toNum(countedDebito);
  const countedCreditoNum = toNum(countedCredito);
  const countedPixNum     = toNum(countedPix);

  const displayMethods = PICKER_METHODS.filter((m) => (incomeByMethod[m] ?? 0) > 0 || m === "dinheiro");

  async function confirm() {
    setBusy(true);
    setErr(null);
    const ok = await onConfirm(countedNum);
    setBusy(false);
    if (!ok) { setErr("Não foi possível fechar o caixa. Tente novamente."); return; }
    const today = new Date();
    setReport({
      date: today.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }),
      openingAmount,
      totalIncome,
      totalExpense,
      incomeByMethod,
      expectedCash,
      countedCash: countedNum,
      difference: diff,
      countedDebito:  countedDebitoNum,
      countedCredito: countedCreditoNum,
      countedPix:     countedPixNum,
      suprimentoTotal,
      sangriaTotal,
      openedBy,
      openedAt,
      closedBy: null,
      closedAt: new Date().toISOString(),
      entries,
      fileBase: `fechamento-${today.toISOString().slice(0, 10)}`,
    });
  }

  async function downloadPdf() {
    if (!report) return;
    setBusyPdf(true);
    try { await generateClosingReportPdf(report, salon); } finally { setBusyPdf(false); }
  }

  const waHref = report
    ? `https://wa.me/?text=${encodeURIComponent(buildClosingReportText(report, salon))}`
    : null;

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:overflow-y-auto lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        {report ? (
          /* ── estado de sucesso ── */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold flex items-center gap-2">
                <Check className="h-5 w-5 text-emerald-500" /> Caixa fechado!
              </h3>
              <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
            </div>

            {historicalCount >= 3 && Math.abs(diff) >= 5 && Math.abs(diff) > historicalAvgAbsDiff * 1.5 && (
              <Narrator
                alert={`Essa ${diff < 0 ? "falta" : "sobra"} de ${formatBRL(Math.abs(diff))} está acima do normal (média das últimas ${historicalCount} contagens: ${formatBRL(historicalAvgAbsDiff)}).`}
                lines={[]}
              />
            )}

            <div className="rounded-[var(--radius)] bg-secondary border border-border p-4 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Entradas</span>
                <span className="font-semibold text-emerald-600 tabular-nums">{formatBRL(totalIncome)}</span>
              </div>
              {totalExpense > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Saídas</span>
                  <span className="font-semibold text-red-600 tabular-nums">−{formatBRL(totalExpense)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base pt-1 border-t border-border">
                <span>Saldo líquido</span>
                <span className="tabular-nums">{formatBRL(totalIncome - totalExpense)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {displayMethods.map((m) => {
                const Meta = PAY_META[m];
                return (
                  <div key={m} className="rounded-[var(--radius)] bg-muted px-3 py-2.5 flex items-center gap-2">
                    <Meta.icon className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground">{Meta.label}</p>
                      <p className="text-sm font-bold tabular-nums">{formatBRL(incomeByMethod[m] ?? 0)}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <ConfRow label="Dinheiro" expected={expectedCash} counted={report.countedCash} diff={report.difference} />
              {report.countedDebito != null && expectedDebito > 0 && (
                <ConfRow label="Débito" expected={expectedDebito} counted={report.countedDebito} diff={report.countedDebito - expectedDebito} />
              )}
              {report.countedCredito != null && expectedCredito > 0 && (
                <ConfRow label="Crédito" expected={expectedCredito} counted={report.countedCredito} diff={report.countedCredito - expectedCredito} />
              )}
              {report.countedPix != null && expectedPix > 0 && (
                <ConfRow label="PIX" expected={expectedPix} counted={report.countedPix} diff={report.countedPix - expectedPix} />
              )}
            </div>

            <div className="flex gap-2">
              <Button onClick={downloadPdf} disabled={busyPdf} variant="outline" className="flex-1">
                {busyPdf ? <CircleNotch className="h-4 w-4 animate-spin" /> : <DownloadSimple className="h-4 w-4" />} Baixar PDF
              </Button>
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 flex-1 h-10 rounded-[var(--radius)] bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  <ChatCircle className="h-4 w-4" /> WhatsApp
                </a>
              )}
            </div>

            <Button variant="ghost" onClick={onClose} className="w-full">Fechar</Button>
          </div>
        ) : (
          /* ── formulário de fechamento (cego — sem mostrar valores do sistema) ── */
          <>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-display text-lg font-bold flex items-center gap-2">
                <Lock className="h-5 w-5 text-primary" /> Fechar caixa
              </h3>
              <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="h-5 w-5" /></button>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Conte o dinheiro na gaveta sem consultar o sistema e informe o total abaixo. O resumo completo aparecerá após o fechamento.
            </p>

            <div className="space-y-4 mt-5">
              <div className="space-y-1.5">
                <Label htmlFor="counted">Total em dinheiro na gaveta (R$)</Label>
                <Input id="counted" autoFocus value={counted} onChange={(e) => setCounted(e.target.value)} placeholder="0,00" inputMode="decimal" />
              </div>

              {expectedDebito > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="counted-debito">
                    Total débito (R$)
                    <span className="ml-1 text-[11px] text-muted-foreground font-normal">· opcional</span>
                  </Label>
                  <Input id="counted-debito" value={countedDebito} onChange={(e) => setCountedDebito(e.target.value)} placeholder="0,00" inputMode="decimal" />
                  <p className="text-[11px] text-muted-foreground">Consulte o relatório de débito da maquininha</p>
                </div>
              )}

              {expectedCredito > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="counted-credito">
                    Total crédito (R$)
                    <span className="ml-1 text-[11px] text-muted-foreground font-normal">· opcional</span>
                  </Label>
                  <Input id="counted-credito" value={countedCredito} onChange={(e) => setCountedCredito(e.target.value)} placeholder="0,00" inputMode="decimal" />
                  <p className="text-[11px] text-muted-foreground">Consulte o relatório de crédito da maquininha</p>
                </div>
              )}

              {expectedPix > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="counted-pix">
                    Total recebido em PIX (R$)
                    <span className="ml-1 text-[11px] text-muted-foreground font-normal">· opcional</span>
                  </Label>
                  <Input id="counted-pix" value={countedPix} onChange={(e) => setCountedPix(e.target.value)} placeholder="0,00" inputMode="decimal" />
                  <p className="text-[11px] text-muted-foreground">Confira no aplicativo do banco ou extrato PIX</p>
                </div>
              )}
            </div>

            {err && <p role="alert" className="text-sm text-red-600 mt-3">{err}</p>}

            <div className="flex gap-2 mt-5">
              <Button onClick={confirm} disabled={busy || counted === ""} className="flex-1">
                {busy && <CircleNotch className="h-4 w-4 animate-spin" />} Confirmar fechamento
              </Button>
              <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            </div>
          </>
        )}
      </Card>
    </MotionModal>
  );
}

function SessionDetailModal({
  session,
  salon,
  operatorNames,
  canReopen,
  onReopen,
  onClose,
}: {
  session: Session;
  salon: SalonInfo;
  operatorNames: Record<string, string>;
  canReopen?: boolean;
  onReopen?: () => Promise<void>;
  onClose: () => void;
}) {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [falhou, setFalhou] = useState(false);
  const [busyPdf, setBusyPdf] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    buscarTodos((de, ate) =>
      supabase
        .from("cash_transactions")
        .select("*")
        .eq("session_id", session.id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, ate),
    ).then((r) => {
      if (r.error) setErr("Não conseguimos carregar os lançamentos deste caixa. Verifique a internet, feche e abra de novo.");
      setFalhou(!!r.error);
      setTxs(r.data ?? []);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  const isCashMove = (t: Tx) => t.category === "sangria" || t.category === "suprimento";
  const incomes = txs.filter((t) => t.type === "income" && !isCashMove(t) && !jaRecebidoAntes(t.payment_method));
  const expenses = txs.filter((t) => t.type === "expense" && !isCashMove(t));
  const totalInc = incomes.reduce((s, t) => s + Number(t.amount), 0);
  const totalExp = expenses.reduce((s, t) => s + Number(t.amount), 0);
  const suprimentoTotal = txs.filter((t) => t.category === "suprimento").reduce((s, t) => s + Number(t.amount), 0);
  const sangriaTotal = txs.filter((t) => t.category === "sangria").reduce((s, t) => s + Number(t.amount), 0);

  const incByMethod: Record<string, number> = {};
  for (const m of [...PICKER_METHODS, "cartao"] as const) {
    incByMethod[m] = incomes
      .filter((t) => (t.payment_method ?? "dinheiro") === m)
      .reduce((s, t) => s + Number(t.amount), 0);
  }
  const displayMethods = PICKER_METHODS.filter((m) => (incByMethod[m] ?? 0) > 0 || m === "dinheiro");

  const sessionDate = session.closed_at
    ? new Date(session.closed_at).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })
    : "—";

  const openedByName = session.opened_by ? operatorNames[session.opened_by] : null;
  const closedByName = session.closed_by ? operatorNames[session.closed_by] : null;

  const reportData: ClosingReportData = {
    date: sessionDate,
    openingAmount: Number(session.opening_amount),
    totalIncome: totalInc,
    totalExpense: totalExp,
    incomeByMethod: incByMethod,
    expectedCash: session.expected_amount != null ? Number(session.expected_amount) : Number(session.opening_amount) + (incByMethod["dinheiro"] ?? 0),
    countedCash: session.closing_amount != null ? Number(session.closing_amount) : null,
    difference: session.difference != null ? Number(session.difference) : null,
    suprimentoTotal,
    sangriaTotal,
    openedBy: openedByName,
    closedBy: closedByName,
    openedAt: session.opened_at ?? null,
    closedAt: session.closed_at ?? null,
    entries: txs.map((t) => ({
      createdAt: t.created_at,
      description: t.description ?? "",
      amount: Number(t.amount),
      type: t.type as "income" | "expense",
      method: t.payment_method,
      category: t.category,
    })),
    fileBase: `fechamento-${(session.closed_at ?? "").slice(0, 10)}`,
  };

  async function downloadPdf() {
    setBusyPdf(true);
    try { await generateClosingReportPdf(reportData, salon); } finally { setBusyPdf(false); }
  }

  async function reopen() {
    if (!onReopen) return;
    setReopening(true);
    setErr(null);
    try {
      await onReopen();
    } catch (e) {
      setErr(mensagemRpc(e, "Não foi possível reabrir o caixa. Tente novamente."));
      setReopening(false);
    }
  }

  const waHref = `https://wa.me/?text=${encodeURIComponent(buildClosingReportText(reportData, salon))}`;

  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-md mx-auto max-h-[90vh] flex flex-col p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between p-5 pb-3 border-b border-border">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <ChartBar className="h-5 w-5 text-primary" /> Relatório do Caixa
            </h3>
            <p className="text-sm text-muted-foreground truncate">{sessionDate}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted shrink-0"><X className="h-5 w-5" /></button>
        </div>

        {loading ? (
          <div className="grid place-items-center py-16"><CircleNotch className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : falhou ? (
          <p role="alert" className="p-8 text-center text-sm text-muted-foreground">{err}</p>
        ) : (
          <div className="flex-1 overflow-auto p-5 space-y-4">
            {/* Resumo financeiro */}
            <div className="rounded-[var(--radius)] bg-secondary border border-border p-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-1.5"><TrendUp className="h-3.5 w-3.5 text-emerald-500" /> Total entradas</span>
                <span className="font-semibold text-emerald-600 tabular-nums">{formatBRL(totalInc)}</span>
              </div>
              {totalExp > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5"><TrendDown className="h-3.5 w-3.5 text-red-500" /> Total saídas</span>
                  <span className="font-semibold text-red-600 tabular-nums">−{formatBRL(totalExp)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base pt-1 border-t border-border">
                <span>Saldo líquido</span>
                <span className="tabular-nums">{formatBRL(totalInc - totalExp)}</span>
              </div>
              <div className="border-t border-border pt-2 space-y-1">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Abertura</span>
                  <span className="tabular-nums">{formatBRL(Number(session.opening_amount))}</span>
                </div>
                {session.expected_amount != null && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Esperado em caixa</span>
                    <span className="tabular-nums">{formatBRL(Number(session.expected_amount))}</span>
                  </div>
                )}
                {session.closing_amount != null && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Contado</span>
                    <span className="tabular-nums">{formatBRL(Number(session.closing_amount))}</span>
                  </div>
                )}
                {session.difference != null && (
                  <div className={`flex justify-between text-xs font-semibold ${
                    Number(session.difference) === 0 ? "text-emerald-600"
                    : Number(session.difference) > 0 ? "text-emerald-600"
                    : "text-red-600"
                  }`}>
                    <span>{Number(session.difference) === 0 ? "Conferido" : Number(session.difference) > 0 ? "Sobra" : "Falta"}</span>
                    <span className="tabular-nums">{Number(session.difference) === 0 ? "✓" : formatBRL(Math.abs(Number(session.difference)))}</span>
                  </div>
                )}
                {(openedByName || closedByName) && (
                  <div className="pt-1 mt-1 border-t border-border space-y-0.5">
                    {openedByName && (
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>Aberto por</span>
                        <span>{openedByName}{session.opened_at && ` · ${formatTime(session.opened_at)}`}</span>
                      </div>
                    )}
                    {closedByName && (
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>Fechado por</span>
                        <span>{closedByName}{session.closed_at && ` · ${formatTime(session.closed_at)}`}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Entradas por forma */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">ENTRADAS POR FORMA</p>
              <div className="grid grid-cols-2 gap-2">
                {displayMethods.map((m) => {
                  const Meta = PAY_META[m];
                  return (
                    <div key={m} className="rounded-[var(--radius)] bg-muted px-3 py-2.5 flex items-center gap-2">
                      <Meta.icon className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">{Meta.label}</p>
                        <p className="text-sm font-bold tabular-nums">{formatBRL(incByMethod[m] ?? 0)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Baixar / compartilhar */}
            <div className="flex gap-2">
              <Button onClick={downloadPdf} disabled={busyPdf || loading} variant="outline" className="flex-1">
                {busyPdf ? <CircleNotch className="h-4 w-4 animate-spin" /> : <DownloadSimple className="h-4 w-4" />} Baixar PDF
              </Button>
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 flex-1 h-10 rounded-[var(--radius)] bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
              >
                <ChatCircle className="h-4 w-4" /> WhatsApp
              </a>
            </div>

            {/* Lista de movimentações */}
            {txs.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">MOVIMENTAÇÕES</p>
                <div className="space-y-2">
                  {txs.map((t) => <TxRow key={t.id} t={t} />)}
                </div>
              </div>
            )}

            {/* Reabrir caixa (só o último fechado, sem caixa aberto) */}
            {canReopen && (
              <div className="pt-2 border-t border-border">
                {err && <p role="alert" className="text-sm text-red-600 mb-2">{err}</p>}
                <Button onClick={reopen} disabled={reopening} variant="outline" className="w-full">
                  {reopening ? <CircleNotch className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Reabrir este caixa
                </Button>
                <p className="text-[11px] text-muted-foreground mt-1.5 text-center">
                  Reabre o caixa para corrigir lançamentos. Só disponível para o último caixa fechado.
                </p>
              </div>
            )}
          </div>
        )}
      </Card>
    </MotionModal>
  );
}
