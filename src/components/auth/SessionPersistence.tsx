"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { storeRefreshToken, clearStoredRefreshToken, getStoredRefreshToken, marcarDemo } from "@/lib/auth/persistentSession";

/**
 * Mantém o refresh token espelhado no localStorage enquanto o usuário está
 * logado. Captura no carregamento, a cada rotação de token e ao mandar o app
 * pro segundo plano (pega o mais fresco antes de fechar). Assim, se o iOS
 * apagar o cookie, o SilentRestore consegue reentrar sozinho.
 *
 * Na demonstração não guarda nada: a conta da demo tomaria o lugar da conta da
 * pessoa, e o botão Entrar passaria a levá-la para a demo.
 */
export function SessionPersistence({ demo }: { demo: boolean }) {
  useEffect(() => {
    marcarDemo(demo);
    const supabase = createClient();

    if (demo) {
      // Versões antigas guardavam a sessão da demo: tira, se for ela.
      supabase.auth.getSession().then(({ data }) => {
        if (data.session && data.session.refresh_token === getStoredRefreshToken()) clearStoredRefreshToken();
      });
      return;
    }

    const capture = async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.refresh_token) storeRefreshToken(data.session.refresh_token);
    };

    capture();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearStoredRefreshToken();
        return;
      }
      if (session?.refresh_token) storeRefreshToken(session.refresh_token);
    });

    const onHidden = () => {
      if (document.visibilityState === "hidden") capture();
    };
    document.addEventListener("visibilitychange", onHidden);

    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [demo]);

  return null;
}
