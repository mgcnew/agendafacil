// Auditoria da cobrança, de ponta a ponta, contra o SANDBOX do Asaas.
// Roda dentro do contêiner do site: use ./auditar-cobranca.sh
//
// Cria um dono e um salão fictícios, chama as mesmas ações que os botões da
// tela chamam, paga/atrasa/estorna no sandbox e confere o banco depois que o
// webhook DE VERDADE chega. No fim apaga o que criou.
//
// "simulado" = o aviso foi montado aqui e enviado ao nosso webhook, porque o
// sandbox não deixa avançar o calendário um mês.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const { SITE, API, ANON, ASAAS_BASE_URL: ASAAS, ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN, SUPABASE_SERVICE_ROLE_KEY: SERVICE } = process.env;
if (!ASAAS?.includes("sandbox") || !ASAAS_API_KEY?.startsWith("$aact_hmlg_") || !/^https:\/\/teste\./.test(SITE ?? "")) {
  console.error("Abortado: só roda no ambiente de teste, com o sandbox do Asaas.");
  process.exit(2);
}

let falhas = 0;
const ok = (cond, msg, extra = "") => {
  if (!cond) falhas++;
  console.log(`${cond ? "  ok   " : "  FALHA"} ${msg}${!cond && extra !== "" ? ` → ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
  return cond;
};
const passo = (t) => console.log(`\n${t}`);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };

// O sandbox às vezes responde 500 sem motivo. Tenta de novo, e mostra que tentou.
const TENTATIVAS = 4;
let repetidas = 0;
async function repete(fn, falhou, nome) {
  for (let i = 1; ; i++) {
    const r = await fn();
    if (!falhou(r) || i === TENTATIVAS) return r;
    repetidas++;
    console.log(`  --     o Asaas falhou em "${nome}"; tentando de novo`);
    await dormir(1000);
  }
}
const asaas = (path, method, body) =>
  repete(() => asaasUmaVez(path, method, body), (r) => r.status >= 500, `${method ?? "GET"} ${path.split("/")[1]}`);
async function asaasUmaVez(path, method = "GET", body) {
  const r = await fetch(ASAAS + path, { method, body: body && JSON.stringify(body), headers: { "content-type": "application/json", access_token: ASAAS_API_KEY } });
  return { status: r.status, body: await json(r) };
}
async function supa(path, { method = "GET", body, jwt = SERVICE, headers = {} } = {}) {
  const r = await fetch(API + path, { method, body: body && JSON.stringify(body), headers: { "content-type": "application/json", apikey: jwt === SERVICE ? SERVICE : ANON, authorization: `Bearer ${jwt}`, ...headers } });
  return { status: r.status, body: await json(r) };
}
async function webhook(event, resto, token = ASAAS_WEBHOOK_TOKEN) {
  const headers = { "content-type": "application/json" };
  if (token) headers["asaas-access-token"] = token;
  const r = await fetch(`${SITE}/api/asaas/webhook`, { method: "POST", headers, body: JSON.stringify({ id: `evt_auditoria_${randomBytes(6).toString("hex")}`, event, ...resto }) });
  return { status: r.status, body: await json(r) };
}
function cpf() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (a) => { const r = (a.reduce((s, d, i) => s + d * (a.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  n.push(dv(n)); n.push(dv(n));
  return n.join("");
}
const mais = (iso, meses) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); const u = new Date(Date.UTC(y, m - 1 + meses + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + meses, Math.min(d, u))).toISOString().slice(0, 10); };
const diaBR = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// ── Ações do site ──────────────────────────────────────────────────────────
const manifesto = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node;
const idDa = (nome) => Object.entries(manifesto).find(([, v]) => v.exportedName === nome && v.filename?.includes("assinatura/actions"))?.[0];
let cookie = "";
const acao = (nome, args, comCookie) =>
  repete(() => acaoUmaVez(nome, args, comCookie), (r) => /Tente de novo em instantes/.test(r.error ?? ""), nome);
async function acaoUmaVez(nome, args, comCookie = true) {
  const r = await fetch(`${SITE}/painel/${slug}/configuracoes`, {
    method: "POST", redirect: "manual",
    headers: { "next-action": idDa(nome), "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", origin: SITE, ...(comCookie ? { cookie } : {}) },
    body: JSON.stringify(args),
  });
  const t = await r.text();
  const linha = t.split("\n").find((l) => /^1:\{/.test(l));
  return linha ? JSON.parse(linha.slice(2)) : { semResposta: true, status: r.status, inicio: t.slice(0, 160) };
}

const tela = async () => (await fetch(`${SITE}/painel/${slug}/configuracoes?tab=assinatura`, { headers: { cookie }, redirect: "manual" })).text();

// ── Preparação ─────────────────────────────────────────────────────────────
const marca = Date.now().toString(36);
const slug = `auditoria-${marca}`;
const email = `auditoria-${marca}@example.com`;
const senha = randomBytes(18).toString("base64url");
let usuario, salao, jwt;
const clientes = new Set();
const linha = async () => (await supa(`/rest/v1/salon_subscriptions?salon_id=eq.${salao}&select=*`)).body[0];
const grava = (patch) => supa(`/rest/v1/salon_subscriptions?salon_id=eq.${salao}`, { method: "PATCH", body: patch, headers: { prefer: "return=minimal" } });
const acesso = async () => (await supa("/rest/v1/rpc/salon_access_status", { method: "POST", body: { p_slug: slug }, jwt })).body[0];
const cobrancas = async (sub) => (await asaas(`/subscriptions/${sub}/payments`)).body.data ?? [];
const aberta = (ps) => ps.filter((p) => ["PENDING", "OVERDUE"].includes(p.status)).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
async function espera(cond, seg = 25) {
  let l;
  for (const fim = Date.now() + seg * 1000; Date.now() < fim; await dormir(1000)) { l = await linha(); if (cond(l)) return l; }
  return l;
}

// Número de cartão de teste publicado pelo Asaas; o estorno só existe para cartão e Pix.
const pagaCartao = (id, doc) => asaas(`/payments/${id}/payWithCreditCard`, "POST", {
  creditCard: { holderName: "AUDITORIA ZULAN", number: "5162306219378829", expiryMonth: "05", expiryYear: "2030", ccv: "318" },
  creditCardHolderInfo: { name: "Auditoria Zulan", email, cpfCnpj: doc, postalCode: "01310100", addressNumber: "1", phone: "11999990000" },
});
const diferencas = async (cliente) =>
  ((await asaas(`/payments?customer=${cliente}&limit=100`)).body.data ?? []).filter((p) => p.externalReference?.startsWith("upgrade:") && ["PENDING", "OVERDUE"].includes(p.status));

async function auditar() {
  passo("Preparação");
  const u = await supa("/auth/v1/admin/users", { method: "POST", body: { email, password: senha, email_confirm: true, user_metadata: { full_name: "Auditoria Zulan" } } });
  usuario = u.body.id;
  const s = await supa("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password: senha }, jwt: ANON });
  jwt = s.body.access_token;
  const bruto = `base64-${Buffer.from(JSON.stringify(s.body)).toString("base64url")}`;
  const nome = `sb-${new URL(API).hostname.split(".")[0]}-auth-token`;
  cookie = bruto.length <= 3180 ? `${nome}=${bruto}` : bruto.match(/.{1,3180}/g).map((p, i) => `${nome}.${i}=${p}`).join("; ");
  await supa("/rest/v1/rpc/create_salon", { method: "POST", jwt, body: { p_name: "Auditoria Cobrança", p_slug: slug, p_niche: "neutro", p_theme: {} } });
  salao = (await supa(`/rest/v1/salons?slug=eq.${slug}&select=id`)).body[0]?.id;
  if (!ok(!!usuario && !!jwt && !!salao, "dono e salão fictícios criados", { usuario: u.status, login: s.status, salao })) return;
  let l = await linha();
  ok(l.status === "trialing" && Math.round((new Date(l.trial_ends_at) - Date.now()) / 864e5) === 14, "salão novo começa com 14 dias grátis", l);

  passo("Segurança");
  const falso = { payment: { id: "pay_x", subscription: "sub_x", dueDate: "2026-01-01" } };
  ok((await webhook("PAYMENT_RECEIVED", falso, null)).status === 401, "aviso sem token é recusado");
  ok((await webhook("PAYMENT_RECEIVED", falso, "x".repeat(64))).status === 401, "aviso com token errado é recusado");
  ok((await webhook("PAYMENT_RECEIVED", falso)).body.ignored === true, "assinatura desconhecida é ignorada");
  const semLogin = await acao("createCheckout", [slug, "pro", cpf()], false);
  ok(!semLogin.url, "sem login não gera cobrança", semLogin);
  const outro = await acao("createCheckout", ["demo-salao", "pro", cpf()]);
  ok(!!outro.error && !outro.url, "dono de um salão não mexe na assinatura de outro", outro);
  const direto = await supa(`/rest/v1/salon_subscriptions?salon_id=eq.${salao}`, { method: "PATCH", jwt, body: { status: "active" }, headers: { prefer: "return=representation" } });
  ok((await linha()).status === "trialing", "o dono não consegue se marcar como pago pela API", direto);

  passo("Assinar durante o teste grátis");
  const ruim = await acao("createCheckout", [slug, "pro", "11111111111"]);
  ok(!!ruim.error && !/instantes/.test(ruim.error), `CPF inválido vira mensagem clara: "${ruim.error}"`, ruim);
  ok(!!(await acao("createCheckout", [slug, "max", cpf()])).error, "plano fora de venda não pode ser assinado");
  const doc = cpf();
  let c = await acao("createCheckout", [slug, "pro", doc]);
  if (!ok(!!c.url, "Assinar Pro devolve o link de pagamento", c)) return;
  l = await linha(); clientes.add(l.asaas_customer_id);
  const sub1 = l.asaas_subscription_id;
  let ps = await cobrancas(sub1);
  ok(aberta(ps)?.value === 69.9, "cobrança do Pro é R$ 69,90", ps[0]?.value);
  ok(aberta(ps)?.dueDate === diaBR(l.trial_ends_at), "primeira cobrança só vence no fim do teste grátis", ps[0]?.dueDate);
  ok((await acesso()).has_access, "continua com acesso durante o teste, sem pagar");
  c = await acao("createCheckout", [slug, "basic", doc]);
  l = await linha(); ps = await cobrancas(sub1);
  ok(l.asaas_subscription_id === sub1 && ps.length === 1, "clicar de novo não cria assinatura duplicada", { sub: l.asaas_subscription_id, cobrancas: ps.length });
  ok(aberta(ps)?.value === 39.9 && l.plan === "basic", "trocar para o Básico antes de pagar muda o valor para R$ 39,90", aberta(ps)?.value);

  const fimTeste = l.trial_ends_at;
  await grava({ trial_ends_at: new Date(Date.now() - 864e5).toISOString() });
  ok((await acesso()).has_access, "teste acabou ontem e a 1ª cobrança está em aberto: também tem tolerância");
  await grava({ trial_ends_at: new Date(Date.now() - 4 * 864e5).toISOString() });
  ok(!(await acesso()).has_access, "e ela também acaba em 3 dias");
  await grava({ trial_ends_at: fimTeste });

  passo("Desistir antes de pagar");
  ok((await tela()).includes("Cancelar assinatura"), "a tela mostra a opção de cancelar para quem ainda não pagou");
  let k = await acao("cancelSubscription", [slug]);
  l = await linha();
  ok(k.ok === true && !l.asaas_subscription_id, "dá para cancelar uma assinatura ainda não paga", k);
  await grava({ trial_ends_at: new Date(Date.now() - 864e5).toISOString() });
  ok(!(await acesso()).has_access, "quem não assinou não ganha dias extras depois do teste");
  await grava({ trial_ends_at: fimTeste });
  const semAssinatura = await tela();
  ok(semAssinatura.includes("Escolha") || semAssinatura.includes("Assinar"), "a tela volta a oferecer os planos");
  ok(!semAssinatura.includes("Cancelar assinatura"), "e a opção de cancelar some");
  ok((await acesso()).has_access, "quem desiste não perde o resto do teste grátis", await acesso());
  if (l.asaas_subscription_id) { await asaas(`/subscriptions/${sub1}`, "DELETE"); await espera((x) => !x.asaas_subscription_id); }
  await grava({ status: "trialing" });

  passo("Primeiro pagamento");
  c = await acao("createCheckout", [slug, "basic", doc]);
  l = await linha(); const sub2 = l.asaas_subscription_id;
  ok(!!c.url && !!sub2 && sub2 !== sub1, "assina de novo depois de desistir", c);
  const pg1 = aberta(await cobrancas(sub2));
  const conf = await asaas(`/sandbox/payment/${pg1.id}/confirm`, "POST", {});
  l = await espera((x) => x.status === "active");
  ok(l.status === "active", `pagamento no Asaas ativa o salão (${conf.body.status})`, l.status);
  const fim1 = l.current_period_end;
  ok(fim1 && diaBR(fim1) === mais(pg1.dueDate, 1), "período pago vai até um mês depois do vencimento", { venc: pg1.dueDate, fim: fim1 });
  await dormir(1500);
  await webhook("PAYMENT_RECEIVED", { payment: { id: pg1.id, subscription: sub2, dueDate: pg1.dueDate } });
  ok((await linha()).current_period_end === fim1, "aviso repetido não dá mês a mais");
  ok(!!(await acao("createCheckout", [slug, "pro", doc])).error, "quem já está ativo não assina duas vezes");

  passo("Troca de plano");
  const cliente = l.asaas_customer_id;
  const valorAssinatura = async () => (await asaas(`/subscriptions/${sub2}`)).body.value;
  const esperaValor = async (v) => { for (let i = 0; i < 10; i++) { if ((await valorAssinatura()) === v) return true; await dormir(1000); } return false; };
  let t = await acao("changePlan", [slug, "pro"]);
  let dif = await diferencas(cliente);
  ok(!!t.url && (await linha()).plan === "basic", "subir para o Pro pede o pagamento da diferença, e não libera antes", t);
  ok(dif.length === 1 && dif[0].value === 30, "mês inteiro pela frente: a diferença é R$ 30,00", dif.map((p) => p.value));
  const t2 = await acao("changePlan", [slug, "pro"]);
  ok(t2.url === t.url && (await diferencas(cliente)).length === 1, "clicar de novo devolve a mesma cobrança", t2);
  await webhook("PAYMENT_CONFIRMED", { payment: { id: "pay_x", customer: "cus_outro", externalReference: dif[0].externalReference } });
  ok((await linha()).plan === "basic", "pagamento de outro cliente não libera o plano (simulado)");
  const pgDif = await pagaCartao(dif[0].id, doc);
  l = await espera((x) => x.plan === "pro");
  ok(l.plan === "pro" && l.current_period_end === fim1, `pagou a diferença (${pgDif.body.status}), o Pro libera e a renovação não muda de data`, l);
  ok(await esperaValor(69.9), "as próximas mensalidades passam para R$ 69,90");
  await asaas(`/payments/${dif[0].id}/refund`, "POST", {});
  l = await espera((x) => x.plan === "basic");
  ok(l.plan === "basic" && l.status === "active" && (await esperaValor(39.9)), "estornar a diferença volta ao Básico sem cancelar a assinatura", l);
  await acao("changePlan", [slug, "pro"]);
  dif = await diferencas(cliente);
  const refDif = dif[0]?.externalReference;
  if (dif[0]) await asaas(`/sandbox/payment/${dif[0].id}/confirm`, "POST", {});
  l = await espera((x) => x.plan === "pro");
  ok(l.plan === "pro" && (await esperaValor(69.9)), "dá para subir de novo depois do estorno", l.plan);
  t = await acao("changePlan", [slug, "basic"]);
  l = await linha();
  ok(t.mode === "downgrade" && l.plan === "pro" && l.pending_plan === "basic", "descer para o Básico fica agendado", t);
  await webhook("PAYMENT_RECEIVED", { payment: { id: "pay_x", customer: cliente, externalReference: refDif } });
  await webhook("PAYMENT_RECEIVED", { payment: { id: pg1.id, subscription: sub2, dueDate: pg1.dueDate } });
  l = await linha();
  ok(l.plan === "pro" && l.pending_plan === "basic", "2º aviso do cartão (30 dias depois) não antecipa a descida de plano (simulado)", { plano: l.plan, agendado: l.pending_plan });
  await grava({ plan: "pro", pending_plan: "basic", value: 69.9 });
  t = await acao("changePlan", [slug, "pro"]);
  ok(t.mode === "canceled" && !(await linha()).pending_plan && (await asaas(`/subscriptions/${sub2}`)).body.value === 69.9, "dá para desistir da descida, e o valor volta", t);
  await acao("changePlan", [slug, "basic"]);

  passo("Renovação mensal");
  const venc2 = mais(pg1.dueDate, 1), venc3 = mais(pg1.dueDate, 2);
  const recorrente = (await asaas(`/subscriptions/${sub2}`)).body;
  ok(recorrente.cycle === "MONTHLY" && recorrente.status === "ACTIVE" && recorrente.nextDueDate >= venc2, `o Asaas vai cobrar todo mês; próxima em ${recorrente.nextDueDate}`, recorrente);
  await webhook("PAYMENT_CONFIRMED", { payment: { id: "pay_aud2", subscription: sub2, dueDate: venc2 } });
  l = await linha();
  ok(l.status === "active" && diaBR(l.current_period_end) === mais(venc2, 1), "2ª mensalidade paga estende mais um mês (simulado)", l.current_period_end);
  ok(l.plan === "basic" && !l.pending_plan && Number(l.value) === 39.9, "a descida agendada vale a partir da renovação (simulado)", { plano: l.plan, valor: l.value });

  await webhook("PAYMENT_RECEIVED", { payment: { id: "pay_x", customer: cliente, externalReference: refDif } });
  ok((await linha()).plan === "basic", "2º aviso da diferença do mês passado não dá o Pro de graça (simulado)");
  t = await acao("changePlan", [slug, "pro"]);
  ok(!!t.url && (await diferencas(cliente)).length === 1, "mês novo gera uma diferença nova", t);

  passo("Atraso");
  await webhook("PAYMENT_OVERDUE", { payment: { id: "pay_aud1", subscription: sub2, dueDate: pg1.dueDate } });
  ok((await linha()).status === "active", "aviso velho de atraso não derruba quem está em dia (simulado)");
  await webhook("PAYMENT_OVERDUE", { payment: { id: "pay_aud3", subscription: sub2, dueDate: venc3 } });
  l = await linha();
  ok(l.status === "past_due", "3ª mensalidade vencida deixa como pagamento pendente (simulado)", l.status);
  const vencido = (dias) => new Date(Date.now() - dias * 864e5).toISOString();
  const fimAntes = l.current_period_end;
  await grava({ current_period_end: vencido(2.9) });
  let a = await acesso();
  ok(a.has_access && a.effective_plan === l.plan, "atrasado há menos de 3 dias, o painel continua aberto no mesmo plano", a);
  ok((await tela()).includes("O painel continua liberado até"), "e um aviso diz até quando");
  await grava({ current_period_end: vencido(3.1) });
  a = await acesso();
  ok(!a.has_access && !a.effective_plan, "passados os 3 dias, o painel fica bloqueado", a);
  const bloqueio = await tela();
  ok(bloqueio.includes("pausado por falta de pagamento") && bloqueio.includes("Cancelar assinatura"), "a tela de bloqueio explica o motivo e deixa cancelar");
  await grava({ current_period_end: fimAntes });
  await webhook("PAYMENT_RECEIVED", { payment: { id: "pay_aud2", subscription: sub2, dueDate: venc2 } });
  l = await linha();
  ok(l.status === "past_due", "2º aviso do cartão do mês ANTERIOR não libera quem está devendo (simulado)", l.status);
  await grava({ status: "past_due" });
  await webhook("PAYMENT_RECEIVED", { payment: { id: "pay_aud3", subscription: sub2, dueDate: venc3 } });
  l = await linha();
  ok(l.status === "active" && diaBR(l.current_period_end) === mais(venc3, 1), "pagar a mensalidade atrasada libera de novo (simulado)", l);

  ok((await diferencas(cliente)).length === 0, "renovou: a diferença que ficou sem pagar é apagada");

  passo("Cancelar e voltar");
  k = await acao("cancelSubscription", [slug]);
  l = await espera((x) => x.status === "canceled");
  ok(k.ok === true && !!k.accessUntil && l.status === "canceled", "cancelar funciona e informa até quando há acesso", k);
  ok((await acesso()).has_access, "quem cancelou usa até o fim do período pago");
  const s2 = await asaas(`/subscriptions/${sub2}`);
  ok((s2.body.deleted === true || s2.status === 404) && !aberta(await cobrancas(sub2)), "não sobra nenhuma cobrança em aberto no Asaas", s2.body?.status);
  const fimPago = l.current_period_end;
  c = await acao("createCheckout", [slug, "pro", doc]);
  l = await linha(); const sub3 = l.asaas_subscription_id;
  const pg3 = aberta(await cobrancas(sub3));
  ok(!!c.url && pg3?.dueDate === diaBR(fimPago), "quem volta só paga de novo no fim do período pago", { venc: pg3?.dueDate, fim: diaBR(fimPago) });
  ok(l.plan === "basic" && l.pending_plan === "pro" && pg3?.value === 69.9, "cancelar o Básico e voltar como Pro não libera o Pro antes de pagar", { plano: l.plan, agendado: l.pending_plan });

  passo("Atraso real no Asaas");
  await grava({ current_period_end: null, trial_ends_at: new Date(Date.now() - 864e5).toISOString(), status: "past_due" });
  await grava({ status: "trialing" });
  const atr = await asaas(`/sandbox/payment/${pg3.id}/overdue`, "POST", {});
  if (atr.status === 200) {
    l = await espera((x) => x.status === "past_due");
    ok(l.status === "past_due", "o Asaas avisou o vencimento e o salão ficou pendente", l.status);
  } else console.log(`  --     o sandbox não aceitou forçar o vencimento (${atr.status})`);
  k = await acao("createCheckout", [slug, "pro", doc]);
  ok(!!k.url, "quem está devendo recebe o link da cobrança em aberto", k);

  passo("Banco falhou ao guardar a assinatura");
  await grava({ asaas_subscription_id: null, status: "trialing" });
  const cartao = await pagaCartao(pg3.id, doc);
  ok(cartao.status === 200, `pagamento com cartão de teste (${cartao.body.status})`, cartao.body);
  l = await espera((x) => x.status === "active", 20);
  ok(l.status === "active" && l.asaas_subscription_id === sub3, "mesmo assim o pagamento encontra o salão certo", { status: l.status, sub: l.asaas_subscription_id });
  if (l.status !== "active") await grava({ status: "active", asaas_subscription_id: sub3, current_period_end: new Date(Date.now() + 30 * 864e5).toISOString() });

  const rec = (await asaas(`/subscriptions/${sub3}`)).body;
  console.log(`  info   depois de pagar com cartão, a assinatura fica: forma ${rec.billingType}, cartão guardado: ${rec.creditCard?.creditCardNumber ? "sim" : "não"}, próxima ${rec.nextDueDate}`);

  passo("Estorno");
  const est = await asaas(`/payments/${pg3.id}/refund`, "POST", {});
  l = await espera((x) => x.status === "canceled");
  ok(l.status === "canceled" && !l.asaas_subscription_id, `estorno no Asaas cancela a assinatura (${est.status})`, est.body?.errors ?? l.status);
  ok(!(await acesso()).has_access, "depois do estorno o acesso acaba na hora");
  const s3 = await asaas(`/subscriptions/${sub3}`);
  ok(s3.body.deleted === true || s3.status === 404, "e o Asaas para de cobrar", s3.body?.status);
}

try {
  await auditar();
} catch (e) {
  falhas++;
  console.log("  FALHA  o roteiro parou:", e?.stack ?? e);
} finally {
  passo("Limpeza");
  for (const c of clientes) if (c) await asaas(`/customers/${c}`, "DELETE");
  if (salao) await supa(`/rest/v1/salons?id=eq.${salao}&slug=eq.${slug}`, { method: "DELETE" });
  if (usuario) await supa(`/auth/v1/admin/users/${usuario}`, { method: "DELETE" });
  const resto = salao ? (await supa(`/rest/v1/salons?slug=eq.${slug}&select=id`)).body.length : 0;
  ok(resto === 0, "salão e dono fictícios apagados");
  const w = (await asaas("/webhooks")).body.data?.find((x) => x.url === `${SITE}/api/asaas/webhook`);
  ok(w?.enabled && !w.interrupted, "a fila de avisos do Asaas continua ativa", w);
}
if (repetidas) console.log(`\n${repetidas} chamada(s) repetida(s) por falha do próprio sandbox.`);
console.log(falhas ? `\n${falhas} falha(s).` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
