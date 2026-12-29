"use client";

/** Pede à agenda de hoje que abra o primeiro atendimento sem baixa. */
export const ABRIR_SEM_BAIXA = "zulan:abrir-sem-baixa";

export function VerSemBaixa({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(ABRIR_SEM_BAIXA))}>
      {children}
    </button>
  );
}
