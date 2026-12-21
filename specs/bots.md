# OpenWork Bots: plano para um "Grok Bot" open source

Status: proposta · Data: 2026-12-21

## 1. O que é o Grok Bot (referência)

O Grok Bot foi lançado pela xAI em beta em 11/08/2026. É "um time de agentes sempre ativos" que trabalham como colegas de equipe. Os conceitos centrais, segundo a documentação oficial (docs.grok.com/grok-bot):

| Conceito | O que é |
|---|---|
| **Bot** | "Um colega de IA durável, com nome, função, **conversa própria** e contexto que cresce com o tempo." |
| **Bot primário** | Seu ponto de contato principal. Fala com você por iniciativa própria e **coordena os outros bots**. |
| **Grupo** | Uma conversa com 2 a 6 bots e você, voltada a um resultado. Os bots passam trabalho entre si e "só te chamam para decisões". |
| **Mensagem bot→bot** | "Bots podem mandar mensagens uns aos outros de forma independente." A entrega é assíncrona: quem recebe acorda, trabalha e responde depois. |
| **Skill** | Um processo salvo e reutilizável. Você "ensina" uma tarefa uma vez e ela vira skill. |
| **Routine** | Uma skill rodando por **agenda** ou **gatilho** (email, Slack, GitHub, webhook...). |
| **Computador** | Um computador na nuvem persistente, com browser, terminal e arquivos. O trabalho continua com o notebook fechado. |
| **Memória** | Cada bot tem a sua. Alguns fatos sobre você são compartilhados entre todos. Há um log datado do que foi feito. O bot salva sem perguntar. |
| **Apps** | Conectores OAuth e MCP. Um bot pode adicionar um MCP sozinho. |
| **Aprovações** | Emails e mensagens saem como **rascunho** com um card "Needs approval". O **auto-review** (um segundo modelo) revisa ações arriscadas. As opções são "Allow once / Always allow / Deny". |
| **Interrupção** | Uma mensagem sua tem prioridade sobre o trabalho em background e pode redirecionar o turno atual. |

Layout descrito na documentação:

```
┌──────────────┬───────────────────────────────┬──────────────────┐
│ ★ Grok (prim)│  # Pesquisador                │  Computador      │
│   Pesquisador│                               │  (preview ao vivo│
│   Redator    │  você: acha 10 leads de SaaS  │   do browser /   │
│   Financeiro │  bot: ok, vou pedir ao Redator│   terminal do    │
│ ─ Grupos ─   │  ↳ handoff → Redator          │   bot)           │
│   #lançamento│  [card: Needs approval: email]│                  │
│ + Novo bot   │                               │  [Assumir]       │
│ Conectar apps│  > mensagem...          🎤    │                  │
└──────────────┴───────────────────────────────┴──────────────────┘
```

Imagens públicas, do guia da Composio, que **não é oficial**. Não consegui ver o conteúdo delas, só os rótulos:

- Hero: https://framerusercontent.com/images/QJWnt3pJwSn4hxbGJEOQ2Qiq1w.webp
- Diagrama conceitual (da Composio): https://framerusercontent.com/images/y2Cqx6IZ45XwtIiGt32hkvBPWA.webp
- Primeiro prompt: https://framerusercontent.com/images/6aJv1EtDKTPU2QD6LNG80Jpu0qA.png
- "Swarm" pronto: https://framerusercontent.com/images/g6Opi80w7cGY8UodW0E8jiLKNI.png
- Bloqueio no meio da tarefa: https://framerusercontent.com/images/dZDq8mSpShc4yBcLQKMt6qfonyI.png

Fontes:

- https://grok.com/news/introducing-grok-bot
- https://docs.grok.com/grok-bot
- https://composio.dev/content/guide-to-frok-bot
- https://www.mindstudio.ai/blog/grok-bot-ai-agent-fleet/

## 2. Diagnóstico do OpenWork atual

Hoje o OpenWork é um **disparador de tarefas**, e não um time de colegas.

| Hoje | Problema |
|---|---|
| Um "agente" é um `work_deployment`: tarefa + pasta + agenda (`packages/core/src/work.ts`) | Ele não tem identidade nem conversa contínua. |
| Cada execução cria uma **sessão nova** (`opencode/src/work/scheduler.ts`) | O agente esquece tudo entre execuções e não dá para conversar com ele. |
| A comunicação é de mão única: agente→inbox do usuário (`work_message`) | Não existe agente↔agente nem usuário→agente durante o trabalho. |
| Subagentes só existem via ferramenta `task` (pai→filho e volta) | Não há colaboração entre pares. |
| As execuções nunca perguntam nada: o que pediria permissão é negado (`work/permission.ts`) | O agente trava em vez de pedir aprovação. |
| Os gatilhos são só agenda (`every 10m`, `daily at`...) | Não reage a email, webhook, GitHub e afins. |
| O runtime em uso é o V1 (`opencode/src/session/prompt.ts`) | O Core V2, que é exatamente o que precisamos, ainda não está ligado. |

**O que é bom e fica:**

- O motor de LLM e as ferramentas.
- O MCP.
- As permissões (`PermissionV2`).
- O servidor HTTP, o SSE e o SDK.
- A TUI (Solid/opentui) e o i18n.
- O catálogo de integrações.
- Os templates.
- O processo `openwork background`.
- Acima de tudo, o **Session Core V2** (`packages/core/src/session/`), que já tem:
  - uma **inbox durável** por sessão (`session_input`: admit → promote);
  - `SessionExecution.wake(sessionID)` para acordar uma sessão;
  - um `RunCoordinator`, que serializa por sessão e roda sessões diferentes em paralelo;
  - entrega `steer` (redirecionar o turno atual) e `queue` (esperar ficar ocioso).

Essa é literalmente a semântica do Grok Bot: "sua mensagem tem prioridade e redireciona o turno" corresponde a `steer`; "o bot acorda, trabalha e responde depois" corresponde a `queue` + `wake`.

**Conclusão:** não é preciso começar um projeto do zero. O que precisa ser **refeito é a camada de produto** (`work/*` e as páginas `tui/src/work/*`). O motor fica. A mudança conceitual é:

> **Um bot é uma sessão eterna com identidade. Mandar mensagem para um bot = admitir um input na inbox dessa sessão e acordá-la.** Usuário, outros bots, rotinas e gatilhos usam o mesmo caminho.

## 3. Arquitetura alvo

```
                ┌──────────── openwork daemon (sempre ligado) ────────────┐
 Usuário (TUI,  │                                                          │
 app, Slack,    │   BotDirectory ── bots, grupos, memória, skills, rotinas │
 Telegram) ───► │        │                                                 │
                │        ▼                                                 │
 Gatilhos  ───► │   BotMail.send(to, from, text, thread)                   │
 (email,        │        │  = SessionV2.prompt(bot.sessionID, input, steer|queue)
 webhook,       │        ▼                                                 │
 GitHub,        │   session_input (inbox durável) ─► SessionExecution.wake │
 agenda)        │        │                                                 │
                │        ▼                                                 │
                │   SessionRunner (V2) ── ferramentas: message_bot, memory,│
                │        │                skill, browser, shell, MCP, ...  │
                │        ▼                                                 │
                │   Approvals (drafts, auto-review, regras) ─► usuário     │
                └──────────────────────────────────────────────────────────┘
                         │ eventos (SSE) ─► todas as UIs ao vivo
```

### 3.1 Modelo de dados (novo, em `packages/core/src/bot/sql.ts`)

```ts
bot          { id, name, avatar, role /* função em texto livre */, primary: bool,
               agent /* config agent base */, model, session_id /* a conversa eterna */,
               access, status /* idle|working|waiting_approval|paused */, created_at }
bot_group    { id, name, session_id? , created_at }
bot_group_member { group_id, bot_id }
bot_message  { id, thread_id, from_kind /* user|bot|trigger|routine */, from_id,
               to_kind /* bot|group|user */, to_id, text, session_input_id, created_at }
bot_memory   { id, bot_id? /* null = fato compartilhado do usuário */, kind /* fact|rule|log */,
               text, created_at }
bot_skill    { id, bot_id?, name, steps_md, created_at }
bot_routine  { id, bot_id, skill_id?, prompt, trigger_kind /* schedule|webhook|email|github|file */,
               trigger_config, enabled, next_run_at }
bot_approval { id, bot_id, kind /* email|message|shell|purchase|... */, payload,
               status /* pending|allowed|denied */, rule /* once|always */, created_at }
bot_budget   { bot_id, day, tokens, cost, bot_messages_sent }
```

`work_deployment`, `work_run` e `work_message` são migrados: cada deployment vira um bot e uma rotina.

### 3.2 Runtime

- **Ligar o Core V2 de verdade.** É o pré-requisito de tudo. O `SessionRunner` V2 passa a ser o loop de cada bot, com uma chamada `llm.stream` por turno, como manda o AGENTS.md.
- **Uma sessão por bot, que nunca acaba.** A compaction (`session/compaction.ts`) e o `context-epoch` seguram o contexto, e o que importa vai para `bot_memory`.
- **`openwork daemon`** evolui do `openwork background`. É o processo sempre ligado e cuida de:
  - rotinas;
  - gatilhos;
  - acordar bots com inbox pendente.
- Ao reiniciar, o daemon drena as inboxes pendentes. Retomar um turno de provider interrompido exige um design explícito, conforme o AGENTS.md. Na v1, o bot recebe um input sintético do tipo "você foi interrompido, verifique o estado".

### 3.3 Comunicação

Novas ferramentas para os bots:

- `message_bot({ to, text, thread?, expect_reply })`
  - Admite um input `queue` na inbox do destinatário, com a origem marcada (`from: bot X`).
  - Se `expect_reply` for verdadeiro, o remetente recebe a resposta como input quando ela chegar. O remetente **não bloqueia**.
- `message_group({ group, text })`: faz fan-out para os membros. No histórico de cada bot aparece "[#grupo] Fulano: ...".
- `message_user({ text, urgent })`: vai para o chat do bot com o usuário e gera notificação.
- `list_bots()`: devolve nome e função de cada bot, para o bot primário saber para quem delegar.

**Proteções contra loop** (o Grok Bot não tem chave para isso; nós teremos):

- limite de mensagens bot→bot por thread e por hora;
- profundidade máxima de handoff;
- orçamento diário de tokens e custo por bot (`bot_budget`);
- detector de ping-pong: mesma thread com N trocas sem nenhuma ferramenta "de trabalho" pausa a thread e avisa o usuário.

### 3.4 Conversa em vez de configuração

- **Não existe mais o formulário "Deploy agent".** Você diz ao bot primário algo como: "Cria um bot que acompanha meus emails de clientes toda manhã."
- O bot primário usa as ferramentas `create_bot`, `create_routine`, `update_bot` e `teach_skill`.
- A configuração fica visível e editável, mas o caminho principal é o chat.
- "Ensinar tarefa": depois de uma tarefa bem-sucedida, o bot propõe "salvar como skill?". A skill é gravada em markdown em `bot_skill` e reutiliza o sistema de skills existente.
- O bot salva memória sozinho (`memory` tool, já existe). Você pode perguntar "o que você lembra de mim?" ou dizer "esquece isso".

### 3.5 Autonomia e "computador"

O **workspace** padrão é uma pasta por conta (`~/.openwork/computer`), compartilhada pelos bots. As ferramentas são:

- **Shell e arquivos:** as que já existem.
- **Browser:** Playwright ou um MCP de browser com perfil persistente, para que os logins sobrevivam.
- **Sandbox opcional:** um container Docker por conta, como modo "nuvem" self-hosted. Usar uma VPS rodando o `openwork daemon` dá o mesmo resultado que o "computador na nuvem" do Grok.
- **Gatilhos na v1:**
  - agenda (já existe);
  - webhook HTTP (`POST /bot/{id}/hook`);
  - email (IMAP polling);
  - GitHub (webhook);
  - mensagem no Slack ou Telegram;
  - mudança de arquivo.
- **Iniciativa:** uma rotina "check-in" do bot primário, por exemplo de manhã, que lê o estado de todos os bots e decide se fala com você.

### 3.6 Aprovações (substitui "negar tudo")

- Uma ação que pede permissão cria um `bot_approval` e coloca o bot em `waiting_approval`. O bot pode **seguir com outras coisas** da inbox enquanto espera.
- O usuário vê um card no chat do bot e na lista "Precisa de você", e escolhe **Permitir uma vez / Sempre permitir / Negar**. A escolha vira input na inbox e o bot acorda.
- **Rascunhos por padrão** para ações externas: email, postagens e mensagens.
- **Auto-review:** um modelo barato avalia comandos de shell e chamadas de MCP de escrita antes de executar. Se aprovar, a ação segue sem incomodar o usuário. As regras "Perguntar antes" vencem as regras "Permitir automaticamente".
- Reaproveita o `PermissionV2` e a tabela `work_permission`.

### 3.7 Interface

- **TUI (primeiro):** três colunas, como no esboço acima.
  - Sidebar com o bot primário fixado, os bots, os grupos, "Precisa de você (3)" e "+ Novo bot".
  - Chat do bot no centro, com cards de handoff, aprovação e rascunho.
  - Painel direito com a atividade ao vivo: ferramenta atual, arquivos criados e o browser em texto ou screenshot.
- Atalhos: `Ctrl+K` para a paleta e `@bot` para mencionar no composer.
- **App/desktop** (`packages/app`): a mesma estrutura, com preview real do browser.
- **Pontes:** Slack (o `packages/slack` vira "1 bot = 1 app/handle"), Telegram e WhatsApp, para falar com os bots pelo celular.

## 4. Fases

Cada fase entrega algo usável.

### Fase 0: Fundação (2 a 3 semanas)

- Ligar o Core V2 (`SessionV2.prompt` + `SessionExecution` + `SessionRunner`) como runtime das sessões do OpenWork, atrás de uma flag.
- `openwork daemon`: um processo único sempre ligado, com servidor, scheduler e wake das inboxes.
- **Pronto quando:** uma sessão recebe `SessionV2.prompt` com `steer` e com `queue` enquanto roda, e se comporta como manda o AGENTS.md. Os testes ficam em `packages/core`.

### Fase 1: Bots com conversa (2 semanas)

- As tabelas `bot` e `bot_memory`, mais `BotDirectory` em `packages/core/src/bot.ts`, e os schemas em `packages/schema`.
- Bot = sessão eterna. Rotas `/bot` em Protocol e Server, `bun run generate` no client.
- Bot primário criado no primeiro uso. As ferramentas `create_bot` e `update_bot`.
- TUI: a nova sidebar e o chat por bot, com o "Deploy" antigo removido.
- Migração: `work_deployment` → `bot` + `bot_routine`.
- **Pronto quando:** você conversa com um bot, fecha a TUI, abre de novo e a conversa e a memória continuam lá.

### Fase 2: Bots conversando entre si (2 semanas)

- `message_bot`, `message_group`, `message_user` e `list_bots`, mais as tabelas `bot_message` e `bot_group`.
- Delegação pelo bot primário.
- As proteções contra loop e `bot_budget`.
- TUI: cards de handoff e grupos.
- **Pronto quando:** "Primário, pede ao Pesquisador 5 concorrentes e ao Redator um resumo" funciona sem você intervir, e tudo aparece nos chats.

### Fase 3: Trabalho sozinho (2 semanas)

- `bot_routine` com agenda e gatilhos: webhook, email, GitHub e arquivo.
- `teach_skill` e `bot_skill`.
- Check-in proativo do bot primário.
- **Pronto quando:** um email chega, o bot acorda, trabalha e te avisa, sem nenhuma UI aberta.

### Fase 4: Aprovações de verdade (1 a 2 semanas)

- `bot_approval`, rascunhos e cards.
- Auto-review e as regras "perguntar antes" e "permitir automaticamente".
- Notificações no sistema operacional e no celular, via ponte.
- **Pronto quando:** um bot prepara um email, você aprova no card e ele envia.

### Fase 5: Computador e alcance (contínuo)

- Browser persistente e o painel de atividade ao vivo.
- Modo Docker/VPS.
- Pontes de Slack e Telegram, uma por bot.
- Paridade no app/desktop.
- Templates de bot, para compartilhar a configuração sem logins ou histórico.

## 5. O que remover ou reaproveitar

| Item | Decisão |
|---|---|
| `core/src/work.ts`, `work/sql.ts` | Dividir. Inbox, todos, agenda e memória vão para `bot`. Deployments e runs são migrados e depois removidos. |
| `opencode/src/work/scheduler.ts` | Passa a apenas admitir inputs na inbox do bot, sem criar sessões novas. |
| `tool/deploy.ts` | É substituído por `create_bot` e `create_routine`. |
| `tui/src/work/pages/*` | Reescrever: sidebar de bots e chat. Manter integrações, modelos e skills. |
| `tui/src/work/templates.ts` | Vira templates de bot. |
| `packages/slack` | Vira a ponte por bot. |
| Agente `work` (prompt) | Vira o prompt base dos bots. O bot primário ganha um prompt de coordenador. |

## 6. Decisões em aberto

1. **Nome e marca.** "OpenWork Bots"? Evitar "Grok" por causa de marca registrada.
2. **Local-first ou servidor.** Rodar o daemon no PC, numa VPS, ou nos dois?
3. **Provedores de modelo.** Um modelo por bot, ou um padrão com override?
4. **Pontes prioritárias.** Telegram, WhatsApp ou Slack primeiro?
5. **Limites padrão** de orçamento e de mensagens entre bots.
