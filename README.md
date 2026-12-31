# dih-agents-pwa

**dih-agents-pwa** é um Progressive Web App (PWA) minimalista em estilo **Muse** — moderno, dark mode elegante e responsivo *mobile-first* — projetado para conversar com modelos de **IA Local** usando **Ollama** ou servidores **compatíveis com OpenAI / LM Studio**.

Construído em **HTML, CSS e JavaScript puros** (zero build, zero dependências externas obrigatórias), 100% compatível com **GitHub Pages** e com armazenamento exclusivamente local (`localStorage`).

---

## Principais Recursos (v1.0.0)

- **Interface estilo Muse**: dark mode refinado, tipografia limpa, sidebar retrátil no mobile, header minimalista com status **Online/Offline** da IA local e composer fixo na base (`Enter` envia, `Shift+Enter` quebra linha).
- **Agentes / Personas personalizáveis**: crie, edite e alterne entre agentes com nome, ícone, *system prompt* e temperatura próprios.
- **Provedores de IA Local**:
  - **Ollama** (`http://localhost:11434` — `/api/tags` e `/api/chat`)
  - **OpenAI-Compatible / LM Studio** (`http://localhost:1234/v1` — `/models` e `/chat/completions`)
  - Botão para testar conexão, medir latência e listar modelos instalados automaticamente.
- **Streaming em tempo real**: leitura incremental via `ReadableStream` com botão de **Parar geração** (`AbortController`).
- **Markdown seguro (Anti-XSS)**: sanitização estrita de HTML antes da renderização, suporte a blocos de código com botão **Copiar**, listas, citações, títulos e links validados.
- **Resiliência**: tratamento claro de erros de rede, servidor offline, CORS, timeout e botão de **Tentar novamente** (*retry*).
- **Privacidade & Backup**: todas as conversas, agentes e configurações ficam apenas no `localStorage`, com opção de **Exportar / Importar backup em JSON**.
- **PWA instalável**: `manifest.json` + Service Worker (`sw.js`) com cache versionado (`dih-agents-v1.0.0`) que nunca interfere em chamadas para `localhost` ou APIs de IA.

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
