"use client";

import { useEffect, useState } from "react";
import { Card, Input, Select } from "@/components/ui";
import { Switch } from "@/components/Switch";
import { Gift, Trophy } from "@phosphor-icons/react/dist/ssr";
import NextImage from "next/image";
import { DESAFIOS, ICONE_CONQUISTA, arteConquista } from "@/components/Conquistas";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";

export type TipoRecompensa = "percent" | "amount" | "service";
export type RecompensaCfg = { type: TipoRecompensa; value: string; service_id?: string };

export type ConquistasState = {
  enabled: boolean;
  /** desafios desligados */
  off: string[];
  /** recompensa por desafio (vale ao chegar no nível máximo) */
  rewards: Record<string, RecompensaCfg>;
  /** validade do vale, em dias */
  rewardDays: string;
};

/** Do banco (jsonb) para o estado do formulário. */
export function recompensasDoBanco(raw: Json | null | undefined): Record<string, RecompensaCfg> {
  const out: Record<string, RecompensaCfg> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const t = (v as Record<string, unknown>).type;
    if (t !== "percent" && t !== "amount" && t !== "service") continue;
    const val = Number((v as Record<string, unknown>).value ?? 0);
    out[k] = {
      type: t,
      value: t === "service" || !val ? "" : String(val).replace(".", ","),
      service_id: ((v as Record<string, unknown>).service_id as string | undefined) ?? undefined,
    };
  }
  return out;
}

/**
 * Para o banco. Só vai o que está completo: % entre 1 e 100, R$ maior que
 * zero, serviço escolhido. O resto fica de fora (= sem recompensa).
 */
export function recompensasParaBanco(r: Record<string, RecompensaCfg>): Json {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(r)) {
    const n = Number(v.value.replace(",", "."));
    if (v.type === "percent" && n >= 1 && n <= 100) out[k] = { type: "percent", value: Math.round(n) };
    else if (v.type === "amount" && n > 0) out[k] = { type: "amount", value: Math.round(n * 100) / 100 };
    else if (v.type === "service" && v.service_id) out[k] = { type: "service", value: 0, service_id: v.service_id };
  }
  return out;
}

/** O que impede salvar (texto para a tela), ou null. */
export function erroRecompensas(s: ConquistasState): string | null {
  const dias = Number(s.rewardDays);
  if (!Number.isInteger(dias) || dias < 7 || dias > 365) return "A validade da recompensa precisa ser entre 7 e 365 dias.";
  for (const [k, v] of Object.entries(s.rewards)) {
    const nome = DESAFIOS.find((d) => d.key === k)?.title ?? k;
    const n = Number(v.value.replace(",", "."));
    if (v.type === "percent" && !(n >= 1 && n <= 100)) return `${nome}: o desconto precisa ser de 1% a 100%.`;
    if (v.type === "amount" && !(n > 0)) return `${nome}: informe o valor do desconto.`;
    if (v.type === "service" && !v.service_id) return `${nome}: escolha o serviço grátis.`;
  }
  return null;
}

type Servico = { id: string; name: string };

/**
 * Selos e troféus da cliente: liga tudo ou desafio a desafio, e o que cada
 * um vale de recompensa.
 *
 * Desligar um desafio esconde ele da cliente e para de dar selo novo; o que
 * ela já ganhou fica guardado e volta se religar.
 */
export function ConquistasCard({
  value,
  onChange,
  canEdit,
  salonId,
}: {
  value: ConquistasState;
  onChange: (v: ConquistasState) => void;
  canEdit: boolean;
  salonId: string;
}) {
  const [servicos, setServicos] = useState<Servico[]>([]);
  useEffect(() => {
    let vivo = true;
    createClient()
      .from("services")
      .select("id, name")
      .eq("salon_id", salonId)
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => { if (vivo) setServicos(data ?? []); });
    return () => { vivo = false; };
  }, [salonId]);

  function toggle(key: string, on: boolean) {
    const off = on ? value.off.filter((k) => k !== key) : [...value.off, key];
    onChange({ ...value, off });
  }

  function setRecompensa(key: string, cfg: RecompensaCfg | null) {
    const rewards = { ...value.rewards };
    if (cfg) rewards[key] = cfg;
    else delete rewards[key];
    onChange({ ...value, rewards });
  }

  const temRecompensa = Object.keys(value.rewards).length > 0;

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
        <>
          <div className="mt-5 space-y-4">
            {DESAFIOS.map((d) => {
              const Icone = ICONE_CONQUISTA[d.key];
              const arte = arteConquista(d.key);
              const on = !value.off.includes(d.key);
              const rec = value.rewards[d.key];
              const trofeu = d.key.startsWith("trofeu_");
              return (
                <div key={d.key} className="flex items-start gap-3">
                  <Switch
                    checked={on}
                    onChange={(v) => toggle(d.key, v)}
                    disabled={!canEdit}
                    label={d.title}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium flex items-center gap-1.5 ${on ? "" : "text-muted-foreground"}`}>
                      {arte ? (
                        <NextImage src={arte} alt="" width={24} height={24} className={`h-6 w-6 ${on ? "" : "grayscale opacity-50"}`} />
                      ) : (
                        Icone && <Icone className="h-4 w-4" aria-hidden />
                      )}{" "}
                      {d.title}
                    </p>
                    <p className="text-xs text-muted-foreground">{d.hint}</p>
                    {on && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Gift className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
                        <Select
                          value={rec?.type ?? "none"}
                          onValueChange={(t) =>
                            setRecompensa(
                              d.key,
                              t === "none" ? null : { type: t as TipoRecompensa, value: "", service_id: undefined },
                            )
                          }
                          disabled={!canEdit}
                          aria-label={`Recompensa de ${d.title}`}
                          className="w-44"
                        >
                          <option value="none">Sem recompensa</option>
                          <option value="percent">Desconto em %</option>
                          <option value="amount">Desconto em R$</option>
                          <option value="service">Serviço grátis</option>
                        </Select>
                        {rec && rec.type !== "service" && (
                          <div className="flex items-center gap-1.5">
                            {rec.type === "amount" && <span className="text-sm text-muted-foreground">R$</span>}
                            <Input
                              inputMode="decimal"
                              value={rec.value}
                              onChange={(e) => setRecompensa(d.key, { ...rec, value: e.target.value })}
                              disabled={!canEdit}
                              aria-label={rec.type === "percent" ? `Desconto de ${d.title} em %` : `Desconto de ${d.title} em reais`}
                              placeholder={rec.type === "percent" ? "10" : "20,00"}
                              className="w-24"
                            />
                            {rec.type === "percent" && <span className="text-sm text-muted-foreground">%</span>}
                          </div>
                        )}
                        {rec?.type === "service" && (
                          <Select
                            value={rec.service_id ?? ""}
                            onValueChange={(sid) => setRecompensa(d.key, { ...rec, service_id: sid })}
                            disabled={!canEdit}
                            placeholder="Escolha o serviço"
                            aria-label={`Serviço grátis de ${d.title}`}
                            className="w-56"
                          >
                            {servicos.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </Select>
                        )}
                        {rec && !trofeu && (
                          <span className="basis-full text-[11px] text-muted-foreground">
                            Vale quando ela chegar no nível máximo deste selo.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {temRecompensa && (
            <div className="mt-5 flex flex-wrap items-center gap-2 rounded-[var(--radius)] bg-muted/50 p-3">
              <span className="text-sm">A recompensa vale por</span>
              <Input
                inputMode="numeric"
                value={value.rewardDays}
                onChange={(e) => onChange({ ...value, rewardDays: e.target.value.replace(/\D/g, "") })}
                disabled={!canEdit}
                aria-label="Validade da recompensa em dias"
                className="w-20"
              />
              <span className="text-sm">dias depois de conquistada.</span>
              <p className="basis-full text-xs text-muted-foreground">
                A cliente vê a recompensa na página dela e recebe o aviso no agradecimento do WhatsApp. No caixa,
                ela aparece na hora de receber, para usar com um toque. Quem já tinha a conquista antes de você
                configurar não ganha a recompensa.
              </p>
            </div>
          )}

          <p className="mt-4 text-xs text-muted-foreground">
            Os desafios de equipe só aparecem com 2 ou mais profissionais atendendo, e
            &ldquo;Experimentou de tudo&rdquo;, com 2 ou mais categorias de serviço. Desligar um desafio não apaga
            o que a cliente já ganhou.
          </p>
        </>
      )}
    </Card>
  );
}
