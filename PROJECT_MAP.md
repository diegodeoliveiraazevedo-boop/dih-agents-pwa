# PROJECT_MAP · dih-agents-pwa (v1.1.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em uso de **IA Local** (Ollama e OpenAI-Compatible / LM Studio), agora com **Memória de Longo Prazo**, **RAG Local** e **Ferramentas Seguras Client-Side**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Estrutura semântica da aplicação estilo Muse: sidebar retrátil (com acesso a **Memória & Docs** e **Configurações**), header minimalista com status Online/Offline, área de mensagens, composer fixo na base, modal de Configurações (com toggles de RAG e Ferramentas), modal de Agentes/Personas e modal de **Memória & Docs** (abas Memórias, Docs RAG e Notas). |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), responsivo (`600px` e `860px`), estilos para abas/cards de Memória & Docs, toggles de configuração e cards minimalistas de execução de ferramentas no chat. |
| [`memory.js`](memory.js) | Módulo independente (`window.DihMemory`) de persistência em **IndexedDB** (`dih_agents_db_v1`, stores `memories`, `documents`, `notes`) com fallback automático para `localStorage`, chunking de documentos (`.txt`, `.md`, `.json`), busca leve por relevância (**TF-IDF** + boost de título/tags sem dependências externas) e exportação/importação sanitizada. |
| [`app.js`](app.js) | Lógica principal encapsulada em IIFE: estado e `localStorage`, CRUD de agentes, histórico de conversas, cliente Ollama & OpenAI-Compatible com streaming (`ReadableStream`), injeção de contexto RAG, registro de **Ferramentas Seguras** (`save_memory`, `search_memory`, `get_datetime`, `calc`, `create_note`), parser de `<tool_call>{...}</tool_call>`, cards interativos de confirmação/download `.md`, renderizador Markdown anti-XSS e backup JSON completo. |
| [`sw.js`](sw.js) | Service Worker do PWA com cache versionado (`CACHE_NAME = 'dih-agents-v1.1.0'`), pré-cache incluindo `memory.js`, *network-first* para páginas/HTML, *cache-first* para assets estáticos da mesma origem e bypass explícito para `sw.js`, requisições cross-origin (`localhost`), métodos não-`GET` e rotas `/api/` e `/v1/`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`, caminhos relativos). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode usado no favicon, `apple-touch-icon`, manifesto PWA e marca na sidebar. |
| [`README.md`](README.md) | Documentação de uso, configuração de CORS no Ollama (`OLLAMA_ORIGINS`) e LM Studio, Memória/RAG/Ferramentas e publicação no GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Fluxo de Dados, Memória (IndexedDB), RAG e Ferramentas

```text
Usuário (UI Muse)
   │
   ├──► Estado de Sessão (localStorage: dih_agents_v1_*)
   │         ├── settings       (provedor, baseUrl, model, timeout, contextLimit, ragEnabled, toolsEnabled, confirmToolActions)
   │         ├── agents         (id, name, icon, description, systemPrompt, temperature)
   │         ├── conversations  (id, title, agentId, updatedAt, messages[] com toolCalls[])
   │         └── ui             (activeAgentId, activeChatId, sidebarCollapsedDesktop)
   │
   ├──► Memória & RAG Local (memory.js -> IndexedDB: dih_agents_db_v1 / fallback localStorage)
   │         ├── memories       (id, title, content, tags[], updatedAt, active)
   │         ├── documents      (id, name, type, size, updatedAt, chunks[])
   │         ├── notes          (id, title, content, createdAt)
   │         └── TF-IDF Search  (injeta apenas memórias ativas e chunks mais relevantes no prompt)
   │
   ├──► Provedor de IA Local (direto do navegador, bypass no sw.js)
   │         ├── Ollama:            GET /api/tags   | POST /api/chat          (NDJSON stream)
   │         └── OpenAI/LM Studio:  GET /models     | POST /chat/completions  (SSE stream)
   │
   └──► Motor de Ferramentas Seguras (app.js · <tool_call>{...}</tool_call>)
             ├── save_memory    -> card de confirmação opcional antes de gravar no IndexedDB
             ├── search_memory  -> consulta TF-IDF em memórias ativas e chunks de docs
             ├── get_datetime   -> data, hora e fuso horário local (Intl.DateTimeFormat)
             ├── calc           -> parser matemático recursivo puro (sem eval/Function)
             └── create_note    -> salva nota local com botão "Baixar .md"
```

---

## 3. Segurança & Privacidade

- **Zero segredos no repositório**: nenhuma chave, token ou IP privado fixo no código-fonte.
- **Zero `eval` / `Function`**: o avaliador `calc` usa parser recursivo estrito limitado a números, parênteses e operadores `+ - * / % ^`.
- **Anti-XSS estrito**: todo HTML vindo do modelo, memória ou usuário é escapado antes da renderização; cards de ferramentas usam `escapeHtml` e delegação de eventos sem JS inline.
- **Proteção contra Prototype Pollution**: importação JSON e parsing de `<tool_call>` removem `__proto__`, `constructor` e `prototype`.
- **Backup seguro**: a exportação JSON (v1.1.0) inclui agentes, conversas, memórias, documentos e notas, omitindo sempre `apiKey`.

---

## 4. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.1.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Limpeza automática de caches antigos no evento `activate`.
- Bypass total para `sw.js`, requisições não-`GET`, cross-origin (`localhost`) e endpoints `/api/` e `/v1/`.
