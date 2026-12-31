"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { contaDoAtendimento, type ContaCliente } from "@/lib/conta";

/**
 * Sinal, saldo e cobertura (Clube, pacote) de um atendimento, contando os
 * serviços `extras` que ainda não foram gravados nele. `conta` null = ainda não se
 * sabe: a tela não deve cobrar enquanto isso.
 */
export function useConta(supabase: SupabaseClient, appointmentId: string | null, extras: string[] = []) {
  const [r, setR] = useState<{ id: string; conta: ContaCliente | null } | null>(null);
  // Texto e não lista: a lista nasce nova a cada desenho e buscaria sem parar.
  const chaveExtras = extras.join(",");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!appointmentId) return;
    let vivo = true;
    contaDoAtendimento(supabase, appointmentId, chaveExtras ? chaveExtras.split(",") : []).then(
      (conta) => { if (vivo) setR({ id: appointmentId, conta }); },
      () => { if (vivo) setR({ id: appointmentId, conta: null }); },
    );
    return () => {
      vivo = false;
      // Reabrir a mesma cliente tem que buscar de novo: o saldo pode ter mudado.
      setR(null);
    };
  }, [appointmentId, chaveExtras, tentativa]); // eslint-disable-line react-hooks/exhaustive-deps

  const atual = r && r.id === appointmentId ? r : null;
  return {
    conta: atual?.conta ?? null,
    contaFalhou: !!atual && !atual.conta,
    recarregarConta: () => { setR(null); setTentativa((t) => t + 1); },
  };
}
