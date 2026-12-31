import { IdentificationCard, Info } from "@phosphor-icons/react/dist/ssr";
import { avisoCobertura, type Cobertura } from "@/lib/clube";
import { formatBRL } from "@/lib/utils";

/** O que o Clube ou o pacote paga neste atendimento, e por que não paga o resto. */
export function CoberturaCobranca({ cobertura }: { cobertura: Cobertura | null | undefined }) {
  const pagas = cobertura?.lines.filter((l) => l.source) ?? [];
  const aviso = avisoCobertura(cobertura);
  if (pagas.length === 0 && !aviso) return null;
  return (
    <div className="mt-3 space-y-2 text-sm">
      {pagas.length > 0 && (
        <ul className="rounded-[var(--radius)] border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 space-y-2">
          {pagas.map((l, i) => (
            <li key={l.line_id ?? `extra-${i}`} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-start gap-2">
                <IdentificationCard aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <span className="min-w-0">
                  {l.name}
                  <span className="block text-xs text-muted-foreground">
                    {l.source === "club" ? "Pelo Clube" : "Pelo pacote"}: {l.plan}
                  </span>
                </span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">−{formatBRL(Number(l.price))}</span>
            </li>
          ))}
        </ul>
      )}
      {aviso && (
        <p className="flex items-start gap-2 rounded-[var(--radius)] bg-amber-500/12 px-4 py-2.5 text-amber-700">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> {aviso}
        </p>
      )}
    </div>
  );
}
