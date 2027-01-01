(function () {
  'use strict';

  /* ========================================================================
     Constantes & Estado Padrão
     ======================================================================== */

  const STORAGE_KEYS = {
    settings: 'dih_agents_v1_settings',
    agents: 'dih_agents_v1_agents',
    conversations: 'dih_agents_v1_conversations',
    ui: 'dih_agents_v1_ui',
    tombstones: 'dih_agents_v1_tombstones',
    syncMeta: 'dih_agents_v1_sync_meta',
    profiles: 'dih_agents_v1_profiles',
    mediaProfiles: 'dih_agents_v1_media_profiles'
  };

  const ENTRY_LOCAL_SESSION_KEY = 'dih_agents_entry_local_mode';

  const DEFAULT_FOLDERS = ['Geral', 'Trabalho', 'Estudos', 'Código'];

  const DEFAULT_PROFILES = [
    {
      id: 'prof-local-bionic',
      name: 'Local — Bionic',
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:1235/v1',
      model: ''
    },
    {
      id: 'prof-local-lmstudio',
      name: 'Local — LM Studio',
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:1234/v1',
      model: ''
    },
    {
      id: 'prof-local-ollama',
      name: 'Local — Ollama',
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: ''
    },
    {
      id: 'prof-cloud-gemini',
      name: 'Nuvem — Google Gemini',
      provider: 'openai',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-2.5-flash'
    },
    {
      id: 'prof-cloud-deepseek',
      name: 'Nuvem — DeepSeek',
      provider: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat'
    },
    {
      id: 'prof-cloud-openrouter',
      name: 'Nuvem — OpenRouter',
      provider: 'openai',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: ''
    },
    {
      id: 'prof-cloud-openai',
      name: 'Nuvem — OpenAI',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini'
    }
  ];

  const SLASH_COMMANDS = [
    { cmd: '/resumir', desc: 'Resume o texto ou contexto em tópicos objetivos' },
    { cmd: '/revisar', desc: 'Revisa clareza, gramática e estilo preservando o sentido' },
    { cmd: '/explicar', desc: 'Explica passo a passo de forma didática e direta' },
    { cmd: '/traduzir', desc: 'Traduz com naturalidade (pt-BR ou idioma informado)' },
    { cmd: '/imagem', desc: 'Gera imagem localmente (A1111 / Forge / ComfyUI)' },
    { cmd: '/video', desc: 'Gera vídeo localmente (ComfyUI workflow)' }
  ];

  const DEFAULT_PROVIDERS = {
    ollama: {
      label: 'Ollama',
      defaultUrl: 'http://localhost:11434',
      hintHtml: 'Padrão Ollama: <code>http://localhost:11434</code> (requer <code>OLLAMA_ORIGINS</code>).'
    },
    openai: {
      label: 'OpenAI / LM Studio',
      defaultUrl: 'http://localhost:1234/v1',
      hintHtml: 'Compatível com Bionic (<code>:1235/v1</code>), LM Studio (<code>:1234/v1</code>), Ollama (<code>:11434/v1</code>) e APIs na nuvem (BYOK).'
    }
  };

  const DEFAULT_SETTINGS = {
    provider: 'ollama',
    baseUrl: 'http://localhost:11434',
    model: '',
    apiKey: '',
    timeoutSec: 300,
    contextLimit: 24,
    ragEnabled: true,
    toolsEnabled: true,
    confirmToolActions: true,
    bridgeEnabled: false,
    bridgeUrl: 'http://127.0.0.1:47821',
    bridgeToken: '',
    bridgeSyncEnabled: false,
    storageMode: 'local',
    cloudProvider: 'supabase',
    cloudEndpoint: '',
    cloudAnonKey: '',
    cloudEmail: '',
    voiceLang: 'pt-BR',
    voiceAutoSend: false,
    ttsAutoRead: false,
    ttsVoiceURI: '',
    ttsRate: 1.0,
    localTtsEnabled: false,
    localTtsUrl: 'http://127.0.0.1:8880/v1/audio/speech',
    localTtsVoice: 'pt_BR-faber-medium',
    localSttEnabled: false,
    localSttUrl: 'http://127.0.0.1:8000/v1/audio/transcriptions',
    localSttModel: 'whisper-1',
    localImageEnabled: false,
    localImageEngine: 'a1111',
    localImageUrl: 'http://127.0.0.1:7860',
    localImageWidth: 1024,
    localImageHeight: 1024,
    localImageSteps: 24,
    localVideoEnabled: false,
    localVideoUrl: 'http://127.0.0.1:8188',
    localVideoWorkflow: '',
    activeImageStyle: 'realista',
    activeVideoStyle: 'cinematografico',
    mediaAspectRatio: '1:1',
    mediaQuality: 'equilibrado',
    mediaOutputScale: '1',
    mediaPromptRefine: true
  };

  const DEFAULT_AGENTS = [
    {
      id: 'agent-muse',
      name: 'M',
      icon: '🤖',
      description: 'Orquestrador principal: coordena e delega subtarefas para especialistas locais.',
      systemPrompt: 'Você é M, o Orquestrador principal do ecossistema local dih-agents. Responda em português do Brasil de forma clara, elegante e direta. Quando o Modo Orquestrador estiver ativo e uma tarefa se beneficiar de um especialista (Arquiteto Dev, IA Local, Revisor, Mídia Local para /imagem e /video, Documentos/RAG ou Ponte Local), use a ferramenta delegate_to_agent(agentName, task) para delegar e consolidar o resultado final.',
      temperature: 0.6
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
    profiles: [],
    mediaProfiles: { image: [], video: [] },
    activeMediaStyleTab: 'image',
    composerMediaOptionsOpen: false,
    activeProfileId: '',
    agents: [],
    conversations: [],
    tombstones: { conversations: {}, agents: {}, memories: {}, notes: {} },
    lastSyncAt: null,
    isSyncing: false,
    lastSyncError: '',
    activeAgentId: 'agent-muse',
    activeChatId: null,
    activeFolder: 'Todas',
    activeSettingsTab: 'ai',
    availableModels: [],
    connectionStatus: 'checking', // 'checking' | 'online' | 'offline'
    lastLatencyMs: null,
    isStreaming: false,
    abortController: null,
    lastFailedPrompt: null,
    searchQuery: '',
    sidebarCollapsedDesktop: false,
    activeMemoryTab: 'memories',
    pendingImages: [], // [{ id, name, dataUrl, base64, thumbUrl }]
    pendingDocs: [], // [{ id, fileName, ext, size, textLength, chunks, rawText, savedToMemory }]
    orchestratorMode: true,
    teamMode: false,
    teamAgentIds: ['agent-dev', 'agent-editor', 'agent-muse'],
    isListening: false,
    recognition: null,
    mediaRecorder: null,
    mediaStream: null,
    speakingMsgId: null,
    availableVoices: [],
    slashIndex: 0
  };

  // Armazena blocos de código brutos { code, lang } para cópia/download/preview seguros
  const codeBlockRegistry = new Map();
  let codeBlockSeq = 0;

  // Mantém imagens redimensionadas em memória na sessão atual (não grava blobs grandes no localStorage)
  const sessionImageMap = new Map();

  // Mantém imagens/vídeos gerados localmente em memória na sessão atual
  const sessionMediaMap = new Map();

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
    sidebarSearchInput: document.getElementById('sidebarSearchInput'),
    folderFilterBar: document.getElementById('folderFilterBar'),
    openGalleryBtn: document.getElementById('openGalleryBtn'),
    sidebarGalleryCount: document.getElementById('sidebarGalleryCount'),
    openMemoryBtn: document.getElementById('openMemoryBtn'),
    sidebarMemoryCount: document.getElementById('sidebarMemoryCount'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    sidebarProviderChip: document.getElementById('sidebarProviderChip'),

    headerAgentBtn: document.getElementById('headerAgentBtn'),
    headerAgentIcon: document.getElementById('headerAgentIcon'),
    headerAgentName: document.getElementById('headerAgentName'),
    headerProfileSelect: document.getElementById('headerProfileSelect'),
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

    teamModeBar: document.getElementById('teamModeBar'),
    teamSlot1: document.getElementById('teamSlot1'),
    teamSlot2: document.getElementById('teamSlot2'),
    teamSlot3: document.getElementById('teamSlot3'),
    orchestratorModeBtn: document.getElementById('orchestratorModeBtn'),
    teamModeBtn: document.getElementById('teamModeBtn'),
    slashMenu: document.getElementById('slashMenu'),
    imagePreviewStrip: document.getElementById('imagePreviewStrip'),
    attachedDocsBar: document.getElementById('attachedDocsBar'),
    attachDocBtn: document.getElementById('attachDocBtn'),
    docFileInput: document.getElementById('docFileInput'),
    attachImageBtn: document.getElementById('attachImageBtn'),
    imageFileInput: document.getElementById('imageFileInput'),
    voiceInputBtn: document.getElementById('voiceInputBtn'),

    composerForm: document.getElementById('composerForm'),
    messageInput: document.getElementById('messageInput'),
    composerTempBadge: document.getElementById('composerTempBadge'),
    sendBtn: document.getElementById('sendBtn'),
    stopBtn: document.getElementById('stopBtn'),

    // Settings Modal (5 Abas)
    settingsModal: document.getElementById('settingsModal'),
    settingsTabs: document.getElementById('settingsTabs'),
    settingsProfileSelect: document.getElementById('settingsProfileSelect'),
    profileNameInput: document.getElementById('profileNameInput'),
    saveProfileBtn: document.getElementById('saveProfileBtn'),
    deleteProfileBtn: document.getElementById('deleteProfileBtn'),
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
    voiceLangSelect: document.getElementById('voiceLangSelect'),
    ttsVoiceSelect: document.getElementById('ttsVoiceSelect'),
    ttsRateInput: document.getElementById('ttsRateInput'),
    ttsRateValue: document.getElementById('ttsRateValue'),
    voiceAutoSendToggle: document.getElementById('voiceAutoSendToggle'),
    ttsAutoReadToggle: document.getElementById('ttsAutoReadToggle'),
    localTtsEnabledToggle: document.getElementById('localTtsEnabledToggle'),
    localTtsUrlInput: document.getElementById('localTtsUrlInput'),
    localTtsVoiceInput: document.getElementById('localTtsVoiceInput'),
    testLocalTtsBtn: document.getElementById('testLocalTtsBtn'),
    localTtsFeedback: document.getElementById('localTtsFeedback'),
    localSttEnabledToggle: document.getElementById('localSttEnabledToggle'),
    localSttUrlInput: document.getElementById('localSttUrlInput'),
    localSttModelInput: document.getElementById('localSttModelInput'),
    testLocalSttBtn: document.getElementById('testLocalSttBtn'),
    localSttFeedback: document.getElementById('localSttFeedback'),
    localImageEnabledToggle: document.getElementById('localImageEnabledToggle'),
    localImageEngineSelect: document.getElementById('localImageEngineSelect'),
    localImageUrlInput: document.getElementById('localImageUrlInput'),
    localImageWidthInput: document.getElementById('localImageWidthInput'),
    localImageHeightInput: document.getElementById('localImageHeightInput'),
    localImageStepsInput: document.getElementById('localImageStepsInput'),
    testLocalImageBtn: document.getElementById('testLocalImageBtn'),
    localImageFeedback: document.getElementById('localImageFeedback'),
    localVideoEnabledToggle: document.getElementById('localVideoEnabledToggle'),
    localVideoUrlInput: document.getElementById('localVideoUrlInput'),
    localVideoWorkflowInput: document.getElementById('localVideoWorkflowInput'),
    testLocalVideoBtn: document.getElementById('testLocalVideoBtn'),
    localVideoFeedback: document.getElementById('localVideoFeedback'),
    composerMediaStyleSelect: document.getElementById('composerMediaStyleSelect'),
    composerMediaOptionsBtn: document.getElementById('composerMediaOptionsBtn'),
    composerMediaBar: document.getElementById('composerMediaBar'),
    composerMediaRatioSelect: document.getElementById('composerMediaRatioSelect'),
    composerMediaQualitySelect: document.getElementById('composerMediaQualitySelect'),
    composerMediaScaleSelect: document.getElementById('composerMediaScaleSelect'),
    composerMediaRefineToggle: document.getElementById('composerMediaRefineToggle'),
    mediaStyleTabImageBtn: document.getElementById('mediaStyleTabImageBtn'),
    mediaStyleTabVideoBtn: document.getElementById('mediaStyleTabVideoBtn'),
    mediaStyleSelect: document.getElementById('mediaStyleSelect'),
    newMediaStyleBtn: document.getElementById('newMediaStyleBtn'),
    deleteMediaStyleBtn: document.getElementById('deleteMediaStyleBtn'),
    mediaStyleEditorDetails: document.getElementById('mediaStyleEditorDetails'),
    mediaStyleNameInput: document.getElementById('mediaStyleNameInput'),
    mediaStyleSlugInput: document.getElementById('mediaStyleSlugInput'),
    mediaStyleCheckpointInput: document.getElementById('mediaStyleCheckpointInput'),
    mediaStylePrefixInput: document.getElementById('mediaStylePrefixInput'),
    mediaStyleSuffixInput: document.getElementById('mediaStyleSuffixInput'),
    mediaStyleNegativeGroup: document.getElementById('mediaStyleNegativeGroup'),
    mediaStyleNegativeInput: document.getElementById('mediaStyleNegativeInput'),
    mediaStyleDimsGroup: document.getElementById('mediaStyleDimsGroup'),
    mediaStyleWidthInput: document.getElementById('mediaStyleWidthInput'),
    mediaStyleHeightInput: document.getElementById('mediaStyleHeightInput'),
    mediaStyleStepsInput: document.getElementById('mediaStyleStepsInput'),
    mediaStyleWorkflowGroup: document.getElementById('mediaStyleWorkflowGroup'),
    mediaStyleWorkflowInput: document.getElementById('mediaStyleWorkflowInput'),
    saveMediaStyleBtn: document.getElementById('saveMediaStyleBtn'),
    bridgeEnabledToggle: document.getElementById('bridgeEnabledToggle'),
    bridgeUrlInput: document.getElementById('bridgeUrlInput'),
    bridgeTokenInput: document.getElementById('bridgeTokenInput'),
    testBridgeBtn: document.getElementById('testBridgeBtn'),
    bridgeFeedback: document.getElementById('bridgeFeedback'),
    bridgeSyncEnabledToggle: document.getElementById('bridgeSyncEnabledToggle'),
    bridgeSyncStatus: document.getElementById('bridgeSyncStatus'),
    syncNowBtn: document.getElementById('syncNowBtn'),
    storageModeSelect: document.getElementById('storageModeSelect'),
    storageSyncStatusText: document.getElementById('storageSyncStatusText'),
    storageLanHint: document.getElementById('storageLanHint'),
    storageCloudPanel: document.getElementById('storageCloudPanel'),
    cloudProviderSelect: document.getElementById('cloudProviderSelect'),
    cloudEndpointInput: document.getElementById('cloudEndpointInput'),
    cloudAnonKeyInput: document.getElementById('cloudAnonKeyInput'),
    cloudEmailInput: document.getElementById('cloudEmailInput'),
    cloudPasswordInput: document.getElementById('cloudPasswordInput'),
    cloudOAuthGoogleBtn: document.getElementById('cloudOAuthGoogleBtn'),
    cloudOAuthMicrosoftBtn: document.getElementById('cloudOAuthMicrosoftBtn'),
    cloudOAuthAppleBtn: document.getElementById('cloudOAuthAppleBtn'),
    cloudLoginBtn: document.getElementById('cloudLoginBtn'),
    cloudLogoutBtn: document.getElementById('cloudLogoutBtn'),
    cloudFlushQueueBtn: document.getElementById('cloudFlushQueueBtn'),
    cloudAutoSyncStatus: document.getElementById('cloudAutoSyncStatus'),
    cloudAuthFeedback: document.getElementById('cloudAuthFeedback'),
    exportBackupBtn: document.getElementById('exportBackupBtn'),
    importBackupBtn: document.getElementById('importBackupBtn'),
    importFileInput: document.getElementById('importFileInput'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    settingsOpenMemoryBtn: document.getElementById('settingsOpenMemoryBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),

    // Auth Gate Full-Screen & Conta/Sessão
    authGateScreen: document.getElementById('authGateScreen'),
    authGateSessionBox: document.getElementById('authGateSessionBox'),
    authGateAvatar: document.getElementById('authGateAvatar'),
    authGateSessionEmail: document.getElementById('authGateSessionEmail'),
    authGateContinueSessionBtn: document.getElementById('authGateContinueSessionBtn'),
    authGateSwitchAccountBtn: document.getElementById('authGateSwitchAccountBtn'),
    authGateLoginSection: document.getElementById('authGateLoginSection'),
    entryOAuthGoogleBtn: document.getElementById('entryOAuthGoogleBtn'),
    entryOAuthMicrosoftBtn: document.getElementById('entryOAuthMicrosoftBtn'),
    entryOAuthAppleBtn: document.getElementById('entryOAuthAppleBtn'),
    entryEmailInput: document.getElementById('entryEmailInput'),
    entryPasswordInput: document.getElementById('entryPasswordInput'),
    entryEmailLoginBtn: document.getElementById('entryEmailLoginBtn'),
    entryOpenCloudConfigBtn: document.getElementById('entryOpenCloudConfigBtn'),
    entryAuthFeedback: document.getElementById('entryAuthFeedback'),
    entryContinueLocalBtn: document.getElementById('entryContinueLocalBtn'),
    sidebarAccountCard: document.getElementById('sidebarAccountCard'),
    sidebarAccountStatus: document.getElementById('sidebarAccountStatus'),
    sidebarAccountEmail: document.getElementById('sidebarAccountEmail'),
    sidebarSignOutBtn: document.getElementById('sidebarSignOutBtn'),

    // Navegação Principal & Biblioteca de Modelos
    openModelsHubBtn: document.getElementById('openModelsHubBtn'),
    navChatBtn: document.getElementById('navChatBtn'),
    navModelsBtn: document.getElementById('navModelsBtn'),
    composerDock: document.getElementById('composerDock'),
    modelsHubView: document.getElementById('modelsHubView'),
    hwCompatBanner: document.getElementById('hwCompatBanner'),
    hwCompatText: document.getElementById('hwCompatText'),
    modelsSearchInput: document.getElementById('modelsSearchInput'),
    modelsHfSearchBtn: document.getElementById('modelsHfSearchBtn'),
    modelsCategoryFilters: document.getElementById('modelsCategoryFilters'),
    modelsOriginFilters: document.getElementById('modelsOriginFilters'),
    modelsHubStatus: document.getElementById('modelsHubStatus'),
    modelsHubGrid: document.getElementById('modelsHubGrid'),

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
    memoryDocFileInput: document.getElementById('memoryDocFileInput'),
    docList: document.getElementById('docList'),
    noteList: document.getElementById('noteList'),

    // Code Preview Modal (Isolado)
    codePreviewModal: document.getElementById('codePreviewModal'),
    codePreviewTitle: document.getElementById('codePreviewTitle'),
    codePreviewFrame: document.getElementById('codePreviewFrame'),

    // Gallery Modal
    galleryModal: document.getElementById('galleryModal'),
    galleryEmpty: document.getElementById('galleryEmpty'),
    galleryGrid: document.getElementById('galleryGrid'),
    galleryLightbox: document.getElementById('galleryLightbox'),
    galleryLightboxTitle: document.getElementById('galleryLightboxTitle'),
    galleryLightboxDownload: document.getElementById('galleryLightboxDownload'),
    galleryLightboxClose: document.getElementById('galleryLightboxClose'),
    galleryLightboxStage: document.getElementById('galleryLightboxStage'),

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
      const rawLang = (lang || 'txt').toLowerCase().slice(0, 24);
      const blockId = 'cb-' + (++codeBlockSeq);
      codeBlockRegistry.set(blockId, { code: cleanCode, lang: rawLang });
      const safeLang = escapeHtml(rawLang || 'texto');
      const safeCode = escapeHtml(cleanCode);
      const canPreview = rawLang === 'html' || rawLang === 'htm' || rawLang === 'svg';
      const previewBtnHtml = canPreview
        ? '<button type="button" class="code-action-btn preview-btn" data-preview-code="' + blockId + '"><span>Visualizar</span></button>'
        : '';
      const html =
        '<div class="code-block">' +
          '<div class="code-block-header">' +
            '<span class="code-lang">' + safeLang + '</span>' +
            '<div class="code-block-actions">' +
              previewBtnHtml +
              '<button type="button" class="code-action-btn" data-download-code="' + blockId + '"><span>Baixar</span></button>' +
              '<button type="button" class="code-action-btn" data-copy-code="' + blockId + '"><span>Copiar</span></button>' +
            '</div>' +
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
        timeoutSec: clampNumber(savedSettings.timeoutSec, 0, 600, 300),
        contextLimit: clampNumber(savedSettings.contextLimit, 4, 60, 24),
        ragEnabled: savedSettings.ragEnabled !== false,
        toolsEnabled: savedSettings.toolsEnabled !== false,
        confirmToolActions: savedSettings.confirmToolActions !== false,
        bridgeEnabled: Boolean(savedSettings.bridgeEnabled),
        bridgeUrl: normalizeBaseUrl(savedSettings.bridgeUrl) || DEFAULT_SETTINGS.bridgeUrl,
        bridgeToken: typeof savedSettings.bridgeToken === 'string' ? savedSettings.bridgeToken.slice(0, 256) : '',
        bridgeSyncEnabled: Boolean(savedSettings.bridgeSyncEnabled),
        storageMode: ['local', 'lan', 'cloud'].includes(savedSettings.storageMode) ? savedSettings.storageMode : 'local',
        cloudProvider: savedSettings.cloudProvider === 'gdrive' ? 'gdrive' : 'supabase',
        cloudEndpoint: normalizeBaseUrl(savedSettings.cloudEndpoint) || '',
        cloudAnonKey: typeof savedSettings.cloudAnonKey === 'string' ? savedSettings.cloudAnonKey.slice(0, 512) : '',
        cloudEmail: typeof savedSettings.cloudEmail === 'string' ? savedSettings.cloudEmail.slice(0, 160) : '',
        voiceLang: ['pt-BR', 'en-US', 'es-ES'].includes(savedSettings.voiceLang) ? savedSettings.voiceLang : 'pt-BR',
        voiceAutoSend: Boolean(savedSettings.voiceAutoSend),
        ttsAutoRead: Boolean(savedSettings.ttsAutoRead),
        ttsVoiceURI: typeof savedSettings.ttsVoiceURI === 'string' ? savedSettings.ttsVoiceURI.slice(0, 200) : '',
        ttsRate: clampNumber(savedSettings.ttsRate, 0.8, 1.5, 1.0),
        localTtsEnabled: Boolean(savedSettings.localTtsEnabled),
        localTtsUrl: normalizeBaseUrl(savedSettings.localTtsUrl) || DEFAULT_SETTINGS.localTtsUrl,
        localTtsVoice: typeof savedSettings.localTtsVoice === 'string' ? savedSettings.localTtsVoice.slice(0, 120) : DEFAULT_SETTINGS.localTtsVoice,
        localSttEnabled: Boolean(savedSettings.localSttEnabled),
        localSttUrl: normalizeBaseUrl(savedSettings.localSttUrl) || DEFAULT_SETTINGS.localSttUrl,
        localSttModel: typeof savedSettings.localSttModel === 'string' ? savedSettings.localSttModel.slice(0, 120) : DEFAULT_SETTINGS.localSttModel,
        localImageEnabled: Boolean(savedSettings.localImageEnabled),
        localImageEngine: savedSettings.localImageEngine === 'comfyui' ? 'comfyui' : 'a1111',
        localImageUrl: normalizeBaseUrl(savedSettings.localImageUrl) || DEFAULT_SETTINGS.localImageUrl,
        localImageWidth: clampNumber(savedSettings.localImageWidth, 256, 1536, 1024),
        localImageHeight: clampNumber(savedSettings.localImageHeight, 256, 1536, 1024),
        localImageSteps: clampNumber(savedSettings.localImageSteps, 1, 80, 24),
        localVideoEnabled: Boolean(savedSettings.localVideoEnabled),
        localVideoUrl: normalizeBaseUrl(savedSettings.localVideoUrl) || DEFAULT_SETTINGS.localVideoUrl,
        localVideoWorkflow: typeof savedSettings.localVideoWorkflow === 'string' ? savedSettings.localVideoWorkflow.slice(0, 64000) : '',
        activeImageStyle: typeof savedSettings.activeImageStyle === 'string' && savedSettings.activeImageStyle.trim()
          ? savedSettings.activeImageStyle.trim().slice(0, 40)
          : DEFAULT_SETTINGS.activeImageStyle,
        activeVideoStyle: typeof savedSettings.activeVideoStyle === 'string' && savedSettings.activeVideoStyle.trim()
          ? savedSettings.activeVideoStyle.trim().slice(0, 40)
          : DEFAULT_SETTINGS.activeVideoStyle,
        mediaAspectRatio: typeof savedSettings.mediaAspectRatio === 'string' && ['1:1', '16:9', '9:16', '4:3', '3:2'].includes(savedSettings.mediaAspectRatio)
          ? savedSettings.mediaAspectRatio
          : DEFAULT_SETTINGS.mediaAspectRatio,
        mediaQuality: typeof savedSettings.mediaQuality === 'string' && ['rapido', 'equilibrado', 'alta'].includes(savedSettings.mediaQuality)
          ? savedSettings.mediaQuality
          : DEFAULT_SETTINGS.mediaQuality,
        mediaOutputScale: typeof savedSettings.mediaOutputScale === 'string' && ['1', '2', '4'].includes(savedSettings.mediaOutputScale)
          ? savedSettings.mediaOutputScale
          : DEFAULT_SETTINGS.mediaOutputScale,
        mediaPromptRefine: typeof savedSettings.mediaPromptRefine === 'boolean'
          ? savedSettings.mediaPromptRefine
          : DEFAULT_SETTINGS.mediaPromptRefine
      };
    }

    const defaultMedia = window.DihMediaLocal && typeof window.DihMediaLocal.getDefaultMediaProfiles === 'function'
      ? window.DihMediaLocal.getDefaultMediaProfiles()
      : { image: [], video: [] };
    const savedMediaProfiles = safeStorageGet(STORAGE_KEYS.mediaProfiles, null);
    if (savedMediaProfiles && typeof savedMediaProfiles === 'object') {
      const mergeBucket = (savedList, defaultsList) => {
        const list = Array.isArray(savedList) && savedList.length > 0 ? savedList.map((p) => ({ ...p })) : [];
        const existingSlugs = new Set(list.map((p) => p && p.slug));
        for (const def of defaultsList) {
          if (!existingSlugs.has(def.slug)) {
            list.push({ ...def });
          } else if (def.slug === 'realista') {
            const idx = list.findIndex((p) => p && p.slug === 'realista');
            if (idx >= 0 && list[idx].cfg == null) {
              list[idx] = { ...def, checkpoint: list[idx].checkpoint || def.checkpoint };
            }
          }
        }
        return list.length > 0 ? list : defaultsList.map((p) => ({ ...p }));
      };
      state.mediaProfiles = {
        image: mergeBucket(savedMediaProfiles.image, defaultMedia.image),
        video: mergeBucket(savedMediaProfiles.video, defaultMedia.video)
      };
    } else {
      state.mediaProfiles = defaultMedia;
    }

    const savedProfiles = safeStorageGet(STORAGE_KEYS.profiles, null);
    if (Array.isArray(savedProfiles) && savedProfiles.length > 0) {
      state.profiles = savedProfiles.map(sanitizeProfile).filter(Boolean);
    }
    if (state.profiles.length === 0) {
      state.profiles = DEFAULT_PROFILES.map((p) => ({ ...p }));
    } else {
      // Garante que presets oficiais Local & Nuvem (BYOK) estejam disponíveis sem remover perfis do usuário
      const existingIds = new Set(state.profiles.map((p) => p.id));
      const existingUrls = new Set(state.profiles.map((p) => (p.baseUrl || '').toLowerCase()));
      for (const preset of DEFAULT_PROFILES) {
        if (!existingIds.has(preset.id) && !existingUrls.has(preset.baseUrl.toLowerCase())) {
          state.profiles.push({ ...preset });
        }
      }
    }

    const savedAgents = safeStorageGet(STORAGE_KEYS.agents, null);
    if (Array.isArray(savedAgents) && savedAgents.length > 0) {
      state.agents = savedAgents.map(sanitizeAgent).filter(Boolean);
    }
    if (state.agents.length === 0) {
      state.agents = DEFAULT_AGENTS.map((a) => ({ ...a, updatedAt: 0 }));
    }

    const savedChats = safeStorageGet(STORAGE_KEYS.conversations, []);
    if (Array.isArray(savedChats)) {
      state.conversations = savedChats.map(sanitizeConversation).filter(Boolean);
    }

    const savedTombstones = safeStorageGet(STORAGE_KEYS.tombstones, null);
    state.tombstones = sanitizeTombstones(savedTombstones);

    const savedSyncMeta = safeStorageGet(STORAGE_KEYS.syncMeta, null);
    if (savedSyncMeta && typeof savedSyncMeta === 'object' && Number.isFinite(Number(savedSyncMeta.lastSyncAt))) {
      state.lastSyncAt = Number(savedSyncMeta.lastSyncAt);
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
      state.orchestratorMode = savedUi.orchestratorMode !== false;
      state.teamMode = Boolean(savedUi.teamMode);
      if (Array.isArray(savedUi.teamAgentIds) && savedUi.teamAgentIds.length > 0) {
        state.teamAgentIds = savedUi.teamAgentIds.slice(0, 3).map((id) => String(id || ''));
      }
    } else {
      state.activeAgentId = state.agents[0].id;
    }
  }

  function sanitizeTombstoneMap(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
    const entries = Object.entries(rawMap)
      .filter(([id, ts]) => typeof id === 'string' && id.trim() && Number.isFinite(Number(ts)) && Number(ts) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 500);
    for (const [id, ts] of entries) {
      out[id.slice(0, 64)] = Number(ts);
    }
    return out;
  }

  function sanitizeTombstones(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      conversations: sanitizeTombstoneMap(src.conversations),
      agents: sanitizeTombstoneMap(src.agents),
      memories: sanitizeTombstoneMap(src.memories),
      notes: sanitizeTombstoneMap(src.notes)
    };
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
      temperature: clampNumber(item.temperature, 0, 2, 0.7),
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0
    };
  }

  function sanitizeToolCalls(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((tc) => tc && typeof tc.tool === 'string')
      .slice(0, 12)
      .map((tc) => {
        let diff = null;
        if (tc.diff && typeof tc.diff === 'object' && Array.isArray(tc.diff.lines)) {
          diff = {
            path: String(tc.diff.path || '').slice(0, 180),
            exists: Boolean(tc.diff.exists),
            truncated: Boolean(tc.diff.truncated),
            lines: tc.diff.lines
              .filter((l) => l && typeof l.text === 'string' && ['add', 'del', 'ctx'].includes(l.type))
              .slice(0, 120)
              .map((l) => ({ type: l.type, text: l.text.slice(0, 300) }))
          };
        }
        return {
          id: typeof tc.id === 'string' ? tc.id.slice(0, 64) : generateId('tc'),
          tool: tc.tool.slice(0, 40),
          args: tc.args && typeof tc.args === 'object' ? stripUnsafeKeys(tc.args) : {},
          status: ['done', 'pending', 'rejected', 'error'].includes(tc.status) ? tc.status : 'done',
          result: typeof tc.result === 'string' ? tc.result.slice(0, 4000) : '',
          noteId: typeof tc.noteId === 'string' ? tc.noteId.slice(0, 64) : '',
          diff
        };
      });
  }

  function sanitizeMessageImages(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((img) => img && typeof img === 'object')
      .slice(0, 4)
      .map((img) => ({
        id: typeof img.id === 'string' ? img.id.slice(0, 64) : generateId('img'),
        name: String(img.name || 'imagem').slice(0, 80),
        thumbUrl: typeof img.thumbUrl === 'string' && img.thumbUrl.startsWith('data:image/') && img.thumbUrl.length < 40000
          ? img.thumbUrl
          : ''
      }));
  }

  function sanitizeGeneratedMedia(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((m) => m && typeof m === 'object' && (m.kind === 'image' || m.kind === 'video'))
      .slice(0, 4)
      .map((m) => ({
        id: typeof m.id === 'string' ? m.id.slice(0, 64) : generateId('med'),
        kind: m.kind,
        filename: String(m.filename || (m.kind === 'video' ? 'video.mp4' : 'imagem.png')).slice(0, 120),
        engine: String(m.engine || '').slice(0, 40),
        prompt: String(m.prompt || '').slice(0, 240),
        storagePath: typeof m.storagePath === 'string' ? m.storagePath.slice(0, 320) : '',
        comfyFilename: typeof m.comfyFilename === 'string' ? m.comfyFilename.slice(0, 160) : '',
        comfySubfolder: typeof m.comfySubfolder === 'string' ? m.comfySubfolder.slice(0, 120) : '',
        comfyType: typeof m.comfyType === 'string' ? m.comfyType.slice(0, 24) : '',
        mimeType: typeof m.mimeType === 'string' ? m.mimeType.slice(0, 60) : ''
      }));
  }

  function sanitizeAttachedDocsMeta(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((d) => d && typeof d === 'object' && typeof d.fileName === 'string' && d.fileName.trim())
      .slice(0, 8)
      .map((d) => ({
        id: typeof d.id === 'string' ? d.id.slice(0, 64) : generateId('cdoc'),
        fileName: d.fileName.trim().slice(0, 120),
        ext: String(d.ext || 'txt').slice(0, 12),
        size: Number.isFinite(Number(d.size)) ? Number(d.size) : 0,
        chunkCount: Number.isFinite(Number(d.chunkCount)) ? Number(d.chunkCount) : 0
      }));
  }

  function sanitizeProfile(item) {
    if (!item || typeof item !== 'object') return null;
    const name = String(item.name || '').trim().slice(0, 40);
    const provider = item.provider === 'openai' ? 'openai' : 'ollama';
    const baseUrl = normalizeBaseUrl(item.baseUrl) || DEFAULT_PROVIDERS[provider].defaultUrl;
    if (!name) return null;
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, 64) : generateId('prof'),
      name,
      provider,
      baseUrl,
      model: typeof item.model === 'string' ? item.model.trim().slice(0, 160) : ''
    };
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
            thinkingMs: Number.isFinite(Number(m.thinkingMs)) ? Number(m.thinkingMs) : 0,
            toolCalls: sanitizeToolCalls(m.toolCalls),
            images: sanitizeMessageImages(m.images),
            media: sanitizeGeneratedMedia(m.media),
            docs: sanitizeAttachedDocsMeta(m.docs),
            agentId: typeof m.agentId === 'string' ? m.agentId.slice(0, 64) : '',
            agentName: typeof m.agentName === 'string' ? m.agentName.slice(0, 40) : '',
            agentIcon: typeof m.agentIcon === 'string' ? m.agentIcon.slice(0, 4) : '',
            model: typeof m.model === 'string' ? m.model.slice(0, 120) : '',
            createdAt: Number.isFinite(Number(m.createdAt)) ? Number(m.createdAt) : Date.now()
          }))
      : [];
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.slice(0, 64) : generateId('chat'),
      title: String(item.title || 'Nova conversa').trim().slice(0, 80) || 'Nova conversa',
      agentId: typeof item.agentId === 'string' ? item.agentId.slice(0, 64) : 'agent-muse',
      pinned: Boolean(item.pinned),
      folder: String(item.folder || 'Geral').trim().slice(0, 24) || 'Geral',
      updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : Date.now(),
      messages
    };
  }

  function saveSettings() {
    safeStorageSet(STORAGE_KEYS.settings, state.settings);
  }

  function saveProfiles() {
    safeStorageSet(STORAGE_KEYS.profiles, state.profiles);
  }

  function saveAgents() {
    safeStorageSet(STORAGE_KEYS.agents, state.agents);
    if (window.DihMemory && typeof window.DihMemory.saveAgentsBackup === 'function') {
      window.DihMemory.saveAgentsBackup(state.agents).catch(() => {});
    }
    triggerCloudAutoSync();
  }

  function saveConversations() {
    // Salva apenas metadados e thumbnails leves das imagens (nunca blobs grandes no localStorage)
    const compact = state.conversations.map((chat) => ({
      ...chat,
      messages: chat.messages.map((m) => ({
        ...m,
        images: Array.isArray(m.images)
          ? m.images.map((img) => ({ id: img.id, name: img.name, thumbUrl: img.thumbUrl || '' }))
          : []
      }))
    }));
    safeStorageSet(STORAGE_KEYS.conversations, compact);
    triggerCloudAutoSync();
  }

  function saveUi() {
    safeStorageSet(STORAGE_KEYS.ui, {
      activeAgentId: state.activeAgentId,
      activeChatId: state.activeChatId,
      sidebarCollapsedDesktop: state.sidebarCollapsedDesktop,
      orchestratorMode: state.orchestratorMode,
      teamMode: state.teamMode,
      teamAgentIds: state.teamAgentIds
    });
  }

  function saveTombstones() {
    state.tombstones = sanitizeTombstones(state.tombstones);
    safeStorageSet(STORAGE_KEYS.tombstones, state.tombstones);
  }

  function saveSyncMeta() {
    safeStorageSet(STORAGE_KEYS.syncMeta, {
      lastSyncAt: state.lastSyncAt
    });
  }

  function recordTombstone(kind, id) {
    if (!id || !state.tombstones[kind]) return;
    state.tombstones[kind][String(id).slice(0, 64)] = Date.now();
    saveTombstones();
  }

  function clearTombstone(kind, id) {
    if (!id || !state.tombstones[kind]) return;
    if (Object.prototype.hasOwnProperty.call(state.tombstones[kind], id)) {
      delete state.tombstones[kind][id];
      saveTombstones();
    }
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
    const ms = Number(timeoutMs);
    const hasTimeout = Number.isFinite(ms) && ms > 0;

    const timer = hasTimeout
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, ms)
      : null;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        if (timer) clearTimeout(timer);
        return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    return fetch(url, { ...options, signal: controller.signal })
      .then((res) => {
        if (timer) clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        return res;
      })
      .catch((err) => {
        if (timer) clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        if (timedOut) {
          const timeoutErr = new Error('Tempo limite excedido (' + Math.round(ms / 1000) + 's).');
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
        cfg.timeoutSec > 0 ? Math.min(cfg.timeoutSec * 1000, 15000) : 15000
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
    const lines = [
      '[FERRAMENTAS LOCAIS DISPONÍVEIS]',
      'Quando precisar executar uma ação local, emita um bloco estruturado exatamente assim:',
      '<tool_call>{"tool":"nome_da_ferramenta","args":{...}}</tool_call>',
      'Ferramentas permitidas:',
      '- save_memory: {"title":"chave curta","content":"fato ou preferência","tags":["tag1"]}',
      '- search_memory: {"query":"termos de busca na memória e documentos locais"}',
      '- get_datetime: {} (retorna data e hora local formatada)',
      '- calc: {"expression":"(12.5 * 4) + 10"} (apenas números e + - * / % ^)',
      '- create_note: {"title":"título da nota","content":"conteúdo em markdown"}'
    ];

    if (state.settings.bridgeEnabled) {
      lines.push(
        '- bridge_list_files: {"path":"."} (lista arquivos/pastas dentro do root da Ponte Local)',
        '- bridge_read_file: {"path":"caminho/arquivo.txt"} (lê arquivo texto UTF-8 até 200 KB via Ponte Local)',
        '- bridge_write_file: {"path":"caminho/arquivo.txt","content":"conteúdo UTF-8"} (exibe diff visual e grava após confirmação explícita do usuário)',
        '- bridge_mkdir: {"path":"caminho/nova-pasta"} (cria pasta dentro do root após confirmação explícita do usuário)',
        '- bridge_run_command: {"command":"git status | git log -n 5 --oneline | node --check <arquivo.js> | node -v"} (executa comando em allowlist após confirmação explícita do usuário)'
      );
    }

    if (state.settings.localImageEnabled) {
      lines.push('- generate_local_image: {"prompt":"descrição visual detalhada"} (gera imagem localmente via Stable Diffusion / Forge / ComfyUI)');
    }

    if (state.settings.localVideoEnabled) {
      lines.push('- generate_local_video: {"prompt":"descrição da cena em movimento"} (gera vídeo localmente via ComfyUI)');
    }

    if (state.orchestratorMode) {
      lines.push(
        '- delegate_to_agent: {"agentName":"Arquiteto Dev | IA Local | Revisor | Mídia Local | Documentos/RAG | Ponte Local","task":"subtarefa clara e objetiva"} (delega automaticamente uma subtarefa para o especialista adequado e retorna o resultado)'
      );
    }

    lines.push('Use ferramentas apenas quando realmente ajudar o usuário.');
    return lines.join('\n');
  }

  async function callBridge(endpoint, method, bodyObj, customCfg) {
    const cfg = customCfg || state.settings;
    const baseUrl = normalizeBaseUrl(cfg.bridgeUrl);
    if (!baseUrl) {
      throw new Error('URL da Ponte Local inválida.');
    }
    const token = String(cfg.bridgeToken || '').trim();
    if (!token) {
      throw new Error('Informe o Token Bearer da Ponte Local nas Configurações.');
    }

    const headers = { Authorization: 'Bearer ' + token };
    const options = { method: method || 'GET', headers };
    if (bodyObj !== undefined && method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(bodyObj);
    }

    const res = await fetchWithTimeout(baseUrl + endpoint, options, 12000);
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }

    if (!res.ok || (data && data.ok === false)) {
      const msg = (data && data.error) || ('HTTP ' + res.status);
      throw new Error(msg);
    }
    return data || { ok: true };
  }

  /* ========================================================================
     Sincronização Segura e Idempotente via Ponte Local (v1.7.0)
     ======================================================================== */

  let autoSyncTimer = null;

  function sanitizePayloadForSync(source) {
    const src = source && typeof source === 'object' ? source : state;
    const memExport =
      source && Array.isArray(source.memories) && Array.isArray(source.notes)
        ? { memories: source.memories, notes: source.notes }
        : (window.DihMemory ? window.DihMemory.exportData() : { memories: [], notes: [] });

    // Remove obrigatoriamente apiKey, bridgeToken e URLs específicas do dispositivo
    const rawSettings = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const safeSettings = {
      provider: rawSettings.provider === 'openai' ? 'openai' : 'ollama',
      model: typeof rawSettings.model === 'string' ? rawSettings.model.slice(0, 160) : '',
      timeoutSec: clampNumber(rawSettings.timeoutSec, 0, 600, 300),
      contextLimit: clampNumber(rawSettings.contextLimit, 4, 60, 24),
      ragEnabled: rawSettings.ragEnabled !== false,
      toolsEnabled: rawSettings.toolsEnabled !== false,
      confirmToolActions: rawSettings.confirmToolActions !== false,
      voiceLang: ['pt-BR', 'en-US', 'es-ES'].includes(rawSettings.voiceLang) ? rawSettings.voiceLang : 'pt-BR',
      voiceAutoSend: Boolean(rawSettings.voiceAutoSend),
      ttsAutoRead: Boolean(rawSettings.ttsAutoRead),
      ttsRate: clampNumber(rawSettings.ttsRate, 0.8, 1.5, 1.0)
    };

    const safeAgents = (Array.isArray(src.agents) ? src.agents : [])
      .map(sanitizeAgent)
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));

    // Remove mídias pesadas (imagens base64 grandes e vídeos/Blobs de sessionMediaMap)
    const safeConversations = (Array.isArray(src.conversations) ? src.conversations : [])
      .map((chat) => {
        const clean = sanitizeConversation(chat);
        if (!clean) return null;
        return {
          ...clean,
          messages: clean.messages.map((m) => ({
            ...m,
            images: Array.isArray(m.images)
              ? m.images.map((img) => ({
                  id: img.id,
                  name: img.name,
                  thumbUrl:
                    typeof img.thumbUrl === 'string' &&
                    img.thumbUrl.startsWith('data:image/') &&
                    img.thumbUrl.length < 25000
                      ? img.thumbUrl
                      : ''
                }))
              : [],
            media: Array.isArray(m.media)
              ? m.media.map((med) => ({
                  id: med.id,
                  kind: med.kind,
                  filename: med.filename,
                  engine: med.engine,
                  prompt: med.prompt
                }))
              : [],
            docs: sanitizeAttachedDocsMeta(m.docs)
          }))
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));

    const safeMemories = (Array.isArray(memExport.memories) ? memExport.memories : [])
      .filter((m) => m && typeof m === 'object' && m.id)
      .map((m) => ({
        id: String(m.id).slice(0, 64),
        title: String(m.title || '').slice(0, 80),
        content: String(m.content || '').slice(0, 4000),
        tags: Array.isArray(m.tags) ? m.tags.slice(0, 12).map((t) => String(t).slice(0, 32)) : [],
        updatedAt: Number.isFinite(Number(m.updatedAt)) ? Number(m.updatedAt) : 0,
        active: m.active !== false
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));

    const safeNotes = (Array.isArray(memExport.notes) ? memExport.notes : [])
      .filter((n) => n && typeof n === 'object' && n.id)
      .map((n) => {
        const createdAt = Number.isFinite(Number(n.createdAt)) ? Number(n.createdAt) : 0;
        return {
          id: String(n.id).slice(0, 64),
          title: String(n.title || '').slice(0, 100),
          content: String(n.content || '').slice(0, 16000),
          createdAt,
          updatedAt: Number.isFinite(Number(n.updatedAt)) ? Number(n.updatedAt) : createdAt
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));

    return {
      version: '1.9.0',
      settings: safeSettings,
      agents: safeAgents,
      conversations: safeConversations,
      memories: safeMemories,
      notes: safeNotes,
      tombstones: sanitizeTombstones(src.tombstones)
    };
  }

  function mergeTombstoneMap(localMap, remoteMap) {
    const merged = {};
    const l = sanitizeTombstoneMap(localMap);
    const r = sanitizeTombstoneMap(remoteMap);
    const keys = new Set([...Object.keys(l), ...Object.keys(r)]);
    for (const id of keys) {
      merged[id] = Math.max(l[id] || 0, r[id] || 0);
    }
    return sanitizeTombstoneMap(merged);
  }

  function mergeEntityList(localList, remoteList, tombstoneMap, getUpdatedAt, tieBreaker) {
    const byId = new Map();
    for (const item of localList) {
      if (item && item.id) byId.set(item.id, item);
    }
    for (const item of remoteList) {
      if (!item || !item.id) continue;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const localTs = getUpdatedAt(existing);
        const remoteTs = getUpdatedAt(item);
        if (remoteTs > localTs) {
          byId.set(item.id, item);
        } else if (remoteTs === localTs && typeof tieBreaker === 'function') {
          byId.set(item.id, tieBreaker(existing, item));
        }
      }
    }

    const result = [];
    for (const [id, item] of byId.entries()) {
      const deletedAt = tombstoneMap[id] || 0;
      const itemTs = getUpdatedAt(item);
      if (deletedAt > 0 && deletedAt >= itemTs) {
        continue;
      }
      result.push(item);
    }
    return result;
  }

  function formatSyncTimestamp(ts) {
    if (!ts) return 'nunca';
    try {
      return new Date(ts).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch (_) {
      return new Date(ts).toISOString();
    }
  }

  function updateBridgeSyncStatusUI(overrideText, mode) {
    if (!dom.bridgeSyncStatus) return;
    dom.bridgeSyncStatus.classList.remove('is-synced', 'is-error');
    if (overrideText) {
      dom.bridgeSyncStatus.textContent = overrideText;
      if (mode === 'synced') dom.bridgeSyncStatus.classList.add('is-synced');
      if (mode === 'error') dom.bridgeSyncStatus.classList.add('is-error');
      return;
    }
    if (state.isSyncing) {
      dom.bridgeSyncStatus.textContent = 'Sincronizando com a Ponte Local...';
      return;
    }
    if (state.lastSyncError) {
      dom.bridgeSyncStatus.textContent = 'Sync offline: ' + state.lastSyncError;
      dom.bridgeSyncStatus.classList.add('is-error');
      return;
    }
    if (state.lastSyncAt) {
      dom.bridgeSyncStatus.textContent = 'Última sincronização: ' + formatSyncTimestamp(state.lastSyncAt);
      dom.bridgeSyncStatus.classList.add('is-synced');
    } else {
      dom.bridgeSyncStatus.textContent = 'Última sincronização: nunca';
    }
  }

  async function syncWithBridge(options) {
    const opts = options || {};
    const manual = Boolean(opts.manual);
    if (state.isSyncing) {
      return { ok: false, skipped: true };
    }

    const cfg = opts.customCfg || state.settings;
    if (!manual && (!state.settings.bridgeEnabled || !state.settings.bridgeSyncEnabled)) {
      return { ok: false, skipped: true };
    }
    if (!normalizeBaseUrl(cfg.bridgeUrl) || !String(cfg.bridgeToken || '').trim()) {
      if (manual) {
        updateBridgeSyncStatusUI('Configure URL e Token Bearer da Ponte Local.', 'error');
      }
      return { ok: false, skipped: true };
    }

    state.isSyncing = true;
    state.lastSyncError = '';
    updateBridgeSyncStatusUI();

    try {
      const remoteRes = await callBridge('/sync', 'GET', undefined, cfg);
      const localPayloadBefore = sanitizePayloadForSync(state);
      const remotePayload = remoteRes && remoteRes.exists && remoteRes.data
        ? sanitizePayloadForSync(remoteRes.data)
        : null;

      let localChanged = false;

      if (remotePayload) {
        const mergedTombstones = {
          conversations: mergeTombstoneMap(localPayloadBefore.tombstones.conversations, remotePayload.tombstones.conversations),
          agents: mergeTombstoneMap(localPayloadBefore.tombstones.agents, remotePayload.tombstones.agents),
          memories: mergeTombstoneMap(localPayloadBefore.tombstones.memories, remotePayload.tombstones.memories),
          notes: mergeTombstoneMap(localPayloadBefore.tombstones.notes, remotePayload.tombstones.notes)
        };

        const mergedConversations = mergeEntityList(
          localPayloadBefore.conversations,
          remotePayload.conversations,
          mergedTombstones.conversations,
          (c) => Number(c.updatedAt) || 0,
          (a, b) => ((b.messages && b.messages.length) || 0) > ((a.messages && a.messages.length) || 0) ? b : a
        ).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));

        let mergedAgents = mergeEntityList(
          localPayloadBefore.agents,
          remotePayload.agents,
          mergedTombstones.agents,
          (a) => Number(a.updatedAt) || 0
        ).sort((a, b) => a.id.localeCompare(b.id));

        if (mergedAgents.length === 0) {
          mergedAgents = DEFAULT_AGENTS.map((a) => ({ ...a, updatedAt: 0 }));
        }

        const mergedMemories = mergeEntityList(
          localPayloadBefore.memories,
          remotePayload.memories,
          mergedTombstones.memories,
          (m) => Number(m.updatedAt) || 0
        ).sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));

        const mergedNotes = mergeEntityList(
          localPayloadBefore.notes,
          remotePayload.notes,
          mergedTombstones.notes,
          (n) => Number(n.updatedAt) || Number(n.createdAt) || 0
        ).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));

        const nextLocalCanonical = JSON.stringify({
          agents: mergedAgents,
          conversations: mergedConversations,
          memories: mergedMemories,
          notes: mergedNotes,
          tombstones: mergedTombstones
        });
        const prevLocalCanonical = JSON.stringify({
          agents: localPayloadBefore.agents,
          conversations: localPayloadBefore.conversations,
          memories: localPayloadBefore.memories,
          notes: localPayloadBefore.notes,
          tombstones: localPayloadBefore.tombstones
        });

        if (nextLocalCanonical !== prevLocalCanonical) {
          localChanged = true;
          state.tombstones = mergedTombstones;
          state.agents = mergedAgents;
          state.conversations = mergedConversations;

          if (!state.agents.some((a) => a.id === state.activeAgentId)) {
            state.activeAgentId = state.agents[0].id;
          }
          if (state.activeChatId && !state.conversations.some((c) => c.id === state.activeChatId)) {
            state.activeChatId = state.conversations[0] ? state.conversations[0].id : null;
          }

          saveTombstones();
          saveAgents();
          saveConversations();
          saveUi();

          if (window.DihMemory) {
            await window.DihMemory.importData({
              memories: mergedMemories,
              notes: mergedNotes
            });
            updateMemoryBadge();
          }

          renderAll();
          if (!dom.memoryModal.hidden) {
            renderMemoryList();
            renderNoteList();
          }
        }
      }

      const consolidated = sanitizePayloadForSync(state);
      const needsPush =
        !remotePayload ||
        JSON.stringify(consolidated) !== JSON.stringify(remotePayload);

      let syncedAt = Date.now();
      if (needsPush) {
        const pushRes = await callBridge(
          '/sync',
          'POST',
          { updatedAt: syncedAt, data: consolidated },
          cfg
        );
        if (pushRes && Number.isFinite(Number(pushRes.updatedAt))) {
          syncedAt = Number(pushRes.updatedAt);
        }
      }

      state.lastSyncAt = syncedAt;
      state.lastSyncError = '';
      saveSyncMeta();
      updateBridgeSyncStatusUI();

      if (manual) {
        showToast(localChanged ? 'Sincronização concluída (dados mesclados).' : 'Sincronização concluída.');
      }
      return { ok: true, localChanged, pushed: needsPush, updatedAt: syncedAt };
    } catch (err) {
      const msg = err && err.message ? err.message : 'Ponte Local indisponível';
      state.lastSyncError = msg;
      updateBridgeSyncStatusUI();
      if (manual) {
        showToast('Falha na sincronização: ' + msg);
      }
      return { ok: false, error: msg };
    } finally {
      state.isSyncing = false;
      updateBridgeSyncStatusUI();
    }
  }

  function scheduleAutoSync() {
    if (!state.settings.bridgeEnabled || !state.settings.bridgeSyncEnabled || !state.settings.bridgeToken) {
      return;
    }
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      if (!state.isStreaming) {
        syncWithBridge({ manual: false });
      }
    }, 3000);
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
    },

    async bridge_list_files(args) {
      if (!state.settings.bridgeEnabled) {
        return { status: 'error', result: 'Ponte Local desativada nas Configurações.' };
      }
      const subPath = String(args.path || '.').trim();
      const data = await callBridge('/files/list', 'POST', { path: subPath });
      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        return { status: 'done', result: 'Pasta vazia (' + (data.path || '.') + ').' };
      }
      const lines = items.slice(0, 80).map((it) => (it.type === 'dir' ? '[dir] ' : '[file] ') + it.path);
      return {
        status: 'done',
        result: 'Arquivos em ' + (data.path || '.') + ' (' + items.length + '):\n' + lines.join('\n')
      };
    },

    async bridge_read_file(args) {
      if (!state.settings.bridgeEnabled) {
        return { status: 'error', result: 'Ponte Local desativada nas Configurações.' };
      }
      const filePath = String(args.path || '').trim();
      if (!filePath) {
        return { status: 'error', result: 'Informe "path" do arquivo a ler.' };
      }
      const data = await callBridge('/files/read', 'POST', { path: filePath });
      const preview = String(data.content || '').slice(0, 3600);
      return {
        status: 'done',
        result: 'Conteúdo de ' + data.path + ' (' + data.size + ' bytes):\n' + preview
      };
    },

    async bridge_run_command(args, options) {
      if (!state.settings.bridgeEnabled) {
        return { status: 'error', result: 'Ponte Local desativada nas Configurações.' };
      }
      const command = String(args.command || '').trim();
      if (!command) {
        return { status: 'error', result: 'Informe "command" da allowlist para executar.' };
      }
      // Confirmação explícita obrigatória antes de disparar POST /cmd/run
      if (options && options.requireConfirm) {
        return {
          status: 'pending',
          result: 'Aguardando aprovação explícita para executar na Ponte Local: "' + command + '".'
        };
      }
      const data = await callBridge('/cmd/run', 'POST', { command });
      const output = [data.stdout, data.stderr].filter(Boolean).join('\n').trim() || '(sem saída)';
      return {
        status: data.ok ? 'done' : 'error',
        result: '$ ' + (data.command || command) + ' (exit ' + data.exitCode + ')\n' + output.slice(0, 3600)
      };
    },

    async bridge_write_file(args, options) {
      if (!state.settings.bridgeEnabled) {
        return { status: 'error', result: 'Ponte Local desativada nas Configurações.' };
      }
      const filePath = String(args.path || '').trim();
      if (!filePath) {
        return { status: 'error', result: 'Informe "path" do arquivo a gravar.' };
      }
      if (typeof args.content !== 'string') {
        return { status: 'error', result: 'Informe "content" (texto UTF-8) para gravar.' };
      }
      // Confirmação explícita obrigatória com diff visual via POST /files/preview-write
      if (options && options.requireConfirm) {
        const preview = await callBridge('/files/preview-write', 'POST', {
          path: filePath,
          content: args.content
        });
        const diff = computeSimpleLineDiff(preview.previousContent || '', args.content, preview.path, Boolean(preview.exists));
        return {
          status: 'pending',
          diff,
          result: preview.exists
            ? 'Prévia de alteração em "' + preview.path + '" (' + preview.size + ' bytes). Revise o diff antes de gravar.'
            : 'Prévia de novo arquivo "' + preview.path + '" (' + preview.size + ' bytes). Confirme para gravar.'
        };
      }
      const written = await callBridge('/files/write', 'POST', {
        path: filePath,
        content: args.content
      });
      return {
        status: 'done',
        result: (written.created ? 'Arquivo criado: ' : 'Arquivo atualizado: ') + written.path + ' (' + written.size + ' bytes).'
      };
    },

    async bridge_mkdir(args, options) {
      if (!state.settings.bridgeEnabled) {
        return { status: 'error', result: 'Ponte Local desativada nas Configurações.' };
      }
      const dirPath = String(args.path || '').trim();
      if (!dirPath) {
        return { status: 'error', result: 'Informe "path" da pasta a criar.' };
      }
      // Confirmação explícita obrigatória antes de disparar POST /files/mkdir
      if (options && options.requireConfirm) {
        return {
          status: 'pending',
          result: 'Aguardando aprovação explícita para criar pasta na Ponte Local: "' + dirPath + '".'
        };
      }
      const created = await callBridge('/files/mkdir', 'POST', { path: dirPath });
      return {
        status: 'done',
        result: 'Pasta criada: ' + created.path
      };
    },

    async generate_local_image(args, options) {
      if (!state.settings.localImageEnabled) {
        return { status: 'error', result: 'Imagem Local desativada nas Configurações.' };
      }
      if (!window.DihMediaLocal) {
        return { status: 'error', result: 'Módulo media-local.js indisponível.' };
      }
      const prompt = String(args.prompt || '').trim();
      if (!prompt) {
        return { status: 'error', result: 'Informe "prompt" para gerar a imagem.' };
      }
      const generated = await window.DihMediaLocal.generateLocalImage(
        prompt,
        {
          engine: state.settings.localImageEngine,
          url: state.settings.localImageUrl,
          width: state.settings.localImageWidth,
          height: state.settings.localImageHeight,
          steps: state.settings.localImageSteps
        },
        options && options.signal
      );
      const mediaId = generateId('med');
      const mediaMeta = {
        id: mediaId,
        kind: 'image',
        filename: generated.filename,
        engine: generated.engine,
        prompt: prompt.slice(0, 240),
        storagePath: '',
        comfyFilename: generated.comfyFilename || '',
        comfySubfolder: generated.comfySubfolder || '',
        comfyType: generated.comfyType || 'output',
        mimeType: generated.mimeType || 'image/png'
      };
      persistGeneratedMedia(mediaMeta, generated.blob || null, generated.dataUrl);
      return {
        status: 'done',
        media: mediaMeta,
        result: 'Imagem gerada (' + generated.width + 'x' + generated.height + ' · ' + generated.engine + ').'
      };
    },

    async generate_local_video(args, options) {
      if (!state.settings.localVideoEnabled) {
        return { status: 'error', result: 'Vídeo Local desativado nas Configurações.' };
      }
      if (!window.DihMediaLocal) {
        return { status: 'error', result: 'Módulo media-local.js indisponível.' };
      }
      const prompt = String(args.prompt || '').trim();
      if (!prompt) {
        return { status: 'error', result: 'Informe "prompt" para gerar o vídeo.' };
      }
      const generated = await window.DihMediaLocal.generateLocalVideo(
        prompt,
        {
          url: state.settings.localVideoUrl,
          workflowJson: state.settings.localVideoWorkflow
        },
        { signal: options && options.signal }
      );
      const mediaId = generateId('med');
      const mediaMeta = {
        id: mediaId,
        kind: 'video',
        filename: generated.filename,
        engine: generated.engine,
        prompt: prompt.slice(0, 240),
        storagePath: '',
        comfyFilename: generated.comfyFilename || generated.filename || '',
        comfySubfolder: generated.comfySubfolder || '',
        comfyType: generated.comfyType || 'output',
        mimeType: generated.mimeType || 'video/mp4'
      };
      persistGeneratedMedia(mediaMeta, generated.blob || null, generated.blobUrl);
      return {
        status: 'done',
        media: mediaMeta,
        result: 'Vídeo gerado via ' + generated.engine + ' (' + generated.filename + ').'
      };
    },

    async delegate_to_agent(args, options) {
      if (!state.orchestratorMode) {
        return { status: 'error', result: 'Modo Orquestrador está desativado na barra do composer.' };
      }
      const rawName = String((args && (args.agentName || args.agent)) || '').trim();
      const task = String((args && (args.task || args.prompt)) || '').trim();
      if (!rawName || !task) {
        return { status: 'error', result: 'Informe "agentName" e "task" para delegar.' };
      }

      const norm = rawName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      // 1) Mídia Local (ComfyUI / Forge /imagem e /video)
      if (norm.includes('midia') || norm.includes('comfy') || norm.includes('imagem') || norm.includes('video')) {
        const wantsVideo = /\b(v[ií]deo|animac|clip|mp4|motion)\b/i.test(rawName + ' ' + task);
        const subRes = wantsVideo
          ? await SAFE_TOOLS.generate_local_video({ prompt: task }, options)
          : await SAFE_TOOLS.generate_local_image({ prompt: task }, options);
        return {
          ...subRes,
          result: '🤖 M acionou → Mídia Local\n\n' + (subRes.result || '')
        };
      }

      // 2) Documentos / RAG Local
      if (norm.includes('doc') || norm.includes('rag') || norm.includes('memoria')) {
        const parts = [];
        if (state.pendingDocs.length > 0 && window.DihDocsLocal) {
          const hits = window.DihDocsLocal.retrieveRelevantChunks(task, state.pendingDocs, 4);
          for (const h of hits) {
            parts.push('[Documento: ' + h.fileName + ' • Trecho ' + (h.index + 1) + ']\n' + h.content);
          }
        }
        if (window.DihMemory) {
          const memRes = window.DihMemory.searchRelevantContext(task, { maxMemories: 4, maxChunks: 3 });
          for (const m of memRes.memories || []) {
            parts.push('[Memória: ' + m.title + '] ' + m.content);
          }
          for (const c of memRes.chunks || []) {
            parts.push('[RAG: ' + c.docName + ' #' + (c.chunkIndex + 1) + ']\n' + c.text);
          }
        }
        return {
          status: 'done',
          result: '🤖 M acionou → Documentos/RAG\n\n' + (parts.length ? parts.join('\n\n') : 'Nenhum trecho relevante encontrado nos documentos locais.')
        };
      }

      // 3) Ponte Local (dih-bridge.mjs)
      if (norm.includes('ponte') || norm.includes('bridge')) {
        if (!state.settings.bridgeEnabled) {
          return { status: 'error', result: '🤖 M acionou → Ponte Local\n\nPonte Local desativada nas Configurações.' };
        }
        const pathMatch = task.match(/([a-zA-Z0-9._/-]+\.(?:js|mjs|ts|json|md|txt|html|css|py|bat))/);
        const subRes = pathMatch
          ? await SAFE_TOOLS.bridge_read_file({ path: pathMatch[1] })
          : await SAFE_TOOLS.bridge_list_files({ path: '.' });
        return {
          ...subRes,
          result: '🤖 M acionou → Ponte Local\n\n' + (subRes.result || '')
        };
      }

      // 4) Agentes especialistas (Arquiteto Dev, IA Local, Revisor ou agente customizado)
      const specialist = state.agents.find((a) => {
        const an = a.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return an === norm || an.includes(norm) || norm.includes(an);
      });
      if (!specialist) {
        return { status: 'error', result: 'Agente especialista "' + rawName + '" não encontrado.' };
      }

      let output = '';
      await streamLocalAI({
        messages: [{ role: 'user', content: task, images: [] }],
        agent: specialist,
        extraMessages: [],
        signal: options && options.signal,
        onToken: (delta) => {
          if (delta) output += delta;
        }
      });

      return {
        status: 'done',
        result: '🤖 M acionou → ' + specialist.name + '\n\n' + (output.trim() || '(sem resposta)')
      };
    }
  };

  function computeSimpleLineDiff(oldText, newText, filePath, exists) {
    const MAX_DIFF_LINES = 120;
    const newLines = String(newText || '').replace(/\r\n/g, '\n').split('\n');

    if (!exists) {
      const sliced = newLines.slice(0, MAX_DIFF_LINES).map((line) => ({ type: 'add', text: '+ ' + line }));
      return {
        path: filePath,
        exists: false,
        truncated: newLines.length > MAX_DIFF_LINES,
        lines: sliced
      };
    }

    const oldLines = String(oldText || '').replace(/\r\n/g, '\n').split('\n');
    const diffLines = [];

    // Diff linha a linha com lookahead leve para manter performance em arquivos grandes
    let i = 0;
    let j = 0;
    while ((i < oldLines.length || j < newLines.length) && diffLines.length < MAX_DIFF_LINES) {
      if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
        // Inclui contexto apenas se adjacente a uma alteração
        if (diffLines.length > 0 && diffLines[diffLines.length - 1].type !== 'ctx') {
          diffLines.push({ type: 'ctx', text: '  ' + oldLines[i] });
        }
        i++;
        j++;
        continue;
      }

      // Procura correspondência próxima (janela de 6 linhas)
      let matchInNew = -1;
      for (let k = j + 1; k < Math.min(newLines.length, j + 7); k++) {
        if (i < oldLines.length && oldLines[i] === newLines[k]) {
          matchInNew = k;
          break;
        }
      }
      let matchInOld = -1;
      for (let k = i + 1; k < Math.min(oldLines.length, i + 7); k++) {
        if (j < newLines.length && oldLines[k] === newLines[j]) {
          matchInOld = k;
          break;
        }
      }

      if (matchInNew !== -1 && (matchInOld === -1 || matchInNew - j <= matchInOld - i)) {
        while (j < matchInNew && diffLines.length < MAX_DIFF_LINES) {
          diffLines.push({ type: 'add', text: '+ ' + newLines[j++] });
        }
      } else if (matchInOld !== -1) {
        while (i < matchInOld && diffLines.length < MAX_DIFF_LINES) {
          diffLines.push({ type: 'del', text: '- ' + oldLines[i++] });
        }
      } else {
        if (i < oldLines.length && diffLines.length < MAX_DIFF_LINES) {
          diffLines.push({ type: 'del', text: '- ' + oldLines[i++] });
        }
        if (j < newLines.length && diffLines.length < MAX_DIFF_LINES) {
          diffLines.push({ type: 'add', text: '+ ' + newLines[j++] });
        }
      }
    }

    if (diffLines.length === 0) {
      diffLines.push({ type: 'ctx', text: '  (sem alterações de conteúdo)' });
    }

    return {
      path: filePath,
      exists: true,
      truncated: i < oldLines.length || j < newLines.length,
      lines: diffLines
    };
  }

  async function executeToolCall(tc, signal) {
    const handler = SAFE_TOOLS[tc.tool];
    if (!handler) {
      tc.status = 'error';
      tc.result = 'Ferramenta desconhecida ou não permitida: ' + tc.tool;
      return tc;
    }
    try {
      const mustConfirm =
        tc.tool === 'bridge_run_command' ||
        tc.tool === 'bridge_write_file' ||
        tc.tool === 'bridge_mkdir' ||
        (tc.tool === 'save_memory' && state.settings.confirmToolActions);
      const out = await handler(tc.args || {}, { requireConfirm: mustConfirm, signal });
      tc.status = out.status || 'done';
      tc.result = out.result || '';
      if (out.noteId) tc.noteId = out.noteId;
      if (out.diff) tc.diff = out.diff;
      if (out.media) tc._media = out.media;
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      tc.status = 'error';
      tc.result = 'Falha ao executar ' + tc.tool + ': ' + (err && err.message ? err.message : 'erro interno');
    }
    return tc;
  }

  /* ========================================================================
     Multimodalidade (Compressão Canvas), Estúdio de Código & Modo Equipe
     ======================================================================== */

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Arquivo não é uma imagem válida.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagem corrompida ou não suportada.'));
        img.onload = () => {
          const maxDim = 1280;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

          // Thumbnail leve (max 160px) para persistência segura no localStorage
          const thumbMax = 160;
          const tRatio = Math.min(thumbMax / w, thumbMax / h, 1);
          const tw = Math.max(1, Math.round(w * tRatio));
          const th = Math.max(1, Math.round(h * tRatio));
          const tCanvas = document.createElement('canvas');
          tCanvas.width = tw;
          tCanvas.height = th;
          tCanvas.getContext('2d').drawImage(canvas, 0, 0, tw, th);
          const thumbUrl = tCanvas.toDataURL('image/jpeg', 0.65);

          resolve({
            id: generateId('img'),
            name: String(file.name || 'imagem.jpg').slice(0, 80),
            dataUrl,
            base64,
            thumbUrl
          });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  async function addPendingImages(fileList) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f && f.type && f.type.startsWith('image/'));
    if (files.length === 0) return;

    for (const file of files) {
      if (state.pendingImages.length >= 4) {
        showToast('Máximo de 4 imagens por mensagem.');
        break;
      }
      try {
        const compressed = await compressImageFile(file);
        state.pendingImages.push(compressed);
      } catch (err) {
        showToast('Erro ao processar imagem: ' + (err && err.message ? err.message : 'formato inválido'));
      }
    }

    renderImagePreviews();
    updateSendButtonState();
  }

  function renderImagePreviews() {
    dom.imagePreviewStrip.textContent = '';
    if (state.pendingImages.length === 0) {
      dom.imagePreviewStrip.hidden = true;
      return;
    }

    dom.imagePreviewStrip.hidden = false;
    for (const img of state.pendingImages) {
      const chip = document.createElement('div');
      chip.className = 'image-preview-chip';

      const el = document.createElement('img');
      el.src = img.thumbUrl || img.dataUrl;
      el.alt = img.name;

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'image-preview-remove';
      rm.dataset.removePendingImg = img.id;
      rm.setAttribute('aria-label', 'Remover ' + img.name);
      rm.textContent = '×';

      chip.appendChild(el);
      chip.appendChild(rm);
      dom.imagePreviewStrip.appendChild(chip);
    }
  }

  function clearPendingImages() {
    state.pendingImages = [];
    renderImagePreviews();
  }

  /* ========================================================================
     Documentos Locais Anexados no Chat (v1.8.0: TXT, MD e PDF)
     ======================================================================== */

  async function handleAttachDocFiles(fileList) {
    if (!window.DihDocsLocal || !fileList || fileList.length === 0) return;
    let added = 0;

    for (const file of Array.from(fileList)) {
      if (state.pendingDocs.length >= 6) {
        showToast('Máximo de 6 documentos anexados simultaneamente.');
        break;
      }
      try {
        const processed = await window.DihDocsLocal.processAttachedFile(file);
        state.pendingDocs.push({ ...processed, savedToMemory: false });
        added++;
      } catch (err) {
        showToast(err && err.message ? err.message : 'Não foi possível ler o documento.');
      }
    }

    if (added > 0) {
      renderAttachedDocsBar();
      updateSendButtonState();
      showToast(added === 1 ? 'Documento anexado para RAG local.' : added + ' documentos anexados para RAG local.');
    }
  }

  function renderAttachedDocsBar() {
    if (!dom.attachedDocsBar) return;
    dom.attachedDocsBar.innerHTML = '';
    if (state.pendingDocs.length === 0) {
      dom.attachedDocsBar.hidden = true;
      return;
    }

    dom.attachedDocsBar.hidden = false;
    for (const doc of state.pendingDocs) {
      const chip = document.createElement('div');
      chip.className = 'doc-chip';

      const extBadge = document.createElement('span');
      extBadge.className = 'doc-chip-ext';
      extBadge.textContent = (doc.ext || 'txt').toUpperCase();

      const nameEl = document.createElement('span');
      nameEl.className = 'doc-chip-name';
      nameEl.textContent = doc.fileName;
      nameEl.title = doc.fileName;

      const sizeStr = window.DihDocsLocal ? window.DihDocsLocal.formatFileSize(doc.size) : '';
      const metaEl = document.createElement('span');
      metaEl.className = 'doc-chip-meta';
      metaEl.textContent = sizeStr + ' · ' + doc.chunks.length + (doc.chunks.length === 1 ? ' trecho' : ' trechos');

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'doc-chip-save' + (doc.savedToMemory ? ' is-saved' : '');
      saveBtn.dataset.savePendingDoc = doc.id;
      saveBtn.disabled = Boolean(doc.savedToMemory);
      saveBtn.title = 'Salvar texto extraído na Memória RAG permanente';
      saveBtn.textContent = doc.savedToMemory ? 'No RAG ✓' : '+ RAG';

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'doc-chip-remove';
      rmBtn.dataset.removePendingDoc = doc.id;
      rmBtn.setAttribute('aria-label', 'Remover ' + doc.fileName);
      rmBtn.textContent = '×';

      chip.appendChild(extBadge);
      chip.appendChild(nameEl);
      chip.appendChild(metaEl);
      chip.appendChild(saveBtn);
      chip.appendChild(rmBtn);
      dom.attachedDocsBar.appendChild(chip);
    }
  }

  async function savePendingDocToMemory(docId) {
    if (!window.DihMemory) return;
    const doc = state.pendingDocs.find((d) => d.id === docId);
    if (!doc || doc.savedToMemory) return;
    try {
      await window.DihMemory.addDocument(doc.fileName, doc.rawText, 'text/plain');
      doc.savedToMemory = true;
      renderAttachedDocsBar();
      updateMemoryBadge();
      if (!dom.memoryModal.hidden) renderDocList();
      showToast('"' + doc.fileName + '" salvo na Memória RAG permanente.');
    } catch (err) {
      showToast(err && err.message ? err.message : 'Erro ao salvar documento na Memória RAG.');
    }
  }

  function downloadCodeSnippet(code, lang) {
    const extMap = {
      html: 'html', htm: 'html', css: 'css', js: 'js', javascript: 'js',
      ts: 'ts', typescript: 'ts', py: 'py', python: 'py', json: 'json',
      md: 'md', markdown: 'md', svg: 'svg', sh: 'sh', bash: 'sh',
      sql: 'sql', xml: 'xml', yaml: 'yaml', yml: 'yml', txt: 'txt'
    };
    const ext = extMap[(lang || '').toLowerCase()] || 'txt';
    const blob = new Blob([String(code || '')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'snippet-' + Date.now().toString(36) + '.' + ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Snippet baixado (.' + ext + ').');
  }

  function openCodePreview(code, lang) {
    const normalizedLang = (lang || 'html').toLowerCase();
    dom.codePreviewTitle.textContent = 'Visualizar ' + normalizedLang.toUpperCase();

    let srcdoc = String(code || '');
    if (normalizedLang === 'svg') {
      srcdoc =
        '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' +
        'html,body{margin:0;padding:16px;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;box-sizing:border-box;}' +
        'svg{max-width:100%;height:auto;}' +
        '</style></head><body>' + srcdoc + '</body></html>';
    }

    // iframe possui sandbox="allow-scripts" (sem allow-same-origin) para isolamento total
    dom.codePreviewFrame.srcdoc = srcdoc;
    openModal(dom.codePreviewModal);
  }

  function closeCodePreview() {
    dom.codePreviewFrame.srcdoc = '';
    closeModal(dom.codePreviewModal);
  }

  function getTeamChain() {
    const MAX_TEAM_TURNS = 3;
    const chain = [];
    for (const id of state.teamAgentIds.slice(0, MAX_TEAM_TURNS)) {
      if (!id) continue;
      const found = state.agents.find((a) => a.id === id);
      if (found) chain.push(found);
    }
    if (chain.length === 0) {
      chain.push(getActiveAgent());
    }
    return chain.slice(0, MAX_TEAM_TURNS);
  }

  function renderTeamSelectors() {
    const slots = [dom.teamSlot1, dom.teamSlot2, dom.teamSlot3];
    slots.forEach((selectEl, idx) => {
      if (!selectEl) return;
      selectEl.textContent = '';

      if (idx > 0) {
        const noneOpt = document.createElement('option');
        noneOpt.value = '';
        noneOpt.textContent = '— Nenhum —';
        selectEl.appendChild(noneOpt);
      }

      for (const agent of state.agents) {
        const opt = document.createElement('option');
        opt.value = agent.id;
        opt.textContent = agent.icon + ' ' + agent.name;
        selectEl.appendChild(opt);
      }

      const desired = state.teamAgentIds[idx] || '';
      if (desired && state.agents.some((a) => a.id === desired)) {
        selectEl.value = desired;
      } else if (idx === 0 && state.agents[0]) {
        selectEl.value = state.agents[0].id;
        state.teamAgentIds[0] = state.agents[0].id;
      } else {
        selectEl.value = '';
      }
    });

    dom.teamModeBtn.classList.toggle('active', state.teamMode);
    dom.teamModeBtn.setAttribute('aria-pressed', String(state.teamMode));
    dom.teamModeBar.hidden = !state.teamMode;
  }

  function formatApiMessage(msg, isOllama) {
    const imgs = Array.isArray(msg.images) ? msg.images : [];
    const resolvedImgs = imgs
      .map((im) => sessionImageMap.get(im.id) || (im.thumbUrl ? { dataUrl: im.thumbUrl, base64: im.thumbUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '') } : null))
      .filter(Boolean);

    if (resolvedImgs.length === 0) {
      return { role: msg.role, content: msg.content };
    }

    if (isOllama) {
      return {
        role: msg.role,
        content: msg.content || 'Analise a imagem enviada.',
        images: resolvedImgs.map((im) => im.base64)
      };
    }

    // OpenAI-Compatible / LM Studio multimodal format
    const parts = [];
    if (msg.content) {
      parts.push({ type: 'text', text: msg.content });
    } else {
      parts.push({ type: 'text', text: 'Analise a imagem enviada.' });
    }
    for (const im of resolvedImgs) {
      parts.push({ type: 'image_url', image_url: { url: im.dataUrl } });
    }
    return { role: msg.role, content: parts };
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

    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    const queryText = lastUserMsg ? lastUserMsg.content : '';

    // Injeta apenas memórias ativas e chunks RAG mais relevantes
    if (cfg.ragEnabled && window.DihMemory) {
      const ragBlock = window.DihMemory.buildContextPrompt(queryText, {
        maxMemories: 5,
        maxChunks: 4
      });
      if (ragBlock) systemParts.push(ragBlock);
    }

    // Injeta trechos mais relevantes dos documentos anexados diretamente no chat (TXT, MD, PDF)
    if (state.pendingDocs.length > 0 && window.DihDocsLocal) {
      const docsBlock = window.DihDocsLocal.buildAttachedDocsPrompt(queryText, state.pendingDocs, 4);
      if (docsBlock) systemParts.push(docsBlock);
    }

    if (cfg.toolsEnabled) {
      systemParts.push(buildToolsSystemInstruction());
    }

    const isOllama = cfg.provider === 'ollama';
    const apiMessages = [];
    if (systemParts.length > 0) {
      apiMessages.push({ role: 'system', content: systemParts.join('\n\n') });
    }
    const recent = messages.slice(-cfg.contextLimit);
    for (const msg of recent) {
      apiMessages.push(formatApiMessage(msg, isOllama));
    }
    if (Array.isArray(extraMessages)) {
      for (const em of extraMessages) {
        apiMessages.push(em);
      }
    }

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
     Fluxo de Envio, Streaming, Modo Equipe, Ferramentas e Retry
     ======================================================================== */

  async function runSingleAgentTurn({ chat, agent, historyForApi, extraMessages, signal }) {
    const assistantMsg = {
      id: generateId('msg'),
      role: 'assistant',
      content: '',
      thinking: '',
      thinkingMs: 0,
      toolCalls: [],
      images: [],
      media: [],
      agentId: agent.id,
      agentName: agent.name,
      agentIcon: agent.icon,
      model: state.settings.model,
      createdAt: Date.now()
    };

    chat.messages.push(assistantMsg);
    chat.updatedAt = Date.now();
    saveConversations();
    renderMessages();
    scrollToBottom(true);

    const msgEl = dom.messagesList.querySelector('[data-msg-id="' + assistantMsg.id + '"] .md-content');
    let rafPending = false;
    let thinkingStartTs = 0;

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

    const handleToken = (deltaContent, deltaThinking) => {
      const now = performance.now();
      if (deltaThinking) {
        if (!thinkingStartTs) thinkingStartTs = now;
        assistantMsg.thinking += deltaThinking;
        assistantMsg.thinkingMs = Math.max(100, Math.round(now - thinkingStartTs));
      }
      if (deltaContent) {
        if (!thinkingStartTs && deltaContent.includes('<think>')) {
          thinkingStartTs = now;
        }
        assistantMsg.content += deltaContent;
        if (thinkingStartTs && assistantMsg.content.includes('</think>') && !assistantMsg.thinkingMs) {
          assistantMsg.thinkingMs = Math.max(100, Math.round(now - thinkingStartTs));
        } else if (thinkingStartTs && assistantMsg.content.includes('<think>') && !assistantMsg.content.includes('</think>')) {
          assistantMsg.thinkingMs = Math.max(100, Math.round(now - thinkingStartTs));
        }
      }
      scheduleStreamRender();
    };

    await streamLocalAI({
      messages: historyForApi,
      agent,
      extraMessages,
      signal,
      onToken: handleToken
    });

    // Execução segura de blocos <tool_call>{...}</tool_call> quando habilitado
    if (state.settings.toolsEnabled && !signal.aborted) {
      const parsedCalls = parseToolCalls(assistantMsg.content);
      if (parsedCalls.length > 0) {
        const executedResults = [];
        let hasImmediateFeedback = false;

        for (const tc of parsedCalls) {
          await executeToolCall(tc, signal);
          if (tc._media) {
            assistantMsg.media.push(tc._media);
            delete tc._media;
          }
          assistantMsg.toolCalls.push(tc);
          if (tc.status === 'done' || tc.status === 'error') {
            hasImmediateFeedback = true;
            executedResults.push('[' + tc.tool + '] ' + tc.result);
          }
        }

        const cleanProse = stripToolCallTags(assistantMsg.content);
        assistantMsg.content = cleanProse;

        if (hasImmediateFeedback && !signal.aborted) {
          const followUpPrefix = cleanProse ? cleanProse + '\n\n' : '';
          let followUpText = '';
          if (msgEl) renderAssistantMessageBody(msgEl, assistantMsg, true);

          await streamLocalAI({
            messages: historyForApi,
            agent,
            signal,
            extraMessages: [
              ...(Array.isArray(extraMessages) ? extraMessages : []),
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

    if (!assistantMsg.content && !assistantMsg.thinking && assistantMsg.toolCalls.length === 0) {
      assistantMsg.content = '_O modelo retornou uma resposta vazia._';
    }

    return assistantMsg;
  }

  /* ========================================================================
     Voz Nativa (STT & TTS · Web Speech API, zero dependências)
     ======================================================================== */

  function sanitizeTextForSpeech(rawText) {
    let text = String(rawText || '');
    if (!text) return '';

    // 1. Remove blocos de raciocínio e chamadas de ferramentas
    text = text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, ' ');
    text = text.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, ' ');

    // 2. Substitui blocos de código cercados por aviso falado
    text = text.replace(/```[\s\S]*?(?:```|$)/g, ' bloco de código omitido. ');

    // 3. Converte links Markdown [texto](url) em apenas texto e remove URLs brutas
    text = text.replace(/\[([^\]]+)\]\((?:[^)\s]+)\)/g, '$1');
    text = text.replace(/https?:\/\/[^\s<>)]+/gi, ' ');

    // 4. Remove inline code backticks e marcadores Markdown
    text = text.replace(/`([^`]+)`/g, '$1');
    text = text.replace(/^#{1,6}\s+/gm, '');
    text = text.replace(/^>\s?/gm, '');
    text = text.replace(/^[-*+]\s+/gm, '');
    text = text.replace(/^\d+\.\s+/gm, '');
    text = text.replace(/^([-*_])\1{2,}$/gm, ' ');
    text = text.replace(/(\*\*|__|~~|\*|_)/g, '');

    // 5. Normaliza espaços
    return text.replace(/\s+/g, ' ').trim();
  }

  function loadTtsVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      // Prioriza vozes pt-BR e português no topo
      state.availableVoices = [...voices].sort((a, b) => {
        const aPtBr = (a.lang || '').toLowerCase() === 'pt-br' ? 2 : ((a.lang || '').toLowerCase().startsWith('pt') ? 1 : 0);
        const bPtBr = (b.lang || '').toLowerCase() === 'pt-br' ? 2 : ((b.lang || '').toLowerCase().startsWith('pt') ? 1 : 0);
        if (aPtBr !== bPtBr) return bPtBr - aPtBr;
        return (a.name || '').localeCompare(b.name || '');
      });
      populateTtsVoiceSelect();
    } catch (_) {
      // Ignora falhas de acesso em ambientes restritos
    }
  }

  function populateTtsVoiceSelect() {
    if (!dom.ttsVoiceSelect) return;
    const selectedURI = state.settings.ttsVoiceURI || '';
    dom.ttsVoiceSelect.textContent = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = state.availableVoices.length > 0 ? 'Automática (prioriza pt-BR)' : 'Padrão do navegador';
    dom.ttsVoiceSelect.appendChild(defaultOpt);

    for (const v of state.availableVoices) {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = v.name + ' (' + v.lang + ')';
      if (v.voiceURI === selectedURI) opt.selected = true;
      dom.ttsVoiceSelect.appendChild(opt);
    }
  }

  function updateSpeakingButtons() {
    if (!dom.messagesList) return;
    dom.messagesList.querySelectorAll('[data-speak-message]').forEach((btn) => {
      const isThis = Boolean(state.speakingMsgId && btn.dataset.speakMessage === state.speakingMsgId);
      btn.classList.toggle('is-speaking', isThis);
      btn.textContent = isThis ? 'Parar' : 'Ouvir';
    });
  }

  function stopSpeaking() {
    if (window.DihMediaLocal) {
      window.DihMediaLocal.stopLocalAudio();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {
        // Ignora erro ao cancelar fala
      }
    }
    state.speakingMsgId = null;
    updateSpeakingButtons();
  }

  async function speakMessage(msgId, rawText) {
    // Se já está lendo esta mensagem, apenas para
    if (state.speakingMsgId && state.speakingMsgId === msgId) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    const clean = sanitizeTextForSpeech(rawText);
    if (!clean) {
      showToast('Nada legível para reproduzir em voz alta.');
      return;
    }

    // 1. Tenta Voz de IA Local (Piper / OpenAI Speech API) se ativada
    if (state.settings.localTtsEnabled && window.DihMediaLocal) {
      state.speakingMsgId = msgId;
      updateSpeakingButtons();
      try {
        await window.DihMediaLocal.speakWithLocalTTS(
          clean,
          {
            url: state.settings.localTtsUrl,
            voice: state.settings.localTtsVoice,
            rate: state.settings.ttsRate
          },
          {
            onEnd: () => {
              if (state.speakingMsgId === msgId) {
                state.speakingMsgId = null;
                updateSpeakingButtons();
              }
            }
          }
        );
        return;
      } catch (_) {
        // Fallback automático para speechSynthesis nativo se servidor local estiver offline
        if (state.speakingMsgId === msgId) {
          state.speakingMsgId = null;
          updateSpeakingButtons();
        }
        showToast('Voz local offline — usando voz nativa do navegador.');
      }
    }

    // 2. Fallback nativo: window.speechSynthesis
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Leitura em voz alta (TTS) não suportada neste navegador.');
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = clampNumber(state.settings.ttsRate, 0.8, 1.5, 1.0);
      utter.lang = state.settings.voiceLang || 'pt-BR';

      if (state.availableVoices.length === 0) loadTtsVoices();
      const chosenVoice = state.settings.ttsVoiceURI
        ? state.availableVoices.find((v) => v.voiceURI === state.settings.ttsVoiceURI)
        : state.availableVoices.find((v) => (v.lang || '').toLowerCase() === 'pt-br') ||
          state.availableVoices.find((v) => (v.lang || '').toLowerCase().startsWith('pt'));

      if (chosenVoice) {
        utter.voice = chosenVoice;
        utter.lang = chosenVoice.lang;
      }

      state.speakingMsgId = msgId;
      updateSpeakingButtons();

      const finish = () => {
        if (state.speakingMsgId === msgId) {
          state.speakingMsgId = null;
          updateSpeakingButtons();
        }
      };
      utter.onend = finish;
      utter.onerror = finish;

      window.speechSynthesis.speak(utter);
    } catch (_) {
      state.speakingMsgId = null;
      updateSpeakingButtons();
      showToast('Não foi possível iniciar a leitura em voz alta.');
    }
  }

  function getSpeechRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function updateListeningUI(listening) {
    state.isListening = listening;
    if (!dom.voiceInputBtn) return;
    dom.voiceInputBtn.classList.toggle('is-listening', listening);
    dom.voiceInputBtn.setAttribute('aria-pressed', String(listening));
    dom.voiceInputBtn.title = listening ? 'Ouvindo... clique para parar' : 'Entrada por voz (STT)';
  }

  function stopVoiceInput() {
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      try {
        state.mediaRecorder.stop();
      } catch (_) {
        // Ignora erro se já encerrado
      }
    }
    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch (_) {
        // Ignora erro se já encerrado
      }
    }
    updateListeningUI(false);
  }

  async function startWhisperRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      state.mediaStream = stream;
      state.mediaRecorder = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const tracks = state.mediaStream ? state.mediaStream.getTracks() : [];
        tracks.forEach((t) => t.stop());
        state.mediaStream = null;
        state.mediaRecorder = null;
        updateListeningUI(false);

        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        showToast('Transcrevendo áudio no Whisper local...');
        try {
          const res = await window.DihMediaLocal.transcribeWithLocalWhisper(blob, {
            url: state.settings.localSttUrl,
            model: state.settings.localSttModel,
            lang: state.settings.voiceLang
          });
          const transcript = (res && res.text) ? res.text.trim() : '';
          if (transcript) {
            const basePrefix = dom.messageInput.value.trim();
            dom.messageInput.value = basePrefix ? basePrefix + ' ' + transcript : transcript;
            autoResizeTextarea();
            updateSendButtonState();
            if (state.settings.voiceAutoSend && !state.isStreaming) {
              sendMessage();
            }
          } else {
            showToast('Whisper não retornou texto.');
          }
        } catch (_) {
          showToast('Whisper local offline — use novamente para fallback nativo.');
        }
      };

      recorder.start();
      updateListeningUI(true);
      showToast('Gravando áudio (Whisper local)... clique no microfone para parar.');
      return true;
    } catch (_) {
      return false;
    }
  }

  async function toggleVoiceInput() {
    if (state.isListening) {
      stopVoiceInput();
      return;
    }

    // Cancela qualquer TTS em andamento ao ativar o microfone
    stopSpeaking();

    // Tenta Whisper local (MediaRecorder) quando habilitado; fallback automático para Web Speech API
    if (state.settings.localSttEnabled && window.DihMediaLocal) {
      const started = await startWhisperRecording();
      if (started) return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('Entrada por voz (STT) não suportada neste navegador.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = state.settings.voiceLang || 'pt-BR';
      rec.interimResults = true;
      rec.continuous = false;

      const basePrefix = dom.messageInput.value.trim();
      let finalTranscript = '';

      rec.onstart = () => {
        updateListeningUI(true);
      };

      rec.onresult = (event) => {
        let interim = '';
        finalTranscript = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0] ? event.results[i][0].transcript : '';
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interim += piece;
          }
        }
        const combined = (finalTranscript + interim).trim();
        dom.messageInput.value = basePrefix ? (combined ? basePrefix + ' ' + combined : basePrefix) : combined;
        autoResizeTextarea();
        updateSendButtonState();
      };

      rec.onerror = (event) => {
        const code = event && event.error ? event.error : '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showToast('Permissão de microfone negada pelo navegador.');
        } else if (code === 'no-speech') {
          showToast('Nenhuma fala detectada no microfone.');
        } else if (code && code !== 'aborted') {
          showToast('Erro no reconhecimento de voz (' + code + ').');
        }
        updateListeningUI(false);
      };

      rec.onend = () => {
        state.recognition = null;
        updateListeningUI(false);
        const textToSend = dom.messageInput.value.trim();
        if (state.settings.voiceAutoSend && finalTranscript.trim() && textToSend && !state.isStreaming) {
          sendMessage();
        }
      };

      state.recognition = rec;
      rec.start();
    } catch (_) {
      state.recognition = null;
      updateListeningUI(false);
      showToast('Não foi possível iniciar o microfone.');
    }
  }

  function initVoiceCapabilities() {
    if (!getSpeechRecognitionCtor() && dom.voiceInputBtn) {
      dom.voiceInputBtn.title = 'Entrada por voz não suportada neste navegador';
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      loadTtsVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', loadTtsVoices);
      } else {
        window.speechSynthesis.onvoiceschanged = loadTtsVoices;
      }
    }
  }

  async function refineMediaPromptWithLocalLLM(kind, userPrompt, profile, parentSignal) {
    if (!state.settings.mediaPromptRefine) return userPrompt;
    const baseUrl = normalizeBaseUrl(state.settings.baseUrl);
    const model = String(state.settings.model || '').trim();
    if (!baseUrl || !model) return userPrompt;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        return userPrompt;
      }
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    const styleHint = profile && profile.name ? 'Target style: ' + profile.name + '. ' : '';
    const sysPrompt =
      'You are an expert prompt engineer for ' + (kind === 'video' ? 'text-to-video' : 'text-to-image') + ' diffusion models (ComfyUI / SDXL / Flux). ' +
      'Translate the user request to natural English and enrich technical visual details (framing, lighting, materials, textures, depth of field, sharpness' +
      (kind === 'video' ? ', smooth camera movement' : '') + ') WITHOUT changing or omitting the main subject, scene, or intent requested by the user. ' +
      styleHint +
      'Output ONLY the final single-paragraph English prompt, with no quotes, no markdown, no preamble, and under 90 words.';

    try {
      let rawText = '';
      if (state.settings.provider === 'ollama') {
        const res = await fetch(baseUrl + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            options: { temperature: 0.4 },
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPrompt }
            ]
          })
        });
        if (res.ok) {
          const data = await res.json();
          rawText = String((data && data.message && data.message.content) || '').trim();
        }
      } else {
        const headers = { 'Content-Type': 'application/json' };
        if (state.settings.apiKey) {
          headers.Authorization = 'Bearer ' + state.settings.apiKey;
        }
        const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : baseUrl + '/chat/completions';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            temperature: 0.4,
            max_tokens: 180,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPrompt }
            ]
          })
        });
        if (res.ok) {
          const data = await res.json();
          const choice = data && Array.isArray(data.choices) && data.choices[0];
          rawText = String((choice && choice.message && choice.message.content) || '').trim();
        }
      }

      // Remove blocos <think>...</think> e aspas externas caso o modelo inclua
      const cleaned = rawText
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned && cleaned.length >= 6) {
        return cleaned;
      }
      return userPrompt;
    } catch (_) {
      return userPrompt;
    } finally {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    }
  }

  async function handleDirectMediaCommand(kind, promptText, rawCommand) {
    if (!window.DihMediaLocal) {
      showErrorBanner('Módulo de mídia indisponível', 'Verifique se media-local.js foi carregado corretamente.');
      return;
    }

    const isVideo = kind === 'video';
    const parsedFlags = typeof window.DihMediaLocal.parseMediaCommandFlags === 'function'
      ? window.DihMediaLocal.parseMediaCommandFlags(promptText)
      : { styleSlug: '', aspectRatio: '', width: 0, height: 0, quality: '', steps: 0, cleanPrompt: promptText };
    const effectivePrompt = parsedFlags.cleanPrompt;
    const activeStyleProfile = resolveMediaStyleProfile(kind, parsedFlags.styleSlug);

    if (!effectivePrompt) {
      showErrorBanner(
        isVideo ? 'Informe um prompt para /video' : 'Informe um prompt para /imagem',
        isVideo
          ? 'Exemplo: /video --estilo=3d --res=16:9 --qualidade=alta robô caminhando na chuva neon'
          : 'Exemplo: /imagem --estilo=anime --res=16:9 --qualidade=alta gato samurai ao pôr do sol'
      );
      return;
    }

    // Resolve dimensões, qualidade e escala: flags no comando > controles do composer > perfil > default
    const ratioMap = window.DihMediaLocal.MEDIA_ASPECT_RATIOS || {};
    const qualityMap = window.DihMediaLocal.MEDIA_QUALITY_PRESETS || {};
    const selectedRatio = ratioMap[state.settings.mediaAspectRatio] || ratioMap['1:1'] || { width: 1024, height: 1024 };
    const selectedQuality = qualityMap[state.settings.mediaQuality] || qualityMap.equilibrado || { steps: 24, label: 'Equilibrado (24 steps)', shortLabel: 'Equilibrado' };

    const resolvedWidth = parsedFlags.width || selectedRatio.width;
    const resolvedHeight = parsedFlags.height || selectedRatio.height;
    const resolvedSteps = parsedFlags.steps || selectedQuality.steps;
    const resolvedScale = !isVideo ? (parsedFlags.outputScale || Number(state.settings.mediaOutputScale) || 1) : 1;
    const resolvedRatioLabel = parsedFlags.width
      ? (parsedFlags.aspectRatio || (resolvedWidth + '×' + resolvedHeight))
      : (state.settings.mediaAspectRatio || '1:1');
    const resolvedQualityShort = (parsedFlags.quality && qualityMap[parsedFlags.quality]
      ? qualityMap[parsedFlags.quality].shortLabel
      : selectedQuality.shortLabel) || 'Equilibrado';

    const targetUrl = isVideo ? state.settings.localVideoUrl : state.settings.localImageUrl;
    const chat = ensureActiveChat(rawCommand);
    chat.messages.push({
      id: generateId('msg'),
      role: 'user',
      content: rawCommand,
      thinking: '',
      thinkingMs: 0,
      toolCalls: [],
      images: [],
      media: [],
      model: '',
      createdAt: Date.now()
    });
    dom.messageInput.value = '';
    clearPendingImages();
    autoResizeTextarea();
    updateSendButtonState();
    updateComposerMediaBarVisibility();

    const styleTag = activeStyleProfile ? ' · Estilo ' + activeStyleProfile.name : '';
    const specTag = ' · ' + resolvedRatioLabel + ' · ' + resolvedQualityShort + (resolvedScale > 1 ? ' · ' + resolvedScale + 'x' : '');
    const willRefine = Boolean(state.settings.mediaPromptRefine && state.settings.baseUrl && state.settings.model);
    const assistantMsg = {
      id: generateId('msg'),
      role: 'assistant',
      content: willRefine
        ? '_Refinando prompt com IA local' + styleTag + '..._'
        : (isVideo
          ? '_Gerando vídeo local via ComfyUI' + styleTag + specTag + '..._'
          : '_Gerando imagem local' + styleTag + specTag + '..._'),
      thinking: '',
      thinkingMs: 0,
      toolCalls: [],
      images: [],
      media: [],
      agentId: state.activeAgentId,
      agentName: isVideo ? 'Vídeo Local' : 'Imagem Local',
      agentIcon: isVideo ? '🎬' : '🎨',
      model: isVideo ? 'ComfyUI' : (state.settings.localImageEngine === 'comfyui' ? 'ComfyUI' : 'A1111 / Forge'),
      createdAt: Date.now()
    };

    chat.messages.push(assistantMsg);
    chat.updatedAt = Date.now();
    saveConversations();

    state.isStreaming = true;
    state.abortController = new AbortController();
    updateStreamingUI(true);
    renderChatList();
    renderMessages();
    scrollToBottom(true);

    try {
      let finalPrompt = effectivePrompt;
      let wasRefined = false;
      if (willRefine) {
        const refined = await refineMediaPromptWithLocalLLM(kind, effectivePrompt, activeStyleProfile, state.abortController.signal);
        if (refined && refined !== effectivePrompt) {
          finalPrompt = refined;
          wasRefined = true;
        }
        assistantMsg.content = isVideo
          ? '_Gerando vídeo local via ComfyUI' + styleTag + specTag + '..._'
          : '_Gerando imagem local' + styleTag + specTag + '..._';
        const msgEl = dom.messagesList.querySelector('[data-msg-id="' + assistantMsg.id + '"] .md-content');
        if (msgEl) renderAssistantMessageBody(msgEl, assistantMsg, true);
      }

      if (isVideo) {
        const generated = await window.DihMediaLocal.generateLocalVideo(
          finalPrompt,
          {
            url: state.settings.localVideoUrl,
            workflowJson: state.settings.localVideoWorkflow,
            profile: activeStyleProfile,
            overrideWidth: resolvedWidth,
            overrideHeight: resolvedHeight,
            overrideSteps: resolvedSteps
          },
          {
            signal: state.abortController.signal,
            onProgress: (sec) => {
              assistantMsg.content = '_Gerando vídeo local via ComfyUI' + styleTag + specTag + ' (' + sec + 's)..._';
              const msgEl = dom.messagesList.querySelector('[data-msg-id="' + assistantMsg.id + '"] .md-content');
              if (msgEl) renderAssistantMessageBody(msgEl, assistantMsg, true);
            }
          }
        );
        const mediaId = generateId('med');
        const mediaMeta = {
          id: mediaId,
          kind: 'video',
          filename: generated.filename,
          engine: generated.engine,
          prompt: effectivePrompt.slice(0, 240),
          storagePath: '',
          comfyFilename: generated.comfyFilename || generated.filename || '',
          comfySubfolder: generated.comfySubfolder || '',
          comfyType: generated.comfyType || 'output',
          mimeType: generated.mimeType || 'video/mp4'
        };
        assistantMsg.media.push(mediaMeta);
        persistGeneratedMedia(mediaMeta, generated.blob || null, generated.blobUrl);
        assistantMsg.content =
          'Vídeo gerado (' + resolvedWidth + '×' + resolvedHeight + ' · ' + resolvedQualityShort +
          (activeStyleProfile ? ' · Estilo ' + activeStyleProfile.name : '') +
          (wasRefined ? ' · ✨ Prompt refinado' : '') + ')';
      } else {
        const generated = await window.DihMediaLocal.generateLocalImage(
          finalPrompt,
          {
            engine: state.settings.localImageEngine,
            url: state.settings.localImageUrl,
            width: state.settings.localImageWidth,
            height: state.settings.localImageHeight,
            steps: state.settings.localImageSteps,
            overrideWidth: resolvedWidth,
            overrideHeight: resolvedHeight,
            overrideSteps: resolvedSteps,
            outputScale: resolvedScale,
            profile: activeStyleProfile
          },
          state.abortController.signal
        );
        const mediaId = generateId('med');
        const mediaMeta = {
          id: mediaId,
          kind: 'image',
          filename: generated.filename,
          engine: generated.engine,
          prompt: effectivePrompt.slice(0, 240),
          storagePath: '',
          comfyFilename: generated.comfyFilename || '',
          comfySubfolder: generated.comfySubfolder || '',
          comfyType: generated.comfyType || 'output',
          mimeType: generated.mimeType || 'image/png'
        };
        assistantMsg.media.push(mediaMeta);
        persistGeneratedMedia(mediaMeta, generated.blob || null, generated.dataUrl);
        const mpLabel = typeof window.DihMediaLocal.formatMegapixels === 'function'
          ? window.DihMediaLocal.formatMegapixels(generated.width, generated.height)
          : '~1 MP';
        assistantMsg.content =
          'Imagem gerada (' + generated.width + '×' + generated.height + ' · ' + mpLabel + ' · ' + resolvedQualityShort +
          (activeStyleProfile ? ' · Estilo ' + activeStyleProfile.name : '') +
          (resolvedScale > 1 ? ' · ' + resolvedScale + 'x' : '') +
          (wasRefined ? ' · ✨ Prompt refinado' : '') + ')';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        assistantMsg.content = '_Geração de mídia interrompida._';
        showToast('Geração interrompida.');
      } else {
        chat.messages.pop();
        state.lastFailedMessage = rawCommand;
        state.activeSettingsTab = 'media';
        if (dom.errorSettingsBtn) dom.errorSettingsBtn.textContent = 'Configurações → Mídia Local';
        if (err && err.code === 'MISSING_VIDEO_WORKFLOW') {
          showErrorBanner('Template Workflow JSON de vídeo ausente', err.message);
        } else if (err && err.code === 'INVALID_VIDEO_WORKFLOW') {
          showErrorBanner('Template Workflow JSON inválido', err.message);
        } else if (err && err.code === 'COMFY_VIDEO_OFFLINE') {
          showErrorBanner('ComfyUI offline na porta 8188', err.message);
        } else if (err && err.code === 'COMFY_VIDEO_CORS') {
          showErrorBanner('ComfyUI inacessível (porta 8188 ou CORS/PNA)', err.message);
        } else {
          const info = classifyError(err, {
            provider: 'openai',
            baseUrl: targetUrl || 'http://127.0.0.1:8188',
            model: isVideo ? 'ComfyUI' : state.settings.localImageEngine,
            timeoutSec: isVideo ? 300 : 180
          });
          showErrorBanner(info.title, info.detail);
        }
      }
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      saveConversations();
      updateStreamingUI(false);
      renderMessages();
      updateGalleryBadge();
      scrollToBottom(false);
      scheduleAutoSync();
    }
  }

  function expandPromptSlashCommand(text) {
    const trimmed = String(text || '').trim();
    const match = trimmed.match(/^\/(resumir|revisar|explicar|traduzir)(?:\s+([\s\S]+))?$/i);
    if (!match) return trimmed;
    const cmd = match[1].toLowerCase();
    const body = (match[2] || '').trim();
    const templates = {
      resumir: body
        ? 'Resuma de forma clara, objetiva e em tópicos o conteúdo abaixo:\n\n' + body
        : 'Resuma de forma clara, objetiva e em tópicos os pontos principais da conversa ou documentos anexados.',
      revisar: body
        ? 'Revise o texto abaixo melhorando clareza, gramática e fluidez, preservando o sentido original:\n\n' + body
        : 'Revise a última resposta ou texto anexado destacando melhorias de clareza e precisão.',
      explicar: body
        ? 'Explique de forma didática, passo a passo e com exemplos práticos:\n\n' + body
        : 'Explique o tópico anterior de forma mais didática e passo a passo.',
      traduzir: body
        ? 'Traduza com naturalidade para o português do Brasil (ou para o idioma indicado no texto):\n\n' + body
        : 'Traduza o conteúdo anterior para o português do Brasil com naturalidade.'
    };
    return templates[cmd] || trimmed;
  }

  async function sendMessage(textOverride, isRetry) {
    if (state.isStreaming) return;

    // Cancela qualquer fala TTS ou gravação STT ao enviar nova mensagem
    stopSpeaking();
    if (state.isListening) stopVoiceInput();
    hideSlashMenu();

    const rawText = typeof textOverride === 'string' ? textOverride : dom.messageInput.value;
    const trimmed = rawText.trim();
    const attachedNow = isRetry ? [] : [...state.pendingImages];
    const docsNow = isRetry ? [] : state.pendingDocs.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      ext: d.ext,
      size: d.size,
      chunkCount: d.chunks.length
    }));
    if (!trimmed && attachedNow.length === 0 && docsNow.length === 0) return;

    const rawContent = trimmed || (docsNow.length > 0 ? 'Resuma os pontos principais dos documentos anexados.' : '');

    hideErrorBanner();
    if (dom.errorSettingsBtn) dom.errorSettingsBtn.textContent = 'Configurações';

    // Comandos rápidos de mídia local: /imagem <prompt> e /video <prompt> (aceita espaço opcional após '/')
    const imgCmd = rawContent.match(/^\/\s*imagem\b(?:\s+([\s\S]+))?$/i);
    if (imgCmd) {
      await handleDirectMediaCommand('image', (imgCmd[1] || '').trim(), rawContent);
      return;
    }
    const vidCmd = rawContent.match(/^\/\s*v[ií]deo\b(?:\s+([\s\S]+))?$/i);
    if (vidCmd) {
      await handleDirectMediaCommand('video', (vidCmd[1] || '').trim(), rawContent);
      return;
    }

    const content = isRetry ? rawContent : expandPromptSlashCommand(rawContent);

    if (!state.settings.model) {
      showErrorBanner(
        'Nenhum modelo selecionado',
        'Abra as Configurações, teste a conexão com o Ollama ou LM Studio e selecione um modelo antes de enviar.'
      );
      return;
    }

    const agentsChain = state.teamMode ? getTeamChain() : [getActiveAgent()];
    const chat = ensureActiveChat(content || (docsNow[0] ? docsNow[0].fileName : 'Análise de imagem'));

    // Evita duplicar a mensagem do usuário em caso de retry
    if (!isRetry) {
      const msgImages = attachedNow.map((im) => {
        sessionImageMap.set(im.id, { dataUrl: im.dataUrl, base64: im.base64 });
        return { id: im.id, name: im.name, thumbUrl: im.thumbUrl };
      });
      chat.messages.push({
        id: generateId('msg'),
        role: 'user',
        content,
        thinking: '',
        thinkingMs: 0,
        toolCalls: [],
        images: msgImages,
        docs: docsNow,
        model: '',
        createdAt: Date.now()
      });
      if (chat.messages.length === 1) {
        chat.title = (content || 'Análise de imagem').replace(/\s+/g, ' ').slice(0, 56);
      }
      dom.messageInput.value = '';
      clearPendingImages();
      autoResizeTextarea();
      updateSendButtonState();
    }

    chat.updatedAt = Date.now();
    saveConversations();

    state.isStreaming = true;
    state.abortController = new AbortController();
    state.lastFailedPrompt = null;
    updateStreamingUI(true);
    renderChatList();

    let lastAssistantMsg = null;

    try {
      const baseHistory = [...chat.messages];
      const teamSummaries = [];

      for (let step = 0; step < agentsChain.length; step++) {
        if (state.abortController.signal.aborted) break;
        const turnAgent = agentsChain[step];
        const extraMessages = [];

        if (agentsChain.length > 1 && step > 0) {
          extraMessages.push({
            role: 'user',
            content:
              '[MODO EQUIPE · Etapa ' + (step + 1) + ' de ' + agentsChain.length + ']\n' +
              'Abaixo estão as contribuições anteriores da equipe. Como ' + turnAgent.name +
              ', revise, complemente ou refine a solução de forma objetiva sem repetir o que já está correto:\n\n' +
              teamSummaries.join('\n\n---\n\n')
          });
        }

        const resultMsg = await runSingleAgentTurn({
          chat,
          agent: turnAgent,
          historyForApi: baseHistory,
          extraMessages,
          signal: state.abortController.signal
        });

        lastAssistantMsg = resultMsg;
        teamSummaries.push(turnAgent.icon + ' ' + turnAgent.name + ':\n' + resultMsg.content);
      }

      setConnectionStatus('online', state.lastLatencyMs);
    } catch (err) {
      const lastMsg = chat.messages[chat.messages.length - 1];
      if (err && err.name === 'AbortError') {
        if (lastMsg && lastMsg.role === 'assistant') {
          if (!lastMsg.content && !lastMsg.thinking && lastMsg.toolCalls.length === 0) {
            chat.messages.pop();
          } else {
            lastMsg.content += '\n\n_— geração interrompida —_';
          }
        }
        showToast('Geração interrompida.');
      } else {
        if (lastMsg && lastMsg.role === 'assistant' && !lastMsg.content && !lastMsg.thinking && lastMsg.toolCalls.length === 0) {
          chat.messages.pop();
        }
        state.lastFailedPrompt = content;
        const info = classifyError(err, state.settings);
        if (!err.httpStatus) setConnectionStatus('offline');
        showErrorBanner(info.title, info.detail);
      }
      lastAssistantMsg = null;
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      chat.updatedAt = Date.now();
      saveConversations();
      updateStreamingUI(false);
      renderMessages();
      scrollToBottom(false);

      // Auto-TTS se habilitado nas Configurações
      if (state.settings.ttsAutoRead && lastAssistantMsg && lastAssistantMsg.content) {
        speakMessage(lastAssistantMsg.id, lastAssistantMsg.content);
      }
      scheduleAutoSync();
    }
  }

  function stopStreaming() {
    stopSpeaking();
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

  function getAllFolders() {
    const set = new Set(DEFAULT_FOLDERS);
    for (const c of state.conversations) {
      if (c && c.folder && c.folder.trim()) set.add(c.folder.trim());
    }
    return ['Todas', ...Array.from(set)];
  }

  function renderFolderFilterBar() {
    if (!dom.folderFilterBar) return;
    const folders = getAllFolders();
    if (!folders.includes(state.activeFolder)) {
      state.activeFolder = 'Todas';
    }
    dom.folderFilterBar.textContent = '';
    for (const folder of folders) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'folder-chip' + (state.activeFolder === folder ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(state.activeFolder === folder));
      btn.dataset.filterFolder = folder;
      btn.textContent = folder;
      dom.folderFilterBar.appendChild(btn);
    }
  }

  function createChatListRow(chat) {
    const item = document.createElement('div');
    item.className =
      'chat-item' +
      (chat.id === state.activeChatId ? ' active' : '') +
      (chat.pinned ? ' is-pinned' : '');
    item.setAttribute('role', 'listitem');
    item.dataset.chatId = chat.id;

    const info = document.createElement('div');
    info.className = 'chat-item-info';

    const title = document.createElement('div');
    title.className = 'chat-item-title';
    title.textContent = chat.title;

    const metaRow = document.createElement('div');
    metaRow.className = 'chat-item-meta-row';

    const agent = state.agents.find((a) => a.id === chat.agentId);
    const meta = document.createElement('div');
    meta.className = 'chat-item-meta';
    meta.textContent = (agent ? agent.icon + ' ' + agent.name : '✨ Muse') + ' · ' + chat.messages.length + ' msgs';
    metaRow.appendChild(meta);

    if (chat.folder && chat.folder !== 'Geral') {
      const tag = document.createElement('span');
      tag.className = 'chat-folder-tag';
      tag.textContent = chat.folder;
      metaRow.appendChild(tag);
    }

    info.appendChild(title);
    info.appendChild(metaRow);

    const actions = document.createElement('div');
    actions.className = 'chat-item-actions';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'chat-action-btn' + (chat.pinned ? ' is-pinned' : '');
    pinBtn.title = chat.pinned ? 'Desafixar conversa' : 'Fixar conversa';
    pinBtn.setAttribute('aria-label', pinBtn.title);
    pinBtn.dataset.pinChat = chat.id;
    pinBtn.textContent = '📌';

    const folderBtn = document.createElement('button');
    folderBtn.type = 'button';
    folderBtn.className = 'chat-action-btn';
    folderBtn.title = 'Alterar pasta/tag (' + (chat.folder || 'Geral') + ')';
    folderBtn.setAttribute('aria-label', 'Alterar pasta de ' + chat.title);
    folderBtn.dataset.folderChat = chat.id;
    folderBtn.textContent = '🏷️';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'chat-delete-btn';
    delBtn.title = 'Excluir conversa';
    delBtn.setAttribute('aria-label', 'Excluir conversa ' + chat.title);
    delBtn.dataset.deleteChat = chat.id;
    delBtn.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';

    actions.appendChild(pinBtn);
    actions.appendChild(folderBtn);
    actions.appendChild(delBtn);

    item.appendChild(info);
    item.appendChild(actions);
    return item;
  }

  function renderChatList() {
    renderFolderFilterBar();
    dom.chatList.textContent = '';
    const query = state.searchQuery.trim().toLowerCase();
    const sorted = [...state.conversations].sort((a, b) => b.updatedAt - a.updatedAt);

    const filtered = sorted.filter((c) => {
      const folder = c.folder || 'Geral';
      if (state.activeFolder !== 'Todas' && folder !== state.activeFolder) {
        return false;
      }
      if (!query) return true;
      if (c.title.toLowerCase().includes(query)) return true;
      if (folder.toLowerCase().includes(query)) return true;
      if (Array.isArray(c.messages)) {
        return c.messages.some((m) => typeof m.content === 'string' && m.content.toLowerCase().includes(query));
      }
      return false;
    });

    dom.chatCount.textContent = String(state.conversations.length);

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chat-list-empty';
      empty.textContent = query || state.activeFolder !== 'Todas'
        ? 'Nenhuma conversa encontrada.'
        : 'Nenhuma conversa ainda.';
      dom.chatList.appendChild(empty);
      return;
    }

    const pinned = filtered.filter((c) => c.pinned);
    const recent = filtered.filter((c) => !c.pinned);

    if (pinned.length > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'chat-group-label';
      lbl.textContent = 'Fixadas';
      dom.chatList.appendChild(lbl);
      for (const chat of pinned) {
        dom.chatList.appendChild(createChatListRow(chat));
      }
    }

    if (recent.length > 0) {
      if (pinned.length > 0) {
        const lbl = document.createElement('div');
        lbl.className = 'chat-group-label';
        lbl.textContent = 'Recentes';
        dom.chatList.appendChild(lbl);
      }
      for (const chat of recent) {
        dom.chatList.appendChild(createChatListRow(chat));
      }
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

      let diffHtml = '';
      if (tc.diff && Array.isArray(tc.diff.lines) && tc.diff.lines.length > 0) {
        const badgeHtml = tc.diff.exists
          ? '<span class="diff-badge-mod">Modificação</span>'
          : '<span class="diff-badge-new">Arquivo novo</span>';
        const linesHtml = tc.diff.lines
          .map((l) => {
            const cls = l.type === 'add' ? 'diff-add' : (l.type === 'del' ? 'diff-del' : 'diff-ctx');
            return '<div class="diff-line ' + cls + '">' + escapeHtml(l.text) + '</div>';
          })
          .join('');
        const truncNote = tc.diff.truncated
          ? '<div class="diff-line diff-ctx">... (diff truncado em 120 linhas)</div>'
          : '';
        diffHtml =
          '<div class="diff-view">' +
            '<div class="diff-header">' +
              '<span>' + escapeHtml(tc.diff.path || '') + '</span>' +
              badgeHtml +
            '</div>' +
            '<div class="diff-lines">' + linesHtml + truncNote + '</div>' +
          '</div>';
      }

      const confirmLabels = {
        bridge_run_command: 'Confirmar e executar',
        bridge_write_file: 'Confirmar e gravar',
        bridge_mkdir: 'Confirmar e criar pasta',
        save_memory: 'Confirmar e salvar'
      };

      let actionsHtml = '';
      if (safeStatus === 'pending') {
        const confirmLabel = confirmLabels[tc.tool] || 'Confirmar';
        actionsHtml =
          '<div class="tool-card-actions">' +
            '<button type="button" class="btn-primary-sm" data-tool-confirm="' + escapeHtml(tc.id) + '" data-msg-ref="' + escapeHtml(msg.id) + '">' + confirmLabel + '</button>' +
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
            diffHtml +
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
      const durationSec = msg.thinkingMs > 0 ? (msg.thinkingMs / 1000).toFixed(1) + 's' : '';
      const badgeLabel = isStreamingThis && !parsed.content
        ? (durationSec ? 'Pensando · ' + durationSec : 'Pensando...')
        : (durationSec || 'Expandir');
      html +=
        '<details class="thinking-block">' +
          '<summary>' +
            '<span class="thinking-summary-left">' +
              '<svg class="thinking-chevron" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>' +
              '<span>Raciocínio</span>' +
            '</span>' +
            '<span class="thinking-duration">' + escapeHtml(badgeLabel) + '</span>' +
          '</summary>' +
          '<div class="thinking-block-content">' + escapeHtml(parsed.thinking) + '</div>' +
        '</details>';
    }

    html += renderToolCardsHtml(msg);
    html += renderGeneratedMediaHtml(msg);
    html += renderSafeMarkdown(parsed.content);

    if (isStreamingThis) {
      html += '<span class="streaming-cursor" aria-hidden="true"></span>';
    }

    container.innerHTML = html;
  }

  /* ========================================================================
     v2.4.0: Persistência e Sincronização de Mídia (IndexedDB + Supabase dih-media)
     ======================================================================== */

  const mediaHydrationPromises = new Map();

  function persistGeneratedMedia(mediaMeta, blobInput, localUrl) {
    if (!mediaMeta || !mediaMeta.id) return;
    let blob = blobInput || null;
    if (!blob && typeof localUrl === 'string' && localUrl.startsWith('data:') && window.DihMediaLocal && typeof window.DihMediaLocal.dataUrlToBlob === 'function') {
      blob = window.DihMediaLocal.dataUrlToBlob(localUrl);
    }

    sessionMediaMap.set(mediaMeta.id, {
      kind: mediaMeta.kind,
      url: localUrl || '',
      filename: mediaMeta.filename,
      engine: mediaMeta.engine || '',
      prompt: mediaMeta.prompt || '',
      storagePath: mediaMeta.storagePath || '',
      comfyFilename: mediaMeta.comfyFilename || '',
      comfySubfolder: mediaMeta.comfySubfolder || '',
      comfyType: mediaMeta.comfyType || 'output'
    });
    updateGalleryBadge();

    // 1) Sempre salva o Blob localmente no IndexedDB (offline-first e modo local)
    if (blob && window.DihMemory && typeof window.DihMemory.saveBlobFile === 'function') {
      window.DihMemory.saveBlobFile({
        id: mediaMeta.id,
        name: mediaMeta.filename,
        type: blob.type || mediaMeta.mimeType || (mediaMeta.kind === 'video' ? 'video/mp4' : 'image/png'),
        size: blob.size || 0,
        blob
      }).catch(() => {});
    }

    // 2) Se logado na nuvem (Supabase ativo), faz upload em background para o bucket privado 'dih-media'
    if (blob && window.DihStorage && typeof window.DihStorage.uploadMediaBlob === 'function') {
      const sess = typeof window.DihStorage.getSession === 'function' ? window.DihStorage.getSession() : null;
      if (sess && sess.authenticated && sess.provider === 'supabase') {
        window.DihStorage.uploadMediaBlob(blob, mediaMeta.filename, {
          bucket: 'dih-media',
          contentType: blob.type || mediaMeta.mimeType || (mediaMeta.kind === 'video' ? 'video/mp4' : 'image/png')
        })
          .then((uploaded) => {
            if (!uploaded || !uploaded.storagePath) return;
            mediaMeta.storagePath = uploaded.storagePath;
            const entry = sessionMediaMap.get(mediaMeta.id);
            if (entry) entry.storagePath = uploaded.storagePath;
            saveConversations();
          })
          .catch(() => {
            // Mantém cópia local no IndexedDB sem interromper o usuário
          });
      }
    }
  }

  async function hydrateMediaItem(item) {
    if (!item || !item.id) return null;
    const existing = sessionMediaMap.get(item.id);
    if (existing && existing.url) return existing;

    if (mediaHydrationPromises.has(item.id)) {
      return mediaHydrationPromises.get(item.id);
    }

    const promise = (async () => {
      // 1) Tenta carregar primeiro do IndexedDB (rápido e offline)
      if (window.DihMemory && typeof window.DihMemory.getBlobFile === 'function') {
        try {
          const rec = await window.DihMemory.getBlobFile(item.id);
          if (rec && rec.blob) {
            const url = URL.createObjectURL(rec.blob);
            const entry = {
              kind: item.kind,
              url,
              filename: item.filename,
              engine: item.engine || '',
              prompt: item.prompt || '',
              storagePath: item.storagePath || ''
            };
            sessionMediaMap.set(item.id, entry);
            return entry;
          }
        } catch (_) {}
      }

      // 2) Se não existir localmente e houver storagePath no Supabase, gera signed URL e faz cache no IndexedDB
      if (item.storagePath && window.DihStorage && typeof window.DihStorage.getSignedMediaUrl === 'function') {
        try {
          const signedUrl = await window.DihStorage.getSignedMediaUrl(item.storagePath, 3600, { bucket: 'dih-media' });
          if (signedUrl) {
            let finalUrl = signedUrl;
            try {
              const resp = await fetchWithTimeout(signedUrl, { method: 'GET' }, 30000);
              if (resp.ok) {
                const downloadedBlob = await resp.blob();
                finalUrl = URL.createObjectURL(downloadedBlob);
                if (window.DihMemory && typeof window.DihMemory.saveBlobFile === 'function') {
                  window.DihMemory.saveBlobFile({
                    id: item.id,
                    name: item.filename,
                    type: downloadedBlob.type || item.mimeType || (item.kind === 'video' ? 'video/mp4' : 'image/png'),
                    size: downloadedBlob.size || 0,
                    blob: downloadedBlob
                  }).catch(() => {});
                }
              }
            } catch (_) {
              // Se CORS impedir fetch do blob, exibe diretamente pela signedUrl temporária
            }
            const entry = {
              kind: item.kind,
              url: finalUrl,
              filename: item.filename,
              engine: item.engine || '',
              prompt: item.prompt || '',
              storagePath: item.storagePath
            };
            sessionMediaMap.set(item.id, entry);
            return entry;
          }
        } catch (_) {}
      }

      // 3) Fallback: tenta reconstruir a URL local do ComfyUI (/view?filename=<nome>&type=output)
      const comfyName = item.comfyFilename || ((item.engine || '').toLowerCase().includes('comfy') ? item.filename : '');
      if (comfyName && window.DihMediaLocal && typeof window.DihMediaLocal.buildComfyViewUrl === 'function') {
        const baseUrl = item.kind === 'video'
          ? (state.settings.localVideoUrl || 'http://127.0.0.1:8188')
          : (state.settings.localImageUrl || 'http://127.0.0.1:8188');
        const viewUrl = window.DihMediaLocal.buildComfyViewUrl(
          baseUrl,
          comfyName,
          item.comfySubfolder || '',
          item.comfyType || 'output'
        );
        if (viewUrl) {
          try {
            const resp = await fetchWithTimeout(viewUrl, { method: 'GET' }, 8000);
            if (resp.ok) {
              const blob = await resp.blob();
              const objUrl = URL.createObjectURL(blob);
              if (window.DihMemory && typeof window.DihMemory.saveBlobFile === 'function') {
                window.DihMemory.saveBlobFile({
                  id: item.id,
                  name: item.filename,
                  type: blob.type || item.mimeType || (item.kind === 'video' ? 'video/mp4' : 'image/png'),
                  size: blob.size || 0,
                  blob
                }).catch(() => {});
              }
              const entry = {
                kind: item.kind,
                url: objUrl,
                filename: item.filename,
                engine: item.engine || 'ComfyUI',
                prompt: item.prompt || '',
                storagePath: item.storagePath || ''
              };
              sessionMediaMap.set(item.id, entry);
              return entry;
            }
          } catch (_) {}
        }
      }

      return null;
    })();

    mediaHydrationPromises.set(item.id, promise);
    try {
      return await promise;
    } finally {
      mediaHydrationPromises.delete(item.id);
    }
  }

  async function hydrateChatMedia(chat) {
    if (!chat || !Array.isArray(chat.messages)) return;
    const missing = [];
    for (const msg of chat.messages) {
      if (!Array.isArray(msg.media)) continue;
      for (const item of msg.media) {
        if (item && item.id && !sessionMediaMap.has(item.id)) {
          missing.push({ msg, item });
        }
      }
    }
    if (missing.length === 0) return;

    let hydratedAny = false;
    await Promise.all(
      missing.map(async ({ item }) => {
        const res = await hydrateMediaItem(item);
        if (res && res.url) {
          hydratedAny = true;
          const cardEl = dom.messagesList && dom.messagesList.querySelector('[data-media-card-id="' + item.id + '"]');
          if (cardEl) {
            const safeMeta = escapeHtml((item.engine || 'Local') + (item.filename ? ' · ' + item.filename : ''));
            const safeUrl = escapeHtml(res.url);
            if (item.kind === 'video') {
              cardEl.innerHTML =
                '<video class="media-result-video" controls playsinline src="' + safeUrl + '"></video>' +
                '<div class="media-result-footer">' +
                  '<span class="media-result-meta">' + safeMeta + '</span>' +
                  '<button type="button" class="btn-secondary-sm" data-download-media="' + escapeHtml(item.id) + '">Baixar</button>' +
                '</div>';
            } else {
              cardEl.innerHTML =
                '<img class="media-result-image" src="' + safeUrl + '" alt="' + escapeHtml(item.prompt || 'Imagem gerada localmente') + '">' +
                '<div class="media-result-footer">' +
                  '<span class="media-result-meta">' + safeMeta + '</span>' +
                  '<button type="button" class="btn-secondary-sm" data-download-media="' + escapeHtml(item.id) + '">Baixar PNG</button>' +
                '</div>';
            }
          }
        } else {
          const cardEl = dom.messagesList && dom.messagesList.querySelector('[data-media-card-id="' + item.id + '"]');
          if (cardEl) {
            const safeMeta = escapeHtml((item.engine || 'Local') + (item.filename ? ' · ' + item.filename : ''));
            cardEl.innerHTML =
              '<div class="media-result-footer">' +
                '<span class="media-result-meta">' + safeMeta + ' (mídia indisponível offline/local)</span>' +
              '</div>';
          }
        }
      })
    );
    if (hydratedAny) {
      updateGalleryBadge();
      scrollToBottom(false);
    }
  }

  async function hydrateAllGalleryMedia() {
    const seen = new Set();
    const toHydrate = [];
    for (const chat of state.conversations) {
      for (const msg of chat.messages || []) {
        for (const item of msg.media || []) {
          if (item && item.id && !seen.has(item.id)) {
            seen.add(item.id);
            if (!sessionMediaMap.has(item.id)) {
              toHydrate.push(item);
            }
          }
        }
      }
    }
    if (toHydrate.length > 0) {
      await Promise.all(toHydrate.map((item) => hydrateMediaItem(item)));
    }
    updateGalleryBadge();
  }

  function renderGeneratedMediaHtml(msg) {
    if (!Array.isArray(msg.media) || msg.media.length === 0) return '';
    return msg.media
      .map((item) => {
        const mem = sessionMediaMap.get(item.id);
        const safeMeta = escapeHtml((item.engine || 'Local') + (item.filename ? ' · ' + item.filename : ''));
        if (!mem || !mem.url) {
          return (
            '<div class="media-result-card" data-media-card-id="' + escapeHtml(item.id) + '">' +
              '<div class="media-result-footer">' +
                '<span class="media-result-meta">' + safeMeta + ' · Carregando mídia...</span>' +
              '</div>' +
            '</div>'
          );
        }

        const safeUrl = escapeHtml(mem.url);
        if (item.kind === 'video') {
          return (
            '<div class="media-result-card" data-media-card-id="' + escapeHtml(item.id) + '">' +
              '<video class="media-result-video" controls playsinline src="' + safeUrl + '"></video>' +
              '<div class="media-result-footer">' +
                '<span class="media-result-meta">' + safeMeta + '</span>' +
                '<button type="button" class="btn-secondary-sm" data-download-media="' + escapeHtml(item.id) + '">Baixar</button>' +
              '</div>' +
            '</div>'
          );
        }

        return (
          '<div class="media-result-card" data-media-card-id="' + escapeHtml(item.id) + '">' +
            '<img class="media-result-image" src="' + safeUrl + '" alt="' + escapeHtml(item.prompt || 'Imagem gerada localmente') + '">' +
            '<div class="media-result-footer">' +
              '<span class="media-result-meta">' + safeMeta + '</span>' +
              '<button type="button" class="btn-secondary-sm" data-download-media="' + escapeHtml(item.id) + '">Baixar PNG</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');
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
    const defaultAgent = state.agents.find((a) => a.id === chat.agentId) || getActiveAgent();
    const lastIdx = chat.messages.length - 1;

    chat.messages.forEach((msg, idx) => {
      const article = document.createElement('article');
      article.className = 'message message-' + msg.role;
      article.dataset.msgId = msg.id;

      if (msg.role === 'user') {
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';

        if (Array.isArray(msg.images) && msg.images.length > 0) {
          const grid = document.createElement('div');
          grid.className = 'message-images-grid';
          for (const im of msg.images) {
            const full = sessionImageMap.get(im.id);
            const src = (full && full.dataUrl) || im.thumbUrl;
            if (!src) continue;
            const imgEl = document.createElement('img');
            imgEl.className = 'message-image-thumb';
            imgEl.src = src;
            imgEl.alt = im.name || 'Imagem anexada';
            grid.appendChild(imgEl);
          }
          if (grid.childNodes.length > 0) bubble.appendChild(grid);
        }

        if (Array.isArray(msg.docs) && msg.docs.length > 0) {
          const docsStrip = document.createElement('div');
          docsStrip.className = 'message-docs-strip';
          for (const d of msg.docs) {
            const pill = document.createElement('span');
            pill.className = 'message-doc-pill';
            const chunksLabel = d.chunkCount ? ' · ' + d.chunkCount + ' trecho(s)' : '';
            pill.textContent = '📄 ' + d.fileName + chunksLabel;
            docsStrip.appendChild(pill);
          }
          bubble.appendChild(docsStrip);
        }

        if (msg.content) {
          const textDiv = document.createElement('div');
          textDiv.textContent = msg.content;
          bubble.appendChild(textDiv);
        }

        article.appendChild(bubble);
      } else {
        const msgAgent = (msg.agentId && state.agents.find((a) => a.id === msg.agentId)) || defaultAgent;
        const header = document.createElement('div');
        header.className = 'message-assistant-header';

        const avatar = document.createElement('span');
        avatar.className = 'message-agent-avatar';
        avatar.textContent = msg.agentIcon || msgAgent.icon;

        const label = document.createElement('span');
        label.className = 'message-agent-label';
        label.textContent = msg.agentName || msgAgent.name;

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

          const isSpeakingThis = state.speakingMsgId === msg.id;
          const speakBtn = document.createElement('button');
          speakBtn.type = 'button';
          speakBtn.className = 'msg-action-btn' + (isSpeakingThis ? ' is-speaking' : '');
          speakBtn.dataset.speakMessage = msg.id;
          speakBtn.textContent = isSpeakingThis ? 'Parar' : 'Ouvir';
          footer.appendChild(speakBtn);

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

    hydrateChatMedia(chat);
  }

  function updateStreamingUI(streaming) {
    dom.stopBtn.hidden = !streaming;
    dom.sendBtn.hidden = streaming;
    dom.messageInput.disabled = streaming;
    updateSendButtonState();
  }

  function updateSendButtonState() {
    dom.sendBtn.disabled =
      state.isStreaming ||
      (!dom.messageInput.value.trim() && state.pendingImages.length === 0 && state.pendingDocs.length === 0);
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
    const container = dom.messagesViewport;
    if (!container) return;
    if (instant) {
      container.scrollTop = container.scrollHeight;
    } else {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth'
      });
    }
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
    setTimeout(() => {
      container.scrollTop = container.scrollHeight;
    }, 120);

    if (dom.messagesList) {
      dom.messagesList.querySelectorAll('img').forEach((img) => {
        if (!img.complete && !img.dataset.scrollBound) {
          img.dataset.scrollBound = '1';
          img.addEventListener('load', () => {
            container.scrollTop = container.scrollHeight;
          }, { once: true });
        }
      });
    }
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

  function switchSettingsTab(tabKey) {
    const valid = ['ai', 'voice', 'media', 'bridge', 'data'];
    const target = valid.includes(tabKey) ? tabKey : 'ai';
    state.activeSettingsTab = target;
    if (dom.settingsTabs) {
      dom.settingsTabs.querySelectorAll('[data-settings-tab]').forEach((btn) => {
        const active = btn.dataset.settingsTab === target;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }
    dom.settingsModal.querySelectorAll('[data-settings-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.settingsPanel !== target;
    });
  }

  function findMatchingProfileId() {
    const match = state.profiles.find(
      (p) =>
        p.provider === state.settings.provider &&
        normalizeBaseUrl(p.baseUrl) === normalizeBaseUrl(state.settings.baseUrl) &&
        (!p.model || p.model === state.settings.model)
    );
    return match ? match.id : '';
  }

  function renderProfilesUI() {
    const matchedId = findMatchingProfileId();
    state.activeProfileId = matchedId;

    if (dom.headerProfileSelect) {
      dom.headerProfileSelect.textContent = '';
      if (!matchedId) {
        const customOpt = document.createElement('option');
        customOpt.value = '';
        customOpt.textContent = 'Perfil atual';
        dom.headerProfileSelect.appendChild(customOpt);
      }
      for (const prof of state.profiles) {
        const opt = document.createElement('option');
        opt.value = prof.id;
        opt.textContent = prof.name;
        dom.headerProfileSelect.appendChild(opt);
      }
      dom.headerProfileSelect.value = matchedId;
    }

    if (dom.settingsProfileSelect) {
      dom.settingsProfileSelect.textContent = '';
      for (const prof of state.profiles) {
        const opt = document.createElement('option');
        opt.value = prof.id;
        opt.textContent = prof.name + (prof.model ? ' (' + prof.model + ')' : '');
        dom.settingsProfileSelect.appendChild(opt);
      }
      if (matchedId) {
        dom.settingsProfileSelect.value = matchedId;
      }
    }
  }

  function applyProfileById(profileId, fromModal) {
    const prof = state.profiles.find((p) => p.id === profileId);
    if (!prof) return;
    if (fromModal) {
      syncProviderUI(prof.provider, false);
      dom.baseUrlInput.value = prof.baseUrl;
      dom.modelInput.value = prof.model || '';
      dom.profileNameInput.value = prof.name;
      return;
    }
    state.settings.provider = prof.provider;
    state.settings.baseUrl = prof.baseUrl;
    if (prof.model) state.settings.model = prof.model;
    saveSettings();
    renderHeader();
    renderProfilesUI();
    showToast('Perfil "' + prof.name + '" ativado.');
    testConnectionAndListModels();
  }

  function handleSaveProfile() {
    const name = dom.profileNameInput.value.trim().slice(0, 40);
    if (!name) {
      showToast('Informe um nome para salvar o perfil.');
      dom.profileNameInput.focus();
      return;
    }
    const url = normalizeBaseUrl(dom.baseUrlInput.value) || DEFAULT_PROVIDERS[modalProviderDraft].defaultUrl;
    const model = dom.modelInput.value.trim().slice(0, 160);
    const existing = state.profiles.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.provider = modalProviderDraft;
      existing.baseUrl = url;
      existing.model = model;
    } else {
      state.profiles.push({
        id: generateId('prof'),
        name,
        provider: modalProviderDraft,
        baseUrl: url,
        model
      });
    }
    saveProfiles();
    renderProfilesUI();
    showToast('Perfil "' + name + '" salvo.');
  }

  function handleDeleteProfile() {
    if (state.profiles.length <= 1) {
      showToast('Mantenha ao menos 1 perfil salvo.');
      return;
    }
    const id = dom.settingsProfileSelect.value;
    const target = state.profiles.find((p) => p.id === id);
    if (!target) return;
    state.profiles = state.profiles.filter((p) => p.id !== id);
    saveProfiles();
    renderProfilesUI();
    dom.profileNameInput.value = '';
    showToast('Perfil "' + target.name + '" removido.');
  }

  async function handleTestLocalStt() {
    if (!window.DihMediaLocal) return;
    const url = dom.localSttUrlInput.value.trim() || DEFAULT_SETTINGS.localSttUrl;
    dom.testLocalSttBtn.disabled = true;
    dom.testLocalSttBtn.textContent = 'Testando...';
    dom.localSttFeedback.hidden = true;
    try {
      const res = await window.DihMediaLocal.testLocalStt({ url });
      dom.localSttFeedback.hidden = false;
      dom.localSttFeedback.className = 'connection-feedback success';
      dom.localSttFeedback.textContent = 'Servidor Whisper STT acessível em ' + res.latencyMs + 'ms.';
    } catch (err) {
      const info = classifyError(err, { provider: 'openai', baseUrl: url, model: 'Whisper', timeoutSec: 10 });
      dom.localSttFeedback.hidden = false;
      dom.localSttFeedback.className = 'connection-feedback error';
      dom.localSttFeedback.textContent = info.title + ': ' + info.detail;
    } finally {
      dom.testLocalSttBtn.disabled = false;
      dom.testLocalSttBtn.textContent = 'Testar STT';
    }
  }

  /* ========================================================================
     Menu Popup de Atalhos / no Composer (v1.9.0)
     ======================================================================== */

  function getFilteredSlashCommands(val) {
    const text = String(val || '');
    if (!text.startsWith('/') || /\s/.test(text)) return [];
    const needle = text.toLowerCase();
    return SLASH_COMMANDS.filter((item) => item.cmd.startsWith(needle));
  }

  function hideSlashMenu() {
    if (!dom.slashMenu) return;
    dom.slashMenu.hidden = true;
    dom.slashMenu.textContent = '';
    state.slashIndex = 0;
  }

  function updateSlashMenu() {
    if (!dom.slashMenu) return;
    const matches = getFilteredSlashCommands(dom.messageInput.value);
    if (matches.length === 0) {
      hideSlashMenu();
      return;
    }
    if (state.slashIndex >= matches.length) state.slashIndex = 0;
    dom.slashMenu.textContent = '';
    dom.slashMenu.hidden = false;

    matches.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slash-item' + (idx === state.slashIndex ? ' active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === state.slashIndex));
      btn.dataset.slashCmd = item.cmd;

      const cmdSpan = document.createElement('span');
      cmdSpan.className = 'slash-item-cmd';
      cmdSpan.textContent = item.cmd;

      const descSpan = document.createElement('span');
      descSpan.className = 'slash-item-desc';
      descSpan.textContent = item.desc;

      btn.appendChild(cmdSpan);
      btn.appendChild(descSpan);
      dom.slashMenu.appendChild(btn);
    });
  }

  function applySlashCommand(cmd) {
    dom.messageInput.value = cmd + ' ';
    hideSlashMenu();
    autoResizeTextarea();
    updateSendButtonState();
    updateComposerMediaBarVisibility();
    dom.messageInput.focus();
  }

  /* ========================================================================
     Galeria de Mídias Locais da Sessão (v1.9.0)
     ======================================================================== */

  function collectSessionGalleryItems() {
    const metaById = new Map();
    for (const chat of state.conversations) {
      for (const msg of chat.messages || []) {
        for (const m of msg.media || []) {
          if (m && m.id) metaById.set(m.id, m);
        }
      }
    }
    const items = [];
    for (const [id, entry] of sessionMediaMap.entries()) {
      const meta = metaById.get(id) || {};
      items.push({
        id,
        kind: entry.kind,
        url: entry.url,
        filename: entry.filename || meta.filename || (entry.kind === 'video' ? 'video.mp4' : 'imagem.png'),
        engine: meta.engine || 'Local',
        prompt: meta.prompt || ''
      });
    }
    return items.reverse();
  }

  function updateGalleryBadge() {
    if (dom.sidebarGalleryCount) {
      dom.sidebarGalleryCount.textContent = String(sessionMediaMap.size);
    }
  }

  function closeGalleryLightbox() {
    if (!dom.galleryLightbox) return;
    dom.galleryLightbox.hidden = true;
    dom.galleryLightboxStage.textContent = '';
    if (dom.galleryGrid) dom.galleryGrid.hidden = sessionMediaMap.size === 0;
  }

  function openGalleryLightbox(item) {
    if (!item || !dom.galleryLightbox) return;
    dom.galleryGrid.hidden = true;
    dom.galleryLightbox.hidden = false;
    dom.galleryLightboxTitle.textContent = item.prompt || item.filename;
    dom.galleryLightboxDownload.dataset.downloadGalleryId = item.id;
    dom.galleryLightboxStage.textContent = '';

    if (item.kind === 'video') {
      const vid = document.createElement('video');
      vid.src = item.url;
      vid.controls = true;
      vid.playsInline = true;
      dom.galleryLightboxStage.appendChild(vid);
    } else {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.prompt || item.filename;
      dom.galleryLightboxStage.appendChild(img);
    }
  }

  function renderGalleryModal() {
    if (!dom.galleryGrid || !dom.galleryEmpty) return;
    closeGalleryLightbox();
    const items = collectSessionGalleryItems();
    dom.galleryGrid.textContent = '';

    if (items.length === 0) {
      dom.galleryEmpty.hidden = false;
      dom.galleryGrid.hidden = true;
      return;
    }

    dom.galleryEmpty.hidden = true;
    dom.galleryGrid.hidden = false;

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'gallery-card';

      if (item.kind === 'video') {
        const vid = document.createElement('video');
        vid.className = 'gallery-card-thumb';
        vid.src = item.url;
        vid.muted = true;
        vid.playsInline = true;
        vid.dataset.openGalleryId = item.id;
        card.appendChild(vid);
      } else {
        const img = document.createElement('img');
        img.className = 'gallery-card-thumb';
        img.src = item.url;
        img.alt = item.prompt || item.filename;
        img.dataset.openGalleryId = item.id;
        card.appendChild(img);
      }

      const footer = document.createElement('div');
      footer.className = 'gallery-card-footer';

      const promptEl = document.createElement('div');
      promptEl.className = 'gallery-card-prompt';
      promptEl.textContent = item.prompt || item.filename;

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const kindSpan = document.createElement('span');
      kindSpan.textContent = (item.kind === 'video' ? 'Vídeo' : 'Imagem') + ' · ' + item.engine;

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn-ghost-sm';
      dlBtn.dataset.downloadGalleryId = item.id;
      dlBtn.textContent = 'Baixar';

      actions.appendChild(kindSpan);
      actions.appendChild(dlBtn);
      footer.appendChild(promptEl);
      footer.appendChild(actions);
      card.appendChild(footer);
      dom.galleryGrid.appendChild(card);
    }
  }

  function openGalleryModal() {
    renderGalleryModal();
    openModal(dom.galleryModal);
    hydrateAllGalleryMedia().then(() => {
      if (dom.galleryModal && !dom.galleryModal.hidden) {
        renderGalleryModal();
      }
    }).catch(() => {});
  }

  function triggerCloudAutoSync() {
    if (!window.DihStorage || typeof window.DihStorage.autoSyncConversation !== 'function') return;
    const session = typeof window.DihStorage.getSession === 'function' ? window.DihStorage.getSession() : null;
    if (!session || (!session.authenticated && window.DihStorage.getMode() !== 'cloud')) return;
    try {
      const snapshot = sanitizePayloadForSync(state);
      window.DihStorage.autoSyncConversation(snapshot, { debounceMs: 2000 }).catch(() => {});
    } catch (_) {}
  }

  function syncStorageAdapterConfig() {
    if (!window.DihStorage) return;
    window.DihStorage.configure({
      lan: {
        bridgeUrl: state.settings.bridgeUrl,
        bridgeToken: state.settings.bridgeToken
      },
      cloud: {
        provider: state.settings.cloudProvider || 'supabase',
        supabaseUrl: state.settings.cloudEndpoint || '',
        supabaseAnonKey: state.settings.cloudAnonKey || '',
        email: state.settings.cloudEmail || ''
      }
    });
    window.DihStorage.setMode(state.settings.storageMode || 'local');
  }

  function renderStorageModeUI(selectedMode) {
    if (!dom.storageModeSelect) return;
    const mode = ['local', 'lan', 'cloud'].includes(selectedMode)
      ? selectedMode
      : (dom.storageModeSelect.value || 'local');
    if (dom.storageLanHint) dom.storageLanHint.hidden = mode !== 'lan';
    if (dom.storageCloudPanel) dom.storageCloudPanel.hidden = mode !== 'cloud';

    const status = window.DihStorage ? window.DihStorage.syncStatus() : {
      mode,
      backend: 'IndexedDB',
      state: 'local',
      pendingQueue: 0,
      cloudAuthenticated: false,
      cloudEmail: ''
    };

    if (dom.cloudLogoutBtn) {
      dom.cloudLogoutBtn.hidden = !status.cloudAuthenticated;
    }

    if (dom.cloudAutoSyncStatus) {
      if (status.cloudAuthenticated && status.state === 'synced') {
        const timeStr = status.lastSyncAt
          ? new Date(status.lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
          : '';
        dom.cloudAutoSyncStatus.textContent =
          'Status de sincronização automática: Sincronizado agora' + (timeStr ? ' (' + timeStr + ')' : '');
      } else {
        const queueSuffix = status.pendingQueue > 0 ? ' (' + status.pendingQueue + ' na fila IndexedDB)' : '';
        dom.cloudAutoSyncStatus.textContent =
          'Status de sincronização automática: Offline — salvo localmente' + queueSuffix;
      }
    }

    if (dom.storageSyncStatusText) {
      if (mode === 'local') {
        dom.storageSyncStatusText.textContent =
          'Modo atual: Local no dispositivo (' + status.backend + ', sem login · padrão v1.9.x).';
      } else if (mode === 'lan') {
        const lanReady = Boolean(state.settings.bridgeUrl && state.settings.bridgeToken);
        dom.storageSyncStatusText.textContent = lanReady
          ? 'Modo atual: Minha Rede (dih-bridge · ' + state.settings.bridgeUrl + ').'
          : 'Modo atual: Minha Rede — configure URL e Token na aba Ponte & Sync.';
      } else {
        const queueNote = status.pendingQueue > 0 ? ' · ' + status.pendingQueue + ' pendente(s) na fila offline' : '';
        dom.storageSyncStatusText.textContent = status.cloudAuthenticated
          ? 'Modo atual: Nuvem (' + status.cloudProvider + ' · ' + (status.cloudEmail || 'conectado') + ')' + queueNote + '.'
          : 'Modo atual: Nuvem (BYOK) — entre com Google, Microsoft, Apple ou E-mail abaixo' + queueNote + '.';
      }
    }
  }

  const AUTH_GATE_PASSED_KEY = 'dih_auth_gate_passed';

  function hasPassedAuthGate() {
    try {
      return window.sessionStorage && window.sessionStorage.getItem(AUTH_GATE_PASSED_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function markAuthGatePassed() {
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(AUTH_GATE_PASSED_KEY, '1');
      }
    } catch (_) {}
  }

  function clearGateSessionFlags() {
    try {
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(AUTH_GATE_PASSED_KEY);
        window.sessionStorage.removeItem(ENTRY_LOCAL_SESSION_KEY);
      }
    } catch (_) {}
  }

  function markLocalModeForSession() {
    markAuthGatePassed();
  }

  function markCloudSessionConfirmed() {
    markAuthGatePassed();
  }

  function renderSidebarAccountCard() {
    if (!dom.sidebarAccountCard) return;
    const sess = window.DihStorage && typeof window.DihStorage.getSession === 'function'
      ? window.DihStorage.getSession()
      : { authenticated: false, email: '' };
    const isAuth = Boolean(sess && sess.authenticated);
    if (dom.sidebarAccountStatus) {
      dom.sidebarAccountStatus.textContent = isAuth ? 'Nuvem conectada' : 'Modo local';
      dom.sidebarAccountStatus.classList.toggle('is-online', isAuth);
    }
    if (dom.sidebarAccountEmail) {
      dom.sidebarAccountEmail.textContent = isAuth ? (sess.email || 'Conta conectada') : 'Sem conta conectada';
    }
    if (dom.sidebarSignOutBtn) {
      dom.sidebarSignOutBtn.textContent = isAuth ? 'Sair da conta' : 'Entrar / Trocar';
    }
  }

  function openAuthGate() {
    if (!dom.authGateScreen) return;
    if (dom.entryAuthFeedback) dom.entryAuthFeedback.hidden = true;
    const sess = window.DihStorage && typeof window.DihStorage.getSession === 'function'
      ? window.DihStorage.getSession()
      : { authenticated: false, email: '' };
    const hasActiveSession = Boolean(sess && sess.authenticated);

    if (dom.authGateSessionBox) dom.authGateSessionBox.hidden = !hasActiveSession;
    if (dom.authGateLoginSection) dom.authGateLoginSection.hidden = hasActiveSession;

    if (hasActiveSession) {
      const displayEmail = sess.email || state.settings.cloudEmail || 'Usuário conectado';
      if (dom.authGateSessionEmail) dom.authGateSessionEmail.textContent = displayEmail;
      if (dom.authGateAvatar) dom.authGateAvatar.textContent = displayEmail.charAt(0).toUpperCase() || 'U';
      if (dom.authGateContinueSessionBtn) {
        const btnLabel = 'Continuar como ' + displayEmail;
        dom.authGateContinueSessionBtn.textContent = btnLabel;
        dom.authGateContinueSessionBtn.title = btnLabel;
      }
    } else {
      if (dom.entryEmailInput && !dom.entryEmailInput.value && state.settings.cloudEmail) {
        dom.entryEmailInput.value = state.settings.cloudEmail;
      }
      if (dom.entryPasswordInput) dom.entryPasswordInput.value = '';
    }

    dom.authGateScreen.hidden = false;
  }

  function closeAuthGate() {
    if (dom.authGateScreen) dom.authGateScreen.hidden = true;
  }

  async function continueWithActiveSession() {
    markCloudSessionConfirmed();
    closeAuthGate();
    renderSidebarAccountCard();
    await syncCloudHistoryOnLogin();
  }

  function continueInLocalMode() {
    markLocalModeForSession();
    if (window.DihStorage && window.DihStorage.getMode() !== 'local') {
      const sess = typeof window.DihStorage.getSession === 'function' ? window.DihStorage.getSession() : null;
      if (!sess || !sess.authenticated) {
        window.DihStorage.setMode('local');
      }
    }
    closeAuthGate();
    renderSidebarAccountCard();
  }

  async function handleExplicitSignOut() {
    clearGateSessionFlags();
    if (window.DihStorage && typeof window.DihStorage.signOut === 'function') {
      await window.DihStorage.signOut();
    }
    renderStorageModeUI(dom.storageModeSelect ? dom.storageModeSelect.value : 'local');
    renderSidebarAccountCard();
    openAuthGate();
    showToast('Sessão encerrada. Escolha como deseja entrar.');
  }

  /* ========================================================================
     v2.1.0: Navegação Principal & Biblioteca de Modelos (Hugging Face + Local + Nuvem)
     ======================================================================== */

  const MODELS_HUB_CACHE_KEY = 'dih_agents_v2_hf_cache';

  const CURATED_AI_MODELS = [
    {
      id: 'meta-llama/Llama-3.2-3B-Instruct',
      name: 'Llama 3.2 3B Instruct',
      category: 'text',
      origin: 'local',
      sizeGb: 2.2,
      minRamGb: 4,
      desc: 'Modelo rápido e leve da Meta ideal para notebooks, respostas ágeis e uso 100% offline.',
      command: 'ollama run llama3.2:3b',
      modelValue: 'llama3.2:3b',
      hfUrl: 'https://huggingface.co/meta-llama/Llama-3.2-3B-Instruct'
    },
    {
      id: 'Qwen/Qwen2.5-7B-Instruct',
      name: 'Qwen 2.5 7B Instruct',
      category: 'text',
      origin: 'local',
      sizeGb: 4.7,
      minRamGb: 8,
      desc: 'Excelente equilíbrio entre raciocínio multilíngue (ótimo em português) e velocidade local.',
      command: 'ollama run qwen2.5:7b',
      modelValue: 'qwen2.5:7b',
      hfUrl: 'https://huggingface.co/Qwen/Qwen2.5-7B-Instruct'
    },
    {
      id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-14B',
      name: 'DeepSeek R1 Distill 14B',
      category: 'text',
      origin: 'local',
      sizeGb: 9.0,
      minRamGb: 16,
      desc: 'Raciocínio passo a passo (<think>) de alta qualidade para análise complexa local.',
      command: 'ollama run deepseek-r1:14b',
      modelValue: 'deepseek-r1:14b',
      hfUrl: 'https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-14B'
    },
    {
      id: 'Qwen/Qwen2.5-Coder-7B-Instruct',
      name: 'Qwen 2.5 Coder 7B',
      category: 'code',
      origin: 'local',
      sizeGb: 4.7,
      minRamGb: 8,
      desc: 'Especialista em geração, refatoração e depuração de código em múltiplas linguagens.',
      command: 'ollama run qwen2.5-coder:7b',
      modelValue: 'qwen2.5-coder:7b',
      hfUrl: 'https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct'
    },
    {
      id: 'Qwen/Qwen2.5-Coder-32B-Instruct',
      name: 'Qwen 2.5 Coder 32B',
      category: 'code',
      origin: 'local',
      sizeGb: 19.8,
      minRamGb: 32,
      desc: 'Arquitetura de software avançada; exige workstation com 32 GB+ RAM ou GPU dedicada forte.',
      command: 'ollama run qwen2.5-coder:32b',
      modelValue: 'qwen2.5-coder:32b',
      hfUrl: 'https://huggingface.co/Qwen/Qwen2.5-Coder-32B-Instruct'
    },
    {
      id: 'black-forest-labs/FLUX.1-schnell',
      name: 'FLUX.1 Schnell',
      category: 'image',
      origin: 'local',
      sizeGb: 12.0,
      minRamGb: 16,
      desc: 'Geração de imagens fotorrealistas em 4 passos no ComfyUI ou Stable Diffusion Forge.',
      command: 'ComfyUI / Forge · FLUX.1-schnell (FP8)',
      modelValue: '',
      hfUrl: 'https://huggingface.co/black-forest-labs/FLUX.1-schnell'
    },
    {
      id: 'stabilityai/sdxl-turbo',
      name: 'SDXL Turbo',
      category: 'image',
      origin: 'local',
      sizeGb: 6.5,
      minRamGb: 8,
      desc: 'Criação rápida de imagens em 1–4 passos com menor consumo de VRAM.',
      command: 'ComfyUI / Forge · sdxl-turbo',
      modelValue: '',
      hfUrl: 'https://huggingface.co/stabilityai/sdxl-turbo'
    },
    {
      id: 'Wan-AI/Wan2.1-T2V-1.3B',
      name: 'Wan 2.1 T2V 1.3B',
      category: 'video',
      origin: 'local',
      sizeGb: 8.5,
      minRamGb: 16,
      desc: 'Geração de vídeo texto-para-vídeo otimizada para ComfyUI em GPUs domésticas (8–12 GB VRAM).',
      command: 'ComfyUI Workflow · Wan2.1-T2V-1.3B',
      modelValue: '',
      hfUrl: 'https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B'
    },
    {
      id: 'hexgrad/Kokoro-82M',
      name: 'Kokoro 82M (TTS Neural)',
      category: 'audio',
      origin: 'local',
      sizeGb: 0.35,
      minRamGb: 4,
      desc: 'Síntese de voz neural ultra-rápida com vozes em português (ex.: pf_dora) via Kokoro-FastAPI.',
      command: 'Kokoro-FastAPI · voz pf_dora (porta 8880)',
      modelValue: '',
      hfUrl: 'https://huggingface.co/hexgrad/Kokoro-82M'
    },
    {
      id: 'openai/whisper-large-v3-turbo',
      name: 'Whisper Large v3 Turbo',
      category: 'audio',
      origin: 'local',
      sizeGb: 1.6,
      minRamGb: 4,
      desc: 'Transcrição de áudio (STT) de altíssima precisão em português e dezenas de idiomas.',
      command: 'faster-whisper · large-v3-turbo',
      modelValue: '',
      hfUrl: 'https://huggingface.co/openai/whisper-large-v3-turbo'
    },
    {
      id: 'BAAI/bge-m3',
      name: 'BGE-M3 (RAG & Documentos)',
      category: 'docs',
      origin: 'local',
      sizeGb: 1.2,
      minRamGb: 4,
      desc: 'Embeddings multilíngues de alta precisão para busca semântica em PDFs, Markdown e notas.',
      command: 'ollama pull bge-m3',
      modelValue: 'bge-m3',
      hfUrl: 'https://huggingface.co/BAAI/bge-m3'
    },
    {
      id: 'google/gemini-2.5-flash',
      name: 'Google Gemini 2.5 Flash',
      category: 'text',
      origin: 'cloud',
      sizeGb: 0,
      minRamGb: 0,
      desc: 'API em nuvem (BYOK) ultrarrápida com janela longa, multimodalidade e baixo custo.',
      command: 'Preset: Nuvem — Google Gemini (gemini-2.5-flash)',
      modelValue: 'gemini-2.5-flash',
      hfUrl: 'https://ai.google.dev/'
    },
    {
      id: 'deepseek/deepseek-chat',
      name: 'DeepSeek V3 / Chat',
      category: 'code',
      origin: 'cloud',
      sizeGb: 0,
      minRamGb: 0,
      desc: 'API em nuvem (BYOK) de alto desempenho para programação, raciocínio e documentos.',
      command: 'Preset: Nuvem — DeepSeek (deepseek-chat)',
      modelValue: 'deepseek-chat',
      hfUrl: 'https://huggingface.co/deepseek-ai'
    },
    {
      id: 'openai/gpt-4o-mini',
      name: 'OpenAI GPT-4o Mini',
      category: 'docs',
      origin: 'cloud',
      sizeGb: 0,
      minRamGb: 0,
      desc: 'Modelo em nuvem (BYOK) versátil para resumo de documentos, visão e produtividade.',
      command: 'Preset: Nuvem — OpenAI (gpt-4o-mini)',
      modelValue: 'gpt-4o-mini',
      hfUrl: 'https://platform.openai.com/docs/models'
    }
  ];

  const modelsHubState = {
    activeView: 'chat',
    category: 'all',
    origin: 'all',
    query: '',
    hfResults: [],
    hwProfile: null
  };

  function detectHardwareProfile() {
    if (modelsHubState.hwProfile) return modelsHubState.hwProfile;
    const ramGb = typeof navigator !== 'undefined' && Number.isFinite(Number(navigator.deviceMemory))
      ? Number(navigator.deviceMemory)
      : 8;
    const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
    let hasWebGl = false;
    try {
      const c = document.createElement('canvas');
      hasWebGl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (_) {}
    const cores = typeof navigator !== 'undefined' && Number.isFinite(Number(navigator.hardwareConcurrency))
      ? Number(navigator.hardwareConcurrency)
      : 4;
    modelsHubState.hwProfile = { ramGb, hasWebGpu, hasWebGl, cores };
    return modelsHubState.hwProfile;
  }

  function evaluateModelCompatibility(model, hw) {
    if (model.origin === 'cloud') {
      return { label: 'Recomendado', cls: 'is-recommended' };
    }
    const req = Number(model.minRamGb) || 8;
    const effectiveRam = hw.ramGb + (hw.hasWebGpu ? 4 : 0);
    if (req <= effectiveRam * 0.75) {
      return { label: 'Recomendado', cls: 'is-recommended' };
    }
    if (req <= effectiveRam * 1.15) {
      return { label: 'No limite', cls: 'is-limit' };
    }
    return { label: 'Requer nuvem/GPU forte', cls: 'is-cloud' };
  }

  function inferHfCategory(pipelineTag, id) {
    const tag = String(pipelineTag || '').toLowerCase();
    const lowId = String(id || '').toLowerCase();
    if (tag.includes('image') || lowId.includes('flux') || lowId.includes('sdxl') || lowId.includes('diffusion')) return 'image';
    if (tag.includes('video') || lowId.includes('wan2') || lowId.includes('hunyuanvideo') || lowId.includes('cogvideo')) return 'video';
    if (tag.includes('audio') || tag.includes('speech') || lowId.includes('whisper') || lowId.includes('kokoro') || lowId.includes('tts')) return 'audio';
    if (lowId.includes('coder') || lowId.includes('code')) return 'code';
    if (tag.includes('feature-extraction') || tag.includes('sentence-similarity') || lowId.includes('bge') || lowId.includes('embed')) return 'docs';
    return 'text';
  }

  function inferEstimatedRamFromName(id) {
    const m = String(id || '').match(/(\d+(?:\.\d+)?)\s*b\b/i);
    if (!m) return 8;
    const billions = parseFloat(m[1]);
    if (billions <= 4) return 4;
    if (billions <= 9) return 8;
    if (billions <= 16) return 16;
    return 32;
  }

  function renderHardwareBanner() {
    if (!dom.hwCompatText) return;
    const hw = detectHardwareProfile();
    const gpuLabel = hw.hasWebGpu ? 'WebGPU ativo' : (hw.hasWebGl ? 'WebGL ativo' : 'Sem GPU Web');
    dom.hwCompatText.textContent = '~' + hw.ramGb + ' GB RAM · ' + hw.cores + ' núcleos · ' + gpuLabel;
  }

  function renderModelsHub() {
    if (!dom.modelsHubGrid) return;
    renderHardwareBanner();
    const hw = detectHardwareProfile();
    const q = modelsHubState.query.trim().toLowerCase();

    const combined = [...CURATED_AI_MODELS];
    const seen = new Set(combined.map((m) => m.id.toLowerCase()));
    for (const item of modelsHubState.hfResults) {
      if (!seen.has(item.id.toLowerCase())) {
        seen.add(item.id.toLowerCase());
        combined.push(item);
      }
    }

    const filtered = combined.filter((m) => {
      if (modelsHubState.category !== 'all' && m.category !== modelsHubState.category) return false;
      if (modelsHubState.origin !== 'all' && m.origin !== modelsHubState.origin) return false;
      if (q && !(m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });

    const catLabels = {
      text: 'Texto/Chat',
      image: 'Imagem',
      video: 'Vídeo',
      audio: 'Áudio/Voz',
      code: 'Código/Apps',
      docs: 'Documentos'
    };

    dom.modelsHubGrid.textContent = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'models-status-bar';
      empty.textContent = 'Nenhum modelo encontrado com estes filtros. Clique em "Buscar no Hugging Face" para pesquisar online.';
      dom.modelsHubGrid.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const model of filtered) {
      const compat = evaluateModelCompatibility(model, hw);
      const card = document.createElement('article');
      card.className = 'model-card';

      const top = document.createElement('div');
      top.className = 'model-card-top';

      const badges = document.createElement('div');
      badges.className = 'model-card-badges';

      const metaPill = document.createElement('span');
      metaPill.className = 'model-meta-pill';
      metaPill.textContent = (catLabels[model.category] || 'IA') + ' · ' + (model.origin === 'cloud' ? 'Nuvem' : 'Local');

      const compatBadge = document.createElement('span');
      compatBadge.className = 'compat-badge ' + compat.cls;
      compatBadge.textContent = compat.label;

      badges.append(metaPill, compatBadge);

      const title = document.createElement('h3');
      title.className = 'model-card-name';
      title.textContent = model.name;
      title.title = model.name;

      const desc = document.createElement('p');
      desc.className = 'model-card-desc';
      desc.textContent = model.desc;

      const specs = document.createElement('div');
      specs.className = 'model-card-specs';
      specs.textContent = model.origin === 'cloud'
        ? 'Nuvem · 0 GB RAM local'
        : (model.sizeGb ? '~' + model.sizeGb + ' GB · ' : '') + 'Req. est.: ' + model.minRamGb + ' GB RAM';

      top.append(badges, title, desc, specs);

      const actions = document.createElement('div');
      actions.className = 'model-card-actions';

      const primaryBtn = document.createElement('button');
      primaryBtn.type = 'button';
      primaryBtn.className = 'btn-primary-sm model-card-primary-action';
      if (model.modelValue) {
        primaryBtn.textContent = 'Usar modelo';
        primaryBtn.addEventListener('click', () => {
          state.settings.model = model.modelValue;
          saveSettings();
          renderHeader();
          switchWorkspaceView('chat');
          showToast('Modelo ativo definido para "' + model.modelValue + '".');
        });
      } else {
        primaryBtn.textContent = 'Configurar';
        primaryBtn.addEventListener('click', () => {
          state.activeSettingsTab = model.category === 'audio' ? 'voice' : (model.category === 'image' || model.category === 'video' ? 'media' : 'ai');
          openSettingsModal();
        });
      }
      actions.appendChild(primaryBtn);

      const secondaryWrap = document.createElement('div');
      secondaryWrap.className = 'model-card-secondary-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-secondary-sm';
      copyBtn.textContent = 'Copiar';
      copyBtn.title = 'Copiar comando: ' + model.command;
      copyBtn.addEventListener('click', async () => {
        const ok = await copyToClipboard(model.command);
        showToast(ok ? 'Comando copiado: ' + model.command : 'Não foi possível copiar o comando.');
      });
      secondaryWrap.appendChild(copyBtn);

      const hfLink = document.createElement('a');
      hfLink.className = 'btn-ghost-sm';
      hfLink.href = model.hfUrl;
      hfLink.target = '_blank';
      hfLink.rel = 'noopener noreferrer';
      hfLink.textContent = 'HF ↗';
      hfLink.title = 'Abrir página oficial no Hugging Face';
      secondaryWrap.appendChild(hfLink);

      actions.appendChild(secondaryWrap);

      card.append(top, actions);
      frag.appendChild(card);
    }
    dom.modelsHubGrid.appendChild(frag);
  }

  async function searchHuggingFaceModels() {
    if (!dom.modelsHubStatus) return;
    const query = (dom.modelsSearchInput ? dom.modelsSearchInput.value.trim() : '') || 'llama';
    modelsHubState.query = query;
    if (dom.modelsHfSearchBtn) dom.modelsHfSearchBtn.disabled = true;
    dom.modelsHubStatus.textContent = 'Buscando "' + query + '" na API pública do Hugging Face...';

    try {
      const url = 'https://huggingface.co/api/models?search=' + encodeURIComponent(query) + '&limit=12&sort=downloads&direction=-1';
      const res = await fetchWithTimeout(url, { method: 'GET' }, 10000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Resposta inesperada da API');

      const mapped = data
        .filter((item) => item && typeof item.id === 'string')
        .map((item) => {
          const cat = inferHfCategory(item.pipeline_tag, item.id);
          const minRamGb = inferEstimatedRamFromName(item.id);
          return {
            id: item.id,
            name: item.id,
            category: cat,
            origin: 'local',
            sizeGb: 0,
            minRamGb,
            desc: (item.pipeline_tag ? 'Pipeline: ' + item.pipeline_tag + ' · ' : '') +
              (item.downloads ? Number(item.downloads).toLocaleString('pt-BR') + ' downloads' : 'Modelo público no Hugging Face'),
            command: 'lms get ' + item.id,
            modelValue: cat === 'text' || cat === 'code' ? item.id : '',
            hfUrl: 'https://huggingface.co/' + encodeURIComponent(item.id).replace(/%2F/g, '/')
          };
        });

      modelsHubState.hfResults = mapped;
      safeStorageSet(MODELS_HUB_CACHE_KEY, mapped);
      dom.modelsHubStatus.textContent = mapped.length + ' modelo(s) carregado(s) do Hugging Face para "' + query + '".';
      renderModelsHub();
    } catch (_) {
      const cached = safeStorageGet(MODELS_HUB_CACHE_KEY, []);
      if (Array.isArray(cached) && cached.length > 0) {
        modelsHubState.hfResults = cached;
      }
      dom.modelsHubStatus.textContent = 'Modo offline / cache local: exibindo catálogo curado e último cache salvo.';
      renderModelsHub();
    } finally {
      if (dom.modelsHfSearchBtn) dom.modelsHfSearchBtn.disabled = false;
    }
  }

  function switchWorkspaceView(viewName) {
    const target = viewName === 'models' ? 'models' : 'chat';
    modelsHubState.activeView = target;
    const showModels = target === 'models';

    if (dom.messagesViewport) dom.messagesViewport.hidden = showModels;
    if (dom.composerDock) dom.composerDock.hidden = showModels;
    if (dom.modelsHubView) dom.modelsHubView.hidden = !showModels;

    if (dom.navChatBtn) {
      dom.navChatBtn.classList.toggle('active', !showModels);
      dom.navChatBtn.setAttribute('aria-selected', String(!showModels));
    }
    if (dom.navModelsBtn) {
      dom.navModelsBtn.classList.toggle('active', showModels);
      dom.navModelsBtn.setAttribute('aria-selected', String(showModels));
    }
    if (showModels) {
      renderModelsHub();
    } else {
      scrollToBottom(true);
    }
  }

  let cloudHistorySyncInFlight = false;

  async function syncCloudHistoryOnLogin() {
    if (!window.DihStorage || cloudHistorySyncInFlight) return;
    const session = typeof window.DihStorage.getSession === 'function' ? window.DihStorage.getSession() : null;
    if (!session || !session.authenticated) return;
    cloudHistorySyncInFlight = true;
    try {
      const remoteSnap = await window.DihStorage.load('dih_autosync_snapshot');
      if (remoteSnap && typeof remoteSnap === 'object') {
        let updated = false;
        if (Array.isArray(remoteSnap.conversations) && remoteSnap.conversations.length > 0) {
          const byId = new Map(state.conversations.map((c) => [c.id, c]));
          for (const rawChat of remoteSnap.conversations) {
            const clean = sanitizeConversation(rawChat);
            if (!clean) continue;
            const localChat = byId.get(clean.id);
            if (!localChat || (clean.updatedAt || 0) > (localChat.updatedAt || 0)) {
              byId.set(clean.id, clean);
              updated = true;
            }
          }
          if (updated) {
            state.conversations = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            safeStorageSet(STORAGE_KEYS.conversations, state.conversations);
          }
        }
        if (Array.isArray(remoteSnap.agents) && remoteSnap.agents.length > 0) {
          const agentById = new Map(state.agents.map((a) => [a.id, a]));
          let agentsUpdated = false;
          for (const rawAgent of remoteSnap.agents) {
            const clean = sanitizeAgent(rawAgent);
            if (!clean) continue;
            const localAgent = agentById.get(clean.id);
            if (!localAgent || (clean.updatedAt || 0) > (localAgent.updatedAt || 0)) {
              agentById.set(clean.id, clean);
              agentsUpdated = true;
            }
          }
          if (agentsUpdated) {
            state.agents = Array.from(agentById.values());
            safeStorageSet(STORAGE_KEYS.agents, state.agents);
            updated = true;
          }
        }
        if (updated) {
          renderAll();
          scrollToBottom(true);
        }
      }
      if (typeof window.DihStorage.flushCloudQueue === 'function') {
        await window.DihStorage.flushCloudQueue().catch(() => {});
      }
      triggerCloudAutoSync();
    } catch (_) {
      // Mantém dados locais intactos em caso de falha na rede
    } finally {
      cloudHistorySyncInFlight = false;
    }
  }

  async function handleCloudOAuth(provider, opts) {
    const options = opts || {};
    const feedbackEl = options.feedbackEl || dom.cloudAuthFeedback;
    if (!window.DihStorage || !feedbackEl) return;
    const rawUrl = (dom.cloudEndpointInput && dom.cloudEndpointInput.value.trim()) || state.settings.cloudEndpoint || '';
    const supabaseUrl = normalizeBaseUrl(rawUrl);
    const supabaseAnonKey = ((dom.cloudAnonKeyInput && dom.cloudAnonKeyInput.value.trim()) || state.settings.cloudAnonKey || '').slice(0, 512);
    if (!supabaseUrl || !supabaseAnonKey) {
      feedbackEl.hidden = false;
      feedbackEl.className = 'connection-feedback error';
      feedbackEl.textContent = 'Configure a URL do projeto Supabase e a Anon Key em Configurações → Dados & Backup antes de iniciar o login social.';
      return;
    }
    // Persiste URL/AnonKey e modo cloud antes do redirecionamento OAuth
    state.settings.storageMode = 'cloud';
    state.settings.cloudProvider = 'supabase';
    state.settings.cloudEndpoint = supabaseUrl;
    state.settings.cloudAnonKey = supabaseAnonKey;
    saveSettings();
    syncStorageAdapterConfig();

    try {
      feedbackEl.hidden = false;
      feedbackEl.className = 'connection-feedback';
      feedbackEl.textContent = 'Redirecionando para login com ' + provider + '...';
      await window.DihStorage.signInWithProvider(provider, { supabaseUrl, supabaseAnonKey });
    } catch (err) {
      feedbackEl.className = 'connection-feedback error';
      feedbackEl.textContent = err && err.message ? err.message : 'Falha ao iniciar OAuth.';
    }
  }

  async function handleCloudLogin(opts) {
    const options = opts || {};
    const feedbackEl = options.feedbackEl || dom.cloudAuthFeedback;
    const triggerBtn = options.triggerBtn || dom.cloudLoginBtn;
    if (!window.DihStorage || !feedbackEl) return;
    const provider = options.provider || (dom.cloudProviderSelect ? dom.cloudProviderSelect.value : state.settings.cloudProvider || 'supabase');
    if (triggerBtn) triggerBtn.disabled = true;
    feedbackEl.hidden = false;
    feedbackEl.className = 'connection-feedback';
    feedbackEl.textContent = 'Autenticando na nuvem...';
    try {
      const endpointUrl = (dom.cloudEndpointInput && dom.cloudEndpointInput.value.trim()) || state.settings.cloudEndpoint || '';
      const anonKey = (dom.cloudAnonKeyInput && dom.cloudAnonKeyInput.value.trim()) || state.settings.cloudAnonKey || '';
      const email = options.email !== undefined ? String(options.email).trim() : (dom.cloudEmailInput ? dom.cloudEmailInput.value.trim() : '');
      const password = options.password !== undefined ? String(options.password) : (dom.cloudPasswordInput ? dom.cloudPasswordInput.value : '');
      const session =
        provider === 'supabase'
          ? await window.DihStorage.signInWithEmail(email, password, { supabaseUrl: endpointUrl, supabaseAnonKey: anonKey })
          : await window.DihStorage.signInCloud({ provider, endpointUrl, anonKey, email, password });
      if (dom.cloudPasswordInput) dom.cloudPasswordInput.value = '';
      if (dom.entryPasswordInput) dom.entryPasswordInput.value = '';
      state.settings.storageMode = 'cloud';
      state.settings.cloudProvider = provider;
      if (endpointUrl) state.settings.cloudEndpoint = normalizeBaseUrl(endpointUrl);
      if (anonKey) state.settings.cloudAnonKey = anonKey.slice(0, 512);
      if (session && session.email) state.settings.cloudEmail = session.email;
      saveSettings();
      syncStorageAdapterConfig();
      feedbackEl.className = 'connection-feedback ok';
      feedbackEl.textContent = 'Conectado em ' + session.provider + (session.email ? ' (' + session.email + ')' : '') + '.';
      renderStorageModeUI('cloud');
      renderSidebarAccountCard();
      markCloudSessionConfirmed();
      closeAuthGate();
      await syncCloudHistoryOnLogin();
      showToast('Sessão de nuvem conectada.');
    } catch (err) {
      feedbackEl.className = 'connection-feedback error';
      feedbackEl.textContent = err && err.message ? err.message : 'Falha ao conectar na nuvem.';
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
    }
  }

  async function handleCloudLogout() {
    if (!window.DihStorage) return;
    await window.DihStorage.signOut();
    if (dom.cloudAuthFeedback) {
      dom.cloudAuthFeedback.hidden = false;
      dom.cloudAuthFeedback.className = 'connection-feedback';
      dom.cloudAuthFeedback.textContent = 'Sessão de nuvem encerrada. Dados locais preservados.';
    }
    renderStorageModeUI(dom.storageModeSelect ? dom.storageModeSelect.value : 'cloud');
    showToast('Sessão de nuvem encerrada.');
  }

  async function handleCloudFlushQueue() {
    if (!window.DihStorage) return;
    dom.cloudFlushQueueBtn.disabled = true;
    try {
      const res = await window.DihStorage.flushCloudQueue();
      renderStorageModeUI(dom.storageModeSelect ? dom.storageModeSelect.value : 'cloud');
      showToast(
        res.flushed > 0
          ? res.flushed + ' alteração(ões) enviada(s) para a nuvem.'
          : (res.remaining > 0 ? res.remaining + ' item(ns) aguardando conexão/login.' : 'Fila offline vazia.')
      );
    } finally {
      dom.cloudFlushQueueBtn.disabled = false;
    }
  }

  /* ========================================================================
     v2.3.0: Perfis de Estilo & Modelos (Imagem e Vídeo)
     ======================================================================== */

  function saveMediaProfiles() {
    safeStorageSet(STORAGE_KEYS.mediaProfiles, state.mediaProfiles);
    scheduleAutoSync();
    triggerCloudAutoSync();
  }

  function resolveMediaStyleProfile(kind, explicitSlug) {
    const bucket = kind === 'video' ? 'video' : 'image';
    const list = Array.isArray(state.mediaProfiles && state.mediaProfiles[bucket])
      ? state.mediaProfiles[bucket]
      : [];
    if (list.length === 0) return null;

    if (explicitSlug) {
      const target = explicitSlug.toLowerCase();
      const matched = list.find(
        (p) =>
          (p.slug && p.slug.toLowerCase() === target) ||
          (p.name && p.name.toLowerCase() === target)
      );
      if (matched) return matched;
    }

    const activeSlug = bucket === 'video' ? state.settings.activeVideoStyle : state.settings.activeImageStyle;
    return list.find((p) => p.slug === activeSlug) || list[0];
  }

  function renderComposerMediaStyleSelect() {
    if (!dom.composerMediaStyleSelect) return;
    const sel = dom.composerMediaStyleSelect;
    sel.textContent = '';

    const imgList = Array.isArray(state.mediaProfiles.image) ? state.mediaProfiles.image : [];
    const vidList = Array.isArray(state.mediaProfiles.video) ? state.mediaProfiles.video : [];

    if (imgList.length > 0) {
      const imgGroup = document.createElement('optgroup');
      imgGroup.label = 'Imagem (/imagem)';
      for (const p of imgList) {
        const opt = document.createElement('option');
        opt.value = 'image:' + p.slug;
        opt.textContent = '🎨 ' + p.name;
        imgGroup.appendChild(opt);
      }
      sel.appendChild(imgGroup);
    }

    if (vidList.length > 0) {
      const vidGroup = document.createElement('optgroup');
      vidGroup.label = 'Vídeo (/video)';
      for (const p of vidList) {
        const opt = document.createElement('option');
        opt.value = 'video:' + p.slug;
        opt.textContent = '🎬 ' + p.name;
        vidGroup.appendChild(opt);
      }
      sel.appendChild(vidGroup);
    }

    const preferredVal = 'image:' + (state.settings.activeImageStyle || (imgList[0] ? imgList[0].slug : 'realista'));
    if ([...sel.options].some((o) => o.value === preferredVal)) {
      sel.value = preferredVal;
    }
  }

  function loadMediaStyleIntoForm(profile) {
    const isVideo = state.activeMediaStyleTab === 'video';
    if (dom.mediaStyleNegativeGroup) dom.mediaStyleNegativeGroup.hidden = isVideo;
    if (dom.mediaStyleDimsGroup) dom.mediaStyleDimsGroup.hidden = isVideo;
    if (dom.mediaStyleWorkflowGroup) dom.mediaStyleWorkflowGroup.hidden = !isVideo;

    if (!profile) {
      if (dom.mediaStyleNameInput) dom.mediaStyleNameInput.value = '';
      if (dom.mediaStyleSlugInput) dom.mediaStyleSlugInput.value = '';
      if (dom.mediaStyleCheckpointInput) dom.mediaStyleCheckpointInput.value = '';
      if (dom.mediaStylePrefixInput) dom.mediaStylePrefixInput.value = '';
      if (dom.mediaStyleSuffixInput) dom.mediaStyleSuffixInput.value = '';
      if (dom.mediaStyleNegativeInput) dom.mediaStyleNegativeInput.value = '';
      if (dom.mediaStyleWidthInput) dom.mediaStyleWidthInput.value = '768';
      if (dom.mediaStyleHeightInput) dom.mediaStyleHeightInput.value = '768';
      if (dom.mediaStyleStepsInput) dom.mediaStyleStepsInput.value = '20';
      if (dom.mediaStyleWorkflowInput) dom.mediaStyleWorkflowInput.value = '';
      return;
    }

    if (dom.mediaStyleNameInput) dom.mediaStyleNameInput.value = profile.name || '';
    if (dom.mediaStyleSlugInput) dom.mediaStyleSlugInput.value = profile.slug || '';
    if (dom.mediaStyleCheckpointInput) dom.mediaStyleCheckpointInput.value = profile.checkpoint || '';
    if (dom.mediaStylePrefixInput) dom.mediaStylePrefixInput.value = profile.promptPrefix || '';
    if (dom.mediaStyleSuffixInput) dom.mediaStyleSuffixInput.value = profile.promptSuffix || '';
    if (dom.mediaStyleNegativeInput) dom.mediaStyleNegativeInput.value = profile.negativePrompt || '';
    if (dom.mediaStyleWidthInput) dom.mediaStyleWidthInput.value = String(profile.width || 768);
    if (dom.mediaStyleHeightInput) dom.mediaStyleHeightInput.value = String(profile.height || 768);
    if (dom.mediaStyleStepsInput) dom.mediaStyleStepsInput.value = String(profile.steps || 20);
    if (dom.mediaStyleWorkflowInput) dom.mediaStyleWorkflowInput.value = profile.workflowJson || '';
  }

  function renderMediaStylesEditor() {
    if (!dom.mediaStyleSelect) return;
    const bucket = state.activeMediaStyleTab === 'video' ? 'video' : 'image';
    if (dom.mediaStyleTabImageBtn) dom.mediaStyleTabImageBtn.classList.toggle('active', bucket === 'image');
    if (dom.mediaStyleTabVideoBtn) dom.mediaStyleTabVideoBtn.classList.toggle('active', bucket === 'video');

    const list = Array.isArray(state.mediaProfiles[bucket]) ? state.mediaProfiles[bucket] : [];
    dom.mediaStyleSelect.textContent = '';
    for (const p of list) {
      const opt = document.createElement('option');
      opt.value = p.slug;
      opt.textContent = p.name + ' (--estilo=' + p.slug + ')';
      dom.mediaStyleSelect.appendChild(opt);
    }

    const activeSlug = bucket === 'video' ? state.settings.activeVideoStyle : state.settings.activeImageStyle;
    const selected = list.find((p) => p.slug === activeSlug) || list[0] || null;
    if (selected) {
      dom.mediaStyleSelect.value = selected.slug;
    }
    loadMediaStyleIntoForm(selected);
  }

  function handleNewMediaStyle() {
    loadMediaStyleIntoForm(null);
    if (dom.mediaStyleEditorDetails) dom.mediaStyleEditorDetails.open = true;
    if (dom.mediaStyleNameInput) dom.mediaStyleNameInput.focus();
  }

  function handleSaveMediaStyle() {
    const bucket = state.activeMediaStyleTab === 'video' ? 'video' : 'image';
    const name = dom.mediaStyleNameInput ? dom.mediaStyleNameInput.value.trim().slice(0, 40) : '';
    if (!name) {
      showToast('Informe um nome para o perfil de estilo.');
      if (dom.mediaStyleNameInput) dom.mediaStyleNameInput.focus();
      return;
    }
    const slugFn = window.DihMediaLocal && typeof window.DihMediaLocal.slugifyStyle === 'function'
      ? window.DihMediaLocal.slugifyStyle
      : (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    const rawSlug = dom.mediaStyleSlugInput ? dom.mediaStyleSlugInput.value.trim() : '';
    const slug = slugFn(rawSlug || name) || 'estilo-' + Date.now().toString(36).slice(-4);

    const record = bucket === 'video'
      ? {
          id: 'vid-' + slug,
          slug,
          name,
          checkpoint: dom.mediaStyleCheckpointInput ? dom.mediaStyleCheckpointInput.value.trim().slice(0, 160) : '',
          promptPrefix: dom.mediaStylePrefixInput ? dom.mediaStylePrefixInput.value.trim().slice(0, 400) : '',
          promptSuffix: dom.mediaStyleSuffixInput ? dom.mediaStyleSuffixInput.value.trim().slice(0, 400) : '',
          workflowJson: dom.mediaStyleWorkflowInput ? dom.mediaStyleWorkflowInput.value.trim().slice(0, 64000) : ''
        }
      : {
          id: 'img-' + slug,
          slug,
          name,
          checkpoint: dom.mediaStyleCheckpointInput ? dom.mediaStyleCheckpointInput.value.trim().slice(0, 160) : '',
          promptPrefix: dom.mediaStylePrefixInput ? dom.mediaStylePrefixInput.value.trim().slice(0, 400) : '',
          promptSuffix: dom.mediaStyleSuffixInput ? dom.mediaStyleSuffixInput.value.trim().slice(0, 400) : '',
          negativePrompt: dom.mediaStyleNegativeInput ? dom.mediaStyleNegativeInput.value.trim().slice(0, 400) : '',
          width: clampNumber(dom.mediaStyleWidthInput ? dom.mediaStyleWidthInput.value : 768, 256, 1536, 768),
          height: clampNumber(dom.mediaStyleHeightInput ? dom.mediaStyleHeightInput.value : 768, 256, 1536, 768),
          steps: clampNumber(dom.mediaStyleStepsInput ? dom.mediaStyleStepsInput.value : 20, 1, 80, 20)
        };

    const list = Array.isArray(state.mediaProfiles[bucket]) ? state.mediaProfiles[bucket] : [];
    const idx = list.findIndex((p) => p.slug === slug);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    state.mediaProfiles[bucket] = list;
    if (bucket === 'video') {
      state.settings.activeVideoStyle = slug;
    } else {
      state.settings.activeImageStyle = slug;
    }
    saveSettings();
    saveMediaProfiles();
    renderMediaStylesEditor();
    renderComposerMediaStyleSelect();
    showToast('Perfil de estilo "' + name + '" (--estilo=' + slug + ') salvo.');
  }

  function handleDeleteMediaStyle() {
    const bucket = state.activeMediaStyleTab === 'video' ? 'video' : 'image';
    const list = Array.isArray(state.mediaProfiles[bucket]) ? state.mediaProfiles[bucket] : [];
    if (list.length <= 1) {
      showToast('Mantenha ao menos 1 perfil de estilo.');
      return;
    }
    const slug = dom.mediaStyleSelect ? dom.mediaStyleSelect.value : '';
    const target = list.find((p) => p.slug === slug);
    if (!target) return;
    state.mediaProfiles[bucket] = list.filter((p) => p.slug !== slug);
    const nextSlug = state.mediaProfiles[bucket][0].slug;
    if (bucket === 'video') {
      state.settings.activeVideoStyle = nextSlug;
    } else {
      state.settings.activeImageStyle = nextSlug;
    }
    saveSettings();
    saveMediaProfiles();
    renderMediaStylesEditor();
    renderComposerMediaStyleSelect();
    showToast('Perfil "' + target.name + '" removido.');
  }

  function openSettingsModal() {
    switchSettingsTab(state.activeSettingsTab || 'ai');
    renderProfilesUI();
    renderMediaStylesEditor();
    dom.profileNameInput.value = '';
    syncProviderUI(state.settings.provider, false);
    dom.baseUrlInput.value = state.settings.baseUrl;
    dom.modelInput.value = state.settings.model;
    dom.timeoutInput.value = String(state.settings.timeoutSec);
    dom.contextLimitInput.value = String(state.settings.contextLimit);
    dom.apiKeyInput.value = state.settings.apiKey;
    dom.ragEnabledToggle.checked = state.settings.ragEnabled;
    dom.toolsEnabledToggle.checked = state.settings.toolsEnabled;
    dom.confirmToolsToggle.checked = state.settings.confirmToolActions;
    dom.voiceLangSelect.value = state.settings.voiceLang || 'pt-BR';
    dom.voiceAutoSendToggle.checked = state.settings.voiceAutoSend;
    dom.ttsAutoReadToggle.checked = state.settings.ttsAutoRead;
    dom.ttsRateInput.value = String(state.settings.ttsRate);
    dom.ttsRateValue.textContent = Number(state.settings.ttsRate).toFixed(1) + 'x';
    loadTtsVoices();
    dom.localTtsEnabledToggle.checked = state.settings.localTtsEnabled;
    dom.localTtsUrlInput.value = state.settings.localTtsUrl;
    dom.localTtsVoiceInput.value = state.settings.localTtsVoice;
    dom.localSttEnabledToggle.checked = state.settings.localSttEnabled;
    dom.localSttUrlInput.value = state.settings.localSttUrl;
    dom.localSttModelInput.value = state.settings.localSttModel;
    dom.localImageEnabledToggle.checked = state.settings.localImageEnabled;
    dom.localImageEngineSelect.value = state.settings.localImageEngine;
    dom.localImageUrlInput.value = state.settings.localImageUrl;
    dom.localImageWidthInput.value = String(state.settings.localImageWidth);
    dom.localImageHeightInput.value = String(state.settings.localImageHeight);
    dom.localImageStepsInput.value = String(state.settings.localImageSteps);
    dom.localVideoEnabledToggle.checked = state.settings.localVideoEnabled;
    dom.localVideoUrlInput.value = state.settings.localVideoUrl;
    dom.localVideoWorkflowInput.value = state.settings.localVideoWorkflow;
    dom.bridgeEnabledToggle.checked = state.settings.bridgeEnabled;
    dom.bridgeUrlInput.value = state.settings.bridgeUrl;
    dom.bridgeTokenInput.value = state.settings.bridgeToken;
    dom.bridgeSyncEnabledToggle.checked = state.settings.bridgeSyncEnabled;
    if (dom.storageModeSelect) dom.storageModeSelect.value = state.settings.storageMode || 'local';
    if (dom.cloudProviderSelect) dom.cloudProviderSelect.value = state.settings.cloudProvider || 'supabase';
    if (dom.cloudEndpointInput) dom.cloudEndpointInput.value = state.settings.cloudEndpoint || '';
    if (dom.cloudAnonKeyInput) dom.cloudAnonKeyInput.value = state.settings.cloudAnonKey || '';
    if (dom.cloudEmailInput) dom.cloudEmailInput.value = state.settings.cloudEmail || '';
    if (dom.cloudPasswordInput) dom.cloudPasswordInput.value = '';
    if (dom.cloudAuthFeedback) dom.cloudAuthFeedback.hidden = true;
    renderStorageModeUI(state.settings.storageMode || 'local');
    updateBridgeSyncStatusUI();
    dom.connectionFeedback.hidden = true;
    dom.bridgeFeedback.hidden = true;
    dom.localTtsFeedback.hidden = true;
    dom.localSttFeedback.hidden = true;
    dom.localImageFeedback.hidden = true;
    dom.localVideoFeedback.hidden = true;
    populateModelSelect(state.availableModels, state.settings.model);
    openModal(dom.settingsModal);
  }

  async function handleSyncNowInModal() {
    const draft = {
      bridgeUrl: dom.bridgeUrlInput.value.trim() || DEFAULT_SETTINGS.bridgeUrl,
      bridgeToken: dom.bridgeTokenInput.value.trim()
    };
    dom.syncNowBtn.disabled = true;
    dom.syncNowBtn.textContent = 'Sincronizando...';
    try {
      await syncWithBridge({ manual: true, customCfg: draft });
    } finally {
      dom.syncNowBtn.disabled = false;
      dom.syncNowBtn.textContent = 'Sincronizar agora';
    }
  }

  async function handleTestLocalTts() {
    if (!window.DihMediaLocal) return;
    const url = dom.localTtsUrlInput.value.trim() || DEFAULT_SETTINGS.localTtsUrl;
    const voice = dom.localTtsVoiceInput.value.trim() || DEFAULT_SETTINGS.localTtsVoice;
    dom.testLocalTtsBtn.disabled = true;
    dom.testLocalTtsBtn.textContent = 'Testando...';
    dom.localTtsFeedback.hidden = true;
    try {
      const res = await window.DihMediaLocal.testLocalTTS({ url, voice, rate: Number(dom.ttsRateInput.value) || 1.0 });
      dom.localTtsFeedback.hidden = false;
      dom.localTtsFeedback.className = 'connection-feedback success';
      dom.localTtsFeedback.textContent = 'Conectado em ' + res.latencyMs + 'ms · Áudio recebido (' + Math.round(res.bytes / 1024) + ' KB).';
    } catch (err) {
      const info = classifyError(err, { provider: 'openai', baseUrl: url, model: voice, timeoutSec: 30 });
      dom.localTtsFeedback.hidden = false;
      dom.localTtsFeedback.className = 'connection-feedback error';
      dom.localTtsFeedback.textContent = info.title + ': ' + info.detail;
    } finally {
      dom.testLocalTtsBtn.disabled = false;
      dom.testLocalTtsBtn.textContent = 'Testar Voz Local';
    }
  }

  async function handleTestLocalImage() {
    if (!window.DihMediaLocal) return;
    const engine = dom.localImageEngineSelect.value === 'comfyui' ? 'comfyui' : 'a1111';
    const url = dom.localImageUrlInput.value.trim() || (engine === 'comfyui' ? 'http://127.0.0.1:8188' : 'http://127.0.0.1:7860');
    dom.testLocalImageBtn.disabled = true;
    dom.testLocalImageBtn.textContent = 'Testando...';
    dom.localImageFeedback.hidden = true;
    try {
      const res = await window.DihMediaLocal.testImageServer({ engine, url });
      dom.localImageFeedback.hidden = false;
      dom.localImageFeedback.className = 'connection-feedback success';
      dom.localImageFeedback.textContent = 'Servidor de Imagem online (' + (engine === 'comfyui' ? 'ComfyUI' : 'A1111/Forge') + ') em ' + res.latencyMs + 'ms.';
    } catch (err) {
      const info = classifyError(err, { provider: 'openai', baseUrl: url, model: engine, timeoutSec: 10 });
      dom.localImageFeedback.hidden = false;
      dom.localImageFeedback.className = 'connection-feedback error';
      dom.localImageFeedback.textContent = info.title + ': ' + info.detail;
    } finally {
      dom.testLocalImageBtn.disabled = false;
      dom.testLocalImageBtn.textContent = 'Testar Imagem';
    }
  }

  async function handleTestLocalVideo() {
    if (!window.DihMediaLocal) return;
    const url = dom.localVideoUrlInput.value.trim() || DEFAULT_SETTINGS.localVideoUrl;
    dom.testLocalVideoBtn.disabled = true;
    dom.testLocalVideoBtn.textContent = 'Testando...';
    dom.localVideoFeedback.hidden = true;
    try {
      const res = await window.DihMediaLocal.testVideoServer({ url });
      dom.localVideoFeedback.hidden = false;
      dom.localVideoFeedback.className = 'connection-feedback success';
      dom.localVideoFeedback.textContent = 'Servidor de Vídeo (ComfyUI) online em ' + res.latencyMs + 'ms.';
    } catch (err) {
      const info = classifyError(err, { provider: 'openai', baseUrl: url, model: 'ComfyUI', timeoutSec: 10 });
      dom.localVideoFeedback.hidden = false;
      dom.localVideoFeedback.className = 'connection-feedback error';
      dom.localVideoFeedback.textContent = info.title + ': ' + info.detail;
    } finally {
      dom.testLocalVideoBtn.disabled = false;
      dom.testLocalVideoBtn.textContent = 'Testar Vídeo';
    }
  }

  async function handleTestBridgeInModal() {
    const draft = {
      bridgeUrl: dom.bridgeUrlInput.value.trim() || DEFAULT_SETTINGS.bridgeUrl,
      bridgeToken: dom.bridgeTokenInput.value.trim()
    };

    dom.testBridgeBtn.disabled = true;
    dom.testBridgeBtn.textContent = 'Testando...';
    dom.bridgeFeedback.hidden = true;

    try {
      const health = await callBridge('/health', 'GET', undefined, draft);
      dom.bridgeFeedback.hidden = false;
      dom.bridgeFeedback.className = 'connection-feedback success';
      dom.bridgeFeedback.textContent =
        'Conectada (v' + (health.version || '1.4.0') + ') · Pasta raiz: ' + (health.rootName || '.') + '.';
    } catch (err) {
      dom.bridgeFeedback.hidden = false;
      dom.bridgeFeedback.className = 'connection-feedback error';
      dom.bridgeFeedback.textContent =
        'Offline: ' + (err && err.message ? err.message : 'não foi possível conectar à Ponte Local.');
    } finally {
      dom.testBridgeBtn.disabled = false;
      dom.testBridgeBtn.textContent = 'Testar Ponte';
    }
  }

  async function handleTestConnectionInModal() {
    const draft = {
      provider: modalProviderDraft,
      baseUrl: dom.baseUrlInput.value.trim(),
      apiKey: dom.apiKeyInput.value.trim(),
      timeoutSec: clampNumber(dom.timeoutInput.value, 0, 600, 300)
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

    const normalizedBridgeUrl = normalizeBaseUrl(dom.bridgeUrlInput.value) || DEFAULT_SETTINGS.bridgeUrl;

    state.settings = {
      provider: modalProviderDraft,
      baseUrl: normalizedUrl,
      model: dom.modelInput.value.trim().slice(0, 160),
      apiKey: dom.apiKeyInput.value.trim().slice(0, 512),
      timeoutSec: clampNumber(dom.timeoutInput.value, 0, 600, 300),
      contextLimit: clampNumber(dom.contextLimitInput.value, 4, 60, 24),
      ragEnabled: dom.ragEnabledToggle.checked,
      toolsEnabled: dom.toolsEnabledToggle.checked,
      confirmToolActions: dom.confirmToolsToggle.checked,
      voiceLang: ['pt-BR', 'en-US', 'es-ES'].includes(dom.voiceLangSelect.value) ? dom.voiceLangSelect.value : 'pt-BR',
      voiceAutoSend: dom.voiceAutoSendToggle.checked,
      ttsAutoRead: dom.ttsAutoReadToggle.checked,
      ttsVoiceURI: String(dom.ttsVoiceSelect.value || '').slice(0, 200),
      ttsRate: clampNumber(dom.ttsRateInput.value, 0.8, 1.5, 1.0),
      localTtsEnabled: dom.localTtsEnabledToggle.checked,
      localTtsUrl: normalizeBaseUrl(dom.localTtsUrlInput.value) || DEFAULT_SETTINGS.localTtsUrl,
      localTtsVoice: dom.localTtsVoiceInput.value.trim().slice(0, 120) || DEFAULT_SETTINGS.localTtsVoice,
      localSttEnabled: dom.localSttEnabledToggle.checked,
      localSttUrl: normalizeBaseUrl(dom.localSttUrlInput.value) || DEFAULT_SETTINGS.localSttUrl,
      localSttModel: dom.localSttModelInput.value.trim().slice(0, 120) || DEFAULT_SETTINGS.localSttModel,
      localImageEnabled: dom.localImageEnabledToggle.checked,
      localImageEngine: dom.localImageEngineSelect.value === 'comfyui' ? 'comfyui' : 'a1111',
      localImageUrl: normalizeBaseUrl(dom.localImageUrlInput.value) || DEFAULT_SETTINGS.localImageUrl,
      localImageWidth: clampNumber(dom.localImageWidthInput.value, 256, 1536, 1024),
      localImageHeight: clampNumber(dom.localImageHeightInput.value, 256, 1536, 1024),
      localImageSteps: clampNumber(dom.localImageStepsInput.value, 1, 80, 24),
      localVideoEnabled: dom.localVideoEnabledToggle.checked,
      localVideoUrl: normalizeBaseUrl(dom.localVideoUrlInput.value) || DEFAULT_SETTINGS.localVideoUrl,
      localVideoWorkflow: dom.localVideoWorkflowInput.value.trim().slice(0, 64000),
      activeImageStyle: state.settings.activeImageStyle || DEFAULT_SETTINGS.activeImageStyle,
      activeVideoStyle: state.settings.activeVideoStyle || DEFAULT_SETTINGS.activeVideoStyle,
      mediaAspectRatio: state.settings.mediaAspectRatio || DEFAULT_SETTINGS.mediaAspectRatio,
      mediaQuality: state.settings.mediaQuality || DEFAULT_SETTINGS.mediaQuality,
      mediaOutputScale: state.settings.mediaOutputScale || DEFAULT_SETTINGS.mediaOutputScale,
      mediaPromptRefine: typeof state.settings.mediaPromptRefine === 'boolean'
        ? state.settings.mediaPromptRefine
        : DEFAULT_SETTINGS.mediaPromptRefine,
      bridgeEnabled: dom.bridgeEnabledToggle.checked,
      bridgeUrl: normalizedBridgeUrl,
      bridgeToken: dom.bridgeTokenInput.value.trim().slice(0, 256),
      bridgeSyncEnabled: dom.bridgeSyncEnabledToggle.checked,
      storageMode: dom.storageModeSelect && ['local', 'lan', 'cloud'].includes(dom.storageModeSelect.value)
        ? dom.storageModeSelect.value
        : 'local',
      cloudProvider: dom.cloudProviderSelect && dom.cloudProviderSelect.value === 'gdrive' ? 'gdrive' : 'supabase',
      cloudEndpoint: dom.cloudEndpointInput ? normalizeBaseUrl(dom.cloudEndpointInput.value) : '',
      cloudAnonKey: dom.cloudAnonKeyInput ? dom.cloudAnonKeyInput.value.trim().slice(0, 512) : '',
      cloudEmail: dom.cloudEmailInput ? dom.cloudEmailInput.value.trim().slice(0, 160) : ''
    };

    saveSettings();
    syncStorageAdapterConfig();
    renderHeader();
    renderProfilesUI();
    renderComposerMediaStyleSelect();
    closeModal(dom.settingsModal);
    showToast('Configurações salvas.');
    testConnectionAndListModels();
    if (state.settings.bridgeEnabled && state.settings.bridgeSyncEnabled && state.settings.bridgeToken) {
      scheduleAutoSync();
    }
  }

  function exportBackupJson() {
    // Omite apiKey, bridgeToken e cloudAnonKey por segurança ao exportar backup
    const safeSettings = { ...state.settings, apiKey: '', bridgeToken: '', cloudAnonKey: '' };
    const memData = window.DihMemory ? window.DihMemory.exportData() : { memories: [], documents: [], notes: [] };
    const payload = {
      app: 'dih-agents-pwa',
      version: '2.3.0',
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      profiles: state.profiles,
      mediaProfiles: state.mediaProfiles,
      agents: state.agents,
      conversations: state.conversations,
      memories: memData.memories,
      documents: memData.documents,
      notes: memData.notes,
      tombstones: state.tombstones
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
    showToast('Backup JSON exportado (sem chaves ou tokens sensíveis).');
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
            timeoutSec: clampNumber(data.settings.timeoutSec, 0, 600, state.settings.timeoutSec),
            contextLimit: clampNumber(data.settings.contextLimit, 4, 60, state.settings.contextLimit),
            ragEnabled: data.settings.ragEnabled !== false,
            toolsEnabled: data.settings.toolsEnabled !== false,
            confirmToolActions: data.settings.confirmToolActions !== false,
            voiceLang: ['pt-BR', 'en-US', 'es-ES'].includes(data.settings.voiceLang) ? data.settings.voiceLang : state.settings.voiceLang,
            voiceAutoSend: Boolean(data.settings.voiceAutoSend),
            ttsAutoRead: Boolean(data.settings.ttsAutoRead),
            ttsVoiceURI: typeof data.settings.ttsVoiceURI === 'string' ? data.settings.ttsVoiceURI.slice(0, 200) : state.settings.ttsVoiceURI,
            ttsRate: clampNumber(data.settings.ttsRate, 0.8, 1.5, state.settings.ttsRate),
            localTtsEnabled: Boolean(data.settings.localTtsEnabled),
            localTtsUrl: normalizeBaseUrl(data.settings.localTtsUrl) || state.settings.localTtsUrl,
            localTtsVoice: typeof data.settings.localTtsVoice === 'string' ? data.settings.localTtsVoice.slice(0, 120) : state.settings.localTtsVoice,
            localSttEnabled: Boolean(data.settings.localSttEnabled),
            localSttUrl: normalizeBaseUrl(data.settings.localSttUrl) || state.settings.localSttUrl,
            localSttModel: typeof data.settings.localSttModel === 'string' ? data.settings.localSttModel.slice(0, 120) : state.settings.localSttModel,
            localImageEnabled: Boolean(data.settings.localImageEnabled),
            localImageEngine: data.settings.localImageEngine === 'comfyui' ? 'comfyui' : 'a1111',
            localImageUrl: normalizeBaseUrl(data.settings.localImageUrl) || state.settings.localImageUrl,
            localImageWidth: clampNumber(data.settings.localImageWidth, 256, 1536, state.settings.localImageWidth),
            localImageHeight: clampNumber(data.settings.localImageHeight, 256, 1536, state.settings.localImageHeight),
            localImageSteps: clampNumber(data.settings.localImageSteps, 1, 80, state.settings.localImageSteps),
            localVideoEnabled: Boolean(data.settings.localVideoEnabled),
            localVideoUrl: normalizeBaseUrl(data.settings.localVideoUrl) || state.settings.localVideoUrl,
            localVideoWorkflow: typeof data.settings.localVideoWorkflow === 'string' ? data.settings.localVideoWorkflow.slice(0, 64000) : state.settings.localVideoWorkflow,
            bridgeEnabled: Boolean(data.settings.bridgeEnabled),
            bridgeUrl: normalizeBaseUrl(data.settings.bridgeUrl) || state.settings.bridgeUrl,
            bridgeSyncEnabled: Boolean(data.settings.bridgeSyncEnabled)
          };
          saveSettings();
        }

        if (Array.isArray(data.profiles) && data.profiles.length > 0) {
          const validProfiles = data.profiles.map(sanitizeProfile).filter(Boolean);
          if (validProfiles.length > 0) {
            state.profiles = validProfiles;
            saveProfiles();
            renderProfilesUI();
          }
        }

        if (data.tombstones && typeof data.tombstones === 'object') {
          state.tombstones = sanitizeTombstones(data.tombstones);
          saveTombstones();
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
    const saved = await window.DihMemory.saveMemory({
      id: existingId || undefined,
      title,
      content,
      tags,
      active: existing ? existing.active : true
    });
    if (saved && saved.id) clearTombstone('memories', saved.id);

    resetMemoryForm();
    renderMemoryList();
    updateMemoryBadge();
    showToast(existingId ? 'Memória atualizada.' : 'Memória salva.');
    scheduleAutoSync();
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
      temperature: clampNumber(dom.agentTempInput.value, 0, 2, 0.7),
      updatedAt: Date.now()
    };

    const existingIdx = state.agents.findIndex((a) => a.id === agentObj.id);
    if (existingIdx >= 0) {
      state.agents[existingIdx] = agentObj;
    } else {
      state.agents.push(agentObj);
    }

    clearTombstone('agents', agentObj.id);
    state.activeAgentId = agentObj.id;
    saveAgents();
    saveUi();
    renderAll();
    closeModal(dom.agentModal);
    showToast('Agente salvo.');
    scheduleAutoSync();
  }

  function handleDeleteAgent() {
    if (state.agents.length <= 1) return;
    const id = dom.agentIdInput.value.trim();
    state.agents = state.agents.filter((a) => a.id !== id);
    if (state.activeAgentId === id) {
      state.activeAgentId = state.agents[0].id;
    }
    recordTombstone('agents', id);
    saveAgents();
    saveUi();
    renderAll();
    closeModal(dom.agentModal);
    showToast('Agente excluído.');
    scheduleAutoSync();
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
    stopSpeaking();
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
    renderTeamSelectors();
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

    // Busca instantânea, filtro por pastas, fixar e exclusão de conversas
    dom.sidebarSearchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderChatList();
    });

    dom.folderFilterBar.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-filter-folder]');
      if (!chip) return;
      state.activeFolder = chip.dataset.filterFolder || 'Todas';
      renderChatList();
    });

    dom.chatList.addEventListener('click', (e) => {
      const pinBtn = e.target.closest('[data-pin-chat]');
      if (pinBtn) {
        e.stopPropagation();
        const chat = state.conversations.find((c) => c.id === pinBtn.dataset.pinChat);
        if (chat) {
          chat.pinned = !chat.pinned;
          chat.updatedAt = Date.now();
          saveConversations();
          renderChatList();
          showToast(chat.pinned ? 'Conversa fixada.' : 'Conversa desafixada.');
          scheduleAutoSync();
        }
        return;
      }

      const folderBtn = e.target.closest('[data-folder-chat]');
      if (folderBtn) {
        e.stopPropagation();
        const chat = state.conversations.find((c) => c.id === folderBtn.dataset.folderChat);
        if (chat) {
          const current = chat.folder || 'Geral';
          const input = window.prompt(
            'Pasta / Tag da conversa (ex.: Geral, Trabalho, Estudos, Código ou personalizada):',
            current
          );
          if (input !== null) {
            chat.folder = input.trim().slice(0, 24) || 'Geral';
            chat.updatedAt = Date.now();
            saveConversations();
            renderChatList();
            showToast('Pasta atualizada para "' + chat.folder + '".');
            scheduleAutoSync();
          }
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-chat]');
      if (delBtn) {
        e.stopPropagation();
        const id = delBtn.dataset.deleteChat;
        state.conversations = state.conversations.filter((c) => c.id !== id);
        if (state.activeChatId === id) {
          stopSpeaking();
          state.activeChatId = null;
        }
        recordTombstone('conversations', id);
        saveConversations();
        saveUi();
        renderChatList();
        renderMessages();
        showToast('Conversa removida.');
        scheduleAutoSync();
        return;
      }

      const item = e.target.closest('[data-chat-id]');
      if (!item) return;
      stopSpeaking();
      if (state.isStreaming) stopStreaming();
      state.activeChatId = item.dataset.chatId;
      const chat = getActiveChat();
      if (chat && state.agents.some((a) => a.id === chat.agentId)) {
        state.activeAgentId = chat.agentId;
      }
      hideErrorBanner();
      saveUi();
      renderAll();
      scrollToBottom(true);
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

    // Ações dentro das mensagens (copiar/baixar/visualizar código, copiar/ouvir mensagem, regenerar, ferramentas)
    dom.messagesList.addEventListener('click', async (e) => {
      const copyCodeBtn = e.target.closest('[data-copy-code]');
      if (copyCodeBtn) {
        const entry = codeBlockRegistry.get(copyCodeBtn.dataset.copyCode);
        const code = entry ? entry.code : '';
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

      const dlCodeBtn = e.target.closest('[data-download-code]');
      if (dlCodeBtn) {
        const entry = codeBlockRegistry.get(dlCodeBtn.dataset.downloadCode);
        if (entry) downloadCodeSnippet(entry.code, entry.lang);
        return;
      }

      const previewCodeBtn = e.target.closest('[data-preview-code]');
      if (previewCodeBtn) {
        const entry = codeBlockRegistry.get(previewCodeBtn.dataset.previewCode);
        if (entry) openCodePreview(entry.code, entry.lang);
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

      const speakMsgBtn = e.target.closest('[data-speak-message]');
      if (speakMsgBtn) {
        const chat = getActiveChat();
        const msg = chat && chat.messages.find((m) => m.id === speakMsgBtn.dataset.speakMessage);
        if (msg) speakMessage(msg.id, msg.content);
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
        return;
      }

      const dlMediaBtn = e.target.closest('[data-download-media]');
      if (dlMediaBtn) {
        const mem = sessionMediaMap.get(dlMediaBtn.dataset.downloadMedia);
        if (mem && mem.url) {
          const a = document.createElement('a');
          a.href = mem.url;
          a.download = mem.filename || (mem.kind === 'video' ? 'video.mp4' : 'imagem.png');
          document.body.appendChild(a);
          a.click();
          a.remove();
          showToast('Download iniciado.');
        }
      }
    });

    // Voz Nativa (STT microfone + slider de velocidade TTS)
    dom.voiceInputBtn.addEventListener('click', toggleVoiceInput);
    dom.ttsRateInput.addEventListener('input', () => {
      dom.ttsRateValue.textContent = Number(dom.ttsRateInput.value).toFixed(1) + 'x';
    });

    // Anexos locais no chat (TXT, MD e PDF)
    dom.attachDocBtn.addEventListener('click', () => dom.docFileInput.click());
    dom.docFileInput.addEventListener('change', async (e) => {
      await handleAttachDocFiles(e.target.files);
      dom.docFileInput.value = '';
    });

    dom.attachedDocsBar.addEventListener('click', async (e) => {
      const rmBtn = e.target.closest('[data-remove-pending-doc]');
      if (rmBtn) {
        state.pendingDocs = state.pendingDocs.filter((d) => d.id !== rmBtn.dataset.removePendingDoc);
        renderAttachedDocsBar();
        updateSendButtonState();
        return;
      }
      const saveBtn = e.target.closest('[data-save-pending-doc]');
      if (saveBtn) {
        await savePendingDocToMemory(saveBtn.dataset.savePendingDoc);
      }
    });

    // Multimodalidade: clipe, remoção de preview, Ctrl+V e Drag & Drop
    dom.attachImageBtn.addEventListener('click', () => dom.imageFileInput.click());
    dom.imageFileInput.addEventListener('change', async (e) => {
      await addPendingImages(e.target.files);
      dom.imageFileInput.value = '';
    });

    dom.imagePreviewStrip.addEventListener('click', (e) => {
      const rmBtn = e.target.closest('[data-remove-pending-img]');
      if (!rmBtn) return;
      state.pendingImages = state.pendingImages.filter((im) => im.id !== rmBtn.dataset.removePendingImg);
      renderImagePreviews();
      updateSendButtonState();
    });

    dom.messageInput.addEventListener('paste', async (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const imageFiles = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        await addPendingImages(imageFiles);
      }
    });

    const routeDroppedFiles = async (fileList) => {
      const files = Array.from(fileList || []);
      const docFiles = [];
      const imgFiles = [];
      for (const f of files) {
        if (window.DihDocsLocal && window.DihDocsLocal.isSupportedDocFile(f)) {
          docFiles.push(f);
        } else if (f.type && f.type.startsWith('image/')) {
          imgFiles.push(f);
        }
      }
      if (docFiles.length > 0) await handleAttachDocFiles(docFiles);
      if (imgFiles.length > 0) await addPendingImages(imgFiles);
      if (docFiles.length === 0 && imgFiles.length === 0 && files.length > 0) {
        showToast('Formato não suportado. Arraste imagens ou arquivos .txt, .md e .pdf.');
      }
    };

    dom.composerForm.addEventListener('dragover', (e) => {
      e.preventDefault();
      dom.composerForm.classList.add('drag-over');
    });

    dom.composerForm.addEventListener('dragleave', (e) => {
      if (!dom.composerForm.contains(e.relatedTarget)) {
        dom.composerForm.classList.remove('drag-over');
      }
    });

    dom.composerForm.addEventListener('drop', async (e) => {
      e.preventDefault();
      dom.composerForm.classList.remove('drag-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        await routeDroppedFiles(e.dataTransfer.files);
      }
    });

    dom.messagesViewport.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        dom.messagesViewport.classList.add('drag-over-docs');
      }
    });

    dom.messagesViewport.addEventListener('dragleave', (e) => {
      if (!dom.messagesViewport.contains(e.relatedTarget)) {
        dom.messagesViewport.classList.remove('drag-over-docs');
      }
    });

    dom.messagesViewport.addEventListener('drop', async (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        e.preventDefault();
        dom.messagesViewport.classList.remove('drag-over-docs');
        await routeDroppedFiles(e.dataTransfer.files);
      }
    });

    // Modo Orquestrador (delegação automática pelo agente M)
    if (dom.orchestratorModeBtn) {
      dom.orchestratorModeBtn.addEventListener('click', () => {
        state.orchestratorMode = !state.orchestratorMode;
        saveUi();
        renderOrchestratorToggle();
        showToast(state.orchestratorMode ? 'Modo Orquestrador ativado (M delega automaticamente).' : 'Modo Orquestrador desativado.');
      });
    }

    // Modo Equipe (encadeamento de até 3 agentes)
    dom.teamModeBtn.addEventListener('click', () => {
      state.teamMode = !state.teamMode;
      saveUi();
      renderTeamSelectors();
    });

    [dom.teamSlot1, dom.teamSlot2, dom.teamSlot3].forEach((sel, idx) => {
      sel.addEventListener('change', () => {
        state.teamAgentIds[idx] = sel.value;
        saveUi();
      });
    });

    // Menu popup de atalhos / no composer
    dom.slashMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-slash-cmd]');
      if (btn) applySlashCommand(btn.dataset.slashCmd);
    });

    // Composer: Enter envia, Shift+Enter quebra linha, setas navegam no popup /
    dom.messageInput.addEventListener('input', () => {
      autoResizeTextarea();
      updateSendButtonState();
      updateSlashMenu();
      updateComposerMediaBarVisibility();
    });

    dom.messageInput.addEventListener('keydown', (e) => {
      if (dom.slashMenu && !dom.slashMenu.hidden) {
        const matches = getFilteredSlashCommands(dom.messageInput.value);
        if (matches.length > 0) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            state.slashIndex = (state.slashIndex + 1) % matches.length;
            updateSlashMenu();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            state.slashIndex = (state.slashIndex - 1 + matches.length) % matches.length;
            updateSlashMenu();
            return;
          }
          if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing)) {
            e.preventDefault();
            applySlashCommand(matches[state.slashIndex].cmd);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            hideSlashMenu();
            return;
          }
        }
      }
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

    // Perfis rápidos no Header & Abas das Configurações
    dom.headerProfileSelect.addEventListener('change', () => {
      if (dom.headerProfileSelect.value) {
        applyProfileById(dom.headerProfileSelect.value, false);
      }
    });

    dom.settingsTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-settings-tab]');
      if (btn) switchSettingsTab(btn.dataset.settingsTab);
    });

    dom.settingsProfileSelect.addEventListener('change', () => {
      if (dom.settingsProfileSelect.value) {
        applyProfileById(dom.settingsProfileSelect.value, true);
      }
    });
    dom.saveProfileBtn.addEventListener('click', handleSaveProfile);
    dom.deleteProfileBtn.addEventListener('click', handleDeleteProfile);

    // Settings Modal
    dom.providerOllamaBtn.addEventListener('click', () => syncProviderUI('ollama', true));
    dom.providerOpenaiBtn.addEventListener('click', () => syncProviderUI('openai', true));
    dom.testConnectionBtn.addEventListener('click', handleTestConnectionInModal);
    dom.testLocalTtsBtn.addEventListener('click', handleTestLocalTts);
    dom.testLocalSttBtn.addEventListener('click', handleTestLocalStt);
    dom.testLocalImageBtn.addEventListener('click', handleTestLocalImage);
    dom.testLocalVideoBtn.addEventListener('click', handleTestLocalVideo);
    if (dom.composerMediaStyleSelect) {
      dom.composerMediaStyleSelect.addEventListener('change', () => {
        const val = dom.composerMediaStyleSelect.value || '';
        const [kind, slug] = val.split(':');
        if (!slug) return;
        if (kind === 'video') {
          state.settings.activeVideoStyle = slug;
          saveSettings();
          const prof = resolveMediaStyleProfile('video', slug);
          showToast('Estilo de vídeo ativo: ' + (prof ? prof.name : slug));
        } else {
          state.settings.activeImageStyle = slug;
          saveSettings();
          const prof = resolveMediaStyleProfile('image', slug);
          showToast('Estilo de imagem ativo: ' + (prof ? prof.name : slug));
        }
      });
    }
    if (dom.composerMediaOptionsBtn) {
      dom.composerMediaOptionsBtn.addEventListener('click', () => {
        state.composerMediaOptionsOpen = !state.composerMediaOptionsOpen;
        updateComposerMediaBarVisibility();
      });
    }
    if (dom.composerMediaRatioSelect) {
      dom.composerMediaRatioSelect.addEventListener('change', () => {
        const val = dom.composerMediaRatioSelect.value || '1:1';
        state.settings.mediaAspectRatio = val;
        saveSettings();
        showToast('Proporção de mídia: ' + val);
      });
    }
    if (dom.composerMediaQualitySelect) {
      dom.composerMediaQualitySelect.addEventListener('change', () => {
        const val = dom.composerMediaQualitySelect.value || 'equilibrado';
        state.settings.mediaQuality = val;
        saveSettings();
        showToast('Qualidade de mídia: ' + val);
      });
    }
    if (dom.composerMediaScaleSelect) {
      dom.composerMediaScaleSelect.addEventListener('change', () => {
        const val = ['1', '2', '4'].includes(dom.composerMediaScaleSelect.value)
          ? dom.composerMediaScaleSelect.value
          : '1';
        state.settings.mediaOutputScale = val;
        saveSettings();
        const scaleLabel = val === '4' ? '4K (4x)' : (val === '2' ? 'HD / Full HD (2x)' : 'Nativa (~1 MP)');
        showToast('Saída final da imagem: ' + scaleLabel);
      });
    }
    if (dom.composerMediaRefineToggle) {
      dom.composerMediaRefineToggle.addEventListener('change', () => {
        state.settings.mediaPromptRefine = dom.composerMediaRefineToggle.checked;
        saveSettings();
        showToast(state.settings.mediaPromptRefine ? 'Refinamento de prompt com IA ativado.' : 'Refinamento de prompt com IA desativado.');
      });
    }
    if (dom.mediaStyleTabImageBtn) {
      dom.mediaStyleTabImageBtn.addEventListener('click', () => {
        state.activeMediaStyleTab = 'image';
        renderMediaStylesEditor();
      });
    }
    if (dom.mediaStyleTabVideoBtn) {
      dom.mediaStyleTabVideoBtn.addEventListener('click', () => {
        state.activeMediaStyleTab = 'video';
        renderMediaStylesEditor();
      });
    }
    if (dom.mediaStyleSelect) {
      dom.mediaStyleSelect.addEventListener('change', () => {
        const bucket = state.activeMediaStyleTab === 'video' ? 'video' : 'image';
        const slug = dom.mediaStyleSelect.value;
        const list = Array.isArray(state.mediaProfiles[bucket]) ? state.mediaProfiles[bucket] : [];
        const found = list.find((p) => p.slug === slug) || null;
        if (found) {
          if (bucket === 'video') {
            state.settings.activeVideoStyle = found.slug;
          } else {
            state.settings.activeImageStyle = found.slug;
          }
          saveSettings();
          renderComposerMediaStyleSelect();
          loadMediaStyleIntoForm(found);
        }
      });
    }
    if (dom.newMediaStyleBtn) {
      dom.newMediaStyleBtn.addEventListener('click', handleNewMediaStyle);
    }
    if (dom.saveMediaStyleBtn) {
      dom.saveMediaStyleBtn.addEventListener('click', handleSaveMediaStyle);
    }
    if (dom.deleteMediaStyleBtn) {
      dom.deleteMediaStyleBtn.addEventListener('click', handleDeleteMediaStyle);
    }
    dom.localImageEngineSelect.addEventListener('change', () => {
      const current = dom.localImageUrlInput.value.trim();
      if (dom.localImageEngineSelect.value === 'comfyui' && (!current || current === 'http://127.0.0.1:7860')) {
        dom.localImageUrlInput.value = 'http://127.0.0.1:8188';
      } else if (dom.localImageEngineSelect.value === 'a1111' && (!current || current === 'http://127.0.0.1:8188')) {
        dom.localImageUrlInput.value = 'http://127.0.0.1:7860';
      }
    });
    dom.testBridgeBtn.addEventListener('click', handleTestBridgeInModal);
    dom.syncNowBtn.addEventListener('click', handleSyncNowInModal);
    dom.settingsOpenMemoryBtn.addEventListener('click', () => {
      closeModal(dom.settingsModal);
      openMemoryModal();
    });
    dom.modelSelect.addEventListener('change', () => {
      if (dom.modelSelect.value) {
        dom.modelInput.value = dom.modelSelect.value;
      }
    });
    dom.saveSettingsBtn.addEventListener('click', handleSaveSettings);

    if (dom.storageModeSelect) {
      dom.storageModeSelect.addEventListener('change', () => {
        renderStorageModeUI(dom.storageModeSelect.value);
      });
    }
    if (dom.cloudOAuthGoogleBtn) {
      dom.cloudOAuthGoogleBtn.addEventListener('click', () => handleCloudOAuth('google'));
    }
    if (dom.cloudOAuthMicrosoftBtn) {
      dom.cloudOAuthMicrosoftBtn.addEventListener('click', () => handleCloudOAuth('azure'));
    }
    if (dom.cloudOAuthAppleBtn) {
      dom.cloudOAuthAppleBtn.addEventListener('click', () => handleCloudOAuth('apple'));
    }
    if (dom.cloudLoginBtn) {
      dom.cloudLoginBtn.addEventListener('click', () => handleCloudLogin());
    }
    if (dom.cloudLogoutBtn) {
      dom.cloudLogoutBtn.addEventListener('click', handleCloudLogout);
    }
    if (dom.cloudFlushQueueBtn) {
      dom.cloudFlushQueueBtn.addEventListener('click', handleCloudFlushQueue);
    }

    // Auth Gate Full-Screen & Conta/Sessão
    if (dom.authGateContinueSessionBtn) {
      dom.authGateContinueSessionBtn.addEventListener('click', continueWithActiveSession);
    }
    if (dom.authGateSwitchAccountBtn) {
      dom.authGateSwitchAccountBtn.addEventListener('click', handleExplicitSignOut);
    }
    if (dom.sidebarSignOutBtn) {
      dom.sidebarSignOutBtn.addEventListener('click', handleExplicitSignOut);
    }
    if (dom.entryOAuthGoogleBtn) {
      dom.entryOAuthGoogleBtn.addEventListener('click', () => handleCloudOAuth('google', { feedbackEl: dom.entryAuthFeedback }));
    }
    if (dom.entryOAuthMicrosoftBtn) {
      dom.entryOAuthMicrosoftBtn.addEventListener('click', () => handleCloudOAuth('azure', { feedbackEl: dom.entryAuthFeedback }));
    }
    if (dom.entryOAuthAppleBtn) {
      dom.entryOAuthAppleBtn.addEventListener('click', () => handleCloudOAuth('apple', { feedbackEl: dom.entryAuthFeedback }));
    }
    if (dom.entryEmailLoginBtn) {
      dom.entryEmailLoginBtn.addEventListener('click', () => {
        handleCloudLogin({
          provider: 'supabase',
          email: dom.entryEmailInput ? dom.entryEmailInput.value : '',
          password: dom.entryPasswordInput ? dom.entryPasswordInput.value : '',
          feedbackEl: dom.entryAuthFeedback,
          triggerBtn: dom.entryEmailLoginBtn
        });
      });
    }
    if (dom.entryOpenCloudConfigBtn) {
      dom.entryOpenCloudConfigBtn.addEventListener('click', () => {
        closeAuthGate();
        state.activeSettingsTab = 'data';
        openSettingsModal();
        if (dom.storageModeSelect) {
          dom.storageModeSelect.value = 'cloud';
          renderStorageModeUI('cloud');
        }
      });
    }
    if (dom.entryContinueLocalBtn) {
      dom.entryContinueLocalBtn.addEventListener('click', continueInLocalMode);
    }

    // Navegação Principal & Biblioteca de Modelos (Modelos & IA)
    if (dom.navChatBtn) {
      dom.navChatBtn.addEventListener('click', () => switchWorkspaceView('chat'));
    }
    if (dom.navModelsBtn) {
      dom.navModelsBtn.addEventListener('click', () => switchWorkspaceView('models'));
    }
    if (dom.openModelsHubBtn) {
      dom.openModelsHubBtn.addEventListener('click', () => {
        switchWorkspaceView('models');
        closeMobileSidebar();
      });
    }
    if (dom.modelsSearchInput) {
      dom.modelsSearchInput.addEventListener('input', () => {
        modelsHubState.query = dom.modelsSearchInput.value;
        renderModelsHub();
      });
      dom.modelsSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          searchHuggingFaceModels();
        }
      });
    }
    if (dom.modelsHfSearchBtn) {
      dom.modelsHfSearchBtn.addEventListener('click', searchHuggingFaceModels);
    }
    if (dom.modelsCategoryFilters) {
      dom.modelsCategoryFilters.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-model-cat]');
        if (!chip) return;
        modelsHubState.category = chip.dataset.modelCat || 'all';
        dom.modelsCategoryFilters.querySelectorAll('[data-model-cat]').forEach((btn) => {
          btn.classList.toggle('active', btn === chip);
        });
        renderModelsHub();
      });
    }
    if (dom.modelsOriginFilters) {
      dom.modelsOriginFilters.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-model-origin]');
        if (!chip) return;
        modelsHubState.origin = chip.dataset.modelOrigin || 'all';
        dom.modelsOriginFilters.querySelectorAll('[data-model-origin]').forEach((btn) => {
          btn.classList.toggle('active', btn === chip);
        });
        renderModelsHub();
      });
    }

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
        for (const c of state.conversations) {
          if (c && c.id) recordTombstone('conversations', c.id);
        }
        state.conversations = [];
        state.activeChatId = null;
        saveConversations();
        saveUi();
        renderChatList();
        renderMessages();
        showToast('Todas as conversas foram removidas.');
        scheduleAutoSync();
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
          scheduleAutoSync();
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
        const memId = delBtn.dataset.deleteMemory;
        await window.DihMemory.deleteMemory(memId);
        recordTombstone('memories', memId);
        if (dom.memoryIdInput.value === memId) resetMemoryForm();
        renderMemoryList();
        updateMemoryBadge();
        showToast('Memória removida.');
        scheduleAutoSync();
      }
    });

    dom.uploadDocBtn.addEventListener('click', () => dom.memoryDocFileInput.click());
    dom.memoryDocFileInput.addEventListener('change', async (e) => {
      await handleDocUpload(e.target.files);
      dom.memoryDocFileInput.value = '';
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
        const noteId = delBtn.dataset.deleteNote;
        await window.DihMemory.deleteNote(noteId);
        recordTombstone('notes', noteId);
        renderNoteList();
        showToast('Nota removida.');
        scheduleAutoSync();
      }
    });

    // Galeria de Mídias Locais da Sessão
    dom.openGalleryBtn.addEventListener('click', openGalleryModal);
    dom.galleryLightboxClose.addEventListener('click', closeGalleryLightbox);
    dom.galleryLightboxDownload.addEventListener('click', () => {
      const id = dom.galleryLightboxDownload.dataset.downloadGalleryId;
      const mem = id && sessionMediaMap.get(id);
      if (mem && mem.url) {
        const a = document.createElement('a');
        a.href = mem.url;
        a.download = mem.filename || (mem.kind === 'video' ? 'video.mp4' : 'imagem.png');
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast('Download iniciado.');
      }
    });
    dom.galleryGrid.addEventListener('click', (e) => {
      const dlBtn = e.target.closest('[data-download-gallery-id]');
      if (dlBtn) {
        const mem = sessionMediaMap.get(dlBtn.dataset.downloadGalleryId);
        if (mem && mem.url) {
          const a = document.createElement('a');
          a.href = mem.url;
          a.download = mem.filename || (mem.kind === 'video' ? 'video.mp4' : 'imagem.png');
          document.body.appendChild(a);
          a.click();
          a.remove();
          showToast('Download iniciado.');
        }
        return;
      }
      const openEl = e.target.closest('[data-open-gallery-id]');
      if (openEl) {
        const item = collectSessionGalleryItems().find((it) => it.id === openEl.dataset.openGalleryId);
        if (item) openGalleryLightbox(item);
      }
    });

    // Fechar modais via botão, backdrop ou ESC
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.closeModal === 'codePreviewModal') {
          closeCodePreview();
          return;
        }
        if (btn.dataset.closeModal === 'galleryModal') {
          closeGalleryLightbox();
        }
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) closeModal(target);
      });
    });

    [dom.settingsModal, dom.agentModal, dom.memoryModal, dom.codePreviewModal, dom.galleryModal].forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          if (overlay === dom.codePreviewModal) closeCodePreview();
          else {
            if (overlay === dom.galleryModal) closeGalleryLightbox();
            closeModal(overlay);
          }
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.settingsModal.hidden) closeModal(dom.settingsModal);
        if (!dom.agentModal.hidden) closeModal(dom.agentModal);
        if (!dom.memoryModal.hidden) closeModal(dom.memoryModal);
        if (!dom.codePreviewModal.hidden) closeCodePreview();
        if (!dom.galleryModal.hidden) {
          closeGalleryLightbox();
          closeModal(dom.galleryModal);
        }
        hideSlashMenu();
        closeMobileSidebar();
      }
    });
  }

  /* ========================================================================
     Service Worker & Bootstrap
     ======================================================================== */

  function renderOrchestratorToggle() {
    if (!dom.orchestratorModeBtn) return;
    dom.orchestratorModeBtn.classList.toggle('active', Boolean(state.orchestratorMode));
    dom.orchestratorModeBtn.setAttribute('aria-pressed', String(Boolean(state.orchestratorMode)));
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swReloading) return;
        const hash = String(window.location.hash || '');
        const search = String(window.location.search || '');
        if (hash.includes('access_token=') || hash.includes('refresh_token=') || search.includes('code=')) {
          return;
        }
        const modalOpen =
          (dom.settingsModal && !dom.settingsModal.hidden) ||
          (dom.agentModal && !dom.agentModal.hidden);
        if (modalOpen) {
          showToast('Nova versão disponível! Salve suas configurações e recarregue depois.');
          return;
        }
        swReloading = true;
        window.location.reload();
      });
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('./sw.js')
          .then((reg) => {
            if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
          })
          .catch(() => {});
      });
    }
  }

  async function autoDiscoverFromRadar() {
    let radarBase = 'http://127.0.0.1:47830';
    let fromParam = false;
    try {
      const params = new URLSearchParams(window.location.search || '');
      const paramUrl = params.get('radar');
      if (paramUrl) {
        const parsed = new URL(paramUrl);
        if (
          parsed.protocol === 'http:' &&
          (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
        ) {
          radarBase = parsed.origin;
          fromParam = true;
        }
      }
    } catch (_) {
      // Ignora parâmetro inválido
    }

    try {
      const res = await fetchWithTimeout(radarBase + '/api/status', { method: 'GET' }, fromParam ? 3000 : 1400);
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || data.ok !== true || !data.services || !data.recommended) return false;

      const rec = data.recommended;
      const svc = data.services;
      let changed = false;

      // LLM ativo (Bionic :1235/v1, LM Studio :1234/v1 ou Ollama :11434)
      const activeLlmUrl = normalizeBaseUrl(data.llmUrl || rec.llmUrl || rec.baseUrl);
      const anyLlmOnline = Boolean(
        activeLlmUrl && (
          data.llmUrl ||
          (svc.bionic && svc.bionic.online) ||
          (svc.lmstudio && svc.lmstudio.online) ||
          (svc.ollama && svc.ollama.online)
        )
      );

      if (anyLlmOnline && activeLlmUrl) {
        const isOpenAiCompat = rec.provider === 'openai' || /\/v1$/i.test(activeLlmUrl);
        state.settings.provider = isOpenAiCompat ? 'openai' : 'ollama';
        state.settings.baseUrl = activeLlmUrl;

        const activeModels =
          activeLlmUrl.includes(':1235') && data.models && Array.isArray(data.models.bionic)
            ? data.models.bionic
            : activeLlmUrl.includes(':1234') && data.models && Array.isArray(data.models.lmstudio)
              ? data.models.lmstudio
              : data.models && Array.isArray(data.models.ollama)
                ? data.models.ollama
                : [];

        if (activeModels.length > 0) {
          state.availableModels = activeModels;
          if (!state.settings.model || !activeModels.includes(state.settings.model)) {
            state.settings.model = activeModels[0].slice(0, 160);
          }
        } else if (!state.settings.model && typeof rec.model === 'string' && rec.model.trim()) {
          state.settings.model = rec.model.trim().slice(0, 160);
        }
        changed = true;
      }

      // Kokoro-FastAPI (TTS local com pf_dora)
      if (svc.kokoro && svc.kokoro.online) {
        const ttsUrl = normalizeBaseUrl(rec.localTtsUrl);
        if (ttsUrl) {
          state.settings.localTtsEnabled = true;
          state.settings.localTtsUrl = ttsUrl;
          state.settings.localTtsVoice = String(rec.localTtsVoice || 'pf_dora').slice(0, 120);
          changed = true;
        }
      }

      // ComfyUI (Imagem e Vídeo local)
      if (svc.comfyui && svc.comfyui.online) {
        const comfyUrl = normalizeBaseUrl(rec.localImageUrl || svc.comfyui.url);
        if (comfyUrl) {
          state.settings.localImageEnabled = true;
          state.settings.localImageEngine = 'comfyui';
          state.settings.localImageUrl = comfyUrl;
          state.settings.localVideoEnabled = true;
          state.settings.localVideoUrl = comfyUrl;
          changed = true;
        }
      }

      // dih-bridge (preserva bridgeToken existente do usuário)
      if (svc.bridge && svc.bridge.online) {
        const bUrl = normalizeBaseUrl(rec.bridgeUrl || svc.bridge.url);
        if (bUrl) {
          state.settings.bridgeUrl = bUrl;
          changed = true;
        }
      }

      if (changed) {
        saveSettings();
        renderHeader();
        renderProfilesUI();
        if (anyLlmOnline) {
          setConnectionStatus('online', state.lastLatencyMs);
        }
        showToast('Ecossistema local conectado automaticamente via Radar.');
      }

      if (fromParam && window.history && typeof window.history.replaceState === 'function') {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function syncComposerMediaControls() {
    if (dom.composerMediaRatioSelect) {
      dom.composerMediaRatioSelect.value = state.settings.mediaAspectRatio || '1:1';
    }
    if (dom.composerMediaQualitySelect) {
      dom.composerMediaQualitySelect.value = state.settings.mediaQuality || 'equilibrado';
    }
    if (dom.composerMediaScaleSelect) {
      dom.composerMediaScaleSelect.value = state.settings.mediaOutputScale || '1';
    }
    if (dom.composerMediaRefineToggle) {
      dom.composerMediaRefineToggle.checked = state.settings.mediaPromptRefine !== false;
    }
  }

  function updateComposerMediaBarVisibility() {
    if (!dom.composerMediaBar) return;
    const text = dom.messageInput ? String(dom.messageInput.value || '').trim() : '';
    const isMediaCmd = /^\/\s*(imagem|v[ií]deo)\b/i.test(text);
    const shouldShow = Boolean(state.composerMediaOptionsOpen || isMediaCmd);
    dom.composerMediaBar.hidden = !shouldShow;
    if (dom.composerMediaOptionsBtn) {
      dom.composerMediaOptionsBtn.setAttribute('aria-pressed', shouldShow ? 'true' : 'false');
    }
  }

  async function init() {
    const hadStoredAgents = Array.isArray(safeStorageGet(STORAGE_KEYS.agents, null));
    loadState();
    bindEvents();
    renderAll();
    scrollToBottom(true);
    renderOrchestratorToggle();
    renderProfilesUI();
    renderComposerMediaStyleSelect();
    syncComposerMediaControls();
    updateComposerMediaBarVisibility();
    updateGalleryBadge();
    updateSendButtonState();
    initVoiceCapabilities();
    if (window.DihStorage) {
      const returnedFromOAuth =
        /access_token=|refresh_token=/.test(String(window.location.hash || '')) ||
        /code=/.test(String(window.location.search || ''));

      if (typeof window.DihStorage.onAuthStateChange === 'function') {
        window.DihStorage.onAuthStateChange((eventName, session) => {
          if (session && session.authenticated) {
            state.settings.storageMode = 'cloud';
            if (session.email) state.settings.cloudEmail = session.email;
            saveSettings();
            if (dom.storageModeSelect) dom.storageModeSelect.value = 'cloud';
            if (dom.cloudEmailInput && session.email) dom.cloudEmailInput.value = session.email;
            renderStorageModeUI('cloud');
            renderSidebarAccountCard();
            if (eventName === 'SIGNED_IN' && returnedFromOAuth) {
              markAuthGatePassed();
              closeAuthGate();
              syncCloudHistoryOnLogin();
              showToast('Conectado na nuvem' + (session.email ? ' (' + session.email + ')' : '') + '.');
            } else if (!hasPassedAuthGate() && dom.authGateScreen && !dom.authGateScreen.hidden) {
              openAuthGate();
            }
          } else if (eventName === 'SIGNED_OUT') {
            renderStorageModeUI(dom.storageModeSelect ? dom.storageModeSelect.value : state.settings.storageMode);
            renderSidebarAccountCard();
          }
        });
      }
      await window.DihStorage.init({
        lan: {
          bridgeUrl: state.settings.bridgeUrl,
          bridgeToken: state.settings.bridgeToken
        },
        cloud: {
          provider: state.settings.cloudProvider || 'supabase',
          supabaseUrl: state.settings.cloudEndpoint || '',
          supabaseAnonKey: state.settings.cloudAnonKey || '',
          email: state.settings.cloudEmail || ''
        }
      });
      const activeSession = typeof window.DihStorage.getSession === 'function' ? window.DihStorage.getSession() : null;
      if (activeSession && activeSession.authenticated) {
        if (state.settings.storageMode !== 'cloud' || (activeSession.email && state.settings.cloudEmail !== activeSession.email)) {
          state.settings.storageMode = 'cloud';
          if (activeSession.email) state.settings.cloudEmail = activeSession.email;
          saveSettings();
        }
        if (dom.storageModeSelect) dom.storageModeSelect.value = 'cloud';
        if (dom.cloudEmailInput && activeSession.email) dom.cloudEmailInput.value = activeSession.email;
        renderStorageModeUI('cloud');
        renderSidebarAccountCard();
        if (returnedFromOAuth) {
          markAuthGatePassed();
          closeAuthGate();
          syncCloudHistoryOnLogin();
        } else if (!hasPassedAuthGate()) {
          openAuthGate();
        } else {
          syncCloudHistoryOnLogin();
        }
      } else {
        window.DihStorage.setMode(state.settings.storageMode || 'local');
        renderSidebarAccountCard();
        if (!hasPassedAuthGate()) {
          openAuthGate();
        }
      }
      if (typeof window.DihStorage.onStatusChange === 'function') {
        window.DihStorage.onStatusChange(() => {
          renderSidebarAccountCard();
          if (dom.settingsModal && !dom.settingsModal.hidden) {
            renderStorageModeUI(dom.storageModeSelect ? dom.storageModeSelect.value : state.settings.storageMode);
          }
        });
      }
    }
    registerServiceWorker();
    if (window.DihMemory) {
      await window.DihMemory.init();
      if (!hadStoredAgents && typeof window.DihMemory.loadAgentsBackup === 'function') {
        try {
          const backedUp = await window.DihMemory.loadAgentsBackup();
          if (Array.isArray(backedUp) && backedUp.length > 0) {
            const restored = backedUp.map(sanitizeAgent).filter(Boolean);
            if (restored.length > 0) {
              state.agents = restored;
              if (!state.agents.some((a) => a.id === state.activeAgentId)) {
                state.activeAgentId = state.agents[0].id;
              }
              safeStorageSet(STORAGE_KEYS.agents, state.agents);
              renderAgentList();
              renderHeader();
              renderTeamControls();
            }
          }
        } catch (_) {
          // Ignora erro ao restaurar agentes do IndexedDB
        }
      } else if (typeof window.DihMemory.saveAgentsBackup === 'function') {
        window.DihMemory.saveAgentsBackup(state.agents).catch(() => {});
      }
      updateMemoryBadge();
      hydrateAllGalleryMedia().then(() => hydrateChatMedia(getActiveChat())).catch(() => {});
    }
    updateBridgeSyncStatusUI();
    await autoDiscoverFromRadar();
    testConnectionAndListModels();
    if (state.settings.bridgeEnabled && state.settings.bridgeSyncEnabled && state.settings.bridgeToken) {
      syncWithBridge({ manual: false });
    }
  }

  init();
})();
