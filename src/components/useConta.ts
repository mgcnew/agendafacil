"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { contaDoAtendimento, type ContaCliente } from "@/lib/conta";

/**
 * Sinal e saldo da cliente de um atendimento. `conta` null = ainda não se
 * sabe: a tela não deve cobrar enquanto isso.
 */
export function useConta(supabase: SupabaseClient, appointmentId: string | null) {
  const [r, setR] = useState<{ id: string; conta: ContaCliente | null } | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!appointmentId) return;
    let vivo = true;
    contaDoAtendimento(supabase, appointmentId).then(
      (conta) => { if (vivo) setR({ id: appointmentId, conta }); },
      () => { if (vivo) setR({ id: appointmentId, conta: null }); },
    );
    return () => {
      vivo = false;
      // Reabrir a mesma cliente tem que buscar de novo: o saldo pode ter mudado.
      setR(null);
    };
  }, [appointmentId, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  const atual = r && r.id === appointmentId ? r : null;
  return {
    conta: atual?.conta ?? null,
    contaFalhou: !!atual && !atual.conta,
    recarregarConta: () => { setR(null); setTentativa((t) => t + 1); },
  };
}
