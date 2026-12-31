"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { CalendarDots, ChatCircle, CircleNotch, IdentificationCard, PencilSimple, Plus, Trash, X } from "@phosphor-icons/react/dist/ssr";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { Switch } from "@/components/Switch";
import { MotionModal } from "@/components/MotionModal";
import { tablistKeys } from "@/lib/tablistKeys";
import { mensagemRpc } from "@/lib/erroSupabase";
import { formatBRL, waLink } from "@/lib/utils";
import { DIAS, diaMes, diasEntre, diasTexto, situacaoAssinante, sobraDoPlano, type SituacaoAssinante } from "@/lib/clube";
import type { Tables } from "@/lib/database.types";

type Plano = Tables<"club_plans"> & { club_plan_items: Pick<Tables<"club_plan_items">, "service_id" | "total" | "commission">[] };
type Svc = { id: string; name: string; price: number };
type Assinante = {
  id: string; status: string; plan_id: string; client_id: string; client_name: string; phone: string | null;
  plan_name: string; price: number; starts_on: string; renews_on: string; activated: boolean;
  items: { name: string; total: number | null; used: number }[];
  usages: { id: string; service: string; reason: "service" | "no_show" | "late_cancel"; used_on: string; reverted: boolean }[];
};
export type Resumo = { received: number; commission: number; subscribers: Assinante[] };

const SITUACAO: Record<SituacaoAssinante, { label: string; cls: string }> = {
  ok: { label: "Em dia", cls: "bg-emerald-500/12 text-emerald-600" },
  vence: { label: "Vence em breve", cls: "bg-amber-500/12 text-amber-700" },
  atrasado: { label: "Atrasado", cls: "bg-red-500/12 text-red-600" },
  cancelado: { label: "Cancelado", cls: "bg-muted text-muted-foreground" },
};
const MOTIVO = { service: "Atendimento", no_show: "Falta", late_cancel: "Cancelou em cima da hora" };
const METODOS = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["debito", "Débito"], ["credito", "Crédito"]] as const;

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const numero = (s: string) => Number((s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s).trim() || NaN);
const texto = (n: number) => String(n).replace(".", ",");
const primeiroNome = (s: string) => s.split(" ")[0];

export function ClubManager({ salonId, salonSlug, salonName, canManage, resumo, planos, services, clients }: {
  salonId: string; salonSlug: string; salonName: string; canManage: boolean;
  resumo: Resumo; planos: Plano[]; services: Svc[]; clients: { id: string; full_name: string }[];
}) {
  const [tab, setTab] = useState<"assinantes" | "planos">("assinantes");
  const [vendendo, setVendendo] = useState(false);
  const [editando, setEditando] = useState<Plano | "novo" | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const ativos = planos.filter((p) => p.is_active);
  // Pelo id: depois de atualizar, o painel lateral mostra os números novos.
  const assinante = resumo.subscribers.find((s) => s.id === aberto) ?? null;

  return (
    <div className="space-y-6 zl-fade isolate">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Clube</h1>
          <p className="text-muted-foreground text-sm">Planos mensais: a cliente paga por mês e usa os serviços incluídos.</p>
        </div>
        {canManage && (tab === "assinantes" ? (
          <Button onClick={() => setVendendo(true)} disabled={ativos.length === 0}><Plus className="h-4 w-4" /> Nova assinatura</Button>
        ) : (
          <Button onClick={() => setEditando("novo")} disabled={services.length === 0}><Plus className="h-4 w-4" /> Novo plano</Button>
        ))}
      </div>

      <div
        role="tablist" aria-label="Clube"
        onKeyDown={tablistKeys(["assinantes", "planos"] as const, tab, setTab)}
        className="flex gap-1 border-b border-border"
      >
        {(["assinantes", "planos"] as const).map((t) => (
          <button
            key={t} type="button" role="tab" aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}
            className={`border-b-2 -mb-px px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)] ${
              tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "assinantes" ? "Assinantes" : "Planos"}
          </button>
        ))}
      </div>

      {tab === "assinantes" ? (
        <Assinantes resumo={resumo} semPlano={ativos.length === 0} salonName={salonName} onAbrir={setAberto} />
      ) : planos.length === 0 ? (
        <Vazio texto="Crie um plano para começar. Ex.: 4 cortes por mês, de segunda a quinta." />
      ) : (
        <div className="space-y-2">
          {planos.map((p) => (
            <div key={p.id} className={`flex items-center gap-4 rounded-[var(--radius)] border border-border bg-card p-4 ${p.is_active ? "" : "opacity-60"}`}>
              <div className="flex-1 min-w-0">
                <p className="font-medium">{p.name}{!p.is_active && <span className="text-xs text-muted-foreground"> · fora de venda</span>}</p>
                <p className="text-xs text-muted-foreground">
                  {p.club_plan_items.map((i) => `${i.total == null ? "Ilimitado:" : `${i.total}×`} ${services.find((s) => s.id === i.service_id)?.name ?? "serviço"}`).join(" · ")}
                  {" · "}{diasTexto(p.weekdays)}
                </p>
              </div>
              <span className="font-semibold text-primary text-sm">{formatBRL(Number(p.price))}</span>
              {canManage && (
                <button
                  type="button" onClick={() => setEditando(p)} aria-label={`Editar o plano ${p.name}`}
                  className="grid h-9 w-9 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <PencilSimple className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {vendendo && <Vender key="vender" salonId={salonId} planos={ativos} clients={clients} services={services} onClose={() => setVendendo(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {editando && <EditorPlano key="plano" salonId={salonId} plano={editando === "novo" ? null : editando} services={services} onClose={() => setEditando(null)} />}
      </AnimatePresence>
      <AnimatePresence>
        {assinante && (
          <Detalhe key={assinante.id} a={assinante} planos={planos} canManage={canManage} salonSlug={salonSlug} salonName={salonName} onClose={() => setAberto(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

function Vazio({ texto: t }: { texto: string }) {
  return (
    <div className="rounded-[var(--radius)] border border-dashed border-border p-10 text-center">
      <IdentificationCard className="h-8 w-8 mx-auto text-muted-foreground" />
      <p className="text-sm text-muted-foreground mt-3">{t}</p>
    </div>
  );
}

const lembrete = (a: Assinante, salao: string, hoje: string) =>
  waLink(a.phone, `Oi, ${primeiroNome(a.client_name)}! ${a.renews_on > hoje
    ? `Seu plano ${a.plan_name} no ${salao} renova em ${diaMes(a.renews_on)}`
    : `Seu plano ${a.plan_name} no ${salao} venceu em ${diaMes(a.renews_on)}`}. A mensalidade é ${formatBRL(Number(a.price))}. Quer renovar?`);

function Assinantes({ resumo, semPlano, salonName, onAbrir }: {
  resumo: Resumo; semPlano: boolean; salonName: string; onAbrir: (id: string) => void;
}) {
  const hoje = hojeBR();
  const lista = resumo.subscribers.map((a) => ({ a, st: situacaoAssinante(a.status, a.renews_on, hoje) }));
  if (lista.length === 0) {
    return <Vazio texto={semPlano ? "Nenhum assinante ainda. Primeiro crie um plano na aba Planos." : "Nenhum assinante ainda."} />;
  }
  const cobrar = lista.filter((x) => x.st === "vence" || x.st === "atrasado");
  const numeros = [
    ["Assinantes em dia", String(lista.filter((x) => x.st === "ok" || x.st === "vence").length)],
    ["Mensalidades no mês", formatBRL(Number(resumo.received))],
    ["Comissões no mês", formatBRL(Number(resumo.commission))],
    ["Sobrou no mês", formatBRL(Number(resumo.received) - Number(resumo.commission))],
  ];
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {numeros.map(([l, v]) => (
          <Card key={l} className="p-4">
            <dt className="text-xs text-muted-foreground">{l}</dt>
            <dd className="mt-1 font-display text-xl font-bold tabular-nums">{v}</dd>
          </Card>
        ))}
      </dl>

      {cobrar.length > 0 && (
        <div className="rounded-[var(--radius)] border border-amber-500/30 bg-amber-500/5 p-4">
          <p className="text-sm font-medium">{cobrar.length === 1 ? "1 mensalidade para cobrar" : `${cobrar.length} mensalidades para cobrar`}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {cobrar.map(({ a }) => a.phone ? (
              <a
                key={a.id} href={lembrete(a, salonName, hoje)} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-500/15 transition"
              >
                <ChatCircle className="h-3.5 w-3.5" /> Lembrar {primeiroNome(a.client_name)}
              </a>
            ) : (
              <span key={a.id} className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{primeiroNome(a.client_name)}: sem WhatsApp</span>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:gap-2">
        {lista.map(({ a, st }) => (
          <button
            key={a.id} type="button" onClick={() => onAbrir(a.id)}
            className="rounded-[var(--radius)] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Card className="h-full p-4 transition hover:border-primary/40 lg:grid lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_9rem_8.5rem] lg:items-center lg:gap-6">
              <div className="flex items-start justify-between gap-2 lg:contents">
                <div className="min-w-0">
                  <p className="font-medium truncate">{a.client_name}</p>
                  <p className="text-xs text-muted-foreground truncate">{a.plan_name}</p>
                </div>
                <span className={`text-xs rounded-full px-2.5 py-1 font-medium shrink-0 lg:order-last lg:justify-self-end ${SITUACAO[st].cls}`}>{SITUACAO[st].label}</span>
              </div>
              <Usos itens={a.items} />
              <p className="mt-3 lg:mt-0 flex items-center gap-1 text-xs text-muted-foreground">
                <CalendarDots className="h-3.5 w-3.5 shrink-0" /> {st === "cancelado" ? "Usa até" : st === "atrasado" ? "Venceu em" : "Renova em"} {diaMes(a.renews_on)}
              </p>
            </Card>
          </button>
        ))}
      </div>
    </div>
  );
}

function Usos({ itens }: { itens: Assinante["items"] }) {
  return (
    <div className="mt-3 lg:mt-0 space-y-1 text-sm">
      {itens.map((i) => (
        <p key={i.name} className="flex justify-between gap-3">
          <span className="truncate">{i.name}</span>
          <span className="text-muted-foreground tabular-nums shrink-0">{i.total == null ? `${i.used} ${i.used === 1 ? "uso" : "usos"}, sem limite` : `${i.used} de ${i.total} usados`}</span>
        </p>
      ))}
    </div>
  );
}

function Detalhe({ a, planos, canManage, salonSlug, salonName, onClose }: {
  a: Assinante; planos: Plano[]; canManage: boolean; salonSlug: string; salonName: string; onClose: () => void;
}) {
  const supabase = createClient();
  const router = useRouter();
  const hoje = hojeBR();
  const st = situacaoAssinante(a.status, a.renews_on, hoje);
  const [plano, setPlano] = useState(a.plan_id);
  const [metodo, setMetodo] = useState("pix");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [pago, setPago] = useState(false);
  const podeRenovar = a.status === "active" && diasEntre(hoje, a.renews_on) <= 15;
  const opcoes = planos.filter((p) => p.is_active || p.id === a.plan_id);
  const valor = Number(opcoes.find((p) => p.id === plano)?.price ?? a.price);

  async function chamar(qual: string, fn: string, args: Record<string, unknown>): Promise<unknown> {
    setBusy(qual); setErr(null);
    const { data, error } = await supabase.rpc(fn as never, args as never);
    setBusy(null);
    if (error) { setErr(mensagemRpc(error, "Não foi possível concluir. Tente novamente.")); return undefined; }
    router.refresh();
    return data ?? true;
  }
  async function renovar() {
    if (await chamar("pagar", "club_renew", { p_subscription: a.id, p_payment_method: metodo, p_plan: plano })) setPago(true);
  }
  async function gerarLink() {
    const t = await chamar("link", "club_invite", { p_subscription: a.id });
    // Depois do #: assim o código não fica nos registros de acesso do servidor.
    if (typeof t === "string") setLink(`${window.location.origin}/${salonSlug}#clube=${t}`);
  }

  return (
    <Modal title={a.client_name} onClose={onClose}>
      <div className="space-y-5">
        <div className="rounded-[var(--radius)] bg-secondary border border-border p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{a.plan_name} · {formatBRL(Number(a.price))}</p>
            <span className={`text-xs rounded-full px-2.5 py-1 font-medium ${SITUACAO[st].cls}`}>{SITUACAO[st].label}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">De {diaMes(a.starts_on)} até a véspera de {diaMes(a.renews_on)}</p>
          <Usos itens={a.items} />
        </div>

        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}

        {canManage && pago && <p role="status" className="rounded-[var(--radius)] bg-emerald-500/12 px-3 py-2 text-sm text-emerald-700">Pagamento registrado no caixa.</p>}
        {canManage && podeRenovar && !pago && (
          <section className="space-y-3">
            <h4 className="text-sm font-semibold">Registrar pagamento</h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="clube-plano">Plano</Label>
                <Select id="clube-plano" value={plano} onValueChange={setPlano}>{opcoes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="clube-metodo">Pagou com</Label>
                <Select id="clube-metodo" value={metodo} onValueChange={setMetodo}>{METODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {a.renews_on >= hoje ? `O novo mês começa em ${diaMes(a.renews_on)}, quando o atual termina.` : "O novo mês começa hoje."}
            </p>
            <Button onClick={renovar} disabled={!!busy}>
              {busy === "pagar" && <CircleNotch className="h-4 w-4 animate-spin" />} Receber {formatBRL(valor)}
            </Button>
          </section>
        )}

        {canManage && a.status === "active" && (
          <section className="space-y-2 border-t border-border pt-4">
            <h4 className="text-sm font-semibold">Link para a cliente ver o saldo</h4>
            <p className="text-xs text-muted-foreground">
              {a.activated ? "Já ativado em um aparelho. Se ela trocou de celular, gere outro." : "Vale 7 dias e funciona em um aparelho só. Envie apenas para ela."}
            </p>
            {link ? (
              <div className="space-y-2">
                <Input readOnly value={link} aria-label="Link de ativação" onFocus={(e) => e.target.select()} />
                <a
                  href={waLink(a.phone, `Oi, ${primeiroNome(a.client_name)}! Abra este link para acompanhar seu plano no ${salonName}: ${link}`)}
                  target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <ChatCircle className="h-4 w-4" /> Enviar pelo WhatsApp
                </a>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={gerarLink} disabled={!!busy}>
                {busy === "link" && <CircleNotch className="h-4 w-4 animate-spin" />} Gerar link
              </Button>
            )}
          </section>
        )}

        <section className="space-y-2 border-t border-border pt-4">
          <h4 className="text-sm font-semibold">Usos deste mês</h4>
          {a.usages.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum uso ainda.</p> : (
            <ul className="space-y-1.5">
              {a.usages.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className={u.reverted ? "line-through text-muted-foreground" : ""}>{diaMes(u.used_on)} · {u.service} <span className="text-xs text-muted-foreground">({MOTIVO[u.reason]})</span></span>
                  {u.reverted ? <span className="text-xs text-muted-foreground">Devolvido</span> : canManage && u.reason !== "service" && (
                    <button
                      type="button" disabled={!!busy} onClick={() => chamar(u.id, "club_return_usage", { p_usage: u.id })}
                      className="rounded text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      Devolver uso
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {canManage && a.status === "active" && (
          <section className="border-t border-border pt-4">
            {confirmando ? (
              <div className="space-y-2">
                <p className="text-sm">
                  Cancelar a assinatura? {a.renews_on > hoje ? `Ela ainda usa o plano até a véspera de ${diaMes(a.renews_on)}.` : ""} O sistema não devolve dinheiro.
                </p>
                <div className="flex gap-2">
                  <Button variant="danger" size="sm" disabled={!!busy} onClick={async () => { if (await chamar("cancelar", "club_cancel", { p_subscription: a.id })) onClose(); }}>Cancelar assinatura</Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmando(false)}>Voltar</Button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmando(true)} className="rounded text-sm text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
                Cancelar assinatura
              </button>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}

function Vender({ salonId, planos, clients, services, onClose }: {
  salonId: string; planos: Plano[]; clients: { id: string; full_name: string }[]; services: Svc[]; onClose: () => void;
}) {
  const supabase = createClient();
  const router = useRouter();
  const [cliente, setCliente] = useState("");
  const [planoId, setPlanoId] = useState(planos[0]?.id ?? "");
  const [metodo, setMetodo] = useState("pix");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const p = planos.find((x) => x.id === planoId);

  async function vender() {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("club_subscribe" as never, { p_salon: salonId, p_client: cliente, p_plan: planoId, p_payment_method: metodo } as never);
    if (error) { setErr(mensagemRpc(error, "Não foi possível registrar. Tente novamente.")); setBusy(false); return; }
    onClose();
    router.refresh();
  }

  return (
    <Modal title="Nova assinatura" onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="assina-cliente">Cliente</Label>
          <Select id="assina-cliente" value={cliente} onValueChange={setCliente}>
            <option value="">Escolha a cliente</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="assina-plano">Plano</Label>
          <Select id="assina-plano" value={planoId} onValueChange={setPlanoId}>{planos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </div>
        {p && (
          <div className="rounded-[var(--radius)] bg-secondary border border-border p-3 text-sm space-y-1">
            {p.club_plan_items.map((i) => (
              <p key={i.service_id}>{i.total == null ? "Ilimitado" : `${i.total}×`} {services.find((s) => s.id === i.service_id)?.name ?? "serviço"}</p>
            ))}
            <p className="text-xs text-muted-foreground">Vale {diasTexto(p.weekdays)}</p>
            <p className="flex justify-between font-semibold pt-1"><span>Mensalidade</span><span className="text-primary">{formatBRL(Number(p.price))}</span></p>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="assina-metodo">Pagou com</Label>
          <Select id="assina-metodo" value={metodo} onValueChange={setMetodo}>{METODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        </div>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          <Button onClick={vender} disabled={busy || !cliente || !planoId}>
            {busy && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />} Confirmar pagamento
          </Button>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        </div>
        <p className="text-xs text-muted-foreground">O valor entra no caixa agora: o caixa precisa estar aberto. A cobrança não é automática.</p>
      </div>
    </Modal>
  );
}

type Rascunho = { service_id: string; ilimitado: boolean; total: string; comissao: string };

function EditorPlano({ salonId, plano, services, onClose }: { salonId: string; plano: Plano | null; services: Svc[]; onClose: () => void }) {
  const supabase = createClient();
  const router = useRouter();
  const [nome, setNome] = useState(plano?.name ?? "");
  const [preco, setPreco] = useState(plano ? texto(Number(plano.price)) : "");
  const [dias, setDias] = useState<number[]>(plano?.weekdays ?? [1, 2, 3, 4]);
  const [cancelar, setCancelar] = useState(String(plano?.cancel_hours ?? 2));
  const [intervalo, setIntervalo] = useState(String(plano?.min_interval_days ?? 0));
  const [ativo, setAtivo] = useState(plano?.is_active ?? true);
  const [itens, setItens] = useState<Rascunho[]>(plano
    ? plano.club_plan_items.map((i) => ({ service_id: i.service_id, ilimitado: i.total == null, total: String(i.total ?? 4), comissao: texto(Number(i.commission)) }))
    : [{ service_id: services[0]?.id ?? "", ilimitado: false, total: "4", comissao: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const mudar = (idx: number, m: Partial<Rascunho>) => setItens((l) => l.map((x, i) => (i === idx ? { ...x, ...m } : x)));
  const livres = services.filter((s) => !itens.some((i) => i.service_id === s.id));
  const valor = numero(preco);
  const problema =
    !nome.trim() ? "Dê um nome ao plano."
    : !(valor > 0) ? "Informe o preço por mês."
    : dias.length === 0 ? "Escolha pelo menos um dia da semana."
    : itens.some((i) => !(numero(i.comissao) >= 0)) ? "Informe a comissão de cada serviço (pode ser 0)."
    : itens.some((i) => !i.ilimitado && !(Number.isInteger(Number(i.total)) && Number(i.total) > 0)) ? "Informe quantas vezes cada serviço pode ser usado."
    : !(Number(cancelar) >= 0 && Number(cancelar) <= 168) ? "O prazo de cancelamento vai de 0 a 168 horas."
    : !(Number(intervalo) >= 0 && Number(intervalo) <= 31) ? "O intervalo vai de 0 a 31 dias."
    : null;

  // Pior caso: a cliente usa tudo. No ilimitado o teto vem do intervalo mínimo.
  const maximo = (i: Rascunho) => i.ilimitado
    ? (Number(intervalo) > 0 ? Math.ceil(31 / Number(intervalo)) : Math.round((dias.length * 31) / 7))
    : Number(i.total) || 0;
  const principal = itens[0];
  const comPrincipal = numero(principal?.comissao ?? "");
  const cenarios = valor > 0 && comPrincipal >= 0
    ? [...new Set([1, 2, 4, maximo(principal)])].filter((n) => n > 0 && n <= maximo(principal)).sort((x, y) => x - y)
    : [];
  const pior = valor > 0 && itens.every((i) => numero(i.comissao) >= 0)
    ? itens.reduce((s, i) => sobraDoPlano(s, numero(i.comissao), maximo(i)), valor) : null;

  async function salvar() {
    if (problema) { setErr(problema); return; }
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("save_club_plan" as never, {
      p_salon: salonId, p_plan: plano?.id ?? null,
      p_data: {
        name: nome.trim(), price: valor, weekdays: dias, cancel_hours: Number(cancelar), min_interval_days: Number(intervalo), is_active: ativo,
        items: itens.map((i) => ({ service_id: i.service_id, total: i.ilimitado ? null : Number(i.total), commission: numero(i.comissao) })),
      },
    } as never);
    if (error) { setErr(mensagemRpc(error, "Não foi possível salvar. Tente novamente.")); setBusy(false); return; }
    onClose();
    router.refresh();
  }

  return (
    <Modal title={plano ? "Editar plano" : "Novo plano"} onClose={onClose}>
      <div className="space-y-5">
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <div className="space-y-1.5"><Label htmlFor="pl-nome">Nome</Label><Input id="pl-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Clube do Corte" /></div>
          <div className="space-y-1.5"><Label htmlFor="pl-preco">Por mês (R$)</Label><Input id="pl-preco" inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="100,00" /></div>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Dias em que o plano vale</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DIAS.map((d, n) => {
              const on = dias.includes(n);
              return (
                <button
                  key={d} type="button" aria-pressed={on} onClick={() => setDias(on ? dias.filter((x) => x !== n) : [...dias, n])}
                  className={`h-9 min-w-11 rounded-[var(--radius)] border px-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted"}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">Nos outros dias a cliente pode agendar, pagando o preço normal.</p>
        </fieldset>

        <div className="space-y-3">
          <p className="text-sm font-medium">Serviços incluídos</p>
          {itens.map((i, idx) => (
            <div key={idx} className="rounded-[var(--radius)] border border-border p-3 space-y-3">
              <div className="flex gap-2">
                <Select value={i.service_id} onValueChange={(v) => mudar(idx, { service_id: v })} aria-label={`Serviço ${idx + 1} do plano`} className="flex-1">
                  {services.filter((s) => s.id === i.service_id || livres.includes(s)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
                {itens.length > 1 && (
                  <button
                    type="button" onClick={() => setItens((l) => l.filter((_, x) => x !== idx))} aria-label={`Remover o serviço ${idx + 1}`}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground hover:bg-red-500/10 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <Trash aria-hidden className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>Uso ilimitado</span>
                <Switch checked={i.ilimitado} onChange={(v) => mudar(idx, { ilimitado: v })} label={`Uso ilimitado do serviço ${idx + 1}`} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {!i.ilimitado && (
                  <div className="space-y-1.5"><Label htmlFor={`pl-qtd-${idx}`}>Vezes por mês</Label><Input id={`pl-qtd-${idx}`} type="number" min={1} value={i.total} onChange={(e) => mudar(idx, { total: e.target.value })} /></div>
                )}
                <div className="space-y-1.5"><Label htmlFor={`pl-com-${idx}`}>Comissão por vez (R$)</Label><Input id={`pl-com-${idx}`} inputMode="decimal" value={i.comissao} onChange={(e) => mudar(idx, { comissao: e.target.value })} placeholder="12,50" /></div>
              </div>
            </div>
          ))}
          {livres.length > 0 && (
            <button
              type="button" onClick={() => setItens((l) => [...l, { service_id: livres[0].id, ilimitado: false, total: "1", comissao: "" }])}
              className="flex items-center gap-1 rounded text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Plus aria-hidden className="h-3.5 w-3.5" /> Adicionar serviço
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="pl-canc">Cancelar até (horas antes)</Label><Input id="pl-canc" type="number" min={0} max={168} value={cancelar} onChange={(e) => setCancelar(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="pl-int">Intervalo entre usos (dias)</Label><Input id="pl-int" type="number" min={0} max={31} value={intervalo} onChange={(e) => setIntervalo(e.target.value)} /></div>
        </div>
        <p className="text-xs text-muted-foreground">Falta ou cancelamento depois do prazo conta como uso. Intervalo 0 = sem intervalo.</p>

        {cenarios.length > 0 && (
          <div className="rounded-[var(--radius)] border border-border bg-secondary/40 p-4 text-sm">
            <p className="font-medium">Quanto sobra para o salão por mês</p>
            <ul className="mt-2 space-y-1">
              {cenarios.map((n) => {
                const s = sobraDoPlano(valor, comPrincipal, n);
                return (
                  <li key={n} className="flex justify-between">
                    <span className="text-muted-foreground">{n}× {services.find((x) => x.id === principal.service_id)?.name}</span>
                    <span className={`tabular-nums ${s < 0 ? "text-red-600" : ""}`}>{formatBRL(s)}</span>
                  </li>
                );
              })}
              {itens.length > 1 && pior != null && (
                <li className="flex justify-between border-t border-border pt-1 font-medium"><span>Usando tudo</span><span className={`tabular-nums ${pior < 0 ? "text-red-600" : ""}`}>{formatBRL(pior)}</span></li>
              )}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Antes de produtos e tarifas de cartão.</p>
            {pior != null && pior < 0 && <p className="mt-1 text-xs text-red-600">Se a cliente usar tudo, o salão tem prejuízo. Você pode salvar mesmo assim.</p>}
          </div>
        )}

        {plano && (
          <>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>À venda<span className="block text-xs text-muted-foreground">Desligado, quem já assina continua podendo renovar.</span></span>
              <Switch checked={ativo} onChange={setAtivo} label="Plano à venda" />
            </div>
            <p className="text-xs text-muted-foreground">Mudanças valem para cada assinante só na próxima renovação.</p>
          </>
        )}

        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          <Button onClick={salvar} disabled={busy}>{busy && <CircleNotch className="h-4 w-4 animate-spin" />} Salvar plano</Button>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        </div>
      </div>
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <MotionModal onClose={onClose} lado>
      <Card className="w-full sm:max-w-lg mx-auto max-h-[90vh] overflow-auto p-6 rounded-b-none sm:rounded-[var(--radius)] lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-lg font-bold">{title}</h3>
          <button
            type="button" onClick={onClose} aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        </div>
        {children}
      </Card>
    </MotionModal>
  );
}
