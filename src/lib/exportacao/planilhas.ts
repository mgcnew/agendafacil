import type { Tables } from "@/lib/database.types";

/** Tabela nova, ainda fora dos tipos gerados (20261229_saldo_e_sinal.sql). */
type SaldoDaCliente = {
  client_id: string;
  amount: number;
  kind: string;
  payment_method: string | null;
  note: string | null;
  created_at: string;
};

/** Tudo o que sai na exportação. Sempre de um salão só. */
export type DadosDoSalao = {
  clients: Tables<"clients">[];
  appointments: Tables<"appointments">[];
  appointment_services: Tables<"appointment_services">[];
  services: Tables<"services">[];
  service_categories: Tables<"service_categories">[];
  products: Tables<"products">[];
  stock_movements: Tables<"stock_movements">[];
  client_packages: Tables<"client_packages">[];
  client_package_items: Tables<"client_package_items">[];
  client_credit_entries: SaldoDaCliente[];
  cash_transactions: Tables<"cash_transactions">[];
  package_redemptions: Tables<"package_redemptions">[];
  commission_payments: Tables<"commission_payments">[];
  fixed_costs: Tables<"fixed_costs">[];
  salon_members: Tables<"salon_members">[];
  club_subscriptions: Tables<"club_subscriptions">[];
  club_cycles: Tables<"club_cycles">[];
  club_cycle_items: Tables<"club_cycle_items">[];
  club_usages: Tables<"club_usages">[];
  queue_days: Tables<"queue_days">[];
  queue_tickets: Tables<"queue_tickets">[];
  queue_ticket_services: Tables<"queue_ticket_services">[];
  client_anamnesis: Tables<"client_anamnesis">[];
  client_allergies: Tables<"client_allergies">[];
  client_service_notes: Tables<"client_service_notes">[];
};

type Celula = string | number | boolean | null | undefined;
export type Planilha = { nome: string; linhas: number; texto: string };

const FUSO = "America/Sao_Paulo";
const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: FUSO }) : "");
const hora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }) : "";
const diaHora = (iso: string | null) => (iso ? `${dia(iso)} ${hora(iso)}` : "");
/** Coluna `date`, sem fuso: converter por Date voltaria um dia. */
const soData = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const dinheiro = (v: number | null) => (v == null ? "" : Number(v).toFixed(2).replace(".", ","));

const de = (mapa: Record<string, string>) => (v: string | null) => (v ? (mapa[v] ?? v) : "");
const situacao = de({
  pending: "Pendente", confirmed: "Confirmado", in_progress: "Em atendimento",
  completed: "Concluído", cancelled: "Cancelado", no_show: "Faltou",
});
const pagamento = de({
  dinheiro: "Dinheiro", pix: "Pix", credito: "Crédito", debito: "Débito", cartao: "Cartão",
  split: "Dividido", saldo: "Saldo da cliente", sinal: "Sinal", clube: "Clube", pacote: "Pacote",
});
const uso = de({ service: "Atendimento", no_show: "Falta", late_cancel: "Cancelamento em cima da hora" });
const senha = de({ waiting: "Esperando", called: "Chamada", serving: "Em atendimento", done: "Atendida", left: "Desistiu", no_show: "Não apareceu", removed: "Encerrada" });
const pacote = de({ active: "Ativo", completed: "Concluído", expired: "Vencido", cancelled: "Cancelado" });
const cargo = de({ owner: "Dono", manager: "Gerente", professional: "Profissional", receptionist: "Recepção" });
const saldo = de({
  deposit: "Depósito", change: "Troco", use: "Uso", refund: "Devolução", reversal: "Estorno",
  charge_reversal: "Estorno de cobrança", signal_payment: "Sinal pago", signal_credit: "Sinal virou saldo",
  signal_undo: "Sinal desfeito", signal_excess: "Sobra do sinal",
});
const estoque = de({ in: "Entrada", out: "Saída", adjustment: "Ajuste" });

/**
 * Texto digitado por qualquer pessoa (a cliente escreve o próprio nome no
 * agendamento) não pode virar fórmula ao abrir no Excel. Número negativo e
 * telefone com + são seguros e ficam como estão.
 */
export function celula(v: Celula): string {
  if (v == null) return "";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  let t = String(v);
  if (/^[=@\t\r]/.test(t) || (/^[+-]/.test(t) && !/^[+-][\d\s().,-]*$/.test(t))) t = `'${t}`;
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV com ";" e BOM: abre direto no Excel em português. */
function planilha(nome: string, titulos: string[], linhas: Celula[][]): Planilha {
  const texto = "\uFEFF" + [titulos, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";
  return { nome: `${nome}.csv`, linhas: linhas.length, texto };
}

function agrupa<T>(itens: T[], chave: (t: T) => string | null): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of itens) {
    const k = chave(i);
    if (k) m.set(k, [...(m.get(k) ?? []), i]);
  }
  return m;
}

const porData = <T>(itens: T[], campo: (t: T) => string | null) =>
  [...itens].sort((a, b) => (campo(a) ?? "").localeCompare(campo(b) ?? ""));

export function montarPlanilhas(d: DadosDoSalao): Planilha[] {
  const clientes = new Map(d.clients.map((c) => [c.id, c]));
  const equipe = new Map(d.salon_members.map((m) => [m.id, m.display_name ?? ""]));
  const categorias = new Map(d.service_categories.map((c) => [c.id, c.name]));
  const produtos = new Map(d.products.map((p) => [p.id, p.name]));
  const agendamentos = new Map(d.appointments.map((a) => [a.id, a]));
  const pacotes = new Map(d.client_packages.map((p) => [p.id, p]));
  const servicosDe = agrupa(d.appointment_services, (s) => s.appointment_id);
  const itensDe = agrupa(d.client_package_items, (i) => i.client_package_id);
  const assinaturas = new Map(d.club_subscriptions.map((s) => [s.id, s]));
  const meses = new Map(d.club_cycles.map((c) => [c.id, c]));
  const itensDoMes = new Map(d.club_cycle_items.map((i) => [i.id, i]));
  const diasDaFila = new Map(d.queue_days.map((q) => [q.id, q.day]));
  const servicosDaSenha = agrupa(d.queue_ticket_services, (s) => s.ticket_id);
  const saldoDe = agrupa(d.client_credit_entries, (e) => e.client_id);

  const nome = (id: string | null) => (id ? (clientes.get(id)?.full_name ?? "") : "");
  const fone = (id: string | null) => (id ? (clientes.get(id)?.phone ?? "") : "");
  const prof = (id: string | null) => (id ? (equipe.get(id) ?? "") : "");

  return [
    planilha(
      "clientes",
      ["Nome", "Telefone", "E-mail", "Nascimento", "CEP", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF",
        "Como conheceu", "Observações", "Saldo", "Não quer WhatsApp", "Cadastro em"],
      [...d.clients].sort((a, b) => a.full_name.localeCompare(b.full_name, "pt-BR")).map((c) => [
        c.full_name, c.phone, c.email, soData(c.birth_date), c.cep, c.street, c.street_number, c.complement,
        c.neighborhood, c.city, c.state, c.referral_source, c.notes,
        dinheiro((saldoDe.get(c.id) ?? []).reduce((s, e) => s + Math.round(Number(e.amount) * 100), 0) / 100),
        c.whatsapp_opt_out, dia(c.created_at),
      ]),
    ),
    planilha(
      "agendamentos",
      ["Data", "Início", "Fim", "Cliente", "Telefone", "Profissional", "Serviços", "Situação", "Total",
        "Pago por Clube ou pacote", "Pagamento", "Em domicílio", "Endereço", "Observações"],
      porData(d.appointments, (a) => a.starts_at).map((a) => [
        dia(a.starts_at), hora(a.starts_at), hora(a.ends_at), nome(a.client_id), fone(a.client_id), prof(a.member_id),
        (servicosDe.get(a.id) ?? []).map((s) => s.name).join(" + "), situacao(a.status), dinheiro(a.total_price),
        Number(a.covered_amount) ? dinheiro(a.covered_amount) : "", pagamento(a.payment_method), a.service_mode === "home", a.home_address, a.notes,
      ]),
    ),
    planilha(
      "servicos",
      ["Categoria", "Serviço", "Descrição", "Duração (min)", "Preço", "Comissão (%)", "Ativo"],
      d.services.map((s) => [
        s.category_id ? categorias.get(s.category_id) : "", s.name, s.description, s.duration_min,
        dinheiro(s.price), dinheiro(s.commission_percent), s.is_active,
      ]),
    ),
    planilha(
      "pacotes",
      ["Cliente", "Telefone", "Pacote", "Serviço", "Total", "Usados", "Valor do pacote", "Comprado em", "Vence em", "Situação"],
      porData(d.client_packages, (p) => p.purchased_at).flatMap((p) => {
        const itens = itensDe.get(p.id) ?? [];
        const linha = (servico: Celula, total: Celula, usados: Celula) => [
          nome(p.client_id), fone(p.client_id), p.name, servico, total, usados, dinheiro(p.price),
          dia(p.purchased_at), dia(p.expires_at), pacote(p.status),
        ];
        return itens.length ? itens.map((i) => linha(i.name, i.total, i.used)) : [linha("", "", "")];
      }),
    ),
    planilha(
      "clube-mensalidades",
      ["Pago em", "Cliente", "Telefone", "Plano", "Valor", "Pagamento", "De", "Renova em", "Assinatura"],
      porData(d.club_cycles, (c) => c.paid_at).map((c) => {
        const s = assinaturas.get(c.subscription_id);
        return [
          dia(c.paid_at), nome(s?.client_id ?? null), fone(s?.client_id ?? null), c.plan_name, dinheiro(c.price), pagamento(c.payment_method),
          soData(c.starts_on), soData(c.renews_on), s?.status === "cancelled" ? "Cancelada" : "Ativa",
        ];
      }),
    ),
    planilha(
      "clube-usos",
      ["Data", "Cliente", "Plano", "Serviço", "Motivo", "Devolvido"],
      porData(d.club_usages, (u) => u.used_on).map((u) => {
        const item = itensDoMes.get(u.cycle_item_id);
        const mes = item && meses.get(item.cycle_id);
        return [
          soData(u.used_on), nome((mes && assinaturas.get(mes.subscription_id)?.client_id) ?? null), mes?.plan_name, item?.name, uso(u.reason), !!u.reverted_at,
        ];
      }),
    ),
    planilha(
      "fila-de-senhas",
      ["Dia", "Senha", "Nome", "Telefone", "Serviços", "Profissional", "Chegou", "Chamada", "Começou", "Terminou", "Situação"],
      porData(d.queue_tickets, (t) => t.created_at).map((t) => [
        soData(diasDaFila.get(t.day_id) ?? null), t.number, t.name, t.phone,
        [...(servicosDaSenha.get(t.id) ?? [])].sort((a, b) => a.position - b.position).map((s) => s.name).join(" + "),
        prof(t.called_member_id ?? t.member_id), hora(t.created_at), hora(t.called_at), hora(t.started_at), hora(t.ended_at), senha(t.state),
      ]),
    ),
    planilha(
      "saldo-das-clientes",
      ["Data", "Cliente", "Tipo", "Valor", "Pagamento", "Observação"],
      porData(d.client_credit_entries, (e) => e.created_at).map((e) => [
        diaHora(e.created_at), nome(e.client_id), saldo(e.kind), dinheiro(e.amount), pagamento(e.payment_method), e.note,
      ]),
    ),
    planilha(
      "caixa",
      ["Data", "Tipo", "Categoria", "Descrição", "Valor", "Pagamento", "Cliente", "Profissional"],
      porData(d.cash_transactions, (t) => t.created_at).map((t) => [
        diaHora(t.created_at), t.type === "income" ? "Entrada" : "Saída", t.category, t.description, dinheiro(t.amount),
        pagamento(t.payment_method),
        nome(t.appointment_id ? (agendamentos.get(t.appointment_id)?.client_id ?? null) : null), prof(t.member_id),
      ]),
    ),
    planilha(
      "comissoes",
      ["Data", "Profissional", "Cliente", "Serviço", "Valor", "Percentual", "Comissão"],
      // Mesma regra do Financeiro: serviço de atendimento concluído e uso de pacote.
      porData(
        [
          ...d.appointment_services.flatMap((s) => {
            const a = agendamentos.get(s.appointment_id);
            return a?.status === "completed" && Number(s.commission_amount)
              ? [{ em: a.starts_at, membro: a.member_id, cliente: a.client_id, servico: s.name, valor: s.price, pct: s.commission_percent, comissao: s.commission_amount }]
              : [];
          }),
          ...d.package_redemptions.flatMap((r) => {
            const p = pacotes.get(r.client_package_id);
            return Number(r.commission_amount)
              ? [{ em: r.used_at, membro: r.member_id, cliente: p?.client_id ?? null, servico: `Pacote: ${p?.name ?? ""}`, valor: null, pct: null, comissao: r.commission_amount }]
              : [];
          }),
        ],
        (c) => c.em,
      ).map((c) => [dia(c.em), prof(c.membro), nome(c.cliente), c.servico, dinheiro(c.valor), dinheiro(c.pct), dinheiro(c.comissao)]),
    ),
    planilha(
      "pagamentos-de-comissao",
      ["Pago em", "Profissional", "Valor", "De", "Até", "Observação"],
      porData(d.commission_payments, (p) => p.created_at).map((p) => [
        dia(p.created_at), prof(p.member_id), dinheiro(p.amount), soData(p.period_start), soData(p.period_end), p.notes,
      ]),
    ),
    planilha(
      "contas-fixas",
      ["Nome", "Tipo", "Valor", "Dia do vencimento", "Ativa"],
      d.fixed_costs.map((f) => [f.name, f.type === "revenue" ? "Receita" : "Despesa", dinheiro(f.amount), f.due_day, f.is_active]),
    ),
    planilha(
      "produtos",
      ["Produto", "Código", "Unidade", "Quantidade", "Mínimo", "Custo", "Venda", "Para revenda", "Ativo"],
      d.products.map((p) => [
        p.name, p.sku, p.unit, String(p.quantity).replace(".", ","), String(p.min_quantity ?? "").replace(".", ","),
        dinheiro(p.cost_price), dinheiro(p.sale_price), p.is_resale, p.is_active,
      ]),
    ),
    planilha(
      "movimentos-de-estoque",
      ["Data", "Produto", "Tipo", "Quantidade", "Motivo"],
      porData(d.stock_movements, (m) => m.created_at).map((m) => [
        diaHora(m.created_at), produtos.get(m.product_id), estoque(m.type), String(m.quantity).replace(".", ","), m.reason,
      ]),
    ),
    planilha(
      "equipe",
      ["Nome", "Cargo", "Comissão (%)", "Ativo"],
      d.salon_members.map((m) => [m.display_name, cargo(m.role), dinheiro(m.commission_percent), m.is_active]),
    ),
    planilha(
      "fichas-de-anamnese",
      ["Cliente", "Telefone", "Gestante", "Amamentando", "Diabetes", "Hipertensão", "Problema cardíaco", "Epilepsia",
        "Tireoide", "Problema de coagulação", "Tratamento de câncer", "Alergias", "Medicamentos", "Procedimentos recentes",
        "Pele e cabelo", "Observações", "Autorizou o uso", "Autorizado por", "Autorizado em", "Atualizada em"],
      d.client_anamnesis.map((a) => [
        nome(a.client_id), fone(a.client_id), a.is_pregnant, a.is_breastfeeding, a.has_diabetes, a.has_hypertension,
        a.has_heart_condition, a.has_epilepsy, a.has_thyroid, a.has_coagulation_issue, a.has_cancer_treatment,
        a.allergies, a.medications, a.recent_procedures, a.skin_hair_notes, a.general_notes, a.consent_given,
        a.consent_name, dia(a.consent_at), dia(a.updated_at),
      ]),
    ),
    planilha(
      "alergias",
      ["Cliente", "Substância", "Categoria", "Reação", "Gravidade", "Percebida em", "Arquivada em"],
      d.client_allergies.map((a) => [
        nome(a.client_id), a.substance, a.category, a.reaction, a.severity, soData(a.noticed_on), dia(a.archived_at),
      ]),
    ),
    planilha(
      "historico-tecnico",
      ["Data", "Cliente", "Profissional", "Serviço", "Produtos usados", "Teve reação", "Reação", "Observações"],
      porData(d.client_service_notes, (n) => n.performed_on).map((n) => [
        soData(n.performed_on), nome(n.client_id), prof(n.member_id), n.service_label, n.products, n.had_reaction,
        n.reaction, n.notes,
      ]),
    ),
  ];
}

export function leiaMe(salao: string, planilhas: Planilha[], fotos: number, falhas: string[], agora: Date): string {
  return [
    `Dados do salão ${salao}`,
    `Exportado do Zulan em ${diaHora(agora.toISOString())} (horário de Brasília)`,
    "",
    "Abra os arquivos .csv no Excel ou no Google Planilhas.",
    "",
    ...planilhas.map((p) => `- ${p.nome}: ${p.linhas} ${p.linhas === 1 ? "linha" : "linhas"}`),
    `- fotos: ${fotos} ${fotos === 1 ? "arquivo" : "arquivos"}`,
    ...(falhas.length ? ["", "Estas fotos não puderam ser baixadas:", ...falhas.map((f) => `- ${f}`)] : []),
    "",
    "Não entram: configurações do salão, campanhas e mensagens do WhatsApp.",
    "",
    "ATENÇÃO: há dados pessoais e de saúde das suas clientes. Guarde em um computador com senha",
    "e não envie a ninguém. Pela LGPD, o salão é o responsável por esses dados.",
    "",
  ].join("\r\n");
}
