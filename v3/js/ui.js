import { listModels } from './llm.js';
import { detectIntent, routeMessage } from './router.js';

const STORAGE_KEYS = {
  theme: 'meu_assistente_v3_theme',
  config: 'meu_assistente_v3_config',
};

const VALID_THEMES = new Set(['dark', 'light', 'adaptive']);

const SEND_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
`;

const STOP_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
`;

const elements = {
  shell: document.getElementById('app-shell'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  toggleSidebarBtn: document.getElementById('toggle-sidebar-btn'),
  newChatBtn: document.getElementById('new-chat-btn'),
  sidebarSettingsBtn: document.getElementById('sidebar-settings-btn'),
  topbarSettingsBtn: document.getElementById('topbar-settings-btn'),
  emptyState: document.getElementById('empty-state'),
  messages: document.getElementById('messages'),
  conversationArea: document.getElementById('conversation-area'),
  composerForm: document.getElementById('composer-form'),
  composerInput: document.getElementById('composer-input'),
  attachBtn: document.getElementById('attach-btn'),
  attachInput: document.getElementById('attach-input'),
  voiceBtn: document.getElementById('voice-btn'),
  sendBtn: document.getElementById('send-btn'),
  settingsModal: document.getElementById('settings-modal'),
  settingsForm: document.getElementById('settings-form'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  cancelSettingsBtn: document.getElementById('cancel-settings-btn'),
  cfgApiUrl: document.getElementById('cfg-api-url'),
  cfgApiKey: document.getElementById('cfg-api-key'),
  cfgModel: document.getElementById('cfg-model'),
  cfgMediaUrl: document.getElementById('cfg-media-url'),
  fetchModelsBtn: document.getElementById('fetch-models-btn'),
  modelsList: document.getElementById('models-list'),
  modelsStatus: document.getElementById('models-status'),
  themeOptions: Array.from(document.querySelectorAll('.theme-option')),
};

let pendingTheme = 'adaptive';
let conversationHistory = [];
let activeAbortController = null;

function loadTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme);
  return VALID_THEMES.has(saved) ? saved : 'adaptive';
}

function applyTheme(theme) {
  const next = VALID_THEMES.has(theme) ? theme : 'adaptive';
  document.documentElement.setAttribute('data-theme', next);
  pendingTheme = next;
  elements.themeOptions.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeValue === next);
  });
}

function saveTheme(theme) {
  const next = VALID_THEMES.has(theme) ? theme : 'adaptive';
  localStorage.setItem(STORAGE_KEYS.theme, next);
  applyTheme(next);
}

function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.config) || '{}');
  } catch {
    return {};
  }
}

function saveConfig(config) {
  localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
}

function toggleSidebar(forceCollapsed) {
  if (typeof forceCollapsed === 'boolean') {
    elements.shell.classList.toggle('sidebar-collapsed', forceCollapsed);
    return;
  }
  elements.shell.classList.toggle('sidebar-collapsed');
}

function setModelsStatus(text) {
  if (elements.modelsStatus) {
    elements.modelsStatus.textContent = text;
  }
}

async function refreshModels() {
  const baseUrl = elements.cfgApiUrl.value.trim();
  const apiKey = elements.cfgApiKey.value.trim();

  if (!baseUrl) {
    setModelsStatus('Informe a URL do motor/API primeiro.');
    return;
  }

  elements.fetchModelsBtn.disabled = true;
  setModelsStatus('Buscando modelos...');

  try {
    const models = await listModels({ baseUrl, apiKey });
    elements.modelsList.innerHTML = '';
    models.forEach((id) => {
      const option = document.createElement('option');
      option.value = id;
      elements.modelsList.appendChild(option);
    });

    if (models.length === 0) {
      setModelsStatus('Nenhum modelo encontrado.');
    } else if (models.length === 1) {
      setModelsStatus('1 modelo encontrado.');
    } else {
      setModelsStatus(`${models.length} modelos encontrados.`);
    }
  } catch (error) {
    setModelsStatus(`Falha ao buscar modelos (CORS ou conexão): ${error?.message || 'erro desconhecido'}`);
  } finally {
    elements.fetchModelsBtn.disabled = false;
  }
}

function openSettings() {
  const cfg = loadConfig();
  elements.cfgApiUrl.value = cfg.apiUrl || '';
  elements.cfgApiKey.value = cfg.apiKey || '';
  elements.cfgModel.value = cfg.model || '';
  if (elements.cfgMediaUrl) {
    elements.cfgMediaUrl.value = cfg.mediaUrl || '';
  }
  setModelsStatus('');
  applyTheme(loadTheme());
  elements.settingsModal.hidden = false;

  if (cfg.apiUrl?.trim()) {
    refreshModels();
  }
}

function closeSettings() {
  elements.settingsModal.hidden = true;
  applyTheme(loadTheme());
}

function setGeneratingState(isGenerating) {
  if (!elements.sendBtn) return;
  if (isGenerating) {
    elements.sendBtn.innerHTML = STOP_ICON_SVG;
    elements.sendBtn.title = 'Parar geração';
    elements.sendBtn.setAttribute('aria-label', 'Parar geração');
    elements.sendBtn.dataset.state = 'generating';
  } else {
    elements.sendBtn.innerHTML = SEND_ICON_SVG;
    elements.sendBtn.title = 'Enviar';
    elements.sendBtn.setAttribute('aria-label', 'Enviar');
    elements.sendBtn.dataset.state = 'idle';
  }
}

export function renderMessage(role, text) {
  if (elements.emptyState) {
    elements.emptyState.hidden = true;
  }

  const wrapper = document.createElement('div');
  wrapper.className = `message is-${role}`;

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.textContent = text;

  wrapper.appendChild(bubble);
  elements.messages.appendChild(wrapper);
  elements.conversationArea.scrollTop = elements.conversationArea.scrollHeight;
  return bubble;
}

function renderMediaInBubble(bubble, media) {
  bubble.textContent = '';
  const link = document.createElement('a');
  link.className = 'generated-image-link';
  link.href = media.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = 'Clique para abrir ou baixar a imagem';
  if (typeof media.url === 'string' && media.url.startsWith('data:image/')) {
    link.download = `imagem-${Date.now()}.png`;
  }

  const img = document.createElement('img');
  img.className = 'generated-image';
  img.src = media.url;
  img.alt = media.prompt || 'Imagem gerada';

  link.appendChild(img);
  bubble.appendChild(link);
}

function clearConversation() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
    setGeneratingState(false);
  }
  conversationHistory = [];
  elements.messages.innerHTML = '';
  if (elements.emptyState) {
    elements.emptyState.hidden = false;
  }
}

function autoResizeInput() {
  const input = elements.composerInput;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
}

async function handleSend() {
  if (activeAbortController) {
    activeAbortController.abort();
    return;
  }

  const text = elements.composerInput.value.trim();
  if (!text) return;

  renderMessage('user', text);
  elements.composerInput.value = '';
  autoResizeInput();

  const intent = detectIntent(text);
  const cfg = loadConfig();

  if (intent === 'chat' && (!cfg.apiUrl?.trim() || !cfg.model?.trim())) {
    renderMessage(
      'assistant',
      'Configure a URL do motor/API e o Nome do modelo clicando no ícone de engrenagem (Configurações) para iniciar o chat.'
    );
    return;
  }

  const placeholder = intent === 'image' ? 'Gerando imagem...' : intent === 'video' ? 'Processando vídeo...' : '...';
  const assistantBubble = renderMessage('assistant', placeholder);
  const controller = new AbortController();
  activeAbortController = controller;
  setGeneratingState(true);

  let streamedText = '';

  try {
    const result = await routeMessage({
      text,
      history: conversationHistory,
      config: cfg,
      signal: controller.signal,
      onToken: (_token, fullText) => {
        streamedText = fullText;
        assistantBubble.textContent = fullText;
        elements.conversationArea.scrollTop = elements.conversationArea.scrollHeight;
      },
    });

    if (result?.media?.type === 'image' && result.media.url) {
      renderMediaInBubble(assistantBubble, result.media);
    } else {
      const finalText = result?.text || streamedText || '(sem resposta)';
      assistantBubble.textContent = finalText;

      if (intent === 'chat') {
        conversationHistory.push(
          { role: 'user', content: text },
          { role: 'assistant', content: finalText }
        );
      }
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      assistantBubble.textContent = streamedText
        ? `${streamedText}\n\n[Geração interrompida]`
        : '[Geração interrompida]';
    } else {
      const msg = error?.message || 'falha de conexão.';
      const isNetworkOrCors = error?.name === 'TypeError' || /failed to fetch/i.test(msg);
      assistantBubble.textContent = intent === 'image' || intent === 'video'
        ? (isNetworkOrCors
            ? `Erro de conexão ou CORS ao gerar mídia (${msg}). Verifique se o servidor está ativo e com CORS habilitado.`
            : msg)
        : `Erro ao consultar o modelo: ${msg}`;
    }
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
    setGeneratingState(false);
    elements.conversationArea.scrollTop = elements.conversationArea.scrollHeight;
  }
}

function bindEvents() {
  if (window.matchMedia('(max-width: 768px)').matches) {
    toggleSidebar(true);
  }

  elements.toggleSidebarBtn.addEventListener('click', () => toggleSidebar());
  elements.sidebarBackdrop.addEventListener('click', () => toggleSidebar(true));
  elements.newChatBtn.addEventListener('click', clearConversation);

  elements.sidebarSettingsBtn.addEventListener('click', openSettings);
  elements.topbarSettingsBtn.addEventListener('click', openSettings);
  elements.closeSettingsBtn.addEventListener('click', closeSettings);
  elements.cancelSettingsBtn.addEventListener('click', closeSettings);
  elements.fetchModelsBtn.addEventListener('click', refreshModels);

  elements.settingsModal.addEventListener('click', (event) => {
    if (event.target === elements.settingsModal) {
      closeSettings();
    }
  });

  elements.themeOptions.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.themeValue);
    });
  });

  elements.settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveConfig({
      apiUrl: elements.cfgApiUrl.value.trim(),
      apiKey: elements.cfgApiKey.value.trim(),
      model: elements.cfgModel.value.trim(),
      mediaUrl: elements.cfgMediaUrl ? elements.cfgMediaUrl.value.trim() : '',
    });
    saveTheme(pendingTheme);
    elements.settingsModal.hidden = true;
  });

  elements.attachBtn.addEventListener('click', () => {
    elements.attachInput.click();
  });

  elements.voiceBtn.addEventListener('click', () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      renderMessage('assistant', 'Entrada por voz indisponível neste navegador.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'pt-BR';
    recognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        elements.composerInput.value = `${elements.composerInput.value} ${transcript}`.trim();
        autoResizeInput();
      }
    };
    recognition.start();
  });

  elements.composerInput.addEventListener('input', autoResizeInput);

  elements.composerInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!activeAbortController) {
        elements.composerForm.requestSubmit();
      }
    }
  });

  elements.composerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    handleSend();
  });
}

applyTheme(loadTheme());
bindEvents();
