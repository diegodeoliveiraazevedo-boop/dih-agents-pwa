# PROJECT_MAP · dih-agents-pwa (v1.7.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama, LM Studio, Piper/OpenAI Speech, A1111/Forge e ComfyUI), com **Sincronização Segura via Ponte Local**, **Voz Nativa & Neural Local**, **Criação de Imagem e Vídeo Local**, **Ponte Local Segura**, **Memória/RAG Local**, **Multimodalidade**, **Modo Equipe** e **Preview Seguro**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra **Modo Equipe**, composer multimodal com microfone STT, modal de Configurações (**Voz STT & TTS**, **Mídia & Voz Local** e **Ponte Local + Sync**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro**. |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para sincronização da ponte (`.bridge-sync-bar`, `.bridge-sync-status`), cards de imagem/vídeo local, microfone pulsante, TTS ativo, multimodalidade, accordion de raciocínio, Modo Equipe, diff visual e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`) com fallback `localStorage`, chunking de `.txt`/`.md`/`.json`, `updatedAt` em memórias/notas e busca TF-IDF sem dependências. |
| [`media-local.js`](media-local.js) | Módulo `window.DihMediaLocal` (zero dependências): `speakWithLocalTTS` (Piper / OpenAI Speech API via `<audio>` com revogação de `ObjectURL`), `generateLocalImage` (Automatic1111/Forge `/sdapi/v1/txt2img` e ComfyUI `/prompt` + `/history` + `/view`), `generateLocalVideo` (ComfyUI workflow com `{{PROMPT}}`, polling e `AbortController`) e funções de teste de conectividade. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve, sincronização idempotente via Ponte Local (`sanitizePayloadForSync`, `syncWithBridge`, tombstones `deletedAt`, debounce ~3s), comandos rápidos `/imagem` e `/video`, ferramentas `generate_local_image` e `generate_local_video`, Voz Nativa + fallback de TTS Local, cliente Ollama/OpenAI multimodal, Modo Equipe, `SAFE_TOOLS`, Markdown anti-XSS e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro) em `127.0.0.1:47821` (ou `--host` opcional com aviso explícito para LAN) com Bearer token (`timingSafeEqual`), defesa contra *path traversal*, bloqueios de escrita (incluindo `.dih-sync.json`), escrita atômica, allowlist via `execFile` e endpoints `/sync` (`.dih-sync.json`, máx. 5 MB). |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.7.0'`), pré-cache incluindo `./media-local.js`, *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost`, `[::1]`, cross-origin e `/sync`**. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, Sync Local, Mídia & Voz Local, Voz Nativa, CORS, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Sincronização Segura via Ponte Local (`v1.7.0`)

- **Flag `--host` (`bridge/dih-bridge.mjs`)**: padrão estrito `127.0.0.1`. Caso o usuário informe `--host 0.0.0.0` ou IP da LAN para sincronizar entre PC e celular na mesma Wi-Fi, a ponte imprime um aviso explícito de segurança no terminal.
- **Estado único atômico (`.dih-sync.json`)**: gravado dentro de `--root` via `.dih-tmp-*` + `fs.renameSync` com limite de **5 MB**, protegido contra edição direta em `isWriteAllowed` (`403`) e com *strip* recursivo de `apiKey` e `bridgeToken` no servidor (`stripSecretsDeep`).
- **Sanitização no cliente (`sanitizePayloadForSync`)**: remove `apiKey`, `bridgeToken`, URLs específicas do dispositivo e mídias pesadas (imagens base64 grandes e vídeos/Blobs de `sessionMediaMap`), mantendo texto, metadados, thumbnails leves (`< 25 KB`), agentes, memórias, notas e tombstones.
- **Merge idempotente com Tombstones (`deletedAt`)**:
  - Ao excluir conversas, agentes, memórias ou notas, o PWA registra `{ id: deletedAt }` em `dih_agents_v1_tombstones`.
  - `syncWithBridge()` baixa `GET /sync`, mescla tombstones (`Math.max`) e entidades por `id` + `updatedAt`/`deletedAt` (itens com `deletedAt >= updatedAt` nunca ressuscitam), aplica localmente se houver novidades e envia `POST /sync` apenas quando o estado consolidado difere do remoto.
  - Disparado com *debounce* de ~3s (`scheduleAutoSync`) após envio/recebimento de mensagem, exclusão/edição de itens e na abertura do app quando o toggle automático está ativo; falhas/offline apenas atualizam `#bridgeSyncStatus` sem interromper o chat.

---

## 3. Mídia & Voz Local (`media-local.js`) e Voz Nativa (STT & TTS)

- **Voz de IA Local (`speakWithLocalTTS`)**: envia `POST` para Piper (`http://127.0.0.1:5000`) ou OpenAI Speech API (`http://127.0.0.1:8880/v1/audio/speech`), reproduz via `<audio>` com `URL.createObjectURL` e revoga a URL ao terminar, com **fallback automático** para `window.speechSynthesis`.
- **Imagem Local (`generateLocalImage`)**: suporta **Automatic1111 / Forge** (`POST /sdapi/v1/txt2img`) e **ComfyUI** (`POST /prompt` + polling `/history/{prompt_id}` + `/view`). Acionável por `/imagem <prompt>` ou `generate_local_image`.
- **Vídeo Local (`generateLocalVideo`)**: injeta `{{PROMPT}}` com escape JSON seguro no workflow ComfyUI, faz polling respeitando `AbortController` e exibe `<video controls>` com botão **Baixar**. Acionável por `/video <prompt>` ou `generate_local_video`.
- **STT & TTS Nativos**: `SpeechRecognition` / `webkitSpeechRecognition` (`interimResults = true`) no botão `#voiceInputBtn` e `window.speechSynthesis` (`sanitizeTextForSpeech`, vozes `pt-BR`, velocidade `0.8x`–`1.5x`, Auto-TTS e envio automático opcionais).

---

## 4. Ponte Local (`bridge/dih-bridge.mjs`) — Endpoints e Proteções

### Endpoints (todos exigem `Authorization: Bearer <token>`, exceto `OPTIONS`)

| Método & Rota | Função | Limites & Segurança |
| :--- | :--- | :--- |
| `GET /health` | Status da ponte, versão (`1.7.0`), `rootName` e allowlist de comandos | `timingSafeEqual` no token; CORS estrito |
| `GET /sync` | Lê `.dih-sync.json` e retorna `{ exists, updatedAt, data }` | Limite **5 MB**; strip de segredos |
| `POST /sync` | Valida JSON, remove `apiKey`/`bridgeToken` e grava `.dih-sync.json` atomicamente | Limite **5 MB**; `.dih-tmp-*` + `renameSync` |
| `POST /files/list` | Lista arquivos/pastas em `path` dentro do `--root` | Ignora `node_modules` e `.git`; máx. 300 itens; bloqueia `../` e symlinks externos |
| `POST /files/read` | Lê arquivo texto UTF-8 em `path` dentro do `--root` | Limite **200 KB**; rejeita binários (`\0`) e diretórios |
| `POST /files/preview-write` | Valida caminho/bloqueios e retorna `{ exists, previousContent, size }` sem gravar | `resolveSafeWritePath` + `isWriteAllowed` + limite **200 KB UTF-8** |
| `POST /files/write` | Grava arquivo UTF-8 de forma atômica (`.dih-tmp-*` + `fs.renameSync`) | Cria diretórios pais se necessário; aplica bloqueios de escrita e limite **200 KB** |
| `POST /files/mkdir` | Cria diretório com `fs.mkdirSync(..., { recursive: true })` | `resolveSafeWritePath` + `isWriteAllowed` |
| `POST /cmd/run` | Executa comando da allowlist via `execFile(..., { shell: false })` | `git status`, `git log -n 5 --oneline`, `node --check <arquivo.js>`, `node -v`; timeout **10s** |

### Bloqueios de Escrita (`isWriteAllowed`)

- Bloqueia qualquer caminho em `.git/`, `node_modules/`, `bridge/dih-bridge.mjs` (`SELF_SCRIPT_PATH`) e `.dih-sync.json` (`SYNC_FILE_PATH`).
- Bloqueia extensões executáveis/sensíveis: `.exe`, `.bat`, `.cmd`, `.ps1`, `.dll`, `.so`, `.dylib`.
- Bloqueia caminhos fora do `--root` ou symlinks apontando para fora do `--root`.

---

## 5. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.7.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./media-local.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/`, `/v1/` e `/sync`.
