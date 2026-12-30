import Link from "next/link";
import { SubscribePanel } from "./SubscribePanel";
import { BaixarDados } from "./BaixarDados";
import { type AccessStatus } from "@/lib/subscription";

const MOTIVO: Record<AccessStatus["status"], string> = {
  past_due: "Seu acesso está pausado por falta de pagamento.",
  canceled: "Sua assinatura foi cancelada e o período pago terminou.",
  trialing: "Seu período de teste terminou.",
  active: "Seu acesso está pausado.",
};

/** Tela cheia exibida quando o salão está sem acesso (teste vencido, pagamento pendente ou cancelado). */
export function SubscriptionGate({
  slug,
  salonName,
  access,
  hasSubscription,
  isOwner,
}: {
  slug: string;
  salonName: string;
  access: AccessStatus;
  hasSubscription: boolean;
  isOwner: boolean;
}) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-background px-5 py-12">
      <div className="max-w-md text-center">
        <h1 className="font-display text-2xl font-bold">{salonName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {MOTIVO[access.status]} O agendamento online também está pausado; os horários já marcados continuam
          valendo. Assine para voltar a usar.
        </p>
      </div>

      <SubscribePanel
        slug={slug}
        status={access.status}
        trialEndsAt={access.trial_ends_at}
        currentPeriodEnd={access.current_period_end}
        plan={access.plan}
        pendingPlan={access.pending_plan}
        hasSubscription={hasSubscription}
      />

      {isOwner && <BaixarDados slug={slug} />}

      <Link
        href="/painel"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        Voltar aos meus salões
      </Link>
    </div>
  );
}
