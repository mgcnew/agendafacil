"use client";

import { useState, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Label, Select } from "@/components/ui";
import { Switch } from "@/components/Switch";
import type { Tables } from "@/lib/database.types";
import {
  Check,
  CircleNotch,
  Clock,
  Copy,
  Warning,
} from "@phosphor-icons/react/dist/ssr";

type WH = Tables<"working_hours">;
type Pro = { id: string; name: string };
type DayHours = { weekday: number; enabled: boolean; start: string; end: string };

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function buildDays(rows: WH[], memberId: string | null): DayHours[] {
  return WEEKDAYS.map((_, w) => {
    const row = rows.find(
      (r) => r.weekday === w && (memberId ? r.member_id === memberId : r.member_id === null),
    );
    return row
      ? { weekday: w, enabled: true, start: row.start_time.slice(0, 5), end: row.end_time.slice(0, 5) }
      : { weekday: w, enabled: false, start: "09:00", end: "18:00" };
  });
}

export function HoursManager({
  salonId, pros, initialHours, embedded = false,
}: {
  salonId: string;
  pros: Pro[];
  initialHours: WH[];
  /** Quando dentro das tabs de Configurações, esconde o cabeçalho próprio e o max-w */
  embedded?: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [allRows, setAllRows] = useState<WH[]>(initialHours);
  const [target, setTarget] = useState<string>(""); // "" = salão padrão
  const [days, setDays] = useState<DayHours[]>(() => buildDays(initialHours, null));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const memberId = target || null;

  function changeTarget(t: string) {
    setTarget(t);
    setDays(buildDays(allRows, t || null));
    setSaved(false);
    setErr(null);
  }

  function setDay(w: number, patch: Partial<DayHours>) {
    setDays((d) => d.map((x) => (x.weekday === w ? { ...x, ...patch } : x)));
  }

  function copyToAll(from: DayHours) {
    setDays((d) => d.map((x) => (x.enabled ? { ...x, start: from.start, end: from.end } : x)));
  }

  const toRow = (d: DayHours) => ({
    salon_id: salonId,
    member_id: memberId,
    weekday: d.weekday,
    start_time: d.start,
    end_time: d.end,
  });

  async function save() {
    // Valida antes de tocar no banco: avisa em vez de descartar em silêncio.
    const invalid = days.filter((d) => d.enabled && d.start >= d.end);
    if (invalid.length) {
      setErr(
        `O horário de ${invalid.map((d) => WEEKDAYS[d.weekday]).join(", ")} é inválido: ` +
        "o fim precisa ser depois do início.",
      );
      return;
    }

    setSaving(true);
    setSaved(false);
    setErr(null);

    // Guarda o estado anterior deste alvo para poder restaurar se algo falhar.
    const prevForTarget = allRows.filter((r) =>
      memberId ? r.member_id === memberId : r.member_id === null,
    );
    const rows = days.filter((d) => d.enabled).map(toRow);

    let del = supabase.from("working_hours").delete().eq("salon_id", salonId);
    del = memberId ? del.eq("member_id", memberId) : del.is("member_id", null);
    const { error: delErr } = await del;
    if (delErr) {
      setErr("Não foi possível salvar. Tente novamente.");
      setSaving(false);
      return;
    }

    let inserted: WH[] = [];
    if (rows.length) {
      const { data, error: insErr } = await supabase.from("working_hours").insert(rows).select();
      if (insErr) {
        // Recuperação: tenta restaurar o que havia antes para não deixar o
        // profissional sem nenhum horário após o delete já ter ocorrido.
        if (prevForTarget.length) {
          await supabase.from("working_hours").insert(
            prevForTarget.map((r) => ({
              salon_id: r.salon_id,
              member_id: r.member_id,
              weekday: r.weekday,
              start_time: r.start_time,
              end_time: r.end_time,
            })),
          );
        }
        setErr("Não foi possível salvar os horários. Nada foi alterado.");
        setSaving(false);
        return;
      }
      inserted = (data as WH[]) ?? [];
    }

    // atualiza cache local
    setAllRows((prev) => [
      ...prev.filter((r) => (memberId ? r.member_id !== memberId : r.member_id !== null)),
      ...inserted,
    ]);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-6 max-w-2xl zl-fade isolate">
      {!embedded && (
        <div>
          <h1 className="font-display text-2xl font-bold">Horários</h1>
          <p className="text-muted-foreground text-sm">
            Defina o expediente do salão e, se quiser, horários próprios por profissional.
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="target">Editando</Label>
        <Select id="target" value={target} onValueChange={changeTarget}>
          <option value="">Salão (padrão)</option>
          {pros.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        {memberId && (
          <p className="text-xs text-muted-foreground">
            Sem horário próprio, a profissional usa o padrão do salão. Ative os dias para criar um horário só dela.
          </p>
        )}
      </div>

      <Card className="p-4 sm:p-6 space-y-2">
        {days.map((d) => (
          <div key={d.weekday} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[var(--radius)] border border-border p-2.5">
            {/* Era um botão comum com "Alternar Segunda": nem aberto nem
                fechado chegava ao leitor de tela — e "aberto ou fechado" é a
                informação inteira desta linha. */}
            <Switch
              checked={d.enabled}
              onChange={(v) => setDay(d.weekday, { enabled: v })}
              label={`${WEEKDAYS[d.weekday]}: salão aberto`}
            />
            <span className="w-20 shrink-0 text-sm font-medium">{WEEKDAYS[d.weekday]}</span>
            {d.enabled ? (
              <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
                {/* Dois campos de hora idênticos por linha, sete linhas: sem
                    rótulo, o leitor de tela anunciava catorze vezes "hora". */}
                <input
                  type="time" value={d.start}
                  aria-label={`${WEEKDAYS[d.weekday]}: abre às`}
                  onChange={(e) => setDay(d.weekday, { start: e.target.value })}
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius)] border border-border bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:flex-none"
                />
                <span aria-hidden className="text-muted-foreground text-sm shrink-0">às</span>
                <input
                  type="time" value={d.end}
                  aria-label={`${WEEKDAYS[d.weekday]}: fecha às`}
                  onChange={(e) => setDay(d.weekday, { end: e.target.value })}
                  className="h-9 min-w-0 flex-1 rounded-[var(--radius)] border border-border bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:flex-none"
                />
                <button
                  type="button"
                  title="Copiar este horário para os outros dias ativos"
                  aria-label={`Copiar o horário de ${WEEKDAYS[d.weekday]} para os outros dias abertos`}
                  onClick={() => copyToAll(d)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <Copy aria-hidden className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <span className="ml-auto text-sm text-muted-foreground">Fechado</span>
            )}
          </div>
        ))}
      </Card>

      {err && (
        <p role="alert" className="text-sm text-red-600 flex items-center gap-1.5">
          <Warning aria-hidden className="h-4 w-4 shrink-0" /> {err}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? <CircleNotch aria-hidden className="h-4 w-4 animate-spin" /> : <Clock aria-hidden className="h-4 w-4" />}
          {saving ? "Salvando…" : "Salvar horários"}
        </Button>
        <span role="status" aria-live="polite" className="text-sm text-emerald-600">
          {saved && <span className="flex items-center gap-1"><Check aria-hidden className="h-4 w-4" /> Salvo!</span>}
        </span>
      </div>
    </div>
  );
}
