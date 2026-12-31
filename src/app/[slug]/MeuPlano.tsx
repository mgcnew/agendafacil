import { IdentificationCard } from "@phosphor-icons/react/dist/ssr";
import { Card } from "@/components/ui";
import { diaMes, diasTexto, type MeuClube } from "@/lib/clube";
import { prazoTexto } from "@/lib/conta";

/** Saldo do Clube para a cliente que ativou o plano neste aparelho. */
export function MeuPlano({ clube, hoje }: { clube: MeuClube; hoje: string }) {
  const vencido = clube.renews_on <= hoje;
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-start gap-2">
        <IdentificationCard aria-hidden className="h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="text-sm font-semibold break-words">Meu plano: {clube.plan}</p>
          <p className={`text-xs ${vencido ? "font-medium" : "text-muted-foreground"}`}>
            {vencido ? "Venceu em" : clube.cancelled ? "Vale até a véspera de" : "Renova em"} {diaMes(clube.renews_on)}
          </p>
        </div>
      </div>
      {vencido ? (
        <p className="text-sm text-muted-foreground">Renove com o salão para voltar a usar. Até lá, os serviços saem pelo preço normal.</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {clube.items.map((i) => (
              <li key={i.service_id ?? i.name} className="flex justify-between gap-3">
                <span className="truncate">{i.name}</span>
                <span className="shrink-0 font-medium">{i.total == null ? "Sem limite" : `Restam ${Math.max(0, i.total - i.used)} de ${i.total}`}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Vale {diasTexto(clube.weekdays)}.
            {clube.min_interval_days > 0 && ` Intervalo de ${clube.min_interval_days} ${clube.min_interval_days === 1 ? "dia" : "dias"} entre os usos.`}
            {" "}Falta{clube.cancel_hours > 0 ? ` ou cancelamento com menos de ${prazoTexto(clube.cancel_hours)}` : ""} conta como uso.
          </p>
        </>
      )}
    </Card>
  );
}
