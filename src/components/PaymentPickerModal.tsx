"use client";

import { useState } from "react";
import { mensagemRpc } from "@/lib/erroSupabase";
import { MotionModal } from "@/components/MotionModal";
import { Button, Card, Input, Label } from "@/components/ui";
import { formatBRL } from "@/lib/utils";
import { ContaCobranca } from "@/components/ContaCobranca";
import { CoberturaCobranca } from "@/components/CoberturaCobranca";
import { Switch } from "@/components/Switch";
import { dividirConta, type ContaCliente } from "@/lib/conta";
import {
  CaretLeft,
  Check,
  CircleNotch,
  CreditCard,
  DeviceMobile,
  Gift,
  IdentificationCard,
  Package,
  Money,
  PiggyBank,
  Ticket,
  X,
} from "@phosphor-icons/react/dist/ssr";

export const PAY_META: Record<string, { label: string; icon: React.ElementType }> = {
  dinheiro: { label: "Dinheiro", icon: Money },
  pix: { label: "Pix", icon: DeviceMobile },
  debito: { label: "Débito", icon: CreditCard },
  credito: { label: "Crédito", icon: CreditCard },
  cartao: { label: "Cartão", icon: CreditCard }, // legado — exibição de dados antigos
  // Pagos antes: não são dinheiro novo no caixa (ver jaRecebidoAntes).
  saldo: { label: "Saldo da cliente", icon: PiggyBank },
  sinal: { label: "Sinal já pago", icon: Ticket },
  clube: { label: "Clube", icon: IdentificationCard },
  pacote: { label: "Pacote", icon: Package },
};

export const PICKER_METHODS = ["dinheiro", "pix", "debito", "credito"] as const;

/** Vale de conquista que a cliente pode usar nesta cobrança. */
export type ValeOpcao = {
  id: string;
  /** "Toda a equipe" */
  title: string;
  /** "15% de desconto" */
  label: string;
  /** quanto desconta aqui; null = não se aplica (ex.: serviço grátis fora do atendimento) */
  discount: number | null;
  /** por que não se aplica */
  motivo?: string;
};

/** Texto do botão quando não falta receber nada. */
export function rotuloQuitado(conta: ContaCliente | null, liquido: number): string {
  if (liquido > 0) return "Concluir, já está pago";
  const fontes = new Set(conta?.cobertura?.lines.map((l) => l.source).filter(Boolean));
  return fontes.size !== 1 ? "Concluir, já está pago" : fontes.has("club") ? "Concluir pelo Clube" : "Concluir pelo pacote";
}

/**
 * Modal de cobrança/venda usado tanto pelo Caixa quanto pela Agenda ao
 * finalizar um atendimento — mesmo componente nos dois lugares pra evitar
 * discrepância entre os fluxos (desconto, split e troco se comportam
 * idênticos onde quer que o fechamento aconteça).
 */
export function PaymentPickerModal({
  title, subtitle, total: totalCheio, confirmLabel, extra,
  allowDiscount = false, maxDiscountPercent = 0,
  allowSplit = false,
  vales = [],
  conta = null, servicos: servicosCheio,
  onClose, onConfirm,
}: {
  title: string;
  subtitle?: string;
  /** valor cheio; o que Clube ou pacote pagam sai daqui pela `conta` */
  total: number;
  confirmLabel: string;
  extra?: React.ReactNode;
  allowDiscount?: boolean;
  maxDiscountPercent?: number;
  allowSplit?: boolean;
  /** vales de conquista da cliente (só em cobrança de atendimento) */
  vales?: ValeOpcao[];
  /** sinal e saldo da cliente (só em cobrança de atendimento) */
  conta?: ContaCliente | null;
  /** parte do total que sinal e saldo podem pagar; padrão: tudo */
  servicos?: number;
  onClose: () => void;
  onConfirm: (
    payment: string,
    discount: number,
    splits?: { method: string; amount: number }[],
    rewardId?: string | null,
    uso?: { saldo: number; troco: number },
    coberto?: number,
  ) => Promise<void>;
}) {
  const coberto = Number(conta?.cobertura?.covered ?? 0);
  const total = Math.max(0, totalCheio - coberto);
  const servicos = servicosCheio == null ? undefined : Math.max(0, servicosCheio - coberto);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [discMode, setDiscMode] = useState<"percent" | "value">("percent");
  const [discInput, setDiscInput] = useState("");
  const [cashMode, setCashMode] = useState(false);
  const [received, setReceived] = useState("");
  const [splitMode, setSplitMode] = useState(false);
  const [splits, setSplits] = useState<{ method: string; amount: string }[]>([]);

  const showDiscount = allowDiscount && maxDiscountPercent > 0;
  const maxValue = total * maxDiscountPercent / 100;
  const rawDisc = discMode === "percent"
    ? total * (parseFloat(discInput.replace(",", ".")) || 0) / 100
    : parseFloat(discInput.replace(",", ".")) || 0;
  const discount = showDiscount ? Math.round(Math.min(Math.max(0, rawDisc), maxValue, total) * 100) / 100 : 0;
  // Vale de conquista: soma com o desconto manual, sem passar do total. O
  // banco recalcula ao finalizar; aqui é só para a conta bater na tela.
  const [valeId, setValeId] = useState<string | null>(null);
  const vale = vales.find((v) => v.id === valeId && v.discount != null) ?? null;
  const valeDesconto = vale ? Math.min(vale.discount ?? 0, total) : 0;
  const descontoTotal = Math.min(discount + valeDesconto, total);
  const net = total - descontoTotal;
  const [usarSaldo, setUsarSaldo] = useState(false);
  const [guardarTroco, setGuardarTroco] = useState(false);
  const divisao = dividirConta({ total, servicos: servicos ?? total, desconto: descontoTotal, conta, usarSaldo });
  // O que ainda entra agora: é sobre isto que valem troco e divisão.
  const falta = divisao.falta;
  const quitado = falta <= 0 && (divisao.sinal > 0 || divisao.saldo > 0 || coberto > 0);
  const receivedNum = parseFloat(received.replace(",", ".")) || 0;
  const troco = Math.round((receivedNum - falta) * 100) / 100;
  const podeGuardarTroco = !!conta?.temCliente && divisao.faltaServicos > 0 && troco > 0;
  const trocoGuardado = podeGuardarTroco && guardarTroco ? troco : 0;

  const splitMethods = splits.map((sp) => sp.method);
  const availableSplitMethods = PICKER_METHODS.filter((m) => !splitMethods.includes(m));
  const splitsTotal = splits.reduce((s, sp) => s + (parseFloat(sp.amount.replace(",", ".")) || 0), 0);
  const splitRemaining = falta - splitsTotal;
  const splitReady = splits.length >= 2 && Math.abs(splitRemaining) < 0.01;

  function addSplit(method: string) {
    setSplits((prev) => [...prev, { method, amount: "" }]);
  }
  function removeSplit(i: number) {
    setSplits((prev) => prev.filter((_, j) => j !== i));
  }
  function updateSplitAmount(i: number, amount: string) {
    setSplits((prev) => prev.map((sp, j) => (j === i ? { ...sp, amount } : sp)));
  }

  async function confirm(m: string) {
    setBusy(m);
    setErr(null);
    try {
      await onConfirm(m, discount, undefined, vale?.id ?? null, {
        saldo: divisao.saldo,
        troco: m === "dinheiro" ? trocoGuardado : 0,
      }, coberto);
    } catch (e) {
      setErr(mensagemRpc(e, "Não foi possível concluir. Tente novamente."));
      setBusy(null);
    }
  }

  async function confirmSplits() {
    const parsed = splits
      .map((sp) => ({ method: sp.method, amount: parseFloat(sp.amount.replace(",", ".")) || 0 }))
      .filter((sp) => sp.amount > 0);
    if (parsed.length < 2) return;
    setBusy("split");
    setErr(null);
    try {
      await onConfirm("split", discount, parsed, vale?.id ?? null, { saldo: divisao.saldo, troco: 0 }, coberto);
    } catch (e) {
      setErr(mensagemRpc(e, "Não foi possível concluir. Tente novamente."));
      setBusy(null);
    }
  }

  function pick(m: string) {
    if (m === "dinheiro") { setCashMode(true); return; }
    confirm(m);
  }

  return (
    <MotionModal onClose={onClose}>
      <Card className="w-full sm:max-w-sm mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)]">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-display text-lg font-bold truncate">{title}</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted shrink-0"><X className="h-5 w-5" /></button>
        </div>
        {subtitle && <p className="text-sm text-muted-foreground truncate">{subtitle}</p>}
        {extra}
        <CoberturaCobranca cobertura={conta?.cobertura} />

        {showDiscount && total > 0 && (
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Desconto</Label>
              <div className="inline-flex rounded-[var(--radius)] border border-border p-0.5">
                {(["percent", "value"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDiscMode(mode)}
                    className={`px-2.5 py-0.5 text-xs font-medium rounded-[calc(var(--radius)-0.2rem)] transition ${
                      discMode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {mode === "percent" ? "%" : "R$"}
                  </button>
                ))}
              </div>
            </div>
            <Input
              value={discInput}
              onChange={(e) => setDiscInput(e.target.value)}
              inputMode="decimal"
              placeholder={discMode === "percent" ? "0" : "0,00"}
            />
            <p className="text-[11px] text-muted-foreground">
              Máx {maxDiscountPercent}% ({formatBRL(maxValue)}){discount > 0 ? ` · aplicado −${formatBRL(discount)}` : ""}
            </p>
          </div>
        )}

        {vales.length > 0 && total > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-medium flex items-center gap-1.5">
              <Gift className="h-4 w-4 text-amber-500" aria-hidden /> Recompensa da cliente
            </p>
            {vales.map((v) => {
              const ativo = valeId === v.id;
              const usavel = v.discount != null;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={!usavel || !!busy}
                  aria-pressed={ativo}
                  onClick={() => setValeId(ativo ? null : v.id)}
                  className={`w-full text-left rounded-[var(--radius)] border px-3 py-2 transition disabled:opacity-60 ${
                    ativo ? "border-amber-400 bg-amber-50 dark:bg-amber-400/10" : "border-border hover:border-amber-300"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm">
                      <b>{v.label}</b> <span className="text-muted-foreground">· {v.title}</span>
                    </span>
                    {usavel && (
                      <span className="text-xs font-semibold shrink-0">
                        {ativo ? `−${formatBRL(v.discount ?? 0)}` : "Usar"}
                      </span>
                    )}
                  </span>
                  {!usavel && v.motivo && <span className="block text-[11px] text-muted-foreground mt-0.5">{v.motivo}</span>}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-baseline justify-between rounded-[var(--radius)] bg-secondary border border-border px-4 py-3 mt-4">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="font-display text-2xl font-bold">
            {descontoTotal > 0 && <span className="line-through text-muted-foreground text-base font-normal mr-2">{formatBRL(total)}</span>}
            {formatBRL(net)}
          </span>
        </div>
        {conta && (
          <ContaCobranca
            conta={conta}
            divisao={divisao}
            usarSaldo={usarSaldo}
            onUsarSaldo={setUsarSaldo}
            disabled={!!busy}
          />
        )}
        {err && <p role="alert" className="text-sm text-red-600 mt-3">{err}</p>}

        {quitado ? (
          <Button
            onClick={() => confirm(divisao.saldo > 0 ? "saldo" : "sinal")}
            disabled={busy !== null}
            className="w-full mt-4"
          >
            {busy ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {rotuloQuitado(conta, net)}
          </Button>
        ) : /* ── modo split ── */
        splitMode ? (
          <div className="mt-4 space-y-3">
            <button
              onClick={() => { setSplitMode(false); setSplits([]); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <CaretLeft className="h-3.5 w-3.5" /> voltar
            </button>

            {availableSplitMethods.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground mb-2">Adicionar forma:</p>
                <div className="flex gap-2 flex-wrap">
                  {availableSplitMethods.map((m) => {
                    const Meta = PAY_META[m];
                    return (
                      <button
                        key={m}
                        onClick={() => addSplit(m)}
                        className="flex items-center gap-1.5 text-xs border border-border rounded-[var(--radius)] px-3 py-1.5 hover:border-primary hover:bg-primary/5 transition"
                      >
                        <Meta.icon className="h-3.5 w-3.5 text-primary" /> + {Meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {splits.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Adicione ao menos duas formas de pagamento.</p>
            ) : (
              <div className="space-y-2">
                {splits.map((sp, i) => {
                  const Meta = PAY_META[sp.method];
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 w-24 shrink-0">
                        <Meta.icon className="h-4 w-4 text-primary shrink-0" />
                        <span className="text-sm font-medium">{Meta.label}</span>
                      </div>
                      <Input
                        value={sp.amount}
                        onChange={(e) => updateSplitAmount(i, e.target.value)}
                        inputMode="decimal"
                        placeholder="0,00"
                        className="flex-1"
                      />
                      <button
                        onClick={() => removeSplit(i)}
                        className="h-9 w-9 grid place-items-center rounded-[var(--radius)] hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {splits.length > 0 && (
              <div className={`flex items-center justify-between rounded-[var(--radius)] px-4 py-3 text-sm font-semibold ${
                Math.abs(splitRemaining) < 0.01
                  ? "bg-emerald-500/12 text-emerald-600"
                  : splitRemaining > 0
                  ? "bg-amber-500/12 text-amber-700"
                  : "bg-red-500/12 text-red-600"
              }`}>
                <span>{Math.abs(splitRemaining) < 0.01 ? "Divisão completa" : splitRemaining > 0 ? "Falta" : "Excede"}</span>
                <span className="font-display text-base">
                  {Math.abs(splitRemaining) < 0.01 ? "✓" : formatBRL(Math.abs(splitRemaining))}
                </span>
              </div>
            )}

            <Button onClick={confirmSplits} disabled={busy !== null || !splitReady} className="w-full">
              {busy === "split" ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Confirmar divisão
            </Button>
          </div>

        ) : cashMode ? (
          /* ── sub-etapa dinheiro: troco ── */
          <div className="mt-4 space-y-3">
            <button onClick={() => { setCashMode(false); setReceived(""); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <CaretLeft className="h-3.5 w-3.5" /> outras formas
            </button>
            <div className="space-y-1.5">
              <Label htmlFor="received">Valor recebido (R$)</Label>
              <Input id="received" autoFocus value={received} onChange={(e) => setReceived(e.target.value)} inputMode="decimal" placeholder={formatBRL(falta)} />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {[falta, 50, 100, 200].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setReceived(v === falta ? falta.toFixed(2).replace(".", ",") : String(v))}
                  className="flex-1 min-w-[4rem] rounded-[var(--radius)] border border-border px-2 py-1.5 text-xs font-medium hover:border-primary hover:bg-primary/5 transition"
                >
                  {v === falta ? "Exato" : formatBRL(v)}
                </button>
              ))}
            </div>
            {received !== "" && (
              <div className={`flex items-center justify-between rounded-[var(--radius)] px-4 py-3 text-sm font-semibold ${
                troco < 0 ? "bg-red-50 text-red-700" : "bg-emerald-500/12 text-emerald-600"
              }`}>
                <span>{troco < 0 ? "Falta" : "Troco"}</span>
                <span className="font-display text-base">{formatBRL(Math.abs(troco))}</span>
              </div>
            )}
            {podeGuardarTroco && (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border px-4 py-3 text-sm">
                <span>
                  Guardar o troco como saldo
                  <span className="block text-xs text-muted-foreground">
                    {guardarTroco ? "Não devolva o troco: fica na ficha dela." : "Ela usa na próxima visita."}
                  </span>
                </span>
                <Switch checked={guardarTroco} onChange={setGuardarTroco} disabled={!!busy} label="Guardar o troco como saldo" />
              </div>
            )}
            <Button onClick={() => confirm("dinheiro")} disabled={busy !== null || (received !== "" && troco < 0)} className="w-full">
              {busy ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Money className="h-4 w-4" />} Confirmar em dinheiro
            </Button>
          </div>

        ) : (
          /* ── seleção da forma ── */
          <>
            <p className="text-xs text-muted-foreground mt-4 mb-2">{confirmLabel} — escolha a forma de pagamento:</p>
            <div className="grid grid-cols-2 gap-2">
              {PICKER_METHODS.map((m) => {
                const Meta = PAY_META[m];
                return (
                  <button
                    key={m}
                    onClick={() => pick(m)}
                    disabled={busy !== null}
                    className="flex items-center gap-2.5 rounded-[var(--radius)] border border-border p-3.5 hover:border-primary hover:bg-primary/5 transition disabled:opacity-60"
                  >
                    {busy === m ? <CircleNotch className="h-5 w-5 animate-spin" /> : <Meta.icon className="h-5 w-5 text-primary shrink-0" />}
                    <span className="text-sm font-medium">{Meta.label}</span>
                  </button>
                );
              })}
            </div>
            {allowSplit && (
              <button onClick={() => setSplitMode(true)} className="w-full mt-3 text-xs text-primary hover:underline py-1">
                Dividir entre formas de pagamento
              </button>
            )}
          </>
        )}
      </Card>
    </MotionModal>
  );
}
