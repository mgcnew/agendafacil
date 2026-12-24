// Cadastra ou atualiza o webhook do Zulan na conta do Asaas. Chamado pelo
// ligar-asaas.sh, dentro do contêiner do site. Não mexe nos webhooks de outros.
const { ASAAS_BASE_URL: BASE, ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN, SITE } = process.env;
async function api(path, method = "GET", body) {
  const r = await fetch(BASE + path, { method, body: body && JSON.stringify(body), headers: { "content-type": "application/json", access_token: ASAAS_API_KEY } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j.errors ?? "")}`);
  return j;
}
try {
  const url = `${SITE}/api/asaas/webhook`;
  const atual = (await api("/webhooks")).data?.find((w) => w.url === url);
  const dados = {
    name: BASE.includes("sandbox") ? "Zulan — ensaio VPS" : "Zulan",
    url,
    enabled: true,
    interrupted: false,
    apiVersion: 3,
    authToken: ASAAS_WEBHOOK_TOKEN,
    sendType: "SEQUENTIALLY",
    events: [
      "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED",
      "PAYMENT_CHARGEBACK_REQUESTED", "SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED",
    ],
  };
  if (atual) await api(`/webhooks/${atual.id}`, "PUT", dados);
  // O Asaas avisa neste e-mail se a fila parar. É o da própria conta.
  else await api("/webhooks", "POST", { ...dados, email: (await api("/myAccount/commercialInfo")).email });
  console.log(`  ok    webhook ${atual ? "atualizado" : "cadastrado"}: ${url}`);
} catch (e) {
  console.error(`  ERRO  ${e.message}`);
  process.exit(1);
}
