"use client";

import NextImage from "next/image";
import { m } from "framer-motion";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import {
  Cake,
  Compass,
  Crown,
  Gift,
  HandHeart,
  Heart,
  Medal,
  Repeat,
  Sparkle,
  Star,
  Trophy,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";

/**
 * Conquistas da cliente (selos e troféus). As regras e os textos vêm do
 * banco (achievement_catalog); aqui só mora a aparência.
 */
export type Conquista = {
  key: string;
  kind: "badge" | "trophy";
  title: string;
  description: string;
  unit: string | null;
  tiers: number[];
  value: number;
  /** quantos níveis já alcançou (0 = nenhum) */
  tier: number;
  earned: { tier: number; earned_at: string; seen: boolean }[];
  /** o que vale ao chegar no nível máximo ("15% de desconto"), se o salão configurou */
  reward?: string | null;
};

/** Vale ganho e ainda não usado. */
export type Vale = {
  id: string;
  badge_key: string;
  title: string;
  label: string;
  expires_at: string;
};

export type ConquistasResposta = {
  enabled: boolean;
  client?: boolean;
  items: Conquista[];
  rewards?: Vale[];
};

export const ICONE_CONQUISTA: Record<string, PhosphorIcon> = {
  visitas: Star,
  ritmo: Repeat,
  servicos: Compass,
  equipe: UsersThree,
  pontual: HandHeart,
  aniversario: Cake,
  casa: Heart,
  trofeu_casa: Crown,
  trofeu_completa: Sparkle,
  trofeu_equipe: Trophy,
};

/**
 * Arte de cada selo (gerada no Dreamina, 256px, fundo transparente). O ícone
 * Phosphor acima fica de reserva para uma chave nova ainda sem arte.
 */
const ARTE = new Set([
  "visitas", "ritmo", "servicos", "equipe", "pontual", "aniversario", "casa",
  "trofeu_casa", "trofeu_completa", "trofeu_equipe",
]);
export const arteConquista = (key: string) => (ARTE.has(key) ? `/conquistas/${key}.webp` : null);

/** Os desafios que o salão pode ligar/desligar (mesma ordem da tela). */
export const DESAFIOS: { key: string; title: string; hint: string }[] = [
  { key: "visitas", title: "Presença", hint: "1, 5, 10, 25 e 50 atendimentos" },
  { key: "ritmo", title: "No ritmo", hint: "Voltar seguidas vezes dentro do intervalo de costume dela" },
  { key: "servicos", title: "Curiosidade", hint: "Experimentar 3, 5 e 8 serviços diferentes" },
  { key: "equipe", title: "Conhece a equipe", hint: "Ser atendida por profissionais diferentes" },
  { key: "pontual", title: "Compromisso", hint: "5, 10 e 20 atendimentos seguidos sem faltar" },
  { key: "aniversario", title: "Aniversário", hint: "Um atendimento no mês do aniversário" },
  { key: "casa", title: "Tempo de casa", hint: "1, 2 e 3 anos desde o primeiro atendimento" },
  { key: "trofeu_casa", title: "Troféu Cliente da casa", hint: "10 atendimentos e 1 ano de casa" },
  { key: "trofeu_completa", title: "Troféu Experimentou de tudo", hint: "Um serviço de cada categoria" },
  { key: "trofeu_equipe", title: "Troféu Toda a equipe", hint: "Atendida por todas as profissionais" },
];

const NIVEL = ["", "Bronze", "Prata", "Ouro", "Diamante", "Lenda"];

/** Nível do selo em cor (anel em volta da arte): bronze, prata, ouro. */
function corNivel(c: Conquista): string {
  if (c.tier === 0 || c.kind === "trophy") return "";
  const r = c.tier / c.tiers.length;
  if (c.tiers.length === 1 || r >= 1) return "ring-2 ring-amber-400";
  if (r >= 0.5) return "ring-2 ring-slate-300";
  return "ring-2 ring-orange-400";
}

function nomeNivel(c: Conquista): string | null {
  if (c.tier === 0 || c.tiers.length === 1) return null;
  // 3 níveis → Bronze/Prata/Ouro; 5 → Bronze…Lenda; 2 → Bronze/Ouro.
  if (c.tiers.length === 2) return c.tier === 1 ? "Bronze" : "Ouro";
  return NIVEL[c.tier] ?? null;
}

const SINGULAR: Record<string, string> = {
  atendimentos: "atendimento",
  voltas: "volta",
  "serviços": "serviço",
  profissionais: "profissional",
  anos: "ano",
};

function proximo(c: Conquista): string | null {
  if (c.tier >= c.tiers.length || !c.unit) return null;
  const falta = c.tiers[c.tier] - c.value;
  if (falta <= 0) return null;
  return `Falta${falta === 1 ? "" : "m"} ${falta} ${falta === 1 ? SINGULAR[c.unit] ?? c.unit : c.unit}`;
}

export function ConquistaCard({ c, nova = false }: { c: Conquista; nova?: boolean }) {
  const Icone = ICONE_CONQUISTA[c.key] ?? Medal;
  const arte = arteConquista(c.key);
  const ganhou = c.tier > 0;
  const nivel = nomeNivel(c);
  const prox = proximo(c);
  const completo = c.tier >= c.tiers.length;
  // Barra do nível atual até o próximo (não do zero).
  const alvo = c.tiers[Math.min(c.tier, c.tiers.length - 1)];
  const base = c.tier === 0 ? 0 : c.tiers[c.tier - 1];
  const pct = completo ? 100 : Math.max(0, Math.min(100, ((c.value - base) / (alvo - base)) * 100));

  return (
    <m.div
      initial={nova ? { scale: 0.6, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 16 }}
      className={`relative rounded-[var(--radius)] border p-3 flex gap-3 items-center ${
        nova ? "border-amber-400 bg-amber-50/60 dark:bg-amber-400/10" : "border-border"
      }`}
    >
      <m.span
        animate={nova ? { rotate: [0, -12, 12, -6, 0] } : undefined}
        transition={{ duration: 0.9, delay: 0.25 }}
        className={`grid h-14 w-14 shrink-0 place-items-center rounded-full ${corNivel(c)}`}
        aria-hidden
      >
        {arte ? (
          // Ainda não conquistado: a arte em cinza, para dar vontade de colorir.
          <NextImage
            src={arte}
            alt=""
            width={56}
            height={56}
            className={`h-14 w-14 object-contain ${ganhou ? "" : "grayscale opacity-35"}`}
          />
        ) : (
          <span className={`grid h-12 w-12 place-items-center rounded-full ${ganhou ? "bg-amber-400 text-amber-950" : "bg-muted text-muted-foreground/50"}`}>
            <Icone weight={ganhou ? "fill" : "regular"} className="h-6 w-6" />
          </span>
        )}
      </m.span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className={`font-semibold text-sm ${ganhou ? "" : "text-muted-foreground"}`}>{c.title}</p>
          {nivel && (
            <span className="text-[11px] rounded-full bg-secondary text-secondary-foreground px-1.5 py-px">{nivel}</span>
          )}
          {nova && (
            <span className="text-[11px] font-bold rounded-full bg-amber-400 text-amber-950 px-1.5 py-px">Nova!</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{c.description}</p>
        {!completo && c.unit ? (
          <div className="mt-1.5">
            <div
              className="h-1.5 rounded-full bg-muted overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={alvo}
              aria-valuenow={Math.min(c.value, alvo)}
              aria-label={`${c.title}: ${Math.min(c.value, alvo)} de ${alvo}`}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
            {prox && <p className="mt-1 text-[11px] text-muted-foreground">{prox} para o próximo nível</p>}
          </div>
        ) : null}
        {c.reward && !completo && (
          <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1">
            <Gift className="h-3 w-3" aria-hidden />
            {c.tiers.length > 1 ? `No nível máximo: ${c.reward}` : `Vale ${c.reward}`}
          </p>
        )}
      </div>
    </m.div>
  );
}

/**
 * Grade de conquistas: ganhas primeiro (troféus no topo), depois as que
 * faltam. `novas` destaca o que a cliente ainda não tinha visto.
 */
export function ConquistasLista({
  items,
  vales = [],
  novas,
  vazio,
  valeDica = "Avise no salão no próximo atendimento.",
}: {
  items: Conquista[];
  vales?: Vale[];
  novas?: Set<string>;
  vazio?: string;
  /** o que dizer embaixo do vale (cliente: "avise no salão"; painel: "aparece no caixa") */
  valeDica?: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground py-8 text-center">{vazio ?? "Nenhuma conquista por aqui ainda."}</p>;
  }
  const ganhas = items.filter((c) => c.tier > 0).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "trophy" ? -1 : 1));
  const faltam = items.filter((c) => c.tier === 0);
  const trofeus = items.filter((c) => c.kind === "trophy");
  const selos = items.filter((c) => c.kind === "badge");
  return (
    <div className="space-y-4">
      {vales.length > 0 && (
        <div className="space-y-2">
          {vales.map((v) => (
            <div
              key={v.id}
              className="rounded-[var(--radius)] border border-amber-400/60 bg-amber-50 dark:bg-amber-400/10 p-3 flex gap-3 items-center"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-400 text-amber-950" aria-hidden>
                <Gift weight="fill" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-sm">{v.label}</p>
                <p className="text-xs text-muted-foreground">
                  Recompensa de {v.title} · válida até {new Date(v.expires_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}.{" "}
                  {valeDica}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-3 text-sm">
        <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
          <Medal className="h-4 w-4" aria-hidden />
          <b>{selos.reduce((n, c) => n + c.tier, 0)}</b> selos
        </span>
        {trofeus.length > 0 && (
          <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
            <Trophy className="h-4 w-4" aria-hidden />
            <b>{trofeus.filter((c) => c.tier > 0).length}</b> de {trofeus.length} troféus
          </span>
        )}
      </div>
      {ganhas.length > 0 && (
        <div className="space-y-2">
          {ganhas.map((c) => (
            <ConquistaCard key={c.key} c={c} nova={novas?.has(c.key)} />
          ))}
        </div>
      )}
      {faltam.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ainda por conquistar</p>
          {faltam.map((c) => (
            <ConquistaCard key={c.key} c={c} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Chaves com algum nível ganho e ainda não visto pela cliente. */
export function conquistasNovas(items: Conquista[]): Set<string> {
  return new Set(items.filter((c) => c.earned.some((e) => !e.seen)).map((c) => c.key));
}
