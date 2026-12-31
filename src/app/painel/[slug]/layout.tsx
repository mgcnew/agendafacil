import { redirect } from "next/navigation";
import { getMembershipBySlug, getEffectivePermissions } from "@/lib/salon";
import { getAccessStatus, hasAsaasSubscription } from "@/lib/subscription";
import { createClient } from "@/lib/supabase/server";
import { planAllowsHref, DIVULGACAO_DISPONIVEL } from "@/lib/plans";
import { usaFila } from "@/lib/fila";
import { avisoAssinatura } from "@/lib/avisosAssinatura";
import { SubscriptionGate } from "./assinatura/SubscriptionGate";
import { PanelShell, type NavItem, type NavGroup } from "./PanelShell";
import { InlineScript } from "@/components/InlineScript";
import { fontesDoPainel } from "./fonts";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { SessionPersistence } from "@/components/auth/SessionPersistence";

export const dynamic = "force-dynamic";

type NavDef = { item: NavItem; perms?: string[] };
type NavGroupDef = { label: string; items: NavDef[] };

const NAV_GROUPS: NavGroupDef[] = [
  {
    label: "Operação",
    items: [
      { item: { href: "", label: "Visão geral", icon: "House" } },
      { item: { href: "/agenda", label: "Agenda", icon: "CalendarDays" } },
      { item: { href: "/fila", label: "Fila", icon: "Ticket" }, perms: ["queue.view"] },
      { item: { href: "/clientes", label: "Clientes", icon: "UsersRound" }, perms: ["clients.view"] },
    ],
  },
  {
    label: "Catálogo",
    items: [
      { item: { href: "/servicos", label: "Serviços", icon: "Sparkles" }, perms: ["services.manage"] },
      { item: { href: "/pacotes", label: "Pacotes", icon: "Package" }, perms: ["packages.view"] },
      { item: { href: "/clube", label: "Clube", icon: "Club" }, perms: ["club.view"] },
      { item: { href: "/estoque", label: "Estoque", icon: "Boxes" }, perms: ["inventory.view"] },
    ],
  },
  {
    label: "Crescimento",
    items: [
      { item: { href: "/campanhas", label: "Campanhas", icon: "BadgePercent" }, perms: ["campaigns.manage"] },
      { item: { href: "/recuperar", label: "Recuperar", icon: "Recover" }, perms: ["campaigns.manage"] },
      { item: { href: "/marketing", label: "Divulgação", icon: "Megaphone" }, perms: ["marketing.manage"] },
      { item: { href: "/galeria", label: "Galeria", icon: "Images" }, perms: ["gallery.manage"] },
    ],
  },
  {
    label: "Pessoas",
    items: [
      { item: { href: "/equipe", label: "Equipe", icon: "UserRoundCog" }, perms: ["team.manage"] },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { item: { href: "/financeiro", label: "Caixa & Comissões", icon: "Banknote" }, perms: ["cash.view"] },
      { item: { href: "/relatorios", label: "Relatórios", icon: "BarChart3" }, perms: ["reports.view"] },
    ],
  },
  {
    label: "Sistema",
    items: [
      // Horários virou tab dentro de Configurações
      { item: { href: "/configuracoes", label: "Configurações", icon: "Settings" }, perms: ["salon.manage", "schedule.manage", "team.manage", "whatsapp.manage", "billing.manage"] },
    ],
  },
];

export default async function PanelLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  // Nada aqui depende de outra busca (só as permissões, que pedem a membership),
  // então tudo sai junto: em fila, cada ida ao banco atrasava a página inteira.
  const [membership, { data: isPlatformAdmin }, { data: annData }, access] = await Promise.all([
    getMembershipBySlug(slug),
    // Admin da plataforma? (mostra atalho discreto para /admin)
    supabase.rpc("is_platform_admin" as never),
    // Avisos globais ativos (banner no topo do painel)
    supabase
      .from("platform_announcements" as never)
      .select("id, message, kind, link_url, link_label")
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    // Gate de assinatura: bloqueia o painel se o trial venceu e não há assinatura ativa.
    // Fail-open: se o status não puder ser lido (RPC nulo), libera para não travar por engano.
    getAccessStatus(slug),
  ]);
  if (!membership) redirect("/painel");

  const perms = await getEffectivePermissions(membership.salon_id, membership);
  const announcements = (Array.isArray(annData) ? annData : []) as unknown as {
    id: string; message: string; kind: string; link_url: string | null; link_label: string | null;
  }[];
  if (access && !access.has_access) {
    return (
      <div
        className={`panel-root ${fontesDoPainel} min-h-full bg-background text-foreground`}
        data-niche={membership.salons.niche}
        data-color={
          (membership.salons.color_theme && membership.salons.color_theme !== "")
            ? membership.salons.color_theme
            : (membership.salons.niche === "barbearia" ? undefined : "a")
        }
      >
        <SubscriptionGate
          slug={slug}
          salonName={membership.salons.name}
          access={access}
          hasSubscription={await hasAsaasSubscription(membership.salon_id)}
          isOwner={membership.role === "owner"}
        />
      </div>
    );
  }

  // Vencimento, fim do teste ou do acesso: avisa só o dono, que é quem paga.
  // A segunda consulta só sai quando existe algum aviso possível.
  const dono = access && membership.role === "owner" ? access : null;
  if (dono && (avisoAssinatura(dono, true) || avisoAssinatura(dono, false))) {
    const aviso = avisoAssinatura(dono, await hasAsaasSubscription(membership.salon_id));
    if (aviso) {
      announcements.unshift({
        ...aviso,
        id: `${slug}-${aviso.id}`,
        kind: "warning",
        link_url: `/painel/${slug}/configuracoes?tab=assinatura`,
      });
    }
  }

  // Filtra o menu por permissão e, quando o plano é conhecido, pelo tier do plano.
  // Fail-open: se effective_plan vier nulo, não filtra por plano (mostra tudo).
  const effectivePlan = access?.effective_plan ?? null;
  const groups: NavGroup[] = NAV_GROUPS
    .map((g) => ({
      label: g.label,
      items: g.items
        .filter((n) => !n.perms || n.perms.some((p) => perms.has(p)))
        // Recurso desligado some do menu antes de qualquer regra de plano ou
        // permissão: não é "você não pode", é "ainda não existe".
        .filter((n) => DIVULGACAO_DISPONIVEL || n.item.href !== "/marketing")
        // Clube: ligado salão por salão enquanto está em teste.
        .filter((n) => membership.salons.club_enabled || n.item.href !== "/clube")
        // Fila de senhas: só para o salão que ligou em Configurações.
        .filter((n) => usaFila(membership.salons) || n.item.href !== "/fila")
        .map((n) => n.item)
        .filter((it) => !effectivePlan || planAllowsHref(effectivePlan, it.href)),
    }))
    .filter((g) => g.items.length > 0);

  const niche = membership.salons.niche;
  const rawColor = membership.salons.color_theme;
  // "" ou ausente → barbearia usa identidade CSS nativa (:not([data-color]));
  // outros nichos caem em "a" (Rosa Gold) como padrão global.
  const colorAttr = (rawColor && rawColor !== "")
    ? rawColor
    : (niche === "barbearia" ? undefined : "a");

  return (
    <div
      data-niche={niche}
      data-color={colorAttr}
      className={`panel-root ${fontesDoPainel} min-h-full bg-background text-foreground`}
    >
      {/* Aplica o modo noturno antes de pintar (evita flash claro). Só roda
          nas rotas do painel — landing/página pública do cliente nunca ficam
          escuras. A preferência é por dispositivo (localStorage). */}
      <InlineScript
        html={`try{if(localStorage.getItem('af-theme')==='dark'){document.documentElement.setAttribute('data-theme','dark')}}catch(e){}`}
      />
      {/* Mantém a sessão viva ao reabrir o app (evita logout no celular). */}
      <SessionKeepAlive />
      {/* Espelha o refresh token no localStorage p/ restauração silenciosa. */}
      <SessionPersistence demo={!!(membership.salons as { is_demo?: boolean }).is_demo} />
      <PanelShell
        salon={{ id: membership.salon_id, name: membership.salons.name, slug, niche: membership.salons.niche }}
        role={membership.role}
        groups={groups}
        isPlatformAdmin={!!isPlatformAdmin}
        announcements={announcements}
        canCreateAppointment={perms.has("appointments.manage")}
        me={{
          id: membership.id,
          nome: membership.display_name?.trim() || "Você",
          fotoUrl: membership.photo_url,
        }}
      >
        {children}
      </PanelShell>
    </div>
  );
}
