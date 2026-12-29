"use client";

import { useState, useMemo } from "react";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Label, Textarea } from "@/components/ui";
import { tablistKeys } from "@/lib/tablistKeys";
import { formatBRL, formatDate, formatTime, waLink } from "@/lib/utils";
import { compressImage } from "@/lib/image";
import { mensagemErro, DUPLICADO, REGRA_VIOLADA } from "@/lib/erroSupabase";
import { maskBrPhone, toStoredPhone } from "@/lib/whatsapp/phone";
import type { Tables } from "@/lib/database.types";
import { uploadClientPhoto, removeClientPhoto } from "./clientPhotoActions";
import { ConquistasLista, type ConquistasResposta } from "@/components/Conquistas";
import { SaldoTab, type SaldoCliente } from "./SaldoTab";
import { AllergiesCard, HealthTimeline, useHealthRecord, type AllergyDraft, type RecordAppt } from "./HealthRecord";
import {
  getAnamnesisConfig,
  anamnesisToForm,
  type Anamnesis,
  type AnamnesisForm,
  type ConditionKey,
  type Niche,
} from "@/lib/anamnesis";
import {
  ArrowLeft,
  Cake,
  Calendar,
  CalendarPlus,
  Camera,
  ChatCircle,
  Check,
  CircleNotch,
  ClockCounterClockwise,
  Envelope,
  Heartbeat,
  Phone,
  PiggyBank,
  ShieldCheck,
  Sparkle,
  Star,
  Trash,
  Trophy,
  User,
  Warning,
  WhatsappLogo,
} from "@phosphor-icons/react/dist/ssr";

type Client = Tables<"clients">;
type HistoryItem = {
  id: string;
  starts_at: string;
  status: string;
  total_price: number;
  member_id?: string | null;
  salon_members: { display_name: string | null } | null;
  appointment_services?: { name: string }[] | null;
};
type ClientStats = {
  visits: number;
  totalSpent: number;
  avgTicket: number;
  lastVisit: string | null;
  noShows: number;
  cancellations: number;
  favoritePro: string | null;
};
type Birthday = { daysUntil: number; turningAge: number } | null;
type Reactivation = { daysSince: number; overdueBy: number } | null;

/** Colunas do histórico a partir do tablet; cabeçalho e linhas na mesma grade. */
const HIST_COLS = "sm:grid sm:grid-cols-[6rem_minmax(0,1fr)_10rem_7.5rem_6.5rem] sm:items-center sm:gap-4";

const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando", confirmed: "Confirmado", in_progress: "Em andamento",
  completed: "Concluído", cancelled: "Cancelado", no_show: "Faltou",
};

type Tab = "dados" | "anamnese" | "historico" | "saldo" | "conquistas";

export function ClientDetail({
  slug, client, anamnesis, history, stats, canManage, niche, isVip, birthday, reactivation, conquistas, saldo, podeReceber,
}: {
  /** null = não carregou */
  saldo: SaldoCliente | null;
  podeReceber: boolean;
  slug: string;
  client: Client;
  anamnesis: Anamnesis | null;
  history: HistoryItem[];
  stats: ClientStats;
  canManage: boolean;
  niche: Niche;
  isVip: boolean;
  birthday: Birthday;
  reactivation: Reactivation;
  /** null = salão desligou as conquistas */
  conquistas: ConquistasResposta | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("dados");
  const [alert, setAlert] = useState<string | null>(client.alert_summary);
  const [photoUrl, setPhotoUrl] = useState<string | null>(client.photo_url);

  const firstName = client.full_name.split(" ")[0];
  const wa = client.phone ? waLink(client.phone, `Oi ${firstName}! Tudo bem? 😊`) : null;
  const waReturn = client.phone
    ? waLink(client.phone, `Oi ${firstName}! Faz um tempinho que você não vem aqui — bora marcar um horário? 💇`)
    : null;
  const agendarHref = `/painel/${slug}/agenda?novo=1&cliente=${client.id}`;
  const mostraConquistas = !!conquistas?.enabled;
  const abas = [
    ["dados", "Dados", User],
    ["anamnese", "Anamnese", Heartbeat],
    ["historico", "Histórico", ClockCounterClockwise],
    ...(saldo ? [["saldo", "Saldo", PiggyBank] as const] : []),
    ...(mostraConquistas ? [["conquistas", "Conquistas", Trophy] as const] : []),
  ] as const;

  return (
    <div className="space-y-6 zl-fade">
      <Link href={`/painel/${slug}/clientes`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Voltar para clientes
      </Link>

      <div className="flex items-center gap-4 flex-wrap">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={client.full_name} className="h-14 w-14 rounded-full object-cover shrink-0" />
        ) : (
          <span className="grid place-items-center h-14 w-14 rounded-full bg-secondary text-secondary-foreground font-display text-xl font-bold shrink-0">
            {client.full_name.charAt(0)}
          </span>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-2xl">{client.full_name}</h1>
            {isVip && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">
                <Star className="h-3 w-3" /> VIP
              </span>
            )}
            {birthday && birthday.daysUntil <= 7 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-pink-400/15 px-2 py-0.5 text-[11px] font-medium text-pink-700">
                <Cake aria-hidden className="h-3 w-3" />
                {birthday.daysUntil === 0 ? "Aniversário hoje 🎉" : birthday.daysUntil === 1 ? "Aniversário amanhã" : `Aniversário em ${birthday.daysUntil} dias`}
              </span>
            )}
          </div>
          {client.phone && <p className="text-sm text-muted-foreground">{client.phone}</p>}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="flex-1 sm:flex-none">
              <Button variant="outline" className="w-full text-emerald-600 border-emerald-200 hover:bg-emerald-50">
                <ChatCircle aria-hidden className="h-4 w-4" /> WhatsApp
              </Button>
            </a>
          )}
          <Link href={agendarHref} className="flex-1 sm:flex-none">
            <Button className="w-full"><CalendarPlus aria-hidden className="h-4 w-4" /> Agendar</Button>
          </Link>
        </div>
      </div>

      {/* Resumo de valor do cliente */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatBox label="Visitas" value={String(stats.visits)} />
        <StatBox label="Total gasto" value={formatBRL(stats.totalSpent)} />
        <StatBox label="Ticket médio" value={formatBRL(stats.avgTicket)} />
        <StatBox label="Última visita" value={stats.lastVisit ? formatDate(stats.lastVisit) : "—"} />
        <StatBox label="Faltas" value={String(stats.noShows)} warn={stats.noShows > 0} />
        <StatBox label="Cancelamentos" value={String(stats.cancellations)} warn={stats.cancellations > 0} />
        {saldo && Number(saldo.balance) > 0 && <StatBox label="Saldo" value={formatBRL(Number(saldo.balance))} />}
        <StatBox label="Profissional favorito" value={stats.favoritePro ?? "—"} />
      </div>

      {/* Sugestão do Gestor: cliente acima do ritmo normal de retorno */}
      {reactivation && (
        <div className="flex items-start gap-3 rounded-[var(--radius)] border border-primary/20 bg-primary/5 p-4">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Sparkle aria-hidden className="h-4 w-4" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm">
              {firstName} está {reactivation.daysSince} dias sem vir — isso é {reactivation.overdueBy} dias a mais que o ritmo normal dela(e). Quer lembrar de voltar?
            </p>
            {waReturn && (
              <a
                href={waReturn}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/15 transition"
              >
                <ChatCircle aria-hidden className="h-3.5 w-3.5" /> Lembrar retorno
              </a>
            )}
          </div>
        </div>
      )}

      {/* Alerta de segurança */}
      {alert && (
        <div role="alert" className="flex items-start gap-3 rounded-[var(--radius)] border border-red-300 bg-red-50 text-red-800 p-4">
          <Warning aria-hidden className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">Atenção — anamnese</p>
            <p className="text-sm">{alert}</p>
          </div>
        </div>
      )}

      {/* Abas */}
      <div
        role="tablist"
        aria-label="Seções da ficha"
        onKeyDown={tablistKeys(abas.map(([k]) => k), tab, setTab)}
        className="flex gap-1 overflow-x-auto no-scrollbar border-b border-border"
      >
        {abas.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`aba-${key}`}
            aria-controls={`painel-${key}`}
            aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${
              tab === key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon aria-hidden className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === "dados" && (
        <div id="painel-dados" role="tabpanel" aria-labelledby="aba-dados">
          <DadosTab
            supabase={supabase}
            client={client}
            canManage={canManage}
            photoUrl={photoUrl}
            onPhotoChange={setPhotoUrl}
            onSaved={() => router.refresh()}
          />
        </div>
      )}
      {tab === "anamnese" && (
        <div id="painel-anamnese" role="tabpanel" aria-labelledby="aba-anamnese">
          <AnamneseTab
            supabase={supabase}
            client={client}
            anamnesis={anamnesis}
            history={history}
            canManage={canManage}
            niche={niche}
            onAlertChange={setAlert}
            onSaved={() => router.refresh()}
          />
        </div>
      )}
      {tab === "historico" && (
        <div id="painel-historico" role="tabpanel" aria-labelledby="aba-historico">
          <HistoricoTab history={history} />
        </div>
      )}
      {tab === "saldo" && saldo && (
        <div id="painel-saldo" role="tabpanel" aria-labelledby="aba-saldo">
          <SaldoTab clientId={client.id} nome={firstName} saldo={saldo} podeReceber={podeReceber} onSaved={() => router.refresh()} />
        </div>
      )}
      {tab === "conquistas" && conquistas && (
        <div id="painel-conquistas" role="tabpanel" aria-labelledby="aba-conquistas" className="max-w-xl">
          <p className="mb-4 text-sm text-muted-foreground">
            O que {firstName} já conquistou e o que falta. Ela vê o mesmo na página de agendamento, em &ldquo;Meus agendamentos&rdquo;. Bom assunto para puxar no WhatsApp quando ela estiver perto de um troféu.
          </p>
          <ConquistasLista
            items={conquistas.items}
            vales={conquistas.rewards}
            valeDica="Aparece no caixa na hora de receber."
            vazio="Os selos aparecem depois do primeiro atendimento finalizado." />
        </div>
      )}
    </div>
  );
}

/* ---------------- Dados ---------------- */
function DadosTab({
  supabase, client, canManage, photoUrl, onPhotoChange, onSaved,
}: {
  supabase: ReturnType<typeof createClient>;
  client: Client;
  canManage: boolean;
  photoUrl: string | null;
  onPhotoChange: (url: string | null) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(client.full_name);
  const [phone, setPhone] = useState(client.phone ?? "");
  const [email, setEmail] = useState(client.email ?? "");
  const [birth, setBirth] = useState(client.birth_date ?? "");
  const [referral, setReferral] = useState(client.referral_source ?? "");
  const [notes, setNotes] = useState(client.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true); setErr(null);
    try {
      // Comprime no navegador (~512px JPEG) e sobe pelo servidor (admin client) —
      // o upload direto do navegador é barrado pela RLS do Storage.
      const blob = await compressImage(file);
      const form = new FormData();
      form.append("file", new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      const res = await uploadClientPhoto(client.salon_id, client.id, form);
      if ("error" in res) { setErr(`Não foi possível enviar a foto: ${res.error}`); return; }
      onPhotoChange(res.url);
    } catch {
      setErr("Não consegui processar essa imagem. Tente uma foto JPG ou PNG.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function removePhoto() {
    setUploading(true); setErr(null);
    const res = await removeClientPhoto(client.salon_id, client.id);
    setUploading(false);
    if ("error" in res) { setErr(res.error); return; }
    onPhotoChange(null);
  }

  // Estado local pra o selo responder na hora; o `client` só recarrega no
  // refresh da página.
  const [optOut, setOptOut] = useState(client.whatsapp_opt_out);
  const [religando, setReligando] = useState(false);

  /**
   * Religa as mensagens automáticas pra este cliente.
   *
   * Existe porque quem pede pra voltar quase sempre pede na cadeira, não por
   * mensagem — e sem isto o "avise a gente" do nosso próprio aviso de saída
   * não tinha onde ser atendido.
   */
  async function religarWhatsApp() {
    setReligando(true); setErr(null);
    const { error } = await supabase
      .from("clients")
      .update({ whatsapp_opt_out: false, whatsapp_opt_out_at: null })
      .eq("id", client.id);
    setReligando(false);
    if (error) { setErr("Não foi possível religar. Tente novamente."); return; }
    setOptOut(false);
    onSaved();
  }

  async function save() {
    if (phone.trim() !== "" && !toStoredPhone(phone)) {
      setErr("Confira o telefone: celular com DDD, como (11) 98765-4321.");
      return;
    }
    setSaving(true); setSaved(false); setErr(null);
    const { error } = await supabase.from("clients").update({
      full_name: name,
      phone: toStoredPhone(phone),
      email: email || null,
      birth_date: birth || null,
      referral_source: referral || null,
      notes: notes || null,
    }).eq("id", client.id);
    setSaving(false);
    if (error) {
      setErr(mensagemErro(error, "Não foi possível salvar. Tente novamente.", {
        // (salon_id, phone) é único: o telefone já está na ficha de outra pessoa.
        [REGRA_VIOLADA]: "Confira o telefone desta ficha: precisa ser um celular com DDD, como (11) 98765-4321.",
        [DUPLICADO]: "Já existe um cliente com esse telefone. Confira o número.",
      }));
      return;
    }
    setSaved(true);
    onSaved();
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <Card className="p-6 space-y-5">
      {/* Foto do cliente (registro) — aparece na Agenda junto do agendamento */}
      <div className="flex items-center gap-4">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt="Foto do cliente" className="h-16 w-16 rounded-full object-cover" />
        ) : (
          <span className="grid h-16 w-16 place-items-center rounded-full bg-secondary text-secondary-foreground text-xl font-semibold">
            {client.full_name.charAt(0)}
          </span>
        )}
        {canManage && (
          <div className="flex flex-col gap-1.5">
            <label
              aria-busy={uploading}
              className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius)] border border-border px-3 py-2 text-sm transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-[var(--ring)]"
            >
              {uploading
                ? <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />
                : <Camera aria-hidden className="h-4 w-4" />}
              {uploading ? "Enviando…" : photoUrl ? "Trocar foto" : "Enviar foto"}
              <input type="file" accept="image/*" className="sr-only" onChange={onPickPhoto} disabled={uploading} />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={() => { if (window.confirm("Remover a foto deste cliente?")) removePhoto(); }}
                disabled={uploading}
                className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground transition-colors hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-50"
              >
                <Trash aria-hidden className="h-3.5 w-3.5" /> Remover foto
              </button>
            )}
          </div>
        )}
      </div>

      {/* Opt-out do WhatsApp. Sem este aviso o cliente simplesmente sumia das
          mensagens e o salão não tinha como descobrir por quê. */}
      {optOut && (
        <div className="flex flex-wrap items-start gap-3 rounded-[var(--radius)] border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-500/40 dark:bg-amber-500/10">
          <WhatsappLogo aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" weight="fill" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Não recebe mensagens automáticas
            </p>
            <p className="mt-0.5 text-sm text-amber-800 dark:text-amber-200/80">
              {client.whatsapp_opt_out_at
                ? `Pediu para sair em ${formatDate(client.whatsapp_opt_out_at)}.`
                : "Este cliente pediu para não receber."}{" "}
              Comprovante, lembrete e agradecimento não saem para ele.
            </p>
          </div>
          {canManage && (
            <Button variant="outline" onClick={religarWhatsApp} disabled={religando}>
              {religando && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />} Religar mensagens
            </Button>
          )}
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="n">Nome</Label>
          <Input id="n" value={name} onChange={(e) => setName(e.target.value)} disabled={!canManage} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p"><Phone aria-hidden className="inline h-3.5 w-3.5 mr-1" />Celular</Label>
          <Input
            id="p"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(maskBrPhone(e.target.value))}
            disabled={!canManage}
            aria-invalid={phone.trim() !== "" && !toStoredPhone(phone)}
          />
          {phone.trim() !== "" && !toStoredPhone(phone) && (
            <p className="mt-1 text-xs text-red-600">
              Este número não recebe WhatsApp. Celular com DDD, como (11) 98765-4321.
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="e"><Envelope aria-hidden className="inline h-3.5 w-3.5 mr-1" />E-mail</Label>
          <Input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!canManage} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="b"><Cake aria-hidden className="inline h-3.5 w-3.5 mr-1" />Nascimento</Label>
          <Input id="b" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} disabled={!canManage} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="r">Como conheceu / indicação</Label>
          <Input id="r" value={referral} onChange={(e) => setReferral(e.target.value)} disabled={!canManage} placeholder="Instagram, indicação de..." />
        </div>
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
          <Label htmlFor="o">Observações</Label>
          <Textarea id="o" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canManage} placeholder="Preferências, particularidades..." />
        </div>
      </div>
      {canManage && (
        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={saving}>
            {saving && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />}
            {saving ? "Salvando…" : "Salvar"}
          </Button>
          {/* O "Salvo!" some sozinho em 2,5s: sem região viva, quem não está
              olhando para este canto da tela nunca soube que gravou. */}
          <span role="status" aria-live="polite" className="text-sm text-emerald-600">
            {saved && <span className="flex items-center gap-1"><Check aria-hidden className="h-4 w-4" /> Salvo!</span>}
          </span>
          {err && <span role="alert" className="text-sm text-red-600">{err}</span>}
        </div>
      )}
    </Card>
  );
}

/* ---------------- Anamnese ---------------- */
function AnamneseTab({
  supabase, client, anamnesis, history, canManage, niche, onAlertChange, onSaved,
}: {
  supabase: ReturnType<typeof createClient>;
  client: Client;
  anamnesis: Anamnesis | null;
  history: HistoryItem[];
  canManage: boolean;
  niche: Niche;
  onAlertChange: (s: string | null) => void;
  onSaved: () => void;
}) {
  const cfg = getAnamnesisConfig(niche);
  // Alergia agora é lista própria (HealthRecord); o texto livre antigo só
  // aparece como "anotação antiga" dentro do cartão de alergias.
  const textFields = cfg.textFields.filter((t) => t.key !== "allergies");
  const record = useHealthRecord(supabase, client.id, client.salon_id);
  const [allergyPrefill, setAllergyPrefill] = useState<AllergyDraft | null>(null);
  const recordAppts: RecordAppt[] = history
    .filter((h) => h.status !== "cancelled" && h.status !== "no_show" && new Date(h.starts_at) <= new Date())
    .slice(0, 30)
    .map((h) => ({
      id: h.id,
      starts_at: h.starts_at,
      status: h.status,
      member_id: h.member_id ?? null,
      services: (h.appointment_services ?? []).map((x) => x.name).join(" + "),
    }));
  const [form, setForm] = useState<AnamnesisForm>(anamnesisToForm(anamnesis));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function setField<K extends keyof AnamnesisForm>(k: K, v: AnamnesisForm[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  // O alerta é calculado no banco (condições + alergias ativas); aqui só lê.
  async function refreshAlert() {
    const { data } = await supabase.from("clients").select("alert_summary").eq("id", client.id).single();
    onAlertChange(data?.alert_summary ?? null);
  }

  async function clearLegacyAllergies() {
    if (!window.confirm("Apagar a anotação antiga de alergias? Ela fica registrada no histórico.")) return;
    const { data: userRes } = await supabase.auth.getUser();
    const { error } = await supabase.from("client_anamnesis").upsert({
      client_id: client.id, salon_id: client.salon_id, allergies: null,
      updated_at: new Date().toISOString(), updated_by: userRes.user?.id ?? null,
    });
    if (error) { setErr("Não foi possível apagar a anotação. Tente novamente."); return; }
    setField("allergies", "");
    await Promise.all([refreshAlert(), record.reload()]);
  }

  async function save() {
    setSaving(true); setSaved(false); setErr(null);
    const { data: userRes } = await supabase.auth.getUser();
    const consentAt = form.consent_given ? (anamnesis?.consent_at ?? new Date().toISOString()) : null;

    const { error: upErr } = await supabase.from("client_anamnesis").upsert({
      client_id: client.id,
      salon_id: client.salon_id,
      is_pregnant: form.is_pregnant,
      is_breastfeeding: form.is_breastfeeding,
      has_diabetes: form.has_diabetes,
      has_hypertension: form.has_hypertension,
      has_heart_condition: form.has_heart_condition,
      has_coagulation_issue: form.has_coagulation_issue,
      has_epilepsy: form.has_epilepsy,
      has_cancer_treatment: form.has_cancer_treatment,
      has_thyroid: form.has_thyroid,
      allergies: form.allergies || null,
      medications: form.medications || null,
      recent_procedures: form.recent_procedures || null,
      skin_hair_notes: form.skin_hair_notes || null,
      general_notes: form.general_notes || null,
      consent_given: form.consent_given,
      consent_name: form.consent_name || null,
      consent_at: consentAt,
      updated_at: new Date().toISOString(),
      updated_by: userRes.user?.id ?? null,
    });
    if (upErr) { setErr("Não foi possível salvar a ficha. Tente novamente."); setSaving(false); return; }

    await Promise.all([refreshAlert(), record.reload()]);
    setSaving(false); setSaved(true);
    onSaved();
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
      <AllergiesCard
        supabase={supabase}
        clientId={client.id}
        salonId={client.salon_id}
        record={record}
        legacyText={form.allergies}
        canClearLegacy={canManage}
        onClearLegacy={clearLegacyAllergies}
        onChanged={refreshAlert}
        prefill={allergyPrefill}
      />
      <div className="contents lg:flex lg:flex-col lg:gap-5">
        {/* Condições de saúde */}
        <Card className="p-6 order-1">
          <h3 className="font-display font-semibold flex items-center gap-2"><Heartbeat aria-hidden className="h-5 w-5 text-primary" /> Condições de saúde</h3>
          <p className="text-xs text-muted-foreground mt-1">Marque o que se aplica. Itens críticos geram alerta automático.</p>
          <div className="grid sm:grid-cols-2 gap-2 mt-4">
            {cfg.conditions.map((c) => {
              const on = form[c.key as ConditionKey];
              return (
                <button
                  key={c.key}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  disabled={!canManage}
                  onClick={() => setField(c.key as ConditionKey, !on)}
                  className={`flex items-center gap-2.5 rounded-[var(--radius)] border p-3 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-70 ${
                    on ? "border-amber-300 bg-amber-50 text-amber-900" : "border-border hover:border-foreground/20"
                  }`}
                >
                  <span aria-hidden className={`grid place-items-center h-5 w-5 rounded border shrink-0 ${on ? "bg-amber-500 border-amber-500 text-white" : "border-border"}`}>
                    {on && <Check className="h-3.5 w-3.5" />}
                  </span>
                  {c.label}
                </button>
              );
            })}
          </div>
        </Card>

        {/* Consentimento */}
        <Card className="p-6 order-3">
          <h3 className="font-display font-semibold flex items-center gap-2"><ShieldCheck aria-hidden className="h-5 w-5 text-primary" /> Termo de consentimento</h3>
          <label className="flex items-start gap-3 mt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={form.consent_given}
              onChange={(e) => setField("consent_given", e.target.checked)}
              disabled={!canManage}
              className="mt-1 h-4 w-4 accent-[var(--primary)]"
            />
            <span className="text-sm text-muted-foreground">
              A cliente declara que as informações acima são verdadeiras e autoriza o tratamento
              desses dados de saúde para fins do atendimento, conforme a LGPD.
            </span>
          </label>
          {form.consent_given && (
            <div className="mt-4 space-y-1.5">
              <Label htmlFor="cn">Declarado por (nome)</Label>
              <Input id="cn" value={form.consent_name} onChange={(e) => setField("consent_name", e.target.value)} disabled={!canManage} placeholder={client.full_name} />
            </div>
          )}
          {anamnesis?.consent_at && (
            <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
              <Calendar aria-hidden className="h-3 w-3" /> Consentimento registrado em {formatDate(anamnesis.consent_at)}
            </p>
          )}
        </Card>
      </div>
      {/* Textos — no desktop ficam sozinhos na coluna da direita; condições
          e termo empilham à esquerda. No celular, o termo vem por último. */}
      <Card className="p-6 space-y-4 order-2">
        {textFields.map(({ key, label, placeholder }) => (
          <div key={key} className="space-y-1.5">
            <Label htmlFor={key}>{label}</Label>
            <Textarea
              id={key}
              rows={2}
              value={form[key] as string}
              onChange={(e) => setField(key, e.target.value)}
              disabled={!canManage}
              placeholder={placeholder}
            />
          </div>
        ))}
      </Card>


      {canManage && (
        <div className="flex items-center gap-3 order-4 lg:col-span-2">
          <Button onClick={save} disabled={saving}>
            {saving && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />}
            {saving ? "Salvando…" : "Salvar anamnese"}
          </Button>
          <span role="status" aria-live="polite" className="text-sm text-emerald-600">
            {saved && <span className="flex items-center gap-1"><Check aria-hidden className="h-4 w-4" /> Salvo!</span>}
          </span>
          {err && <span role="alert" className="text-sm text-red-600">{err}</span>}
        </div>
      )}

      <div className="order-5 lg:col-span-2">
        <HealthTimeline
          supabase={supabase}
          clientId={client.id}
          salonId={client.salon_id}
          record={record}
          appts={recordAppts}
          canManage={canManage}
          onReactionToAllergy={(d) => {
            setAllergyPrefill(d);
            document.getElementById("alergias")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />
      </div>
    </div>
  );
}

/* ---------------- Histórico ---------------- */
function HistoricoTab({ history }: { history: HistoryItem[] }) {
  if (history.length === 0) {
    return (
      <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        Esta cliente ainda não tem atendimentos registrados.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div aria-hidden className={`hidden px-4 text-xs font-medium text-muted-foreground ${HIST_COLS}`}>
        <span>Data</span>
        <span>Serviços</span>
        <span>Profissional</span>
        <span>Status</span>
        <span className="text-right">Valor</span>
      </div>
      {history.map((a) => {
        const servicos = (a.appointment_services ?? []).map((s) => s.name).join(", ");
        return (
          <div key={a.id} className={`flex items-center gap-4 rounded-[var(--radius)] border border-border bg-card p-4 ${HIST_COLS}`}>
            <div className="text-center shrink-0 w-20 sm:w-auto sm:text-left">
              <p className="text-sm font-semibold tabular-nums">{formatDate(a.starts_at)}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{formatTime(a.starts_at)}</p>
            </div>
            <div className="flex-1 min-w-0 sm:contents">
              <p className="text-sm truncate sm:order-1">{servicos || "—"}</p>
              <p className="text-xs text-muted-foreground truncate sm:order-2 sm:text-sm sm:text-foreground">
                <span className="sm:hidden">{[a.salon_members?.display_name, STATUS_LABEL[a.status] ?? a.status].filter(Boolean).join(" · ")}</span>
                <span className="hidden sm:inline">{a.salon_members?.display_name ?? "—"}</span>
              </p>
              <p className="hidden sm:block sm:order-3 text-sm text-muted-foreground">{STATUS_LABEL[a.status] ?? a.status}</p>
            </div>
            <span className="font-semibold text-primary text-sm tabular-nums sm:order-4 sm:text-right">{formatBRL(Number(a.total_price))}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Resumo (cards) ---------------- */
function StatBox({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-[var(--radius)] border p-3 text-center ${warn ? "border-amber-300 bg-amber-50" : "border-border bg-card"}`}>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 font-display font-bold truncate ${warn ? "text-amber-700" : "text-foreground"}`}>{value}</p>
    </div>
  );
}
