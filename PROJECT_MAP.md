# PROJECT_MAP · dih-agents-pwa (v1.6.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama, LM Studio, Piper/OpenAI Speech, A1111/Forge e ComfyUI), com **Voz Nativa & Neural Local**, **Criação de Imagem e Vídeo Local**, **Ponte Local Segura**, **Memória/RAG Local**, **Multimodalidade**, **Modo Equipe** e **Preview Seguro**.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra **Modo Equipe**, composer multimodal com microfone STT, modal de Configurações (**Voz STT & TTS**, **Mídia & Voz Local** e **Ponte Local**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro**. |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para cards de imagem/vídeo local (`.media-result-card`), microfone pulsante, TTS ativo, multimodalidade, accordion de raciocínio, Modo Equipe, diff visual e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`) com fallback `localStorage`, chunking de `.txt`/`.md`/`.json` e busca TF-IDF sem dependências. |
| [`media-local.js`](media-local.js) | Módulo `window.DihMediaLocal` (zero dependências): `speakWithLocalTTS` (Piper / OpenAI Speech API via `<audio>` com revogação de `ObjectURL`), `generateLocalImage` (Automatic1111/Forge `/sdapi/v1/txt2img` e ComfyUI `/prompt` + `/history` + `/view`), `generateLocalVideo` (ComfyUI workflow com `{{PROMPT}}`, polling e `AbortController`) e funções de teste de conectividade. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve (`sessionMediaMap` em memória para mídia gerada), comandos rápidos `/imagem` e `/video`, ferramentas `generate_local_image` e `generate_local_video`, Voz Nativa + fallback de TTS Local, cliente Ollama/OpenAI multimodal, Modo Equipe, `SAFE_TOOLS`, Markdown anti-XSS e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro) em `127.0.0.1:47821` com Bearer token, defesa contra *path traversal*, bloqueios de escrita, escrita atômica e allowlist via `execFile`. |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.6.0'`), pré-cache incluindo `./media-local.js`, *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost` e `[::1]` em qualquer porta**. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, Mídia & Voz Local, Voz Nativa, CORS, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Mídia & Voz Local (`media-local.js`) e Voz Nativa (STT & TTS)

- **Voz de IA Local (`speakWithLocalTTS`)**: envia `POST` para Piper (`http://127.0.0.1:5000`) ou OpenAI Speech API (`http://127.0.0.1:8880/v1/audio/speech`), reproduz via `<audio>` com `URL.createObjectURL` e revoga a URL ao terminar. Caso o servidor local falhe ou esteja offline, `speakMessage()` realiza **fallback automático** para `window.speechSynthesis`.
- **Imagem Local (`generateLocalImage`)**: suporta **Automatic1111 / Forge** (`POST /sdapi/v1/txt2img`) e **ComfyUI** (`POST /prompt` + polling `/history/{prompt_id}` + `/view`). Acionável por `/imagem <prompt>` no composer ou via ferramenta `generate_local_image` (exposta apenas quando ativada). Renderiza card estilo Muse com **Baixar PNG**.
- **Vídeo Local (`generateLocalVideo`)**: injeta `{{PROMPT}}` com escape JSON seguro no workflow ComfyUI configurado, faz polling respeitando `AbortController` e exibe `<video controls>` com botão **Baixar**. Acionável por `/video <prompt>` ou ferramenta `generate_local_video`.
- **STT & TTS Nativos**: `SpeechRecognition` / `webkitSpeechRecognition` (`interimResults = true`) no botão `#voiceInputBtn` e `window.speechSynthesis` (`sanitizeTextForSpeech`, vozes `pt-BR`, velocidade `0.8x`–`1.5x`, Auto-TTS e envio automático opcionais).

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

- Versão atual: `dih-agents-v1.6.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./media-local.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`.
