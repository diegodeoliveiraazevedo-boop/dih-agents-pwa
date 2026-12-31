# PROJECT_MAP · dih-agents-pwa (v1.4.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama e OpenAI-Compatible / LM Studio), com **Ponte Local Opcional e Segura** (`bridge/dih-bridge.mjs`) incluindo **escrita atômica com diff visual** e **criação de pastas** sob aprovação explícita.

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra **Modo Equipe** (3 slots), composer multimodal, modal de Configurações (incluindo **Ponte Local Opcional**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro** (`<iframe sandbox="allow-scripts">`). |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para multimodalidade, accordion de raciocínio, Modo Equipe, cards de ferramentas, **bloco de diff visual** (`.diff-view`, `.diff-add`, `.diff-del`) e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`: `memories`, `documents`, `notes`) com fallback para `localStorage`, chunking de `.txt`/`.md`/`.json` e busca TF-IDF sem dependências. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve, cliente Ollama/OpenAI multimodal, encadeamento **Modo Equipe** (máx. 3 agentes), timer de raciocínio, registro `SAFE_TOOLS` (`save_memory`, `search_memory`, `get_datetime`, `calc`, `create_note` + ferramentas condicionais da Ponte: `bridge_list_files`, `bridge_read_file`, `bridge_write_file` com diff visual, `bridge_mkdir` e `bridge_run_command`), renderizador Markdown anti-XSS, download de snippets e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro), escutando estritamente em `127.0.0.1:47821`, com autenticação Bearer (`timingSafeEqual`), defesa contra *path traversal*/symlinks, lista de bloqueio de escrita (`isWriteAllowed`), escrita atômica (`renameSync`) e execução de comandos apenas em allowlist via `execFile` sem shell. |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.4.0'`), *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost` e `[::1]` em qualquer porta**, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, CORS no Ollama/LM Studio, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Ponte Local (`bridge/dih-bridge.mjs`) — Endpoints e Fluxo de Diff Visual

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

## 3. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.4.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`.
