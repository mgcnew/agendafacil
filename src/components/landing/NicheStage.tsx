"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, WhatsappLogo } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/utils";
import s from "./NicheStage.module.css";

/**
 * "Feito para o salão / a barbearia": um palco só, que se transforma.
 *
 * Cada cena usa o tema real do produto (data-niche / data-color): cores, raio e
 * a letra dos títulos são as que a cliente vê na página daquele negócio. Mudou
 * o tema em globals.css, mudou aqui. Serviços e preços são os da demonstração.
 *
 * Não troca sozinho de propósito: o hero logo acima já se move o tempo todo.
 */
const CENAS = [
  {
    id: "salao",
    aba: "o salão",
    tema: { "data-niche": "feminino", "data-color": "a" },
    img: "/nicho-salao.jpg",
    alt: "Cabeleireira escovando o cabelo de uma cliente sorridente num salão de beleza claro",
    foco: "object-[52%_center]",
    nome: "Studio Marina",
    sub: "Cabelo, unhas, estética e sobrancelha",
    servicos: [
      ["Coloração", "2h", "R$ 180"],
      ["Escova", "45 min", "R$ 50"],
      ["Manicure", "40 min", "R$ 35"],
      ["Design de sobrancelha", "30 min", "R$ 40"],
    ],
    msg: ["Oi, Ana! Tudo bem? 💛", "Seu horário está confirmado: sexta às 15:00, coloração com a Marina."],
    demo: { href: "/demo/salao", label: "Ver demonstração do salão" },
    pagina: null,
  },
  {
    id: "barbearia",
    aba: "a barbearia",
    tema: { "data-niche": "barbearia" },
    img: "/nicho-barbearia.jpg",
    alt: "Barbeiro aparando a barba de um cliente numa cadeira de couro, numa barbearia de tijolinho",
    foco: "object-[58%_center]",
    nome: "Barbearia do Bruno",
    sub: "Corte, barba e o clima da sua cadeira",
    servicos: [
      ["Corte + Barba", "1h", "R$ 70"],
      ["Corte masculino", "40 min", "R$ 45"],
      ["Barba", "30 min", "R$ 35"],
      ["Pezinho / Acabamento", "15 min", "R$ 20"],
    ],
    msg: ["Fala, Thiago! ✂️", "Teu horário tá marcado: sexta às 15:00, corte + barba com o Bruno."],
    demo: { href: "/demo/barbearia", label: "Ver demonstração da barbearia" },
    // Quem se reconhece aqui ganha também a página que fala a língua dele.
    pagina: { href: "/barbearia", label: "Página para barbearias" },
  },
] as const;

export function NicheStage() {
  const [ativa, setAtiva] = useState(0);

  function aoTeclar(e: React.KeyboardEvent) {
    if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const n = 1 - ativa;
    setAtiva(n);
    document.getElementById(`nicho-${CENAS[n].id}`)?.focus();
  }

  return (
    <>
      {/* O título é o seletor: os dois públicos ficam sempre à vista. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 font-display font-extrabold text-[1.7rem] sm:text-5xl tracking-[-0.03em]">
        <h2 id="nichos-titulo" className="w-full lg:w-auto font-extrabold text-3xl sm:text-5xl">
          Feito para<span className="sr-only"> o salão e para a barbearia</span>
        </h2>
        <div role="tablist" aria-label="Tipo de negócio" className="flex gap-2 sm:gap-3" onKeyDown={aoTeclar}>
          {CENAS.map((c, n) => (
            <button
              key={c.id}
              id={`nicho-${c.id}`}
              type="button"
              role="tab"
              aria-selected={n === ativa}
              aria-controls={`nicho-painel-${c.id}`}
              tabIndex={n === ativa ? 0 : -1}
              onClick={() => setAtiva(n)}
              className={cn(
                "rounded-full px-4 pt-1.5 pb-2 sm:px-7 sm:pt-2.5 sm:pb-3.5 leading-tight whitespace-nowrap transition-colors duration-300",
                n === ativa
                  ? "bg-foreground text-background"
                  : "bg-secondary text-muted-foreground hover:text-foreground",
              )}
            >
              {c.aba}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-5 text-lg text-muted-foreground max-w-xl">
        Tema, serviços e linguagem se ajustam ao seu negócio. Troque ali em cima
        e veja; depois entre num painel de demonstração já funcionando.
      </p>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[var(--radius-media)] border border-border">
        {CENAS.map((c, n) => (
          <div
            key={c.id}
            {...c.tema}
            id={`nicho-painel-${c.id}`}
            role="tabpanel"
            aria-labelledby={`nicho-${c.id}`}
            inert={n !== ativa}
            data-ativa={n === ativa}
            className={cn(s.cena, n === 1 && s.porCima, "grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]")}
          >
            <div className="relative overflow-hidden aspect-[4/5] sm:aspect-[4/3] lg:aspect-auto lg:min-h-[38rem]">
              <Image
                src={c.img}
                alt={c.alt}
                fill
                // A cena recortada conta como fora da tela: com lazy, a foto só
                // baixaria depois do clique e o palco abriria vazio.
                loading={n === 0 ? "lazy" : "eager"}
                fetchPriority={n === 0 ? "auto" : "low"}
                sizes="(max-width: 1024px) 92vw, 680px"
                className={cn("object-cover", c.foco, s.foto)}
              />
              <figure className="absolute left-4 bottom-4 right-4 sm:left-6 sm:bottom-6 sm:right-auto sm:w-[21rem] rounded-2xl rounded-bl-sm bg-[#e7f7e1] px-4 py-3 text-[.95rem] leading-snug text-[#10261a]">
                <figcaption className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#10261a]/75">
                  <WhatsappLogo aria-hidden className="h-4 w-4 text-[#1c7f35]" weight="fill" />
                  {c.nome}
                </figcaption>
                <p className="font-semibold">{c.msg[0]}</p>
                <p className="mt-0.5">{c.msg[1]}</p>
              </figure>
            </div>

            <div className="flex flex-col justify-center p-6 sm:p-10">
              <h3
                className="text-[1.65rem] sm:text-4xl leading-tight"
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: "var(--display-weight)",
                  letterSpacing: "var(--display-tracking)",
                  textTransform: "var(--display-transform)" as React.CSSProperties["textTransform"],
                }}
              >
                {c.nome}
              </h3>
              <p className="mt-2 text-muted-foreground">{c.sub}</p>

              <ul className="mt-7 space-y-2.5">
                {c.servicos.map(([nome, tempo, preco]) => (
                  <li
                    key={nome}
                    className="flex items-center justify-between gap-4 rounded-[var(--radius)] border border-border bg-card px-4 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug">{nome}</span>
                      <span className="text-sm text-muted-foreground">{tempo}</span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-primary">{preco}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                {/* prefetch={false} de propósito: /demo/[vertical] faz login; o
                    prefetch dispararia o login sem clique. */}
                <Link
                  href={c.demo.href}
                  prefetch={false}
                  className="zl-btn max-sm:w-full max-sm:px-3 max-sm:text-[.95rem] bg-primary text-primary-foreground hover:opacity-90"
                  style={{ borderRadius: "var(--radius)" }}
                >
                  {c.demo.label} <ArrowRight aria-hidden className="h-4 w-4 max-[26rem]:hidden" weight="bold" />
                </Link>
                {c.pagina && (
                  <Link
                    href={c.pagina.href}
                    className="py-2 text-sm font-semibold underline decoration-primary underline-offset-4 hover:text-primary"
                  >
                    {c.pagina.label}
                  </Link>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
