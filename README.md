# dih-agents-pwa

**dih-agents-pwa** é um Progressive Web App (PWA) minimalista em estilo **Muse** — moderno, dark mode elegante e responsivo *mobile-first* — projetado para conversar com modelos de **IA Local** usando **Ollama** ou servidores **compatíveis com OpenAI / LM Studio**.

Construído em **HTML, CSS e JavaScript puros** (zero build, zero dependências externas obrigatórias), 100% compatível com **GitHub Pages** e com armazenamento exclusivamente local (`localStorage`).

---

## Principais Recursos (v1.8.0)

- **Interface estilo Muse**: dark mode refinado, tipografia limpa, sidebar retrátil no mobile, header minimalista com status **Online/Offline** da IA local e composer fixo na base (`Enter` envia, `Shift+Enter` quebra linha).
- **Documentos Locais no Chat (TXT, MD e PDF com RAG · `docs-local.js`)**: anexe arquivos `.txt`, `.md` (até **5 MB**) e `.pdf` (até **10 MB**) pelo botão de documento no composer ou via *drag & drop* sobre o chat. Extração 100% local (incluindo PDFs com `FlateDecode` via `DecompressionStream`), *chunking* com *overlap*, busca lexical/TF-IDF local injetando apenas os trechos mais relevantes (`[Documento: nome • Trecho N]`) e opção `+ RAG` para salvar na Memória permanente.
- **Sincronização Segura via Ponte Local (PC ↔ Celular)**: sincronização leve, idempotente e 100% local via `.dih-sync.json` (`GET /sync` e `POST /sync`, limite 5 MB), com suporte a **tombstones (`deletedAt`)** para nunca ressuscitar itens apagados e remoção automática de segredos (`apiKey`, `bridgeToken`) e mídias/anexos pesados.
- **Voz Nativa & Voz de IA Local (STT & TTS)**: microfone no composer (`SpeechRecognition`), leitura em voz alta (`speechSynthesis`) e conector opcional para **TTS Neural Local** (**Piper** / **OpenAI Speech API**) com fallback automático para a voz nativa do navegador caso o servidor local esteja offline.
- **Criação de Imagem Local & Vídeo Local (`media-local.js`)**: conectores opcionais para **Automatic1111 / Forge** (`/sdapi/v1/txt2img`) e **ComfyUI** (`/prompt`, `/history`, `/view`) para imagens e vídeos (com template JSON `{{PROMPT}}`). Use `/imagem <prompt>` e `/video <prompt>` direto no composer ou via ferramentas seguras (`generate_local_image`, `generate_local_video`), com cards minimalistas e botão de download.
- **Agentes / Personas personalizáveis**: crie, edite e alterne entre agentes com nome, ícone, *system prompt* e temperatura próprios.
- **Modo Equipe / Multi-Agentes**: encadeie até **3 agentes em sequência** na mesma pergunta (ex.: *Arquiteto Dev → Revisor → Muse*), respeitando o botão **Parar** (`AbortController`) e identificando claramente cada agente na conversa.
- **Multimodalidade Nativa**: anexe imagens pelo botão de clipe, *drag & drop* ou `Ctrl+V` com mini-preview removível e compressão automática no cliente (`canvas`, máx. `1280px`).
- **Raciocínio Aprimorado**: blocos `<think>` e `reasoning_content` exibidos em accordion colapsável com rótulo **Raciocínio** e tempo decorrido.
- **Estúdio de Programação & Preview Seguro**: blocos de código com **Copiar**, **Baixar** e **Visualizar** (`html`/`svg`) em `<iframe sandbox="allow-scripts">` (sem `allow-same-origin`).
- **Ponte Local Opcional e Segura (`bridge/dih-bridge.mjs`)**: servidor Node.js puro em `127.0.0.1` (ou `--host` opcional para LAN) com token aleatório, leitura/listagem, **escrita atômica com diff visual**, criação de pastas, comandos em allowlist com aprovação explícita e sincronização local (`/sync`).
- **Provedores de IA Local**: **Ollama** (`http://localhost:11434`) e **OpenAI-Compatible / LM Studio** (`http://localhost:1234/v1`).
- **Memória de Longo Prazo & RAG Local**: persistência em **IndexedDB** (fallback `localStorage`), upload de `.txt`/`.md`/`.json` em chunks e busca TF-IDF local.
- **PWA instalável**: `manifest.json` + Service Worker (`sw.js`) com cache versionado (`dih-agents-v1.8.0`) e bypass explícito para `localhost`, `127.0.0.1` e endpoints `/sync`.

---

## Mídia & Voz Local (Opcional)

Em **Configurações → Mídia & Voz Local (Opcional)**:

- **Voz de IA Local (TTS Neural)**: ative **Preferir TTS Local** apontando para **Piper** (`http://127.0.0.1:5000`) ou **OpenAI Speech API / Kokoro** (`http://127.0.0.1:8880/v1/audio/speech`) e defina o modelo/voz (ex.: `pt_BR-faber-medium` ou `af_heart`). Se o servidor estiver offline, o app faz fallback automático para `window.speechSynthesis`.
- **Imagem Local**: selecione **Automatic1111 / Forge** (`http://127.0.0.1:7860`) ou **ComfyUI** (`http://127.0.0.1:8188`), ajuste largura, altura e *steps* e digite `/imagem <descrição>` no composer (ou deixe o agente acionar `generate_local_image`). As imagens aparecem em card estilo Muse com botão **Baixar PNG**.
- **Vídeo Local**: aponte para o **ComfyUI** (`http://127.0.0.1:8188`), cole o JSON do workflow de API usando `{{PROMPT}}` no campo de texto positivo e digite `/video <descrição>` no composer (ou via `generate_local_video`). Os vídeos são exibidos em `<video controls>` com botão **Baixar**.

---

## Voz Nativa (STT & TTS)

- **Entrada por Voz (STT)**: clique no ícone de microfone no composer para ditar (usa `SpeechRecognition` / `webkitSpeechRecognition` nativo do navegador com resultados parciais em tempo real). Ao iniciar o microfone, qualquer leitura TTS em andamento é interrompida automaticamente.
- **Leitura de Respostas (TTS)**: clique em **Ouvir / Parar** no rodapé de qualquer resposta do assistente. Blocos `<think>` são omitidos e blocos de código são anunciados como *"bloco de código omitido"* para uma leitura natural.
- **Configurações de Voz**: em **Configurações → Voz (STT & TTS)**, escolha o idioma do microfone (`pt-BR`, `en-US`, `es-ES`), a voz de leitura (`speechSynthesis.getVoices()`), a velocidade (`0.8x` a `1.5x`) e os toggles opcionais **Enviar automaticamente após ditar** e **Ler respostas automaticamente (Auto-TTS)**.

---

## Ponte Local Opcional & Sincronização (`bridge/dih-bridge.mjs`)

Para permitir que os agentes listem/leiam arquivos, criem pastas, proponham edições com **diff visual**, executem comandos seguros da allowlist (`git status`, `git log -n 5 --oneline`, `node --check <arquivo.js>`, `node -v`) e **sincronizem conversas/agentes/memórias/notas entre PC e celular sem nuvem externa**:

1. No terminal, inicie a ponte apontando para a pasta desejada (requer apenas Node.js, sem `npm install`):
   ```bash
   # Modo estritamente local (padrão 127.0.0.1 — mais seguro)
   node bridge/dih-bridge.mjs --root /caminho/do/projeto

   # Modo rede local (PC ↔ celular na mesma Wi-Fi confiável)
   node bridge/dih-bridge.mjs --host 0.0.0.0 --root /caminho/do/projeto
   ```
   *(Opcional: `--port 47821` e `--token <hex>`. Ao usar `--host` fora de loopback, a ponte exibe um aviso explícito de segurança no terminal.)*
2. Copie o **Token Bearer** aleatório exibido no terminal.
3. No **dih-agents-pwa**, abra **Configurações → Ponte Local (Opcional)**, ative **Ativar Ponte Local**, cole a URL (`http://127.0.0.1:47821` no PC ou `http://<IP-DO-PC>:47821` no celular) e o Token, clique em **Testar Ponte** e salve.
4. **Sincronização Segura (`/sync`)**: ative **Sincronizar automaticamente via Ponte** ou clique em **Sincronizar agora**. O estado consolidado é gravado atomicamente em `.dih-sync.json` (limite `5 MB`, bloqueado para edição direta via `bridge_write_file`). O merge é **idempotente** por `id`, `updatedAt` e **tombstones (`deletedAt`)**, removendo obrigatoriamente `apiKey`, `bridgeToken` e mídias pesadas (imagens base64 grandes e vídeos/Blobs).
5. **Proteções de escrita**: a ponte bloqueia qualquer escrita direta em `.git/`, `node_modules/`, `bridge/dih-bridge.mjs`, `.dih-sync.json` e extensões executáveis/sensíveis (`.exe`, `.bat`, `.cmd`, `.ps1`, `.dll`, `.so`, `.dylib`), limita arquivos de projeto a `200 KB` UTF-8 e grava de forma atômica (`.dih-tmp-*` + `renameSync`).
6. **Aprovação obrigatória**: `bridge_write_file` chama primeiro `/files/preview-write` e exibe um **diff visual** no chat com botão **Confirmar e gravar**; `bridge_mkdir` exige **Confirmar e criar pasta**; `bridge_run_command` exige **Confirmar e executar**. O token é sempre omitido ao exportar backups JSON.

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
