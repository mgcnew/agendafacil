import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { carregar, carregarUma } from "@/lib/supabase/consulta";
import type { InfoFila } from "@/lib/fila";
import { SenhaApp, type ServicoFila, type ProfissionalFila } from "./SenhaApp";

export const dynamic = "force-dynamic";

const getSalon = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data } = await carregarUma(supabase.rpc("public_salon", { p_slug: slug }));
  return data?.[0] ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const salon = await getSalon((await params).slug);
  // Página do momento, com o código do salão no endereço: fora do Google.
  return { title: salon ? `Senha · ${salon.name}` : "Salão não encontrado", robots: { index: false } };
}

export default async function SenhaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ c?: string | string[] }>;
}) {
  const [{ slug }, { c }] = await Promise.all([params, searchParams]);
  const salon = await getSalon(slug);
  if (!salon) notFound();
  const codigo = typeof c === "string" ? c.slice(0, 64) : null;

  const supabase = await createClient();
  const [info, servicos, equipe, vinculos] = await carregar([
    supabase.rpc("public_queue_info", { p_salon: salon.id, p_code: codigo }),
    supabase.rpc("public_services", { p_salon: salon.id }),
    supabase.rpc("public_professionals", { p_salon: salon.id }),
    supabase.rpc("public_professional_services", { p_salon: salon.id }),
  ]);

  const cor = (salon.color_theme as string | null) || (salon.niche === "barbearia" ? undefined : "a");
  return (
    <div data-niche={salon.niche} data-color={cor} className="booking-root min-h-dvh bg-background text-foreground">
      <SenhaApp
        salon={{ id: salon.id, slug, name: salon.name, logo_url: salon.logo_url }}
        codigo={codigo}
        infoInicial={(info.data as unknown as InfoFila | null) ?? { enabled: false, open: false }}
        servicos={(servicos.data ?? []) as unknown as ServicoFila[]}
        equipe={(equipe.data ?? []) as unknown as ProfissionalFila[]}
        vinculos={vinculos.data ?? []}
      />
    </div>
  );
}
