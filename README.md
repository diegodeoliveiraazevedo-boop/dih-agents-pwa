# dih-agents-pwa

**dih-agents-pwa** é um Progressive Web App (PWA) minimalista em estilo **Muse** — moderno, dark mode elegante e responsivo *mobile-first* — projetado para conversar com modelos de **IA Local** usando **Ollama** ou servidores **compatíveis com OpenAI / LM Studio**.

Construído em **HTML, CSS e JavaScript puros** (zero build, zero dependências externas obrigatórias), 100% compatível com **GitHub Pages** e com armazenamento exclusivamente local (`localStorage`).

---

## Principais Recursos (v1.5.0)

- **Interface estilo Muse**: dark mode refinado, tipografia limpa, sidebar retrátil no mobile, header minimalista com status **Online/Offline** da IA local e composer fixo na base (`Enter` envia, `Shift+Enter` quebra linha).
- **Voz Nativa (STT & TTS · Web Speech API)**: botão de microfone no composer (`SpeechRecognition` / `webkitSpeechRecognition`) com transcrição incremental e indicador pulsante, além de botão **Ouvir / Parar** em cada resposta do assistente (`speechSynthesis`) com sanitização de Markdown/código, seleção de voz (`pt-BR` priorizado), velocidade (`0.8x`–`1.5x`) e toggles opcionais de envio automático e Auto-TTS.
- **Agentes / Personas personalizáveis**: crie, edite e alterne entre agentes com nome, ícone, *system prompt* e temperatura próprios.
- **Modo Equipe / Multi-Agentes**: encadeie até **3 agentes em sequência** na mesma pergunta (ex.: *Arquiteto Dev → Revisor → Muse*), respeitando o botão **Parar** (`AbortController`) e identificando claramente cada agente na conversa.
- **Multimodalidade Nativa**: anexe imagens pelo botão de clipe, *drag & drop* ou `Ctrl+V` com mini-preview removível e compressão automática no cliente (`canvas`, máx. `1280px`). Envio adaptado automaticamente para **Ollama** (`images: [base64]`) e **OpenAI / LM Studio** (`image_url`), armazenando apenas thumbnails leves no `localStorage`.
- **Raciocínio Aprimorado**: blocos `<think>` e `reasoning_content` exibidos em accordion colapsável com rótulo **Raciocínio** e tempo decorrido, fechado por padrão após finalizar e expansível em 1 clique.
- **Estúdio de Programação & Preview Seguro**: blocos de código com botões **Copiar**, **Baixar** (extensão automática `.html`, `.css`, `.js`, `.py`, `.json`, `.md`, `.svg`, `.txt`) e **Visualizar** para `html`/`svg` em `<iframe sandbox="allow-scripts">` (estritamente sem `allow-same-origin`).
- **Ponte Local Opcional e Segura (`bridge/dih-bridge.mjs`)**: servidor Node.js puro (zero dependências) escutando apenas em `127.0.0.1` com token aleatório por sessão, leitura/listagem, **escrita atômica com diff visual** (`bridge_write_file`), criação de pastas (`bridge_mkdir`) e comandos em allowlist — todas as ações de escrita/execução exigem aprovação explícita em 1 clique no chat.
- **Provedores de IA Local**: **Ollama** (`http://localhost:11434`) e **OpenAI-Compatible / LM Studio** (`http://localhost:1234/v1`), com teste de conexão, latência e listagem automática de modelos.
- **Streaming em tempo real**: leitura incremental via `ReadableStream` com botão de **Parar geração** (`AbortController`).
- **Markdown seguro (Anti-XSS)**: sanitização estrita de HTML antes da renderização e links com protocolos validados.
- **Memória de Longo Prazo & RAG Local**: persistência em **IndexedDB** (fallback `localStorage`), upload de documentos (`.txt`, `.md`, `.json`) em chunks e busca TF-IDF local sem dependências externas.
- **Ferramentas Seguras (Client-Side)**: `<tool_call>{...}</tool_call>` compatível com qualquer modelo local (`save_memory`, `search_memory`, `get_datetime`, `calc` sem `eval`, `create_note` e, com a Ponte Local ativa, `bridge_list_files`, `bridge_read_file`, `bridge_write_file`, `bridge_mkdir` e `bridge_run_command`).
- **PWA instalável**: `manifest.json` + Service Worker (`sw.js`) com cache versionado (`dih-agents-v1.5.0`) com bypass explícito para `localhost` e `127.0.0.1` em qualquer porta.

---

## Voz Nativa (STT & TTS)

- **Entrada por Voz (STT)**: clique no ícone de microfone no composer para ditar (usa `SpeechRecognition` / `webkitSpeechRecognition` nativo do navegador com resultados parciais em tempo real). Ao iniciar o microfone, qualquer leitura TTS em andamento é interrompida automaticamente.
- **Leitura de Respostas (TTS)**: clique em **Ouvir / Parar** no rodapé de qualquer resposta do assistente. Blocos `<think>` são omitidos e blocos de código são anunciados como *"bloco de código omitido"* para uma leitura natural.
- **Configurações de Voz**: em **Configurações → Voz (STT & TTS)**, escolha o idioma do microfone (`pt-BR`, `en-US`, `es-ES`), a voz de leitura (`speechSynthesis.getVoices()`), a velocidade (`0.8x` a `1.5x`) e os toggles opcionais **Enviar automaticamente após ditar** e **Ler respostas automaticamente (Auto-TTS)**.

---

## Ponte Local Opcional (`bridge/dih-bridge.mjs`)

Para permitir que os agentes listem/leiam arquivos, criem pastas, proponham edições com **diff visual** e executem comandos seguros da allowlist (`git status`, `git log -n 5 --oneline`, `node --check <arquivo.js>`, `node -v`) no Windows, Linux ou macOS:

1. No terminal, inicie a ponte apontando para a pasta desejada (requer apenas Node.js, sem `npm install`):
   ```bash
   node bridge/dih-bridge.mjs --root /caminho/do/projeto
   ```
   *(Opcional: `--port 47821` e `--token <hex>`.)*
2. Copie o **Token Bearer** aleatório exibido no terminal.
3. No **dih-agents-pwa**, abra **Configurações → Ponte Local (Opcional)**, ative **Ativar Ponte Local**, cole a URL (`http://127.0.0.1:47821`) e o Token, clique em **Testar Ponte** e salve.
4. **Proteções de escrita**: a ponte bloqueia qualquer escrita em `.git/`, `node_modules/`, `bridge/dih-bridge.mjs` e extensões executáveis/sensíveis (`.exe`, `.bat`, `.cmd`, `.ps1`, `.dll`, `.so`, `.dylib`), limita arquivos a `200 KB` UTF-8 e grava de forma atômica (arquivo temporário + `renameSync`).
5. **Aprovação obrigatória**: `bridge_write_file` chama primeiro `/files/preview-write` e exibe um **diff visual** no chat com botão **Confirmar e gravar**; `bridge_mkdir` exige **Confirmar e criar pasta**; `bridge_run_command` exige **Confirmar e executar**. O token é sempre omitido ao exportar backups JSON.

---

## Memória, Multimodalidade, Modo Equipe e Preview Seguro

- **Memória & RAG Local**: abra **Memória & Docs** na barra lateral para gerenciar fatos/preferências, indexar arquivos `.txt`/`.md`/`.json` em chunks e baixar notas rápidas.
- **Multimodalidade**: ao usar modelos de visão locais (como `llava`, `llama3.2-vision`, `qwen2.5vl` ou `gemma3`), anexe até 4 imagens por mensagem via clipe, arrastar/soltar ou `Ctrl+V`.
- **Modo Equipe**: ative **Modo Equipe** na barra do composer para selecionar até 3 agentes em cadeia (limite estrito de 3 turnos automáticos por envio).
- **Preview Seguro**: blocos `html` e `svg` exibem o botão **Visualizar**, renderizando o código em um modal com `<iframe sandbox="allow-scripts">` (isolado de `localStorage` e `IndexedDB`).

---

## Como conectar à sua IA Local

Como o navegador aplica regras de **CORS** quando uma página (como o GitHub Pages) acessa `http://localhost`, é necessário habilitar o CORS no seu servidor local de IA.

### 1. Ollama (`OLLAMA_ORIGINS`)

Por padrão, o Ollama bloqueia requisições vindas de origens externas. Libere o acesso definindo `OLLAMA_ORIGINS`:

#### Linux / macOS (terminal)
```bash
# Libera apenas o GitHub Pages (mais seguro)
OLLAMA_ORIGINS="https://diegodeoliveiraazevedo-boop.github.io,http://localhost:*" ollama serve

# Ou libera qualquer origem local/web (uso pessoal em rede confiável)
OLLAMA_ORIGINS="*" ollama serve
```

#### Linux (systemd)
```bash
sudo systemctl edit ollama.service
```
Adicione na seção `[Service]`:
```ini
[Service]
Environment="OLLAMA_ORIGINS=https://diegodeoliveiraazevedo-boop.github.io,http://localhost:*"
```
Depois recarregue e reinicie:
```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

#### Windows (PowerShell)
```powershell
[System.Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "*", "User")
```
Reinicie o aplicativo do Ollama após definir a variável.

No **dih-agents-pwa**, abra **Configurações**, selecione **Ollama**, mantenha `http://localhost:11434` e clique em **Testar e Listar Modelos**.

---

### 2. LM Studio / Servidor OpenAI-Compatible

1. Abra o **LM Studio** e vá na aba **Developer / Local Server**.
2. Carregue o modelo desejado.
3. Ative a opção **Enable CORS** nas configurações do servidor.
4. Inicie o servidor (porta padrão `1234`, endpoint `http://localhost:1234/v1`).
5. No **dih-agents-pwa**, abra **Configurações**, selecione **OpenAI-Compatible / LM Studio**, confirme a URL `http://localhost:1234/v1` e clique em **Testar e Listar Modelos**.

> **Nota sobre navegadores e `localhost`**: navegadores modernos (Chrome, Edge, Brave, Firefox) permitem que páginas HTTPS (como GitHub Pages) façam requisições para `http://localhost` ou `http://127.0.0.1` quando o servidor envia os cabeçalhos CORS corretos. Em navegadores baseados em Chromium, caso apareça um aviso de *Private Network Access*, basta permitir o acesso à rede local.

---

## Como rodar no GitHub Pages

Este repositório não exige etapa de build (`npm install` ou bundlers):

1. Acesse **Settings → Pages** no repositório no GitHub.
2. Em **Build and deployment → Source**, selecione **Deploy from a branch**.
3. Escolha a branch `main` e a pasta `/ (root)`.
4. Salve e aguarde alguns instantes — o app ficará disponível em:
   `https://<seu-usuario>.github.io/dih-agents-pwa/`

### Rodar localmente para desenvolvimento

Qualquer servidor HTTP estático funciona:

```bash
python3 -m http.server 8080
```
Depois abra `http://localhost:8080` no navegador.

---

## Segurança e Privacidade

- Nenhuma chave, token, credencial ou IP privado fixo é armazenado no código-fonte.
- Todo conteúdo Markdown/HTML gerado pelos modelos passa por sanitização estrita para prevenir ataques **XSS**.
- Links renderizados aceitam apenas protocolos seguros (`http:`, `https:`, `mailto:`).
- Histórico de conversas, agentes e preferências permanecem exclusivamente no `localStorage` do seu dispositivo.

---

## Licença

Uso livre para fins pessoais e educacionais.
