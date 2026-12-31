# PROJECT_MAP · dih-agents-pwa (v1.0.0)

Mapa arquitetural do repositório **dih-agents-pwa**, construído em HTML/CSS/JS puro (zero build), compatível com GitHub Pages e focado em uso de **IA Local** (Ollama e OpenAI-Compatible / LM Studio).

---

## 1. Estrutura de Arquivos

| Arquivo | Responsabilidade |
| :--- | :--- |
| [`index.html`](index.html) | Estrutura semântica da aplicação estilo Muse: sidebar retrátil, header minimalista com status Online/Offline, área de mensagens, composer fixo na base, modal de Configurações e modal de Agentes/Personas. |
| [`styles.css`](styles.css) | Design system dark mode minimalista (*mobile-first*), responsivo (`600px` e `860px`), suporte a `safe-area-inset` para PWA standalone, tipografia Markdown, blocos de código e animações leves. |
| [`app.js`](app.js) | Lógica principal encapsulada em IIFE: gestão de estado e `localStorage`, CRUD de agentes, histórico de conversas, cliente Ollama & OpenAI-Compatible com streaming (`ReadableStream`), `AbortController`, diagnósticos de erro/CORS/timeout, renderizador Markdown anti-XSS e exportação/importação de backup JSON. |
| [`sw.js`](sw.js) | Service Worker do PWA com cache versionado (`CACHE_NAME = 'dih-agents-v1.0.0'`), *network-first* para páginas/documentos, *cache-first* para assets estáticos da mesma origem e bypass explícito para chamadas cross-origin (`localhost`, endpoints `/api/`, `/v1/`, métodos `POST`). |
| [`manifest.json`](manifest.json) | Manifesto PWA (`dih-agents-pwa`, tema escuro `#09090b`, `display: standalone`, caminhos relativos compatíveis com subpaths do GitHub Pages). |
| [`icons/icon.svg`](icons/icon.svg) | Ícone vetorial minimalista dark mode usado no favicon, `apple-touch-icon`, manifesto PWA e marca na sidebar. |
| [`README.md`](README.md) | Documentação de uso, configuração de CORS no Ollama (`OLLAMA_ORIGINS`) e LM Studio, e publicação no GitHub Pages. |
| [`PROJECT_MAP.md`](PROJECT_MAP.md) | Este documento de referência arquitetural. |

---

## 2. Fluxo de Dados e Arquitetura

```text
Usuário (UI Muse)
   │
   ├──► Estado em Memória (state) ◄──► localStorage (dih_agents_v1_*)
   │         ├── settings       (provedor, baseUrl, model, timeoutSec, contextLimit, apiKey opcional)
   │         ├── agents         (id, name, icon, description, systemPrompt, temperature)
   │         ├── conversations  (id, title, agentId, updatedAt, messages[])
   │         └── ui             (activeAgentId, activeChatId, sidebarCollapsedDesktop)
   │
   ├──► Provedor de IA Local (direto do navegador, bypass no sw.js)
   │         ├── Ollama:            GET  {baseUrl}/api/tags
   │         │                      POST {baseUrl}/api/chat              (NDJSON stream)
   │         └── OpenAI/LM Studio:  GET  {baseUrl}/models
   │                                POST {baseUrl}/chat/completions      (SSE stream)
   │
   └──► Pipeline de Renderização Segura
             1. Extração de blocos ```code``` (texto bruto salvo em Map em memória para cópia)
             2. escapeHtml() em todo texto restante (bloqueia <script>, onerror, etc.)
             3. Transformação Markdown controlada + sanitizeUrl() (somente http/https/mailto)
             4. Atualização incremental a 60fps via requestAnimationFrame durante streaming
```

---

## 3. Segurança & Privacidade

- **Zero segredos no repositório**: nenhuma chave, token ou IP privado fixo no código-fonte.
- **Anti-XSS estrito**: todo HTML vindo do modelo ou do usuário é escapado antes de qualquer conversão Markdown; rótulos de interface usam `textContent`; links rejeitam `javascript:`, `data:` e `vbscript:`.
- **Proteção contra Prototype Pollution**: importação de JSON remove chaves `__proto__`, `constructor` e `prototype` e valida tipos/limites de todos os campos.
- **Backup seguro**: a exportação JSON omite automaticamente `apiKey` (caso preenchida localmente).

---

## 4. Resiliência & Tratamento de Erros

- **`fetchWithTimeout`**: combina `AbortController` do botão **Parar** com timeout configurável (padrão `60s`), diferenciando cancelamento manual de timeout real.
- **Classificação de erros (`classifyError`)**: orienta o usuário com clareza para:
  - Timeout de carregamento de modelo;
  - Servidor offline ou CORS bloqueado (com instrução específica para `OLLAMA_ORIGINS` ou LM Studio `Enable CORS`);
  - Bloqueio de conteúdo misto (`HTTPS → HTTP` fora de `localhost`);
  - HTTP `404` (modelo não instalado/carregado) e `401/403` (autenticação).
- **Retry sem duplicação**: o botão **Tentar novamente** ou **Regenerar** reenvia a última mensagem do usuário sem duplicar o histórico.

---

## 5. Cache do Service Worker (`sw.js`)

- Versão atual: `dih-agents-v1.0.0`
- Pré-cache: `./`, `./index.html`, `./styles.css`, `./app.js`, `./manifest.json`, `./icons/icon.svg`
- Política de limpeza: no evento `activate`, todos os caches antigos com nome diferente de `CACHE_NAME` são removidos.
- Proteção de chamadas de IA: requisições não-`GET`, cross-origin ou com rotas `/api/` e `/v1/` nunca são interceptadas pelo Service Worker.
