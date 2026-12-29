"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui";
import { contaNoCookie } from "@/lib/auth/contaNoAparelho";
import { getStoredRefreshToken } from "@/lib/auth/persistentSession";

// O formulário traz o cliente do Supabase, que pesava na landing de todo
// visitante. Agora só desce quando a pessoa abre o modal.
const LoginForm = dynamic(
  () => import("@/components/auth/LoginForm").then((m) => m.LoginForm),
  { ssr: false, loading: () => <div className="h-56" aria-hidden /> },
);
import {
  X,
} from "@phosphor-icons/react/dist/ssr";

/**
 * Botão "Entrar" da landing que abre um modal de login, evitando uma
 * navegação extra. A rota /entrar segue existindo como fallback para
 * redirects de middleware, logout e deep-links.
 *
 * Quem já está conectado não vê formulário nenhum: vai direto ao painel.
 */
export function LoginButton() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  function entrar() {
    const conta = contaNoCookie(document.cookie);
    if (conta === "conta") { window.location.assign("/painel"); return; }
    // O celular apagou o cookie, mas sobrou a cópia: /entrar reconecta sozinho.
    if (!conta && getStoredRefreshToken()) { window.location.assign("/entrar"); return; }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <Button variant="outline" size="sm" onClick={entrar}>
        Entrar
      </Button>

      {open && mounted && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-modal-title"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />

          {/* Card */}
          <div className="relative w-full max-w-sm rounded-[var(--radius)] border border-border bg-card p-6 sm:p-7 shadow-2xl">
            <button
              onClick={() => setOpen(false)}
              aria-label="Fechar"
              className="absolute right-4 top-4 p-1 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition"
            >
              <X className="h-5 w-5" />
            </button>

            <Image
              src="/logo-landing.webp"
              alt="Zulan"
              width={1396}
              height={373}
              className="h-8 w-auto"
            />

            <h2 id="login-modal-title" className="font-display text-xl mt-4">
              Bem-vinda de volta
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Acesse o painel do seu salão.
            </p>

            <div className="mt-6">
              <LoginForm onSuccess={() => setOpen(false)} />
            </div>

            <p className="mt-6 text-sm text-muted-foreground text-center">
              Ainda não tem salão?{" "}
              <Link
                href="/criar-salao"
                className="text-primary font-medium"
                onClick={() => setOpen(false)}
              >
                Criar agora
              </Link>
            </p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
