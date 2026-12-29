/**
 * Entra no lugar da página quando a próxima demora (PanelShell). De propósito não
 * é um `loading.tsx`: aquele aparece em todo clique, e o React segura qualquer
 * esqueleto por ~0,3 s, mesmo com os dados prontos em 0,1 s.
 */
export function EsqueletoPainel() {
  return (
    <div className="zl-fade" aria-busy="true" aria-label="Carregando">
    <div className="space-y-6 animate-pulse">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-md bg-muted" />
          <div className="h-4 w-64 rounded-md bg-muted/70" />
        </div>
        <div className="h-10 w-44 rounded-[var(--radius)] bg-muted" />
      </div>

      {/* Cartões de estatística */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-[var(--radius)] border border-border bg-card p-5 space-y-3"
          >
            <div className="h-5 w-5 rounded bg-muted" />
            <div className="h-7 w-20 rounded-md bg-muted" />
            <div className="h-3 w-24 rounded-md bg-muted/70" />
          </div>
        ))}
      </div>

      {/* Lista */}
      <div className="space-y-3">
        <div className="h-5 w-40 rounded-md bg-muted" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-16 rounded-[var(--radius)] border border-border bg-card"
            />
          ))}
        </div>
      </div>
    </div>
    </div>
  );
}
