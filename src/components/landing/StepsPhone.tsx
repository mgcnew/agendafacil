"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import {
  BellRinging,
  CalendarDots,
  Check,
  Plus,
  Users,
  Wallet,
  WhatsappLogo,
} from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/utils";
import s from "./StepsPhone.module.css";

/**
 * "Como funciona": os três passos comandam a tela do celular.
 *
 * As telas são ilustração (aria-hidden), no tema real do Studio Marina
 * (data-niche / data-color), e seguem um horário só: a coloração da Ana, sexta
 * às 15:00. Serviços e preços são os da demonstração; comissão de 40%, como nas
 * miniaturas dos módulos. A troca é só por clique: o hero já se move sozinho.
 */
const PASSOS: { titulo: string; texto: string; legenda: string; tela: ReactNode }[] = [
  {
    titulo: "Cadastre o salão",
    texto: "Serviços, preços, duração e equipe. Pronto, o salão está no ar.",
    legenda: "O que você preenche no primeiro dia.",
    tela: <TelaCadastro />,
  },
  {
    titulo: "Compartilhe seu link",
    texto: "No WhatsApp, no Instagram, na bio. A cliente escolhe serviço, profissional e horário livre.",
    legenda: "O que a sua cliente vê ao abrir o seu link.",
    tela: <TelaLink />,
  },
  {
    titulo: "Atenda. O resto anda.",
    texto: "Confirmação, lembrete, caixa e comissão acontecem enquanto você está na cadeira.",
    legenda: "O que acontece com cada horário marcado.",
    tela: <TelaAtendimento />,
  },
];

function Titulo({ children, sub }: { children: ReactNode; sub: string }) {
  return (
    <>
      <p className={cn(s.titulo, "text-2xl leading-tight")}>{children}</p>
      <p className="mt-1 text-[.8rem] text-muted-foreground">{sub}</p>
    </>
  );
}

function TelaCadastro() {
  const servicos = [
    ["Coloração", "2h", "R$ 180"],
    ["Escova", "45 min", "R$ 50"],
    ["Manicure", "40 min", "R$ 35"],
    ["Design de sobrancelha", "30 min", "R$ 40"],
  ];
  return (
    <>
      <Titulo sub="Cabelo, unhas, estética e sobrancelha">Studio Marina</Titulo>
      <p className="mt-6 flex items-center justify-between text-sm font-semibold">
        Serviços
        <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground">
          <Plus className="h-3.5 w-3.5" weight="bold" />
        </span>
      </p>
      <div className="mt-2.5 space-y-2">
        {servicos.map(([nome, tempo, preco]) => (
          <div key={nome} className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border bg-card px-4 py-2.5">
            <span>
              <span className="block text-sm font-semibold leading-snug">{nome}</span>
              <span className="text-xs text-muted-foreground">{tempo}</span>
            </span>
            <span className="shrink-0 text-sm font-bold tabular-nums text-primary">{preco}</span>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm font-semibold">Equipe</p>
      <div className="mt-2.5 flex gap-2">
        {["Marina", "Bia"].map((nome) => (
          <span key={nome} className="flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-4 text-sm font-medium">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-secondary font-semibold text-secondary-foreground">{nome[0]}</span>
            {nome}
          </span>
        ))}
      </div>
      <p className="mt-auto flex items-center justify-center gap-2 rounded-[var(--radius)] bg-primary py-3.5 text-sm font-semibold text-primary-foreground">
        <Check className="h-4 w-4" weight="bold" /> Salão no ar
      </p>
    </>
  );
}

function TelaLink() {
  const dias = [["qui", "11"], ["sex", "12"], ["sáb", "13"], ["ter", "16"]];
  const horas = ["10:00", "11:00", "13:00", "14:00", "15:00", "17:00"];
  return (
    <>
      {/* A capa que o salão envia nas configurações, no tamanho deste passo. */}
      <div className="relative -mx-5 -mt-8 h-32 shrink-0">
        <Image src="/ambiente-salao.jpg" alt="" fill sizes="320px" className="object-cover object-[50%_42%]" />
      </div>
      <div className="relative -mx-5 -mt-6 rounded-t-3xl bg-background px-5 pt-5">
        <Titulo sub="Agende seu horário em poucos toques.">Studio Marina</Titulo>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-1.5 text-[.65rem] text-muted-foreground">
        {["Serviços", "Profissional", "Horário", "Confirmar"].map((nome, i) => (
          <span key={nome} className={cn(i === 2 && "font-semibold text-foreground")}>
            <span className={cn("mb-1.5 block h-1.5 rounded-full", i <= 2 ? "bg-primary" : "bg-muted")} />
            {nome}
          </span>
        ))}
      </div>
      <p className={cn(s.titulo, "mt-6 flex items-center gap-2 text-lg")}>
        <CalendarDots className="h-5 w-5 text-primary" /> Escolha o horário
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {dias.map(([dia, n]) => (
          <span
            key={n}
            className={cn(
              "rounded-[var(--radius)] border py-2.5 text-center",
              n === "12" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
            )}
          >
            <span className="block text-xs">{dia}</span>
            <span className="block text-lg font-semibold leading-tight tabular-nums">{n}</span>
          </span>
        ))}
      </div>
      <p className="mt-5 text-sm text-muted-foreground">Horários com a Marina</p>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {horas.map((h) => (
          <span
            key={h}
            className={cn(
              "rounded-[var(--radius)] border py-3 text-center text-sm font-semibold tabular-nums",
              h === "15:00" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
            )}
          >
            {h}
          </span>
        ))}
      </div>
      <div className="mt-auto border-t border-border pt-4">
        <p className="flex justify-between text-sm">
          <span className="text-muted-foreground">Coloração, 2h</span>
          <span className="font-bold tabular-nums text-primary">R$ 180</span>
        </p>
        <p className="mt-3 rounded-[var(--radius)] bg-primary py-3.5 text-center text-sm font-semibold text-primary-foreground">
          Continuar
        </p>
      </div>
    </>
  );
}

function TelaAtendimento() {
  const feitos = [
    { Icone: WhatsappLogo, nome: "Confirmação enviada", sub: "Ana recebeu no WhatsApp" },
    { Icone: BellRinging, nome: "Lembrete enviado", sub: "Antes do horário" },
    { Icone: Wallet, nome: "Entrou no caixa", sub: "Coloração", valor: "R$ 180" },
    { Icone: Users, nome: "Comissão da Marina", sub: "40% do serviço", valor: "R$ 72" },
  ];
  return (
    <>
      <Titulo sub="Studio Marina">Sexta-feira</Titulo>
      <div className="mt-6 rounded-[var(--radius)] bg-primary p-5 text-primary-foreground">
        <p className={cn(s.titulo, "text-4xl leading-none lining-nums tabular-nums")}>15:00</p>
        <p className="mt-3 font-semibold">Ana</p>
        <p className="text-sm">Coloração com a Marina</p>
      </div>
      <ul className="mt-5">
        {feitos.map(({ Icone, nome, sub, valor }) => (
          <li key={nome} className="flex items-center gap-3 border-b border-border py-3.5 last:border-b-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
              <Icone className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-snug">{nome}</span>
              <span className="text-xs text-muted-foreground">{sub}</span>
            </span>
            {valor ? (
              <span className="shrink-0 text-sm font-bold tabular-nums text-primary">{valor}</span>
            ) : (
              <Check className="h-4 w-4 shrink-0 text-primary" weight="bold" />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function StepsPhone() {
  // Abre no link: é a tela que a cliente vê, a mais importante das três.
  const [ativo, setAtivo] = useState(1);

  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-8 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-10 lg:gap-20 items-center">
      <div>
        <h2 id="passos-titulo" className="font-display font-extrabold text-3xl sm:text-5xl tracking-[-0.03em] text-balance">
          Do cadastro à agenda cheia em três passos.
        </h2>
        <ol className="mt-8 space-y-2 lg:-ml-5">
          {PASSOS.map((p, i) => (
            <li key={p.titulo}>
              <button
                type="button"
                aria-pressed={i === ativo}
                onClick={() => setAtivo(i)}
                className={cn(
                  "group grid w-full max-w-xl grid-cols-[2.75rem_1fr] gap-4 rounded-3xl p-4 text-left transition-colors duration-300 sm:gap-5 sm:p-5",
                  i === ativo ? "bg-secondary" : "hover:bg-secondary/50",
                )}
              >
                <span
                  className={cn(
                    "grid h-11 w-11 place-items-center rounded-full font-display font-bold tabular-nums transition-colors duration-300",
                    i === ativo
                      ? "bg-foreground text-background"
                      : "bg-secondary text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  {i + 1}
                </span>
                <span className="self-center">
                  <span className="block font-display text-xl font-bold tracking-[-0.01em]">{p.titulo}</span>
                  {/* No celular só o passo aberto mostra o texto, para a tela
                      que muda ficar perto do toque. */}
                  <span className={cn("mt-1.5 text-muted-foreground leading-relaxed", i === ativo ? "block" : "hidden lg:block")}>
                    {p.texto}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="mx-auto w-full max-w-[340px]">
        <div aria-hidden className="rounded-[2.6rem] bg-[#0d1014] p-2.5 shadow-[var(--shadow-media)]">
          <div data-niche="feminino" data-color="a" className="relative h-[640px] overflow-hidden rounded-[2.1rem] bg-background">
            {PASSOS.map((p, i) => (
              <div
                key={p.titulo}
                data-lado={i === ativo ? "ativa" : i < ativo ? "antes" : "depois"}
                className={cn(s.tela, "flex flex-col px-5 pb-5 pt-8")}
              >
                {p.tela}
              </div>
            ))}
          </div>
        </div>
        <p aria-live="polite" className="mt-4 text-center text-sm text-muted-foreground">
          {PASSOS[ativo].legenda}
        </p>
      </div>
    </div>
  );
}
