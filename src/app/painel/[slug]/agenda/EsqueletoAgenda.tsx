/** Grade cinza da agenda: a mesma na troca de página e na busca dos horários. */
export function EsqueletoAgenda() {
  return (
    <div role="status" className="animate-pulse rounded-[var(--radius)] border border-border bg-card overflow-hidden">
      <span className="sr-only">Carregando a agenda…</span>
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i} className="flex items-stretch gap-3 border-b border-border last:border-0 p-3">
          <div className="h-5 w-12 rounded bg-muted/70 shrink-0" />
          <div
            className="flex-1 rounded-[var(--radius)] bg-muted"
            style={{ height: 44, opacity: i % 3 === 0 ? 1 : i % 3 === 1 ? 0.6 : 0.3 }}
          />
        </div>
      ))}
    </div>
  );
}
