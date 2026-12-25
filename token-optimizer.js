/**
 * TokenOptimizer - Módulo universal de economia de tokens para PWA
 * Compatível com: Gemini API, OpenAI/Groq/OpenRouter e IA Local (Ollama / LM Studio)
 */
export class TokenOptimizer {
  constructor(options = {}) {
    this.maxHistory = options.maxHistory ?? 6; // Últimas N mensagens mantidas
    this.cacheTTL = options.cacheTTL ?? 1000 * 60 * 30; // 30 minutos
    this.cachePrefix = 'opt_cache_v1_';
    this.maxCacheItems = options.maxCacheItems ?? 50;
  }

  /**
   * Estimativa rápida de tokens (~1 token ≈ 4 caracteres em PT/EN)
   */
  estimateTokens(text) {
    if (!text) return 0;
    const str = typeof text === 'string' ? text : JSON.stringify(text);
    return Math.ceil(str.length / 4);
  }

  /**
   * Remove ruído sem perder o sentido do prompt
   */
  minifyText(text) {
    if (typeof text !== 'string') return text;
    return text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')         // Colapsa espaços e tabs múltiplos
      .replace(/\n{3,}/g, '\n\n')      // Máximo de 2 quebras de linha
      .replace(/^\s+|\s+$/gm, '')      // Remove espaços no início/fim de cada linha
      .trim();
  }

  /**
   * Compacta objetos JSON antes de injetar no prompt (ex: dados do Firestore)
   */
  compactJSON(data) {
    return JSON.stringify(data);
  }

  /**
   * Otimiza o array de mensagens ({ role: 'system'|'user'|'assistant', content: string })
   */
  optimizeMessages(messages, systemPrompt = '') {
    const rawTotal =
      this.estimateTokens(systemPrompt) +
      messages.reduce((acc, m) => acc + this.estimateTokens(m.content), 0);

    const cleanSystem = this.minifyText(systemPrompt);

    // Mantém apenas as últimas N mensagens (janela deslizante)
    const trimmed = messages.slice(-this.maxHistory).map((m) => ({
      role: m.role,
      content: this.minifyText(m.content),
    }));

    const optTotal =
      this.estimateTokens(cleanSystem) +
      trimmed.reduce((acc, m) => acc + this.estimateTokens(m.content), 0);

    const saved = Math.max(0, rawTotal - optTotal);
    const savedPercent = rawTotal > 0 ? Math.round((saved / rawTotal) * 100) : 0;

    return {
      systemPrompt: cleanSystem,
      messages: trimmed,
      metrics: {
        tokensBefore: rawTotal,
        tokensAfter: optTotal,
        tokensSaved: saved,
        savedPercent,
      },
    };
  }

  /**
   * Gera hash simples para chave de cache
   */
  hashKey(str) {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 33) ^ str.charCodeAt(i);
    }
    return this.cachePrefix + (hash >>> 0).toString(36);
  }

  getFromCache(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const item = JSON.parse(raw);
      if (Date.now() - item.ts > this.cacheTTL) {
        localStorage.removeItem(key);
        return null;
      }
      return item.data;
    } catch {
      return null;
    }
  }

  saveToCache(key, data) {
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith(this.cachePrefix));
      if (keys.length >= this.maxCacheItems) {
        localStorage.removeItem(keys[0]);
      }
      localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data
