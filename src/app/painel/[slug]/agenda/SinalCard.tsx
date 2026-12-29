"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input, Label } from "@/components/ui";
import { PAY_META, PICKER_METHODS } from "@/components/PaymentPickerModal";
import { mensagemRpc } from "@/lib/erroSupabase";
import { prazoTexto, situacaoSinal, type SituacaoSinal } from "@/lib/conta";
import { formatBRL } from "@/lib/utils";
import { CircleNotch, Ticket } from "@phosphor-icons/react/dist/ssr";

const emReais = (v: number) => v.toFixed(2).replace(".", ",");

/** Sinal do agendamento: registrar, ver e decidir o destino. */
export function SinalCard({ appointmentId, status, versao, podeReceber, podeDecidir, onMudou }: {
  appointmentId: string;
  status: string;
  versao: number;
  podeReceber: boolean;
  podeDecidir: boolean;
  onMudou: () => void;
}) {
  const supabase = createClient();
  const [s, setS] = useState<SituacaoSinal | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [valor, setValor] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    situacaoSinal(supabase, appointmentId).then(
      (r) => { if (vivo) { setS(r); setFalhou(false); } },
      () => { if (vivo) setFalhou(true); },
    );
    return () => { vivo = false; };
  }, [appointmentId, versao, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  if (falhou) {
    return (
      <p role="alert" className="text-xs text-red-600">
        Não deu para carregar o sinal.{" "}
        <button type="button" className="underline" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>
      </p>
    );
  }
  if (!s) return null;
  const d = s.deposit;
  const emAberto = status === "pending" || status === "confirmed";
  // "credited" com o horário ainda de pé: a recepção tirou o sinal daqui.
  const podeRegistrar = emAberto && podeReceber && !!s.client_id && d?.status !== "held";
  if (!d && !(s.enabled && emAberto)) return null;

  async function rodar(chave: string, fn: string, params: Record<string, unknown>) {
    setBusy(chave); setErr(null);
    const { data, error } = await supabase.rpc(fn as never, params as never);
    setBusy(null);
    if (error) { setErr(mensagemRpc(error, "Não deu para salvar. Tente de novo.")); return; }
    setS(data as unknown as SituacaoSinal);
    setAberto(false);
    onMudou();
  }

  const amount = Math.round((parseFloat(valor.replace(/\./g, "").replace(",", ".")) || 0) * 100) / 100;
  const registrar = (m: string) =>
    rodar(m, "register_deposit", { p_appointment: appointmentId, p_amount: amount, p_payment_method: m });
  const decidir = (para: "credit" | "salon") =>
    d && rodar(para, "settle_deposit", { p_deposit: d.id, p_to: para });

  const prazo = prazoTexto(d?.cancel_hours ?? s.cancel_hours);
  const texto = !d ? "Ainda não foi pago"
    : d.status === "held" ? `Pago em ${(PAY_META[d.method]?.label ?? d.method).toLowerCase()}`
    : d.status === "used" ? "Abatido da conta"
    : d.status === "credited" ? "Virou saldo da cliente"
    : "Ficou com o salão";

  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Sinal</p>
      <div className="rounded-[var(--radius)] bg-secondary border border-border px-3.5 py-3 space-y-3 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 min-w-0">
            <Ticket aria-hidden className={`h-4 w-4 shrink-0 ${d?.status === "held" ? "text-emerald-600" : "text-muted-foreground"}`} />
            {texto}
          </span>
          {d && <span className="font-semibold tabular-nums shrink-0">{formatBRL(Number(d.amount))}</span>}
        </div>

        {d?.status === "held" && emAberto && (
          <p className="text-xs text-muted-foreground">
            Cancelando pelo link até {prazo} antes, vira saldo dela. Depois disso, ou se faltar, fica com o salão.
          </p>
        )}

        {d && podeDecidir && (d.status === "credited" || d.status === "forfeited") && !emAberto && (
          <Button
            variant="outline" size="sm" className="w-full" disabled={!!busy}
            onClick={() => decidir(d.status === "credited" ? "salon" : "credit")}
          >
            {busy && <CircleNotch className="h-4 w-4 animate-spin" />}
            {d.status === "credited" ? "Ficar com o sinal" : "Devolver como saldo"}
          </Button>
        )}

        {podeRegistrar && !aberto && (
          <Button
            variant="outline" size="sm" className="w-full"
            onClick={() => { setValor(emReais(Number(s.suggested))); setErr(null); setAberto(true); }}
          >
            Registrar sinal
          </Button>
        )}

        {podeRegistrar && aberto && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sinal-valor">Valor recebido (R$)</Label>
              <Input id="sinal-valor" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" autoFocus />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[...PICKER_METHODS, ...(Number(s.balance) > 0 ? ["saldo"] : [])].map((m) => {
                const Meta = PAY_META[m];
                return (
                  <button
                    key={m} type="button" disabled={!!busy || amount <= 0} onClick={() => registrar(m)}
                    className={`flex items-center gap-2 rounded-[var(--radius)] border border-border bg-card p-2.5 text-xs font-medium hover:border-primary transition disabled:opacity-60 ${m === "saldo" ? "col-span-2" : ""}`}
                  >
                    {busy === m ? <CircleNotch className="h-4 w-4 animate-spin" /> : <Meta.icon className="h-4 w-4 text-primary shrink-0" />}
                    {Meta.label}{m === "saldo" ? ` (tem ${formatBRL(Number(s.balance))})` : ""}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setAberto(false)} className="text-xs text-muted-foreground hover:text-foreground">
              Cancelar
            </button>
          </div>
        )}
        {err && <p role="alert" className="text-xs text-red-600">{err}</p>}
      </div>
    </div>
  );
}
