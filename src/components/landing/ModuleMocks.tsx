import type { ReactNode } from "react";
import { Check, Minus, WhatsappLogo } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/utils";

/**
 * Miniaturas de tela do explorador de módulos: uma por módulo, em HTML.
 *
 * São ilustração (aria-hidden): o texto ao lado já diz tudo. Pessoas, serviços
 * e preços são de exemplo e seguem os da demonstração. A altura é fixa no
 * desktop para a página não pular quando se troca de módulo.
 */
export type ModuloId =
  | "agenda"
  | "confirmacao"
  | "caixa"
  | "estoque"
  | "clientes"
  | "recuperar"
  | "equipe";

function Linha({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0", className)}>
      {children}
    </div>
  );
}

function Dupla({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <span className="min-w-0">
      <span className="block truncate font-semibold leading-snug">{titulo}</span>
      <span className="block truncate text-xs text-muted-foreground">{sub}</span>
    </span>
  );
}

function Agenda() {
  const horarios: [string, string, string, boolean][] = [
    ["13:00", "Júlia", "Escova, 45 min", false],
    ["14:00", "Carla", "Manicure, 40 min", false],
    ["15:00", "Ana", "Coloração, 2h", true],
  ];
  return (
    <>
      <p className="mb-3 font-display font-bold">Sexta-feira</p>
      <div className="space-y-2">
        {horarios.map(([hora, nome, servico, nova]) => (
          <div key={hora} className="flex items-center gap-3">
            <span className="w-11 shrink-0 text-xs tabular-nums text-muted-foreground">{hora}</span>
            <div
              className={cn(
                "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-3 py-2",
                nova ? "bg-[var(--brand)] text-white" : "bg-[var(--brand-soft)]",
              )}
            >
              <span className="min-w-0">
                <span className="block font-semibold leading-snug">{nome}</span>
                <span className={cn("block truncate text-xs", nova ? "text-white/85" : "text-foreground/70")}>{servico}</span>
              </span>
              {nova && <span className="shrink-0 text-xs font-semibold">Pelo link</span>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Confirmacao() {
  return (
    <div className="space-y-2.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <WhatsappLogo className="h-4 w-4 text-[#1c7f35]" weight="fill" />
        Studio Marina
      </p>
      <div className="mr-8 rounded-2xl rounded-tl-sm bg-secondary px-4 py-3 leading-snug">
        <p className="font-semibold">Oi, Ana! Tudo bem? 💛</p>
        <p className="mt-0.5">Seu horário está confirmado: sexta às 15:00, coloração com a Marina.</p>
      </div>
      <div className="ml-auto w-fit rounded-2xl rounded-tr-sm bg-[#e7f7e1] px-4 py-2.5 text-[#10261a]">
        Oba, até sexta!
      </div>
    </div>
  );
}

function Caixa() {
  // Total = soma dos serviços; comissão de 40% em todos.
  const servicos: [string, string, string, string][] = [
    ["Coloração", "Marina", "R$ 180", "R$ 72"],
    ["Escova", "Paula", "R$ 50", "R$ 20"],
    ["Design de sobrancelha", "Paula", "R$ 40", "R$ 16"],
  ];
  return (
    <>
      <div className="flex items-end justify-between gap-3 pb-2">
        <span>
          <span className="block text-xs text-muted-foreground">Entrou hoje</span>
          <span className="font-display text-2xl font-extrabold tabular-nums tracking-[-0.02em]">R$ 270</span>
        </span>
        <span className="text-right">
          <span className="block text-xs text-muted-foreground">Comissões</span>
          <span className="font-display text-lg font-bold tabular-nums text-[var(--brand)]">R$ 108</span>
        </span>
      </div>
      {servicos.map(([servico, quem, valor, comissao]) => (
        <Linha key={servico}>
          <Dupla titulo={servico} sub={quem} />
          <span className="shrink-0 text-right tabular-nums">
            <span className="block font-semibold leading-snug">{valor}</span>
            <span className="block text-xs text-[var(--brand)]">{comissao}</span>
          </span>
        </Linha>
      ))}
    </>
  );
}

function Estoque() {
  const produtos: [string, number, number, string][] = [
    ["Coloração 60 g", 2, 5, "w-[12%]"],
    ["Shampoo 1 L", 9, 4, "w-[62%]"],
    ["Máscara hidratante", 12, 4, "w-[80%]"],
  ];
  return (
    <div className="space-y-4">
      {produtos.map(([nome, tem, minimo, largura]) => {
        const baixo = tem < minimo;
        return (
          <div key={nome}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate font-semibold">{nome}</span>
              <span className={cn("shrink-0 text-xs tabular-nums", baixo ? "font-semibold text-[#a3341f]" : "text-muted-foreground")}>
                {baixo ? `Repor: restam ${tem}` : `${tem} unidades`}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
              <div className={cn("h-full rounded-full", largura, baixo ? "bg-[#c8452c]" : "bg-[var(--brand)]")} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Clientes() {
  return (
    <>
      <div className="flex items-center gap-3 pb-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand)] font-bold text-white">A</span>
        <Dupla titulo="Ana Souza" sub="8 visitas" />
      </div>
      <p className="rounded-xl bg-[#fbeae6] px-3 py-2 font-semibold text-[#8a2b19]">Alergia: amônia</p>
      <div className="mt-1">
        <Linha>
          <Dupla titulo="Coloração" sub="Com a Marina" />
          <span className="shrink-0 text-xs text-muted-foreground">12 de novembro</span>
        </Linha>
        <Linha>
          <Dupla titulo="Escova" sub="Com a Paula" />
          <span className="shrink-0 text-xs text-muted-foreground">20 de outubro</span>
        </Linha>
      </div>
    </>
  );
}

function Recuperar() {
  const clientes: [string, string][] = [
    ["Beatriz", "Não volta há 62 dias"],
    ["Renata", "Faltou na terça"],
    ["Camila", "Cancelou a escova"],
  ];
  return (
    <>
      <p className="mb-1 font-display font-bold">Para chamar de volta</p>
      {clientes.map(([nome, motivo]) => (
        <Linha key={nome}>
          <Dupla titulo={nome} sub={motivo} />
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#e7f7e1] px-3 py-1.5 text-xs font-semibold text-[#10261a]">
            <WhatsappLogo className="h-4 w-4 text-[#1c7f35]" weight="fill" />
            Chamar
          </span>
        </Linha>
      ))}
    </>
  );
}

function Equipe() {
  const cargos = ["Gerente", "Recepção", "Profissional"];
  const acessos: [string, boolean[]][] = [
    ["Agenda geral", [true, true, false]],
    ["Minha agenda", [true, true, true]],
    ["Comissões", [true, false, false]],
    ["Custos fixos", [true, false, false]],
  ];
  const colunas = "grid grid-cols-[minmax(0,1fr)_repeat(3,3.2rem)] sm:grid-cols-[minmax(0,1fr)_repeat(3,4.75rem)] items-center";
  return (
    <>
      <div className={cn(colunas, "pb-2 text-center text-[.65rem] sm:text-xs text-muted-foreground")}>
        <span />
        {cargos.map((c) => <span key={c}>{c}</span>)}
      </div>
      {acessos.map(([nome, libera]) => (
        <div key={nome} className={cn(colunas, "border-t border-border py-2.5")}>
          <span className="font-semibold leading-snug">{nome}</span>
          {libera.map((sim, i) => (
            <span key={cargos[i]} className="grid place-items-center">
              {sim ? (
                <Check className="h-4 w-4 text-[var(--brand)]" weight="bold" />
              ) : (
                <Minus className="h-4 w-4 text-foreground/30" weight="bold" />
              )}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}

const TELAS: Record<ModuloId, () => ReactNode> = {
  agenda: Agenda,
  confirmacao: Confirmacao,
  caixa: Caixa,
  estoque: Estoque,
  clientes: Clientes,
  recuperar: Recuperar,
  equipe: Equipe,
};

export function ModuleMock({ id }: { id: ModuloId }) {
  const Tela = TELAS[id];
  return (
    <div
      aria-hidden
      className="mt-7 lg:mt-auto grid place-items-center rounded-2xl bg-secondary p-3 sm:p-6 lg:h-[19rem]"
    >
      <div className="w-full max-w-md rounded-2xl bg-card p-4 sm:p-5 text-sm shadow-[var(--shadow-card)]">
        <Tela />
      </div>
    </div>
  );
}
