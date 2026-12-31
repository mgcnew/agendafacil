# Fila de senhas: plano da versão 1

> Plano de 31/12/2026, aprovado e programado no mesmo dia. **No ar desde 31/12/2026**, ligado só na
> barbearia de demonstração.
>
> **Como foi publicado, nesta ordem:** migração `20270102_fila_de_senhas.sql` e permissões; depois o aplicativo e a função
> `send-push`. Publicar não muda nada para os salões: a fila só aparece onde `salons.queue_available` for ligado
> (padrão: desligado), no plano Pro ou superior, e depois de o próprio salão ativar em Configurações.
>
> **Falta conferir em aparelho de verdade:** chegada da notificação, som, leitura do QR pela câmera e cartaz impresso.
> No iPhone, a página pede para ficar aberta: o Safari não recebe a notificação sem instalar o aplicativo, e instalar
> no meio da espera perderia a senha.

## Objetivo

Quem chega sem horário escaneia o QR do salão, pega uma senha e acompanha a vez pelo celular. A equipe chama o próximo
com um toque, e o atendimento já nasce na agenda.

**Fica fora da versão 1:** WhatsApp automático, senha paga ou preferencial, uma senha para várias pessoas, divisão
automática de clientes entre profissionais, espera calculada pelo histórico e relatório de desistências.

## 1. Regras

| Assunto | Regra |
|---|---|
| Abrir a fila | A equipe toca em **"Abrir fila de hoje"** e marca quem está atendendo. Fecha sozinha na virada do dia |
| Agendamento online com a fila aberta | Para **hoje**, o link mostra "Pegue uma senha" no lugar dos horários. Outros dias continuam normais |
| Horários já marcados | Têm prioridade. A senha só ocupa os espaços entre eles |
| Numeração | Recomeça do 1 todo dia, uma sequência só para o salão |
| Ordem | Por chegada. Quem pediu um profissional espera por ele; quem aceita "qualquer um" vai com o primeiro que liberar |
| Uma senha por pessoa | Uma ativa por aparelho e por celular. Limite de pessoas na fila definido pelo salão (padrão: 20) |
| Já tem horário hoje | Se a senha usar um celular com horário marcado, só a equipe vê o aviso. Mostrar ao cliente revelaria a agenda de outra pessoa |
| Pegar senha de casa | O salão escolhe: **só pelo QR** (padrão) ou também pelo link de agendamento |
| Chamado e não veio | Após 5 minutos aparece **"Passar a vez"**. Ele volta duas posições atrás, uma única vez; na segunda, sai da fila |
| Desistiu | O cliente sai pelo celular, ou a equipe remove. Quem sai pelo celular gera um aviso na tela Fila por 30 minutos e fica na lista "Desistiram hoje" (migração `20270103_fila_desistencias.sql`) |
| Fim do dia | Não dá senha quando a estimativa passa do horário de fechamento. A equipe pode dar mesmo assim |
| Sem celular | A equipe cria a senha, só com nome e serviço |
| Internet caiu | A senha continua valendo: ela fica no sistema, não no celular |

**Por que pausar o agendamento online de hoje.** Se alguém pudesse marcar 15h pelo link com a fila andando, passaria na
frente de quem já está esperando no salão. A equipe continua podendo marcar pela agenda.

### Tempo de espera

O sistema simula a fila: vê quando cada profissional libera, encaixa as senhas em ordem e pula os horários marcados.

> Exemplo: 2 profissionais, cada um com mais 15 min de atendimento, 4 pessoas na frente e cortes de 30 min. As duas
> primeiras entram em 15 min, as outras duas em 45 min, e a próxima senha em 75 min. O cliente vê **"entre 1h10 e 1h35"**.

- Sempre uma **faixa**, de 10% a menos até 25% a mais, arredondada de 5 em 5 minutos. São valores iniciais, a ajustar no piloto
- Usa a duração cadastrada dos serviços. Se ela estiver errada, a espera também estará
- Atendimento que passou da hora conta como "mais 5 minutos". Atrasado há mais de 1 hora, a equipe recebe um aviso para
  finalizar, porque provavelmente alguém esqueceu
- Desde o primeiro dia, o sistema grava início e fim reais, para usar o histórico na versão 2

### Avisos ao cliente

| Quando | Como |
|---|---|
| Faltam 2 pessoas (o salão pode mudar) | Notificação no celular |
| Chegou a vez | Notificação, tela do celular em destaque, telão com som |
| Não apareceu | A equipe toca em **"Chamar no WhatsApp"**, com mensagem pronta |

- **Android:** a notificação chega com a tela bloqueada, depois que o cliente permite
- **iPhone:** só chega se o cliente colocar o site na Tela de Início. A página diz isso com clareza e orienta a deixá-la
  aberta ou ficar atento ao telão
- O aviso é disparado quando a fila **anda** (chamar, finalizar, desistir). Não depende das tarefas automáticas, que estão
  desligadas em produção

## 2. Telas

### Cliente: `/[slug]/senha` (aberta pelo QR)

**Antes de pegar**
- "5 pessoas na fila · espera entre 40 e 55 min"
- Serviços, profissional ou "Qualquer um", nome e celular
- Botão **"Pegar minha senha"**
- Fila fechada: mostra o botão para agendar outro dia

**Com a senha**
- Número grande, "3 pessoas na sua frente", faixa de espera e hora prevista
- **"Me avise quando estiver perto"**, que pede a permissão só nesse toque
- **"Estou a caminho"** (a equipe vê) e **"Desistir da senha"**
- Na vez: tela inteira em destaque, "É a sua vez! Procure Fulano"
- Atualiza a cada 15 segundos e ao voltar para a página

### Equipe: página "Fila" (`/painel/[slug]/fila`)

- Abrir e fechar a fila; ligar e desligar cada profissional (almoço, saída)
- Um cartão por profissional: quem está atendendo, próximo horário marcado e **"Chamar próximo"**
- Se o serviço não couber antes do próximo horário marcado, avisa antes e deixa decidir
- Depois de chamar: **"Começar"**, **"Chamar de novo"**, **"WhatsApp"** e **"Passar a vez"**
- Lista de espera com número, nome, serviço, há quanto tempo espera e "a caminho"
- **"Nova senha"** para quem não tem celular
- A Visão geral ganha um resumo: "Fila: 6 esperando · Chamar próximo"

O profissional chama só para si. Gerente e recepção chamam para qualquer um.

### Telão: `/tv/[slug]` (já existe)

- Com a fila aberta: senha chamada em letras grandes, com som, últimas 3 chamadas e o QR para entrar na fila
- Mostra **número e primeiro nome**, nunca o nome completo
- Passa a atualizar a cada 5 segundos com a fila aberta (hoje são 45)
- O som precisa de um toque em "Ligar som" ao abrir a tela, por regra dos navegadores

### Configurações: "Fila de senhas"

- Ligar o recurso, limite de pessoas, quando avisar, tolerância e senha pelo link
- **Cartaz com o QR do salão**, pronto para imprimir em A4 ou salvar como imagem
- **"Gerar novo QR"**: o anterior para de funcionar

O QR impresso pode ser fotografado e usado de fora. "Gerar novo QR" e "Remover da fila" resolvem os abusos, mas a versão 1
não garante que a pessoa está no salão.

## 3. Banco de dados

| Tabela | Guarda |
|---|---|
| `queue_days` | Dia aberto por salão: quem abriu, fechou, e o último número |
| `queue_members` | Profissionais atendendo a fila naquele dia, com pausa |
| `queue_tickets` | Número, nome, celular, profissional pedido, situação, chamadas, "a caminho", horários de cada etapa, aparelho (código embaralhado) e agendamento gerado |
| `queue_ticket_services` | Serviços da senha, com nome e duração copiados |
| `queue_push` | Endereço de notificação daquele aparelho, ligado à senha e apagado quando ela termina |

- Em `salons`: `queue_enabled` (começa desligado), limite, aviso, tolerância, senha pelo link e o código do QR
- Em `appointments`: `started_at` e `finished_at`, os tempos reais
- Situações da senha: `waiting` → `called` → `serving` → `done`; ou `left`, `no_show`, `removed`
- Permissões: `queue.view` e `queue.manage`. Gerente e recepção com as duas; profissional vê a fila e chama para si
- A equipe só lê as tabelas. Toda gravação passa por funções que conferem salão e permissão
- O cliente não lê tabela nenhuma. Com a chave do aparelho, vê só a própria senha e a **quantidade** de pessoas, nunca nomes
- Informar o celular na senha **não** abre nem altera cadastro existente. A equipe confirma o cadastro ao começar
- Nome e celular das senhas são apagados depois de 90 dias; os números ficam para relatório

### Funções novas

| Função | Faz |
|---|---|
| `_queue_forecast` | A simulação. Uma só, usada na espera, no "cabe antes do próximo horário?" e no corte de fim do dia |
| `queue_open`, `queue_close`, `queue_member_set` | Abrir, fechar e marcar quem atende |
| `queue_call_next`, `queue_recall`, `queue_skip`, `queue_remove`, `queue_add` | Movimentos da equipe, com trava: dois toques ao mesmo tempo não chamam a mesma pessoa |
| `queue_start` | Cria o agendamento já em andamento, com os serviços e o cliente |
| `queue_board` | Tudo que a página da equipe e o telão mostram |
| `public_queue_info`, `public_queue_join`, `public_queue_mine`, `public_queue_on_my_way`, `public_queue_leave`, `public_queue_push` | O lado do cliente |

### O que já existe e precisa mudar

| Onde | Por quê |
|---|---|
| Horários do link público, agendar e remarcar | Bloquear **hoje** com a fila aberta. A trava vai em `book_appointment` e na remarcação pelo link. `get_availability` não muda, porque a agenda da equipe usa a mesma função |
| Botão "Chegou" | Hoje marca "Em andamento" na chegada. Passa a guardar a chegada e só conta como início em "Começar" ou, se ninguém tocar, no horário marcado |
| Finalização | Gravar `finished_at`. Finalizações feitas muito depois não entram na conta do tempo |
| Mensagem e notificação de novo agendamento | Não enviar "agendamento confirmado" para quem veio da fila |
| `send-push` | Hoje só envia para quem tem login e abre `/painel`. Precisa enviar para a senha e abrir a página dela |
| Exportação, exclusão de cliente e demonstração | Incluir a fila |
| Dependências | Uma biblioteca pequena para desenhar o QR no próprio sistema, sem enviar nada a sites de fora |

Cobrança, comissão, pacote e Clube **não mudam**: a senha vira um agendamento comum em "Começar".

## 4. Ordem de construção

1. **Banco e regras**, com testes: ordem, profissional pedido, horário marcado no meio, passar a vez, duas chamadas ao
   mesmo tempo, limite, fim do dia, virada do dia e agendamento online bloqueado só para hoje
2. **Página da equipe** e resumo na Visão geral
3. **Página do cliente**, QR e cartaz
4. **Telão** com chamada e som
5. **Notificações** e botão de WhatsApp
6. **Exportação e demonstração**
7. **Teste completo** com dados fictícios em Android e iPhone reais, e publicação para **um salão**

As etapas 1 a 4 já funcionam juntas no salão. A 5 pode ir ao ar logo depois, sem atrasar o teste.

## 5. Como saber se deu certo

Depois de 30 dias no salão piloto:
- a fila foi aberta em pelo menos 8 dias
- 7 em cada 10 senhas viraram atendimento
- em 8 de cada 10, a espera real ficou dentro da faixa mostrada
- a equipe não precisou voltar ao papel em nenhum dia de pico

São metas propostas, não médias de mercado. Se a segunda ou a terceira falhar, vale corrigir antes de oferecer a outros.

## 6. Decisões aprovadas em 31/12/2026

1. **Com a fila aberta, o link para de aceitar agendamento para hoje.** Os outros dias continuam
2. **Horário marcado tem prioridade** sobre a senha
3. **Senha só pelo QR** no início, e o salão libera pelo link se quiser
4. **Passar a vez:** 5 minutos de tolerância, volta duas posições atrás, uma única vez
5. **Fila incluída no plano Pro**, sem cobrar à parte
