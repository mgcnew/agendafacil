"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MotionModal } from "@/components/MotionModal";
import { Button, Card, Input, Label } from "@/components/ui";
import { PAY_META, PICKER_METHODS } from "@/components/PaymentPickerModal";
import { mensagemRpc } from "@/lib/erroSupabase";
import { formatBRL, formatDate, formatTime } from "@/lib/utils";
import { CircleNotch, Minus, Plus, X } from "@phosphor-icons/react/dist/ssr";

export type SaldoCliente = {
  balance: number;
  /** sinais pagos em horários que ainda vão acontecer */
  held: number;
  entries: {
    id: string; amount: number; kind: string; payment_method: string | null;
    note: string | null; created_at: string; by_name: string | null;
  }[];
};

const MOTIVO: Record<string, string> = {
  deposit: "Saldo adicionado",
  change: "Troco guardado",
  use: "Usado em atendimento",
  refund: "Devolvido em dinheiro",
  reversal: "Lançamento estornado",
  charge_reversal: "Cobrança estornada",
  signal_payment: "Usado como sinal",
  signal_credit: "Sinal devolvido como saldo",
  signal_undo: "Sinal retirado do saldo",
  signal_excess: "Sobra do sinal",
};

export function SaldoTab({ clientId, nome, saldo, podeReceber, onSaved }: {
  clientId: string;
  nome: string;
  saldo: SaldoCliente;
  podeReceber: boolean;
  onSaved: () => void;
}) {
  const [modal, setModal] = useState<"add" | "refund" | null>(null);
  return (
    <div className="max-w-xl space-y-5">
      <Card className="p-6">
        <p className="text-sm text-muted-foreground">Saldo de {nome}</p>
        <p className="font-display text-3xl font-bold tabular-nums mt-1">{formatBRL(Number(saldo.balance))}</p>
        <p className="text-sm text-muted-foreground mt-1">
          Ela usa em qualquer serviço, na hora de pagar. Não tem validade.
          {Number(saldo.held) > 0 && <> Além disso, tem {formatBRL(Number(saldo.held))} de sinal pago em horário marcado.</>}
        </p>
        {podeReceber && (
          <div className="flex gap-2 mt-4 flex-wrap">
            <Button onClick={() => setModal("add")}><Plus aria-hidden className="h-4 w-4" /> Adicionar saldo</Button>
            {Number(saldo.balance) > 0 && (
              <Button variant="outline" onClick={() => setModal("refund")}><Minus aria-hidden className="h-4 w-4" /> Devolver</Button>
            )}
          </div>
        )}
      </Card>

      {saldo.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nada por aqui ainda. O saldo também entra quando você guarda o troco na hora de receber.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-[var(--radius)] border border-border bg-card">
          {saldo.entries.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {MOTIVO[e.kind] ?? "Lançamento"}
                  {(e.kind === "deposit" || e.kind === "refund") && e.payment_method && (
                    <span className="font-normal text-muted-foreground"> · {PAY_META[e.payment_method]?.label ?? e.payment_method}</span>
                  )}
                </p>
                {e.note && <p className="text-xs break-words">{e.note}</p>}
                <p className="text-xs text-muted-foreground">
                  {formatDate(e.created_at)} {formatTime(e.created_at)}{e.by_name ? ` · ${e.by_name}` : ""}
                </p>
              </div>
              <span className={`font-semibold tabular-nums shrink-0 ${Number(e.amount) > 0 ? "text-emerald-600" : "text-red-600"}`}>
                {Number(e.amount) > 0 ? "+" : "−"}{formatBRL(Math.abs(Number(e.amount)))}
              </span>
            </li>
          ))}
        </ul>
      )}

      {modal && (
        <SaldoModal
          tipo={modal} clientId={clientId} nome={nome} disponivel={Number(saldo.balance)}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); onSaved(); }}
        />
      )}
    </div>
  );
}

function SaldoModal({ tipo, clientId, nome, disponivel, onClose, onDone }: {
  tipo: "add" | "refund"; clientId: string; nome: string; disponivel: number;
  onClose: () => void; onDone: () => void;
}) {
  const supabase = createClient();
  const [valor, setValor] = useState("");
  const [nota, setNota] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const amount = Math.round((parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0) * 100) / 100;
  const passou = tipo === "refund" && amount > disponivel;

  async function salvar(metodo: string) {
    setBusy(metodo); setErr(null);
    const { error } = await supabase.rpc((tipo === "add" ? "add_client_credit" : "refund_client_credit") as never, {
      p_client: clientId, p_amount: amount, p_payment_method: metodo, p_note: nota || null,
    } as never);
    if (error) { setErr(mensagemRpc(error, "Não deu para salvar. Tente de novo.")); setBusy(null); return; }
    onDone();
  }

  return (
    <MotionModal onClose={onClose}>
      <Card className="w-full sm:max-w-sm mx-auto p-6 rounded-b-none sm:rounded-[var(--radius)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold truncate">
            {tipo === "add" ? "Adicionar saldo" : "Devolver saldo"}
          </h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 rounded hover:bg-muted shrink-0"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm text-muted-foreground">
          {tipo === "add"
            ? `O valor entra no caixa agora e fica guardado para ${nome} usar depois.`
            : `O valor sai do caixa agora. ${nome} tem ${formatBRL(disponivel)}.`}
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="saldo-valor">Valor (R$)</Label>
          <Input id="saldo-valor" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" autoFocus />
          {passou && <p className="text-xs text-red-600">Maior que o saldo dela.</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="saldo-nota">Observação (opcional)</Label>
          <Input id="saldo-nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} />
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-2">
            {tipo === "add" ? "Como ela pagou? Toque para salvar:" : "Como você devolveu? Toque para salvar:"}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PICKER_METHODS.map((m) => {
              const Meta = PAY_META[m];
              return (
                <button
                  key={m} type="button" onClick={() => salvar(m)} disabled={!!busy || amount <= 0 || passou}
                  className="flex items-center gap-2.5 rounded-[var(--radius)] border border-border p-3 text-sm font-medium hover:border-primary hover:bg-primary/5 transition disabled:opacity-60"
                >
                  {busy === m ? <CircleNotch className="h-5 w-5 animate-spin" /> : <Meta.icon className="h-5 w-5 text-primary shrink-0" />}
                  {Meta.label}
                </button>
              );
            })}
          </div>
        </div>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      </Card>
    </MotionModal>
  );
}
