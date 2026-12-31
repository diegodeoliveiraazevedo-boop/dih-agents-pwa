# PROJECT_MAP · dih-agents-pwa (v1.9.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama, LM Studio, Whisper, Piper/OpenAI Speech, A1111/Forge e ComfyUI), com **Configurações em 5 Abas**, **Sidebar Organizada (Busca/Fixadas/Pastas)**, **Perfis de IA**, **Atalhos `/`**, **Galeria de Mídias**, **Anexos Locais TXT/MD/PDF (RAG)** e **Sincronização Segura via Ponte Local**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar com busca instantânea (`#sidebarSearchInput`), filtro de pastas (`#folderFilterBar`), fixadas/recentes e atalho **Galeria** (`#openGalleryBtn`); header com seletor de **Perfis de IA** (`#headerProfileSelect`); composer com menu popup **`/`** (`#slashMenu`), anexos TXT/MD/PDF e microfone; modal de **Configurações em 5 Abas** (`ai`, `voice`, `media`, `bridge`, `data`) preservando 100% dos IDs; modal **Galeria** (`#galleryModal`), **Memória & Docs**, **Agentes** e **Preview Seguro**. |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para abas horizontais responsivas (`.settings-tabs`), chips de pastas, grupo **Fixadas**, menu popup `/` (`.slash-menu`), grade/lightbox da Galeria (`.gallery-grid`, `.gallery-lightbox`), chips de documentos, sync da ponte, cards de mídia, voz, multimodalidade e diff visual. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`) com fallback `localStorage`, chunking de `.txt`/`.md`/`.json`, `updatedAt` em memórias/notas e busca TF-IDF sem dependências. |
| [`media-local.js`](media-local.js) | Módulo `window.DihMediaLocal` (zero dependências): `speakWithLocalTTS` (Piper / OpenAI Speech), `transcribeWithLocalWhisper` + `testLocalStt` (Whisper `/v1/audio/transcriptions`), `generateLocalImage` (Automatic1111/Forge e ComfyUI) e `generateLocalVideo` (ComfyUI workflow com `{{PROMPT}}` e `AbortController`). |
| [`docs-local.js`](docs-local.js) | Módulo `window.DihDocsLocal` (zero dependências): extração 100% local de `.txt`/`.md` (máx. **5 MB**) e `.pdf` (máx. **10 MB**, com `FlateDecode` via `DecompressionStream`), `chunkDocumentText(text, 900, 120)` e `retrieveRelevantChunks(query, docs, 4)`. |
| [`app.js`](app.js) | Motor principal: abas de Configurações, Perfis de Servidor/Modelo (`dih_agents_v1_profiles`), busca/fixadas/pastas (`pinned`, `folder` preservados no sync), menu popup `/` (`/resumir`, `/revisar`, `/explicar`, `/traduzir`, `/imagem`, `/video`), Whisper STT via `MediaRecorder` com fallback nativo, Galeria de Mídias da sessão, RAG de anexos, Sync via Ponte Local, Modo Equipe, `SAFE_TOOLS` e Markdown anti-XSS. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro) em `127.0.0.1:47821` (ou `--host` opcional com aviso explícito para LAN) com Bearer token (`timingSafeEqual`), bloqueios de escrita (incluindo `.dih-sync.json`), escrita atômica, allowlist via `execFile` e endpoints `/sync` (máx. 5 MB). |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.9.0'`), pré-cache incluindo `./docs-local.js` e `./media-local.js`, *network-first* para HTML, *cache-first* para estáticos e bypass explícito para `127.0.0.1`, `localhost`, `[::1]`, cross-origin e `/sync`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso e arquitetura. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Consolidação UX & Produtividade (`v1.9.0`)

- **Configurações em 5 Abas (`#settingsTabs`)**: `IA & Geral`, `Voz (STT/TTS)`, `Mídia Local`, `Ponte & Sync` e `Dados & Backup` com rodapé fixo (`Cancelar` / `Salvar configurações`) e 100% dos IDs originais preservados.
- **Organização da Sidebar**: busca instantânea (`#sidebarSearchInput`) em título, pasta e conteúdo das mensagens; seção **Fixadas** acima de **Recentes**; chips de pasta/tag (`#folderFilterBar`) com `pinned` e `folder` sincronizados no `POST /sync`.
- **Perfis Rápidos de IA**: salvos em `dih_agents_v1_profiles` (sem `apiKey`), alternáveis em 1 clique pelo header (`#headerProfileSelect`) ou na aba *IA & Geral*.
- **Atalhos `/` no Composer (`#slashMenu`)**: autocomplete por clique ou setas/Tab/Enter para `/resumir`, `/revisar`, `/explicar`, `/traduzir`, `/imagem` e `/video`.
- **Whisper STT Local & Galeria de Mídias**: gravação via `MediaRecorder` enviada ao endpoint `/v1/audio/transcriptions` com fallback automático para `SpeechRecognition`; modal `#galleryModal` exibindo em grade e lightbox todas as imagens/vídeos gerados localmente na sessão com escape anti-XSS.

---

## 3. Documentos Locais (`docs-local.js`) & Sync Seguro (`bridge/dih-bridge.mjs`)

- **Anexos TXT/MD/PDF**: até 5 MB (TXT/MD) e 10 MB (PDF), extração local (`DecompressionStream`), chunking `900/120`, RAG lexical (`[Documento: nome • Trecho N]`), botão `+ RAG` e metadados leves no sync.
- **Ponte Local & Sync (`/sync`)**: `GET /sync` e `POST /sync` em `.dih-sync.json` (máx. 5 MB, atômico, bloqueado em `isWriteAllowed`), merge idempotente com tombstones `deletedAt`, strip de `apiKey`/`bridgeToken` e flag opcional `--host` com aviso de LAN.

---

## 4. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.9.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./media-local.js`, `./docs-local.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/`, `/v1/` e `/sync`.
