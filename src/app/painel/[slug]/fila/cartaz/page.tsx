import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/components/AccessDenied";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { guardFeature } from "@/lib/subscription";
import { usaFila } from "@/lib/fila";
import { SITE_URL } from "@/lib/siteUrl";
import { Cartaz } from "./Cartaz";

export const dynamic = "force-dynamic";

export default async function CartazPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const membership = await getMembershipBySlug(slug);
  if (!membership) redirect("/painel");
  if (!usaFila(membership.salons)) notFound();
  await guardFeature(slug, "/fila");
  const perms = await getEffectivePermissions(membership.salon_id, membership);
  if (!perms.has("queue.manage")) return <AccessDenied slug={slug} permissao="Abrir a fila e chamar para qualquer profissional" />;
  return (
    <Cartaz salonId={membership.salon_id} slug={slug} nome={membership.salons.name} origem={SITE_URL}
      codigoInicial={membership.salons.queue_code} podeTrocar={perms.has("salon.manage")} />
  );
}
