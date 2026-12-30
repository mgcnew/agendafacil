"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowCircleDown,
  ArrowCircleUp,
  Check,
  CircleNotch,
  CreditCard,
  WarningCircle,
} from "@phosphor-icons/react/dist/ssr";
import { Button, Card, Input } from "@/components/ui";
import { createCheckout, changePlan, cancelSubscription } from "./actions";
import type { SubStatus } from "@/lib/subscription";
import { graceUntil } from "@/lib/asaasBilling";
import { upgradeCost } from "@/lib/planUpgrade";
import {
  PLANS,
  SUBSCRIBABLE_PLANS,
  featuresLostDowngrading,
  parsePlanParam,
  planRank,
  priceLabel,
  type PlanId,
} from "@/lib/plans";

const STATUS_LABEL: Record<SubStatus, { text: string; cls: string }> = {
  trialing: { text: "Período de teste", cls: "bg-accent/15 text-accent" },
  active: { text: "Ativa", cls: "bg-green-500/15 text-green-700" },
  past_due: { text: "Pagamento pendente", cls: "bg-red-500/15 text-red-700" },
  canceled: { text: "Cancelada", cls: "bg-muted text-muted-foreground" },
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  });
}

export function SubscribePanel({
  slug,
  status,
  trialEndsAt,
  currentPeriodEnd,
  plan,
  pendingPlan,
  hasSubscription,
}: {
  slug: string;
  status: SubStatus;
  trialEndsAt: string;
  currentPeriodEnd: string | null;
  plan: PlanId;
  pendingPlan: PlanId | null;
  /** Já existe assinatura no Asaas, paga ou não. */
  hasSubscription: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [doc, setDoc] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmUpgrade, setConfirmUpgrade] = useState<PlanId | null>(null);
  // Vem marcado o plano que a pessoa clicou na landing (?plano=). Sem isso ela
  // teria que escolher de novo aqui, o que parece que a escolha não registrou.
  // Continua sendo só a pré-seleção — nada é cobrado sem ela confirmar.
  const [selected, setSelected] = useState<PlanId>(
    () => parsePlanParam(searchParams.get("plano")) ?? "pro",
  );
  // Recursos que o plano selecionado tira em relação ao que o salão tem agora.
  const lostFeatures = featuresLostDowngrading(plan, selected);
  const badge = STATUS_LABEL[status];

  function subscribe() {
    setError(null);
    const digits = doc.replace(/\D/g, "");
    if (digits.length !== 11 && digits.length !== 14) {
      setError("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).");
      return;
    }
    start(async () => {
      const res = await createCheckout(slug, selected, digits);
      if ("url" in res) window.location.href = res.url;
      else setError(res.error);
    });
  }

  function doChange(target: PlanId) {
    setError(null);
    setInfo(null);
    start(async () => {
      const res = await changePlan(slug, target);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      if ("url" in res) {
        window.location.href = res.url;
        return;
      }
      if (res.mode === "upgrade") setInfo(`Plano atualizado para ${PLANS[target].name}. Já está valendo!`);
      else if (res.mode === "downgrade") setInfo(`Mudança para ${PLANS[target].name} agendada para a próxima renovação (${fmtDate(currentPeriodEnd)}). Até lá você continua no ${PLANS[plan].name}.`);
      else setInfo("Mudança de plano cancelada.");
      router.refresh();
    });
  }

  function doCancel() {
    setError(null);
    setInfo(null);
    start(async () => {
      const res = await cancelSubscription(slug);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setConfirmCancel(false);
      router.refresh();
    });
  }

  // Cancelou, mas o mês pago ainda não acabou: o acesso segue até lá.
  const accessUntil =
    status === "canceled" && currentPeriodEnd && new Date(currentPeriodEnd) > new Date()
      ? currentPeriodEnd
      : null;

  // Até quando o acesso continua se cancelar agora: período pago ou teste grátis.
  const until = status === "trialing" ? trialEndsAt : currentPeriodEnd;
  const keepsUntil = until && new Date(until) > new Date() ? until : null;

  // Venceu, mas ainda está nos dias de tolerância.
  const grace = hasSubscription
    ? graceUntil({ status, trial_ends_at: trialEndsAt, current_period_end: currentPeriodEnd })
    : null;

  const cancelBlock = hasSubscription && (
    <div className="mt-5 border-t border-border pt-4">
      {confirmCancel ? (
        <div className="rounded-[var(--radius)] border border-border bg-muted/40 p-3 text-sm">
          <p className="font-medium text-foreground">Cancelar a assinatura?</p>
          <p className="mt-1 text-muted-foreground">
            A cobrança para agora.{" "}
            {keepsUntil && (
              <>Você continua usando tudo até <strong>{fmtDate(keepsUntil)}</strong>. </>
            )}
            {grace && <>O acesso ao painel também termina agora. </>}
            Guardamos seus dados por pelo menos 90 dias depois que o acesso terminar. Antes de cancelar, você pode{" "}
            <a href="#meus-dados" className="font-medium text-foreground underline">baixar uma cópia</a>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirmCancel(false)} disabled={pending}>
              Manter assinatura
            </Button>
            <Button size="sm" variant="danger" onClick={doCancel} disabled={pending}>
              {pending && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />}
              Sim, cancelar
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmCancel(true)}
          className="rounded text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          Cancelar assinatura
        </button>
      )}
    </div>
  );

  // Assinatura ativa: mostra o plano atual e permite upgrade/downgrade.
  if (status === "active") {
    return (
      <Card className="w-full max-w-md p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">
            Plano {PLANS[plan].name}
          </h2>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}>
            {badge.text}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {priceLabel(PLANS[plan].value)} por mês · cancele quando quiser
        </p>
        <p className="mt-3 text-sm text-foreground">
          Próxima renovação em <strong>{fmtDate(currentPeriodEnd)}</strong>.
        </p>

        {pendingPlan && pendingPlan !== plan && (
          <div className="mt-3 rounded-[var(--radius)] border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            ⏳ A partir da próxima renovação, seu plano passa a ser{" "}
            <strong>{PLANS[pendingPlan].name}</strong> ({priceLabel(PLANS[pendingPlan].value)}/mês).
            <button
              type="button"
              onClick={() => doChange(plan)}
              disabled={pending}
              className="ml-1 rounded underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-50"
            >
              Cancelar mudança de plano
            </button>
          </div>
        )}

        <div className="mt-5 border-t border-border pt-4">
          <p className="text-sm font-medium text-foreground">Mudar de plano</p>
          <div className="mt-3 space-y-2.5">
            {/* Max saiu da oferta: só aparece para quem (por algum motivo) já está nele. */}
            {Object.values(PLANS).filter((p) => !p.comingSoon || p.id === plan).map((p) => {
              const isCurrent = p.id === plan;
              const soon = !!p.comingSoon;
              const isUpgrade = planRank(p.id) > planRank(plan);
              const cost = isUpgrade
                ? upgradeCost(plan, p.id, { trial_ends_at: trialEndsAt, current_period_end: currentPeriodEnd })
                : { value: 0, days: 0 };
              return (
                <div
                  key={p.id}
                  className={[
                    "rounded-[var(--radius)] border p-3",
                    isCurrent ? "border-primary bg-primary/5" : "border-border",
                    soon ? "opacity-70" : "",
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground">{p.name}</span>
                      <span className="ml-2 text-sm text-muted-foreground">
                        {priceLabel(p.value)}/mês
                      </span>
                    </div>
                    {isCurrent ? (
                      <span className="text-xs font-semibold text-primary shrink-0">Plano atual</span>
                    ) : soon ? (
                      <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent shrink-0">
                        Em breve
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant={isUpgrade ? "primary" : "outline"}
                        onClick={() => (cost.value > 0 ? setConfirmUpgrade(p.id) : doChange(p.id))}
                        disabled={pending}
                        className="shrink-0"
                      >
                        {isUpgrade ? <ArrowCircleUp className="h-4 w-4" /> : <ArrowCircleDown className="h-4 w-4" />}
                        {isUpgrade ? "Subir" : "Descer"}
                      </Button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isCurrent
                      ? p.tagline
                      : isUpgrade
                        ? cost.value > 0
                          ? "Você paga só a diferença dos dias que faltam."
                          : "Vale na hora."
                        : "Vale no fim do ciclo (você não perde o que já pagou)."}
                  </p>
                  {confirmUpgrade === p.id && cost.value > 0 && (
                    <div className="mt-3 border-t border-border pt-3 text-sm">
                      <p className="text-foreground">
                        Agora: <strong>{priceLabel(cost.value)}</strong>, a diferença dos {cost.days} dias até {fmtDate(currentPeriodEnd)}.
                        Depois, {priceLabel(p.value)} por mês.
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        O {p.name} libera assim que o pagamento cair: com Pix ou cartão é na hora, boleto demora mais.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setConfirmUpgrade(null)} disabled={pending}>
                          Agora não
                        </Button>
                        <Button size="sm" onClick={() => doChange(p.id)} disabled={pending}>
                          {pending && <CircleNotch aria-hidden className="h-4 w-4 animate-spin" />}
                          Pagar {priceLabel(cost.value)}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {cancelBlock}

        {info && (
          <div role="status" className="mt-4 rounded-[var(--radius)] border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {info}
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-[var(--radius)] border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <WarningCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md p-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-bold">Escolha seu plano</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}>
          {badge.text}
        </span>
      </div>

      {grace && (
        <p className="mt-1 text-sm text-red-700">
          Ainda não recebemos o pagamento. O painel continua liberado até <strong>{fmtDate(grace)}</strong>. Já pagou? Pode ignorar: a confirmação do boleto demora um pouco.
        </p>
      )}
      {status === "trialing" && !grace && (
        <p className="mt-1 text-sm text-muted-foreground">
          Teste grátis até <strong>{fmtDate(trialEndsAt)}</strong>.
        </p>
      )}
      {status === "past_due" && !grace && (
        <p className="mt-1 text-sm text-red-700">
          Não identificamos o pagamento. Reative para continuar.
        </p>
      )}
      {status === "canceled" && (
        <p className="mt-1 text-sm text-muted-foreground">
          {accessUntil ? (
            <>Assinatura cancelada. Você continua com acesso até <strong>{fmtDate(accessUntil)}</strong> — se voltar agora, a cobrança só começa nessa data.</>
          ) : (
            <>Assinatura cancelada. Escolha um plano para voltar a usar.</>
          )}
        </p>
      )}

      <div className="mt-4 space-y-2.5">
        {SUBSCRIBABLE_PLANS.map((p) => {
          const disabled = !!p.comingSoon;
          const active = selected === p.id && !disabled;
          return (
            <button
              key={p.id}
              type="button"
              disabled={disabled}
              onClick={() => setSelected(p.id)}
              aria-pressed={active}
              className={[
                "w-full rounded-[var(--radius)] border p-3 text-left transition-colors",
                disabled
                  ? "cursor-not-allowed border-border bg-muted/40 opacity-70"
                  : active
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50",
              ].join(" ")}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">
                  {p.name}
                  {disabled && (
                    <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                      Em breve
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-sm font-bold text-foreground">
                    {priceLabel(p.value)}
                  </span>
                  {active && <Check className="h-4 w-4 text-primary" />}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{p.tagline}</p>
            </button>
          );
        })}
      </div>

      {/* O salão testa como Pro (default da coluna `plan`). Se a pessoa assina
          um plano menor sem saber o que sai, os recursos somem depois de 14
          dias de uso e parece defeito. Melhor ela decidir sabendo. */}
      {lostFeatures.length > 0 && (
        <div className="mt-4 rounded-[var(--radius)] border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
          <div className="flex items-start gap-2">
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                O {PLANS[selected].name} não inclui tudo que você usa hoje
              </p>
              <p className="mt-1 text-amber-800 dark:text-amber-200/80">
                Ao assinar, você deixa de ter acesso a{" "}
                <b>{lostFeatures.join(", ")}</b>. Seus dados continuam salvos —
                se voltar para o {PLANS[plan].name}, tudo reaparece.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="mt-4">
        <label htmlFor="cpfCnpj" className="text-sm font-medium text-foreground">
          CPF ou CNPJ do responsável
        </label>
        <Input
          id="cpfCnpj"
          inputMode="numeric"
          placeholder="Somente números"
          value={doc}
          onChange={(e) => setDoc(e.target.value)}
          className="mt-1.5"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Necessário para emitir a cobrança no Asaas.
        </p>
      </div>

      {error && (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-[var(--radius)] border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <WarningCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Button onClick={subscribe} disabled={pending} className="mt-5 w-full" size="lg">
        {pending ? (
          <>
            <CircleNotch aria-hidden className="h-5 w-5 animate-spin" /> Gerando a cobrança…
          </>
        ) : (
          <>
            <CreditCard aria-hidden className="h-5 w-5" />
            Assinar {PLANS[selected].name} · {priceLabel(PLANS[selected].value)}/mês
          </>
        )}
      </Button>

      {cancelBlock}
    </Card>
  );
}
