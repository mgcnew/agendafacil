"use client";

import { Card } from "@/components/ui";
import { Switch } from "@/components/Switch";
import { Trophy } from "@phosphor-icons/react/dist/ssr";
import { DESAFIOS, ICONE_CONQUISTA } from "@/components/Conquistas";

export type ConquistasState = {
  enabled: boolean;
  /** desafios desligados */
  off: string[];
};

/**
 * Selos e troféus da cliente: liga tudo ou desafio a desafio.
 *
 * Desligar um desafio esconde ele da cliente e para de dar selo novo; o que
 * ela já ganhou fica guardado e volta se religar.
 */
export function ConquistasCard({
  value,
  onChange,
  canEdit,
}: {
  value: ConquistasState;
  onChange: (v: ConquistasState) => void;
  canEdit: boolean;
}) {
  function toggle(key: string, on: boolean) {
    const off = on ? value.off.filter((k) => k !== key) : [...value.off, key];
    onChange({ ...value, off });
  }

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <Switch
          checked={value.enabled}
          onChange={(v) => onChange({ ...value, enabled: v })}
          disabled={!canEdit}
          label="Conquistas das clientes"
          className="mt-0.5"
        />
        <div>
          <h2 className="font-display font-semibold flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" aria-hidden /> Conquistas das clientes
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            A cliente ganha selos e troféus a cada atendimento finalizado no caixa e acompanha
            em &ldquo;Meus agendamentos&rdquo;, na sua página. Marcar ou cancelar não conta.
          </p>
        </div>
      </div>

      {value.enabled && (
        <div className="mt-5 grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {DESAFIOS.map((d) => {
            const Icone = ICONE_CONQUISTA[d.key];
            const on = !value.off.includes(d.key);
            return (
              <div key={d.key} className="flex items-start gap-3">
                <Switch
                  checked={on}
                  onChange={(v) => toggle(d.key, v)}
                  disabled={!canEdit}
                  label={d.title}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <p className={`text-sm font-medium flex items-center gap-1.5 ${on ? "" : "text-muted-foreground"}`}>
                    {Icone && <Icone className="h-4 w-4" aria-hidden />} {d.title}
                  </p>
                  <p className="text-xs text-muted-foreground">{d.hint}</p>
                </div>
              </div>
            );
          })}
          <p className="sm:col-span-2 text-xs text-muted-foreground mt-1">
            Os desafios de equipe só aparecem com 2 ou mais profissionais atendendo, e
            &ldquo;Experimentou de tudo&rdquo;, com 2 ou mais categorias de serviço. Desligar um desafio não apaga
            o que a cliente já ganhou.
          </p>
        </div>
      )}
    </Card>
  );
}
