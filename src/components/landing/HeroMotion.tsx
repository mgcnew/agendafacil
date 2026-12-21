"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/utils";
import s from "./HeroMotion.module.css";

/**
 * Motion graphic do hero: a vida de um horário, em ciclo.
 *
 * São sempre os mesmos seis blocos. Eles nunca somem: mudam de forma e viram
 * os horários do dia, a agenda, a mensagem, o caixa e o retorno, que devolve ao
 * começo. É a manchete ("num lugar só") dita em movimento, sem captura de tela.
 *
 *   1 Marca     cinco horários livres, a cliente toca em 15:00
 *   2 Encaixa   os blocos viram a agenda; o de tinta vira a linha do "agora"
 *   3 Confirma  o 15:00 cresce e vira a mensagem; a resposta chega
 *   4 Recebe    vira o valor, repartido entre salão e profissional
 *   5 Volta     os dias passam e a cliente é chamada de novo
 *
 * Posições em % do palco (quadrado): [x, y, largura, altura, raio em cqw].
 */
type Caixa = [x: number, y: number, w: number, h: number, r: number];
type Texto = {
  x: number;
  y: number;
  /** corpo em cqw */
  t: number;
  cor?: "branco" | "suave" | "brancoSuave";
  /** espera (s) para entrar depois que a cena começa */
  d: number;
  c: string;
};
type Cena = {
  passo: string;
  dura: number;
  claros: [Caixa, Caixa, Caixa, Caixa];
  tinta: Caixa;
  marca: Caixa;
  /** atraso (s) de cada bloco: claros 1 a 4, tinta, marca */
  atraso: [number, number, number, number, number, number];
  /** onde o "15:00" fica: x, y, escala. Sem isto, ele some. */
  hora?: [number, number, number];
  textos: Texto[];
};

const CENAS: Cena[] = [
  {
    passo: "Marca",
    dura: 3800,
    tinta: [0, 0, 100, 35, 5],
    claros: [
      [0, 38, 31.3, 30, 5],
      [34.3, 38, 31.4, 30, 5],
      [0, 71, 48.5, 29, 5],
      [51.5, 71, 48.5, 29, 5],
    ],
    marca: [68.7, 38, 31.3, 30, 5],
    atraso: [0.05, 0.1, 0.15, 0.2, 0, 0.1],
    hora: [74, 48.6, 1],
    textos: [
      { x: 6, y: 7, t: 4.2, cor: "brancoSuave", d: 0.45, c: "Ana escolhe pelo link" },
      { x: 6, y: 16, t: 12, cor: "branco", d: 0.5, c: "Sexta-feira" },
      { x: 5.3, y: 48.3, t: 8.4, d: 0.5, c: "13:00" },
      { x: 39.6, y: 48.3, t: 8.4, d: 0.55, c: "14:00" },
      { x: 13.8, y: 80.8, t: 8.4, d: 0.6, c: "16:00" },
      { x: 65.3, y: 80.8, t: 8.4, d: 0.65, c: "17:00" },
    ],
  },
  {
    passo: "Encaixa",
    dura: 3400,
    tinta: [0, 34.6, 100, 0.8, 0.4],
    claros: [
      [0, 0, 31.3, 31.5, 4],
      [34.3, 9, 31.4, 22.5, 4],
      [0, 38.5, 31.3, 44, 4],
      [68.7, 52, 31.3, 48, 4],
    ],
    marca: [34.3, 38.5, 31.4, 40, 4],
    atraso: [0.12, 0.06, 0.16, 0.2, 0, 0.04],
    hora: [38.3, 43, 0.95],
    textos: [
      { x: 4, y: 4.5, t: 4.6, d: 0.55, c: "Bia" },
      { x: 4, y: 10.2, t: 3.8, cor: "suave", d: 0.6, c: "Escova" },
      { x: 38.3, y: 13.5, t: 4.6, d: 0.6, c: "Duda" },
      { x: 38.3, y: 19.2, t: 3.8, cor: "suave", d: 0.65, c: "Unhas" },
      { x: 4, y: 43, t: 4.6, d: 0.65, c: "Carla" },
      { x: 4, y: 48.7, t: 3.8, cor: "suave", d: 0.7, c: "Hidratação" },
      { x: 72.7, y: 56.5, t: 4.6, d: 0.7, c: "Léo" },
      { x: 72.7, y: 62.2, t: 3.8, cor: "suave", d: 0.75, c: "Corte" },
      { x: 38.3, y: 54, t: 5.4, cor: "branco", d: 0.6, c: "Ana" },
      { x: 38.3, y: 60.6, t: 4.2, cor: "branco", d: 0.65, c: "Coloração" },
    ],
  },
  {
    passo: "Confirma",
    dura: 3600,
    // Cena de respiro: os blocos claros se recolhem atrás da mensagem.
    claros: [
      [6, 18, 40, 30, 6],
      [30, 18, 40, 30, 6],
      [6, 24, 40, 30, 6],
      [40, 24, 40, 30, 6],
    ],
    marca: [0, 10, 86, 51, 7],
    tinta: [42, 65, 58, 21, 7],
    atraso: [0, 0, 0, 0, 0.12, 0],
    hora: [6.5, 33, 2.5],
    textos: [
      { x: 7, y: 16.5, t: 6.4, cor: "branco", d: 0.5, c: "Oi, Ana! Te esperamos" },
      { x: 7, y: 24, t: 6.4, cor: "branco", d: 0.55, c: "na sexta, às" },
      { x: 48.5, y: 71.6, t: 7, cor: "branco", d: 1.25, c: "Confirmado!" },
    ],
  },
  {
    passo: "Recebe",
    dura: 4000,
    marca: [0, 0, 100, 41, 5],
    // Larguras na proporção 60/40: o desenho é a conta.
    tinta: [0, 44, 58.2, 30, 5],
    claros: [
      [61.2, 44, 38.8, 30, 5],
      [0, 77, 48.5, 23, 5],
      [51.5, 77, 48.5, 23, 5],
      [51.5, 77, 48.5, 23, 5],
    ],
    atraso: [0.14, 0.18, 0.22, 0.22, 0.08, 0],
    textos: [
      { x: 6, y: 6.5, t: 4.6, cor: "branco", d: 0.5, c: "Coloração da Ana" },
      { x: 5.4, y: 15.5, t: 19, cor: "branco", d: 0.5, c: "R$ 120" },
      { x: 6, y: 50, t: 4.2, cor: "brancoSuave", d: 0.7, c: "Salão" },
      { x: 5.7, y: 58, t: 9.6, cor: "branco", d: 0.75, c: "R$ 72" },
      { x: 66, y: 50, t: 4.2, cor: "suave", d: 0.8, c: "Marina" },
      { x: 65.7, y: 58, t: 9.6, d: 0.85, c: "R$ 48" },
      { x: 6, y: 82, t: 3.8, cor: "suave", d: 0.95, c: "Estoque" },
      { x: 6, y: 88, t: 5.6, d: 1, c: "−1 tintura" },
      { x: 57, y: 82, t: 3.8, cor: "suave", d: 1.05, c: "Comissão" },
      { x: 57, y: 88, t: 5.6, d: 1.1, c: "Calculada" },
    ],
  },
  {
    passo: "Volta",
    dura: 4400,
    claros: [
      [0, 0, 22.7, 22.7, 11.35],
      [25.8, 0, 22.7, 22.7, 11.35],
      [51.5, 0, 22.7, 22.7, 11.35],
      [77.3, 0, 22.7, 22.7, 11.35],
    ],
    marca: [0, 26, 100, 40, 5],
    tinta: [22, 70, 78, 21, 7],
    atraso: [0, 0.1, 0.2, 0.3, 0, 0.12],
    textos: [
      { x: 9.4, y: 7.6, t: 7, d: 0.5, c: "7" },
      { x: 33.4, y: 7.6, t: 7, d: 0.65, c: "14" },
      { x: 59.1, y: 7.6, t: 7, d: 0.8, c: "21" },
      { x: 84.7, y: 7.6, t: 7, d: 0.95, c: "28" },
      { x: 5.4, y: 33, t: 19, cor: "branco", d: 0.7, c: "30 dias" },
      { x: 6, y: 54, t: 5, cor: "branco", d: 0.8, c: "desde a última coloração" },
      { x: 28, y: 77.3, t: 5.2, cor: "branco", d: 1.4, c: "Ana, vamos marcar de novo?" },
    ],
  },
];

const COR = {
  branco: "#fff",
  brancoSuave: "rgba(255,255,255,.75)",
  suave: "var(--muted-foreground)",
  tinta: "var(--foreground)",
};

const recorte = ([x, y, w, h, r]: Caixa) =>
  `inset(${y}% ${+(100 - x - w).toFixed(2)}% ${+(100 - y - h).toFixed(2)}% ${x}% round ${r}cqw)`;

const REDUZ = "(prefers-reduced-motion: reduce)";
function assinaReduz(avisa: () => void) {
  const mq = window.matchMedia(REDUZ);
  mq.addEventListener("change", avisa);
  return () => mq.removeEventListener("change", avisa);
}

export function HeroMotion() {
  const [i, setI] = useState(0);
  // null = a pessoa ainda não mexeu: roda, a menos que peça menos movimento.
  const [pausado, setPausado] = useState<boolean | null>(null);
  const [naTela, setNaTela] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const reduz = useSyncExternalStore(
    assinaReduz,
    () => window.matchMedia(REDUZ).matches,
    () => false,
  );
  const tocando = !(pausado ?? reduz);
  const roda = tocando && naTela;
  const cena = CENAS[i];

  // Fora da tela não anda: poupa bateria e a pessoa não volta no meio.
  useEffect(() => {
    if (!raiz.current) return;
    const io = new IntersectionObserver(([e]) => setNaTela(e.isIntersecting), { threshold: 0.25 });
    io.observe(raiz.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!roda) return;
    const t = setTimeout(() => setI((n) => (n + 1) % CENAS.length), CENAS[i].dura);
    return () => clearTimeout(t);
  }, [i, roda]);

  return (
    <div ref={raiz} className="mx-auto w-full max-w-[34rem]">
      <div
        role="img"
        aria-label="O caminho de um horário no Zulan: a cliente marca às 15:00 pelo link, o horário entra na agenda, a confirmação vai por mensagem, o pagamento é dividido entre salão e profissional e, 30 dias depois, a cliente é chamada de volta."
        className={s.palco}
      >
        {cena.claros.map((c, n) => (
          <div
            key={n}
            className={cn(s.bloco, s.claro)}
            style={{ clipPath: recorte(c), transitionDelay: `${cena.atraso[n]}s` }}
          />
        ))}
        <div
          className={cn(s.bloco, s.marca, i === 0 && s.escolhe)}
          style={{ clipPath: recorte(cena.marca), transitionDelay: `${cena.atraso[5]}s` }}
        />
        <div
          className={cn(s.bloco, s.tinta)}
          style={{ clipPath: recorte(cena.tinta), transitionDelay: `${cena.atraso[4]}s` }}
        />
        {i === 0 && <div className={s.toque} />}

        <span
          className={cn(s.hora, i === 0 && s.horaEscolhe)}
          style={
            cena.hora
              ? {
                  transform: `translate(${cena.hora[0]}cqw, ${cena.hora[1]}cqw) scale(${cena.hora[2]})`,
                  transitionDelay: `${cena.atraso[5]}s`,
                }
              : // Some onde está; volta já no lugar, sem atravessar o palco.
                { transform: "translate(74cqw, 48.6cqw)", opacity: 0, transition: "none" }
          }
        >
          15:00
        </span>

        {cena.textos.map((t) => (
          <div
            key={`${i}-${t.c}`}
            className={s.texto}
            style={{ left: `${t.x}%`, top: `${t.y}%`, fontSize: `${t.t}cqw`, color: COR[t.cor ?? "tinta"] }}
          >
            <span style={{ animationDelay: `${t.d}s` }}>{t.c}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        {CENAS.map((c, n) => (
          <button
            key={c.passo}
            type="button"
            aria-current={n === i ? "step" : undefined}
            onClick={() => {
              setI(n);
              setPausado(true);
            }}
            className={s.passo}
          >
            {c.passo}
            {n === i && (
              <span
                aria-hidden
                key={roda ? "roda" : "parado"}
                className={cn(s.trilho, roda && s.enche)}
                style={roda ? { animationDuration: `${c.dura}ms` } : undefined}
              />
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPausado(tocando)}
          aria-label={tocando ? "Pausar animação" : "Tocar animação"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          {tocando ? <Pause aria-hidden className="h-4 w-4" weight="fill" /> : <Play aria-hidden className="h-4 w-4" weight="fill" />}
        </button>
      </div>
    </div>
  );
}
