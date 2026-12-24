"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Select } from "@/components/ui";
import { MotionModal } from "@/components/MotionModal";
import { DateStrip } from "@/components/DateStrip";
import { TimeSlots } from "@/components/TimeSlots";
import { ProAvatar } from "./ProAvatar";
import { toStr, type Pro } from "./shared";
import { CircleNotch, X } from "@phosphor-icons/react/dist/ssr";

/**
 * Remarcar pelo painel: move o MESMO agendamento (serviços, preço, ficha,
 * fotos de inspiração) para outro dia, horário ou profissional. Quem
 * gerencia a agenda pode trocar de profissional e fazer encaixe fora da
 * grade; a profissional sem essa permissão só move os próprios horários.
 *
 * Os horários vêm de get_availability ignorando o próprio agendamento —
 * sem isso o horário atual bloqueava a troca para perto dele.
 */
export type ReschedulableAppt = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  member_id: string;
  clients: { full_name: string; phone: string | null } | null;
};

export type RescheduleResult = {
  starts_at: string;
  ends_at: string;
  member_id: string;
  status: string;
};

const ERROS: Record<string, string> = {
  slot_taken: "Esse horário acabou de ser ocupado. Escolha outro.",
  slot_blocked: "Esse horário está bloqueado na agenda.",
  client_busy: "A cliente já tem outro horário nesse momento.",
  same_slot: "Esse já é o horário do agendamento.",
  invalid_member: "Essa profissional não está ativa.",
  not_reschedulable: "Este agendamento não pode mais ser remarcado.",
  forbidden: "Você não tem permissão para remarcar este agendamento.",
};

const hm = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const diaHora = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", {
    weekday: "short", day: "numeric", month: "short", timeZone: "America/Sao_Paulo",
  }).replace(/\./g, "") + " · " + hm(iso);

export function RescheduleAppointment({
  appt,
  salonId,
  pros,
  canChangePro,
  onClose,
  onDone,
}: {
  appt: ReschedulableAppt;
  salonId: string;
  pros: Pro[];
  /** appointments.manage: pode passar para outra profissional e forçar encaixe */
  canChangePro: boolean;
  onClose: () => void;
  onDone: (r: RescheduleResult) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const duracao = appt.ends_at
    ? Math.max(15, Math.round((new Date(appt.ends_at).getTime() - new Date(appt.starts_at).getTime()) / 60000))
    : 30;
  const hoje = toStr(new Date());
  const diaAtual = toStr(new Date(appt.starts_at));

  const [proId, setProId] = useState(appt.member_id);
  const [date, setDate] = useState(diaAtual < hoje ? hoje : diaAtual);
  // Resposta e escolha valem para um dia+profissional (`chave`): trocar
  // qualquer um dos dois volta a "carregando" e solta o horário escolhido
  // sem precisar de setState dentro do efeito.
  const chave = `${proId}|${date}`;
  const [resposta, setResposta] = useState<{ chave: string; slots: string[]; falhou: boolean } | null>(null);
  const [escolha, setEscolha] = useState<{ chave: string; iso: string } | null>(null);
  const loading = resposta?.chave !== chave;
  const slots = loading ? [] : resposta.slots;
  const falhou = !loading && resposta.falhou;
  const slot = escolha?.chave === chave ? escolha.iso : null;
  const setSlot = (iso: string) => setEscolha({ chave, iso });
  // Encaixe: horário digitado, fora da grade (passa por cima de conflito).
  const [encaixe, setEncaixe] = useState(false);
  const [horaEncaixe, setHoraEncaixe] = useState("");
  const [avisar, setAvisar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const pedido = `${proId}|${date}`;
    supabase
      .rpc("get_availability", {
        p_salon: salonId, p_member: proId, p_date: date, p_duration: duracao, p_ignore_appointment: appt.id,
      })
      .then(({ data, error }) => {
        if (!vivo) return;
        const atual = new Date(appt.starts_at).getTime();
        // Com a mesma profissional, o horário atual não é "outro horário".
        setResposta({
          chave: pedido,
          falhou: !!error,
          slots: ((data as string[]) ?? []).filter(s => proId !== appt.member_id || new Date(s).getTime() !== atual),
        });
      });
    return () => { vivo = false; };
  }, [supabase, salonId, proId, date, duracao, appt.id, appt.member_id, appt.starts_at]);

  // Horário escolhido em ISO: da grade, ou montado do campo de encaixe
  // (horário de Brasília, -03:00, o mesmo fuso das telas da agenda).
  const novoInicio = encaixe
    ? /^\d{2}:\d{2}$/.test(horaEncaixe) ? new Date(`${date}T${horaEncaixe}:00-03:00`).toISOString() : null
    : slot;

  async function confirmar() {
    if (!novoInicio) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase.rpc("reschedule_appointment" as never, {
      p_appointment: appt.id,
      p_new_starts_at: novoInicio,
      p_member: proId !== appt.member_id ? proId : null,
      p_force: encaixe,
      p_notify_client: avisar,
    } as never);
    setBusy(false);
    if (error) {
      const chave = Object.keys(ERROS).find(k => error.message?.includes(k));
      setErr(chave ? ERROS[chave] : "Não foi possível remarcar. Tente de novo.");
      return;
    }
    const r = data as unknown as RescheduleResult;
    onDone({ starts_at: r.starts_at, ends_at: r.ends_at, member_id: r.member_id, status: r.status });
  }

  const nomeCliente = appt.clients?.full_name ?? "Cliente";
  const proNome = pros.find(p => p.id === proId)?.name ?? "esta profissional";

  return (
    <MotionModal onClose={busy ? undefined : onClose} lado>
      <Card className="w-full sm:max-w-lg mx-auto max-h-[92dvh] flex flex-col overflow-hidden p-0 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-lg font-bold">Remarcar horário</h3>
          <button
            type="button" onClick={onClose} aria-label="Fechar" disabled={busy}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-5 py-5 space-y-5">
          <div className="rounded-[var(--radius)] bg-secondary border border-border px-3.5 py-3 text-sm">
            <p className="font-medium">{nomeCliente}</p>
            <p className="text-muted-foreground text-xs mt-0.5 first-letter:uppercase">
              Hoje: {diaHora(appt.starts_at)}
              {" · "}{pros.find(p => p.id === appt.member_id)?.name ?? ""}
            </p>
          </div>

          {canChangePro && pros.length > 1 && (
            <div className="space-y-1.5">
              <label htmlFor="remarcar-pro" className="text-sm font-medium">Profissional</label>
              <Select id="remarcar-pro" value={proId} onValueChange={setProId}>
                {pros.map(p => (
                  <option key={p.id} value={p.id}>
                    <span className="inline-flex items-center gap-2 align-middle">
                      <ProAvatar pro={p} size={20} />
                      <span>{p.name}</span>
                    </span>
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">Novo dia e horário</p>
            <DateStrip value={date} onChange={setDate} />
            {encaixe ? (
              <div className="flex items-center gap-3 pt-1">
                <label htmlFor="remarcar-hora" className="text-sm text-muted-foreground">Horário do encaixe</label>
                <Input
                  id="remarcar-hora" type="time" step={300} value={horaEncaixe}
                  onChange={e => setHoraEncaixe(e.target.value)} className="w-32"
                />
              </div>
            ) : loading ? (
              <p role="status" className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground">
                <CircleNotch aria-hidden className="h-3.5 w-3.5 animate-spin" /> Procurando horários livres…
              </p>
            ) : falhou ? (
              <p role="alert" className="rounded-[var(--radius)] border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                Não conseguimos carregar os horários. Verifique a internet e escolha o dia de novo.
              </p>
            ) : slots.length === 0 ? (
              <p className="rounded-[var(--radius)] border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                Nenhum horário livre neste dia para {proNome}. Tente outro dia
                {canChangePro ? " ou faça um encaixe." : "."}
              </p>
            ) : (
              <TimeSlots dense slots={slots} selected={slot} onSelect={setSlot} className="max-h-56 overflow-auto" />
            )}
            {canChangePro && (
              <button
                type="button"
                onClick={() => { setEncaixe(v => !v); setErr(null); }}
                className="text-xs font-semibold text-primary hover:underline"
              >
                {encaixe ? "← Voltar aos horários livres" : "Encaixar em outro horário (fora da grade)"}
              </button>
            )}
            {encaixe && (
              <p className="text-xs text-amber-700">
                Encaixe ignora conflitos: confira se a profissional consegue atender.
              </p>
            )}
          </div>

          {appt.clients?.phone && (
            <label className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox" checked={avisar} onChange={e => setAvisar(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
              />
              <span>
                Avisar a cliente pelo WhatsApp
                <span className="block text-xs text-muted-foreground">
                  Vai automático se o WhatsApp do salão estiver conectado.
                </span>
              </span>
            </label>
          )}
        </div>

        <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {err && <p role="alert" className="mb-2 text-sm text-red-600">{err}</p>}
          {novoInicio && (
            <p className="mb-2 text-sm">
              <span className="text-muted-foreground line-through">{diaHora(appt.starts_at)}</span>
              {" → "}
              <span className="font-semibold">{diaHora(novoInicio)}</span>
            </p>
          )}
          <Button className="w-full rounded-full" onClick={confirmar} disabled={busy || !novoInicio}>
            {busy && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />}
            {busy ? "Remarcando…" : novoInicio ? "Confirmar novo horário" : "Escolha um horário"}
          </Button>
        </div>
      </Card>
    </MotionModal>
  );
}
