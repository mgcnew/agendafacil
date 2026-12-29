import { redirect } from "next/navigation";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { createClient } from "@/lib/supabase/server";
import { buscarTodos, carregar } from "@/lib/supabase/consulta";
import { AgendaManager } from "./AgendaManager";
import { buscarBaseSinais, buscarEspera, buscarHorarios, type Abertura } from "./abertura";

export const dynamic = "force-dynamic";

export default async function AgendaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");

  const perms = await getEffectivePermissions(membership.salon_id, membership);
  const canManageSchedule = perms.has("schedule.manage");
  // Estas duas já valiam no RLS, mas sem efeito nenhum na tela: os botões
  // continuavam ali e o erro só aparecia ao salvar. Desligar a permissão
  // precisa ser visível pra quem usa, não só pro banco.
  const canManageAppointments = perms.has("appointments.manage");
  const canViewAllAppointments = perms.has("appointments.view_all");

  const supabase = await createClient();
  // Hoje no Brasil. Quem estiver em outro fuso descarta isto e busca ao abrir.
  const dia = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const ini = new Date(`${dia}T00:00:00-03:00`).toISOString();
  const fim = new Date(`${dia}T23:59:59.999-03:00`).toISOString();
  // Saem já, sem segurar o resto. Falhou, a tela busca sozinha.
  const horariosDeHoje = buscarHorarios(supabase, membership.salon_id, ini, fim).catch(() => null);
  const esperaDeHoje = buscarEspera(supabase, membership.salon_id, dia).catch(() => null);
  const [{ data: pros }, { data: services }, { data: clients }, { data: discountRows }, { data: proSvcRows }, { data: salonCfg }] = await carregar([
    supabase
      .from("salon_members")
      .select("id, display_name, profiles(full_name), commission_percent, color, photo_url")
      .eq("salon_id", membership.salon_id)
      .eq("is_active", true),
    supabase
      .from("services")
      .select("id, name, duration_min, price, commission_percent, color, allows_home_service")
      .eq("salon_id", membership.salon_id)
      .eq("is_active", true),
    buscarTodos((de, ate) =>
      supabase
        .from("clients")
        .select("id, full_name, phone, cep, street, street_number, complement, neighborhood, city, state, distance_km")
        .eq("salon_id", membership.salon_id)
        .order("full_name")
        .order("id")
        .range(de, ate),
    ),
    supabase.rpc("public_campaign_discounts", { p_salon: membership.salon_id }),
    supabase
      .from("professional_services")
      .select("member_id")
      .eq("salon_id", membership.salon_id),
    supabase
      .from("salons")
      .select("cash_discount_enabled, cash_max_discount_percent, deposit_enabled, home_service_enabled, home_first_km_fee, home_extra_km_fee, home_max_km, street, street_number, neighborhood, city, state, address")
      .eq("id", membership.salon_id)
      .maybeSingle(),
  ]);

  // Mesma config de desconto do Caixa — o fechamento pela Agenda usa o mesmo modal.
  const canDiscount = !!salonCfg?.cash_discount_enabled && perms.has("cash.discount");
  const maxDiscountPercent = Number(salonCfg?.cash_max_discount_percent ?? 0);

  // Origem do trajeto no Maps: o endereço estruturado quando existe, senão o
  // texto livre antigo. Sem endereço nenhum o atalho vira busca pelo destino.
  const origemMaps =
    [salonCfg?.street, salonCfg?.street_number].filter(Boolean).join(", ") ||
    salonCfg?.address ||
    null;
  const origemCompleta = origemMaps
    ? [origemMaps, salonCfg?.neighborhood, [salonCfg?.city, salonCfg?.state].filter(Boolean).join("/")]
        .filter(Boolean)
        .join(" — ")
    : null;

  const homeConfig = {
    enabled: !!salonCfg?.home_service_enabled,
    firstKmFee: Number(salonCfg?.home_first_km_fee ?? 0),
    extraKmFee: Number(salonCfg?.home_extra_km_fee ?? 0),
  };

  const homeVisit = {
    tarifa: {
      firstKmFee: Number(salonCfg?.home_first_km_fee ?? 0),
      extraKmFee: Number(salonCfg?.home_extra_km_fee ?? 0),
    },
    maxKm: salonCfg?.home_max_km == null ? null : Number(salonCfg.home_max_km),
    origem: origemCompleta,
  };

  const discounts: Record<string, number> = {};
  for (const r of (discountRows as { service_id: string; discount_percent: number }[] | null) ?? []) {
    discounts[r.service_id] = Number(r.discount_percent);
  }

  // Only show professionals who have at least one service assigned.
  const prosWithServices = new Set((proSvcRows ?? []).map((r) => r.member_id));
  const proList = (pros ?? [])
    .filter((p) => prosWithServices.has(p.id))
    .map((p) => ({
      id: p.id,
      name: p.display_name ?? (p.profiles as { full_name?: string } | null)?.full_name ?? "—",
      commission_percent: p.commission_percent,
      color: p.color,
      photo_url: p.photo_url,
    }));

  const [horarios, espera, sinais] = await Promise.all([
    horariosDeHoje,
    esperaDeHoje,
    buscarBaseSinais(supabase, membership.salon_id, proList.map((p) => p.id), dia, ini, fim).catch(() => null),
  ]);
  const abertura: Abertura | null = horarios && espera && sinais ? { dia, ini, horarios, espera, sinais } : null;

  return (
    <AgendaManager
      abertura={abertura}
      salonId={membership.salon_id}
      slug={slug}
      pros={proList}
      homeVisit={homeVisit}
      homeConfig={homeConfig}
      services={services ?? []}
      clients={clients ?? []}
      discounts={discounts}
      canManageSchedule={canManageSchedule}
      canManageAppointments={canManageAppointments}
      canViewAllAppointments={canViewAllAppointments}
      myMemberId={membership.id}
      canDiscount={canDiscount}
      maxDiscountPercent={maxDiscountPercent}
      podeReceber={perms.has("cash.manage")}
      pedeSinal={!!salonCfg?.deposit_enabled}
    />
  );
}
