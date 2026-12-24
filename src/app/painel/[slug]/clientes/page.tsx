import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/AccessDenied";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { createClient } from "@/lib/supabase/server";
import { buscarTodos, carregar } from "@/lib/supabase/consulta";
import { CLIENT_LIST_COLUMNS, computeVipIds, type ClientOverviewRow } from "@/lib/clients";
import { ClientsManager } from "./ClientsManager";

export const dynamic = "force-dynamic";

export default async function ClientesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");

  // As buscas saem junto com as permissões: sem clients.view o RLS já devolve
  // vazio e a página nem chega a usar o resultado.
  const supabase = await createClient();
  const [perms, { data: clients }, { data: overview }] = await carregar([
    getEffectivePermissions(membership.salon_id, membership),
    buscarTodos((de, ate) =>
      supabase
        .from("clients")
        .select(CLIENT_LIST_COLUMNS)
        .eq("salon_id", membership.salon_id)
        .order("full_name")
        .order("id")
        .range(de, ate),
    ),
    buscarTodos((de, ate) =>
      supabase.rpc("clients_overview", { p_salon: membership.salon_id }).order("client_id").range(de, ate),
    ),
  ]);

  // O menu já exigia clients.view; a rota estava aberta a quem digitasse a URL.
  // A ficha do cliente tem telefone, e-mail, aniversário e anamnese.
  if (!perms.has("clients.view")) {
    return <AccessDenied slug={slug} permissao="Visualizar clientes" />;
  }

  // Mapa client_id → última visita (ISO) para mostrar/filtrar inativas.
  const lastVisit: Record<string, string> = {};
  for (const r of overview ?? []) {
    if (r.last_visit) lastVisit[r.client_id] = r.last_visit;
  }

  const vipIds = Array.from(computeVipIds((overview as ClientOverviewRow[] | null) ?? []));

  // Era a lista de cargos no código, que ignorava "Gerenciar clientes" em
  // Acessos: desligar lá não tirava os botões da tela. O RLS barrava no
  // salvamento, então virava erro em vez de campo bloqueado.
  const canManage = perms.has("clients.manage");

  return (
    <ClientsManager
      slug={slug}
      salonId={membership.salon_id}
      initial={clients ?? []}
      lastVisit={lastVisit}
      vipIds={vipIds}
      canManage={canManage}
    />
  );
}
