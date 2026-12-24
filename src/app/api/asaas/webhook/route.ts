import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TablesUpdate } from "@/lib/database.types";
import { PLANS, type PlanId } from "@/lib/plans";
import { AsaasError, asaasCancelSubscription, asaasDropOpenUpgrades, asaasUpdateSubscription } from "@/lib/asaas";
import { decideWebhookUpdate, statusForPaymentEvent } from "@/lib/asaasBilling";
import { parseUpgradeReference, planForUpgradeEvent } from "@/lib/planUpgrade";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Webhook do Asaas — recebe eventos de cobrança e atualiza salon_subscriptions.
 * Configure no Asaas (Integrações → Webhooks) apontando para:
 *   https://SEU-DOMINIO/api/asaas/webhook
 * e defina o "Token de autenticação" igual a ASAAS_WEBHOOK_TOKEN.
 *
 * Eventos de COBRANÇA (payment) carregam o id da assinatura em
 * `payment.subscription`; eventos de ASSINATURA, em `subscription.id`. É por
 * esse id que casamos com o salão.
 */
export async function POST(req: NextRequest) {
  // Sem token configurado o endpoint recusa tudo: antes ele aceitava qualquer
  // um, e bastava um POST para "pagar" a assinatura de qualquer salão.
  if (!tokenOk(req.headers.get("asaas-access-token"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: AsaasWebhookBody;
  try {
    body = (await req.json()) as AsaasWebhookBody;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const event = body.event;
  const subscriptionId = body.payment?.subscription ?? body.subscription?.id;

  // Diferença por subir de plano: cobrança avulsa, reconhecida pela referência.
  if (!subscriptionId && parseUpgradeReference(body.payment?.externalReference)) {
    return handleUpgradePayment(event, body.payment);
  }

  // Sem assinatura associada → nada a fazer (ex.: cobrança de outro sistema).
  if (!subscriptionId) return NextResponse.json({ ignored: true });

  const admin = createAdminClient();
  const columns = "salon_id, status, pending_plan, current_period_end, asaas_customer_id";
  const { data: found, error: readError } = await admin
    .from("salon_subscriptions")
    .select(columns)
    .eq("asaas_subscription_id", subscriptionId)
    .maybeSingle();
  // 500 faz o Asaas tentar de novo. Responder "ignorado" perderia o pagamento.
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });

  // Pagou, mas o id da assinatura não chegou a ser guardado (o banco falhou logo
  // depois de criá-la): acha o salão pela referência que mandamos ao Asaas. Só
  // vale para quem está sem assinatura e é o mesmo cliente de lá.
  let row = found;
  const reference = body.payment?.externalReference;
  if (!row && body.payment?.customer && reference && UUID.test(reference) && statusForPaymentEvent(event) === "active") {
    const { data, error: refError } = await admin
      .from("salon_subscriptions")
      .select(columns)
      .eq("salon_id", reference)
      .eq("asaas_customer_id", body.payment.customer)
      .is("asaas_subscription_id", null)
      .in("status", ["trialing", "past_due"])
      .maybeSingle();
    if (refError) return NextResponse.json({ error: refError.message }, { status: 500 });
    row = data;
  }
  if (!row) return NextResponse.json({ ignored: true });

  const decision = decideWebhookUpdate(row, event, body.payment?.dueDate);
  if (!decision) return NextResponse.json({ ignored: true });

  if (decision.cancelAtAsaas) {
    try {
      await asaasCancelSubscription(subscriptionId);
    } catch (e) {
      console.error("[asaas webhook] falha ao cancelar assinatura estornada", e);
    }
  }

  const update: TablesUpdate<"salon_subscriptions"> = {
    status: decision.status,
    updated_at: new Date().toISOString(),
    asaas_subscription_id: decision.ended ? null : subscriptionId,
  };
  if (decision.current_period_end) update.current_period_end = decision.current_period_end;
  if (decision.ended) update.pending_plan = null;
  // Aplica o downgrade agendado na renovação (pending_plan -> plan).
  if (decision.applyPendingPlan) {
    const plan = row.pending_plan as PlanId;
    update.plan = plan;
    update.value = PLANS[plan]?.value ?? null;
    update.pending_plan = null;
  }

  const { error } = await admin
    .from("salon_subscriptions")
    .update(update)
    .eq("salon_id", row.salon_id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Renovou ou acabou: a diferença do período anterior, se ficou aberta, não vale mais.
  if (decision.current_period_end || decision.ended) {
    await asaasDropOpenUpgrades(row.asaas_customer_id, row.salon_id);
  }
  return NextResponse.json({ ok: true });
}

async function handleUpgradePayment(event: string | undefined, payment: AsaasWebhookBody["payment"]) {
  const ref = parseUpgradeReference(payment?.externalReference);
  if (!ref || !payment?.customer) return NextResponse.json({ ignored: true });

  const admin = createAdminClient();
  const { data: row, error: readError } = await admin
    .from("salon_subscriptions")
    .select("plan, pending_plan, current_period_end, asaas_subscription_id")
    .eq("salon_id", ref.salonId)
    .eq("asaas_customer_id", payment.customer)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });

  const plan = row && planForUpgradeEvent(row, ref, event);
  if (!row || !plan) return NextResponse.json({ ignored: true });

  const value = PLANS[plan].value;
  const { error } = await admin
    .from("salon_subscriptions")
    .update({ plan, value, pending_plan: null, updated_at: new Date().toISOString() })
    .eq("salon_id", ref.salonId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // As próximas mensalidades passam para o preço do plano. Se o Asaas estiver
  // fora, o 500 faz ele repetir o aviso; erro definitivo (4xx) não adianta repetir.
  if (row.asaas_subscription_id) {
    try {
      await asaasUpdateSubscription(row.asaas_subscription_id, value);
    } catch (e) {
      console.error("[asaas webhook] falha ao mudar o valor da assinatura", e);
      if (!(e instanceof AsaasError) || e.status >= 500) {
        return NextResponse.json({ error: "asaas indisponível" }, { status: 500 });
      }
    }
  }
  return NextResponse.json({ ok: true });
}

function tokenOk(got: string | null): boolean {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN;
  if (!expected || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

type AsaasWebhookBody = {
  event?: string;
  payment?: {
    subscription?: string;
    customer?: string;
    externalReference?: string | null;
    status?: string;
    dueDate?: string;
  };
  subscription?: {
    id?: string;
  };
};
