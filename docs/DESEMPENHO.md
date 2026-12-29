# Auditoria de desempenho — 24/12/2026 (VPS, ambiente de teste)

Medido com um salão fictício de 1 ano de uso: 5 profissionais, 13.600 agendamentos, 1.500 clientes (já apagado).
Servidor: mediana de 5 acessos. Navegador: Chrome simulando celular, processador 4x mais lento, internet do
escritório. Não medidos: `/admin`, Divulgação (desligada), convite e cadastro de salão.

## Resultado por página

| Página | Salão novo | Salão movimentado | Situação |
|---|---|---|---|
| Início (landing), blog, entrar, termos | 8–40 ms | — | boa |
| Agendamento público | — | 28–36 ms | rápida; cai mal quando a conexão falha (A2) |
| Painel, visão geral | 132 ms | **513 ms** | contagem lenta (B2) |
| Agenda | 66 ms | 125 ms | rápida; A1, A2, A3, B4 |
| Clientes | 56 ms | 116 ms | **corta em 1.000** (A1) |
| Ficha do cliente | — | 106 ms | calcula o salão inteiro para um cliente (C) |
| Serviços | 64 ms | 90 ms | boa |
| Pacotes | 64 ms | 95 ms | **corta em 1.000 clientes** (A1) |
| Estoque, Campanhas, Galeria, Equipe | 45–59 ms | 49–66 ms | boas |
| Recuperar | 56 ms | 118 ms | boa; HTML de 438 KB |
| Caixa e Comissões | 111 ms | **640 ms** | **comissão errada** (A1) e fila de consultas (B1) |
| Relatórios, Configurações | 58–61 ms | 70–85 ms | boas |
| Agenda na TV | — | 63 ms | boa |

10 acessos ao mesmo tempo: agendamento público 138 ms; visão geral ~1 s; agenda 0,7 s; nenhum erro.
O limite é o processo do site (1 núcleo), não o banco.

## A. Graves — corrigidos em 24/12/2026 (só no ambiente de teste)

A tabela acima é de ANTES das correções.

1. **Lista cortada em 1.000 linhas.** Comissão agora é somada no banco (`commission_totals`); listas que crescem usam
   `buscarTodos` (`src/lib/supabase/consulta.ts`), que pagina. Regra para código novo: toda lista sem `limit` de tabela
   que cresce passa por `buscarTodos`, com ordem terminando em `id`; soma de dinheiro vai para o banco.
2. **Erro de conexão virava "vazio".** `carregar`/`carregarUma` lançam quando a consulta cai (rede, 5xx, 429) e deixam passar
   negativa de permissão; `exigir` lança em qualquer erro (dinheiro). `TelaDeErro` aparece e tenta de novo a cada 20 s.
   Na visão geral, só a agenda do dia derruba a página; cartões acessórios continuam sumindo sozinhos.
3. **Agenda e sino ao vivo.** Migração liga `appointments` e `schedule_blocks` na publicação. A agenda atualiza por trás, junta
   mudanças seguidas (400 ms) e confere ao reconectar ou ao voltar do bloqueio do celular.
4. **Troca de versão.** O `Dockerfile` grava `NEXT_DEPLOYMENT_ID`: aba antiga é recarregada ao navegar. O que falha num clique mostra
   "Saiu uma versão nova. Atualizar agora".

Conferido no teste com o salão fictício: comissões iguais ao banco, 1.500 de 1.500 clientes, novo agendamento na tela em
cerca de 1 s sem piscar, banco parado e religado (as telas voltam sozinhas) e troca de versão com abas abertas.
Servidor depois: Caixa e Comissões 120–131 ms (era 640). O pulo ao abrir a agenda (B4) continua.

**Ordem obrigatória ao publicar:** a migração `20261225_comissoes_e_ao_vivo.sql` vem ANTES do código. Sem ela, Caixa mostra a
tela de erro. Na nuvem ela **não foi aplicada**; na virada, `deploy/03-restaurar.sh` aplica.

## B. Ganhos rápidos

Feitos em 24/12/2026 (só no ambiente de teste): itens 2, 3 e 4, mais "reduzir movimento" e o `transition-all` do botão padrão (C).

| Medida | Antes | Depois |
|---|---|---|
| Visão geral, salão movimentado (servidor, mediana de 10) | 548 ms | 220 ms |
| Visão geral, salão novo | 145 ms | 114 ms |
| Pulo ao abrir a agenda (CLS), celular / computador | 0,38 / 0,09 | 0 / 0 |
| JavaScript por página | 277–419 KB | 237–378 KB (cerca de 41 KB a menos) |

- Agenda: aviso, lista de espera e horários entram juntos. Se o aviso atrasar, a agenda espera no máximo 1,2 s depois dos horários;
  nesse caso o pulo ainda pode acontecer.
- "Primeiros passos" pergunta só se existe (`limit`), sem contar. Regra: não usar `count: "exact"` em `appointments` na abertura de tela.
- Falta: item 5.

**Página pública (item 6), 24/12/2026, só no teste.** Celular simulado com internet lenta (150 ms de atraso, 1,6 Mbps, processador 4x mais lento):

| Medida | Antes | Depois |
|---|---|---|
| Serviços na tela, salão com galeria | 2,4 s | 0,4–0,9 s |
| Serviços na tela, salão de exemplo | 2,3 s | 0,4 s |
| Pulo (CLS), salão com galeria | 0,14 | 0 a 0,004 |
| Resposta do servidor | 33–39 ms | 52–73 ms |

- Serviços, equipe, descontos, categorias e galeria saem no HTML (`getCatalogo`). Se essa busca cair, o celular busca como antes
  (caminho não exercitado depois da mudança).
- "Olá, Ana!" passou para o título da etapa: o nome só existe no aparelho, e a linha extra empurrava a tela.
- Recarregar no meio do pedido espera o rascunho em vez de piscar a lista.

1. **Caixa:** ~11 consultas uma atrás da outra; juntar em paralelo (a mais lenta, a comissão, caiu de 280 para 19 ms).
2. **Permissão conferida linha a linha** (`has_permission(salon_id, …)` nas políticas de `appointments`): contar 13.600
   agendamentos leva 210 ms. Na visão geral, a contagem do "primeiros passos" só precisa saber se existe um.
3. **Biblioteca de animação inteira em todas as páginas**, até na landing (48 KB, chunk com `domMax`): em
   `MotionProvider`, importar só `domAnimation` de um arquivo próprio.
4. **Agenda pula ao abrir** (CLS 0,28; o bom é até 0,1): o aviso "De olho na agenda" entra depois e empurra tudo.
   Na página pública, 0,17 em um salão real.
5. **API sem compressão:** falta `encode` no bloco `DOMINIO_API` dos dois Caddyfiles.
6. **Página pública** busca serviços e profissionais só depois de abrir; dá para mandar prontos do servidor.

## C. Animações

- Sem conflito entre CSS e a biblioteca no mesmo elemento, sem animação infinita pesada, fundo travado com modal aberto.
- **"Reduzir movimento" do celular é ignorado nos modais** (o CSS respeita): falta `MotionConfig reducedMotion="user"`.
- `transition-all` no botão padrão (`ui.tsx`): trocar por propriedades específicas.
- Letra amarela em fundo creme nos botões "Lembrar" da agenda: difícil de ler.

## D. Pode esperar

- Arquivos grandes: `BookingApp` (3.000 linhas), `FinanceManager` (2.800), `AgendaManager` (2.650). Refatorar aos
  poucos, ao mexer neles; não é o que deixa lento.
- Índice repetido em `notifications`; cache do `sw.js` cresce a cada versão; ficha do cliente roda dois relatórios do salão.

## E. Troca de páginas — publicado em 29/12/2026

Do clique ao conteúdo, no site no ar, salão fictício com 600 clientes e 4.000 agendamentos (celular: processador 4x mais lento).

| | Antes | Depois |
|---|---|---|
| Computador, maioria das páginas | 320–360 ms | 30–110 ms (duas em 250–310) |
| Computador, agenda | 611 ms ou mais | 199 ms |
| Celular, agenda | 931 ms | 277 ms |
| Celular, clientes | 535 ms | 312 ms |

- `LinkPainel` busca a página ao parar o mouse ou encostar o dedo; no celular as abas de baixo são buscadas 1,5 s depois de
  abrir ou voltar ao app. Links novos do painel devem usar ele, não o `Link` do Next.
- Não criar `loading.tsx` no painel: o React segura qualquer esqueleto por ~0,3 s. O `PanelShell` mantém a página atual e
  só mostra esqueleto depois de 400 ms.
- Página buscada vale 30 s (`staleTimes`). Gravação feita no navegador renova tudo (`src/lib/supabase/gravou.ts`): função
  nova do banco que grava precisa ter nome que comece com um dos verbos da lista `GRAVA`.
- Horários, espera e avisos de hoje vão junto com a página da agenda (`agenda/abertura.ts`).
- `zulan-app:antes-desempenho` é a imagem anterior.
