import Link from "next/link";
import { ArrowRight, Check } from "@phosphor-icons/react/dist/ssr";
import { TRIAL_DAYS } from "@/lib/demoLead";
import { HeroMotion } from "./HeroMotion";

/**
 * Hero da landing — manchete + ações à esquerda; à direita, o caminho de um
 * horário contado em movimento (HeroMotion), sem captura de tela.
 */
export function Hero() {
  return (
    <section className="relative bg-background">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 pt-10 pb-16 sm:pt-16 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-12 lg:gap-16 items-center">
          {/* ── Texto ─────────────────────────────────────────── */}
          <div className="af-rise">
            <h1 className="font-display font-extrabold text-[2.6rem] leading-[1.02] sm:text-6xl lg:text-[4.4rem] tracking-[-0.035em] text-balance">
              O salão inteiro num lugar só.
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-muted-foreground leading-relaxed max-w-[34rem]">
              Agenda online, caixa, comissões, estoque e clientes para{" "}
              <strong className="font-semibold text-foreground">salão de beleza e barbearia</strong>{" "}
              — com uma IA que confirma horário e chama de volta quem sumiu.
            </p>

            <div className="mt-9 flex flex-col sm:flex-row gap-3">
              <Link href="/criar-salao" className="zl-btn zl-btn-dark">
                Criar meu salão <ArrowRight className="h-4 w-4" weight="bold" />
              </Link>
              <a href="#demo" className="zl-btn zl-btn-line">
                Ver por dentro, sem cadastro
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {[`${TRIAL_DAYS} dias grátis`, "Sem cartão", "Cancele quando quiser"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0 text-[var(--brand)]" weight="bold" />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {/* ── Motion graphic ────────────────────────────────── */}
          <div className="af-rise" style={{ animationDelay: "0.12s" }}>
            <HeroMotion />
          </div>
        </div>
      </div>
    </section>
  );
}
