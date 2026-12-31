# PROJECT_MAP · dih-agents-pwa (v1.5.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama e OpenAI-Compatible / LM Studio), com **Voz Nativa (STT & TTS)**, **Ponte Local Opcional e Segura** (`bridge/dih-bridge.mjs`), **Memória/RAG Local**, **Multimodalidade**, **Modo Equipe** e **Preview Seguro**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra **Modo Equipe** (3 slots), composer multimodal com **microfone STT** (`#voiceInputBtn`), modal de Configurações (incluindo **Voz STT & TTS** e **Ponte Local Opcional**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro** (`<iframe sandbox="allow-scripts">`). |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para microfone pulsante (`.is-listening`), botão TTS ativo (`.is-speaking`), multimodalidade, accordion de raciocínio, Modo Equipe, cards de ferramentas, bloco de diff visual e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`: `memories`, `documents`, `notes`) com fallback para `localStorage`, chunking de `.txt`/`.md`/`.json` e busca TF-IDF sem dependências. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve, **Voz Nativa STT & TTS** (`SpeechRecognition`/`webkitSpeechRecognition`, `speechSynthesis`, `sanitizeTextForSpeech`, Auto-TTS e envio automático opcional), cliente Ollama/OpenAI multimodal, encadeamento **Modo Equipe** (máx. 3 agentes), timer de raciocínio, registro `SAFE_TOOLS`, renderizador Markdown anti-XSS, download de snippets e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro), escutando estritamente em `127.0.0.1:47821`, com autenticação Bearer (`timingSafeEqual`), defesa contra *path traversal*/symlinks, lista de bloqueio de escrita (`isWriteAllowed`), escrita atômica (`renameSync`) e execução de comandos apenas em allowlist via `execFile` sem shell. |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.5.0'`), *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost` e `[::1]` em qualquer porta**, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, Voz Nativa, CORS no Ollama/LM Studio, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Voz Nativa (STT & TTS · Web Speech API)

- **STT (`toggleVoiceInput`)**: utiliza `window.SpeechRecognition || window.webkitSpeechRecognition` com `interimResults = true` e idioma configurável (`pt-BR`, `en-US`, `es-ES`). Cancela automaticamente qualquer TTS ativo ao iniciar e suporta envio automático opcional (`voiceAutoSend`) ao finalizar a fala.
- **TTS (`speakMessage` / `sanitizeTextForSpeech`)**: utiliza `window.speechSynthesis` com carregamento dinâmico de vozes (`getVoices()` + `voiceschanged`, priorizando `pt-BR`), controle de velocidade (`0.8x`–`1.5x`), toggle **Auto-TTS** (`ttsAutoRead`) e botão **Ouvir / Parar** em cada mensagem do assistente. Remove `<think>`, `<tool_call>`, links brutos/Markdown e substitui blocos de código por *"bloco de código omitido"*.
- **Cancelamento automático**: qualquer fala em andamento é interrompida ao clicar em **Parar**, iniciar o microfone, enviar nova mensagem, iniciar nova conversa ou alternar de conversa.

---

## 3. Ponte Local (`bridge/dih-bridge.mjs`) — Endpoints e Fluxo de Diff Visual

### Endpoints (todos exigem `Authorization: Bearer <token>`, exceto `OPTIONS`)

| Método & Rota | Função | Limites & Segurança |
| :--- | :--- | :--- |
| `GET /health` | Status da ponte, versão (`1.4.0`), `rootName` e allowlist de comandos | `timingSafeEqual` no token; CORS estrito |
| `POST /files/list` | Lista arquivos/pastas em `path` dentro do `--root` | Ignora `node_modules` e `.git`; máx. 300 itens; bloqueia `../` e symlinks externos |
| `POST /files/read` | Lê arquivo texto UTF-8 em `path` dentro do `--root` | Limite **200 KB**; rejeita binários (`\0`) e diretórios |
| `POST /files/preview-write` | Valida caminho/bloqueios e retorna `{ exists, previousContent, size }` sem gravar | `resolveSafeWritePath` + `isWriteAllowed` + limite **200 KB UTF-8** |
| `POST /files/write` | Grava arquivo UTF-8 de forma atômica (`.dih-tmp-*` + `fs.renameSync`) | Cria diretórios pais se necessário; aplica bloqueios de escrita e limite **200 KB** |
| `POST /files/mkdir` | Cria diretório com `fs.mkdirSync(..., { recursive: true })` | `resolveSafeWritePath` + `isWriteAllowed` |
| `POST /cmd/run` | Executa comando da allowlist via `execFile(..., { shell: false })` | `git status`, `git log -n 5 --oneline`, `node --check <arquivo.js>`, `node -v`; timeout **10s** |

### Fluxo de Escrita Segura com Diff Visual (`bridge_write_file`)

```text
Modelo emite <tool_call>{"tool":"bridge_write_file","args":{"path":"...","content":"..."}}</tool_call>
   │
   ├──► 1. PWA chama POST /files/preview-write (sem gravar nada no disco)
   ├──► 2. computeSimpleLineDiff() gera diff linha a linha (.diff-add verde / .diff-del vermelho)
   ├──► 3. Chat renderiza card pendente com .diff-view + botão "Confirmar e gravar" / "Recusar"
   └──► 4. Somente após clique explícito em "Confirmar e gravar" o PWA dispara POST /files/write (atômico)
```

### Bloqueios de Escrita (`isWriteAllowed`)

- Bloqueia qualquer caminho em `.git/`, `node_modules/` ou que aponte para `bridge/dih-bridge.mjs` (incluindo verificação por `SELF_SCRIPT_PATH`).
- Bloqueia extensões executáveis/sensíveis: `.exe`, `.bat`, `.cmd`, `.ps1`, `.dll`, `.so`, `.dylib`.
- Bloqueia caminhos fora do `--root` ou symlinks apontando para fora do `--root`.
- Limita gravação a **200 KB UTF-8** por arquivo.

---

## 4. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.5.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`.
