# Continuar a migração para a VPS

> **Situação em 23/12/2026.** O ensaio está no ar em https://teste.zulan.com.br e o login com conta
> real funciona. A produção (`zulan.com.br`) continua na Vercel + Supabase Cloud, sem mudança.
> O roteiro completo, com os comandos, é o [MIGRACAO-VPS.md](MIGRACAO-VPS.md).

Este repositório é público: não escreva aqui senha, chave, IP nem dado de cliente.


## Virada feita em 29/12/2026

- `zulan.com.br` (principal), `www` (redireciona) e `api` estão na VPS, com `AMBIENTE=producao`. O domínio `teste` deixou de ser atendido.
- Cópia final às 12h12. Jobs da nuvem **desligados**. A Vercel **não foi pausada** e o domínio segue cadastrado lá: é o caminho de volta.
- Quem ainda tiver o endereço antigo na memória (até umas 16h do dia 29) grava no banco da nuvem. Conferir lá o que tem `created_at` depois de `2026-12-29 15:12+00`.
- **Falta:** salões lerem o QR do WhatsApp; só depois `./05-ligar-jobs.sh`. Pausar a Vercel.
- Configuração anterior em `/opt/zulan/env.antes-virada`; dados do ensaio em `/opt/zulan/dados/antigo-*`; imagem `zulan-app:teste-final`.

## Para começar em outro computador

1. Baixe o projeto e entre na branch da migração:
   ```powershell
   git clone -b infra/vps https://github.com/mgcnew/agendafacil.git
   ```
2. **Acesso à VPS.** Ela só aceita chave SSH, e a chave atual ficou no computador antigo. Crie outra:
   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\zulan_vps
   ```
   Depois acrescente o conteúdo de `zulan_vps.pub` (uma linha, é pública) ao arquivo
   `/root/.ssh/authorized_keys` da VPS, pelo computador antigo ou pelo console do provedor.
   Não apague as linhas que já estão lá. O console troca símbolos ao colar: se a chave pública tiver
   `/` ou `+` e não funcionar, gere outra até sair uma sem eles. O arquivo sem `.pub` é secreto.
3. Teste: `ssh -i $HOME\.ssh\zulan_vps root@teste.zulan.com.br`
4. **Só para rodar o site no computador:** copie o `.env.local` do computador antigo por um meio
   seguro (não está no GitHub) e rode `npm install` e `npm run dev`. Atenção: ele usa o banco de
   **produção**, então o que gravar em `localhost` é real.
5. Conecte de novo no Claude o que for usar: Hostinger (DNS) e Supabase.

Os segredos da VPS já estão nela, em `/opt/zulan/app/deploy/.env`. Não precisa levar.

## O que já está pronto

- [x] DNS `teste` e `api-teste` apontando para a VPS
- [x] Os 12 serviços no ar, com limite de memória, ao lado do outro sistema da VPS
- [x] Banco (62 tabelas), 12 usuários e 34 fotos copiados e conferidos com a origem
- [x] Permissões iguais às da origem; painel do banco fechado para a internet
- [x] HTTPS nos dois endereços
- [x] Login corrigido: fora da Vercel ele mandava para `0.0.0.0:3000` (`src/lib/origem.ts`)
- [x] Proteções do ensaio: jobs desligados e celulares apagados **na cópia**

## O que falta, na ordem

### 1. E-mail (Resend) — pronto
- [x] Chave `zulan-vps` em uso na VPS; "Esqueci a senha" testado: o e-mail chega e o link abre a tela certa

### 2. Notificações (Firebase) — pronto
- [x] Configuração do projeto `zulan-b9f5b` e conta de serviço no `.env` da VPS; site remontado
- [x] Testado em 24/12/2026: agendamento criado no ensaio, aviso recebido no celular
- [ ] Conferir se a produção usa esse mesmo projeto. Se for outro, no dia da virada todos os
      aparelhos precisam ativar as notificações de novo

### 3. Cobrança (Asaas) — LIGADA em produção em 30/12/2026
- [x] Auditoria completa em 24/12/2026: `./auditar-cobranca.sh` (salão fictício, apagado no fim). Detalhes
      e o que foi corrigido: [BILLING-ASAAS.md](BILLING-ASAAS.md)
- [x] `./ligar-asaas.sh` testado com a chave do sandbox: confere a chave, grava, reinicia, cadastra o webhook
      e volta sozinho se algo falhar
- [x] Chave de produção e webhook em `zulan.com.br`; webhook do sandbox removido
- [ ] Primeira cobrança real com um salão próprio, e o estorno dela
- [ ] Avisos e guarda dos dados: ver a tabela em [BILLING-ASAAS.md](BILLING-ASAAS.md)
- As correções da cobrança estão só nesta branch. **Não ligar a cobrança na Vercel sem elas**
- A conta de sandbox é dividida com outro projeto: não mexer no webhook dele

### 4. WhatsApp — pronto no ensaio
- [x] Número de teste conectado na Evolution da VPS, com retorno para `teste.zulan.com.br`
- [x] Testado em 24/12/2026: agendamento criado, mensagem entregue em cerca de um minuto
- [ ] Responder à mensagem e conferir se a resposta chega ao Zulan
- [ ] Desconectar o número e rodar `./05-ligar-jobs.sh --desligar` ao terminar o ensaio. Com a fila
      ligada, agendar para um cliente da cópia manda mensagem para uma pessoa real

### 5. IA (opcional)
- [ ] `OPENAI_API_KEY` e `DEEPSEEK_API_KEY`, da Vercel

### 6. Backup — pronto
- [x] `backup.sh` roda todo dia às 3h30 (cron do root) e guarda 7 dias na própria VPS. Era às 4h30, a mesma
      hora em que a VPS se reinicia para atualizar: em 25/12/2026 a cópia se perdeu por isso
- [x] **Cópia para fora:** botão em `/admin` → Administração baixa o último pacote. Só administrador da
      plataforma, cada pedido fica em `admin_audit_log`, e a primeira aba lembra depois de 7 dias sem baixar
- [x] Testado em 29/12/2026: o arquivo baixado pelo botão foi restaurado em ambiente separado e bateu com a origem
- [x] Restauração testada em 24/12/2026 com o `03-restaurar.sh`, em ambiente separado: dados, senhas,
      permissões e as 34 fotos conferem. Levou 18 segundos
- O backup não inclui o `.env` nem a sessão do WhatsApp: guardar o `.env` no gerenciador de senhas

**Decisão do dono (24/12/2026): cópia externa manual, sem envio automático.** Falta programar:
- [ ] **Backup do salão, nas Configurações** (depois da virada): seção "Seus dados", só para o dono, com
      planilhas de clientes, agenda, serviços, equipe, caixa, estoque e pacotes. Fichas de saúde só se a
      pessoa marcar. Lembrete mensal na tela inicial
- Risco assumido: se a VPS falhar, perde-se o que entrou depois do último arquivo baixado
- A página inicial promete "backups automáticos diários": rever o texto na virada

### 7. Porta de entrada — religação automática pronta
Os acessos passam pelo Caddy do outro sistema, por uma ligação que some quando ele reinicia.
- [x] `vigiar-entrada.sh` confere a cada minuto (cron do root) e religa sozinho. Testado em 29/12/2026: ligação
      derrubada de propósito, Zulan de volta em 11 s, outro site sem nenhuma falha. Registro em
      `/opt/zulan/vigia-entrada.log`
- Decisão do dono: virar com essa religação. Se o outro sistema parar de vez, o Zulan para junto
- [ ] Depois da virada: proxy independente, a solução definitiva
- [ ] Descobrir quem publica as atualizações do outro sistema
- [x] Redirecionamento de `www` e liberação para o Google em produção: `./ligar-no-proxy.sh` já trata os dois
      (testado em 24/12/2026 numa entrada isolada, com os domínios de produção)
- [ ] Fazer fora do horário do outro sistema e com o ok do dono: o site dele sai do ar por segundos

### 8. Terminar o ensaio
- [ ] Criar e cancelar um agendamento, enviar uma foto, agendar pelo link público, abrir no celular
- [ ] Preencher `ACME_EMAIL` (só tem efeito se o Caddy do Zulan passar a cuidar do HTTPS)

### 9. Virada
- [ ] Seguir a Parte 3 do [MIGRACAO-VPS.md](MIGRACAO-VPS.md). **Os dados são copiados de novo nesse
      dia:** a cópia do ensaio parou em 23/12/2026, 11h35.

## Saldo e sinal (29/12/2026)

Pronto e testado **só no site de teste**. Na produção não existe: o código depende da migração
`20261229_saldo_e_sinal.sql`, que entra junto na virada (o `03-restaurar.sh` já aplica).

- **Saldo:** a cliente deixa um valor, ou o troco, para usar depois. Fica na ficha dela, sem validade.
- **Sinal:** Configurações → Caixa. Desligado até o salão ligar (sugestão: 30%, cancelar até 24 h antes).
  A recepção registra no agendamento e ele é abatido na cobrança. Não há Pix automático.
- **Destino do sinal:** cliente cancelou no prazo, ou o salão cancelou → vira saldo. Faltou ou cancelou
  tarde → fica com o salão (dá para mudar no agendamento).
- **Dinheiro:** entra no caixa no dia em que foi recebido (categorias `saldo` e `sinal`). Quando é
  usado, a cobrança sai com forma de pagamento `saldo` ou `sinal`, que não soma de novo no caixa. O
  faturamento conta no dia do atendimento; sinal retido entra no líquido.
- Toda gravação passa pelas funções do banco; as tabelas só aceitam leitura. Contas da tela: `src/lib/conta.ts`.

## Trocar dois clientes de horário (29/12/2026)

Pronto **só no site de teste**; depende da migração `20261230_trocar_horarios.sql`, que o `03-restaurar.sh` já
aplica. Botão "Trocar com outro cliente" no agendamento (`SwapAppointment.tsx`). A função `swap_appointments`
calcula a prévia e grava com a mesma conta: as duas mudanças saem juntas ou nenhuma sai.

- Trocam dia, horário e profissional; serviço, preço e sinal seguem com o cliente. Durações diferentes ajustam o início.
- Conflito impede a troca; quem gerencia a agenda pode confirmar como encaixe. Domicílio não entra (usar Remarcar).

## Funções abertas a visitantes (corrigido)

Doze funções do painel (relatórios, convites, reativação, pacotes) respondiam sem login. Fechadas no teste
e na nuvem em 29/12/2026 com `20261229_fecha_funcoes_visitante.sql`. Pode rodar de novo sem efeito.

## Login persistente (29/12/2026)

No teste; **falta levar para a produção** (não depende do banco nem da virada). O app instalado abre em `/`:
quem já entrou vai direto ao painel, e o botão Entrar não pede senha a quem está conectado
(`src/lib/auth/contaNoAparelho.ts`). Sair desconecta só aquele aparelho, antes desconectava todos.

## Fora da migração

- **Branch `feat/capa-e-passos`:** foto de capa do salão e nova seção "Como funciona". Não está na VPS
  nem na produção. Falta testar o envio real de uma capa e juntar na `master`.
- **Preço diferente na página inicial:** a coloração aparece a R$ 120 no topo e a R$ 180 na nova seção.
- **Desempenho na VPS:** o login usa HS256 e a lista de chaves públicas vem vazia, então
  `src/lib/supabase/jwks.ts` a busca de novo a cada acesso. Funciona, só gasta uma ida a mais.

- **Site URL do Supabase da nuvem:** ainda é `https://agendafacil-chi.vercel.app`. Trocar por
  `https://zulan.com.br` em Authentication → URL Configuration. Pedidos feitos em `localhost` usam a
  produção e caem na página inicial: teste sempre em `teste.zulan.com.br`.

## Se algo sair do lugar

Na VPS, em `/opt/zulan/app/deploy`:

| Situação | Comando |
|---|---|
| Conferir tudo (só lê) | `./verificar.sh` |
| O site parou de abrir depois que o outro sistema foi atualizado ou reiniciado | Volta em até um minuto. Se não: `/opt/zulan/vigia-entrada.log` e `./ligar-no-proxy.sh` |
| Desfazer a ligação com o outro sistema | `./ligar-no-proxy.sh --desligar` |
| Remontar o site depois de mudar o código | `git pull`, `./dc build --builder zulan app`, `./dc up -d --no-deps app` |
| Ver erros do site | `./dc logs --tail 50 app` |

## Para o Claude que continuar daqui

1. O outro sistema da VPS está em produção e atende clientes. Não pare, reinicie nem altere nada dele
   sem o ok do dono. Confira se o site dele responde antes e depois de cada passo.
2. `deploy/.env` e `deploy/dumps` têm segredos e dados pessoais: não mostre nem commite.
3. O dono não usa terminal no dia a dia: passos curtos, um comando por vez, e segredos nunca no chat.
4. Não aplique nada no Supabase da nuvem sem ele pedir.
