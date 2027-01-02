# dih-agents-pwa

**dih-agents-pwa** é um Progressive Web App (PWA) minimalista em estilo **Muse** — moderno, dark mode elegante e responsivo *mobile-first* — projetado para conversar com modelos de **IA Local** usando **Ollama** ou servidores **compatíveis com OpenAI / LM Studio**.

Construído em **HTML, CSS e JavaScript puros** (zero build, zero dependências externas obrigatórias), 100% compatível com **GitHub Pages**, com funcionamento *offline-first* (`IndexedDB` / `localStorage`) e sincronização opcional via **Ponte Local (LAN)** ou **Nuvem (Supabase)**.

---

## Principais Recursos (v2.6.0)

- **Auth Gate & Armazenamento Híbrido (`storage-adapter.js`)**: tela de entrada por sessão de aba permitindo entrar com **Google, Microsoft, Apple/iCloud ou E-mail/Senha** (via Supabase) ou **Continuar no modo local** sem conta, com opção de sincronizar via **Ponte Local (LAN)** ou **Nuvem** e fila offline em IndexedDB.
- **Interface estilo Muse & Configurações em 5 Abas**: dark mode simétrico, sidebar com busca instantânea, conversas **Fixadas** e chips de pastas/tags, modal de Configurações em 5 abas (**IA & Geral**, **Voz**, **Mídia Local**, **Ponte & Sync**, **Dados & Backup**) com blocos recolhíveis *Opções avançadas*.
- **Aba Modelos & IA (Hugging Face + Local + Nuvem)**: catálogo integrado à API pública do Hugging Face com fallback offline, filtros por categoria/origem, estimativa de compatibilidade de hardware (`deviceMemory` + WebGPU/WebGL) e presets prontos Local (**Bionic `:1235`**, **LM Studio `:1234`**, **Ollama `:11434`**) e Nuvem BYOK (**Gemini**, **DeepSeek**, **OpenRouter**, **OpenAI**).
- **Modo Orquestrador, Modo Equipe & Timeout Flexível**: agente principal **M** com delegação automática (`delegate_to_agent`), encadeamento de até 3 agentes no Modo Equipe, raciocínio `<think>` colapsável, preview seguro de `html`/`svg` em `<iframe sandbox="allow-scripts">` e timeout configurável até `600s` (ou `0` = sem limite; padrão `300s`).
- **Estúdio de Imagem e Vídeo Local (`media-local.js`)**: conectores para **Automatic1111 / Forge** e **ComfyUI** (`/imagem`, `/video`) com **12 estilos de imagem**, **8 estilos de vídeo**, workflow padrão de vídeo integrado, seletores humanos de proporção (`1:1`, `16:9`, `9:16`, `4:3`, `3:2`), qualidade (`Rápido`/`Equilibrado`/`Alta`), **upscale `2x`/`4x`** (ComfyUI `ImageScaleBy` ou canvas progressivo), refinamento automático de prompt via LLM local, flags (`--estilo`, `--res`, `--size`, `--qualidade`, `--escala`) e persistência na **Galeria** (IndexedDB + bucket privado `dih-media` no Supabase Storage).
- **Anexos Locais & RAG sem limite rígido (`docs-local.js`, `memory.js`)**: anexe `.txt`, `.md`, `.pdf` (extração local via `DecompressionStream`) e arquivos grandes de áudio/vídeo (`.mp3`, `.wav`, `.m4a`, `.mp4`, `.webm`, `.mkv`) persistidos no **IndexedDB**, com chunking e busca lexical local.
- **Voz Nativa, TTS Neural & STT Local (Whisper)**: microfone no composer com suporte opcional a **Whisper local (`/v1/audio/transcriptions`)** + fallback `SpeechRecognition`, e leitura em voz alta via **Kokoro / Piper / OpenAI Speech API** com fallback `speechSynthesis`.
- **Radar & Launcher Windows (`radar/`)**: inicialização em 2 cliques (`radar/Iniciar Ecossistema.bat`) que sobe serviços locais, detecta modelos instalados (incluindo Bionic `:1235` e LM Studio `:1234`) e conecta o PWA automaticamente.
- **PWA instalável**: `manifest.json` + Service Worker (`sw.js`) com cache versionado (`dih-agents-v2.6.0`), atualização automática segura e bypass explícito para `localhost`, `127.0.0.1` e endpoints `/sync`.

---

## Mídia & Voz Local (Opcional)

Em **Configurações → Mídia Local** e na barra compacta do composer:

- **Voz de IA Local (TTS Neural)**: ative **Preferir TTS Local** apontando para **Kokoro / OpenAI Speech API** (`http://127.0.0.1:8880/v1/audio/speech`, ex.: voz `pf_dora`) ou **Piper** (`http://127.0.0.1:5000`). Se o servidor estiver offline, o app faz fallback automático para `window.speechSynthesis`.
- **Imagem Local (`/imagem`)**: selecione **Automatic1111 / Forge** (`http://127.0.0.1:7860`) ou **ComfyUI** (`http://127.0.0.1:8188`). Escolha estilo (12 presets), proporção (`1:1`, `16:9`, `9:16`, `4:3`, `3:2`), qualidade (`Rápido`, `Equilibrado`, `Alta`) e escala final (`Nativa ~1 MP`, `HD / Full HD 2x`, `4K 4x`), ou use flags direto no chat (ex.: `/imagem --estilo=anime --res=16:9 --qualidade=alta --escala=2x gato samurai`).
- **Vídeo Local (`/video`)**: aponte para o **ComfyUI** (`http://127.0.0.1:8188`). Funciona direto com o workflow padrão integrado (ou com um JSON de API customizado contendo `{{PROMPT}}`), 8 estilos de vídeo e player `<video controls>` com download e persistência na Galeria.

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
