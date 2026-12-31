# PROJECT_MAP · dih-agents-pwa (v1.8.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama, LM Studio, Piper/OpenAI Speech, A1111/Forge e ComfyUI), com **Anexos Locais TXT/MD/PDF (RAG)**, **Sincronização Segura via Ponte Local**, **Voz Nativa & Neural Local**, **Criação de Imagem e Vídeo Local**, **Ponte Local Segura**, **Memória/RAG Local**, **Multimodalidade**, **Modo Equipe** e **Preview Seguro**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens (com *drag & drop*), barra **Modo Equipe**, composer multimodal com botão de documentos (`#attachDocBtn`, `#docFileInput`, `#attachedDocsBar`), microfone STT, modal de Configurações (**Voz STT & TTS**, **Mídia & Voz Local** e **Ponte Local + Sync**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro**. |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para chips de documentos anexados (`.attached-docs-bar`, `.doc-chip`, `.message-doc-pill`, `.drag-over-docs`), sincronização da ponte, cards de imagem/vídeo local, microfone pulsante, TTS ativo, multimodalidade, accordion de raciocínio, Modo Equipe, diff visual e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`) com fallback `localStorage`, chunking de `.txt`/`.md`/`.json`, `updatedAt` em memórias/notas e busca TF-IDF sem dependências. |
| [`media-local.js`](media-local.js) | Módulo `window.DihMediaLocal` (zero dependências): `speakWithLocalTTS` (Piper / OpenAI Speech API), `generateLocalImage` (Automatic1111/Forge e ComfyUI), `generateLocalVideo` (ComfyUI workflow com `{{PROMPT}}` e `AbortController`) e testes de conectividade. |
| [`docs-local.js`](docs-local.js) | Módulo `window.DihDocsLocal` (zero dependências): extração 100% local de `.txt`/`.md` (máx. **5 MB**) e `.pdf` (máx. **10 MB**, com `FlateDecode` via `DecompressionStream` e fallback amigável para PDFs escaneados/criptografados), `chunkDocumentText(text, 900, 120)` e `retrieveRelevantChunks(query, docs, 4)`. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve, RAG de documentos anexados no chat (`[Documento: nome • Trecho N]`, opção `+ RAG`, *drag & drop* no chat e composer), sincronização idempotente via Ponte Local (omitindo conteúdos brutos pesados de anexos/PDFs), comandos `/imagem` e `/video`, Voz Nativa + TTS Local, cliente Ollama/OpenAI multimodal, Modo Equipe, `SAFE_TOOLS`, Markdown anti-XSS e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro) em `127.0.0.1:47821` (ou `--host` opcional com aviso explícito para LAN) com Bearer token (`timingSafeEqual`), defesa contra *path traversal*, bloqueios de escrita (incluindo `.dih-sync.json`), escrita atômica, allowlist via `execFile` e endpoints `/sync` (`.dih-sync.json`, máx. 5 MB). |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.8.0'`), pré-cache incluindo `./docs-local.js` e `./media-local.js`, *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost`, `[::1]`, cross-origin e `/sync`**. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, Anexos TXT/MD/PDF, Sync Local, Mídia & Voz Local, Voz Nativa, CORS, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Documentos Locais no Chat & RAG (`docs-local.js` · v1.8.0)

- **Anexo & Drag & Drop**: botão `#attachDocBtn` ligado a `#docFileInput` (`accept=".txt,.md,.markdown,.pdf"`) e arrastar/soltar diretamente sobre `#chatScroll` ou `#composerForm` (feedback visual `.drag-over-docs`).
- **Limites & Extração Local**: máx. **5 MB** para `.txt`/`.md` (`file.text()`) e **10 MB** para `.pdf` (extração local de strings literais, hex/UTF-16BE e streams `FlateDecode` via `DecompressionStream`). PDFs escaneados ou criptografados exibem aviso amigável sem quebrar o app.
- **Chunking & Recuperação**: `chunkDocumentText(text, 900, 120)` gera `{ docId, fileName, index, content }`; `retrieveRelevantChunks(query, docs, 4)` seleciona os trechos mais relevantes por TF-IDF/keywords (com fallback para trechos iniciais em pedidos de resumo) e injeta no prompt com `[Documento: nome_do_arquivo • Trecho N]`.
- **Segurança & Sync**: nomes de arquivos e trechos são renderizados com `textContent` (anti-XSS); `sanitizePayloadForSync` e `saveConversations` guardam apenas metadados leves (`{ id, fileName, ext, size, chunkCount }`), ignorando textos brutos/PDFs. O botão `+ RAG` em cada chip salva o texto extraído na Memória permanente (`memory.js`).

---

## 3. Sincronização Segura via Ponte Local (`v1.7.0`)

- **Flag `--host` (`bridge/dih-bridge.mjs`)**: padrão estrito `127.0.0.1` (com aviso explícito no terminal se usado com `0.0.0.0` ou IP da LAN).
- **Estado único atômico (`.dih-sync.json`)**: gravado dentro de `--root` via `.dih-tmp-*` + `fs.renameSync` (limite **5 MB**), bloqueado em `isWriteAllowed` (`403`) e com *strip* recursivo de `apiKey` e `bridgeToken`.
- **Merge idempotente com Tombstones (`deletedAt`)**: `syncWithBridge()` mescla tombstones e entidades por `id` + `updatedAt`/`deletedAt` com *debounce* de ~3s (`scheduleAutoSync`), sem sobrescrever segredos locais nem sincronizar mídias ou anexos pesados.

---

## 4. Mídia & Voz Local (`media-local.js`) e Voz Nativa (STT & TTS)

- **Voz de IA Local (`speakWithLocalTTS`)**: Piper / OpenAI Speech API via `<audio>` com revogação de `ObjectURL` e fallback automático para `window.speechSynthesis`.
- **Imagem Local (`generateLocalImage`)**: Automatic1111/Forge e ComfyUI via `/imagem <prompt>` ou `generate_local_image`.
- **Vídeo Local (`generateLocalVideo`)**: ComfyUI com `{{PROMPT}}` e `AbortController` via `/video <prompt>` ou `generate_local_video`.
- **STT & TTS Nativos**: `SpeechRecognition` (`#voiceInputBtn`) e `window.speechSynthesis`.

---

## 5. Ponte Local (`bridge/dih-bridge.mjs`) — Endpoints e Proteções

| Método & Rota | Função | Limites & Segurança |
| :--- | :--- | :--- |
| `GET /health` | Status da ponte, versão (`1.7.0`), `rootName` e allowlist | `timingSafeEqual` no token; CORS estrito |
| `GET /sync` | Lê `.dih-sync.json` (`{ exists, updatedAt, data }`) | Limite **5 MB**; strip de segredos |
| `POST /sync` | Valida JSON, remove segredos e grava `.dih-sync.json` atomicamente | Limite **5 MB**; `.dih-tmp-*` + `renameSync` |
| `POST /files/list` | Lista arquivos/pastas em `path` dentro do `--root` | Ignora `node_modules` e `.git`; máx. 300 itens |
| `POST /files/read` | Lê arquivo texto UTF-8 em `path` dentro do `--root` | Limite **200 KB**; rejeita binários (`\0`) |
| `POST /files/preview-write` | Retorna `{ exists, previousContent, size }` sem gravar | `resolveSafeWritePath` + `isWriteAllowed` |
| `POST /files/write` | Grava arquivo UTF-8 atomicamente | Bloqueia `.git/`, `node_modules/`, `dih-bridge.mjs`, `.dih-sync.json` e executáveis |
| `POST /files/mkdir` | Cria diretório dentro do `--root` | `resolveSafeWritePath` + `isWriteAllowed` |
| `POST /cmd/run` | Executa comando da allowlist via `execFile` sem shell | `git status`, `git log -n 5 --oneline`, `node --check`, `node -v`; timeout **10s** |

---

## 6. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.8.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./media-local.js`, `./docs-local.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/`, `/v1/` e `/sync`.
