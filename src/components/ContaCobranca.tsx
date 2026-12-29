"use client";

import { Switch } from "@/components/Switch";
import { formatBRL } from "@/lib/utils";
import type { ContaCliente, dividirConta } from "@/lib/conta";

/** Sinal pago e saldo da cliente dentro de uma cobrança. */
export function ContaCobranca({ conta, divisao, usarSaldo, onUsarSaldo, disabled }: {
  conta: ContaCliente;
  divisao: ReturnType<typeof dividirConta>;
  usarSaldo: boolean;
  onUsarSaldo: (v: boolean) => void;
  disabled?: boolean;
}) {
  if (conta.sinal <= 0 && divisao.podeUsar <= 0) return null;
  return (
    <div className="mt-3 rounded-[var(--radius)] border border-border px-4 py-3 space-y-2 text-sm">
      {conta.sinal > 0 && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Sinal já pago</span>
          <span className="font-medium tabular-nums">−{formatBRL(divisao.sinal)}</span>
        </div>
      )}
      {divisao.podeUsar > 0 && (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            Usar saldo da cliente
            <span className="block text-xs text-muted-foreground">Ela tem {formatBRL(conta.saldo)}</span>
          </span>
          <span className="flex items-center gap-2.5 shrink-0">
            {usarSaldo && <span className="font-medium tabular-nums">−{formatBRL(divisao.saldo)}</span>}
            <Switch checked={usarSaldo} onChange={onUsarSaldo} disabled={disabled} label="Usar saldo da cliente" />
          </span>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
        <span className="font-medium">Falta receber</span>
        <span className="font-display text-lg font-bold text-primary tabular-nums">{formatBRL(divisao.falta)}</span>
      </div>
      {divisao.sobraSinal > 0 && (
        <p className="text-xs text-muted-foreground">
          O sinal foi maior que a conta: {formatBRL(divisao.sobraSinal)} viram saldo da cliente.
        </p>
      )}
    </div>
  );
}
