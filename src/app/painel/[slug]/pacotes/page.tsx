import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/AccessDenied";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { guardFeature } from "@/lib/subscription";
import { createClient } from "@/lib/supabase/server";
import { buscarTodos, carregar } from "@/lib/supabase/consulta";
import { buildServiceInsightMap, type ServiceInsightRow } from "@/lib/serviceInsights";
import { PackagesManager, type Template, type Sold } from "./PackagesManager";

export const dynamic = "force-dynamic";

export default async function PacotesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");
  await guardFeature(slug, "/pacotes");
  const salonId = membership.salon_id;

  const perms = await getEffectivePermissions(salonId, membership);
  if (!perms.has("packages.view")) {
    return <AccessDenied slug={slug} permissao="Visualizar pacotes" />;
  }
  const canManage = perms.has("packages.manage");

  const supabase = await createClient();
  const [{ data: templates }, { data: sold }, { data: services }, { data: clients }, { data: pros }, { data: insightRows }] =
    await carregar([
      supabase
        .from("package_templates")
        .select("*, package_template_items(id, service_id, quantity, services(name))")
        .eq("salon_id", salonId)
        .order("created_at", { ascending: false }),
      supabase
        .from("client_packages")
        .select("*, clients(full_name, phone), client_package_items(*)")
        .eq("salon_id", salonId)
        .order("purchased_at", { ascending: false })
        .limit(100),
      supabase
        .from("services")
        .select("id, name, price, commission_percent")
        .eq("salon_id", salonId)
        .eq("is_active", true)
        .order("name"),
      buscarTodos((de, ate) =>
        supabase
          .from("clients")
          .select("id, full_name")
          .eq("salon_id", salonId)
          .order("full_name")
          .order("id")
          .range(de, ate),
      ),
      supabase
        .from("salon_members")
        .select("id, display_name, profiles(full_name)")
        .eq("salon_id", salonId)
        .eq("is_active", true)
        .order("created_at"),
      // Reaproveita a RPC já criada em Serviços — comissão real média por serviço,
      // pra estimar a margem do pacote com mais precisão que só o cadastro.
      supabase.rpc("service_insights" as never, { p_salon: salonId } as never),
    ]);

  const proList = (pros ?? []).map((p) => ({
    id: p.id,
    name: p.display_name ?? (p.profiles as { full_name?: string } | null)?.full_name ?? "—",
  }));

  const serviceInsights = buildServiceInsightMap((insightRows as ServiceInsightRow[] | null) ?? []);

  return (
    <PackagesManager
      salonId={salonId}
      canManage={canManage}
      templates={(templates ?? []) as unknown as Template[]}
      sold={(sold ?? []) as unknown as Sold[]}
      services={services ?? []}
      clients={clients ?? []}
      pros={proList}
      serviceInsights={serviceInsights}
    />
  );
}
