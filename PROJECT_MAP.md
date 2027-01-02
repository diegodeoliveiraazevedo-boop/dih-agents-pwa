# PROJECT_MAP · dih-agents-pwa (v2.6.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama, LM Studio, Bionic, Whisper, Kokoro/Piper/OpenAI Speech, A1111/Forge e ComfyUI) e provedores opcionais em nuvem (**BYOK**), com **Auth Gate**, **Storage Adapter Híbrido** (Local / LAN / Nuvem Supabase), **Aba Modelos & IA (Hugging Face)**, **Modo Orquestrador**, **Perfis de Estilo de Mídia**, **Upscale 2x/4x**, **Refinamento via LLM Local** e **Ecossistema Radar/Launcher Windows**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse (`v2.6.0`): **Auth Gate** em tela cheia (`#authGateScreen`); sidebar com busca instantânea (`#sidebarSearchInput`), filtro de pastas (`#folderFilterBar`), fixadas/recentes, cartão de conta/sessão e atalhos **Modelos & IA**, **Galeria** e **Memória & Docs**; header com abas principais (`Chat` / `Modelos & IA`) e perfis de IA (`#headerProfileSelect`); composer com menu popup **`/`**, anexos multimídia/docs, microfone, **Modo Orquestrador**, **Modo Equipe**, seletor de estilo e barra compacta de mídia (proporções humanas, qualidade, escala `Nativa`/`2x`/`4x` e toggle de refinamento via IA); modal de **Configurações em 5 Abas** (`ai`, `voice`, `media`, `bridge`, `data`) com blocos recolhíveis *Opções avançadas*; modais **Galeria**, **Memória & Docs**, **Agentes** e **Preview Seguro**. |
| [`styles.css`](styles.css) | Design system dark mode simétrico (*mobile-first*) padronizado com variáveis CSS (`--bg-base`, `--bg-surface`, `--bg-elevated`, `--border-subtle`, `--accent`, `--text-primary`, `--text-secondary`), Auth Gate, biblioteca de modelos, abas responsivas, barra de mídia no composer, galeria/lightbox, diff visual e cards de ferramentas. |
| [`app.js`](app.js) | Motor principal: ciclo de vida com Auth Gate por sessão (`sessionStorage`), **Modo Orquestrador** (agente **M** + `delegate_to_agent`), **Modo Equipe**, timeout configurável (padrão `300s`, até `600s` ou `0` = sem limite), presets Local & Nuvem BYOK, aba **Modelos & IA** (Hugging Face API + compatibilidade de hardware), comandos `/imagem` e `/video` com refinamento via LLM local (`refineMediaPromptWithLocalLLM`) e flags, persistência/hidratação de mídia em 3 camadas (IndexedDB → Supabase `dih-media` → ComfyUI `/view`), Whisper STT + TTS, RAG de anexos, Sync LAN/Nuvem, `SAFE_TOOLS` e Markdown anti-XSS. |
| [`storage-adapter.js`](storage-adapter.js) | Módulo `window.DihStorage`: camada híbrida de armazenamento (`local` IndexedDB, `lan` via `dih-bridge.mjs`, `cloud` via Supabase Auth/DB ou Google Drive API BYOK) com `@supabase/supabase-js` (`persistSession`, `autoRefreshToken`, `detectSessionInUrl`), login social (`google`, `azure`, `apple`) e e-mail/senha, fila offline em IndexedDB, auto-sync com *debounce* de 2s e upload/signed URLs no bucket privado `dih-media`. |
| [`media-local.js`](media-local.js) | Módulo `window.DihMediaLocal` (zero dependências): TTS neural local (Kokoro/Piper/OpenAI Speech), STT Whisper (`/v1/audio/transcriptions`), geração de imagem (A1111/Forge e ComfyUI com nó nativo `ImageScaleBy` ou upscale progressivo via canvas `2x`/`4x`), geração de vídeo (ComfyUI com `DEFAULT_COMFY_VIDEO_WORKFLOW` embutido e pré-checagem `/system_stats`), **12 presets de imagem** e **8 de vídeo**, proporções humanas (`1:1`, `16:9`, `9:16`, `4:3`, `3:2`), qualidade (`Rápido`/`Equilibrado`/`Alta`), `formatMegapixels` e `parseMediaCommandFlags` (`--estilo`, `--res`, `--size`, `--qualidade`, `--escala`). |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`) com fallback `localStorage` para memórias de longo prazo, notas, documentos RAG (busca lexical/TF-IDF), blobs de mídias geradas/uploads grandes e espelho dos agentes customizados. |
| [`docs-local.js`](docs-local.js) | Módulo `window.DihDocsLocal` (zero dependências): extração 100% local de `.txt`, `.md` e `.pdf` (`FlateDecode` via `DecompressionStream`) sem limite rígido de 5 MB/10 MB, suporte a arquivos grandes de áudio (`.mp3`, `.wav`, `.m4a`) e vídeo (`.mp4`, `.webm`, `.mkv`) armazenados no **IndexedDB**, `chunkDocumentText(text, 900, 120)` e `retrieveRelevantChunks(query, docs, 4)`. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro) em `127.0.0.1:47821` (ou `--host` com aviso explícito para LAN), Bearer token (`timingSafeEqual`), bloqueios de escrita (`.git/`, `node_modules/`, `bridge/dih-bridge.mjs`, `.dih-sync.json`, executáveis), escrita atômica, allowlist via `execFile` e endpoints `/sync` (`.dih-sync.json`, máx. 5 MB). |
| [`radar/`](radar/) | Ecossistema Windows em Node.js puro (zero dependências): [`radar/dih-launcher.mjs`](radar/dih-launcher.mjs) + [`radar/Iniciar Ecossistema.bat`](radar/Iniciar%20Ecossistema.bat) (sobe LM Studio `:1234`, detecta Bionic `:1235`, Ollama `:11434`, ComfyUI `:8188`, Kokoro `:8880` e `dih-bridge` `:47821`, expõe `GET http://127.0.0.1:47830/api/status` para auto-descoberta no PWA), [`radar/dih-radar.mjs`](radar/dih-radar.mjs) + [`radar/Iniciar Radar.bat`](radar/Iniciar%20Radar.bat), [`radar/conectar-tudo.mjs`](radar/conectar-tudo.mjs) + [`radar/Conectar Tudo.bat`](radar/Conectar%20Tudo.bat) e painel [`radar/index.html`](radar/index.html). |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v2.6.0'`), `skipWaiting` + `clients.claim`, pré-cache estático (incluindo `./storage-adapter.js`), *network-first* para HTML, *cache-first* para estáticos e bypass explícito para `127.0.0.1`, `localhost`, `[::1]`, cross-origin e `/sync`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, conectores locais/nuvem e arquitetura. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Evolução Arquitetural (`v1.9.3` → `v2.6.0`)

- **Radar & Launcher Windows (`v1.9.3`)**: auto-descoberta via `http://127.0.0.1:47830/api/status` conectando automaticamente LM Studio (`:1234`), **Bionic (`:1235`)**, Ollama (`:11434`), ComfyUI (`:8188`), Kokoro (`:8880`, voz `pf_dora`) e Ponte Local (`:47821`).
- **Orquestrador, Timeout & Uploads Grandes (`v1.9.5`–`v1.9.6`)**: agente principal **M** operando como Orquestrador via `delegate_to_agent(agentName, task)`; timeout padrão elevado para `300s` (configurável até `600s` ou `0` = sem limite); remoção dos limites rígidos de 5 MB/10 MB com armazenamento de PDFs, áudios e vídeos grandes no **IndexedDB** e espelhamento de agentes; proteção contra reload do SW com modal aberto e `scrollToBottom` estabilizado.
- **Storage Adapter Híbrido & Supabase Auth/Storage (`v2.0.0`–`v2.1.1`)**: camada `DihStorage` (`local` / `lan` / `cloud`) com login social real (Google, Microsoft, Apple/iCloud) e e-mail/senha via `@supabase/supabase-js`, presets de IA em nuvem BYOK (Gemini, DeepSeek, OpenRouter, OpenAI) e **Auth Gate** obrigatório por sessão de aba (`sessionStorage.getItem('dih_auth_gate_passed') === '1'`) com controle explícito de conta/sair na sidebar.
- **Biblioteca Modelos & IA + Design System (`v2.1.0`–`v2.2.0`)**: aba dedicada **Modelos & IA** integrada à API pública do Hugging Face com fallback offline, filtros por categoria/origem e estimativa de compatibilidade de hardware (`navigator.deviceMemory` + WebGPU/WebGL); configurações simplificadas para o usuário final com blocos `<details>` para opções avançadas.
- **Estúdio de Imagem e Vídeo Profissional (`v2.3.0`–`v2.6.0`)**:
  - **12 estilos de imagem** (`Realista / Fotografia`, `Cinematográfico`, `Cartoon / Ilustração`, `Anime / Mangá`, `3D / Render`, `Arte Digital`, `Pixel Art`, `Aquarela / Pintura`, `Produto / Estúdio`, `Logo / Vetor Minimalista`, `Arquitetura / Interiores`, `Cyberpunk / Sci-Fi`) e **8 estilos de vídeo** (`Realista / Cinematográfico`, `Anime / 2D`, `3D / Pixar`, `Stop Motion`, `Cyberpunk / Sci-Fi`, `Produto / Comercial`, `Natureza / Timelapse`, `Motion Graphics`), com workflow padrão de vídeo integrado no ComfyUI.
  - **Controles e flags no composer**: proporções humanas múltiplas de 64 (`1:1 Quadrado 1024×1024`, `16:9 HD / Widescreen 1344×768`, `9:16 Vertical / Reels 768×1344`, `4:3 Clássico 1152×896`, `3:2 Fotografia 1216×832`), qualidade (`Rápido 14`, `Equilibrado 24`, `Alta 35`), saída final/upscale (`Nativa ~1 MP`, `HD / Full HD 2x`, `4K 4x` via ComfyUI `ImageScaleBy` ou canvas progressivo), flags `--estilo=`, `--res=`, `--size=`, `--qualidade=`, `--escala=` e parser flexível `/^\/\s*(imagem|v[ií]deo)\b/i`.
  - **Refinamento via LLM local**: tradução para inglês e enriquecimento técnico automático antes do envio ao ComfyUI/A1111 (toggle ativado por padrão, com fallback silencioso).
  - **Persistência de Mídia (`dih-media`)**: salvamento imediato no IndexedDB + upload em background para o bucket privado `dih-media` no Supabase Storage com hidratação em 3 camadas (IndexedDB → signed URL com cache local → ComfyUI `/view`).

---

## 3. Documentos Locais (`docs-local.js`) & Ponte Segura (`bridge/dih-bridge.mjs`)

- **Anexos Multimídia e Documentos**: suporte a `.txt`, `.md`, `.pdf` (extração local via `DecompressionStream`), áudio (`.mp3`, `.wav`, `.m4a`) e vídeo (`.mp4`, `.webm`, `.mkv`) persistidos no **IndexedDB** sem limite rígido de 5 MB/10 MB; chunking `900/120`, RAG lexical (`[Documento: nome • Trecho N]`), botão `+ RAG` e metadados leves no sync.
- **Ponte Local & Sync (`/sync`)**: `GET /sync` e `POST /sync` em `.dih-sync.json` (máx. 5 MB, atômico, bloqueado em `isWriteAllowed`), merge idempotente com tombstones `deletedAt`, strip de `apiKey`/`bridgeToken` e flag opcional `--host` com aviso de LAN.

---

## 4. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v2.6.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./media-local.js`, `./docs-local.js`, `./storage-adapter.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/`, `/v1/` e `/sync`.
