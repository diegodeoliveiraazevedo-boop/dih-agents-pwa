(function (global) {
  'use strict';

  /* ========================================================================
     dih-agents-pwa · memory.js (v1.1.0)
     Memória de Longo Prazo, Base de Conhecimento Local (RAG) e Notas
     Armazenamento: IndexedDB com fallback automático e seguro para localStorage
     ======================================================================== */

  const DB_NAME = 'dih_agents_db_v1';
  const DB_VERSION = 3;
  const STORES = {
    memories: 'memories',
    documents: 'documents',
    notes: 'notes',
    blobs: 'blobs',
    agents: 'agents'
  };

  const FALLBACK_KEYS = {
    memories: 'dih_agents_v1_idb_memories',
    documents: 'dih_agents_v1_idb_documents',
    notes: 'dih_agents_v1_idb_notes',
    blobs: 'dih_agents_v1_idb_blobs_meta',
    agents: 'dih_agents_v1_idb_agents'
  };

  const STOP_WORDS = new Set([
    'a', 'ao', 'aos', 'as', 'ate', 'com', 'como', 'da', 'das', 'de', 'do', 'dos',
    'e', 'ela', 'ele', 'em', 'entre', 'era', 'essa', 'esse', 'esta', 'este', 'eu',
    'foi', 'ha', 'isso', 'isto', 'ja', 'mais', 'mas', 'me', 'meu', 'minha', 'na',
    'nao', 'nas', 'no', 'nos', 'o', 'os', 'ou', 'para', 'pela', 'pelo', 'por',
    'qual', 'quando', 'que', 'quem', 'se', 'sem', 'ser', 'seu', 'sua', 'tambem',
    'te', 'tem', 'ter', 'um', 'uma', 'voce', 'the', 'and', 'for', 'with', 'that',
    'this', 'from', 'are', 'was', 'were', 'have', 'has', 'not', 'but', 'you'
  ]);

  let dbInstance = null;
  let useFallback = false;

  const cache = {
    memories: [],
    documents: [],
    notes: []
  };

  /* ========================================================================
     Utilitários de Sanitização
     ======================================================================== */

  function generateId(prefix) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return prefix + '-' + crypto.randomUUID().slice(0, 12);
    }
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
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

  function sanitizeTags(tagsInput) {
    let arr = [];
    if (Array.isArray(tagsInput)) {
      arr = tagsInput;
    } else if (typeof tagsInput === 'string') {
      arr = tagsInput.split(',');
    }
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const clean = String(item || '').trim().toLowerCase().slice(0, 32);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
      if (out.length >= 12) break;
    }
    return out;
  }

  function sanitizeMemory(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title || '').trim().slice(0, 80);
    const content = String(raw.content || '').trim().slice(0, 4000);
    if (!title && !content) return null;
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 64) : generateId('mem'),
      title: title || content.slice(0, 48),
      content: content || title,
      tags: sanitizeTags(raw.tags),
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
      active: raw.active !== false
    };
  }

  function sanitizeDocument(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim().slice(0, 120);
    if (!name) return null;
    const chunks = Array.isArray(raw.chunks)
      ? raw.chunks
          .filter((c) => c && typeof c.text === 'string' && c.text.trim())
          .slice(0, 400)
          .map((c, idx) => ({
            index: Number.isFinite(Number(c.index)) ? Number(c.index) : idx,
            text: c.text.trim().slice(0, 2000)
          }))
      : [];
    if (chunks.length === 0) return null;
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 64) : generateId('doc'),
      name,
      type: String(raw.type || 'text/plain').slice(0, 64),
      size: Number.isFinite(Number(raw.size)) ? Number(raw.size) : 0,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
      chunks
    };
  }

  function sanitizeNote(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title || '').trim().slice(0, 100);
    const content = String(raw.content || '').trim().slice(0, 16000);
    if (!title && !content) return null;
    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();
    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.slice(0, 64) : generateId('note'),
      title: title || 'Nota rápida',
      content: content || title,
      createdAt,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : createdAt
    };
  }

  /* ========================================================================
     Camada de Persistência: IndexedDB + Fallback localStorage
     ======================================================================== */

  function openDatabase() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        useFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          Object.values(STORES).forEach((storeName) => {
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName, { keyPath: 'id' });
            }
          });
        };
        req.onsuccess = () => {
          dbInstance = req.result;
          dbInstance.onversionchange = () => {
            dbInstance.close();
          };
          resolve(dbInstance);
        };
        req.onerror = () => {
          useFallback = true;
          resolve(null);
        };
      } catch (_) {
        useFallback = true;
        resolve(null);
      }
    });
  }

  function readFallback(storeName) {
    try {
      const raw = localStorage.getItem(FALLBACK_KEYS[storeName]);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeFallback(storeName, items) {
    try {
      localStorage.setItem(FALLBACK_KEYS[storeName], JSON.stringify(items));
      return true;
    } catch (_) {
      return false;
    }
  }

  function idbGetAll(storeName) {
    if (useFallback || !dbInstance) {
      return Promise.resolve(readFallback(storeName));
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve(readFallback(storeName));
      } catch (_) {
        useFallback = true;
        resolve(readFallback(storeName));
      }
    });
  }

  function idbPut(storeName, item) {
    if (useFallback || !dbInstance) {
      writeFallback(storeName, cache[storeName]);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(item);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          useFallback = true;
          writeFallback(storeName, cache[storeName]);
          resolve(true);
        };
      } catch (_) {
        useFallback = true;
        writeFallback(storeName, cache[storeName]);
        resolve(true);
      }
    });
  }

  function idbDelete(storeName, id) {
    if (useFallback || !dbInstance) {
      writeFallback(storeName, cache[storeName]);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          useFallback = true;
          writeFallback(storeName, cache[storeName]);
          resolve(true);
        };
      } catch (_) {
        useFallback = true;
        writeFallback(storeName, cache[storeName]);
        resolve(true);
      }
    });
  }

  function idbReplaceAll(storeName, items) {
    if (useFallback || !dbInstance) {
      writeFallback(storeName, items);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          useFallback = true;
          writeFallback(storeName, items);
          resolve(true);
        };
      } catch (_) {
        useFallback = true;
        writeFallback(storeName, items);
        resolve(true);
      }
    });
  }

  /* ========================================================================
     Chunking de Documentos (.txt, .md, .json)
     ======================================================================== */

  function chunkText(rawText, maxChunkLen, overlapLen) {
    const chunkSize = maxChunkLen || 650;
    const overlap = overlapLen || 80;
    const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];

    const paragraphs = normalized.split(/\n{2,}/);
    const chunks = [];
    let current = '';

    const pushCurrent = () => {
      const text = current.trim();
      if (text) chunks.push({ index: chunks.length, text });
    };

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;

      if ((current + '\n\n' + trimmed).length <= chunkSize) {
        current = current ? current + '\n\n' + trimmed : trimmed;
        continue;
      }

      if (current) {
        pushCurrent();
        const tail = current.slice(-overlap);
        current = tail.trim();
      }

      if (trimmed.length <= chunkSize) {
        current = current ? current + '\n' + trimmed : trimmed;
      } else {
        // Quebra parágrafo longo por janela deslizante respeitando espaços
        let start = 0;
        while (start < trimmed.length) {
          let end = Math.min(trimmed.length, start + chunkSize);
          if (end < trimmed.length) {
            const lastSpace = trimmed.lastIndexOf(' ', end);
            if (lastSpace > start + chunkSize * 0.6) end = lastSpace;
          }
          const slice = trimmed.slice(start, end).trim();
          if (slice) chunks.push({ index: chunks.length, text: slice });
          if (end >= trimmed.length) break;
          start = Math.max(end - overlap, start + 1);
          if (chunks.length >= 400) break;
        }
        current = '';
      }
      if (chunks.length >= 400) break;
    }

    if (current && chunks.length < 400) {
      pushCurrent();
    }

    return chunks;
  }

  function extractTextFromDocument(fileName, rawContent) {
    const ext = String(fileName || '').toLowerCase().split('.').pop();
    if (ext === 'json') {
      try {
        const parsed = stripUnsafeKeys(JSON.parse(rawContent));
        return JSON.stringify(parsed, null, 2);
      } catch (_) {
        return String(rawContent || '');
      }
    }
    return String(rawContent || '');
  }

  /* ========================================================================
     Busca Leve por Relevância (TF-IDF + Boost de Título/Tags, zero libs)
     ======================================================================== */

  function tokenize(text) {
    const normalized = String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_]+/g, ' ');
    const parts = normalized.split(/\s+/);
    const tokens = [];
    for (const p of parts) {
      if (p.length >= 2 && !STOP_WORDS.has(p)) {
        tokens.push(p);
      }
    }
    return tokens;
  }

  function buildTfMap(tokens) {
    const map = new Map();
    for (const t of tokens) {
      map.set(t, (map.get(t) || 0) + 1);
    }
    return map;
  }

  function scoreEntries(queryTokens, entries) {
    if (entries.length === 0) return [];
    const totalDocs = entries.length;
    const df = new Map();

    for (const entry of entries) {
      const unique = new Set(entry.tokens);
      for (const tok of unique) {
        df.set(tok, (df.get(tok) || 0) + 1);
      }
    }

    const scored = [];
    for (const entry of entries) {
      const tf = buildTfMap(entry.tokens);
      const len = Math.max(entry.tokens.length, 1);
      let score = 0;

      for (const qTok of queryTokens) {
        const freq = tf.get(qTok) || 0;
        if (freq > 0) {
          const idf = Math.log(1 + totalDocs / (1 + (df.get(qTok) || 0)));
          score += (freq / len) * idf * 10;
        } else {
          // Match parcial por prefixo para termos >= 4 chars
          if (qTok.length >= 4) {
            for (const key of tf.keys()) {
              if (key.startsWith(qTok) || qTok.startsWith(key)) {
                score += 0.35;
                break;
              }
            }
          }
        }
        if (entry.boostTokens && entry.boostTokens.has(qTok)) {
          score += 1.6;
        }
      }

      if (score > 0) {
        scored.push({ ...entry, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  function searchRelevantContext(query, options) {
    const opts = options || {};
    const maxMemories = opts.maxMemories || 5;
    const maxChunks = opts.maxChunks || 4;
    const queryTokens = tokenize(query);

    const activeMemories = cache.memories.filter((m) => m.active);
    let selectedMemories = [];

    if (queryTokens.length > 0 && activeMemories.length > 0) {
      const memEntries = activeMemories.map((m) => ({
        item: m,
        tokens: tokenize(m.title + ' ' + m.content + ' ' + m.tags.join(' ')),
        boostTokens: new Set(tokenize(m.title + ' ' + m.tags.join(' ')))
      }));
      selectedMemories = scoreEntries(queryTokens, memEntries)
        .slice(0, maxMemories)
        .map((s) => ({ ...s.item, score: Number(s.score.toFixed(2)) }));
    }

    // Se nenhuma memória pontuou por keyword mas há memórias ativas curtas, inclui as mais recentes
    if (selectedMemories.length === 0 && activeMemories.length > 0 && opts.includeRecentFallback) {
      selectedMemories = [...activeMemories]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, Math.min(3, maxMemories))
        .map((m) => ({ ...m, score: 0.1 }));
    }

    const chunkEntries = [];
    for (const doc of cache.documents) {
      for (const ch of doc.chunks) {
        chunkEntries.push({
          docId: doc.id,
          docName: doc.name,
          chunkIndex: ch.index,
          text: ch.text,
          tokens: tokenize(doc.name + ' ' + ch.text),
          boostTokens: new Set(tokenize(doc.name))
        });
      }
    }

    const selectedChunks = queryTokens.length > 0
      ? scoreEntries(queryTokens, chunkEntries)
          .slice(0, maxChunks)
          .map((s) => ({
            docId: s.docId,
            docName: s.docName,
            chunkIndex: s.chunkIndex,
            text: s.text,
            score: Number(s.score.toFixed(2))
          }))
      : [];

    return { memories: selectedMemories, chunks: selectedChunks };
  }

  function buildContextPrompt(query, options) {
    const result = searchRelevantContext(query, {
      maxMemories: (options && options.maxMemories) || 5,
      maxChunks: (options && options.maxChunks) || 4,
      includeRecentFallback: true
    });

    if (result.memories.length === 0 && result.chunks.length === 0) {
      return '';
    }

    const parts = [];
    if (result.memories.length > 0) {
      parts.push('Memórias ativas do usuário:');
      for (const m of result.memories) {
        const tagStr = m.tags.length ? ' [' + m.tags.join(', ') + ']' : '';
        parts.push('- ' + m.title + tagStr + ': ' + m.content);
      }
    }

    if (result.chunks.length > 0) {
      parts.push('\nTrechos relevantes de documentos locais:');
      for (const ch of result.chunks) {
        parts.push('[' + ch.docName + ' · trecho #' + (ch.chunkIndex + 1) + ']\n' + ch.text);
      }
    }

    return '[CONTEXTO LOCAL (MEMÓRIA & RAG)]\nUse as informações abaixo apenas quando forem relevantes para responder com precisão.\n\n' + parts.join('\n');
  }

  /* ========================================================================
     API Pública (window.DihMemory)
     ======================================================================== */

  const DihMemory = {
    async init() {
      await openDatabase();
      const [memories, documents, notes] = await Promise.all([
        idbGetAll(STORES.memories),
        idbGetAll(STORES.documents),
        idbGetAll(STORES.notes)
      ]);
      cache.memories = memories.map(sanitizeMemory).filter(Boolean);
      cache.documents = documents.map(sanitizeDocument).filter(Boolean);
      cache.notes = notes.map(sanitizeNote).filter(Boolean);
      return {
        backend: useFallback ? 'localStorage' : 'IndexedDB',
        counts: this.getCounts()
      };
    },

    getStorageBackend() {
      return useFallback ? 'localStorage' : 'IndexedDB';
    },

    getCounts() {
      return {
        memories: cache.memories.length,
        activeMemories: cache.memories.filter((m) => m.active).length,
        documents: cache.documents.length,
        notes: cache.notes.length
      };
    },

    listMemories() {
      return [...cache.memories].sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async saveMemory(input) {
      const clean = sanitizeMemory({ ...input, updatedAt: Date.now() });
      if (!clean) throw new Error('Memória inválida.');
      const idx = cache.memories.findIndex((m) => m.id === clean.id);
      if (idx >= 0) {
        cache.memories[idx] = clean;
      } else {
        cache.memories.unshift(clean);
      }
      await idbPut(STORES.memories, clean);
      return clean;
    },

    async toggleMemory(id, active) {
      const item = cache.memories.find((m) => m.id === id);
      if (!item) return null;
      item.active = Boolean(active);
      item.updatedAt = Date.now();
      await idbPut(STORES.memories, item);
      return item;
    },

    async deleteMemory(id) {
      cache.memories = cache.memories.filter((m) => m.id !== id);
      await idbDelete(STORES.memories, id);
    },

    listDocuments() {
      return [...cache.documents].sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async addDocument(fileName, rawContent, mimeType) {
      const extracted = extractTextFromDocument(fileName, rawContent);
      const chunks = chunkText(extracted, 650, 80);
      if (chunks.length === 0) {
        throw new Error('O documento está vazio ou não contém texto legível.');
      }
      const doc = sanitizeDocument({
        id: generateId('doc'),
        name: fileName,
        type: mimeType || 'text/plain',
        size: rawContent.length,
        updatedAt: Date.now(),
        chunks
      });
      cache.documents.unshift(doc);
      await idbPut(STORES.documents, doc);
      return doc;
    },

    async deleteDocument(id) {
      cache.documents = cache.documents.filter((d) => d.id !== id);
      await idbDelete(STORES.documents, id);
    },

    listNotes() {
      return [...cache.notes].sort((a, b) => b.createdAt - a.createdAt);
    },

    async saveNote(input) {
      const clean = sanitizeNote({ ...input, createdAt: Date.now() });
      if (!clean) throw new Error('Nota inválida.');
      cache.notes.unshift(clean);
      await idbPut(STORES.notes, clean);
      return clean;
    },

    async deleteNote(id) {
      cache.notes = cache.notes.filter((n) => n.id !== id);
      await idbDelete(STORES.notes, id);
    },

    searchRelevantContext,
    buildContextPrompt,

    async saveBlobFile(record) {
      if (!record || !record.id) throw new Error('Registro de arquivo inválido.');
      const meta = {
        id: String(record.id).slice(0, 64),
        name: String(record.name || 'arquivo').slice(0, 140),
        type: String(record.type || 'application/octet-stream').slice(0, 80),
        size: Number.isFinite(Number(record.size)) ? Number(record.size) : 0,
        savedAt: Date.now()
      };
      if (!useFallback && dbInstance && dbInstance.objectStoreNames.contains(STORES.blobs)) {
        await new Promise((resolve) => {
          try {
            const tx = dbInstance.transaction(STORES.blobs, 'readwrite');
            tx.objectStore(STORES.blobs).put({ ...meta, blob: record.blob || null });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch (_) {
            resolve(false);
          }
        });
      }
      // Mantém apenas índice/metadados leves no localStorage
      const idx = readFallback(STORES.blobs).filter((b) => b && b.id !== meta.id);
      idx.unshift(meta);
      writeFallback(STORES.blobs, idx.slice(0, 100));
      return meta;
    },

    async getBlobFile(id) {
      if (useFallback || !dbInstance || !dbInstance.objectStoreNames.contains(STORES.blobs)) {
        return null;
      }
      return new Promise((resolve) => {
        try {
          const tx = dbInstance.transaction(STORES.blobs, 'readonly');
          const req = tx.objectStore(STORES.blobs).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    },

    async deleteBlobFile(id) {
      if (!useFallback && dbInstance && dbInstance.objectStoreNames.contains(STORES.blobs)) {
        await idbDelete(STORES.blobs, id);
      }
      const idx = readFallback(STORES.blobs).filter((b) => b && b.id !== id);
      writeFallback(STORES.blobs, idx);
    },

    listBlobFiles() {
      return readFallback(STORES.blobs);
    },

    async saveAgentsBackup(agentsList) {
      if (!Array.isArray(agentsList)) return false;
      const cleanList = agentsList
        .filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && a.id.trim())
        .map((a) => stripUnsafeKeys(a));
      if (!useFallback && dbInstance && dbInstance.objectStoreNames.contains(STORES.agents)) {
        await idbReplaceAll(STORES.agents, cleanList);
      } else {
        writeFallback(STORES.agents, cleanList);
      }
      return true;
    },

    async loadAgentsBackup() {
      if (!useFallback && dbInstance && dbInstance.objectStoreNames.contains(STORES.agents)) {
        const rows = await idbGetAll(STORES.agents);
        if (Array.isArray(rows) && rows.length > 0) return rows;
      }
      const fb = readFallback(STORES.agents);
      return Array.isArray(fb) ? fb : [];
    },

    exportData() {
      return {
        memories: cache.memories.map((m) => ({ ...m })),
        documents: cache.documents.map((d) => ({ ...d })),
        notes: cache.notes.map((n) => ({ ...n }))
      };
    },

    async importData(rawData) {
      const data = stripUnsafeKeys(rawData);
      if (!data || typeof data !== 'object') return;

      if (Array.isArray(data.memories)) {
        cache.memories = data.memories.map(sanitizeMemory).filter(Boolean);
        await idbReplaceAll(STORES.memories, cache.memories);
      }
      if (Array.isArray(data.documents)) {
        cache.documents = data.documents.map(sanitizeDocument).filter(Boolean);
        await idbReplaceAll(STORES.documents, cache.documents);
      }
      if (Array.isArray(data.notes)) {
        cache.notes = data.notes.map(sanitizeNote).filter(Boolean);
        await idbReplaceAll(STORES.notes, cache.notes);
      }
    }
  };

  global.DihMemory = DihMemory;
})(typeof window !== 'undefined' ? window : globalThis);
