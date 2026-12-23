# Continuar a migração para a VPS

> **Situação em 23/12/2026.** O ensaio está no ar em https://teste.zulan.com.br e o login com conta
> real funciona. A produção (`zulan.com.br`) continua na Vercel + Supabase Cloud, sem mudança.
> O roteiro completo, com os comandos, é o [MIGRACAO-VPS.md](MIGRACAO-VPS.md).

Este repositório é público: não escreva aqui senha, chave, IP nem dado de cliente.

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

### 1. E-mail (Resend) — paramos aqui
Só falta a chave; host, remetente e modelos já estão configurados.
- [ ] Em https://resend.com/api-keys, criar `zulan-vps` com *Sending access* e domínio `zulan.com.br`.
      Não apagar as outras chaves: a produção pode estar usando uma delas.
- [ ] Na VPS, preencher `SMTP_PASS=` no `.env` e rodar `./dc up -d --no-deps auth`
- [ ] Testar "Esqueci a senha" com o próprio e-mail. A senha nova vale só no teste.

### 2. Notificações (Firebase)
- [ ] Copiar da Vercel os 7 valores `NEXT_PUBLIC_FIREBASE_*` para o `.env`
- [ ] Gerar o JSON da conta de serviço e pôr em `FIREBASE_SERVICE_ACCOUNT_JSON`, em uma linha
- [ ] Remontar o site (os `NEXT_PUBLIC_*` entram na montagem) e recriar `functions`
- [ ] Ativar num celular próprio e receber um aviso

### 3. Cobrança (Asaas)
- [ ] No ensaio, usar **só** chave e token do **sandbox**: a cópia tem assinaturas de verdade

### 4. WhatsApp
- [ ] Conectar um número **de teste**, nunca o do salão
- [ ] Rodar `./05-ligar-jobs.sh`, agendar para o próprio telefone e receber a mensagem

### 5. IA (opcional)
- [ ] `OPENAI_API_KEY` e `DEEPSEEK_API_KEY`, da Vercel

### 6. Backup fora da VPS — obrigatório antes da virada
- [ ] Escolher onde guardar (Cloudflare R2, Backblaze ou S3), configurar o `rclone` e `RCLONE_DESTINO`
- [ ] Agendar o `backup.sh` e **testar a restauração**

### 7. Porta de entrada definitiva — obrigatório antes da virada
Hoje os acessos passam pelo Caddy do outro sistema, por uma ligação temporária.
- [ ] Decidir: proxy independente (recomendado) ou incluir os domínios no código do outro sistema
- [ ] Descobrir quem publica as atualizações do outro sistema
- [ ] Incluir o redirecionamento de `www`: o modo `PROXY_EXTERNO` ainda não trata `DOMINIO_REDIR`
- [ ] Fazer fora do horário do outro sistema e com o ok do dono: o site dele sai do ar por segundos

### 8. Terminar o ensaio
- [ ] Criar e cancelar um agendamento, enviar uma foto, agendar pelo link público, abrir no celular
- [ ] Preencher `ACME_EMAIL` (só tem efeito se o Caddy do Zulan passar a cuidar do HTTPS)

### 9. Virada
- [ ] Seguir a Parte 3 do [MIGRACAO-VPS.md](MIGRACAO-VPS.md). **Os dados são copiados de novo nesse
      dia:** a cópia do ensaio parou em 23/12/2026, 11h35.

## Fora da migração

- **Branch `feat/capa-e-passos`:** foto de capa do salão e nova seção "Como funciona". Não está na VPS
  nem na produção. Falta testar o envio real de uma capa e juntar na `master`.
- **Preço diferente na página inicial:** a coloração aparece a R$ 120 no topo e a R$ 180 na nova seção.
- **Desempenho na VPS:** o login usa HS256 e a lista de chaves públicas vem vazia, então
  `src/lib/supabase/jwks.ts` a busca de novo a cada acesso. Funciona, só gasta uma ida a mais.

## Se algo sair do lugar

Na VPS, em `/opt/zulan/app/deploy`:

| Situação | Comando |
|---|---|
| Conferir tudo (só lê) | `./verificar.sh` |
| O teste parou de abrir depois que o outro sistema foi atualizado ou reiniciado | `./ligar-no-proxy.sh` |
| Desfazer a ligação com o outro sistema | `./ligar-no-proxy.sh --desligar` |
| Remontar o site depois de mudar o código | `git pull`, `./dc build --builder zulan app`, `./dc up -d --no-deps app` |
| Ver erros do site | `./dc logs --tail 50 app` |

## Para o Claude que continuar daqui

1. O outro sistema da VPS está em produção e atende clientes. Não pare, reinicie nem altere nada dele
   sem o ok do dono. Confira se o site dele responde antes e depois de cada passo.
2. `deploy/.env` e `deploy/dumps` têm segredos e dados pessoais: não mostre nem commite.
3. O dono não usa terminal no dia a dia: passos curtos, um comando por vez, e segredos nunca no chat.
4. Não aplique nada no Supabase da nuvem sem ele pedir.
