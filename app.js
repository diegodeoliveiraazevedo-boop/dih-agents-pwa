(function () {
  'use strict';

  /* ========================================================================
     Constantes & Estado Padrão
     ======================================================================== */

  const STORAGE_KEYS = {
    settings: 'dih_agents_v1_settings',
    agents: 'dih_agents_v1_agents',
    conversations: 'dih_agents_v1_conversations',
    ui: 'dih_agents_v1_ui'
  };

  const DEFAULT_PROVIDERS = {
    ollama: {
      label: 'Ollama',
      defaultUrl: 'http://localhost:11434',
      hintHtml: 'Padrão Ollama: <code>http://localhost:11434</code> (requer <code>OLLAMA_ORIGINS</code>).'
    },
    openai: {
      label: 'LM Studio',
      defaultUrl: 'http://localhost:1234/v1',
      hintHtml: 'Padrão LM Studio / OpenAI-Compatible: <code>http://localhost:1234/v1</code> (ative <strong>Enable CORS</strong>).'
    }
  };

  const DEFAULT_SETTINGS = {
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    model: '',
    apiKey: '',
    timeoutSec: 60,
    contextLimit: 24,
    ragEnabled: true,
    toolsEnabled: true,
    confirmToolActions: true
  };

  const DEFAULT_AGENTS = [
    {
      id: 'agent-muse',
      name: 'Muse',
      icon: '✨',
      description: 'Assistente minimalista, claro e direto para o dia a dia.',
      systemPrompt: 'Você é o Muse, um assistente claro, elegante e objetivo. Responda em português do Brasil salvo se solicitado outro idioma. Use Markdown limpo e vá direto ao ponto.',
      temperature: 0.7
    },
    {
      id: 'agent-dev',
      name: 'Arquiteto Dev',
      icon: '💻',
      description: 'Engenharia de software, código limpo, segurança e performance.',
      systemPrompt: 'Você é um engenheiro de software sênior especializado em arquitetura limpa, segurança web e código idiomático. Forneça exemplos concisos, seguros e prontos para produção.',
      temperature: 0.3
    },
    {
      id: 'agent-local-ai',
      name: 'IA Local',
      icon: '🧠',
      description: 'Especialista em Ollama, LM Studio, quantização e prompts.',
      systemPrompt: 'Você é um especialista em execução local de LLMs (Ollama, LM Studio, llama.cpp, GGUF, VRAM, prompts). Dê recomendações práticas e precisas.',
      temperature: 0.5
    },
    {
      id: 'agent-editor',
      name: 'Revisor',
      icon: '✍️',
      description: 'Revisão técnica, clareza textual e estruturação de ideias.',
      systemPrompt: 'Você é um editor técnico exigente. Melhore clareza, fluidez e concisão preservando o sentido original. Destaque ajustes importantes de forma breve.',
      temperature: 0.6
    }
  ];

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    agents: [],
    conversations: [],
    activeAgentId: 'agent-muse',
    activeChatId: null,
    availableModels: [],
    connectionStatus: 'checking', // 'checking' | 'online' | 'offline'
    lastLatencyMs: null,
    isStreaming: false,
    abortController: null,
    lastFailedPrompt: null,
    searchQuery: '',
    sidebarCollapsedDesktop: false,
    activeMemoryTab: 'memories'
  };

  // Armazena blocos de código brutos para cópia segura (sem inline JS)
  const codeBlockRegistry = new Map();
  let codeBlockSeq = 0;

  /* ========================================================================
     Referências DOM
     ======================================================================== */

  const dom = {
    appShell: document.getElementById('appShell'),
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    newChatBtn: document.getElementById('newChatBtn'),
    headerNewChatBtn: document.getElementById('headerNewChatBtn'),
    addAgentBtn: document.getElementById('addAgentBtn'),
    agentList: document.getElementById('agentList'),
    chatList: document.getElementById('chatList'),
    chatCount: document.getElementById('chatCount'),
    chatSearchInput: document.getElementById('chatSearchInput'),
    openMemoryBtn: document.getElementById('openMemoryBtn'),
    sidebarMemoryCount: document.getElementById('sidebarMemoryCount'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    sidebarProviderChip: document.getElementById('sidebarProviderChip'),

    headerAgentBtn: document.getElementById('headerAgentBtn'),
    headerAgentIcon: document.getElementById('headerAgentIcon'),
    headerAgentName: document.getElementById('headerAgentName'),
    headerModelBtn: document.getElementById('headerModelBtn'),
    headerModelName: document.getElementById('headerModelName'),
    statusPill: document.getElementById('statusPill'),
    statusLabel: document.getElementById('statusLabel'),

    messagesViewport: document.getElementById('messagesViewport'),
    emptyState: document.getElementById('emptyState'),
    emptyAgentIcon: document.getElementById('emptyAgentIcon'),
    emptyAgentTitle: document.getElementById('emptyAgentTitle'),
    emptyAgentDesc: document.getElementById('emptyAgentDesc'),
    quickPrompts: document.getElementById('quickPrompts'),
    offlineHintCard: document.getElementById('offlineHintCard'),
    offlineRetryBtn: document.getElementById('offlineRetryBtn'),
    offlineSettingsBtn: document.getElementById('offlineSettingsBtn'),
    messagesList: document.getElementById('messagesList'),

    errorBanner: document.getElementById('errorBanner'),
    errorBannerTitle: document.getElementById('errorBannerTitle'),
    errorBannerDetail: document.getElementById('errorBannerDetail'),
    errorRetryBtn: document.getElementById('errorRetryBtn'),
    errorSettingsBtn: document.getElementById('errorSettingsBtn'),
    errorDismissBtn: document.getElementById('errorDismissBtn'),

    composerForm: document.getElementById('composerForm'),
    messageInput: document.getElementById('messageInput'),
    composerTempBadge: document.getElementById('composerTempBadge'),
    sendBtn: document.getElementById('sendBtn'),
    stopBtn: document.getElementById('stopBtn'),

    // Settings Modal
    settingsModal: document.getElementById('settingsModal'),
    providerOllamaBtn: document.getElementById('providerOllamaBtn'),
    providerOpenaiBtn: document.getElementById('providerOpenaiBtn'),
    baseUrlInput: document.getElementById('baseUrlInput'),
    providerUrlHint: document.getElementById('providerUrlHint'),
    testConnectionBtn: document.getElementById('testConnectionBtn'),
    connectionFeedback: document.getElementById('connectionFeedback'),
    modelSelect: document.getElementById('modelSelect'),
    modelInput: document.getElementById('modelInput'),
    timeoutInput: document.getElementById('timeoutInput'),
    contextLimitInput: document.getElementById('contextLimitInput'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    ragEnabledToggle: document.getElementById('ragEnabledToggle'),
    toolsEnabledToggle: document.getElementById('toolsEnabledToggle'),
    confirmToolsToggle: document.getElementById('confirmToolsToggle'),
    exportBackupBtn: document.getElementById('exportBackupBtn'),
    importBackupBtn: document.getElementById('importBackupBtn'),
    importFileInput: document.getElementById('importFileInput'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),

    // Agent Modal
    agentModal: document.getElementById('agentModal'),
    agentModalTitle: document.getElementById('agentModalTitle'),
    agentIdInput: document.getElementById('agentIdInput'),
    agentIconInput: document.getElementById('agentIconInput'),
    agentNameInput: document.getElementById('agentNameInput'),
    agentDescInput: document.getElementById('agentDescInput'),
    agentPromptInput: document.getElementById('agentPromptInput'),
    agentTempInput: document.getElementById('agentTempInput'),
    agentTempValue: document.getElementById('agentTempValue'),
    emojiPalette: document.getElementById('emojiPalette'),
    deleteAgentBtn: document.getElementById('deleteAgentBtn'),
    saveAgentBtn: document.getElementById('saveAgentBtn'),

    // Memory & Docs Modal
    memoryModal: document.getElementById('memoryModal'),
    memoryStorageSubtitle: document.getElementById('memoryStorageSubtitle'),
    tabBtnMemories: document.getElementById('tabBtnMemories'),
    tabBtnDocuments: document.getElementById('tabBtnDocuments'),
    tabBtnNotes: document.getElementById('tabBtnNotes'),
    tabPanelMemories: document.getElementById('tabPanelMemories'),
    tabPanelDocuments: document.getElementById('tabPanelDocuments'),
    tabPanelNotes: document.getElementById('tabPanelNotes'),
    memoryForm: document.getElementById('memoryForm'),
    memoryIdInput: document.getElementById('memoryIdInput'),
    memoryTitleInput: document.getElementById('memoryTitleInput'),
    memoryTagsInput: document.getElementById('memoryTagsInput'),
    memoryContentInput: document.getElementById('memoryContentInput'),
    memoryResetBtn: document.getElementById('memoryResetBtn'),
    memorySaveBtn: document.getElementById('memorySaveBtn'),
    memoryList: document.getElementById('memoryList'),
    uploadDocBtn: document.getElementById('uploadDocBtn'),
    docFileInput: document.getElementById('docFileInput'),
    docList: document.getElementById('docList'),
    noteList: document.getElementById('noteList'),

    toastContainer: document.getElementById('toastContainer')
  };

  /* ========================================================================
     Utilitários de Segurança, Sanitização e Markdown
     ======================================================================== */

  function generateId(prefix) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return prefix + '-' + crypto.randomUUID().slice(0, 12);
    }
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
        return parsed.href;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function normalizeBaseUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '';
      }
      return parsed.href.replace(/\/+$/, '');
    } catch (_) {
      return '';
    }
  }

  function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function stripUnsafeKeys(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(stripUnsafeKeys);
    const clean = Object.create(null);
    for (const key of Object.keys(obj)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      clean[key] = stripUnsafeKeys(obj[key]);
    }
    return Object.assign({}, clean);
  }

  /**
   * Renderizador Markdown 100% seguro contra XSS:
   * 1. Extrai blocos de código cercados (```lang ... ```) preservando texto bruto para cópia.
   * 2. Escapa TODO HTML restante antes de aplicar qualquer regra Markdown.
   * 3. Valida estritamente URLs de links (apenas http/https/mailto).
   */
  function renderSafeMarkdown(markdown) {
    const source = String(markdown || '').replace(/\u0000/g, '');
    if (!source) return '';

    // Limita o registro de blocos de código em memória durante streaming longo
    if (codeBlockRegistry.size > 200) {
      const excess = codeBlockRegistry.size - 100;
      let removed = 0;
      for (const key of codeBlockRegistry.keys()) {
        codeBlockRegistry.delete(key);
        if (++removed >= excess) break;
      }
    }

    const codePlaceholders = [];
    const inlineCodePlaceholders = [];

    // 1. Extrair blocos de código cercados (fechados ou ainda em streaming)
    const withCodeTokens = source.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)(?:```|$)/g, (_, lang, code) => {
      const cleanCode = code.replace(/\n$/, '');
      const blockId = 'cb-' + (++codeBlockSeq);
      codeBlockRegistry.set(blockId, cleanCode);
      const safeLang = escapeHtml((lang || 'texto').slice(0, 24));
      const safeCode = escapeHtml(cleanCode);
      const html =
        '<div class="code-block">' +
          '<div class="code-block-header">' +
            '<span class="code-lang">' + safeLang + '</span>' +
            '<button type="button" class="code-copy-btn" data-copy-code="' + blockId + '">' +
              '<span>Copiar</span>' +
            '</button>' +
          '</div>' +
          '<pre><code>' + safeCode + '</code></pre>' +
        '</div>';
      const token = '\u0000CB_' + codePlaceholders.length + '\u0000';
      codePlaceholders.push(html);
      return '\n' + token + '\n';
    });

    // 2. Escapar todo o HTML restante antes de transformar Markdown
    let escaped = escapeHtml(withCodeTokens);

    // 3. Extrair inline code (`...`) já escapado
    escaped = escaped.replace(/`([^`\n]+)`/g, (_, code) => {
      const token = '\u0000IC_' + inlineCodePlaceholders.length + '\u0000';
      inlineCodePlaceholders.push('<code>' + code + '</code>');
      return token;
    });

    // 4. Formatação inline segura
    function formatInline(text) {
      let out = text;
      // Links [texto](url) com validação rigorosa de protocolo
      out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, rawHref) => {
        const unescapedHref = rawHref.replace(/&amp;/g, '&');
        const safeHref = sanitizeUrl(unescapedHref);
        if (!safeHref) return label;
        return '<a href="' + escapeHtml(safeHref) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
      });
      // Negrito, itálico, tachado
      out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
      out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
      // Restaurar inline code
      out = out.replace(/\u0000IC_(\d+)\u0000/g, (_, idx) => inlineCodePlaceholders[Number(idx)] || '');
      return out;
    }

    // 5. Blocos estruturais linha a linha
    const lines = escaped.split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Placeholder de bloco de código
      const cbMatch = trimmed.match(/^\u0000CB_(\d+)\u0000$/);
      if (cbMatch) {
        blocks.push(codePlaceholders[Number(cbMatch[1])] || '');
        i++;
        continue;
      }

      // Linha horizontal
      if (/^([-*_])\1{2,}$/.test(trimmed)) {
        blocks.push('<hr>');
        i++;
        continue;
      }

      // Títulos (# a ####)
      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        blocks.push('<h' + level + '>' + formatInline(hMatch[2]) + '</h' + level + '>');
        i++;
        continue;
      }

      // Citação (> ...)
      if (trimmed.startsWith('&gt;')) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith('&gt;')) {
          quoteLines.push(formatInline(lines[i].trim().replace(/^&gt;\s?/, '')));
          i++;
        }
        blocks.push('<blockquote>' + quoteLines.join('<br>') + '</blockquote>');
        continue;
      }

      // Lista não ordenada (- ou *)
      if (/^[-*+]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          items.push('<li>' + formatInline(lines[i].trim().replace(/^[-*+]\s+/, '')) + '</li>');
          i++;
        }
        blocks.push('<ul>' + items.join('') + '</ul>');
        continue;
      }

      // Lista ordenada (1. ...)
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push('<li>' + formatInline(lines[i].trim().replace(/^\d+\.\s+/, '')) + '</li>');
          i++;
        }
        blocks.push('<ol>' + items.join('') + '</ol>');
        continue;
      }

      // Parágrafo comum
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\u0000CB_\d+\u0000$/.test(lines[i].trim()) &&
        !/^(#{1,4})\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('&gt;') &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !/^([-*_])\1{2,}$/.test(lines[i].trim())
      ) {
        paraLines.push(formatInline(lines[i]));
        i++;
      }
      blocks.push('<p>' + paraLines.join('<br>') + '</p>');
    }

    return blocks.join('');
  }

  function extractThinkingAndContent(rawText, explicitThinking) {
    let thinking = explicitThinking || '';
    let content = rawText || '';

    const thinkRegex = /<think>([\s\S]*?)(?:<\/think>|$)/i;
    const match = content.match(thinkRegex);
    if (match) {
      thinking = (thinking ? thinking + '\n' : '') + match[1].trim();
      content = content.replace(thinkRegex, '').trimStart();
    }

    return { thinking, content };
  }

  /* ========================================================================
     Persistência no localStorage
     ======================================================================== */

  function safeStorageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      showToast('Armazenamento local cheio. Exporte e limpe conversas antigas.');
      return false;
    }
  }

  function loadState() {
    const savedSettings = safeStorageGet(STORAGE_KEYS.settings, null);
    if (savedSettings && typeof savedSettings === 'object') {
      state.settings = {
        provider: savedSettings.provider === 'openai' ? 'openai' : 'ollama',
        baseUrl: normalizeBaseUrl(savedSettings.baseUrl) || DEFAULT_SETTINGS.baseUrl,
        model: typeof savedSettings.model === 'string' ? savedSettings.model.slice(0, 160) : '',
        apiKey: typeof savedSettings.apiKey === 'string' ? savedSettings.apiKey.slice(0, 512) : '',
        timeoutSec: clampNumber(savedSettings.timeoutSec, 10, 300, 60),
        contextLimit: clampNumber(savedSettings.contextLimit, 4, 60, 24),
        ragEnabled: savedSettings.ragEnabled !== false,
        toolsEnabled: savedSettings.toolsEnabled !== false,
        confirmToolActions: savedSettings.confirmToolActions !== false
      };
    }

    const savedAgents = safeStorageGet(STORAGE_KEYS.agents, null);
    if (Array.isArray(savedAgents) && savedAgents.length > 0) {
      state.agents = savedAgents.map(sanitizeAgent).filter(Boolean);
    }
    if (state.agents.length === 0) {
      state.agents = DEFAULT_AGENTS.map((a) => ({ ...a }));
    }

    const savedChats = safeStorageGet(STORAGE_KEYS.conversations, []);
    if (Array.isArray(savedChats)) {
      state.conversations = savedChats.map(sanitizeConversation).filter(Boolean);
    }

    const savedUi = safeStorageGet(STORAGE_KEYS.ui, {});
    if (savedUi && typeof savedUi === 'object') {
      if (state.agents.some((a) => a.id === savedUi.activeAgentId)) {
        state.activeAgentId = savedUi.activeAgentId;
      } else {
        state.activeAgentId = state.agents[0].id;
      }
      if (state.conversations.some((c) => c.id === savedUi.activeChatId)) {
        state.activeChatId = savedUi.activeChatId;
      }
      state.sidebarCollapsedDesktop = Boolean(savedUi.sidebarCollapsedDesktop);
    } else {
      state.activeAgentId = state.agents[0].id;
    }
  }

  function sanitizeAgent(item) {
    if (!item || typeof item !== 'object') return null;
    const name = String(item.name || '').trim().slice(0, 40);
    if (!name) return null;
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, 64) : generateId('agent'),
      name,
      icon: String(item.icon || '✨').trim().slice(0, 4) || '✨',
      description: String(item.description || '').trim().slice(0, 120),
      systemPrompt: String(item.systemPrompt || '').slice(0, 8000),
      temperature: clampNumber(item.temperature, 0, 2, 0.7)
    };
  }

  function sanitizeToolCalls(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((tc) => tc && typeof tc.tool === 'string')
      .slice(0, 12)
      .map((tc) => ({
        id: typeof tc.id === 'string' ? tc.id.slice(0, 64) : generateId('tc'),
        tool: tc.tool.slice(0, 40),
        args: tc.args && typeof tc.args === 'object' ? stripUnsafeKeys(tc.args) : {},
        status: ['done', 'pending', 'rejected', 'error'].includes(tc.status) ? tc.status : 'done',
        result: typeof tc.result === 'string' ? tc.result.slice(0, 4000) : '',
        noteId: typeof tc.noteId === 'string' ? tc.noteId.slice(0, 64) : ''
      }));
  }

  function sanitizeConversation(item) {
    if (!item || typeof item !== 'object') return null;
    const messages = Array.isArray(item.messages)
      ? item.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .map((m) => ({
            id: typeof m.id === 'string' ? m.id.slice(0, 64) : generateId('msg'),
            role: m.role,
            content: m.content,
            thinking: typeof m.thinking === 'string' ? m.thinking : '',
            toolCalls: sanitizeToolCalls(m.toolCalls),
            model: typeof m.model === 'string' ? m.model.slice(0, 120) : '',
            createdAt: Number.isFinite(Number(m.createdAt)) ? Number(m.createdAt) : Date.now()
          }))
      : [];
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, 64) : generateId('chat'),
      title: String(item.title || 'Nova conversa').trim().slice(0, 80) || 'Nova conversa',
      agentId: typeof item.agentId === 'string' ? item.agentId.slice(0, 64) : 'agent-muse',
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
      messages
    };
  }

  function saveSettings() {
    safeStorageSet(STORAGE_KEYS.settings, state.settings);
  }

  function saveAgents() {
    safeStorageSet(STORAGE_KEYS.agents, state.agents);
  }

  function saveConversations() {
    safeStorageSet(STORAGE_KEYS.conversations, state.conversations);
  }

  function saveUi() {
    safeStorageSet(STORAGE_KEYS.ui, {
      activeAgentId: state.activeAgentId,
      activeChatId: state.activeChatId,
      sidebarCollapsedDesktop: state.sidebarCollapsedDesktop
    });
  }

  /* ========================================================================
     Helpers de Estado Ativo
     ======================================================================== */

  function getActiveAgent() {
    return state.agents.find((a) => a.id === state.activeAgentId) || state.agents[0];
  }

  function getActiveChat() {
    return state.conversations.find((c) => c.id === state.activeChatId) || null;
  }

  function ensureActiveChat(firstMessageText) {
    let chat = getActiveChat();
    if (!chat) {
      const cleanTitle = String(firstMessageText || 'Nova conversa').replace(/\s+/g, ' ').trim().slice(0, 56);
      chat = {
        id: generateId('chat'),
        title: cleanTitle || 'Nova conversa',
        agentId: state.activeAgentId,
        updatedAt: Date.now(),
        messages: []
      };
      state.conversations.unshift(chat);
      state.activeChatId = chat.id;
      saveConversations();
      saveUi();
    }
    return chat;
  }

  /* ========================================================================
     Resiliência: Fetch com Timeout, AbortController e Diagnóstico de Erros
     ======================================================================== */

  function fetchWithTimeout(url, options, timeoutMs, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    return fetch(url, { ...options, signal: controller.signal })
      .then((res) => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        return res;
      })
      .catch((err) => {
        clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        if (timedOut) {
          const timeoutErr = new Error('Tempo limite excedido (' + Math.round(timeoutMs / 1000) + 's).');
          timeoutErr.code = 'TIMEOUT';
          throw timeoutErr;
        }
        throw err;
      });
  }

  function classifyError(err, settings) {
    if (err && err.code === 'TIMEOUT') {
      return {
        title: 'Tempo limite excedido (Timeout)',
        detail: 'O servidor local demorou mais de ' + settings.timeoutSec + 's para responder. Modelos maiores podem levar mais tempo no primeiro carregamento — tente aumentar o timeout nas Configurações.'
      };
    }

    if (err && err.httpStatus) {
      if (err.httpStatus === 404) {
        return {
          title: 'Modelo ou endpoint não encontrado (HTTP 404)',
          detail: 'Verifique se o modelo "' + (settings.model || 'não selecionado') + '" está instalado/carregado e se a URL (' + settings.baseUrl + ') corresponde ao provedor escolhido.'
        };
      }
      if (err.httpStatus === 401 || err.httpStatus === 403) {
        return {
          title: 'Acesso negado pelo servidor (HTTP ' + err.httpStatus + ')',
          detail: 'O servidor exigiu autenticação ou bloqueou a origem. Verifique a API Key local e as regras de CORS.'
        };
      }
      return {
        title: 'Erro do servidor local (HTTP ' + err.httpStatus + ')',
        detail: err.message || 'O servidor retornou um erro inesperado.'
      };
    }

    const isHttpsPage = window.location.protocol === 'https:';
    const isHttpTarget = settings.baseUrl.startsWith('http://');
    const isLocalhost = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(settings.baseUrl);

    if (isHttpsPage && isHttpTarget && !isLocalhost) {
      return {
        title: 'Bloqueio de conteúdo misto (HTTPS → HTTP)',
        detail: 'Navegadores bloqueiam requisições de HTTPS para IPs HTTP fora de localhost. Use http://localhost ou um túnel HTTPS.'
      };
    }

    const corsHint = settings.provider === 'ollama'
      ? 'No Ollama, inicie com OLLAMA_ORIGINS="' + window.location.origin + '" ou OLLAMA_ORIGINS="*".'
      : 'No LM Studio, ative "Enable CORS" na aba Local Server.';

    return {
      title: 'Servidor local offline ou bloqueado por CORS',
      detail: 'Não foi possível conectar a ' + settings.baseUrl + '. Verifique se o serviço está rodando e se o CORS está liberado. ' + corsHint
    };
  }

  /* ========================================================================
     Clientes de IA Local (Ollama & OpenAI-Compatible / LM Studio)
     ======================================================================== */

  function buildAuthHeaders(settings, includeJson) {
    const headers = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    if (settings.apiKey) {
      headers['Authorization'] = 'Bearer ' + settings.apiKey;
    }
    return headers;
  }

  async function testConnectionAndListModels(customSettings) {
    const cfg = customSettings || state.settings;
    const baseUrl = normalizeBaseUrl(cfg.baseUrl);
    if (!baseUrl) {
      setConnectionStatus('offline');
      return { ok: false, error: { title: 'URL inválida', detail: 'Informe uma URL válida começando com http:// ou https://.' }, models: [] };
    }

    setConnectionStatus('checking');
    const startedAt = performance.now();
    const endpoint = cfg.provider === 'ollama' ? baseUrl + '/api/tags' : baseUrl + '/models';

    try {
      const res = await fetchWithTimeout(
        endpoint,
        { method: 'GET', headers: buildAuthHeaders(cfg, false) },
        Math.min(cfg.timeoutSec * 1000, 15000)
      );

      if (!res.ok) {
        const httpErr = new Error('Status ' + res.status);
        httpErr.httpStatus = res.status;
        throw httpErr;
      }

      const data = await res.json();
      const latencyMs = Math.round(performance.now() - startedAt);
      let models = [];

      if (cfg.provider === 'ollama' && Array.isArray(data.models)) {
        models = data.models
          .map((m) => (m && typeof m.name === 'string' ? m.name : ''))
          .filter(Boolean);
      } else if (Array.isArray(data.data)) {
        models = data.data
          .map((m) => (m && typeof m.id === 'string' ? m.id : ''))
          .filter(Boolean);
      }

      state.availableModels = models;
      state.lastLatencyMs = latencyMs;

      if (!state.settings.model && models.length > 0 && !customSettings) {
        state.settings.model = models[0];
        saveSettings();
      }

      setConnectionStatus('online', latencyMs);
      renderHeader();
      return { ok: true, models, latencyMs };
    } catch (err) {
      setConnectionStatus('offline');
      return { ok: false, error: classifyError(err, { ...cfg, baseUrl }), models: [] };
    }
  }

  /* ========================================================================
     Ferramentas Seguras Client-Side (sem eval, sem acesso arbitrário)
     ======================================================================== */

  /**
   * Avaliador matemático seguro (parser recursivo puro, sem eval/Function).
   * Suporta números decimais, parênteses e operadores: + - * / % ^
   */
  function safeEvalMath(rawExpr) {
    const expr = String(rawExpr || '').trim();
    if (!expr || expr.length > 160) {
      throw new Error('Expressão vazia ou muito longa.');
    }
    if (!/^[0-9+\-*/%^().\s]+$/.test(expr)) {
      throw new Error('Apenas números, parênteses e operadores + - * / % ^ são permitidos.');
    }

    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        let dotCount = 0;
        while (i < expr.length && /[0-9.]/.test(expr[i])) {
          if (expr[i] === '.') dotCount++;
          numStr += expr[i++];
        }
        if (dotCount > 1 || numStr === '.') throw new Error('Número inválido: ' + numStr);
        tokens.push({ type: 'num', value: parseFloat(numStr) });
        continue;
      }
      tokens.push({ type: 'op', value: ch });
      i++;
    }

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpression() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parsePower();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
        const op = consume().value;
        const right = parsePower();
        if (op === '*') left *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Divisão por zero.');
          left /= right;
        } else {
          if (right === 0) throw new Error('Módulo por zero.');
          left %= right;
        }
      }
      return left;
    }

    function parsePower() {
      let base = parseUnary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parsePower();
        if (Math.abs(exp) > 1000) throw new Error('Expoente fora do limite seguro.');
        base = Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error('Expressão incompleta.');
      if (tok.type === 'num') {
        consume();
        return tok.value;
      }
      if (tok.type === 'op' && tok.value === '(') {
        consume();
        const val = parseExpression();
        if (!peek() || peek().value !== ')') throw new Error('Parêntese não fechado.');
        consume();
        return val;
      }
      throw new Error('Token inesperado: ' + tok.value);
    }

    const result = parseExpression();
    if (pos < tokens.length) throw new Error('Sintaxe matemática inválida.');
    if (!Number.isFinite(result)) throw new Error('Resultado numérico inválido.');
    return Math.round(result * 1e10) / 1e10;
  }

  function downloadNoteMarkdown(note) {
    if (!note) return;
    const safeSlug = String(note.title || 'nota')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'nota';
    const md = '# ' + note.title + '\n\n' + note.content + '\n';
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeSlug + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Nota baixada em .md.');
  }

  function buildToolsSystemInstruction() {
    return [
      '[FERRAMENTAS LOCAIS DISPONÍVEIS]',
      'Quando precisar executar uma ação local, emita um bloco estruturado exatamente assim:',
      '<tool_call>{"tool":"nome_da_ferramenta","args":{...}}</tool_call>',
      'Ferramentas permitidas:',
      '- save_memory: {"title":"chave curta","content":"fato ou preferência","tags":["tag1"]}',
      '- search_memory: {"query":"termos de busca na memória e documentos locais"}',
      '- get_datetime: {} (retorna data e hora local formatada)',
      '- calc: {"expression":"(12.5 * 4) + 10"} (apenas números e + - * / % ^)',
      '- create_note: {"title":"título da nota","content":"conteúdo em markdown"}',
      'Use ferramentas apenas quando realmente ajudar o usuário.'
    ].join('\n');
  }

  function parseToolCalls(text) {
    const found = [];
    const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
    let match;
    while ((match = regex.exec(String(text || ''))) !== null) {
      try {
        const parsed = stripUnsafeKeys(JSON.parse(match[1]));
        const toolName = parsed && typeof parsed.tool === 'string' ? parsed.tool.trim() : '';
        if (toolName) {
          found.push({
            id: generateId('tc'),
            tool: toolName.slice(0, 40),
            args: parsed.args && typeof parsed.args === 'object' ? parsed.args : {},
            status: 'done',
            result: '',
            noteId: ''
          });
        }
      } catch (_) {
        // Ignora blocos malformados com segurança
      }
      if (found.length >= 4) break;
    }
    return found;
  }

  function stripToolCallTags(text) {
    return String(text || '').replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '').trim();
  }

  const SAFE_TOOLS = {
    async save_memory(args, options) {
      const title = String(args.title || args.key || '').trim().slice(0, 80);
      const content = String(args.content || args.value || '').trim().slice(0, 4000);
      const tags = Array.isArray(args.tags) ? args.tags : (typeof args.tags === 'string' ? args.tags.split(',') : []);
      if (!title && !content) {
        return { status: 'error', result: 'Informe "title" ou "content" para salvar na memória.' };
      }
      if (options && options.requireConfirm) {
        return {
          status: 'pending',
          result: 'Aguardando confirmação do usuário para salvar na memória local.'
        };
      }
      if (!window.DihMemory) {
        return { status: 'error', result: 'Módulo de memória indisponível.' };
      }
      const saved = await window.DihMemory.saveMemory({ title: title || content.slice(0, 48), content: content || title, tags, active: true });
      updateMemoryBadge();
      return {
        status: 'done',
        result: 'Memória salva: "' + saved.title + '" (' + (saved.tags.length ? saved.tags.join(', ') : 'sem tags') + ').'
      };
    },

    async search_memory(args) {
      const query = String(args.query || '').trim();
      if (!window.DihMemory) {
        return { status: 'error', result: 'Módulo de memória indisponível.' };
      }
      const res = window.DihMemory.searchRelevantContext(query, { maxMemories: 5, maxChunks: 4 });
      if (res.memories.length === 0 && res.chunks.length === 0) {
        return { status: 'done', result: 'Nenhum fato ou trecho de documento encontrado para "' + query + '".' };
      }
      const lines = [];
      if (res.memories.length > 0) {
        lines.push('Memórias encontradas:');
        res.memories.forEach((m) => lines.push('- ' + m.title + ': ' + m.content));
      }
      if (res.chunks.length > 0) {
        lines.push('Trechos de documentos:');
        res.chunks.forEach((ch) => lines.push('- [' + ch.docName + ' #' + (ch.chunkIndex + 1) + '] ' + ch.text.slice(0, 280)));
      }
      return { status: 'done', result: lines.join('\n') };
    },

    async get_datetime() {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'full',
        timeStyle: 'medium'
      }).format(now);
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
      return { status: 'done', result: formatted + ' (' + tz + ')' };
    },

    async calc(args) {
      const expr = String(args.expression || args.expr || '').trim();
      try {
        const value = safeEvalMath(expr);
        return { status: 'done', result: expr + ' = ' + value };
      } catch (err) {
        return { status: 'error', result: 'Erro no cálculo: ' + err.message };
      }
    },

    async create_note(args) {
      const title = String(args.title || 'Nota rápida').trim().slice(0, 100);
      const content = String(args.content || '').trim().slice(0, 16000);
      if (!content) {
        return { status: 'error', result: 'Informe "content" para criar a nota.' };
      }
      if (!window.DihMemory) {
        return { status: 'error', result: 'Módulo de notas indisponível.' };
      }
      const saved = await window.DihMemory.saveNote({ title, content });
      updateMemoryBadge();
      return {
        status: 'done',
        noteId: saved.id,
        result: 'Nota salva localmente: "' + saved.title + '".'
      };
    }
  };

  async function executeToolCall(tc) {
    const handler = SAFE_TOOLS[tc.tool];
    if (!handler) {
      tc.status = 'error';
      tc.result = 'Ferramenta desconhecida ou não permitida: ' + tc.tool;
      return tc;
    }
    try {
      const out = await handler(tc.args || {}, {
        requireConfirm: tc.tool === 'save_memory' && state.settings.confirmToolActions
      });
      tc.status = out.status || 'done';
      tc.result = out.result || '';
      if (out.noteId) tc.noteId = out.noteId;
    } catch (err) {
      tc.status = 'error';
      tc.result = 'Falha ao executar ' + tc.tool + ': ' + (err && err.message ? err.message : 'erro interno');
    }
    return tc;
  }

  async function streamLocalAI({ messages, agent, signal, onToken, extraMessages }) {
    const cfg = state.settings;
    const baseUrl = normalizeBaseUrl(cfg.baseUrl);
    if (!baseUrl) {
      throw Object.assign(new Error('URL do servidor local inválida.'), { code: 'INVALID_URL' });
    }
    if (!cfg.model) {
      throw Object.assign(new Error('Nenhum modelo selecionado. Abra as Configurações para escolher um modelo.'), { httpStatus: 404 });
    }

    const systemParts = [];
    if (agent.systemPrompt && agent.systemPrompt.trim()) {
      systemParts.push(agent.systemPrompt.trim());
    }

    // Injeta apenas memórias ativas e chunks RAG mais relevantes
    if (cfg.ragEnabled && window.DihMemory) {
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      const ragBlock = window.DihMemory.buildContextPrompt(lastUserMsg ? lastUserMsg.content : '', {
        maxMemories: 5,
        maxChunks: 4
      });
      if (ragBlock) systemParts.push(ragBlock);
    }

    if (cfg.toolsEnabled) {
      systemParts.push(buildToolsSystemInstruction());
    }

    const apiMessages = [];
    if (systemParts.length > 0) {
      apiMessages.push({ role: 'system', content: systemParts.join('\n\n') });
    }
    const recent = messages.slice(-cfg.contextLimit);
    for (const msg of recent) {
      apiMessages.push({ role: msg.role, content: msg.content });
    }
    if (Array.isArray(extraMessages)) {
      for (const em of extraMessages) {
        apiMessages.push(em);
      }
    }

    const isOllama = cfg.provider === 'ollama';
    const endpoint = isOllama ? baseUrl + '/api/chat' : baseUrl + '/chat/completions';
    const payload = isOllama
      ? {
          model: cfg.model,
          messages: apiMessages,
          stream: true,
          options: { temperature: agent.temperature }
        }
      : {
          model: cfg.model,
          messages: apiMessages,
          temperature: agent.temperature,
          stream: true
        };

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: buildAuthHeaders(cfg, true),
        body: JSON.stringify(payload)
      },
      cfg.timeoutSec * 1000,
      signal
    );

    if (!res.ok) {
      let serverMsg = '';
      try {
        const errJson = await res.json();
        serverMsg = (errJson && (errJson.error?.message || errJson.error || errJson.message)) || '';
      } catch (_) {
        // Ignora erro ao ler corpo
      }
      const httpErr = new Error(serverMsg || 'HTTP ' + res.status);
      httpErr.httpStatus = res.status;
      throw httpErr;
    }

    // Fallback caso o servidor não retorne ReadableStream
    if (!res.body || typeof res.body.getReader !== 'function') {
      const json = await res.json();
      const text = isOllama
        ? (json.message && json.message.content) || ''
        : (json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '';
      onToken(text, '');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;

          if (isOllama) {
            try {
              const chunk = JSON.parse(line);
              if (chunk.error) {
                throw new Error(chunk.error);
              }
              const deltaContent = (chunk.message && chunk.message.content) || '';
              const deltaThinking = (chunk.message && chunk.message.thinking) || '';
              if (deltaContent || deltaThinking) {
                onToken(deltaContent, deltaThinking);
              }
            } catch (parseErr) {
              if (parseErr instanceof SyntaxError) continue;
              throw parseErr;
            }
          } else {
            if (!line.startsWith('data:')) continue;
            const dataStr = line.slice(5).trim();
            if (!dataStr || dataStr === '[DONE]') continue;
            try {
              const chunk = JSON.parse(dataStr);
              const delta = chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
              if (!delta) continue;
              const deltaContent = delta.content || '';
              const deltaThinking = delta.reasoning_content || delta.reasoning || '';
              if (deltaContent || deltaThinking) {
                onToken(deltaContent, deltaThinking);
              }
            } catch (_) {
              // Ignora fragmentos SSE incompletos
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /* ========================================================================
     Fluxo de Envio, Streaming, Ferramentas e Retry
     ======================================================================== */

  async function sendMessage(textOverride, isRetry) {
    if (state.isStreaming) return;

    const rawText = typeof textOverride === 'string' ? textOverride : dom.messageInput.value;
    const content = rawText.trim();
    if (!content) return;

    hideErrorBanner();

    if (!state.settings.model) {
      showErrorBanner(
        'Nenhum modelo selecionado',
        'Abra as Configurações, teste a conexão com o Ollama ou LM Studio e selecione um modelo antes de enviar.'
      );
      return;
    }

    const agent = getActiveAgent();
    const chat = ensureActiveChat(content);

    // Evita duplicar a mensagem do usuário em caso de retry
    if (!isRetry) {
      chat.messages.push({
        id: generateId('msg'),
        role: 'user',
        content,
        thinking: '',
        toolCalls: [],
        model: '',
        createdAt: Date.now()
      });
      if (chat.messages.length === 1) {
        chat.title = content.replace(/\s+/g, ' ').slice(0, 56);
      }
      dom.messageInput.value = '';
      autoResizeTextarea();
      updateSendButtonState();
    }

    const assistantMsg = {
      id: generateId('msg'),
      role: 'assistant',
      content: '',
      thinking: '',
      toolCalls: [],
      model: state.settings.model,
      createdAt: Date.now()
    };

    chat.messages.push(assistantMsg);
    chat.updatedAt = Date.now();
    saveConversations();

    state.isStreaming = true;
    state.abortController = new AbortController();
    state.lastFailedPrompt = null;
    updateStreamingUI(true);
    renderChatList();
    renderMessages();
    scrollToBottom(true);

    const msgEl = dom.messagesList.querySelector('[data-msg-id="' + assistantMsg.id + '"] .md-content');
    let rafPending = false;

    const scheduleStreamRender = () => {
      if (rafPending || !msgEl) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const nearBottom = isNearBottom();
        renderAssistantMessageBody(msgEl, assistantMsg, true);
        if (nearBottom) scrollToBottom(false);
      });
    };

    try {
      const historyForApi = chat.messages.slice(0, -1);
      await streamLocalAI({
        messages: historyForApi,
        agent,
        signal: state.abortController.signal,
        onToken: (deltaContent, deltaThinking) => {
          if (deltaContent) assistantMsg.content += deltaContent;
          if (deltaThinking) assistantMsg.thinking += deltaThinking;
          scheduleStreamRender();
        }
      });

      // Execução segura de blocos <tool_call>{...}</tool_call> quando habilitado
      if (state.settings.toolsEnabled) {
        const parsedCalls = parseToolCalls(assistantMsg.content);
        if (parsedCalls.length > 0) {
          const executedResults = [];
          let hasImmediateFeedback = false;

          for (const tc of parsedCalls) {
            await executeToolCall(tc);
            assistantMsg.toolCalls.push(tc);
            if (tc.status === 'done' || tc.status === 'error') {
              hasImmediateFeedback = true;
              executedResults.push('[' + tc.tool + '] ' + tc.result);
            }
          }

          // Remove blocos brutos <tool_call> do texto visível (exibidos como cards)
          const cleanProse = stripToolCallTags(assistantMsg.content);
          assistantMsg.content = cleanProse;

          // Se houve resultado imediato (ex.: calc, get_datetime, search_memory), solicita resposta final ao modelo
          if (hasImmediateFeedback && !state.abortController.signal.aborted) {
            const followUpPrefix = cleanProse ? cleanProse + '\n\n' : '';
            let followUpText = '';
            if (msgEl) renderAssistantMessageBody(msgEl, assistantMsg, true);

            await streamLocalAI({
              messages: historyForApi,
              agent,
              signal: state.abortController.signal,
              extraMessages: [
                { role: 'assistant', content: cleanProse || 'Executando ferramentas locais...' },
                {
                  role: 'user',
                  content: '[RESULTADO DAS FERRAMENTAS LOCAIS]\n' + executedResults.join('\n') +
                    '\n\nUse os resultados acima para responder de forma clara e direta ao usuário (não repita <tool_call>).'
                }
              ],
              onToken: (deltaContent, deltaThinking) => {
                if (deltaContent) {
                  followUpText += deltaContent;
                  assistantMsg.content = followUpPrefix + stripToolCallTags(followUpText);
                }
                if (deltaThinking) assistantMsg.thinking += deltaThinking;
                scheduleStreamRender();
              }
            });
          }
        }
      }

      setConnectionStatus('online', state.lastLatencyMs);
      if (!assistantMsg.content && !assistantMsg.thinking && assistantMsg.toolCalls.length === 0) {
        assistantMsg.content = '_O modelo retornou uma resposta vazia._';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (!assistantMsg.content && !assistantMsg.thinking && assistantMsg.toolCalls.length === 0) {
          chat.messages.pop();
        } else {
          assistantMsg.content += '\n\n_— geração interrompida —_';
        }
        showToast('Geração interrompida.');
      } else {
        if (!assistantMsg.content && !assistantMsg.thinking && assistantMsg.toolCalls.length === 0) {
          chat.messages.pop();
        }
        state.lastFailedPrompt = content;
        const info = classifyError(err, state.settings);
        if (!err.httpStatus) setConnectionStatus('offline');
        showErrorBanner(info.title, info.detail);
      }
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      saveConversations();
      updateStreamingUI(false);
      renderMessages();
      scrollToBottom(false);
    }
  }

  function stopStreaming() {
    if (state.abortController) {
      state.abortController.abort();
    }
  }

  function retryLastResponse() {
    if (state.isStreaming) return;
    const chat = getActiveChat();
    if (!chat || chat.messages.length === 0) {
      if (state.lastFailedPrompt) {
        sendMessage(state.lastFailedPrompt, false);
      }
      return;
    }

    // Se a última mensagem for do assistente, remove-a para regenerar
    if (chat.messages[chat.messages.length - 1].role === 'assistant') {
      chat.messages.pop();
    }
    const lastUser = chat.messages[chat.messages.length - 1];
    if (lastUser && lastUser.role === 'user') {
      sendMessage(lastUser.content, true);
    }
  }

  /* ========================================================================
     Renderização da Interface
     ======================================================================== */

  function setConnectionStatus(status, latencyMs) {
    state.connectionStatus = status;
    dom.statusPill.dataset.state = status;

    if (status === 'online') {
      dom.statusLabel.textContent = Number.isFinite(latencyMs) ? 'Online · ' + latencyMs + 'ms' : 'Online';
    } else if (status === 'offline') {
      dom.statusLabel.textContent = 'Offline';
    } else {
      dom.statusLabel.textContent = 'Verificando...';
    }

    dom.offlineHintCard.hidden = status !== 'offline';
  }

  function renderHeader() {
    const agent = getActiveAgent();
    dom.headerAgentIcon.textContent = agent.icon;
    dom.headerAgentName.textContent = agent.name;
    dom.headerModelName.textContent = state.settings.model || 'Selecionar modelo';
    dom.composerTempBadge.textContent = 'Temp ' + agent.temperature.toFixed(1);
    dom.sidebarProviderChip.textContent = DEFAULT_PROVIDERS[state.settings.provider].label;

    dom.emptyAgentIcon.textContent = agent.icon;
    dom.emptyAgentTitle.textContent = agent.name;
    dom.emptyAgentDesc.textContent = agent.description || 'Pronto para conversar com sua IA local.';
  }

  function renderAgentList() {
    dom.agentList.textContent = '';
    for (const agent of state.agents) {
      const item = document.createElement('div');
      item.className = 'agent-item' + (agent.id === state.activeAgentId ? ' active' : '');
      item.setAttribute('role', 'listitem');
      item.dataset.agentId = agent.id;

      const main = document.createElement('div');
      main.className = 'agent-item-main';

      const icon = document.createElement('span');
      icon.className = 'agent-item-icon';
      icon.textContent = agent.icon;

      const name = document.createElement('span');
      name.className = 'agent-item-name';
      name.textContent = agent.name;

      main.appendChild(icon);
      main.appendChild(name);

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'agent-edit-btn';
      editBtn.title = 'Editar agente';
      editBtn.setAttribute('aria-label', 'Editar agente ' + agent.name);
      editBtn.dataset.editAgent = agent.id;
      editBtn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>';

      item.appendChild(main);
      item.appendChild(editBtn);
      dom.agentList.appendChild(item);
    }
  }

  function renderChatList() {
    dom.chatList.textContent = '';
    const query = state.searchQuery.trim().toLowerCase();
    const sorted = [...state.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    const filtered = query
      ? sorted.filter((c) => c.title.toLowerCase().includes(query))
      : sorted;

    dom.chatCount.textContent = String(state.conversations.length);

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-list-empty';
      empty.textContent = query ? 'Nenhuma conversa encontrada.' : 'Nenhuma conversa ainda.';
      dom.chatList.appendChild(empty);
      return;
    }

    for (const chat of filtered) {
      const item = document.createElement('div');
      item.className = 'chat-item' + (chat.id === state.activeChatId ? ' active' : '');
      item.setAttribute('role', 'listitem');
      item.dataset.chatId = chat.id;

      const info = document.createElement('div');
      info.className = 'chat-item-info';

      const title = document.createElement('div');
      title.className = 'chat-item-title';
      title.textContent = chat.title;

      const agent = state.agents.find((a) => a.id === chat.agentId);
      const meta = document.createElement('div');
      meta.className = 'chat-item-meta';
      meta.textContent = (agent ? agent.icon + ' ' + agent.name : '✨ Muse') + ' · ' + chat.messages.length + ' msgs';

      info.appendChild(title);
      info.appendChild(meta);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'chat-delete-btn';
      delBtn.title = 'Excluir conversa';
      delBtn.setAttribute('aria-label', 'Excluir conversa ' + chat.title);
      delBtn.dataset.deleteChat = chat.id;
      delBtn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';

      item.appendChild(info);
      item.appendChild(delBtn);
      dom.chatList.appendChild(item);
    }
  }

  function renderToolCardsHtml(msg) {
    if (!Array.isArray(msg.toolCalls) || msg.toolCalls.length === 0) return '';
    const statusLabels = {
      done: 'Executado',
      pending: 'Confirmar',
      rejected: 'Recusado',
      error: 'Erro'
    };

    const cards = msg.toolCalls.map((tc) => {
      const safeTool = escapeHtml(tc.tool);
      const safeStatus = ['done', 'pending', 'rejected', 'error'].includes(tc.status) ? tc.status : 'done';
      const safeStatusText = statusLabels[safeStatus] || 'Executado';
      let paramsStr = '{}';
      try {
        paramsStr = JSON.stringify(tc.args || {});
      } catch (_) {
        paramsStr = '{}';
      }
      const safeParams = escapeHtml(paramsStr.slice(0, 320));
      const safeResult = tc.result ? '<div class="tool-card-result">' + escapeHtml(tc.result) + '</div>' : '';

      let actionsHtml = '';
      if (safeStatus === 'pending') {
        actionsHtml =
          '<div class="tool-card-actions">' +
            '<button type="button" class="btn-primary-sm" data-tool-confirm="' + escapeHtml(tc.id) + '" data-msg-ref="' + escapeHtml(msg.id) + '">Confirmar e salvar</button>' +
            '<button type="button" class="btn-ghost-sm" data-tool-reject="' + escapeHtml(tc.id) + '" data-msg-ref="' + escapeHtml(msg.id) + '">Recusar</button>' +
          '</div>';
      } else if (tc.noteId && safeStatus === 'done') {
        actionsHtml =
          '<div class="tool-card-actions">' +
            '<button type="button" class="btn-secondary-sm" data-download-note="' + escapeHtml(tc.noteId) + '">Baixar .md</button>' +
          '</div>';
      }

      return (
        '<div class="tool-card">' +
          '<div class="tool-card-header">' +
            '<span class="tool-card-name">⚙ ' + safeTool + '</span>' +
            '<span class="tool-status-badge ' + safeStatus + '">' + safeStatusText + '</span>' +
          '</div>' +
          '<div class="tool-card-body">' +
            '<div class="tool-card-params">' + safeParams + '</div>' +
            safeResult +
            actionsHtml +
          '</div>' +
        '</div>'
      );
    });

    return '<div class="tool-cards-list">' + cards.join('') + '</div>';
  }

  function renderAssistantMessageBody(container, msg, isStreamingThis) {
    const parsed = extractThinkingAndContent(msg.content, msg.thinking);
    let html = '';

    if (parsed.thinking) {
      html +=
        '<details class="thinking-block">' +
          '<summary>Raciocínio do modelo</summary>' +
          '<div class="thinking-block-content">' + escapeHtml(parsed.thinking) + '</div>' +
        '</details>';
    }

    html += renderToolCardsHtml(msg);
    html += renderSafeMarkdown(parsed.content);

    if (isStreamingThis) {
      html += '<span class="streaming-cursor" aria-hidden="true"></span>';
    }

    container.innerHTML = html;
  }

  function renderMessages() {
    const chat = getActiveChat();
    codeBlockRegistry.clear();
    codeBlockSeq = 0;
    dom.messagesList.textContent = '';

    if (!chat || chat.messages.length === 0) {
      dom.emptyState.hidden = false;
      return;
    }

    dom.emptyState.hidden = true;
    const agent = state.agents.find((a) => a.id === chat.agentId) || getActiveAgent();
    const lastIdx = chat.messages.length - 1;

    chat.messages.forEach((msg, idx) => {
      const article = document.createElement('article');
      article.className = 'message message-' + msg.role;
      article.dataset.msgId = msg.id;

      if (msg.role === 'user') {
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';
        bubble.textContent = msg.content;
        article.appendChild(bubble);
      } else {
        const header = document.createElement('div');
        header.className = 'message-assistant-header';

        const avatar = document.createElement('span');
        avatar.className = 'message-agent-avatar';
        avatar.textContent = agent.icon;

        const label = document.createElement('span');
        label.className = 'message-agent-label';
        label.textContent = agent.name;

        header.appendChild(avatar);
        header.appendChild(label);

        if (msg.model) {
          const modelTag = document.createElement('span');
          modelTag.className = 'message-model-tag';
          modelTag.textContent = msg.model;
          header.appendChild(modelTag);
        }

        const bubble = document.createElement('div');
        bubble.className = 'message-bubble md-content';
        const isStreamingThis = state.isStreaming && idx === lastIdx;
        renderAssistantMessageBody(bubble, msg, isStreamingThis);

        article.appendChild(header);
        article.appendChild(bubble);

        if (!isStreamingThis) {
          const footer = document.createElement('div');
          footer.className = 'message-footer';

          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'msg-action-btn';
          copyBtn.dataset.copyMessage = msg.id;
          copyBtn.textContent = 'Copiar';
          footer.appendChild(copyBtn);

          if (idx === lastIdx) {
            const regenBtn = document.createElement('button');
            regenBtn.type = 'button';
            regenBtn.className = 'msg-action-btn';
            regenBtn.dataset.retryLast = 'true';
            regenBtn.textContent = 'Regenerar';
            footer.appendChild(regenBtn);
          }

          article.appendChild(footer);
        }
      }

      dom.messagesList.appendChild(article);
    });
  }

  function updateStreamingUI(streaming) {
    dom.stopBtn.hidden = !streaming;
    dom.sendBtn.hidden = streaming;
    dom.messageInput.disabled = streaming;
    updateSendButtonState();
  }

  function updateSendButtonState() {
    dom.sendBtn.disabled = state.isStreaming || !dom.messageInput.value.trim();
  }

  function showErrorBanner(title, detail) {
    dom.errorBannerTitle.textContent = title;
    dom.errorBannerDetail.textContent = detail;
    dom.errorBanner.hidden = false;
  }

  function hideErrorBanner() {
    dom.errorBanner.hidden = true;
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  function isNearBottom() {
    const el = dom.messagesViewport;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 96;
  }

  function scrollToBottom(instant) {
    dom.messagesViewport.scrollTo({
      top: dom.messagesViewport.scrollHeight,
      behavior: instant ? 'auto' : 'smooth'
    });
  }

  function autoResizeTextarea() {
    const ta = dom.messageInput;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 180) + 'px';
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (__) {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  /* ========================================================================
     Modais (Configurações & Agentes) + Backup JSON
     ======================================================================== */

  let modalProviderDraft = 'ollama';

  function openModal(modalEl) {
    modalEl.hidden = false;
    closeMobileSidebar();
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
  }

  function syncProviderUI(provider, resetUrlIfDefault) {
    modalProviderDraft = provider === 'openai' ? 'openai' : 'ollama';
    dom.providerOllamaBtn.classList.toggle('active', modalProviderDraft === 'ollama');
    dom.providerOpenaiBtn.classList.toggle('active', modalProviderDraft === 'openai');
    dom.providerUrlHint.innerHTML = DEFAULT_PROVIDERS[modalProviderDraft].hintHtml;
    dom.baseUrlInput.placeholder = DEFAULT_PROVIDERS[modalProviderDraft].defaultUrl;

    if (resetUrlIfDefault) {
      const current = dom.baseUrlInput.value.trim();
      const otherDefault = modalProviderDraft === 'ollama'
        ? DEFAULT_PROVIDERS.openai.defaultUrl
        : DEFAULT_PROVIDERS.ollama.defaultUrl;
      if (!current || current === otherDefault) {
        dom.baseUrlInput.value = DEFAULT_PROVIDERS[modalProviderDraft].defaultUrl;
      }
    }
  }

  function populateModelSelect(models, currentModel) {
    dom.modelSelect.textContent = '';
    if (!models || models.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Nenhum modelo listado ainda';
      dom.modelSelect.appendChild(opt);
      return;
    }

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Escolha um modelo (' + models.length + ' encontrados)';
    dom.modelSelect.appendChild(placeholder);

    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      if (m === currentModel) opt.selected = true;
      dom.modelSelect.appendChild(opt);
    }
  }

  function openSettingsModal() {
    syncProviderUI(state.settings.provider, false);
    dom.baseUrlInput.value = state.settings.baseUrl;
    dom.modelInput.value = state.settings.model;
    dom.timeoutInput.value = String(state.settings.timeoutSec);
    dom.contextLimitInput.value = String(state.settings.contextLimit);
    dom.apiKeyInput.value = state.settings.apiKey;
    dom.ragEnabledToggle.checked = state.settings.ragEnabled;
    dom.toolsEnabledToggle.checked = state.settings.toolsEnabled;
    dom.confirmToolsToggle.checked = state.settings.confirmToolActions;
    dom.connectionFeedback.hidden = true;
    populateModelSelect(state.availableModels, state.settings.model);
    openModal(dom.settingsModal);
  }

  async function handleTestConnectionInModal() {
    const draft = {
      provider: modalProviderDraft,
      baseUrl: dom.baseUrlInput.value.trim(),
      apiKey: dom.apiKeyInput.value.trim(),
      timeoutSec: clampNumber(dom.timeoutInput.value, 10, 300, 60)
    };

    dom.testConnectionBtn.disabled = true;
    dom.testConnectionBtn.textContent = 'Testando...';
    dom.connectionFeedback.hidden = true;

    const result = await testConnectionAndListModels(draft);

    dom.testConnectionBtn.disabled = false;
    dom.testConnectionBtn.textContent = 'Testar e Listar';
    dom.connectionFeedback.hidden = false;

    if (result.ok) {
      dom.connectionFeedback.className = 'connection-feedback success';
      dom.connectionFeedback.textContent =
        'Conectado em ' + result.latencyMs + 'ms · ' + result.models.length + ' modelo(s) disponível(is).';
      populateModelSelect(result.models, dom.modelInput.value.trim() || result.models[0] || '');
      if (!dom.modelInput.value.trim() && result.models.length > 0) {
        dom.modelInput.value = result.models[0];
      }
    } else {
      dom.connectionFeedback.className = 'connection-feedback error';
      dom.connectionFeedback.textContent = result.error.title + ': ' + result.error.detail;
    }
  }

  function handleSaveSettings() {
    const normalizedUrl = normalizeBaseUrl(dom.baseUrlInput.value);
    if (!normalizedUrl) {
      dom.connectionFeedback.hidden = false;
      dom.connectionFeedback.className = 'connection-feedback error';
      dom.connectionFeedback.textContent = 'Informe uma URL válida começando com http:// ou https://.';
      return;
    }

    state.settings = {
      provider: modalProviderDraft,
      baseUrl: normalizedUrl,
      model: dom.modelInput.value.trim().slice(0, 160),
      apiKey: dom.apiKeyInput.value.trim().slice(0, 512),
      timeoutSec: clampNumber(dom.timeoutInput.value, 10, 300, 60),
      contextLimit: clampNumber(dom.contextLimitInput.value, 4, 60, 24),
      ragEnabled: dom.ragEnabledToggle.checked,
      toolsEnabled: dom.toolsEnabledToggle.checked,
      confirmToolActions: dom.confirmToolsToggle.checked
    };

    saveSettings();
    renderHeader();
    closeModal(dom.settingsModal);
    showToast('Configurações salvas.');
    testConnectionAndListModels();
  }

  function exportBackupJson() {
    // Omite apiKey por segurança ao exportar backup
    const safeSettings = { ...state.settings, apiKey: '' };
    const memData = window.DihMemory ? window.DihMemory.exportData() : { memories: [], documents: [], notes: [] };
    const payload = {
      app: 'dih-agents-pwa',
      version: '1.1.0',
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      agents: state.agents,
      conversations: state.conversations,
      memories: memData.memories,
      documents: memData.documents,
      notes: memData.notes
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = 'dih-agents-backup-' + dateStr + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado (sem chaves sensíveis).');
  }

  function handleImportBackupFile(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Arquivo muito grande (limite de 15MB).');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(String(reader.result || ''));
        const data = stripUnsafeKeys(raw);
        if (!data || typeof data !== 'object') throw new Error('JSON inválido');

        if (data.settings && typeof data.settings === 'object') {
          state.settings = {
            ...state.settings,
            provider: data.settings.provider === 'openai' ? 'openai' : 'ollama',
            baseUrl: normalizeBaseUrl(data.settings.baseUrl) || state.settings.baseUrl,
            model: typeof data.settings.model === 'string' ? data.settings.model.slice(0, 160) : state.settings.model,
            timeoutSec: clampNumber(data.settings.timeoutSec, 10, 300, state.settings.timeoutSec),
            contextLimit: clampNumber(data.settings.contextLimit, 4, 60, state.settings.contextLimit),
            ragEnabled: data.settings.ragEnabled !== false,
            toolsEnabled: data.settings.toolsEnabled !== false,
            confirmToolActions: data.settings.confirmToolActions !== false
          };
          saveSettings();
        }

        if (Array.isArray(data.agents) && data.agents.length > 0) {
          const validAgents = data.agents.map(sanitizeAgent).filter(Boolean);
          if (validAgents.length > 0) {
            state.agents = validAgents;
            if (!state.agents.some((a) => a.id === state.activeAgentId)) {
              state.activeAgentId = state.agents[0].id;
            }
            saveAgents();
          }
        }

        if (Array.isArray(data.conversations)) {
          state.conversations = data.conversations.map(sanitizeConversation).filter(Boolean);
          state.activeChatId = state.conversations[0] ? state.conversations[0].id : null;
          saveConversations();
        }

        if (window.DihMemory && (Array.isArray(data.memories) || Array.isArray(data.documents) || Array.isArray(data.notes))) {
          await window.DihMemory.importData({
            memories: data.memories,
            documents: data.documents,
            notes: data.notes
          });
          updateMemoryBadge();
        }

        saveUi();
        renderAll();
        closeModal(dom.settingsModal);
        showToast('Backup importado com sucesso.');
        testConnectionAndListModels();
      } catch (_) {
        showToast('Arquivo JSON inválido ou corrompido.');
      }
    };
    reader.readAsText(file);
  }

  /* ========================================================================
     Modal Memória & Docs (Memórias, Documentos RAG e Notas)
     ======================================================================== */

  function updateMemoryBadge() {
    if (!window.DihMemory || !dom.sidebarMemoryCount) return;
    const counts = window.DihMemory.getCounts();
    dom.sidebarMemoryCount.textContent = String(counts.activeMemories + counts.documents);
  }

  function switchMemoryTab(tabName) {
    state.activeMemoryTab = tabName;
    dom.tabBtnMemories.classList.toggle('active', tabName === 'memories');
    dom.tabBtnDocuments.classList.toggle('active', tabName === 'documents');
    dom.tabBtnNotes.classList.toggle('active', tabName === 'notes');
    dom.tabPanelMemories.hidden = tabName !== 'memories';
    dom.tabPanelDocuments.hidden = tabName !== 'documents';
    dom.tabPanelNotes.hidden = tabName !== 'notes';
  }

  function resetMemoryForm() {
    dom.memoryIdInput.value = '';
    dom.memoryTitleInput.value = '';
    dom.memoryTagsInput.value = '';
    dom.memoryContentInput.value = '';
    dom.memorySaveBtn.textContent = 'Salvar memória';
    dom.memoryResetBtn.hidden = true;
  }

  function renderMemoryList() {
    if (!window.DihMemory) return;
    const items = window.DihMemory.listMemories();
    dom.memoryList.textContent = '';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-list-empty';
      empty.textContent = 'Nenhuma memória salva ainda. Adicione fatos ou preferências acima.';
      dom.memoryList.appendChild(empty);
      return;
    }

    for (const mem of items) {
      const card = document.createElement('div');
      card.className = 'memory-card' + (mem.active ? '' : ' inactive');
      card.setAttribute('role', 'listitem');

      const top = document.createElement('div');
      top.className = 'memory-card-top';

      const title = document.createElement('div');
      title.className = 'memory-card-title';
      title.textContent = mem.title;

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn-ghost-sm';
      toggleBtn.dataset.toggleMemory = mem.id;
      toggleBtn.textContent = mem.active ? 'Ativa' : 'Inativa';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-secondary-sm';
      editBtn.dataset.editMemory = mem.id;
      editBtn.textContent = 'Editar';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger-sm';
      delBtn.dataset.deleteMemory = mem.id;
      delBtn.textContent = 'Apagar';

      actions.appendChild(toggleBtn);
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      top.appendChild(title);
      top.appendChild(actions);

      const content = document.createElement('div');
      content.className = 'memory-card-content';
      content.textContent = mem.content;

      const meta = document.createElement('div');
      meta.className = 'memory-card-meta';
      for (const tag of mem.tags) {
        const pill = document.createElement('span');
        pill.className = 'tag-pill';
        pill.textContent = '#' + tag;
        meta.appendChild(pill);
      }
      const dateSpan = document.createElement('span');
      dateSpan.textContent = new Date(mem.updatedAt).toLocaleDateString('pt-BR');
      meta.appendChild(dateSpan);

      card.appendChild(top);
      card.appendChild(content);
      card.appendChild(meta);
      dom.memoryList.appendChild(card);
    }
  }

  function renderDocList() {
    if (!window.DihMemory) return;
    const docs = window.DihMemory.listDocuments();
    dom.docList.textContent = '';

    if (docs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-list-empty';
      empty.textContent = 'Nenhum documento indexado. Envie arquivos .txt, .md ou .json.';
      dom.docList.appendChild(empty);
      return;
    }

    for (const doc of docs) {
      const card = document.createElement('div');
      card.className = 'doc-card';
      card.setAttribute('role', 'listitem');

      const top = document.createElement('div');
      top.className = 'doc-card-top';

      const title = document.createElement('div');
      title.className = 'doc-card-title';
      title.textContent = doc.name;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger-sm';
      delBtn.dataset.deleteDoc = doc.id;
      delBtn.textContent = 'Remover';

      top.appendChild(title);
      top.appendChild(delBtn);

      const meta = document.createElement('div');
      meta.className = 'doc-card-meta';
      const kb = Math.max(1, Math.round((doc.size || 0) / 1024));
      meta.textContent = doc.chunks.length + ' chunks · ' + kb + ' KB · ' + new Date(doc.updatedAt).toLocaleDateString('pt-BR');

      card.appendChild(top);
      card.appendChild(meta);
      dom.docList.appendChild(card);
    }
  }

  function renderNoteList() {
    if (!window.DihMemory) return;
    const notes = window.DihMemory.listNotes();
    dom.noteList.textContent = '';

    if (notes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-list-empty';
      empty.textContent = 'Nenhuma nota rápida criada ainda (ferramenta create_note).';
      dom.noteList.appendChild(empty);
      return;
    }

    for (const note of notes) {
      const card = document.createElement('div');
      card.className = 'note-card';
      card.setAttribute('role', 'listitem');

      const top = document.createElement('div');
      top.className = 'note-card-top';

      const title = document.createElement('div');
      title.className = 'note-card-title';
      title.textContent = note.title;

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn-secondary-sm';
      dlBtn.dataset.downloadNote = note.id;
      dlBtn.textContent = 'Baixar .md';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger-sm';
      delBtn.dataset.deleteNote = note.id;
      delBtn.textContent = 'Apagar';

      actions.appendChild(dlBtn);
      actions.appendChild(delBtn);
      top.appendChild(title);
      top.appendChild(actions);

      const content = document.createElement('div');
      content.className = 'note-card-content';
      content.textContent = note.content;

      card.appendChild(top);
      card.appendChild(content);
      dom.noteList.appendChild(card);
    }
  }

  function openMemoryModal() {
    if (window.DihMemory) {
      dom.memoryStorageSubtitle.textContent =
        'Armazenamento local privado (' + window.DihMemory.getStorageBackend() + ')';
    }
    resetMemoryForm();
    switchMemoryTab(state.activeMemoryTab || 'memories');
    renderMemoryList();
    renderDocList();
    renderNoteList();
    openModal(dom.memoryModal);
  }

  async function handleMemoryFormSubmit(e) {
    e.preventDefault();
    if (!window.DihMemory) return;
    const title = dom.memoryTitleInput.value.trim();
    const content = dom.memoryContentInput.value.trim();
    const tags = dom.memoryTagsInput.value.trim();
    if (!title || !content) return;

    const existingId = dom.memoryIdInput.value.trim();
    const existing = existingId ? window.DihMemory.listMemories().find((m) => m.id === existingId) : null;
    await window.DihMemory.saveMemory({
      id: existingId || undefined,
      title,
      content,
      tags,
      active: existing ? existing.active : true
    });

    resetMemoryForm();
    renderMemoryList();
    updateMemoryBadge();
    showToast(existingId ? 'Memória atualizada.' : 'Memória salva.');
  }

  async function handleDocUpload(fileList) {
    if (!window.DihMemory || !fileList || fileList.length === 0) return;
    let added = 0;

    for (const file of Array.from(fileList)) {
      if (file.size > 2 * 1024 * 1024) {
        showToast('Arquivo "' + file.name + '" excede o limite de 2MB.');
        continue;
      }
      try {
        const text = await file.text();
        await window.DihMemory.addDocument(file.name, text, file.type || 'text/plain');
        added++;
      } catch (err) {
        showToast('Falha ao indexar "' + file.name + '": ' + (err && err.message ? err.message : 'erro'));
      }
    }

    if (added > 0) {
      renderDocList();
      updateMemoryBadge();
      showToast(added + ' documento(s) indexado(s) localmente.');
    }
  }

  function openAgentModal(agentId) {
    const existing = agentId ? state.agents.find((a) => a.id === agentId) : null;
    if (existing) {
      dom.agentModalTitle.textContent = 'Editar Agente';
      dom.agentIdInput.value = existing.id;
      dom.agentIconInput.value = existing.icon;
      dom.agentNameInput.value = existing.name;
      dom.agentDescInput.value = existing.description;
      dom.agentPromptInput.value = existing.systemPrompt;
      dom.agentTempInput.value = String(existing.temperature);
      dom.agentTempValue.textContent = existing.temperature.toFixed(1);
      dom.deleteAgentBtn.hidden = state.agents.length <= 1;
    } else {
      dom.agentModalTitle.textContent = 'Novo Agente';
      dom.agentIdInput.value = '';
      dom.agentIconInput.value = '✨';
      dom.agentNameInput.value = '';
      dom.agentDescInput.value = '';
      dom.agentPromptInput.value = '';
      dom.agentTempInput.value = '0.7';
      dom.agentTempValue.textContent = '0.7';
      dom.deleteAgentBtn.hidden = true;
    }
    openModal(dom.agentModal);
    dom.agentNameInput.focus();
  }

  function handleSaveAgent() {
    const name = dom.agentNameInput.value.trim().slice(0, 40);
    if (!name) {
      showToast('Informe um nome para o agente.');
      dom.agentNameInput.focus();
      return;
    }

    const id = dom.agentIdInput.value.trim();
    const agentObj = {
      id: id || generateId('agent'),
      name,
      icon: dom.agentIconInput.value.trim().slice(0, 4) || '✨',
      description: dom.agentDescInput.value.trim().slice(0, 120),
      systemPrompt: dom.agentPromptInput.value.slice(0, 8000),
      temperature: clampNumber(dom.agentTempInput.value, 0, 2, 0.7)
    };

    const existingIdx = state.agents.findIndex((a) => a.id === agentObj.id);
    if (existingIdx >= 0) {
      state.agents[existingIdx] = agentObj;
    } else {
      state.agents.push(agentObj);
    }

    state.activeAgentId = agentObj.id;
    saveAgents();
    saveUi();
    renderAll();
    closeModal(dom.agentModal);
    showToast('Agente salvo.');
  }

  function handleDeleteAgent() {
    if (state.agents.length <= 1) return;
    const id = dom.agentIdInput.value.trim();
    state.agents = state.agents.filter((a) => a.id !== id);
    if (state.activeAgentId === id) {
      state.activeAgentId = state.agents[0].id;
    }
    saveAgents();
    saveUi();
    renderAll();
    closeModal(dom.agentModal);
    showToast('Agente excluído.');
  }

  /* ========================================================================
     Sidebar & Navegação
     ======================================================================== */

  function isDesktop() {
    return window.matchMedia('(min-width: 860px)').matches;
  }

  function toggleSidebar() {
    if (isDesktop()) {
      state.sidebarCollapsedDesktop = !state.sidebarCollapsedDesktop;
      dom.appShell.classList.toggle('sidebar-collapsed', state.sidebarCollapsedDesktop);
      saveUi();
    } else {
      const open = !dom.appShell.classList.contains('sidebar-open');
      dom.appShell.classList.toggle('sidebar-open', open);
      dom.sidebarToggleBtn.setAttribute('aria-expanded', String(open));
    }
  }

  function closeMobileSidebar() {
    dom.appShell.classList.remove('sidebar-open');
    dom.sidebarToggleBtn.setAttribute('aria-expanded', 'false');
  }

  function startNewChat() {
    if (state.isStreaming) stopStreaming();
    state.activeChatId = null;
    hideErrorBanner();
    saveUi();
    renderChatList();
    renderMessages();
    closeMobileSidebar();
    dom.messageInput.focus();
  }

  function renderAll() {
    dom.appShell.classList.toggle('sidebar-collapsed', isDesktop() && state.sidebarCollapsedDesktop);
    renderHeader();
    renderAgentList();
    renderChatList();
    renderMessages();
  }

  /* ========================================================================
     Eventos
     ======================================================================== */

  function bindEvents() {
    dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
    dom.sidebarCloseBtn.addEventListener('click', closeMobileSidebar);
    dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    dom.newChatBtn.addEventListener('click', startNewChat);
    dom.headerNewChatBtn.addEventListener('click', startNewChat);
    dom.addAgentBtn.addEventListener('click', () => openAgentModal(null));
    dom.headerAgentBtn.addEventListener('click', () => openAgentModal(state.activeAgentId));
    dom.headerModelBtn.addEventListener('click', openSettingsModal);
    dom.openSettingsBtn.addEventListener('click', openSettingsModal);
    dom.offlineSettingsBtn.addEventListener('click', openSettingsModal);
    dom.errorSettingsBtn.addEventListener('click', openSettingsModal);

    dom.statusPill.addEventListener('click', () => testConnectionAndListModels());
    dom.offlineRetryBtn.addEventListener('click', () => testConnectionAndListModels());
    dom.errorRetryBtn.addEventListener('click', retryLastResponse);
    dom.errorDismissBtn.addEventListener('click', hideErrorBanner);

    // Seleção e edição de agentes (delegação)
    dom.agentList.addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-agent]');
      if (editBtn) {
        e.stopPropagation();
        openAgentModal(editBtn.dataset.editAgent);
        return;
      }
      const item = e.target.closest('[data-agent-id]');
      if (!item) return;
      state.activeAgentId = item.dataset.agentId;
      saveUi();
      renderHeader();
      renderAgentList();
      closeMobileSidebar();
    });

    // Busca, seleção e exclusão de conversas
    dom.chatSearchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderChatList();
    });

    dom.chatList.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-chat]');
      if (delBtn) {
        e.stopPropagation();
        const id = delBtn.dataset.deleteChat;
        state.conversations = state.conversations.filter((c) => c.id !== id);
        if (state.activeChatId === id) {
          state.activeChatId = null;
        }
        saveConversations();
        saveUi();
        renderChatList();
        renderMessages();
        showToast('Conversa removida.');
        return;
      }

      const item = e.target.closest('[data-chat-id]');
      if (!item) return;
      if (state.isStreaming) stopStreaming();
      state.activeChatId = item.dataset.chatId;
      const chat = getActiveChat();
      if (chat && state.agents.some((a) => a.id === chat.agentId)) {
        state.activeAgentId = chat.agentId;
      }
      hideErrorBanner();
      saveUi();
      renderAll();
      closeMobileSidebar();
    });

    // Quick prompts no empty state
    dom.quickPrompts.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-prompt]');
      if (!chip) return;
      dom.messageInput.value = chip.dataset.prompt;
      autoResizeTextarea();
      updateSendButtonState();
      sendMessage();
    });

    // Ações dentro das mensagens (copiar código, copiar mensagem, regenerar)
    dom.messagesList.addEventListener('click', async (e) => {
      const copyCodeBtn = e.target.closest('[data-copy-code]');
      if (copyCodeBtn) {
        const code = codeBlockRegistry.get(copyCodeBtn.dataset.copyCode) || '';
        const ok = await copyToClipboard(code);
        if (ok) {
          const span = copyCodeBtn.querySelector('span');
          if (span) {
            span.textContent = 'Copiado!';
            setTimeout(() => { span.textContent = 'Copiar'; }, 1600);
          }
        }
        return;
      }

      const copyMsgBtn = e.target.closest('[data-copy-message]');
      if (copyMsgBtn) {
        const chat = getActiveChat();
        const msg = chat && chat.messages.find((m) => m.id === copyMsgBtn.dataset.copyMessage);
        if (msg && await copyToClipboard(msg.content)) {
          showToast('Resposta copiada.');
        }
        return;
      }

      if (e.target.closest('[data-retry-last]')) {
        retryLastResponse();
        return;
      }

      // Confirmação / recusa de ferramenta pendente (ex.: save_memory)
      const confirmBtn = e.target.closest('[data-tool-confirm]');
      if (confirmBtn) {
        const chat = getActiveChat();
        const msg = chat && chat.messages.find((m) => m.id === confirmBtn.dataset.msgRef);
        const tc = msg && Array.isArray(msg.toolCalls) && msg.toolCalls.find((t) => t.id === confirmBtn.dataset.toolConfirm);
        if (tc && tc.status === 'pending') {
          const handler = SAFE_TOOLS[tc.tool];
          if (handler) {
            const out = await handler(tc.args || {}, { requireConfirm: false });
            tc.status = out.status || 'done';
            tc.result = out.result || '';
            saveConversations();
            renderMessages();
            showToast('Ação confirmada e executada.');
          }
        }
        return;
      }

      const rejectBtn = e.target.closest('[data-tool-reject]');
      if (rejectBtn) {
        const chat = getActiveChat();
        const msg = chat && chat.messages.find((m) => m.id === rejectBtn.dataset.msgRef);
        const tc = msg && Array.isArray(msg.toolCalls) && msg.toolCalls.find((t) => t.id === rejectBtn.dataset.toolReject);
        if (tc && tc.status === 'pending') {
          tc.status = 'rejected';
          tc.result = 'Ação recusada pelo usuário.';
          saveConversations();
          renderMessages();
          showToast('Ação recusada.');
        }
        return;
      }

      const dlNoteBtn = e.target.closest('[data-download-note]');
      if (dlNoteBtn && window.DihMemory) {
        const note = window.DihMemory.listNotes().find((n) => n.id === dlNoteBtn.dataset.downloadNote);
        if (note) downloadNoteMarkdown(note);
      }
    });

    // Composer: Enter envia, Shift+Enter quebra linha
    dom.messageInput.addEventListener('input', () => {
      autoResizeTextarea();
      updateSendButtonState();
    });

    dom.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!dom.sendBtn.disabled) {
          sendMessage();
        }
      }
    });

    dom.composerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage();
    });

    dom.stopBtn.addEventListener('click', stopStreaming);

    // Settings Modal
    dom.providerOllamaBtn.addEventListener('click', () => syncProviderUI('ollama', true));
    dom.providerOpenaiBtn.addEventListener('click', () => syncProviderUI('openai', true));
    dom.testConnectionBtn.addEventListener('click', handleTestConnectionInModal);
    dom.modelSelect.addEventListener('change', () => {
      if (dom.modelSelect.value) {
        dom.modelInput.value = dom.modelSelect.value;
      }
    });
    dom.saveSettingsBtn.addEventListener('click', handleSaveSettings);

    dom.exportBackupBtn.addEventListener('click', exportBackupJson);
    dom.importBackupBtn.addEventListener('click', () => dom.importFileInput.click());
    dom.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportBackupFile(file);
      dom.importFileInput.value = '';
    });

    let clearConfirmTimer = null;
    dom.clearHistoryBtn.addEventListener('click', () => {
      if (dom.clearHistoryBtn.dataset.armed === 'true') {
        clearTimeout(clearConfirmTimer);
        dom.clearHistoryBtn.dataset.armed = 'false';
        dom.clearHistoryBtn.textContent = 'Limpar conversas';
        state.conversations = [];
        state.activeChatId = null;
        saveConversations();
        saveUi();
        renderChatList();
        renderMessages();
        showToast('Todas as conversas foram removidas.');
      } else {
        dom.clearHistoryBtn.dataset.armed = 'true';
        dom.clearHistoryBtn.textContent = 'Confirmar limpeza?';
        clearConfirmTimer = setTimeout(() => {
          dom.clearHistoryBtn.dataset.armed = 'false';
          dom.clearHistoryBtn.textContent = 'Limpar conversas';
        }, 4000);
      }
    });

    // Agent Modal
    const agentForm = document.getElementById('agentForm');
    if (agentForm) {
      agentForm.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSaveAgent();
      });
    }
    dom.emojiPalette.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-emoji]');
      if (btn) dom.agentIconInput.value = btn.dataset.emoji;
    });
    dom.agentTempInput.addEventListener('input', () => {
      dom.agentTempValue.textContent = Number(dom.agentTempInput.value).toFixed(1);
    });
    dom.saveAgentBtn.addEventListener('click', handleSaveAgent);
    dom.deleteAgentBtn.addEventListener('click', handleDeleteAgent);

    // Memory & Docs Modal
    dom.openMemoryBtn.addEventListener('click', openMemoryModal);
    [dom.tabBtnMemories, dom.tabBtnDocuments, dom.tabBtnNotes].forEach((btn) => {
      btn.addEventListener('click', () => switchMemoryTab(btn.dataset.memoryTab));
    });
    dom.memoryForm.addEventListener('submit', handleMemoryFormSubmit);
    dom.memoryResetBtn.addEventListener('click', resetMemoryForm);

    dom.memoryList.addEventListener('click', async (e) => {
      if (!window.DihMemory) return;
      const toggleBtn = e.target.closest('[data-toggle-memory]');
      if (toggleBtn) {
        const mem = window.DihMemory.listMemories().find((m) => m.id === toggleBtn.dataset.toggleMemory);
        if (mem) {
          await window.DihMemory.toggleMemory(mem.id, !mem.active);
          renderMemoryList();
          updateMemoryBadge();
        }
        return;
      }

      const editBtn = e.target.closest('[data-edit-memory]');
      if (editBtn) {
        const mem = window.DihMemory.listMemories().find((m) => m.id === editBtn.dataset.editMemory);
        if (mem) {
          dom.memoryIdInput.value = mem.id;
          dom.memoryTitleInput.value = mem.title;
          dom.memoryTagsInput.value = mem.tags.join(', ');
          dom.memoryContentInput.value = mem.content;
          dom.memorySaveBtn.textContent = 'Atualizar memória';
          dom.memoryResetBtn.hidden = false;
          dom.memoryTitleInput.focus();
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-memory]');
      if (delBtn) {
        await window.DihMemory.deleteMemory(delBtn.dataset.deleteMemory);
        if (dom.memoryIdInput.value === delBtn.dataset.deleteMemory) resetMemoryForm();
        renderMemoryList();
        updateMemoryBadge();
        showToast('Memória removida.');
      }
    });

    dom.uploadDocBtn.addEventListener('click', () => dom.docFileInput.click());
    dom.docFileInput.addEventListener('change', async (e) => {
      await handleDocUpload(e.target.files);
      dom.docFileInput.value = '';
    });

    dom.docList.addEventListener('click', async (e) => {
      if (!window.DihMemory) return;
      const delBtn = e.target.closest('[data-delete-doc]');
      if (delBtn) {
        await window.DihMemory.deleteDocument(delBtn.dataset.deleteDoc);
        renderDocList();
        updateMemoryBadge();
        showToast('Documento removido.');
      }
    });

    dom.noteList.addEventListener('click', async (e) => {
      if (!window.DihMemory) return;
      const dlBtn = e.target.closest('[data-download-note]');
      if (dlBtn) {
        const note = window.DihMemory.listNotes().find((n) => n.id === dlBtn.dataset.downloadNote);
        if (note) downloadNoteMarkdown(note);
        return;
      }
      const delBtn = e.target.closest('[data-delete-note]');
      if (delBtn) {
        await window.DihMemory.deleteNote(delBtn.dataset.deleteNote);
        renderNoteList();
        showToast('Nota removida.');
      }
    });

    // Fechar modais via botão, backdrop ou ESC
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) closeModal(target);
      });
    });

    [dom.settingsModal, dom.agentModal, dom.memoryModal].forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.settingsModal.hidden) closeModal(dom.settingsModal);
        if (!dom.agentModal.hidden) closeModal(dom.agentModal);
        if (!dom.memoryModal.hidden) closeModal(dom.memoryModal);
        closeMobileSidebar();
      }
    });
  }

  /* ========================================================================
     Service Worker & Bootstrap
     ======================================================================== */

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  async function init() {
    loadState();
    bindEvents();
    renderAll();
    updateSendButtonState();
    registerServiceWorker();
    if (window.DihMemory) {
      await window.DihMemory.init();
      updateMemoryBadge();
    }
    testConnectionAndListModels();
  }

  init();
})();
