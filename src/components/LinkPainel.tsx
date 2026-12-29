"use client";

import { createContext, useContext, useEffect, useRef, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Opcoes = NonNullable<Parameters<ReturnType<typeof useRouter>["prefetch"]>[1]>;
export const PAGINA_INTEIRA = { kind: "full" as Opcoes["kind"] };

/** Quem troca de página é o PanelShell, que sabe quando ela está a caminho. */
export const IrPara = createContext<((href: string) => void) | null>(null);

/** Mouse só de passagem pelo menu não conta como intenção. */
const PAIROU_MS = 50;

/**
 * Link do painel: busca a página inteira quando o mouse para nele ou o dedo
 * encosta, e o clique já encontra o conteúdo. A validade do que foi buscado é o
 * `staleTimes.static` do next.config. A busca automática do Next fica desligada:
 * ela pedia uma vez por link visível, e uma lista de clientes tem 30.
 */
export function LinkPainel({ href, onPointerEnter, onPointerLeave, onPointerDown, ...resto }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const ir = useContext(IrPara);
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  const buscar = () => {
    window.clearTimeout(espera.current);
    if (href.startsWith("#")) return;
    router.prefetch(href, PAGINA_INTEIRA);
  };
  return (
    <Link
      href={href}
      {...resto}
      prefetch={false}
      onNavigate={(e) => {
        // Trecho da própria página: quem rola é o navegador.
        if (!ir || href.startsWith("#")) return;
        e.preventDefault();
        ir(href);
      }}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType === "mouse") espera.current = window.setTimeout(buscar, PAIROU_MS);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        window.clearTimeout(espera.current);
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        buscar();
      }}
    />
  );
}
