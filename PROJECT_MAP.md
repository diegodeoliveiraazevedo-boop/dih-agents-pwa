# PROJECT_MAP · dih-agents-pwa (v1.3.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em **IA Local** (Ollama e OpenAI-Compatible / LM Studio), agora com **Ponte Local Opcional e Segura** em Node.js puro (`bridge/dih-bridge.mjs`).

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Interface estilo Muse: sidebar retrátil, header com status Online/Offline, área de mensagens, barra **Modo Equipe** (3 slots), composer multimodal, modal de Configurações (incluindo seção **Ponte Local Opcional**), modal de Agentes, modal **Memória & Docs** e modal de **Preview Seguro** (`<iframe sandbox="allow-scripts">`). |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), estilos para multimodalidade, accordion de raciocínio, Modo Equipe, cards de ferramentas e preview isolado. |
| [`memory.js`](memory.js) | Módulo `window.DihMemory`: persistência em **IndexedDB** (`dih_agents_db_v1`: `memories`, `documents`, `notes`) com fallback para `localStorage`, chunking de `.txt`/`.md`/`.json` e busca TF-IDF sem dependências. |
| [`app.js`](app.js) | Motor principal: estado/persistência leve, cliente Ollama/OpenAI multimodal, encadeamento **Modo Equipe** (máx. 3 agentes), timer de raciocínio, registro `SAFE_TOOLS` (`save_memory`, `search_memory`, `get_datetime`, `calc`, `create_note` + ferramentas condicionais da Ponte: `bridge_list_files`, `bridge_read_file`, `bridge_run_command`), renderizador Markdown anti-XSS, download de snippets e preview isolado. |
| [`bridge/dih-bridge.mjs`](bridge/dih-bridge.mjs) | Ponte local opcional em ES Module (Node.js puro: `http`, `fs`, `path`, `crypto`, `child_process`), escutando estritamente em `127.0.0.1:47821`, com autenticação Bearer (token 24 bytes hex), defesa contra *path traversal*/symlinks e execução de comandos apenas em allowlist via `execFile` sem shell. |
| [`sw.js`](sw.js) | Service Worker com cache versionado (`CACHE_NAME = 'dih-agents-v1.3.0'`), *network-first* para HTML, *cache-first* para estáticos e **bypass explícito para `127.0.0.1`, `localhost` e `[::1]` em qualquer porta**, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`. |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode. |
| [`README.md`](README.md) | Documentação completa de uso, CORS no Ollama/LM Studio, Ponte Local e GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Ponte Local (`bridge/dih-bridge.mjs`) — Endpoints e Modelo de Ameaça

### Endpoints (todos exigem `Authorization: Bearer <token>`, exceto `OPTIONS`)

| Método & Rota | Função | Limites & Segurança |
| :--- | :--- | :--- |
| `GET /health` | Status da ponte, versão, `rootName` (apenas basename) e lista de comandos permitidos | `timingSafeEqual` no token; CORS estrito |
| `POST /files/list` | Lista arquivos/pastas em `path` dentro do `--root` | Ignora `node_modules` e `.git`; máx. 300 itens; bloqueia `../` e symlinks externos |
| `POST /files/read` | Lê arquivo texto UTF-8 em `path` dentro do `--root` | Limite estrito de **200 KB**; rejeita binários (`\0`) e diretórios |
| `POST /cmd/run` | Executa comando da allowlist via `execFile(..., { shell: false })` | Apenas `git status`, `git log -n 5 --oneline`, `node --check <arquivo.js>` (dentro do root) e `node -v`; timeout **10s**, saída limitada |

### Modelo de Ameaça & Mitigações

- **Exposição em rede local**: servidor vinculado estritamente a `127.0.0.1` (nunca `0.0.0.0`).
- **Acesso por sites maliciosos (CSRF / DNS rebinding / CORS)**: CORS permite apenas `https://diegodeoliveiraazevedo-boop.github.io`, `http://localhost:*` e `http://127.0.0.1:*` + token aleatório de 24 bytes (`crypto.randomBytes`) por inicialização comparado em tempo constante (`crypto.timingSafeEqual`).
- **Path Traversal e fuga por symlink**: todo caminho passa por `path.resolve(rootDir, subPath)` e `fs.realpathSync()`, rejeitando qualquer destino fora de `rootDir`.
- **Injeção de comando (Command Injection)**: proibido `exec` ou `shell: true`; uso exclusivo de `execFile` com argumentos fixos/validados pela allowlist.
- **Prompt Injection no modelo local**: as 3 ferramentas (`bridge_list_files`, `bridge_read_file`, `bridge_run_command`) só são expostas quando o usuário ativa explicitamente a Ponte nas Configurações, e `bridge_run_command` exige **aprovação humana obrigatória em 1 clique** no chat antes de disparar `POST /cmd/run`.
- **Vazamento de segredos em backups**: tanto `apiKey` quanto `bridgeToken` são omitidos automaticamente em `exportBackupJson()`.

---

## 3. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.3.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./memory.js`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Bypass explícito para `127.0.0.1`, `localhost`, `[::1]` em qualquer porta, cross-origin, não-`GET`, `sw.js`, `/api/` e `/v1/`.
