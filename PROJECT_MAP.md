# PROJECT_MAP — Dih Agents PWA

> **Nota para assistentes de código:** Consulte este mapa antes de ler arquivos inteiros. O `index.html` é grande (~23k linhas) — use buscas direcionadas (`rg`) e leituras por intervalo de linhas (`StartLine`/`EndLine`) com base nas âncoras abaixo.

## Raiz do repositório
| Arquivo | Função |
| --- | --- |
| `index.html` | App PWA (~24,4k linhas; HTML, Firebase/Firestore, Chat, Configurações, Escritório 2D/3D, Ideias, Auto-Heal, Obscura, Espaços). Versão atual: `v1.3.0`. |
| `styles.css` | Estilos completos e temas (Escuro / Claro / One UI Fluid AI / modais / mobile-first), extraídos do `index.html`. |
| `dih-tools.js` | Definições declarativas puras (`window.DIH_TOOLS_DECLARATIONS` e `window.ROLE_CONTRACT_TEMPLATES`), carregadas antes do script principal. |
| `office.js` | Módulo extraído do Escritório 2D/3D (`window.DihOffice`: layout, filtros, renderização de lista e cálculo de `gerenciar_estacao_escritorio`). |
| `sw.js` | Service Worker (cache offline incluindo `styles.css`, `dih-tools.js` e `office.js`, atualização manual via `SKIP_WAITING` e interceptação `POST /share-target` com Cache API `dih-share-target-temp`). |
| `token-optimizer.js` | Otimizador universal de payload (limite de histórico, orçamento `maxChars`, limpeza de mídias/anexos antigos e truncamento inteligente). |
| `changelog.json` | Versão semântica e histórico exibido em **Configurações → Atualizações**. |
| `manifest.json` / `icon.svg` | Metadados, ícone e `share_target` (`POST multipart/form-data` para textos, links, imagens, áudios, vídeos e PDFs). |
| `assets/avatars/` | Avatares otimizados (públicos) prontos para uso pelo app. |
| `design-refs/` | Referências **locais** (ignorada no `.gitignore`): `layouts/` (mockups S22, S9, PC e temas adaptativos), `inspiracoes/` (prints e referências visuais) e `avatares-orig/` (avatares originais em alta resolução). |

## Seções principais em `index.html`
| Área | Âncora / Linhas aproximadas | Símbolos principais |
| --- | --- | --- |
| **CSS & Temas (Escuro / Claro / One UI Fluid AI)** | `styles.css` | `:root[data-theme="fluid"]`, `.office-filters`, `.update-apply-btn`, `.obscura-task-card`, `.rc-*`, `.compras-summary-card`, `.needs-you-*`, `.share-sheet-*`, `.tool-approval-*` |
| **UI Principal & Escritório** | `~64–200` | Sidebar minimalista (lista `MEUS AGENTES`/`EQUIPE` oculta; apenas `Nova conversa` → **Dih** e itens globais). **`Escritório`** em lista vertical minimalista AMOLED (avatar + nome curto + área curta + status + chevron `›`, botão `#officeNewAgentBtn` **`+ Novo`** e `← Voltar` mobile); botão `#headerBackOfficeBtn` (`← Dih`) volta do chat de especialistas para o Diretor. |
| **Modais** | `~7746–9100` | `#settingsModal`, `#needsYouModal` (Central de Triagem: Ideias, Pesquisas Obscura/yt-dlp/trends_30d e Recompras), `#ideaEditorModal`, `#obscuraResearchModal` |
| **Estado, Firestore & Sync (`dih_sync`)** | `~8740–11050` | `STORAGE_KEYS`, `initFirebase()`, `pushHistoryToCloud()`, `db.collection('dih_sync')` |
| **Avatares DiceBear & TTS** | `~11580–11700` / `~18558–19250` | `getDefaultAvatarUrl()`, `getAgentAvatarUrl()`, `speakText()`, `generateDailyAudioBriefing()` (`#audioBriefingBtn`, `#audioBriefingPlayer`), Kokoro-FastAPI / Gemini TTS |
| **Tools (Function Calling) & Prompt Base** | `~9906–10550` / `~12941–14350` | `DIH_TOOLS`, `TOOLS_REQUIRING_APPROVAL` (+ `create_calendar_event`, `add_video_to_playlist`), `executeDihTool()`, `list_purchases`, `upsert_purchase`, `sync_gmail_purchases`, `list_bills`, `sync_gmail_bills`, `sync_gmail_receipts_drive`, `sync_gmail_triage`, `sync_gmail_docs`, `search_drive_files`, `read_drive_file`, `list_calendar_events`, `create_calendar_event`, `search_contacts`, `list_youtube_playlists`, `list_playlist_videos`, `add_video_to_playlist`, `get_maps_route`, `consultar_brasil_api`, `gerenciar_estacao_escritorio` |
| **Envio de Mensagens & TokenOptimizer** | `~4820–7660` | `sendMessage()`, `MAX_TOOL_CALL_ROUNDS` (`20`), `API_REQUEST_TIMEOUT_MS` (`120s`; `180s` com tools/thinking, 1 retry), `LOCAL_API_TIMEOUT_MS`/`LOCAL_TOOL_EXEC_TIMEOUT_MS` (`600s`), `isLocalProviderActive()`, `createToolLoopDetector()`, `fetchWithTimeout()`, `withTimeout()`, `AbortController` por agente |
| **Atualizações (SW manual + Commits GitHub)** | `~11195–11675` | `fetchGithubCommitsList()`, `classifyCommitType()`, `computeUpdateImpact()` (`requiresRelogin`), `renderUpdatePreviewCard()`, `checkForUpdatesSilently()`, `checkForAppUpdates()`, `markUpdateAvailable()`, `#updatePreviewCard`, `dih_agents_commits_cache_v1`, `dih_reopen_settings_tab` |
| **Compras (`dih_sync` migrado)** | `~25300+` | Módulo fixo **Compras & Entregas** / `purchases` / 17Track removido; migração única automática `migratePurchasesToSpaceOnce()` para o Espaço **Compras & Recompras** do agente `dih`. |
| **Escritório (Lista Vertical Minimalista)** | `~17070–17195` | `getShortAgentArea()`, `renderOfficeView()`, `openOfficeView()`, `closeOfficeView()` (modos 2D/3D Three.js removidos). |
| **Feed & Ideias** | `~197–340` / `~18785–19215` | Seletor segmentado `Feed \| Ideias` AMOLED. `Feed` sincronizado em `dih_sync/{syncId}/feed_posts` (+ `settings/feed_prefs` ao curtir, `generateFeedDigestPost()` consolidando dados reais). `Ideias` com cards de destaque (`Fazer agora` / `Dispensar`), `upsertIdea()` e `resolveIdeaApproval()`. |
| **Auto-Heal (erros & layout)** | `~22920–23085` | `reportAppError()` (`22985`), `checkOfficeFiltersLayout()` |
| **Pesquisa Web Híbrida (Obscura)** | `~23086–25610` | `enqueueWebResearchTask()`, `startWebResearchListener()`, `deliverWebResearchResultToChat()`, `handleIncomingShareTarget()` (`share_target`, `pendingSharePayload`, `#shareTargetSheetModal`) |
| **Biblioteca & Agentes / Espaços** | `~315–625` / `~21255–22480` | Telas AMOLED Preto (`#000000`) + Champagne (`#C9AE82`): **Biblioteca & Agentes** (cabeçalho Dih Diretor Geral, `#libApprovalBanner` espelhando `requestToolApprovalCard()`, grade 2 colunas `#spacesGrid`, barra rápida `#libQuickPromptForm`) e **Espaço Compras & Recompras** (grid 2×2 `Total Gasto`/`Em Trânsito`/`Pendentes`/`Recompra Próxima`, cards com barra de consumo, `exportReadOnlySpaceLayout()` somente leitura sem dados privados, rodapé `#comprasQuickChatForm`) + `#mobileBottomNav`. |

## Workflows (`.github/workflows/`)
- `run-routines.yml` — Rotinas agendadas (cron `*/30 * * * *`): executa `run-routines.mjs`, `brainstorm-agentes.mjs`, `auditoria-custos.mjs` e `auto-heal.mjs`.
- `web-research.yml` — Pesquisa web via `workflow_dispatch` (inputs opcionais `url` e `prompt`): baixa o binário `h4ckf0r0day/obscura` (`v0.2.9` Linux `x86_64`, com fallback), instala `yt-dlp` para vídeos/Shorts e executa `scripts/pesquisa-web.mjs`.

## Scripts (`scripts/`)
- `run-routines.mjs` — Executa rotinas agendadas no Firestore (`routines`, `global_memory`, `agents/{agentId}/memory`, `histories`), ignora agentes `arquivado`, injeta Contrato de Cargo no `systemInstruction` e envia notificações Web Push (bloco 17Track/`purchases` removido).
- `brainstorm-agentes.mjs` — Gera 1 ideia autônoma/execução respeitando o teto diário (`5/dia`) em `dih_sync/{syncId}/ideas`.
- `auditoria-custos.mjs` — Estima consumo diário de chamadas/tokens e grava `metrics/cost_audit_YYYY-MM-DD`.
- `auto-heal.mjs` — Lê `app_errors` com `status == 'pendente'`, diagnostica via `gemini-3.5-flash-lite` e envia proposta para **Ideias**.
- `pesquisa-web.mjs` — Roteia vídeos/Shorts (YouTube e redes suportadas) para `yt-dlp` (metadados JSON + legendas VTT limpas), URLs comuns para Obscura headless (fallback HTTP), e suporta `--trends <tema>` (Hacker News Algolia + Reddit JSON dos últimos 30 dias -> `tipo: 'trends_30d'`), resume via `gemini-3.5-flash-lite` e grava em `dih_sync/{syncId}/web_research`.

## Protocolo de trabalho (Planejar → Executar → Revisar)
1. **Planejar:** antes de editar, consulte este `PROJECT_MAP.md` e liste exatamente quais arquivos/trechos serão alterados.
2. **Executar:** aplique a menor mudança limpa que resolve o problema (sem dependências extras).
3. **Revisar:** antes de commit/push, valide a sintaxe (`node --check` em scripts JS e blocos `<script>`), garanta compatibilidade com `sw.js` e `dih_sync`, e incremente o `CACHE_NAME` quando alterar o PWA.

## Fluxo de Trabalho & Regras de Desenvolvimento

### 1. Ambiente de Desenvolvimento
- Este projeto é desenvolvido, editado e commitado **exclusivamente pelo Antigravity**.
- Não sugerir uso de Claude Code, terminal manual ou outras IDEs externas.

### 2. Regras Técnicas Obrigatórias ao alterar código
- Sempre que modificar arquivos estáticos (`index.html`, `styles.css`, `dih-tools.js`, `office.js`, `manifest.json`, `icon.svg`, `changelog.json`, `token-optimizer.js`), incrementar o `CACHE_NAME` no arquivo `sw.js` (atual: `'dih-agents-v152'`).
- Preservar o funcionamento do **TokenOptimizer** universal (`token-optimizer.js`: modo configurável em `#settingsTab-context` entre **Automático** [12 mensagens / 12.000 caracteres na nuvem e 80% do `context_length` na IA local], **Enxuto** [`localLean: true`], **Desativado** [`bypass: true`] e **Personalizado** [`maxHistory`/`maxChars`], salvo em `dih_token_optimizer_cfg_v1` e sincronizado em `dih_sync/{syncId}/settings/token_optimizer`, sempre preservando `systemInstruction`, `functionCall`/`functionResponse` e `tool_calls`).
- Manter a sincronização em tempo real no **Firebase Firestore** (coleção `dih_sync`, subcoleções `agents`, `agents_spaces`, `purchases`, `bills`, `receipt_backups`, `triage_items`, `feed_posts`, `departments`, `global_memory`, `routines`, `histories`, `push_subscriptions`, `hr_logs`, `settings/permissions`, `settings/connectors` [permissões granulares `read`/`write`/`background` em `allow|ask|deny` integradas em `executeDihTool()`], `settings/feed_prefs`, `settings/gmail` [labelIds imutáveis + cursores de varredura paginada `purchasesLastPageToken`, `billsLastPageToken`, `receiptsLastPageToken` e status], `devices` e `model_profiles`) e a **Central de Conectores (`#appsModal`)** (busca, `Disponíveis | Conectados`, links oficiais, bottom sheet de conexão e conectores externos em `dih_custom_connectors_v1`).
- Ferramentas agrupadas por app em `dih-tools.js` e `executeDihTool()` (retorno compacto compatível com `TokenOptimizer` + paginação `pageToken` + aprovação obrigatória para `send`/`reply`/`trash`/`delete`/`share` e `POST`/`PUT`/`PATCH`/`DELETE` em conectores externos): `gmail_manage` (Gmail v1), `drive_manage` (Drive v3, sempre Lixeira `trashed: true`), `calendar_manage` (Calendar v3), `workspace_docs_sheets` (Docs v1 / Sheets v4) e `connector_http_request` (REST autenticado em conectores de `dih_custom_connectors_v1` / `#appsModal`), além das tools dedicadas de Gmail (`gmail_archive_or_label`, `gmail_create_draft`, `gmail_send_email`, `gmail_trash_messages`) e das tools de varredura paginada por cursor (`sync_gmail_purchases`, `sync_gmail_bills`, `sync_gmail_receipts_drive` com `continuarDeCursor`, `maxLotes` e `query` nativa).
- Seções de `#settingsModal` (`Modelos`, `Uso & Cotas`, `Memória`, `Ideias`, `Permissões` e `Dispositivos`): `Modelos` inclui **Histórico / Perfis salvos na conta** (`dih_sync/{syncId}/model_profiles/{profileId}` com cache offline `dih_model_profiles_cache`, indicador `"Com chave"` / `"Sem chave"` e auto-save ao atualizar modelos); `Memória` (`#settingsTab-memory`) oferece CRUD visual direto no Firestore e cache local para **Global** (`dih_sync/{syncId}/global_memory`) e **Por Agente** (`dih_sync/{syncId}/agents/{agentId}/memory` + exclusão de `learnedInsights`); `Ideias` (`#settingsTab-ideas`) reúne catálogo estático de 50 cards práticos em 5 categorias com filtro por chips e ações **Copiar** / **Usar no chat**; `Permissões` controla em tempo real `shouldRequireToolApproval()` (integrado a `TOOLS_REQUIRING_APPROVAL` em `executeDihTool()`) e **Bloqueio por biometria via WebAuthn** (`dih_biometric_credential_id_v1` local + botão **Entrar com biometria** na tela de login); `Dispositivos` registra cada aparelho em `dih_sync/{syncId}/devices/{deviceId}` com nome amigável, SO, versão do `sw.js` e `lastSeenAt`.
- Não alterar nem quebrar o script `scripts/run-routines.mjs` (GitHub Actions + Gemini + Web Push + etapa opcional de sync Gmail/Drive em 1 lote por cursor quando `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REFRESH_TOKEN` estiverem nas Secrets; bloco `purchases`/17Track migrado para o Espaço **Compras & Recompras** do `dih`).
- Nunca simular ou inventar dados pessoais, compras ou códigos de rastreio.

### 3. Fluxo de Documentação
- Ao finalizar releases ou mudanças relevantes, manter `changelog.json` (versão atual: `v1.3.0`, com campo opcional `requiresRelogin: true` para forçar volta à tela de login em atualizações críticas) e este `PROJECT_MAP.md` atualizados.

### 4. Política de Hotfix Isolado
1. **Exceções que devem ser feitas uma por vez e publicadas imediatamente sozinhas:**
   - Correções urgentes de segurança
   - Erros que travam o app (boot, tela preta, loop)
   - Mudanças no `manifest.json`
   - Mudanças ou regras no Firebase Firestore (`firestore.rules` / `dih_sync`)
2. **Protocolo obrigatório para hotfix:**
   - Alterar **SOMENTE** o mínimo necessário para resolver o problema.
   - Não misturar com novidades visuais, CSS, refatorações ou features pendentes.
   - Preservar `TokenOptimizer`, `dih_sync` e `scripts/run-routines.mjs`.
   - Validar sintaxe (`node --check sw.js` e blocos `<script>` inline de `index.html`).
   - Incrementar `CACHE_NAME` no `sw.js` (exceto quando for apenas `firestore.rules`).
   - Criar commit exclusivo (`fix(hotfix): ...` ou `fix(security): ...`) e executar `git push origin main`.


## Governança de Agentes (Contrato de Cargo & `hr_logs`)
- **Esquema de Contrato de Cargo (`dih_sync/{syncId}/agents/{agentId}`):**
  - Campos opcionais para agentes legados e obrigatórios para novas contratações via `create_agent`: `mission`, `responsibilities`, `outOfScope`, `triggers`, `handoffTo`, `status` (`'ativo' | 'pausado' | 'arquivado'`), `hiredReason`, `hiredAt`, `terminatedReason` e `terminatedAt`.
- **Auditoria de RH (`dih_sync/{syncId}/hr_logs/{logId}`):**
  - Gravada automaticamente por `logHrEvent()` em toda contratação (`hire`), alteração (`update` com `changedFields`) e demissão/arquivamento (`terminate`) com `action`, `agentId`, `name`/`agentName`, `department`, `date`, `timestamp`, `reason`, `lessonsLearned` e `replacedBy`.
- **Ferramentas & UI:**
  - `ROLE_CONTRACT_TEMPLATES` & `#roleContractModal`: modal universal de alto contraste acessível pelo cabeçalho do chat (`#headerRoleContractBtn`), por cada item da sidebar (`.sidebar-agent-contract-btn`) e no modal de Novo Agente (`#agentModalContractTemplates`), com templates prontos (Revisor de Compras, Triador de Links, Analista de Gastos, Pesquisador Web, Generalista / Assistente), botão **Preencher com IA**, gravação `{ merge: true }` e log automático em `hr_logs`.
  - `create_agent`: valida o Contrato de Cargo mínimo, checa duplicidade de função ativa (`isAgentActive`) no mesmo departamento (`findSimilarActiveAgentInDept`) e grava `hire` em `hr_logs`.
  - `update_agent`: permite editar campos do Contrato de Cargo e grava `update` + `changedFields` em `hr_logs`.
  - `terminate_agent`: executa soft delete (`status: 'arquivado'`), preserva histórico e memória, grava `terminate` em `hr_logs` e exclui o agente da delegação ativa (`delegate_parallel`).
  - Sidebar **MEUS AGENTES**: exibe por padrão apenas agentes ativos; botão discreto **`📁 Arquivados / RH`** (`#hrHistoryBtn`) abre `#hrGovernanceModal` com agentes arquivados (botão **Reativar**) e log `hr_logs`.
- **Injeção de contexto do Dih & `run-routines.mjs`:**
  - `getSidebarAgents()` e `buildEnrichedSystemPrompt()` excluem agentes com `status === 'arquivado'` e exibem `mission`, `triggers`, `outOfScope` e `handoffTo`; `delegate_parallel` ignora qualquer agente com `status !== 'ativo'`.
  - `scripts/run-routines.mjs` pula rotinas de agentes com `status === 'arquivado'` e injeta o Contrato de Cargo no `systemInstruction`.
