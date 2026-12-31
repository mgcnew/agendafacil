"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  ArrowClockwise, BellRinging, ChatCircle, CircleNotch, MonitorPlay, PersonSimpleWalk, Play, Plus, Printer, Scissors, SkipForward, Ticket, Trash, Warning, X,
} from "@phosphor-icons/react/dist/ssr";
import { Badge, Button, Card, Input, Label, Select } from "@/components/ui";
import { LinkPainel as Link } from "@/components/LinkPainel";
import { MotionModal } from "@/components/MotionModal";
import { Switch } from "@/components/Switch";
import { createClient } from "@/lib/supabase/client";
import { usePulso } from "@/lib/usePulso";
import { cn, formatDuration, formatTime, waLink } from "@/lib/utils";
import { maskBrPhone, toStoredPhone } from "@/lib/whatsapp/phone";
import {
  desistenciasNovas, erroDaFila, esqueceuDeFinalizar, horaMarcada, mensagemVez, minutosAte, pessoas, textoEspera, type Chamada, type MembroFila, type QuadroFila, type SenhaFila,
} from "@/lib/fila";
import { FinalizeModal } from "../TodayAgenda";

type Servico = { id: string; name: string; duration_min: number };
type Cobranca = { id: string; client: string; time: string; price: number };
const CARTAO = "mx-auto w-full space-y-4 rounded-b-none p-6 sm:max-w-md sm:rounded-[var(--radius)]";
const ATALHO = "inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-border px-3 text-sm font-medium transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]";
const VISTAS = "fila-desistencias-vistas";
const primeiro = (s: string) => s.trim().split(" ")[0];

/** O balcão da fila. Quem gerencia mexe em tudo; profissional, só no próprio cartão. */
export function FilaManager({ salonId, slug, salonName, eu, gerencia, inicial, servicos }: {
  salonId: string; slug: string; salonName: string; eu: string; gerencia: boolean; inicial: QuadroFila; servicos: Servico[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [q, setQ] = useState(inicial);
  const [semRede, setSemRede] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [novaSenha, setNovaSenha] = useState(false);
  const [fechando, setFechando] = useState(false);
  const [cobrando, setCobrando] = useState<Cobranca | null>(null);
  const [naoCabe, setNaoCabe] = useState<{ membro: MembroFila; c: Chamada } | null>(null);
  const [comecando, setComecando] = useState<SenhaFila | null>(null);
  const [escolhendo, setEscolhendo] = useState<SenhaFila | null>(null);

  // Avisos de desistência já fechados neste aparelho: recarregar a página não os traz de volta.
  const [vistas, setVistas] = useState<string[] | null>(null);
  useEffect(() => {
    let guardadas: string[] = [];
    try { guardadas = JSON.parse(localStorage.getItem(VISTAS) ?? "[]"); } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o servidor não tem localStorage
    setVistas(Array.isArray(guardadas) ? guardadas : []);
  }, []);
  function fecharDesistencias(ids: string[]) {
    const novas = [...(vistas ?? []), ...ids].slice(-200);
    setVistas(novas);
    try { localStorage.setItem(VISTAS, JSON.stringify(novas)); } catch {}
  }

  const ler = usePulso(async () => {
    const { data, error } = await supabase.rpc("queue_board", { p_salon: salonId });
    setSemRede(!!error);
    if (data) setQ(data as unknown as QuadroFila);
  }, 5_000);

  /** Faz, relê e mostra o erro em português. Devolve null se falhou. */
  async function fazer<T>(acao: () => PromiseLike<{ data: T; error: { message: string } | null }>): Promise<{ data: T } | null> {
    setOcupado(true);
    setErro(null);
    try {
      const { data, error } = await acao();
      if (error) { setErro(erroDaFila(error)); return null; }
      return { data };
    } finally {
      await ler();
      setOcupado(false);
    }
  }

  async function chamar(membro: MembroFila, senha: string | null = null, forcar = false) {
    const r = await fazer(() => supabase.rpc("queue_call_next", { p_salon: salonId, p_member: membro.id, p_ticket: senha, p_force: forcar }));
    const c = (r?.data ?? null) as unknown as Chamada | null;
    setNaoCabe(c && !c.called ? { membro, c } : null);
  }
  async function comecar(t: SenhaFila, cliente: string | null) {
    if (await fazer(() => supabase.rpc("queue_start", { p_ticket: t.id, p_client: cliente, p_new_client: !cliente }))) setComecando(null);
  }
  async function pular(t: SenhaFila) {
    if (t.skips > 0 && !window.confirm(`É a segunda vez que ${primeiro(t.name)} não aparece. Tirar a senha ${t.number} da fila?`)) return;
    await fazer(() => supabase.rpc("queue_skip", { p_ticket: t.id }));
  }
  async function remover(t: SenhaFila) {
    if (window.confirm(`Tirar ${t.name} (senha ${t.number}) da fila?`)) await fazer(() => supabase.rpc("queue_remove", { p_ticket: t.id }));
  }

  const esperando = q.tickets.filter((t) => t.state === "waiting");
  const sairam = q.left ?? [];
  const avisar = q.open && vistas ? desistenciasNovas(q, vistas) : [];
  const naFila = q.members.filter((m) => m.joined);
  const fora = q.members.filter((m) => !m.joined);
  const mexe = (m: MembroFila) => gerencia || m.id === eu;
  const nomeDe = (id: string | null) => q.members.find((m) => m.id === id)?.name ?? "";
  // Quem pode chamar uma senha fora de ordem: atendendo a fila e sem outra chamada.
  const podemChamar = naFila.filter((m) => mexe(m) && !m.called);

  return (
    <div className="isolate space-y-6 zl-fade">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Fila</h1>
          <p className="text-sm text-muted-foreground">
            {!q.open ? "Fechada" : `${pessoas(esperando.length)} esperando · ${q.done} ${q.done === 1 ? "atendimento feito" : "atendimentos feitos"}${q.accepting ? "" : " · não dá mais senhas"}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gerencia && <Link href={`/painel/${slug}/fila/cartaz`} className={ATALHO}><Printer className="h-4 w-4" /> Cartaz</Link>}
          <a href={`/tv/${slug}`} target="_blank" rel="noopener noreferrer" className={ATALHO}><MonitorPlay className="h-4 w-4" /> Telão</a>
          {gerencia && q.open && <Button size="sm" variant="outline" onClick={() => setFechando(true)}>Fechar fila</Button>}
          {gerencia && q.open && <Button size="sm" onClick={() => setNovaSenha(true)}><Plus className="h-4 w-4" /> Nova senha</Button>}
        </div>
      </div>

      {semRede && <p role="status" className="rounded-[var(--radius)] bg-amber-500/15 px-3 py-2 text-sm">Sem conexão. A lista abaixo pode estar atrasada.</p>}
      {erro && (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-[var(--radius)] border border-red-300/60 bg-red-500/10 px-3 py-2.5 text-sm text-red-700">
          {erro}
          <button type="button" aria-label="Fechar aviso" onClick={() => setErro(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div role="status" className="space-y-2 empty:hidden">
        {avisar.map((d) => (
          <div key={d.id} className="flex items-start justify-between gap-3 rounded-[var(--radius)] border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 text-sm">
            <p>
              <strong className="font-semibold">{d.name} desistiu</strong> (senha {d.number}), às {formatTime(d.left_at)}.
              {d.called_member_id && ` A senha já tinha sido chamada para ${primeiro(nomeDe(d.called_member_id)) || "a equipe"}: pode chamar a próxima.`}
            </p>
            <button type="button" aria-label={`Fechar aviso de ${d.name}`} onClick={() => fecharDesistencias([d.id])}
              className="-m-1.5 shrink-0 rounded-[var(--radius)] p-2.5 hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {!q.open ? (
        gerencia ? (
          <Abrir membros={q.members} ocupado={ocupado} onAbrir={(ids) => void fazer(() => supabase.rpc("queue_open", { p_salon: salonId, p_members: ids }))} />
        ) : (
          <Card className="p-8 text-center text-sm text-muted-foreground">A fila ainda não foi aberta hoje.</Card>
        )
      ) : (
        <>
          <section aria-label="Profissionais" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {naFila.map((m) => (
              <Profissional key={m.id} m={m} q={q} mexe={mexe(m)} ocupado={ocupado} salonName={salonName}
                senha={q.tickets.find((t) => t.id === m.called?.id) ?? null}
                onLigar={(on) => void fazer(() => supabase.rpc("queue_member_set", { p_salon: salonId, p_member: m.id, p_on: on }))}
                onChamar={() => void chamar(m)}
                onRechamar={(t) => void fazer(() => supabase.rpc("queue_recall", { p_ticket: t.id }))}
                onComecar={(t) => (t.client ? setComecando(t) : void comecar(t, null))}
                onPular={(t) => void pular(t)}
                onFinalizar={setCobrando} />
            ))}
          </section>
          {fora.some(mexe) && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Colocar na fila:</span>
              {fora.filter(mexe).map((m) => (
                <button key={m.id} type="button" disabled={ocupado} className={ATALHO}
                  onClick={() => void fazer(() => supabase.rpc("queue_member_set", { p_salon: salonId, p_member: m.id, p_on: true }))}>
                  <Plus className="h-3.5 w-3.5" /> {m.name}
                </button>
              ))}
            </div>
          )}

          <section aria-labelledby="esperando" className="space-y-2">
            <h2 id="esperando" className="font-display text-lg font-semibold">Esperando</h2>
            {esperando.length === 0 && <Card className="p-6 text-center text-sm text-muted-foreground">Ninguém esperando agora.</Card>}
            <ol className="space-y-2">
              {esperando.map((t) => {
                const espera = textoEspera(t.est_at, q.now);
                const zap = t.phone ? waLink(t.phone, mensagemVez(t.name, t.number, salonName)) : null;
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius)] border border-border bg-card p-4">
                    <span className="w-10 shrink-0 text-center font-display text-2xl font-bold tabular-nums text-primary">{t.number}</span>
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-medium">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.services}{t.member_id && ` · só com ${primeiro(nomeDe(t.member_id))}`} · chegou às {formatTime(t.created_at)}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                        {t.on_my_way && <Badge><PersonSimpleWalk className="h-3 w-3" /> A caminho</Badge>}
                        {t.skips > 0 && <Badge className="bg-amber-500/15 text-amber-800">Não apareceu 1 vez</Badge>}
                        {t.booked_at && <Badge className="bg-amber-500/15 text-amber-800">Tem horário hoje às {formatTime(t.booked_at)}</Badge>}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">{espera ?? "sem previsão"}</span>
                    <div className="flex gap-1.5">
                      {podemChamar.length > 0 && (
                        <button type="button" disabled={ocupado} className={ATALHO} aria-label={`Chamar ${t.name} agora`}
                          onClick={() => (podemChamar.length === 1 ? void chamar(podemChamar[0], t.id) : setEscolhendo(t))}>
                          <BellRinging className="h-4 w-4" /> Chamar
                        </button>
                      )}
                      {zap && <a href={zap} target="_blank" rel="noopener noreferrer" className={ATALHO} aria-label={`WhatsApp de ${t.name}`}><ChatCircle className="h-4 w-4" /></a>}
                      {gerencia && <button type="button" disabled={ocupado} className={ATALHO} aria-label={`Tirar ${t.name} da fila`} onClick={() => void remover(t)}><Trash className="h-4 w-4" /></button>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {sairam.length > 0 && (
            <section aria-labelledby="desistiram" className="space-y-2">
              <h2 id="desistiram" className="font-display text-lg font-semibold">Desistiram hoje ({sairam.length})</h2>
              <ul className="divide-y divide-border rounded-[var(--radius)] border border-border bg-card text-sm">
                {sairam.map((d) => (
                  <li key={d.id} className="flex items-center gap-4 px-4 py-2.5 text-muted-foreground">
                    <span className="w-10 shrink-0 text-center font-display font-bold tabular-nums">{d.number}</span>
                    <span className="min-w-0 flex-1"><span className="font-medium text-foreground">{d.name}</span> · {d.services}</span>
                    <span className="shrink-0 text-xs">às {formatTime(d.left_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <AnimatePresence>
        {novaSenha && (
          <NovaSenha key="nova" servicos={servicos} membros={naFila.filter((m) => m.on)} onClose={() => setNovaSenha(false)}
            onCriar={async (v) => {
              const { data, error } = await supabase.rpc("queue_add", { p_salon: salonId, p_name: v.nome, p_phone: v.fone || null, p_services: v.servicos, p_member: v.membro });
              if (error) return { erro: erroDaFila(error) };
              void ler();
              return { numero: data as number };
            }} />
        )}
        {fechando && (
          <MotionModal key="fechar" onClose={ocupado ? undefined : () => setFechando(false)}>
            <Card className={CARTAO}>
              <h3 className="font-display text-lg font-bold">Fechar a fila</h3>
              {q.tickets.length > 0 ? (
                <>
                  <p className="text-sm text-muted-foreground">Ainda há {pessoas(q.tickets.length)} na fila.</p>
                  {q.accepting && (
                    <Button className="w-full" disabled={ocupado} onClick={async () => { if (await fazer(() => supabase.rpc("queue_close", { p_salon: salonId }))) setFechando(false); }}>
                      Só parar de dar senha
                    </Button>
                  )}
                  <Button variant="outline" className="w-full" disabled={ocupado}
                    onClick={async () => { if (await fazer(() => supabase.rpc("queue_close", { p_salon: salonId, p_dismiss: true }))) setFechando(false); }}>
                    Encerrar e dispensar quem espera
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Ninguém mais pega senha hoje, e o link volta a marcar para hoje.</p>
                  <Button className="w-full" disabled={ocupado} onClick={async () => { if (await fazer(() => supabase.rpc("queue_close", { p_salon: salonId }))) setFechando(false); }}>Fechar a fila</Button>
                </>
              )}
              {!q.accepting && (
                <Button variant="outline" className="w-full" disabled={ocupado}
                  onClick={async () => { if (await fazer(() => supabase.rpc("queue_open", { p_salon: salonId, p_members: naFila.filter((m) => m.on).map((m) => m.id) }))) setFechando(false); }}>
                  Voltar a dar senhas
                </Button>
              )}
              <Button variant="ghost" className="w-full" disabled={ocupado} onClick={() => setFechando(false)}>Cancelar</Button>
            </Card>
          </MotionModal>
        )}
        {naoCabe && (
          <MotionModal key="nao-cabe" onClose={ocupado ? undefined : () => setNaoCabe(null)}>
            <Card className={CARTAO}>
              <h3 className="flex items-center gap-2 font-display text-lg font-bold"><Warning className="h-5 w-5 text-amber-600" /> Não cabe antes do próximo horário</h3>
              <p className="text-sm">
                A senha {naoCabe.c.number}, de {primeiro(naoCabe.c.name)}, leva {formatDuration(naoCabe.c.minutes ?? 0)}.{" "}
                {primeiro(naoCabe.membro.name)} tem {naoCabe.c.next_client ? `horário com ${naoCabe.c.next_client}` : "a agenda bloqueada"} às {formatTime(naoCabe.c.next_at ?? q.now)}.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" disabled={ocupado} onClick={() => setNaoCabe(null)}>Não chamar</Button>
                <Button className="flex-1" disabled={ocupado} onClick={() => void chamar(naoCabe.membro, naoCabe.c.ticket_id, true)}>Chamar assim mesmo</Button>
              </div>
            </Card>
          </MotionModal>
        )}
        {escolhendo && (
          <MotionModal key="escolher" onClose={() => setEscolhendo(null)}>
            <Card className={CARTAO}>
              <h3 className="font-display text-lg font-bold">Quem vai atender {primeiro(escolhendo.name)}?</h3>
              <p className="text-sm text-muted-foreground">A senha {escolhendo.number} passa na frente das outras.</p>
              {podemChamar.map((m) => (
                <Button key={m.id} variant="outline" className="w-full" disabled={ocupado} onClick={() => { const t = escolhendo; setEscolhendo(null); void chamar(m, t.id); }}>{m.name}</Button>
              ))}
            </Card>
          </MotionModal>
        )}
        {comecando?.client && (
          <MotionModal key="comecar" onClose={ocupado ? undefined : () => setComecando(null)}>
            <Card className={CARTAO}>
              <h3 className="font-display text-lg font-bold">É a mesma pessoa?</h3>
              <p className="text-sm">
                O celular da senha {comecando.number} (<b>{comecando.name}</b>) já está no cadastro de <b>{comecando.client.name}</b>. Confirme antes de começar, para o atendimento entrar no histórico certo.
              </p>
              <Button className="w-full" disabled={ocupado} onClick={() => void comecar(comecando, comecando.client!.id)}>Sim, é {primeiro(comecando.client.name)}</Button>
              <Button variant="outline" className="w-full" disabled={ocupado} onClick={() => void comecar(comecando, null)}>Não, criar outro cadastro</Button>
            </Card>
          </MotionModal>
        )}
        {cobrando && <FinalizeModal key="cobrar" item={cobrando} onClose={() => { setCobrando(null); void ler(); }} onDone={() => { setCobrando(null); void ler(); }} />}
      </AnimatePresence>
    </div>
  );
}

function Profissional({ m, q, senha, mexe, ocupado, salonName, onLigar, onChamar, onRechamar, onComecar, onPular, onFinalizar }: {
  m: MembroFila; q: QuadroFila; senha: SenhaFila | null; mexe: boolean; ocupado: boolean; salonName: string;
  onLigar: (on: boolean) => void; onChamar: () => void; onRechamar: (t: SenhaFila) => void; onComecar: (t: SenhaFila) => void;
  onPular: (t: SenhaFila) => void; onFinalizar: (c: Cobranca) => void;
}) {
  const s = m.serving;
  const temFila = q.tickets.some((t) => t.state === "waiting" && (!t.member_id || t.member_id === m.id));
  const falta = m.called ? Math.max(1, q.tolerance - minutosAte(q.now, m.called.called_at)) : 0;
  const zap = senha?.phone ? waLink(senha.phone, mensagemVez(senha.name, senha.number, salonName)) : null;
  return (
    <Card className={cn("flex flex-col gap-3 p-4", senha && "border-primary ring-2 ring-primary/25", !m.on && !senha && !s && "opacity-70")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="truncate font-semibold">{m.name}</h3>
        {mexe && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {m.on ? "Na fila" : "Em pausa"}
            <Switch checked={m.on} disabled={ocupado} onChange={onLigar} label={`${m.name} atendendo a fila`} />
          </span>
        )}
      </div>

      {s && (
        <div className="rounded-[var(--radius)] bg-muted px-3 py-2 text-sm">
          <p><span className="text-muted-foreground">Atendendo </span><b>{s.client}</b>{s.number && ` · senha ${s.number}`}</p>
          <p className="text-xs text-muted-foreground">{s.services || "Atendimento"} · desde {formatTime(s.since)}, previsto até {formatTime(s.until)}</p>
          {esqueceuDeFinalizar(s.until, q.now) && (
            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700"><Warning className="h-3.5 w-3.5" /> Passou mais de 1 hora. Falta finalizar?</p>
          )}
        </div>
      )}

      {senha && (
        <div className="space-y-2">
          <p className="flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-primary">{senha.number}</span>
            <span className="min-w-0 truncate font-medium">{senha.name}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {senha.services} · chamada às {formatTime(m.called!.called_at)}{m.called!.calls > 1 && ` · ${m.called!.calls} vezes`}{senha.on_my_way && " · avisou que está a caminho"}
          </p>
          {mexe && (
            <>
              <Button className="w-full" disabled={ocupado} onClick={() => onComecar(senha)}><Play className="h-4 w-4" weight="fill" /> Começar</Button>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled={ocupado} className={ATALHO} onClick={() => onRechamar(senha)}><ArrowClockwise className="h-4 w-4" /> Chamar de novo</button>
                {zap && <a href={zap} target="_blank" rel="noopener noreferrer" className={ATALHO} aria-label={`WhatsApp de ${senha.name}`}><ChatCircle className="h-4 w-4" /></a>}
                <button type="button" disabled={ocupado || !m.called!.can_skip} className={cn(ATALHO, "disabled:opacity-50")} onClick={() => onPular(senha)}>
                  <SkipForward className="h-4 w-4" /> {m.called!.can_skip ? "Não apareceu" : `Não apareceu (em ${falta} min)`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {!senha && !s && <p className="text-sm text-muted-foreground">{m.on ? "Livre" : "Não está sendo contado na previsão."}</p>}

      {mexe && !senha && (
        <div className="mt-auto flex gap-2">
          {s && s.price != null && (
            <Button className="flex-1" disabled={ocupado} onClick={() => onFinalizar({ id: s.id, client: s.client, time: formatTime(s.since), price: Number(s.price) })}>
              <Scissors className="h-4 w-4" /> Finalizar
            </Button>
          )}
          <Button className="flex-1" variant={s ? "outline" : "primary"} disabled={ocupado || !temFila} onClick={onChamar} aria-label={`Chamar o próximo para ${m.name}`}><BellRinging className="h-4 w-4" /> {s ? "Próximo" : "Chamar próximo"}</Button>
        </div>
      )}
      {m.next && <p className="text-xs text-muted-foreground">Próximo horário marcado: {horaMarcada(m.next.at, q.now)}, {m.next.client}</p>}
    </Card>
  );
}

function Abrir({ membros, ocupado, onAbrir }: { membros: MembroFila[]; ocupado: boolean; onAbrir: (ids: string[]) => void }) {
  const [ids, setIds] = useState(() => (membros.some((m) => m.serves) ? membros.filter((m) => m.serves) : membros).map((m) => m.id));
  return (
    <Card className="max-w-xl space-y-4 p-6">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Ticket className="h-5 w-5 text-primary" /> Abrir a fila de hoje</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Quem chegar escaneia o QR e pega a senha. Enquanto a fila estiver aberta, o link de agendamento não marca para hoje; os outros dias seguem normais.
        </p>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Quem vai atender a fila</legend>
        {membros.map((m) => (
          <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius)] border border-border px-3 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={ids.includes(m.id)}
              onChange={(e) => setIds((v) => (e.target.checked ? [...v, m.id] : v.filter((x) => x !== m.id)))} />
            {m.name}
          </label>
        ))}
      </fieldset>
      <Button className="w-full" disabled={ocupado || ids.length === 0} onClick={() => onAbrir(ids)}>
        {ocupado && <CircleNotch className="h-4 w-4 animate-spin" />} Abrir a fila
      </Button>
    </Card>
  );
}

/** Para quem chegou sem celular ou não quer escanear. */
function NovaSenha({ servicos, membros, onClose, onCriar }: {
  servicos: Servico[]; membros: MembroFila[]; onClose: () => void;
  onCriar: (v: { nome: string; fone: string; servicos: string[]; membro: string | null }) => Promise<{ numero?: number; erro?: string }>;
}) {
  const [nome, setNome] = useState("");
  const [fone, setFone] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [membro, setMembro] = useState("");
  const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [numero, setNumero] = useState<number | null>(null);
  const foneOk = !fone || toStoredPhone(fone) !== null;
  const achados = servicos.filter((s) => ids.includes(s.id) || s.name.toLowerCase().includes(busca.trim().toLowerCase()));

  if (numero !== null) {
    return (
      <MotionModal onClose={onClose}>
        <Card className={cn(CARTAO, "text-center")}>
          <h3 className="text-sm text-muted-foreground">Senha de {primeiro(nome)}</h3>
          <p className="font-display text-7xl font-bold tabular-nums text-primary">{numero}</p>
          <Button className="w-full" onClick={onClose}>Pronto</Button>
        </Card>
      </MotionModal>
    );
  }
  return (
    <MotionModal onClose={enviando ? undefined : onClose} lado>
      <Card className={cn(CARTAO, "max-h-[90vh] overflow-auto lg:h-full lg:max-h-none lg:max-w-none lg:rounded-none lg:border-0 lg:shadow-none")}>
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">Nova senha</h3>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={enviando}>Fechar</Button>
        </div>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          setEnviando(true); setErro(null);
          const r = await onCriar({ nome: nome.trim(), fone, servicos: ids, membro: membro || null });
          setEnviando(false);
          if (r.erro) setErro(r.erro); else setNumero(r.numero ?? 0);
        }}>
          <div className="space-y-1.5">
            <Label htmlFor="fnome">Nome</Label>
            <Input id="fnome" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ffone">Celular (opcional)</Label>
            <Input id="ffone" type="tel" inputMode="numeric" value={fone} onChange={(e) => setFone(maskBrPhone(e.target.value))} aria-invalid={!foneOk} placeholder="(11) 99999-9999" />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Serviços</legend>
            {servicos.length > 8 && <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar serviço" aria-label="Buscar serviço" />}
            <div className="max-h-56 space-y-1 overflow-auto">
              {achados.map((s) => (
                <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius)] border border-border px-3 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={ids.includes(s.id)}
                    onChange={(e) => setIds((v) => (e.target.checked ? [...v, s.id] : v.filter((x) => x !== s.id)))} />
                  <span className="flex-1">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{formatDuration(s.duration_min)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="fprof">Profissional</Label>
            <Select id="fprof" value={membro} onValueChange={setMembro}>
              <option value="">Quem chamar primeiro</option>
              {membros.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          </div>
          {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
          <Button type="submit" className="w-full" disabled={enviando || !nome.trim() || !foneOk || ids.length === 0}>
            {enviando && <CircleNotch className="h-4 w-4 animate-spin" />} Dar a senha
          </Button>
        </form>
      </Card>
    </MotionModal>
  );
}
