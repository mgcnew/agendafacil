# Clube de assinatura: plano da versão 1

> Plano de 31/12/2026, aprovado e programado na migração `20270101_clube_e_cobertura.sql`. Em `appointments`, a coluna
> se chama `covered_amount`, porque também vale para pacote.

## Objetivo

O salão vende um plano mensal (ex.: 4 cortes por R$ 100, segunda a quinta). O dono sabe quanto sobra, o
profissional vê na agenda quem é assinante e o cliente consulta o próprio saldo.

**Fica fora da versão 1:** cobrança automática, venda pelo link público, plano família, saldo que acumula,
restrição por faixa de horário e divisão da mensalidade em "pote".

## 1. Regras

| Assunto | Regra |
|---|---|
| Mês do plano | Começa no dia do pagamento e vai até o mesmo dia do mês seguinte (31 vira o último dia) |
| Renovar antes de vencer | O novo mês começa quando o atual termina; o cliente não perde dias |
| Atrasou | O benefício para. Atendimentos saem a preço normal até pagar, e o mês recomeça na data do pagamento |
| Saldo | Não acumula para o mês seguinte |
| Qual mês conta | O da **data do atendimento**, não o da data em que foi agendado |
| Fora dos dias do plano | O cliente pode agendar, mas paga o preço normal. O link avisa antes de confirmar |
| Acabaram os usos | Igual: pode agendar e paga o preço normal |
| Ilimitado | 1 agendamento aberto por vez e, opcionalmente, um intervalo mínimo de dias entre os usos |
| Serviço extra | Só o que está no plano sai de graça. Barba fora do plano é cobrada na mesma conta |
| Falta | Conta como uso. A equipe pode devolver com um toque |
| Cancelamento | Pelo cliente dentro do prazo (padrão: 2 h antes): não conta. Depois disso: conta. Pela equipe: nunca conta |
| Mudança no plano | Preço e regras novos só valem na próxima renovação de cada assinante |
| Cancelar assinatura | O cliente usa até o fim do mês pago. Sem devolução automática |
| Assinaturas por cliente | Uma ativa por vez, em cada salão |
| Aluguel de cadeira | Fica fora: o salão recebeu a mensalidade, e esse profissional não tem comissão no sistema |

### Comissão

**Valor fixo em reais por atendimento**, definido pelo dono em cada serviço do plano.

O "pote" (dividir parte da mensalidade pelos atendimentos) protege mais o salão, mas o valor de cada corte só seria
conhecido no fim do mês. Hoje a comissão pode ser paga a qualquer momento, então um pagamento já feito poderia ficar
errado. O valor fixo resolve isso e é mais fácil de explicar à equipe.

Plano de R$ 100, com R$ 12,50 por corte, antes de produtos e tarifas:

| Cortes no mês | Barbeiro | Salão |
|---|---|---|
| 2 | R$ 25,00 | R$ 75,00 |
| 4 | R$ 50,00 | R$ 50,00 |
| 5 | R$ 62,50 | R$ 37,50 |
| 8 | R$ 100,00 | R$ 0,00 |

No ilimitado o risco continua existindo. Um intervalo mínimo de 7 dias limita o uso a cerca de 5 por mês.

## 2. Telas

### Dono e recepção: página "Clube" (`/painel/[slug]/clube`, menu Catálogo, plano Pro)

**Aba Assinantes**
- Resumo: assinantes em dia, mensalidades recebidas no mês, comissão gerada e quanto sobrou
- Lista: cliente, plano, "2 de 4 usados", vencimento e situação (Em dia, Vence em breve, Atrasado, Cancelado)
- Ações: **Registrar pagamento**, **Enviar link ao cliente**, **Ver usos** (com "Devolver uso") e **Cancelar**
- Aviso de quem vence em até 3 dias, com botão que abre a mensagem pronta no WhatsApp

**Aba Planos**
- Nome, preço, dias da semana e prazo de cancelamento
- Serviços, cada um com quantidade ou ilimitado, e comissão por atendimento
- **Conta ao vivo:** quanto sobra para o salão com 1, 2, 4 e o máximo de usos. Fica vermelho quando dá prejuízo.
  O dono pode salvar mesmo assim

**Nova assinatura:** escolhe cliente e plano, forma de pagamento e confirma. Exige caixa aberto.

### Profissional: agenda, visão geral e caixa
- Selo **"Clube 2/4"** no agendamento de assinante
- Ao abrir: "Coberto pelo plano", "Fora dos dias do plano: cobrar normal" ou "Mensalidade atrasada: cobrar normal"
- Ao finalizar: o serviço coberto aparece com R$ 0,00 e só o extra é cobrado. Sem extra, o botão vira
  **"Concluir pelo Clube"** e não pede forma de pagamento
- O profissional vê a própria comissão, mas não o preço nem o lucro do plano

### Cliente: link de agendamento (`/[slug]`)
- Cartão "Meu plano": usos restantes, vencimento, dias permitidos e regra de falta
- Na escolha do horário: "Incluído no plano" ou "Fora do plano: R$ 45,00"
- No resumo, o valor que será pago de fato

**Como o cliente é reconhecido.** O sistema não usa o celular como prova de identidade, porque qualquer pessoa pode
digitar o número de outra. O salão envia um **link de ativação**, que vale 7 dias e libera um aparelho. Trocou de
celular, o salão envia outro. Sem ativar, o cliente agenda normalmente e o benefício vale do mesmo jeito no salão; só
não vê o saldo.

## 3. Banco de dados

Tabelas novas, separadas dos Pacotes. Pacote é um saldo que acaba; assinatura renova, pausa e muda de regra. Misturar
os dois arriscaria o que já funciona.

| Tabela | Guarda |
|---|---|
| `club_plans` | Nome, preço, dias da semana, prazo de cancelamento, intervalo mínimo, ativo |
| `club_plan_items` | Serviço, quantidade (vazio = ilimitado), comissão em reais |
| `club_subscriptions` | Cliente, plano, situação, data de entrada e de cancelamento |
| `club_cycles` | Cada mês pago: início, fim, preço, forma de pagamento, lançamento no caixa e cópia das regras |
| `club_cycle_items` | Cópia dos serviços, quantidades e comissões daquele mês |
| `club_usages` | Cada uso: mês, atendimento, serviço, motivo (atendimento, falta, cancelamento tardio) e devolução |
| `club_devices` | Links de ativação e aparelhos liberados (só o código embaralhado, nunca o original) |

- Em `appointments`: `covered_amount`, a parte coberta pelo plano
- Equipe só lê as tabelas; toda gravação passa por funções que conferem salão e permissão
- O cliente não lê tabela nenhuma: usa funções que exigem a chave do aparelho
- Um índice único impede dois usos do mesmo item do atendimento, e a contagem é feita com trava
- Permissões: `club.view` e `club.manage`. Gerente e recepção com as duas; profissional sem nenhuma (o selo da agenda
  não depende delas)

### Funções que precisam mudar

| Onde | Por quê |
|---|---|
| `charge_appointment` | Aplicar o plano, a comissão fixa e registrar o uso. Hoje a trava contra cobrança dupla procura um lançamento no caixa; atendimento de R$ 0,00 não gera lançamento, então a trava precisa olhar também o uso |
| `reverse_cash_transaction` | Estornar o extra devolve o uso; estornar a mensalidade só é permitido sem usos no mês. Atendimento sem extra ganha um "desfazer" próprio |
| `report_overview`, `report_heatmap`, `report_reactivation`, `clients_overview`, `agenda_revenue_by_hour` e Visão geral | Somam o preço cheio do atendimento. Sem ajuste, 4 cortes do clube apareceriam como R$ 180 faturados, e a mensalidade de R$ 100 não apareceria |
| `receivable_today` | Não mostrar como "a receber" o que o plano cobre |
| Falta e cancelamento | Registrar o uso e devolver se o horário for reaberto |
| Exclusão de cliente, exportação e demonstração | Impedir exclusão com mês pago em vigor; incluir o clube nos arquivos e no salão de demonstração |

`pay_commission` e `commission_totals` não mudam: já somam a comissão gravada em cada atendimento.
`book_appointment` também não: o benefício é decidido na hora de cobrar.

**Faturamento:** a mensalidade conta no dia do pagamento, em linha própria ("Clube").

## 4. Ordem de construção

1. **Banco e regras**, com testes: virada de mês, dia 31, atraso, limite, dia proibido, falta, cancelamento, estorno
   e duas finalizações ao mesmo tempo
2. **Página do Clube:** planos, venda, renovação e lista de assinantes
3. **Agenda e caixa:** selo, conclusão pelo Clube, extra e desfazer
4. **Relatórios, comissões e exportação**
5. **Link do cliente:** ativação, saldo e aviso de preço
6. **Teste completo** com salão fictício e publicação para **um salão**, com o menu escondido para os demais

As etapas 1 a 4 vão ao ar juntas: vender o plano sem ajustar cobrança e relatórios geraria números errados.
O código sai da `infra/vps`, em branch própria.

**Lembretes:** as tarefas automáticas de WhatsApp estão desligadas em produção. Por isso a versão 1 usa o botão de
mensagem pronta, sem depender delas.

## 5. Como saber se deu certo

Depois de 60 dias no salão piloto:
- 10 ou mais assinantes pagantes
- pelo menos 70% renovaram no segundo mês
- sobra média por assinante maior do que ele deixava antes de assinar
- nenhuma cobrança ou comissão corrigida à mão

São metas propostas para decidir se a cobrança automática vale o investimento, não médias de mercado.

## 6. Decisões para aprovar

1. **Comissão em valor fixo por atendimento**, no lugar do "pote"
2. **Falta e cancelamento em cima da hora contam como uso**
3. **Ilimitado já entra na versão 1**, com 1 agendamento aberto e intervalo mínimo opcional
4. **Aluguel de cadeira fica fora**
5. **Clube incluído no plano Pro**, sem cobrar à parte

## 7. Como ligar no salão piloto

1. Aplicar as migrações `20261231_vinculo_da_cliente.sql` e `20270101_clube_e_cobertura.sql` **antes** de trocar o app
   (a tela nova chama funções que só existem depois delas) e rodar `deploy/verificar.sh`.
2. A correção dos pacotes passa a valer para todos os salões. O Clube nasce desligado.
3. Ligar só no piloto (o salão precisa estar no plano Pro): `update salons set club_enabled = true where slug = '...'`.
4. Se algo der errado: voltar `club_enabled` para `false` esconde o menu, sem apagar planos nem mensalidades.
