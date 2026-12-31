# Continuar o Zulan de outro computador

> **Situação em 30/12/2026.** `zulan.com.br` está em produção na VPS, com cobrança real ligada. Não existe
> mais site de teste. O código em uso é o da branch **`infra/vps`**, não o da `master`.

Este repositório é público: não escreva aqui senha, chave, IP nem dado de cliente.

## 1. Começar no outro computador

**a) Baixar o projeto**, já na branch certa:

```powershell
git clone -b infra/vps https://github.com/mgcnew/agendafacil.git
```

Se o projeto já existir lá, dentro da pasta dele: `git fetch`, `git switch infra/vps` e `git pull --ff-only`.

**b) Criar uma chave de acesso à VPS** (cada computador tem a sua):

```powershell
ssh-keygen -t ed25519 -f $HOME\.ssh\zulan_vps
```

São criados dois arquivos. O `zulan_vps` é **secreto** e não sai do computador. O `zulan_vps.pub` é público:
peça ao Claude do computador que já tem acesso para acrescentar essa linha a `/root/.ssh/authorized_keys` da VPS,
sem apagar as que já estão lá. Sem o computador antigo, use o console do provedor. Ele troca símbolos ao colar: se
a chave tiver `/` ou `+` e não funcionar, gere outra.

**c) Testar o acesso:**

```powershell
ssh -i $HOME\.ssh\zulan_vps root@zulan.com.br "docker ps --filter name=zulan-app"
```

**d) Abrir a pasta no Claude e pedir:** "leia docs/CONTINUAR-VPS.md e continue pelos e-mails de aviso".

**Só para rodar o site no computador:** copie o `.env.local` por um meio seguro (não está no GitHub) e rode
`npm install` e `npm run dev`. Ele aponta para o banco **antigo**, na nuvem: não mostra os dados atuais, não tem as
últimas mudanças do banco, e o que for gravado ali não chega à produção.

Os segredos da VPS já estão nela, em `/opt/zulan/app/deploy/.env`. Não precisa levar.

## 2. O que falta

### Próximo: e-mails de aviso ao dono do salão
- [ ] 7, 3 e 1 dia antes do fim do teste grátis (regra aprovada)
- [ ] No dia da pausa, explicando como voltar e como baixar os dados (sugestão, falta o ok do dono)
- [ ] Aviso de mensalidade: não fazer. O Asaas já envia
- **Serviço:** Resend, já usado nos e-mails de login (remetente `nao-responda@zulan.com.br`). O plano grátis tem 3.000
  por mês e **100 por dia**, divididos com o login: um erro de repetição deixaria pessoas sem recuperar a senha
- **Cuidados:** cada aviso sai uma vez só; não enviar para demonstração, cortesia nem quem já assinou; não disparar
  para testes vencidos há tempo. Primeiro um envio de teste só para o dono do Zulan, depois ligar
- Hoje o app não envia e-mail: só o serviço de login envia. A chave está no `.env` da VPS (`SMTP_PASS`)

### Depois, nesta ordem
- [ ] **30 dias de atraso:** cancelar a assinatura no Asaas
- [ ] **Termos e Privacidade:** incluir a guarda por 90 dias e anunciar a regra
- [ ] **90 dias sem acesso:** excluir os dados, com avisos 30, 7 e 1 dia antes. Conta só a partir do anúncio.
      `admin_audit_log.actor` aponta para o usuário: apagar quem tem registro ali falha se isso não for tratado

As regras e a situação de cada uma estão em [BILLING-ASAAS.md](BILLING-ASAAS.md).

### Depende do dono
- [ ] **Salões lerem o QR do WhatsApp**, e só então `./05-ligar-jobs.sh`. **Até lá as 11 tarefas automáticas estão
      desligadas:** sem lembretes, fila do WhatsApp, aniversários nem limpeza das demonstrações
- [ ] **Primeira cobrança real** com um salão próprio, e o estorno dela. Avisar antes de estornar, para acompanhar
- [ ] **Pausar a Vercel** (continua como caminho de volta)
- [ ] Autorizar a consulta ao banco da nuvem: ver se algo foi criado lá depois de `2026-12-29 15:12+00`. Quem tinha o
      endereço antigo na memória gravou lá até umas 16h daquele dia
- [ ] `OPENAI_API_KEY` e `DEEPSEEK_API_KEY` na VPS (estão na Vercel). Sem elas, o que usa IA não funciona

### Quando der
- [ ] **Branch `feat/capa-e-passos`:** foto de capa e nova seção "Como funciona". Está no GitHub, mas não na produção.
      Ao juntar com `infra/vps` há conflito em `src/app/page.tsx`. Falta testar o envio real de uma capa
- [ ] **Juntar `infra/vps` na `master`**, que está atrasada. Atenção: a Vercel publica a `master`
- [ ] **Proxy independente:** hoje os acessos passam pelo Caddy do outro sistema da VPS. Fazer fora do horário dele e
      com o ok do dono. Descobrir também quem publica as atualizações dele
- [ ] Conferir se as notificações usam o mesmo projeto Firebase de antes da virada; se não, cada aparelho precisa
      ativar de novo
- [ ] Responder a uma mensagem do WhatsApp e conferir se chega ao Zulan
- [ ] Rever a promessa de "backups automáticos diários" na página inicial: a cópia para fora da VPS é manual
- [ ] Preço da coloração: R$ 120 no topo da página inicial e R$ 180 na seção nova (branch da capa)
- [ ] Login: `src/lib/supabase/jwks.ts` busca a lista de chaves a cada acesso. Funciona, só gasta uma ida a mais

## 3. O que já está no ar

- **Virada em 29/12/2026:** `zulan.com.br`, `www` e `api` na VPS. Tarefas da nuvem desligadas
- **Cobrança real em 30/12/2026:** chave e webhook de produção. Assinar agora gera cobrança de verdade
- **Avisos no painel, baixar os dados e pausa do agendamento online:** 30/12/2026, conferidos em produção
- **Clube, pacotes na cobrança e vínculo da cliente:** 31/12/2026. O Clube está desligado em todos os salões; como
  ligar no piloto: [clube-v1.md](produto/clube-v1.md), seção 7
- **Fila de senhas:** 31/12/2026. Ligada só na barbearia de demonstração; como ligar em outro salão e o que falta
  conferir: [senhas-v1.md](produto/senhas-v1.md)
- **E-mail de login e notificações:** testados. **WhatsApp:** entrega testada com um número de teste
- **Backup:** todo dia às 3h30, guardado por 7 dias na VPS. A cópia para fora é o botão em `/admin` → Administração.
  Não inclui o `.env` nem a sessão do WhatsApp: guardar o `.env` no gerenciador de senhas. Se a VPS falhar, perde-se
  o que entrou depois do último arquivo baixado (risco aceito pelo dono)
- **Porta de entrada:** `vigiar-entrada.sh` religa sozinho em até um minuto quando o outro sistema reinicia
- **Login persistente:** quem já entrou vai direto ao painel; sair desconecta só aquele aparelho

## 4. Publicar uma mudança

1. No computador: `npx tsc --noEmit`, `npx vitest run`, commit e `git push origin HEAD:infra/vps`.
2. Na VPS, em `/opt/zulan/app/deploy`:
   ```text
   ./publicar.sh
   ```
   Ele baixa, monta, troca o site e limpa os restos: guarda as 3 versões anteriores e até 6 GB do montador, e desliga o
   montador no fim. Se algo falhar, o site fica na versão atual. Não monte com `./dc build`: enche o disco.
3. **Mudança no banco:** o `publicar.sh` não aplica: ele para e avisa. Faça `./backup.sh`, aplique o arquivo em uma
   transação só, e publique com `--banco-aplicado`:
   ```text
   git show origin/infra/vps:supabase/migrations/ARQUIVO.sql | docker exec -i supabase-db psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d postgres
   docker exec supabase-db psql -X -U postgres -d postgres -c "notify pgrst, 'reload schema'"
   ./publicar.sh --banco-aplicado
   ```
4. **Voltar atrás:** `docker images zulan-app` lista as versões guardadas (`antes-…`). Depois,
   `docker tag zulan-app:antes-NOME zulan-app:local` e `./dc up -d --no-deps --wait app`. A estrutura do banco de antes da fila
   está em `/opt/zulan/estrutura-antes-senhas.sql`.

## 5. Se algo sair do lugar

Na VPS, em `/opt/zulan/app/deploy`:

| Situação | Comando |
|---|---|
| Conferir tudo (só lê) | `./verificar.sh` |
| O site parou de abrir depois que o outro sistema foi atualizado ou reiniciado | Volta em até um minuto. Se não: `/opt/zulan/vigia-entrada.log` e `./ligar-no-proxy.sh` |
| Desfazer a ligação com o outro sistema | `./ligar-no-proxy.sh --desligar` (o Zulan sai do ar) |
| Ver erros do site | `./dc logs --tail 50 app` |

## 6. Para o Claude que continuar daqui

1. O outro sistema da VPS está em produção e atende clientes. Não pare, reinicie nem altere nada dele
   sem o ok do dono. Confira se o site dele responde antes e depois de cada passo.
2. `deploy/.env`, `deploy/dumps` e `deploy/backups` têm segredos e dados pessoais: não mostre nem commite.
3. O dono não usa terminal no dia a dia: passos curtos, um comando por vez, e segredos nunca no chat.
4. Não aplique nada no Supabase da nuvem sem ele pedir. Commit, push e publicação também só com o ok dele.
5. Teste em produção só com salão fictício, apagado no fim, ou em transação desfeita (`rollback`).
6. **A cobrança é real:** não rode `auditar-cobranca.sh` nem crie assinatura de teste sem o ok do dono. A conta de
   sandbox é dividida com outro projeto: não mexer no webhook dele.
7. Salão `active` sem assinatura no Asaas é de propósito (demonstrações e uma cortesia): não "corrigir".

# Referência

## Saldo e sinal (29/12/2026)

No ar. Migração `20261229_saldo_e_sinal.sql`.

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

No ar. Migração `20261230_trocar_horarios.sql`. Botão "Trocar com outro cliente" no agendamento (`SwapAppointment.tsx`). A função `swap_appointments`
calcula a prévia e grava com a mesma conta: as duas mudanças saem juntas ou nenhuma sai.

- Trocam dia, horário e profissional; serviço, preço e sinal seguem com o cliente. Durações diferentes ajustam o início.
- Conflito impede a troca; quem gerencia a agenda pode confirmar como encaixe. Domicílio não entra (usar Remarcar).
