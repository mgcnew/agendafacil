/**
 * Traduz erro do Postgres em frase de dono de salão — e, quando não souber
 * traduzir, grita no console.
 *
 * Existe por um bug de dois dias: um `grant` faltando derrubava toda escrita em
 * `clients`, e a tela só dizia "Não foi possível salvar. Tente novamente.". A
 * mensagem estava certa em tom e errada em consequência — engolir `error.code`
 * transformou uma causa de uma linha em investigação de log de servidor.
 *
 * Quem chama continua decidindo o texto padrão; isto só cobre os códigos que o
 * usuário consegue provocar sozinho e garante o rastro dos demais.
 */
export function mensagemErro(
  error: { code?: string; message?: string } | null | undefined,
  padrao: string,
  /** Traduções específicas da tela, por código do Postgres. */
  porCodigo?: Record<string, string>,
): string {
  if (!error) return padrao;

  const especifica = error.code ? porCodigo?.[error.code] : undefined;
  if (especifica) return especifica;

  // Erro que não previmos. O usuário vê a frase neutra; o console guarda o
  // suficiente pra descobrir a causa sem abrir o log do banco.
  console.error("[supabase]", error.code ?? "sem_codigo", error.message ?? error);
  return padrao;
}

/** Violação de unicidade — no nosso schema, quase sempre telefone repetido. */
export const DUPLICADO = "23505";

/**
 * Violação de CHECK. Hoje só um pode chegar na tela do dono: o telefone
 * inválido em `clients`. Sem traduzir, quem tentar editar uma das fichas
 * antigas com telefone quebrado leva um "não foi possível salvar" e não tem
 * como adivinhar que o problema é um campo que ele nem tocou.
 */
export const REGRA_VIOLADA = "23514";

/**
 * Exceções que as funções do caixa levantam por nome (`raise exception
 * 'session_closed'`). O PostgREST devolve isso como `message`, e as telas
 * mostravam o texto cru: a dona do salão lia "session_closed" na cara dela.
 */
const CAIXA: Record<string, string> = {
  tx_not_found: "Essa movimentação não existe mais — atualize a página.",
  session_closed: "Esse caixa já foi fechado. Reabra antes de estornar.",
  forbidden: "Você não tem permissão para isso.",
  "not authorized": "Você não tem permissão para isso.",
  session_open: "Já existe um caixa aberto.",
  not_found: "Não encontramos esse registro — atualize a página.",
  muitas_sugestoes:
    "Você já mandou várias sugestões hoje. Continue amanhã — vamos ler todas.",
  titulo_vazio: "Escreva um título.",
  texto_vazio: "Escreva o texto.",
  nao_encontrado: "Esse item não existe mais — atualize a página.",
  cash_closed: "O caixa está fechado. Abra o caixa e tente de novo.",
  already_finalized: "Esse atendimento já foi cobrado. Se precisar refazer, estorne no Caixa primeiro.",
  invalid_amount: "Confira o valor.",
  invalid_method: "Escolha a forma de pagamento.",
  credit_insufficient: "A cliente não tem esse saldo. Atualize a página e confira.",
  credit_exceeds: "O saldo usado passa do valor da conta. Atualize a página e confira.",
  credit_spent: "Não dá para desfazer: a cliente já usou esse saldo.",
  credit_no_client: "Esse agendamento não tem ficha de cliente.",
  change_only_cash: "Guardar troco só vale para pagamento em dinheiro.",
  split_mismatch: "A divisão não bate com o valor que falta. Atualize a página e confira.",
  deposit_exists: "Esse agendamento já tem um sinal pago.",
  deposit_too_high: "O sinal não pode ser maior que o valor do agendamento.",
  deposit_not_open: "Só dá para registrar sinal em agendamento que ainda vai acontecer.",
  deposit_no_client: "Esse agendamento não tem ficha de cliente.",
  deposit_settled: "Esse sinal já foi usado ou já teve um destino. Resolva pelo agendamento.",
  client_has_credit: "Essa cliente tem saldo ou sinal pago. Devolva ou use o valor antes de remover.",
  coverage_changed: "O saldo do Clube ou do pacote mudou agora há pouco. Feche, abra de novo e confira.",
  coverage_has_cash: "Esse atendimento teve pagamento. Estorne pelo Caixa.",
  club_disabled: "O Clube ainda não está ligado para este salão.",
  club_exists: "Essa cliente já tem uma assinatura ativa.",
  club_cancelled: "Essa assinatura foi cancelada. Faça uma nova.",
  club_too_early: "Esse mês já está pago. Dá para renovar a partir de 15 dias antes do vencimento.",
  club_used: "A cliente já usou o plano neste mês. Devolva os usos antes de estornar a mensalidade.",
  club_newer_cycle: "Existe uma mensalidade mais nova. Estorne ela primeiro.",
  club_usage_service: "Esse uso é de um atendimento concluído. Desfaça a conclusão pela agenda.",
  client_has_club: "Essa cliente tem um mês do Clube pago em vigor. Espere vencer antes de remover.",
  plan_without_items: "Coloque pelo menos um serviço no plano.",
  reward_invalid: "Essa recompensa não é desta cliente.",
  reward_used: "Essa recompensa já foi usada.",
  reward_expired: "Essa recompensa venceu.",
  reward_service_missing: "O serviço grátis da recompensa não está neste atendimento.",
};

/**
 * Traduz o erro que veio de um `throw` de RPC. Aceita tanto as exceções por
 * nome quanto as que já vêm escritas em português (o banco tem das duas).
 */
export function mensagemRpc(e: unknown, padrao: string): string {
  const msg = (e as { message?: string } | null)?.message?.trim();
  if (!msg) return padrao;
  const conhecida = CAIXA[msg];
  if (conhecida) return conhecida;
  // Já em português (termina com ponto e tem espaço) — o banco escreve várias
  // assim, e reescrevê-las aqui só faria a mensagem envelhecer em dois lugares.
  if (/\s/.test(msg) && /[.!?]$/.test(msg) && !/^[a-z_]+$/.test(msg)) return msg;
  console.error("[rpc]", msg);
  return padrao;
}
