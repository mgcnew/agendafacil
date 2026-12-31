"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import NextImage from "next/image";
import { AnimatePresence } from "framer-motion";
import { BellRinging, CalendarDots, Check, CheckCircle, CircleNotch, DeviceMobile, PersonSimpleWalk, QrCode, Ticket, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { Button, Card, Input, Label } from "@/components/ui";
import { MotionModal } from "@/components/MotionModal";
import { deviceToken } from "@/lib/aparelho";
import { prepararSom, tocarCampainha } from "@/lib/campainha";
import { erroDaFila, horaPrevista, pessoas, textoEspera, type InfoFila, type MinhaSenha } from "@/lib/fila";
import { aceitaAviso, pedirAvisoDaFila } from "@/lib/firebase";
import { createClient } from "@/lib/supabase/client";
import { usePulso } from "@/lib/usePulso";
import { formatDuration, formatServicePrice } from "@/lib/utils";
import { maskBrPhone, toStoredPhone } from "@/lib/whatsapp/phone";

export type ServicoFila = { id: string; name: string; duration_min: number; price: number; price_type: string | null };
export type ProfissionalFila = { id: string; display_name: string };
type Salao = { id: string; slug: string; name: string; logo_url: string | null };

const ATIVA = ["waiting", "called", "serving"];

/**
 * A senha no celular de quem chegou. A prova de que a senha é desta pessoa é a
 * chave do aparelho (lib/aparelho.ts), a mesma de "Meus agendamentos".
 */
export function SenhaApp({ salon, codigo, infoInicial, servicos, equipe, vinculos }: {
  salon: Salao;
  codigo: string | null;
  infoInicial: InfoFila;
  servicos: ServicoFila[];
  equipe: ProfissionalFila[];
  vinculos: { member_id: string; service_id: string }[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [info, setInfo] = useState(infoInicial);
  // undefined = ainda não sabemos se este aparelho tem senha
  const [minha, setMinha] = useState<MinhaSenha | null | undefined>(undefined);
  const [semRede, setSemRede] = useState(false);
  // Senha encerrada que a pessoa já viu: libera o formulário de novo.
  const [vista, setVista] = useState<number | null>(null);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [prof, setProf] = useState<string | null>(null);

  const temSenha = !!minha && minha.number !== vista;

  const ler = usePulso(async () => {
    const chave = deviceToken(salon.slug, false);
    const m = chave ? await supabase.rpc("public_queue_mine", { p_salon: salon.id, p_device: chave }) : null;
    if (m?.error) return setSemRede(true);
    const nova = (m?.data ?? null) as unknown as MinhaSenha | null;
    setMinha(nova);
    if (!nova || !ATIVA.includes(nova.state)) {
      const i = await supabase.rpc("public_queue_info", { p_salon: salon.id, p_code: codigo, p_services: escolhidos, p_member: prof });
      if (i.error) return setSemRede(true);
      setInfo(i.data as unknown as InfoFila);
    }
    setSemRede(false);
  }, 15_000);

  // Mudou o pedido: a previsão é a dele.
  const pedido = `${escolhidos.join()}|${prof ?? ""}`;
  const pedidoLido = useRef(pedido);
  useEffect(() => {
    if (pedidoLido.current === pedido) return;
    pedidoLido.current = pedido;
    void ler();
  }, [pedido, ler]);

  return (
    <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-6">
      <header className="mb-6 flex items-center gap-3">
        {salon.logo_url ? (
          <NextImage src={salon.logo_url} alt="" width={48} height={48} className="h-12 w-12 rounded-full object-cover" />
        ) : (
          <span className="grid h-12 w-12 place-items-center rounded-full bg-secondary text-secondary-foreground"><Ticket className="h-6 w-6" /></span>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold leading-tight">{salon.name}</h1>
          <p className="text-sm text-muted-foreground">Fila de senhas</p>
        </div>
      </header>

      {semRede && (
        <p role="status" className="mb-4 rounded-[var(--radius)] bg-amber-500/15 px-3 py-2 text-sm">
          Sem conexão agora. Seu lugar está guardado; tentamos de novo sozinhos.
        </p>
      )}

      {minha === undefined && !semRede ? (
        <div className="grid place-items-center py-20 text-muted-foreground"><CircleNotch className="h-6 w-6 animate-spin" /></div>
      ) : temSenha ? (
        <TelaDaSenha salon={salon} s={minha} ler={ler} onNova={() => { setVista(minha.number); setEscolhidos([]); setProf(null); }} />
      ) : !info.open ? (
        <Aviso icone={<Ticket className="h-8 w-8" />} titulo={info.enabled ? "A fila está fechada agora" : "Este salão não usa senha"} slug={salon.slug}
          texto={info.enabled ? "Quando o salão abrir a fila, é só escanear o QR de novo." : "Marque um horário pela página do salão."} />
      ) : !info.accepting ? (
        <Aviso icone={<Ticket className="h-8 w-8" />} titulo="Não há mais senhas por hoje" texto="O salão está atendendo quem já está na fila." slug={salon.slug} />
      ) : !info.allowed ? (
        <Aviso icone={<QrCode className="h-8 w-8" />} titulo="Escaneie o QR no salão" slug={salon.slug}
          texto="A senha é para quem já chegou. Aponte a câmera do celular para o QR que está na entrada ou no balcão." />
      ) : (
        <Pegar salon={salon} codigo={codigo} info={info} servicos={servicos} equipe={equipe} vinculos={vinculos}
          escolhidos={escolhidos} setEscolhidos={setEscolhidos} prof={prof} setProf={setProf}
          onPegou={(m) => { setVista(null); setMinha(m); window.scrollTo({ top: 0 }); }} />
      )}
    </main>
  );
}

function Aviso({ icone, titulo, texto, slug }: { icone: React.ReactNode; titulo: string; texto: string; slug: string }) {
  return (
    <Card className="space-y-3 p-8 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary text-secondary-foreground">{icone}</span>
      <h2 className="font-display text-lg font-bold">{titulo}</h2>
      <p className="text-sm text-muted-foreground">{texto}</p>
      <Link href={`/${slug}`} className="inline-flex h-11 items-center gap-2 rounded-[var(--radius)] border border-border px-5 text-sm font-medium transition hover:bg-muted">
        <CalendarDots className="h-4 w-4" /> Agendar um horário
      </Link>
    </Card>
  );
}

function Pegar({ salon, codigo, info, servicos, equipe, vinculos, escolhidos, setEscolhidos, prof, setProf, onPegou }: {
  salon: Salao;
  codigo: string | null;
  info: InfoFila;
  servicos: ServicoFila[];
  equipe: ProfissionalFila[];
  vinculos: { member_id: string; service_id: string }[];
  escolhidos: string[];
  setEscolhidos: (f: (v: string[]) => string[]) => void;
  prof: string | null;
  setProf: (v: string | null) => void;
  onPegou: (m: MinhaSenha) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [nome, setNome] = useState("");
  const [fone, setFone] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Nome e celular de um agendamento anterior neste aparelho. Lido depois de
  // montar: o servidor não conhece o localStorage.
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(`af_client_${salon.slug}`) ?? "{}") as { name?: string; phone?: string };
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v.name) setNome(v.name);
      if (v.phone) setFone(maskBrPhone(v.phone));
    } catch { /* sem dados salvos */ }
  }, [salon.slug]);

  // Só o que alguém da fila de hoje faz.
  const naFila = equipe.filter((p) => info.members?.includes(p.id));
  const faz = (membro: string, servico: string) => {
    const quem = vinculos.filter((v) => v.service_id === servico);
    return quem.length === 0 || quem.some((v) => v.member_id === membro);
  };
  const lista = servicos.filter((s) => naFila.some((p) => faz(p.id, s.id)));
  const podem = naFila.filter((p) => escolhidos.every((s) => faz(p.id, s)));
  const espera = textoEspera(info.est_at, info.now);
  const foneOk = toStoredPhone(fone) !== null;

  function alternar(id: string) {
    setErro(null);
    setEscolhidos((v) => {
      const novo = v.includes(id) ? v.filter((x) => x !== id) : [...v, id];
      if (prof && !novo.every((s) => faz(prof, s))) setProf(null);
      return novo;
    });
  }

  async function pegar() {
    setEnviando(true);
    setErro(null);
    void prepararSom();
    const { data, error } = await supabase.rpc("public_queue_join", {
      p_salon: salon.id, p_code: codigo, p_name: nome.trim(), p_phone: fone, p_services: escolhidos, p_member: prof, p_device: deviceToken(salon.slug, true),
    });
    setEnviando(false);
    if (error) return setErro(erroDaFila(error));
    try {
      const k = `af_client_${salon.slug}`;
      localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? "{}"), name: nome.trim(), phone: fone }));
    } catch { /* ignore */ }
    onPegou(data as unknown as MinhaSenha);
  }

  if (info.full) {
    return <Aviso icone={<UsersThree className="h-8 w-8" />} titulo="A fila está cheia agora" slug={salon.slug}
      texto={`Já são ${pessoas(info.waiting ?? 0)} esperando. Deixe esta página aberta: ela libera sozinha quando abrir lugar.`} />;
  }
  return (
    <div className="space-y-6">
      <Card className="flex items-center gap-4 p-5">
        <span className="font-display text-4xl font-bold tabular-nums text-primary">{info.waiting}</span>
        <div>
          <p className="font-medium">{info.waiting === 1 ? "pessoa esperando" : info.waiting === 0 ? "ninguém esperando" : "pessoas esperando"}</p>
          <p className="text-sm text-muted-foreground">
            {espera ? `${escolhidos.length ? "Sua espera" : "Espera"}: ${espera}` : "O salão ainda não informou a previsão."}
          </p>
        </div>
      </Card>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold">O que você vai fazer?</h2>
        {lista.length === 0 && <p className="text-sm text-muted-foreground">Nenhum profissional está atendendo a fila agora. Fale com o balcão.</p>}
        <ul className="space-y-2">
          {lista.map((s) => {
            const on = escolhidos.includes(s.id);
            return (
              <li key={s.id}>
                <button type="button" onClick={() => alternar(s.id)} aria-pressed={on}
                  className={`flex w-full items-center gap-3 rounded-[var(--radius)] border p-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${on ? "border-primary bg-secondary/40 ring-2 ring-primary/25" : "border-border bg-card"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{s.name}</span>
                    <span className="block text-xs text-muted-foreground">{formatDuration(s.duration_min)} · {formatServicePrice(Number(s.price), s.price_type)}</span>
                  </span>
                  <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
                    {on && <Check className="h-3.5 w-3.5" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {escolhidos.length > 0 && podem.length === 0 && (
        <p role="alert" className="rounded-[var(--radius)] bg-amber-500/15 px-3 py-2 text-sm">Hoje ninguém na fila faz tudo isso junto. Tire um dos serviços ou fale com o balcão.</p>
      )}

      {escolhidos.length > 0 && podem.length > 1 && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold">Com quem?</h2>
          <div className="flex flex-wrap gap-2">
            {[{ id: null, display_name: "Quem chamar primeiro" }, ...podem].map((p) => (
              <button key={p.id ?? "qualquer"} type="button" onClick={() => setProf(p.id)} aria-pressed={prof === p.id}
                className={`min-h-11 rounded-full border px-4 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${prof === p.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                {p.display_name}
              </button>
            ))}
          </div>
          {prof && <p className="text-xs text-muted-foreground">Escolhendo uma pessoa, a espera pode ser maior.</p>}
        </section>
      )}

      {escolhidos.length > 0 && podem.length > 0 && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void pegar(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="snome">Seu nome</Label>
            <Input id="snome" value={nome} maxLength={80} autoComplete="name" onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sfone">Celular (WhatsApp)</Label>
            <Input id="sfone" type="tel" inputMode="numeric" autoComplete="tel" value={fone} placeholder="(11) 99999-9999"
              aria-invalid={fone.length > 0 && !foneOk} onChange={(e) => setFone(maskBrPhone(e.target.value))} />
            {fone.replace(/\D/g, "").length >= 10 && !foneOk && <p className="text-xs text-red-600">Confira o número: precisa ser um celular com DDD.</p>}
          </div>
          {info.too_late && <p role="alert" className="rounded-[var(--radius)] bg-amber-500/15 px-3 py-2 text-sm">Pela previsão, não dá tempo de terminar hoje antes de fechar.</p>}
          {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={enviando || !nome.trim() || !foneOk || info.too_late}>
            {enviando && <CircleNotch className="h-4 w-4 animate-spin" />} Pegar minha senha
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Usamos seu nome e celular para chamar você. <Link href="/privacidade" className="underline">Privacidade</Link>
          </p>
        </form>
      )}
    </div>
  );
}

function TelaDaSenha({ salon, s, ler, onNova }: { salon: Salao; s: MinhaSenha; ler: () => Promise<void>; onNova: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [saindo, setSaindo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Vibra e toca a cada chamada, também na segunda e na terceira.
  const ultima = useRef(s.state === "called" ? s.calls : 0);
  useEffect(() => {
    if (s.state !== "called" || s.calls === ultima.current) return;
    ultima.current = s.calls;
    try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch { /* sem vibração */ }
    tocarCampainha();
  }, [s.state, s.calls]);

  async function mandar(qual: "public_queue_on_my_way" | "public_queue_leave") {
    setOcupado(true);
    setErro(null);
    void prepararSom();
    const { error } = await supabase.rpc(qual, { p_salon: salon.id, p_device: deviceToken(salon.slug, false) ?? "" });
    if (error) setErro(erroDaFila(error));
    await ler();
    setOcupado(false);
    setSaindo(false);
  }

  const chamada = s.state === "called";
  const FIM: Partial<Record<MinhaSenha["state"], [string, string]>> = {
    done: ["Atendimento finalizado", "Obrigado pela visita!"],
    left: ["Você saiu da fila", "Se mudar de ideia, pegue outra senha."],
    no_show: ["Sua senha saiu da fila", "Chamamos duas vezes e você não estava. Pegue outra senha ou fale com o balcão."],
    removed: ["Esta senha foi encerrada", "Se ainda quiser ser atendido, fale com o balcão."],
  };
  const fim = FIM[s.state];

  if (fim) {
    return (
      <Card className="space-y-3 p-8 text-center">
        <CheckCircle className="mx-auto h-12 w-12 text-primary" />
        <h2 className="font-display text-xl font-bold">{fim[0]}</h2>
        <p className="text-sm text-muted-foreground">Senha {s.number} · {fim[1]}</p>
        <Button variant="outline" className="mx-auto" onClick={onNova}>Pegar outra senha</Button>
      </Card>
    );
  }
  if (s.state === "serving") {
    return (
      <Card className="space-y-2 p-8 text-center">
        <CheckCircle className="mx-auto h-12 w-12 text-primary" />
        <h2 className="font-display text-xl font-bold">Você está em atendimento</h2>
        <p className="text-sm text-muted-foreground">Senha {s.number} · {s.services}{s.member && ` com ${s.member}`}</p>
      </Card>
    );
  }

  const espera = textoEspera(s.est_at, s.now);
  const hora = horaPrevista(s.est_at);
  return (
    <div className="space-y-4">
      {chamada ? (
        <section role="alert" className="grid min-h-[60dvh] place-content-center gap-3 rounded-[var(--radius)] bg-primary p-8 text-center text-primary-foreground">
          <BellRinging weight="fill" className="mx-auto h-14 w-14 motion-safe:animate-bounce" />
          <h2 className="font-display text-4xl font-bold">É a sua vez!</h2>
          <p className="font-display text-7xl font-bold tabular-nums">{s.number}</p>
          <p className="text-lg">Procure {s.member || "a equipe"}.</p>
          <p className="text-sm opacity-90">Seu lugar fica guardado por {s.tolerance} minutos.</p>
        </section>
      ) : (
        <Card className="space-y-4 p-6 text-center">
          <div>
            <p className="text-sm text-muted-foreground">Sua senha</p>
            <p className="font-display text-7xl font-bold leading-none tabular-nums text-primary">{s.number}</p>
          </div>
          <div aria-live="polite">
            <p className="text-lg font-semibold">
              {s.ahead === 0 ? "Você é o próximo" : s.ahead === 1 ? "Falta 1 pessoa na sua frente" : `Faltam ${s.ahead} pessoas na sua frente`}
            </p>
            <p className="text-sm text-muted-foreground">
              {espera ? `Espera ${espera}${hora ? `, por volta de ${hora}` : ""}` : "Sem previsão agora: o profissional está em pausa."}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">Clientes com horário marcado podem ser atendidos antes.</p>
          </div>
          <p className="border-t border-border pt-3 text-sm text-muted-foreground">{s.services}{s.member && ` com ${s.member}`}</p>
        </Card>
      )}

      {!chamada && s.skips > 0 && (
        <p role="alert" className="rounded-[var(--radius)] bg-amber-500/15 px-3 py-2 text-sm">
          Chamamos e você não estava. Sua senha voltou algumas posições. Se não aparecer na próxima, ela sai da fila.
        </p>
      )}

      {s.on_my_way ? (
        <p className="flex items-center justify-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-primary" /> O salão sabe que você está a caminho</p>
      ) : (
        <Button size="lg" variant={chamada ? "primary" : "outline"} className="w-full" disabled={ocupado} onClick={() => mandar("public_queue_on_my_way")}>
          <PersonSimpleWalk className="h-5 w-5" /> Estou a caminho
        </Button>
      )}

      {!chamada && <Avisos salon={salon} s={s} ler={ler} />}
      {erro && <p role="alert" className="text-center text-sm text-red-600">{erro}</p>}

      <button type="button" onClick={() => setSaindo(true)} className="mx-auto block min-h-11 px-4 text-sm text-muted-foreground underline underline-offset-2">
        Desistir da fila
      </button>

      <AnimatePresence>
        {saindo && (
          <MotionModal onClose={ocupado ? undefined : () => setSaindo(false)}>
            <Card className="mx-auto w-full space-y-4 rounded-b-none p-6 sm:max-w-sm sm:rounded-[var(--radius)]">
              <h3 className="font-display text-lg font-bold">Desistir da fila?</h3>
              <p className="text-sm text-muted-foreground">Você perde o lugar. Para voltar, precisa pegar outra senha e ir para o fim.</p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" disabled={ocupado} onClick={() => setSaindo(false)}>Continuar na fila</Button>
                <Button className="flex-1" disabled={ocupado} onClick={() => mandar("public_queue_leave")}>Desistir</Button>
              </div>
            </Card>
          </MotionModal>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Notificação onde o aparelho permite. No Safari do iPhone não dá, e instalar na
 * tela de início abriria o app sem esta senha (guarda os dados à parte): lá, o
 * que funciona é manter a tela acesa.
 */
function Avisos({ salon, s, ler }: { salon: Salao; s: MinhaSenha; ler: () => Promise<void> }) {
  const [aceita, setAceita] = useState<boolean | null>(null);
  const [estado, setEstado] = useState<"" | "pedindo" | "negado" | "falhou">("");
  const [acesa, setAcesa] = useState(false);
  const trava = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    let vivo = true;
    aceitaAviso().catch(() => false).then((v) => { if (vivo) setAceita(v && Notification.permission !== "denied"); });
    return () => { vivo = false; void trava.current?.release().catch(() => {}); };
  }, []);

  // O sistema solta a trava quando a pessoa troca de aba: pega de novo na volta.
  useEffect(() => {
    if (!acesa) return;
    const voltou = () => {
      if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((t) => { trava.current = t; }).catch(() => setAcesa(false));
    };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, [acesa]);

  async function avisar() {
    setEstado("pedindo");
    void prepararSom();
    try {
      const r = await pedirAvisoDaFila(salon.id, deviceToken(salon.slug, false) ?? "");
      if (r === "granted") { setEstado(""); return void ler(); }
      setEstado("negado");
      setAceita(false);
    } catch {
      setEstado("falhou");
    }
  }
  async function manterAcesa() {
    void prepararSom();
    try {
      trava.current = await navigator.wakeLock.request("screen");
      setAcesa(true);
    } catch {
      setEstado("falhou");
    }
  }

  if (aceita === null) return null;
  if (s.push) {
    return (
      <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        <BellRinging className="h-4 w-4 shrink-0 text-primary" />
        Avisamos no celular quando {s.notify_ahead === 1 ? "faltar 1 pessoa" : `faltarem ${s.notify_ahead} pessoas`} e na sua vez.
      </p>
    );
  }
  if (aceita) {
    return (
      <Card className="space-y-3 p-4 text-center">
        <p className="text-sm">Pode dar uma volta: avisamos no celular quando sua vez estiver chegando.</p>
        <Button className="w-full" disabled={estado === "pedindo"} onClick={avisar}>
          {estado === "pedindo" ? <CircleNotch className="h-4 w-4 animate-spin" /> : <BellRinging className="h-4 w-4" />} Avisar quando chegar minha vez
        </Button>
        {estado === "falhou" && <p role="alert" className="text-sm text-red-600">Não conseguimos ligar o aviso. Tente de novo ou deixe esta página aberta.</p>}
      </Card>
    );
  }
  return (
    <Card className="space-y-3 p-4 text-center">
      <p className="text-sm">
        {estado === "negado" ? "As notificações estão bloqueadas." : "Este navegador não recebe notificação."} Deixe esta página aberta: ela avisa na sua vez.
      </p>
      {acesa ? (
        <p className="flex items-center justify-center gap-2 text-sm font-medium"><DeviceMobile className="h-4 w-4 text-primary" /> A tela vai ficar acesa</p>
      ) : estado !== "falhou" && "wakeLock" in navigator ? (
        <Button variant="outline" className="w-full" onClick={manterAcesa}><DeviceMobile className="h-4 w-4" /> Manter a tela acesa</Button>
      ) : null}
    </Card>
  );
}
