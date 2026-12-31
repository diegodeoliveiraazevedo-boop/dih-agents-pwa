/**
 * TokenOptimizer - Módulo universal de economia de tokens para PWA
 * Compatível com: Gemini API, OpenAI/Groq/OpenRouter e IA Local (Ollama / LM Studio)
 */
(function (global) {
  const TRUNCATION_NOTICE = '\n\n[...conteúdo intermediário truncado para economia de tokens...]\n\n';

  class TokenOptimizer {
    constructor(options = {}) {
      this.maxHistory = options.maxHistory ?? 12;   // Últimas N mensagens mantidas
      this.maxChars = options.maxChars ?? 12000;    // Orçamento aproximado de caracteres (~3.000 tokens)
      this.localLeanMaxHistory = options.localLeanMaxHistory ?? 6; // Modo enxuto IA local: últimas 6 mensagens
      this.localLeanMaxChars = options.localLeanMaxChars ?? 6000;  // Modo enxuto IA local: ~1.500 tokens de histórico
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
     * Conta caracteres aproximados de texto (sem inflar com Base64 bruto de mídia)
     */
    countTextChars(text) {
      if (!text) return 0;
      if (typeof text === 'string') return text.length;
      return JSON.stringify(text).length;
    }

    /**
     * Remove ruído leve sem perder o sentido nem alterar o conteúdo exibido na tela
     */
    minifyText(text) {
      if (typeof text !== 'string') return text;
      return text
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')         // Colapsa espaços e tabs múltiplos
        .replace(/\n{3,}/g, '\n\n')      // Máximo de 2 quebras de linha seguidas
        .replace(/^\s+|\s+$/gm, '')      // Remove espaços no início/fim de cada linha
        .trim();
    }

    /**
     * Truncamento inteligente preservando início e fim de textos/documentos grandes
     */
    smartTruncate(text, limit = this.maxChars) {
      if (typeof text !== 'string' || text.length <= limit) return text;
      const usable = Math.max(200, limit - TRUNCATION_NOTICE.length);
      const headLen = Math.floor(usable * 0.6);
      const tailLen = Math.max(80, usable - headLen);
      return `${text.slice(0, headLen).trimEnd()}${TRUNCATION_NOTICE}${text.slice(text.length - tailLen).trimStart()}`;
    }

    /**
     * Compacta objetos JSON antes de injetar no prompt (ex: dados do Firestore)
     */
    compactJSON(data) {
      return JSON.stringify(data);
    }

    /**
     * Rótulo legível para mídia/arquivo antigo substituído por referência textual
     */
    describeMediaPlaceholder(mimeType = '', fileName = '', isFileUri = false) {
      const mime = String(mimeType || '').toLowerCase();
      const name = String(fileName || '').trim();
      const label = name || mimeType || (isFileUri ? 'mídia externa' : 'anexo');
      if (isFileUri) {
        if (/youtube\.com|youtu\.be/i.test(label)) return `[Vídeo do YouTube anterior: ${label}]`;
        return `[Arquivo anterior: ${label}]`;
      }
      if (mime.startsWith('image/')) return `[Imagem anterior: ${label}]`;
      if (mime.startsWith('audio/')) return `[Áudio anterior: ${label}]`;
      if (mime.startsWith('video/')) return `[Vídeo anterior: ${label}]`;
      return `[Arquivo anterior: ${label}]`;
    }

    /**
     * Otimiza conteúdo multimodal OpenAI/LM Studio
     * ({ type: 'text', text } | { type: 'image_url', image_url })
     */
    minifyOpenAIContent(content, { stripMedia = false, truncateLimit = 0, onMediaStripped = null } = {}) {
      if (typeof content === 'string') {
        let cleaned = this.minifyText(content);
        if (truncateLimit > 0 && cleaned.length > truncateLimit) {
          cleaned = this.smartTruncate(cleaned, truncateLimit);
        }
        return cleaned;
      }

      if (Array.isArray(content)) {
        const result = [];
        content.forEach((part) => {
          if (!part) return;
          if (part.type === 'text' && typeof part.text === 'string') {
            let cleaned = this.minifyText(part.text);
            if (truncateLimit > 0 && cleaned.length > truncateLimit) {
              cleaned = this.smartTruncate(cleaned, truncateLimit);
            }
            result.push({ ...part, text: cleaned });
            return;
          }
          if (stripMedia && (part.type === 'image_url' || part.type === 'input_audio' || part.type === 'file')) {
            const url = part.image_url?.url || part.file?.filename || '';
            let mime = '';
            if (typeof url === 'string' && url.startsWith('data:')) {
              const m = url.match(/^data:([^;]+);/);
              mime = m ? m[1] : 'image/*';
            }
            const label = part.file?.filename || (url && !url.startsWith('data:') ? url : mime || 'imagem');
            if (typeof onMediaStripped === 'function') onMediaStripped();
            result.push({
              type: 'text',
              text: this.describeMediaPlaceholder(mime || 'image/*', label, false)
            });
            return;
          }
          result.push(part);
        });
        // Se todas as partes viraram texto após limpeza de mídia antiga, compacta em string
        if (stripMedia && result.length > 0 && result.every((p) => p && p.type === 'text')) {
          return result.map((p) => p.text).filter(Boolean).join('\n');
        }
        return result;
      }

      return content;
    }

    /**
     * Calcula total de caracteres de uma mensagem OpenAI/LM Studio
     */
    measureOpenAIMessageChars(msg) {
      if (!msg) return 0;
      const c = msg.content;
      if (typeof c === 'string') return c.length;
      if (Array.isArray(c)) {
        return c.reduce((acc, p) => {
          if (p && p.type === 'text' && typeof p.text === 'string') return acc + p.text.length;
          return acc;
        }, 0);
      }
      return this.countTextChars(c);
    }

    /**
     * Otimiza o array de mensagens OpenAI / LM Studio ({ role, content })
     * - Nunca altera mensagens 'system', 'tool' nem chamadas tool_calls.
     * - Aplica janela maxHistory (12) + orçamento maxChars (12000).
     * - Mantém mídia pesada apenas na mensagem atual/última com mídia.
     * - Faz truncamento inteligente em textos grandes da mensagem atual.
     */
    optimizeMessages(messages, systemPrompt = '', provider = 'local/openai', options = {}) {
      const list = Array.isArray(messages) ? messages : [];
      const localLean = Boolean(options && options.localLean);
      const bypass = Boolean(options && options.bypass) && !localLean;
      const ctxLength = Number(options && options.contextLength) || 0;

      const systemMsgs = [];
      const dialogMsgs = [];

      list.forEach((m) => {
        if (!m) return;
        if (m.role === 'system') {
          systemMsgs.push(m); // Nunca alterar systemInstruction
        } else {
          dialogMsgs.push(m);
        }
      });

      const charsBefore =
        dialogMsgs.reduce((acc, m) => acc + this.measureOpenAIMessageChars(m), 0);

      // Modo livre (IA local sem limite de contexto informado): não corta mensagens nem trunca texto
      if (bypass) {
        const tokensBefore = this.estimateTokens(systemPrompt) + Math.ceil(charsBefore / 4);
        return {
          systemPrompt,
          messages: list,
          metrics: {
            provedor: provider,
            bypassed: true,
            localLean: false,
            mensagensOriginais: list.length,
            mensagensEnviadas: list.length,
            charsAntes: charsBefore,
            charsDepois: charsBefore,
            midiasAntigasRemovidas: 0,
            maxHistory: null,
            maxChars: null,
            tokensBefore,
            tokensAfter: tokensBefore,
            tokensSaved: 0,
            savedPercent: 0
          }
        };
      }

      // Modo enxuto opcional para IA local: limita histórico e caracteres para evitar prompts > ~3000 tokens
      const ctxCharsBudget = ctxLength > 0 ? Math.floor(ctxLength * 0.8 * 4) : 0;
      const explicitMaxChars = Number(options && options.maxChars) || 0;
      const explicitMaxHistory = Number(options && options.maxHistory) || 0;
      let effectiveMaxChars;
      let effectiveMaxHistory;
      if (localLean) {
        const leanChars = Number(options && options.localLeanMaxChars) || this.localLeanMaxChars;
        const leanHistory = Number(options && options.localLeanMaxHistory) || this.localLeanMaxHistory;
        effectiveMaxChars = ctxCharsBudget > 0 ? Math.min(ctxCharsBudget, leanChars) : leanChars;
        effectiveMaxHistory = leanHistory;
      } else if (explicitMaxChars > 0 || explicitMaxHistory > 0) {
        effectiveMaxChars = explicitMaxChars > 0 ? explicitMaxChars : (ctxCharsBudget > 0 ? ctxCharsBudget : this.maxChars);
        effectiveMaxHistory = explicitMaxHistory > 0 ? explicitMaxHistory : (ctxLength > 0 ? Infinity : this.maxHistory);
      } else {
        // Se contextLength real foi informado (ex.: IA local via /models), usa 80% de margem de segurança (~4 chars/token)
        effectiveMaxChars = ctxCharsBudget > 0 ? ctxCharsBudget : this.maxChars;
        effectiveMaxHistory = ctxLength > 0 ? Infinity : this.maxHistory;
      }

      // Identifica a última mensagem que contém mídia pesada
      let lastMediaIdx = -1;
      for (let i = dialogMsgs.length - 1; i >= 0; i--) {
        const c = dialogMsgs[i]?.content;
        if (Array.isArray(c) && c.some((p) => p && (p.type === 'image_url' || p.type === 'input_audio' || p.type === 'file'))) {
          lastMediaIdx = i;
          break;
        }
      }

      let midiasAntigasRemovidas = 0;

      // Janela deslizante preservando pares tool_calls -> tool (sem resposta órfã)
      let startIdx = Number.isFinite(effectiveMaxHistory)
        ? Math.max(0, dialogMsgs.length - effectiveMaxHistory)
        : 0;
      while (startIdx > 0 && dialogMsgs[startIdx]?.role === 'tool') {
        startIdx--;
      }
      const windowed = dialogMsgs.slice(startIdx).map((m, localIdx) => {
        const globalIdx = startIdx + localIdx;
        const isCurrent = globalIdx === dialogMsgs.length - 1;
        const isToolMsg = m.role === 'tool' || (Array.isArray(m.tool_calls) && m.tool_calls.length > 0);
        if (isToolMsg) return m; // Preservação obrigatória de tool_calls / tool

        const shouldStripMedia = lastMediaIdx !== -1 && globalIdx < lastMediaIdx;
        return {
          ...m,
          content: this.minifyOpenAIContent(m.content, {
            stripMedia: shouldStripMedia,
            truncateLimit: isCurrent ? effectiveMaxChars : 0,
            onMediaStripped: () => { midiasAntigasRemovidas++; }
          })
        };
      });

      // Aplica orçamento effectiveMaxChars removendo mensagens mais antigas (sem tocar em tool/tool_calls nem na atual)
      const calcDialogChars = (arr) => arr.reduce((acc, m) => acc + this.measureOpenAIMessageChars(m), 0);
      while (windowed.length > 1 && calcDialogChars(windowed) > effectiveMaxChars) {
        const removableIdx = windowed.findIndex((m, idx) => {
          if (idx === windowed.length - 1) return false; // Sempre mantém a mensagem atual
          const isToolMsg = m.role === 'tool' || (Array.isArray(m.tool_calls) && m.tool_calls.length > 0);
          return !isToolMsg;
        });
        if (removableIdx === -1) break;
        windowed.splice(removableIdx, 1);
      }

      const finalMessages = [...systemMsgs, ...windowed];
      const charsAfter = calcDialogChars(windowed);
      const tokensBefore = this.estimateTokens(systemPrompt) + Math.ceil(charsBefore / 4);
      const tokensAfter = this.estimateTokens(systemPrompt) + Math.ceil(charsAfter / 4);
      const saved = Math.max(0, tokensBefore - tokensAfter);
      const savedPercent = tokensBefore > 0 ? Math.round((saved / tokensBefore) * 100) : 0;

      const metrics = {
        provedor: provider,
        bypassed: false,
        localLean,
        mensagensOriginais: list.length,
        mensagensEnviadas: finalMessages.length,
        charsAntes: charsBefore,
        charsDepois: charsAfter,
        midiasAntigasRemovidas,
        maxHistory: Number.isFinite(effectiveMaxHistory) ? effectiveMaxHistory : null,
        maxChars: effectiveMaxChars,
        tokensBefore,
        tokensAfter,
        tokensSaved: saved,
        savedPercent
      };

      return {
        systemPrompt, // Preservação obrigatória do systemInstruction
        messages: finalMessages,
        metrics
      };
    }

    /**
     * Calcula total de caracteres de um turno Gemini ({ role, parts })
     */
    measureGeminiTurnChars(turn) {
      if (!turn || !Array.isArray(turn.parts)) return 0;
      return turn.parts.reduce((acc, p) => {
        if (p && typeof p.text === 'string') return acc + p.text.length;
        return acc;
      }, 0);
    }

    /**
     * Verifica se um turno Gemini contém functionCall ou functionResponse
     */
    isGeminiFunctionTurn(turn) {
      if (!turn || !Array.isArray(turn.parts)) return false;
      return turn.parts.some((p) => p && (p.functionCall || p.functionResponse));
    }

    /**
     * Otimiza contents no formato nativo do Google Gemini ({ role, parts })
     * - Nunca altera systemInstruction, functionCall ou functionResponse.
     * - Aplica janela maxHistory (12) + orçamento maxChars (12000).
     * - Mantém inlineData/fileData apenas na mensagem atual/última com mídia.
     * - Substitui mídias antigas por texto curto com nome/tipo do arquivo.
     * - Faz truncamento inteligente em documentos/textos grandes na mensagem atual.
     */
    optimizeGeminiContents(contents, systemPrompt = '', provider = 'gemini') {
      const list = Array.isArray(contents) ? contents : [];
      const charsBefore = list.reduce((acc, c) => acc + this.measureGeminiTurnChars(c), 0);

      // Identifica a última mensagem que contém mídia pesada (inlineData / fileData)
      let lastMediaIdx = -1;
      for (let i = list.length - 1; i >= 0; i--) {
        const parts = list[i]?.parts;
        if (Array.isArray(parts) && parts.some((p) => p && (p.inlineData || p.fileData))) {
          lastMediaIdx = i;
          break;
        }
      }

      let midiasAntigasRemovidas = 0;
      let startIdx = Math.max(0, list.length - this.maxHistory);
      const hasFnResponse = (turn) => Boolean(
        turn && Array.isArray(turn.parts) && turn.parts.some((p) => p && p.functionResponse)
      );
      while (startIdx > 0 && hasFnResponse(list[startIdx])) {
        startIdx--;
      }

      const windowed = list.slice(startIdx).map((c, localIdx) => {
        const globalIdx = startIdx + localIdx;
        const isCurrent = globalIdx === list.length - 1;
        const hasFn = this.isGeminiFunctionTurn(c);
        const shouldStripMedia = lastMediaIdx !== -1 && globalIdx < lastMediaIdx;

        const parts = (Array.isArray(c && c.parts) ? c.parts : []).map((p) => {
          if (!p) return null;
          // Preservação obrigatória de functionCall e functionResponse
          if (p.functionCall || p.functionResponse) return p;

          if (typeof p.text === 'string') {
            let cleaned = hasFn ? p.text : this.minifyText(p.text);
            if (isCurrent && !hasFn && cleaned.length > this.maxChars) {
              cleaned = this.smartTruncate(cleaned, this.maxChars);
            }
            return { ...p, text: cleaned || ' ' };
          }

          if (p.inlineData && shouldStripMedia) {
            midiasAntigasRemovidas++;
            const mime = p.inlineData.mimeType || 'application/octet-stream';
            const name = p.inlineData.fileName || p.inlineData.displayName || '';
            return { text: this.describeMediaPlaceholder(mime, name, false) };
          }

          if (p.fileData && shouldStripMedia) {
            midiasAntigasRemovidas++;
            const uri = p.fileData.fileUri || '';
            const mime = p.fileData.mimeType || '';
            return { text: this.describeMediaPlaceholder(mime, uri, true) };
          }

          return p;
        }).filter(Boolean);

        return { ...c, parts };
      });

      // Orçamento maxChars: remove as mensagens mais antigas até caber (sem tocar em functionCall/functionResponse nem na atual)
      const calcChars = (arr) => arr.reduce((acc, c) => acc + this.measureGeminiTurnChars(c), 0);
      while (windowed.length > 1 && calcChars(windowed) > this.maxChars) {
        const removableIdx = windowed.findIndex((c, idx) => {
          if (idx === windowed.length - 1) return false; // Sempre preserva a mensagem atual
          return !this.isGeminiFunctionTurn(c);
        });
        if (removableIdx === -1) break;
        windowed.splice(removableIdx, 1);
      }

      // Garante que o primeiro turno seja 'user' (requisito da API do Gemini)
      while (windowed.length > 1 && windowed[0].role !== 'user' && !this.isGeminiFunctionTurn(windowed[0])) {
        windowed.shift();
      }

      const charsAfter = calcChars(windowed);
      const tokensBefore = this.estimateTokens(systemPrompt) + Math.ceil(charsBefore / 4);
      const tokensAfter = this.estimateTokens(systemPrompt) + Math.ceil(charsAfter / 4);
      const saved = Math.max(0, tokensBefore - tokensAfter);
      const savedPercent = tokensBefore > 0 ? Math.round((saved / tokensBefore) * 100) : 0;

      const metrics = {
        provedor: provider,
        mensagensOriginais: list.length,
        mensagensEnviadas: windowed.length,
        charsAntes: charsBefore,
        charsDepois: charsAfter,
        midiasAntigasRemovidas,
        maxHistory: this.maxHistory,
        maxChars: this.maxChars,
        tokensBefore,
        tokensAfter,
        tokensSaved: saved,
        savedPercent
      };

      return {
        systemPrompt, // Preservação obrigatória do systemInstruction
        contents: windowed,
        metrics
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
