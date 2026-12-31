import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/components/AccessDenied";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { guardFeature } from "@/lib/subscription";
import { createClient } from "@/lib/supabase/server";
import { buscarTodos, carregar } from "@/lib/supabase/consulta";
import { ClubManager, type Resumo } from "./ClubManager";

export const dynamic = "force-dynamic";

export default async function ClubePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");
  if (!membership.salons.club_enabled) notFound();
  await guardFeature(slug, "/clube");
  const salonId = membership.salon_id;

  const perms = await getEffectivePermissions(salonId, membership);
  if (!perms.has("club.view")) return <AccessDenied slug={slug} permissao="Ver planos e assinantes do Clube" />;

  const supabase = await createClient();
  const [{ data: resumo }, { data: planos }, { data: services }, { data: clients }] = await carregar([
    supabase.rpc("club_overview" as never, { p_salon: salonId } as never),
    supabase
      .from("club_plans")
      .select("*, club_plan_items(service_id, total, commission)")
      .eq("salon_id", salonId)
      .order("created_at"),
    supabase.from("services").select("id, name, price").eq("salon_id", salonId).eq("is_active", true).order("name"),
    buscarTodos((de, ate) =>
      supabase.from("clients").select("id, full_name").eq("salon_id", salonId).order("full_name").order("id").range(de, ate),
    ),
  ]);

  return (
    <ClubManager
      salonId={salonId}
      salonSlug={slug}
      salonName={membership.salons.name}
      canManage={perms.has("club.manage")}
      resumo={resumo as unknown as Resumo}
      planos={planos ?? []}
      services={services ?? []}
      clients={clients ?? []}
    />
  );
}
