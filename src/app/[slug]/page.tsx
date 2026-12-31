import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { carregar, carregarUma } from "@/lib/supabase/consulta";
import { JsonLd } from "@/components/InlineScript";
import {
  seoTitle,
  seoDescription,
  seoHeading,
  salonJsonLd,
  type PublicSalonSeo,
} from "@/lib/salonSeo";
import { BookingApp, type Catalogo } from "./BookingApp";
import { SITE_URL } from "@/lib/siteUrl";
import type { InfoFila } from "@/lib/fila";

export const dynamic = "force-dynamic";

/**
 * Next chama generateMetadata E o componente da página no MESMO request, e os
 * dois precisam do salão. Sem memoizar, `public_salon` era executado duas
 * vezes por visita — o pg_stat_statements mostrava o dobro de chamadas do que
 * de páginas servidas. `cache()` vale por request, que é exatamente o escopo
 * certo aqui: nada de dado velho entre visitantes.
 */
const getSalon = cache(async (slug: string) => {
  const supabase = await createClient();
  // Queda de conexão não é "salão não encontrado" (o Google tiraria do índice).
  const { data } = await carregarUma(supabase.rpc("public_salon", { p_slug: slug }));
  return data?.[0] ?? null;
});

/**
 * O que a primeira tela mostra, já no HTML. Buscado pelo celular, cada parte
 * chegava numa hora e empurrava a lista de serviços debaixo do dedo.
 * Se cair, a página abre assim mesmo e o celular tenta de novo.
 */
async function getCatalogo(salonId: string): Promise<Catalogo | null> {
  const supabase = await createClient();
  try {
    const [servicos, equipe, vinculos, descontos, categorias, sinal, galeria] = await carregar([
      supabase.rpc("public_services", { p_salon: salonId }),
      supabase.rpc("public_professionals", { p_salon: salonId }),
      supabase.rpc("public_professional_services", { p_salon: salonId }),
      supabase.rpc("public_campaign_discounts", { p_salon: salonId }),
      supabase.rpc("public_service_categories" as never, { p_salon: salonId } as never),
      supabase.rpc("public_deposit_rule" as never, { p_salon: salonId } as never),
      supabase.from("salon_gallery").select("id, url, caption").eq("salon_id", salonId).order("sort_order"),
    ]);
    return {
      servicos: servicos.data ?? [],
      equipe: equipe.data ?? [],
      vinculos: vinculos.data ?? [],
      descontos: descontos.data ?? [],
      categorias: categorias.data ?? [],
      galeria: galeria.data ?? [],
      sinal: sinal.data ?? null,
    } as unknown as Catalogo;
  } catch {
    return null;
  }
}

/**
 * O salão está recebendo agendamento? Quem barra de verdade é o banco; aqui é só
 * para avisar antes. Se a consulta cair, a página abre normalmente.
 */
async function agendaAberta(salonId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_booking_open" as never, { p_salon: salonId } as never);
  return (data as boolean | null) !== false;
}

/**
 * Fila de senhas aberta agora? Então o link não marca para hoje (o banco também
 * recusa). null = agenda normal.
 */
async function filaDeHoje(salonId: string): Promise<{ viaLink: boolean } | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_queue_info", { p_salon: salonId });
  const info = data as unknown as InfoFila | null;
  return info?.open ? { viaLink: !!info.via_link && !!info.accepting } : null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const salon = await getSalon(slug);

  if (!salon) {
    return { title: "Salão não encontrado" };
  }

  const seo = salon as unknown as PublicSalonSeo;
  const title = seoTitle(seo);
  const description = seoDescription(seo);
  const images = salon.logo_url ? [{ url: salon.logo_url as string }] : undefined;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: salon.name as string,
      images,
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title,
      description,
      images: images?.map((i) => i.url),
    },
  };
}

export default async function SalonBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const salon = await getSalon(slug);
  if (!salon) notFound();
  const [catalogo, aberta, fila] = await Promise.all([getCatalogo(salon.id), agendaAberta(salon.id), filaDeHoje(salon.id)]);

  // Negócio local pro Google — só nos salões reais (demo não entra no índice).
  const jsonLd = salon.is_demo
    ? null
    : salonJsonLd(salon as unknown as PublicSalonSeo, `${SITE_URL}/${slug}`);

  // "" ou ausente → barbearia usa a identidade CSS nativa (:not([data-color]));
  // demais nichos caem em "a". Mesma regra do painel (layout.tsx).
  const rawColor = salon.color_theme as string | null | undefined;
  const colorAttr =
    rawColor && rawColor !== ""
      ? rawColor
      : salon.niche === "barbearia"
        ? undefined
        : "a";

  return (
    <div
      data-niche={salon.niche}
      data-color={colorAttr}
      className="booking-root min-h-dvh bg-background text-foreground"
    >
      {jsonLd && <JsonLd data={jsonLd} />}
      {salon.is_demo && <DemoBanner niche={salon.niche as string} />}
      <main>
        <h1 className="sr-only">{seoHeading(salon as unknown as PublicSalonSeo)}</h1>
        <BookingApp salon={salon} catalogo={catalogo} aberta={aberta} fila={fila} />
      </main>
    </div>
  );
}

/**
 * Faixa no topo dos salões demo: deixa claro que é um exemplo e convida a
 * criar o próprio teste, já levando a vertical (tipo) pro cadastro.
 */
function DemoBanner({ niche }: { niche: string }) {
  return (
    <a
      href={`/criar-salao?tipo=${encodeURIComponent(niche)}`}
      className="block bg-primary text-primary-foreground text-center text-sm font-medium px-4 py-2.5 hover:brightness-110 transition"
    >
      Exemplo do Zulan. <span className="underline underline-offset-2 whitespace-nowrap">Crie o seu grátis →</span>
    </a>
  );
}
