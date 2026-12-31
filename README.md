# dih-agents-pwa

**dih-agents-pwa** é um Progressive Web App (PWA) minimalista em estilo **Muse** — moderno, dark mode elegante e responsivo *mobile-first* — projetado para conversar com modelos de **IA Local** usando **Ollama** ou servidores **compatíveis com OpenAI / LM Studio**.

Construído em **HTML, CSS e JavaScript puros** (zero build, zero dependências externas obrigatórias), 100% compatível com **GitHub Pages** e com armazenamento exclusivamente local (`localStorage`).

---

## Principais Recursos (v1.1.0)

- **Interface estilo Muse**: dark mode refinado, tipografia limpa, sidebar retrátil no mobile, header minimalista com status **Online/Offline** da IA local e composer fixo na base (`Enter` envia, `Shift+Enter` quebra linha).
- **Agentes / Personas personalizáveis**: crie, edite e alterne entre agentes com nome, ícone, *system prompt* e temperatura próprios.
- **Provedores de IA Local**:
  - **Ollama** (`http://localhost:11434` — `/api/tags` e `/api/chat`)
  - **OpenAI-Compatible / LM Studio** (`http://localhost:1234/v1` — `/models` e `/chat/completions`)
  - Botão para testar conexão, medir latência e listar modelos instalados automaticamente.
- **Streaming em tempo real**: leitura incremental via `ReadableStream` com botão de **Parar geração** (`AbortController`).
- **Markdown seguro (Anti-XSS)**: sanitização estrita de HTML antes da renderização, suporte a blocos de código com botão **Copiar**, listas, citações, títulos e links validados.
- **Memória de Longo Prazo & RAG Local**: armazenamento persistente em **IndexedDB** (com fallback automático para `localStorage`), upload de documentos (`.txt`, `.md`, `.json`) divididos em chunks e busca leve por relevância (TF-IDF sem dependências externas) para injetar apenas os fatos e trechos mais pertinentes no contexto.
- **Ferramentas Seguras (Client-Side)**: execução controlada de blocos `<tool_call>{...}</tool_call>` compatível com qualquer modelo local (`save_memory` com confirmação opcional, `search_memory`, `get_datetime`, `calc` sem `eval` e `create_note` com exportação em `.md`).
- **Resiliência**: tratamento claro de erros de rede, servidor offline, CORS, timeout e botão de **Tentar novamente** (*retry*).
- **Privacidade & Backup**: todas as conversas, agentes, memórias, notas e configurações ficam exclusivamente no navegador, com opção de **Exportar / Importar backup em JSON**.
- **PWA instalável**: `manifest.json` + Service Worker (`sw.js`) com cache versionado (`dih-agents-v1.1.0`) que nunca interfere em chamadas para `localhost` ou APIs de IA.

---

## Memória de Longo Prazo, RAG Local e Ferramentas Seguras

- **Memória de Longo Prazo**: abra **Memória & Docs** na barra lateral para criar, editar, ativar/desativar ou apagar fatos e preferências. Apenas as memórias ativas mais relevantes para a pergunta atual são injetadas no prompt.
- **Base de Conhecimento Local (RAG)**: envie arquivos `.txt`, `.md` ou `.json` diretamente no navegador. Os textos são divididos em chunks localmente e consultados via pontuação leve por palavras-chave/TF-IDF, sem enviar arquivos para servidores externos.
- **Ferramentas Seguras**: modelos locais podem acionar ações estruturadas via `<tool_call>{"tool":"...","args":{...}}</tool_call>` — incluindo `save_memory`, `search_memory`, `get_datetime`, `calc` (avaliador matemático seguro sem `eval`) e `create_note` (notas rápidas baixáveis em `.md`). Cada chamada é exibida em um card minimalista no chat, com confirmação opcional antes de gravar novas memórias.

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
