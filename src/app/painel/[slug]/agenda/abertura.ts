import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { buscarTodos, caiu } from "@/lib/supabase/consulta";
import type { Appt, Block, WaitlistEntry } from "./AgendaManager";
import { avisoCobertura, seloCobertura, selosDoPeriodo } from "@/lib/clube";
import { parse } from "./shared";

/**
 * O que a agenda precisa para abrir já com os horários. As mesmas buscas rodam no
 * servidor (junto com a página) e no navegador (atualização). Nada aqui formata
 * hora: isso depende do fuso de quem vê, e o servidor está em outro.
 */
type Banco = SupabaseClient<Database>;

/** `null` quando a conexão caiu: quem chama não pode confundir com "nenhum". */
export async function buscarHorarios(supabase: Banco, salonId: string, ini: string, fim: string) {
  const [resAppts, resBlocks, selos] = await Promise.all([
    buscarTodos((de, ate) =>
      supabase
        .from("appointments")
        .select("id, starts_at, ends_at, status, total_price, payment_method, member_id, client_id, notes, inspiration_gallery_ids, service_mode, travel_km, travel_fee, travel_minutes, home_address, home_quote_at, clients(full_name, phone, alert_summary, photo_url), salon_members(display_name), appointment_services(service_id), appointment_deposits(status, amount)")
        .eq("salon_id", salonId)
        .gte("starts_at", ini)
        .lte("starts_at", fim)
        .order("starts_at")
        .order("id")
        .range(de, ate),
    ),
    supabase
      .from("schedule_blocks")
      .select("id, member_id, starts_at, ends_at, reason")
      .eq("salon_id", salonId)
      .lte("starts_at", fim)
      .gte("ends_at", ini),
    selosDoPeriodo(supabase, salonId, ini, fim),
  ]);
  if (caiu(resAppts) || caiu(resBlocks)) return null;
  const appts = ((resAppts.data ?? []) as unknown as Appt[]).map((a) => {
    const c = selos.get(a.id);
    return c ? { ...a, selo: seloCobertura(c), avisoPlano: avisoCobertura(c) } : a;
  });
  return { appts, blocks: (resBlocks.data ?? []) as Block[] };
}

/** Lista de espera de `hoje` em diante, não só do dia aberto: senão quem pediu vaga para amanhã sumia. */
export async function buscarEspera(supabase: Banco, salonId: string, hoje: string) {
  const { data, error } = await supabase
    .from("appointment_waitlist")
    .select("id, client_id, member_id, service_ids, preferred_date, notes, clients(full_name, phone)")
    .eq("salon_id", salonId)
    .gte("preferred_date", hoje)
    .eq("status", "waiting")
    .order("preferred_date")
    .order("created_at");
  return error ? null : ((data ?? []) as unknown as WaitlistEntry[]);
}

type ComCliente = { id: string; starts_at: string; clients: { full_name: string; phone?: string | null } | null };
export type BaseSinais = {
  hoje: (ComCliente & { status: string })[];
  receita: { hour_bucket: number; avg_ticket: number; sample_count: number }[];
  domicilio: ComCliente[];
  orcamentos: ComCliente[];
  /** Horários livres de cada profissional. */
  livres: string[][];
};

/** Matéria-prima do aviso "De olho na agenda". */
export async function buscarBaseSinais(
  supabase: Banco, salonId: string, proIds: string[], hoje: string, ini: string, fim: string,
): Promise<BaseSinais | null> {
  const weekday = parse(hoje).getDay(); // 0=domingo..6=sábado, mesma convenção do extract(dow) no Postgres
  const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const respostas = await Promise.all([
    // (a ordem casa com a desestruturação logo abaixo)
    supabase
      .from("appointments")
      .select("id, starts_at, status, clients(full_name, phone)")
      .eq("salon_id", salonId)
      .gte("starts_at", ini)
      .lte("starts_at", fim),
    // Ticket médio histórico por hora, no mesmo dia da semana (v2 — estimativa de faturamento).
    // Sem permissão de relatórios, a RPC nega e a estimativa some sozinha (degrada bem).
    supabase.rpc("agenda_revenue_by_hour" as never, { p_salon: salonId, p_weekday: weekday } as never),
    // Pedidos de domicílio sem quilometragem — de hoje em diante, não só de
    // hoje: a cliente está esperando o valor AGORA, mesmo que o horário seja
    // semana que vem.
    supabase
      .from("appointments")
      .select("id, starts_at, clients(full_name)")
      .eq("salon_id", salonId)
      .eq("service_mode", "home")
      .is("travel_km", null)
      .eq("status", "pending")
      .gte("starts_at", ini)
      .order("starts_at")
      .limit(5),
    // Orçamentos enviados e sem resposta há mais de um dia. O corte de 24h é o
    // que separa "ela ainda vai ver" de "ela não vai responder" — abaixo disso
    // o aviso apareceria em todo domicílio recém-orçado e viraria mobília.
    supabase
      .from("appointments")
      .select("id, starts_at, clients(full_name, phone)")
      .eq("salon_id", salonId)
      .eq("service_mode", "home")
      .eq("status", "pending")
      .not("home_quote_at", "is", null)
      .lt("home_quote_at", ontem)
      .gte("starts_at", ini)
      .order("starts_at")
      .limit(5),
    ...proIds.map((id) =>
      supabase.rpc("get_availability", { p_salon: salonId, p_member: id, p_date: hoje, p_duration: 30 }),
    ),
  ]);
  // Aviso calculado sobre resposta que não veio seria chute.
  if (respostas.some(caiu)) return null;
  const [a, r, d, o, ...l] = respostas;
  return {
    hoje: (a.data ?? []) as unknown as BaseSinais["hoje"],
    receita: (r.data ?? []) as unknown as BaseSinais["receita"],
    domicilio: (d.data ?? []) as unknown as ComCliente[],
    orcamentos: (o.data ?? []) as unknown as ComCliente[],
    livres: l.map((x) => (x.data as string[] | null) ?? []),
  };
}

export type Abertura = {
  dia: string;
  /** Começo do dia em ISO: se não for o começo do dia para quem abriu (outro fuso), não serve. */
  ini: string;
  horarios: { appts: Appt[]; blocks: Block[] };
  espera: WaitlistEntry[];
  sinais: BaseSinais;
};
