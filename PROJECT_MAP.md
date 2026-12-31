# PROJECT_MAP · dih-agents-pwa (v1.2.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama e OpenAI-Compatible / LM Studio) com **Memória de Longo Prazo**, **RAG Local**, **Ferramentas Seguras**, **Multimodalidade**, **Raciocínio Colapsável**, **Modo Equipe** e **Preview Seguro de Código**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra compacta **Modo Equipe** (3 slots), composer multimodal (clipe, mini-preview removível, drag & drop, `Ctrl+V`), modal de Configurações, modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro** (`<iframe sandbox="allow-scripts">`). |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), incluindo estilos para thumbnails multimodais, accordion de raciocínio com tempo decorrido, barra do Modo Equipe, ações de código (*Copiar*, *Baixar*, *Visualizar*) e modal de preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`: `memories`, `documents`, `notes`) com fallback para `localStorage`, chunking de `.txt`/`.md`/`.json` e busca por relevância TF-IDF sem dependências. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve (apenas thumbnails/metadados de imagens no `localStorage`, imagens redimensionadas via `canvas` em `sessionImageMap`), cliente Ollama/OpenAI multimodal, encadeamento **Modo Equipe** (máx. 3 agentes com `AbortController`), timer de raciocínio, registro `SAFE_TOOLS` (`<tool_call>`), renderizador Markdown anti-XSS, download de snippets e preview isolado em `iframe`. |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.2.0'`), pré-cache de todos os assets estáticos (`memory.js`, `app.js`, `styles.css`, etc.), *network-first* para HTML, *cache-first* para estáticos e bypass total para `sw.js`, cross-origin (`localhost`), métodos não-`GET` e rotas `/api/` e `/v1/`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, CORS no Ollama/LM Studio, GitHub Pages e recursos v1.2.0. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Fluxo de Dados (v1.2.0)

```text
Usuário (UI Muse)
   │
   ├──► Multimodalidade (Composer: clipe / drag & drop / Ctrl+V)
   │         ├── compressImageFile() -> canvas max 1280px (JPEG 0.84) + thumb 160px
   │         ├── sessionImageMap     -> mantém payload na sessão sem inflar localStorage
   │         └── formatApiMessage()  -> Ollama: images:[base64] | OpenAI: image_url
   │
   ├──► Modo Equipe (até 3 agentes em sequência · AbortController compartilhado)
   │         └── Etapa 1 (Agente A) ──► Etapa 2 (Agente B) ──► Etapa 3 (Agente C)
   │             Cada resposta exibe ícone/nome do agente correspondente
   │
   ├──► Memória & RAG Local (memory.js -> IndexedDB / fallback localStorage)
   │         └── TF-IDF Search -> injeta apenas memórias ativas e chunks relevantes
   │
   ├──► Raciocínio Aprimorado (<think> / reasoning_content)
   │         └── Accordion <details> fechado por padrão após finalizar + tempo (s)
   │
   ├──► Ferramentas Seguras (app.js · <tool_call>{...}</tool_call>)
   │         └── save_memory (confirmação) | search_memory | get_datetime | calc | create_note
   │
   └──► Estúdio de Programação (codeBlockRegistry)
             ├── Copiar
             ├── Baixar (.html, .css, .js, .py, .json, .md, .svg, .txt)
             └── Visualizar (html/svg) -> <iframe sandbox="allow-scripts"> (SEM allow-same-origin)
```

---

## 3. Segurança & Isolamento

- **Preview estritamente isolado**: `<iframe id="codePreviewFrame" sandbox="allow-scripts" referrerpolicy="no-referrer">` — **sem `allow-same-origin`**, garantindo que scripts executados no preview não tenham acesso a `localStorage`, `IndexedDB`, cookies ou DOM principal.
- **Zero `eval` / `Function`**: `calc` usa parser matemático recursivo puro.
- **Anti-XSS & Prototype Pollution**: escape HTML antes de Markdown, validação estrita de URLs (`http:`, `https:`, `mailto:`) e sanitização de chaves perigosas em importações JSON e `<tool_call>`.
- **Zero segredos no repositório**: nenhuma chave, token ou IP fixo sensível; backups JSON omitindo `apiKey`.

---

## 4. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.2.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass total para `sw.js`, requisições não-`GET`, cross-origin (`localhost`) e rotas `/api/` e `/v1/`.
