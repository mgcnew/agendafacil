import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/components/AccessDenied";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { guardFeature } from "@/lib/subscription";
import { createClient } from "@/lib/supabase/server";
import { carregar } from "@/lib/supabase/consulta";
import { usaFila, type QuadroFila } from "@/lib/fila";
import { FilaManager } from "./FilaManager";

export const dynamic = "force-dynamic";

export default async function FilaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");
  if (!usaFila(membership.salons)) notFound();
  await guardFeature(slug, "/fila");
  const salonId = membership.salon_id;
  const perms = await getEffectivePermissions(salonId, membership);
  if (!perms.has("queue.view")) return <AccessDenied slug={slug} permissao="Ver a fila de senhas e chamar para si" />;

  const supabase = await createClient();
  const [{ data: quadro }, { data: servicos }] = await carregar([
    supabase.rpc("queue_board", { p_salon: salonId }),
    supabase.from("services").select("id, name, duration_min").eq("salon_id", salonId).eq("is_active", true).order("name"),
  ]);
  if (!quadro) return <AccessDenied slug={slug} permissao="Ver a fila de senhas e chamar para si" />;

  return (
    <FilaManager
      salonId={salonId}
      slug={slug}
      salonName={membership.salons.name}
      eu={membership.id}
      gerencia={perms.has("queue.manage")}
      inicial={quadro as unknown as QuadroFila}
      servicos={servicos ?? []}
    />
  );
}
