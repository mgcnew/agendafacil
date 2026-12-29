import { EsqueletoAgenda } from "./EsqueletoAgenda";

/**
 * Skeleton específico da Agenda — o layout de calendário difere muito do
 * skeleton genérico (stats + lista), então um placeholder em formato de
 * agenda reduz o "salto" de layout ao carregar.
 */
export default function AgendaLoading() {
  return (
    <div className="space-y-4 zl-fade" aria-busy="true">
      {/* Barra de controles: navegação de data + alternador de visão */}
      <div className="flex animate-pulse items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <div className="h-9 w-9 rounded-[var(--radius)] bg-muted" />
          <div className="h-9 w-40 rounded-[var(--radius)] bg-muted" />
          <div className="h-9 w-9 rounded-[var(--radius)] bg-muted" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 rounded-[var(--radius)] bg-muted/70" />
          <div className="h-9 w-36 rounded-[var(--radius)] bg-muted" />
        </div>
      </div>

      <EsqueletoAgenda />
    </div>
  );
}
