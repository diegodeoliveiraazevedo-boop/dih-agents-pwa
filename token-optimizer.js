/**
 * TokenOptimizer - Módulo universal de economia de tokens para PWA
 * Compatível com: Gemini API, OpenAI/Groq/OpenRouter e IA Local (Ollama / LM Studio)
 */
(function (global) {
  class TokenOptimizer {
    constructor(options = {}) {
      this.maxHistory = options.maxHistory ?? 12; // Últimas N mensagens mantidas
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
     * Otimiza conteúdo multimodal (texto ou array [{ type: 'text', text }, { type: 'image_url', ... }])
     */
    minifyOpenAIContent(content) {
      if (typeof content === 'string') return this.minifyText(content);
      if (Array.isArray(content)) {
        return content.map((part) => {
          if (part && part.type === 'text' && typeof part.text === 'string') {
            return { ...part, text: this.minifyText(part.text) };
          }
          return part;
        });
      }
      return content;
    }

    /**
     * Otimiza o array de mensagens OpenAI/LM Studio ({ role, content })
     * Preserva sempre mensagens 'system' e aplica janela deslizante nas demais.
     */
    optimizeMessages(messages, systemPrompt = '') {
      const list = Array.isArray(messages) ? messages : [];
      const rawTotal =
        this.estimateTokens(systemPrompt) +
        list.reduce((acc, m) => acc + this.estimateTokens(m.content), 0);

      const cleanSystem = this.minifyText(systemPrompt || '');

      const systemMsgs = [];
      const dialogMsgs = [];
      list.forEach((m) => {
        if (m && m.role === 'system') {
          systemMsgs.push({ ...m, content: this.minifyOpenAIContent(m.content) });
        } else if (m) {
          dialogMsgs.push(m);
        }
      });

      const trimmedDialog = dialogMsgs.slice(-this.maxHistory).map((m) => ({
        ...m,
        content: this.minifyOpenAIContent(m.content)
      }));

      const finalMessages = [...systemMsgs, ...trimmedDialog];
      const optTotal =
        this.estimateTokens(cleanSystem) +
        finalMessages.reduce((acc, m) => acc + this.estimateTokens(m.content), 0);

      const saved = Math.max(0, rawTotal - optTotal);
      const savedPercent = rawTotal > 0 ? Math.round((saved / rawTotal) * 100) : 0;

      return {
        systemPrompt: cleanSystem,
        messages: finalMessages,
        metrics: {
          messagesBefore: list.length,
          messagesAfter: finalMessages.length,
          maxHistory: this.maxHistory,
          tokensBefore: rawTotal,
          tokensAfter: optTotal,
          tokensSaved: saved,
          savedPercent
        }
      };
    }

    /**
     * Otimiza contents no formato nativo do Google Gemini ({ role, parts })
     * Preserva partes binárias/multimodais (inlineData, fileData, functionCall, functionResponse).
     */
    optimizeGeminiContents(contents, systemPrompt = '') {
      const list = Array.isArray(contents) ? contents : [];
      const estimateParts = (parts) =>
        (Array.isArray(parts) ? parts : []).reduce((acc, p) => {
          if (p && typeof p.text === 'string') return acc + this.estimateTokens(p.text);
          if (p && (p.functionCall || p.functionResponse)) return acc + this.estimateTokens(p);
          return acc;
        }, 0);

      const rawTotal =
        this.estimateTokens(systemPrompt) +
        list.reduce((acc, c) => acc + estimateParts(c && c.parts), 0);

      const cleanSystem = this.minifyText(systemPrompt || '');

      const sliced = list.slice(-this.maxHistory).map((c) => ({
        ...c,
        parts: (Array.isArray(c && c.parts) ? c.parts : []).map((p) => {
          if (p && typeof p.text === 'string') {
            return { ...p, text: this.minifyText(p.text) || ' ' };
          }
          return p;
        })
      }));

      // Garante que o primeiro turno seja 'user' (requisito da API do Gemini)
      while (sliced.length > 0 && sliced[0].role !== 'user') {
        sliced.shift();
      }

      const optTotal =
        this.estimateTokens(cleanSystem) +
        sliced.reduce((acc, c) => acc + estimateParts(c && c.parts), 0);

      const saved = Math.max(0, rawTotal - optTotal);
      const savedPercent = rawTotal > 0 ? Math.round((saved / rawTotal) * 100) : 0;

      return {
        systemPrompt: cleanSystem,
        contents: sliced,
        metrics: {
          messagesBefore: list.length,
          messagesAfter: sliced.length,
          maxHistory: this.maxHistory,
          tokensBefore: rawTotal,
          tokensAfter: optTotal,
          tokensSaved: saved,
          savedPercent
        }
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
        localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
      } catch {
        // Ignora erro de quota do localStorage
      }
    }
  }

  global.TokenOptimizer = TokenOptimizer;
})(typeof window !== 'undefined' ? window : globalThis);
