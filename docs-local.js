(function (global) {
  'use strict';

  /* ========================================================================
     dih-agents-pwa · docs-local.js (v1.8.0)
     Extração local de TXT, MD e PDF (com FlateDecode via DecompressionStream),
     chunking com overlap e busca lexical/TF-IDF local (zero dependências).
     ======================================================================== */

  const MAX_EXTRACTED_CHARS = 500_000;
  const MAX_CHUNKS_PER_DOC = 400;
  const MEDIA_EXTS = new Set(['mp3', 'wav', 'm4a', 'mp4', 'webm', 'mkv']);

  const STOP_WORDS = new Set([
    'a', 'ao', 'aos', 'as', 'ate', 'com', 'como', 'da', 'das', 'de', 'do', 'dos',
    'e', 'ela', 'ele', 'em', 'entre', 'era', 'essa', 'esse', 'esta', 'este', 'eu',
    'foi', 'ha', 'isso', 'isto', 'ja', 'mais', 'mas', 'me', 'meu', 'minha', 'na',
    'nao', 'nas', 'no', 'nos', 'o', 'os', 'ou', 'para', 'pela', 'pelo', 'por',
    'qual', 'quando', 'que', 'quem', 'se', 'sem', 'ser', 'seu', 'sua', 'tambem',
    'te', 'tem', 'ter', 'um', 'uma', 'voce', 'the', 'and', 'for', 'with', 'that',
    'this', 'from', 'are', 'was', 'were', 'have', 'has', 'not', 'but', 'you'
  ]);

  function generateDocId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'cdoc-' + crypto.randomUUID().slice(0, 12);
    }
    return 'cdoc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function getFileExtension(fileName) {
    const clean = String(fileName || '').trim().toLowerCase();
    const dot = clean.lastIndexOf('.');
    return dot >= 0 ? clean.slice(dot + 1) : '';
  }

  function isSupportedMediaFile(file) {
    if (!file || typeof file.name !== 'string') return false;
    const ext = getFileExtension(file.name);
    if (MEDIA_EXTS.has(ext)) return true;
    const type = String(file.type || '').toLowerCase();
    return type.startsWith('audio/') || type.startsWith('video/');
  }

  function isSupportedDocFile(file) {
    if (!file || typeof file.name !== 'string') return false;
    const ext = getFileExtension(file.name);
    if (ext === 'txt' || ext === 'md' || ext === 'markdown' || ext === 'pdf' || MEDIA_EXTS.has(ext)) return true;
    const type = String(file.type || '').toLowerCase();
    return (
      type === 'text/plain' ||
      type === 'text/markdown' ||
      type === 'application/pdf' ||
      type.startsWith('audio/') ||
      type.startsWith('video/')
    );
  }

  function formatFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /* ========================================================================
     Extração Local de PDF (Literal, Hex, UTF-16BE e FlateDecode)
     ======================================================================== */

  function bytesToLatin1(bytes, start, end) {
    const s = start || 0;
    const e = end !== undefined ? end : bytes.length;
    const parts = [];
    const step = 16384;
    for (let i = s; i < e; i += step) {
      const slice = bytes.subarray(i, Math.min(i + step, e));
      parts.push(String.fromCharCode.apply(null, slice));
    }
    return parts.join('');
  }

  function indexOfAscii(bytes, pattern, fromIndex) {
    const pLen = pattern.length;
    const limit = bytes.length - pLen;
    outer: for (let i = fromIndex || 0; i <= limit; i++) {
      for (let j = 0; j < pLen; j++) {
        if (bytes[i + j] !== pattern.charCodeAt(j)) continue outer;
      }
      return i;
    }
    return -1;
  }

  async function inflateBytes(rawBytes) {
    if (typeof DecompressionStream !== 'function') {
      return null;
    }
    const formats = ['deflate', 'deflate-raw'];
    for (const fmt of formats) {
      try {
        const ds = new DecompressionStream(fmt);
        const writer = ds.writable.getWriter();
        writer.write(rawBytes);
        writer.close();
        const out = await new Response(ds.readable).arrayBuffer();
        return new Uint8Array(out);
      } catch (_) {
        // tenta formato alternativo
      }
    }
    return null;
  }

  function decodePdfLiteralString(str) {
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\\' && i + 1 < str.length) {
        const next = str[++i];
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else if (next === 'b') out += '\b';
        else if (next === 'f') out += '\f';
        else if (next === '(' || next === ')' || next === '\\') out += next;
        else if (next === '\r' || next === '\n') {
          if (next === '\r' && str[i + 1] === '\n') i++;
        } else if (next >= '0' && next <= '7') {
          let oct = next;
          if (str[i + 1] >= '0' && str[i + 1] <= '7') oct += str[++i];
          if (str[i + 1] >= '0' && str[i + 1] <= '7') oct += str[++i];
          out += String.fromCharCode(parseInt(oct, 8));
        } else {
          out += next;
        }
      } else {
        out += ch;
      }
    }
    return out;
  }

  function decodePdfHexString(hexRaw) {
    const hex = hexRaw.replace(/\s+/g, '');
    if (!hex || !/^[0-9a-fA-F]+$/.test(hex)) return '';
    const padded = hex.length % 2 === 1 ? hex + '0' : hex;
    const bytes = new Uint8Array(padded.length / 2);
    for (let i = 0; i < padded.length; i += 2) {
      bytes[i / 2] = parseInt(padded.slice(i, i + 2), 16);
    }
    // UTF-16BE BOM (FE FF)
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      let out = '';
      for (let i = 2; i + 1 < bytes.length; i += 2) {
        out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      }
      return out;
    }
    return bytesToLatin1(bytes);
  }

  function extractTextOperators(contentStr) {
    const chunks = [];
    // Localiza blocos BT ... ET (Begin Text / End Text)
    const btRegex = /BT[\s\r\n]([\s\S]*?)[\s\r\n]ET/g;
    let match;
    while ((match = btRegex.exec(contentStr)) !== null) {
      const block = match[1];
      let line = '';
      let i = 0;

      while (i < block.length) {
        const ch = block[i];
        if (ch === '(') {
          let depth = 1;
          let buf = '';
          i++;
          while (i < block.length && depth > 0) {
            const c = block[i];
            if (c === '\\' && i + 1 < block.length) {
              buf += c + block[i + 1];
              i += 2;
              continue;
            }
            if (c === '(') depth++;
            else if (c === ')') {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
            buf += c;
            i++;
          }
          line += decodePdfLiteralString(buf);
        } else if (ch === '<' && block[i + 1] !== '<') {
          const closeIdx = block.indexOf('>', i + 1);
          if (closeIdx > i) {
            const decoded = decodePdfHexString(block.slice(i + 1, closeIdx));
            line += decoded;
            i = closeIdx + 1;
          } else {
            i++;
          }
        } else {
          // Detecta operadores de quebra de linha / espaçamento (T*, Td, TD, Tm)
          if (
            (ch === 'T' && (block[i + 1] === '*' || block[i + 1] === 'd' || block[i + 1] === 'D')) &&
            line.length > 0 &&
            !line.endsWith('\n') &&
            !line.endsWith(' ')
          ) {
            line += '\n';
          }
          i++;
        }
      }

      const cleaned = line.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ').trim();
      if (cleaned) chunks.push(cleaned);
    }
    return chunks.join('\n');
  }

  function cleanExtractedText(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_EXTRACTED_CHARS);
  }

  async function extractTextFromPdfBuffer(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const header = bytesToLatin1(bytes, 0, Math.min(bytes.length, 32));
    if (!header.includes('%PDF-')) {
      throw new Error('O arquivo não possui cabeçalho PDF válido.');
    }

    const fullPreview = bytesToLatin1(bytes, 0, Math.min(bytes.length, 200_000));
    if (/\/Encrypt\b/.test(fullPreview)) {
      throw new Error('PDF protegido por senha/criptografia não pode ser lido localmente.');
    }

    const collected = [];
    let pos = 0;
    let streamCount = 0;
    const maxStreams = 250;

    while (pos < bytes.length && streamCount < maxStreams) {
      const streamIdx = indexOfAscii(bytes, 'stream', pos);
      if (streamIdx < 0) break;

      // Confirma que "stream" é seguido por LF ou CRLF (não "endstream")
      if (streamIdx >= 3 && bytes[streamIdx - 3] === 101 && bytes[streamIdx - 2] === 110 && bytes[streamIdx - 1] === 100) {
        pos = streamIdx + 6;
        continue;
      }

      let dataStart = streamIdx + 6;
      if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
      else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) dataStart += 1;
      else {
        pos = streamIdx + 6;
        continue;
      }

      const endStreamIdx = indexOfAscii(bytes, 'endstream', dataStart);
      if (endStreamIdx < 0) break;

      streamCount++;
      const dictStart = Math.max(0, streamIdx - 420);
      const dictText = bytesToLatin1(bytes, dictStart, streamIdx);
      const isImage = /\/Subtype\s*\/Image\b/i.test(dictText);
      const isFlate = /\/FlateDecode\b/i.test(dictText);

      if (!isImage && endStreamIdx > dataStart && endStreamIdx - dataStart <= 4 * 1024 * 1024) {
        let streamBytes = bytes.subarray(dataStart, endStreamIdx);
        // Remove quebra de linha final antes de endstream
        if (streamBytes.length >= 2 && streamBytes[streamBytes.length - 2] === 0x0d && streamBytes[streamBytes.length - 1] === 0x0a) {
          streamBytes = streamBytes.subarray(0, streamBytes.length - 2);
        } else if (streamBytes.length >= 1 && (streamBytes[streamBytes.length - 1] === 0x0a || streamBytes[streamBytes.length - 1] === 0x0d)) {
          streamBytes = streamBytes.subarray(0, streamBytes.length - 1);
        }

        let decodedBytes = streamBytes;
        if (isFlate) {
          const inflated = await inflateBytes(streamBytes);
          if (inflated && inflated.length > 0) {
            decodedBytes = inflated;
          } else {
            decodedBytes = null;
          }
        }

        if (decodedBytes && decodedBytes.length > 0) {
          const contentStr = bytesToLatin1(decodedBytes, 0, Math.min(decodedBytes.length, 350_000));
          const textPart = extractTextOperators(contentStr);
          if (textPart) {
            collected.push(textPart);
          }
        }
      }

      pos = endStreamIdx + 9;
      if (collected.join('\n').length >= MAX_EXTRACTED_CHARS) break;
    }

    // Fallback leve: tenta extrair blocos BT..ET não comprimidos fora de streams
    if (collected.length === 0 && bytes.length <= 2 * 1024 * 1024) {
      const direct = extractTextOperators(bytesToLatin1(bytes));
      if (direct) collected.push(direct);
    }

    const finalText = cleanExtractedText(collected.join('\n\n'));
    const readableChars = (finalText.match(/[A-Za-zÀ-ÿ0-9]/g) || []).length;
    if (!finalText || readableChars < 12) {
      throw new Error(
        'Não foi possível extrair texto legível deste PDF (pode ser escaneado/imagem ou usar codificação complexa). Converta para TXT/MD ou cole o texto.'
      );
    }
    return finalText;
  }

  /* ========================================================================
     Chunking & Busca Lexical Local (TF-IDF + Keywords)
     ======================================================================== */

  function chunkDocumentText(text, chunkSize, overlap, meta) {
    const size = Number.isFinite(Number(chunkSize)) && Number(chunkSize) >= 120 ? Number(chunkSize) : 900;
    const ov = Number.isFinite(Number(overlap)) && Number(overlap) >= 0 ? Math.min(Number(overlap), Math.floor(size / 2)) : 120;
    const docId = meta && meta.docId ? String(meta.docId) : generateDocId();
    const fileName = meta && meta.fileName ? String(meta.fileName) : 'documento.txt';

    const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];

    const paragraphs = normalized.split(/\n{2,}/);
    const chunks = [];
    let current = '';

    const pushCurrent = () => {
      const content = current.trim();
      if (content) {
        chunks.push({
          docId,
          fileName,
          index: chunks.length,
          content
        });
      }
    };

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;

      if ((current + '\n\n' + trimmed).length <= size) {
        current = current ? current + '\n\n' + trimmed : trimmed;
        continue;
      }

      if (current) {
        pushCurrent();
        current = ov > 0 ? current.slice(-ov).trim() : '';
      }

      if (trimmed.length <= size) {
        current = current ? current + '\n' + trimmed : trimmed;
      } else {
        let start = 0;
        while (start < trimmed.length) {
          let end = Math.min(trimmed.length, start + size);
          if (end < trimmed.length) {
            const lastSpace = trimmed.lastIndexOf(' ', end);
            if (lastSpace > start + size * 0.6) end = lastSpace;
          }
          const slice = trimmed.slice(start, end).trim();
          if (slice) {
            chunks.push({
              docId,
              fileName,
              index: chunks.length,
              content: slice
            });
          }
          if (end >= trimmed.length) break;
          start = Math.max(end - ov, start + 1);
          if (chunks.length >= MAX_CHUNKS_PER_DOC) break;
        }
        current = '';
      }
      if (chunks.length >= MAX_CHUNKS_PER_DOC) break;
    }

    if (current && chunks.length < MAX_CHUNKS_PER_DOC) {
      pushCurrent();
    }

    return chunks;
  }

  function tokenize(text) {
    const normalized = String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_]+/g, ' ');
    const parts = normalized.split(/\s+/);
    const out = [];
    for (const p of parts) {
      if (p.length >= 2 && !STOP_WORDS.has(p)) out.push(p);
    }
    return out;
  }

  function retrieveRelevantChunks(query, docs, maxChunks) {
    const limit = Number.isFinite(Number(maxChunks)) && Number(maxChunks) > 0 ? Number(maxChunks) : 4;
    if (!Array.isArray(docs) || docs.length === 0) return [];

    const allEntries = [];
    for (const doc of docs) {
      if (!doc || !Array.isArray(doc.chunks)) continue;
      const nameTokens = new Set(tokenize(doc.fileName || doc.name || ''));
      for (const ch of doc.chunks) {
        if (!ch || typeof ch.content !== 'string' || !ch.content.trim()) continue;
        allEntries.push({
          docId: ch.docId || doc.id,
          fileName: ch.fileName || doc.fileName || doc.name || 'documento',
          index: Number.isFinite(Number(ch.index)) ? Number(ch.index) : 0,
          content: ch.content,
          tokens: tokenize((ch.fileName || doc.fileName || '') + ' ' + ch.content),
          nameTokens
        });
      }
    }

    if (allEntries.length === 0) return [];

    const queryTokens = tokenize(query);
    if (queryTokens.length > 0) {
      const totalDocs = allEntries.length;
      const df = new Map();
      for (const entry of allEntries) {
        const unique = new Set(entry.tokens);
        for (const tok of unique) {
          df.set(tok, (df.get(tok) || 0) + 1);
        }
      }

      const scored = [];
      for (const entry of allEntries) {
        const tf = new Map();
        for (const t of entry.tokens) tf.set(t, (tf.get(t) || 0) + 1);
        const len = Math.max(entry.tokens.length, 1);
        let score = 0;

        for (const qTok of queryTokens) {
          const freq = tf.get(qTok) || 0;
          if (freq > 0) {
            const idf = Math.log(1 + totalDocs / (1 + (df.get(qTok) || 0)));
            score += (freq / len) * idf * 10;
          } else if (qTok.length >= 4) {
            for (const key of tf.keys()) {
              if (key.startsWith(qTok) || qTok.startsWith(key)) {
                score += 0.35;
                break;
              }
            }
          }
          if (entry.nameTokens.has(qTok)) {
            score += 1.4;
          }
        }

        if (score > 0) {
          scored.push({
            docId: entry.docId,
            fileName: entry.fileName,
            index: entry.index,
            content: entry.content,
            score: Number(score.toFixed(2))
          });
        }
      }

      if (scored.length > 0) {
        scored.sort((a, b) => b.score - a.score || a.index - b.index);
        return scored.slice(0, limit);
      }
    }

    // Fallback inteligente (ex.: "resuma o documento"): pega trechos iniciais de cada anexo
    const fallback = [];
    let round = 0;
    while (fallback.length < limit) {
      let addedInRound = false;
      for (const doc of docs) {
        if (doc && Array.isArray(doc.chunks) && doc.chunks[round]) {
          const ch = doc.chunks[round];
          fallback.push({
            docId: ch.docId || doc.id,
            fileName: ch.fileName || doc.fileName || 'documento',
            index: ch.index,
            content: ch.content,
            score: 0.1
          });
          addedInRound = true;
          if (fallback.length >= limit) break;
        }
      }
      if (!addedInRound) break;
      round++;
    }
    return fallback;
  }

  async function processAttachedFile(file) {
    if (!file) throw new Error('Arquivo inválido.');
    const fileName = String(file.name || 'documento.txt').trim().slice(0, 120);
    const ext = getFileExtension(fileName);
    const isPdf = ext === 'pdf' || String(file.type || '').toLowerCase() === 'application/pdf';
    const isMedia = isSupportedMediaFile(file);
    const isText = ext === 'txt' || ext === 'md' || ext === 'markdown' || String(file.type || '').startsWith('text/');

    if (!isPdf && !isText && !isMedia) {
      throw new Error('Formato não suportado (' + fileName + '). Use .txt, .md, .pdf, áudio ou vídeo.');
    }

    const docId = generateDocId();
    let storedInIdb = false;

    // Salva arquivos grandes (PDFs, áudios, vídeos ou docs > 1 MB) no IndexedDB sem limite rígido de 10 MB
    if ((isPdf || isMedia || file.size > 1024 * 1024) && global.DihMemory && typeof global.DihMemory.saveBlobFile === 'function') {
      try {
        await global.DihMemory.saveBlobFile({
          id: docId,
          name: fileName,
          type: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
          size: file.size,
          blob: file
        });
        storedInIdb = true;
      } catch (_) {
        // Continua em memória se IndexedDB estiver bloqueado
      }
    }

    if (isMedia) {
      const kind = (String(file.type || '').startsWith('audio/') || ['mp3', 'wav', 'm4a'].includes(ext)) ? 'Áudio' : 'Vídeo';
      const summaryChunk =
        'Arquivo de ' + kind.toLowerCase() + ' anexado localmente no IndexedDB: "' + fileName +
        '" (' + formatFileSize(file.size) + ', formato .' + (ext || 'midia') + ').';
      return {
        id: docId,
        fileName,
        ext: ext || 'media',
        size: file.size,
        textLength: summaryChunk.length,
        storedInIdb,
        isMedia: true,
        chunks: [{ docId, fileName, index: 0, content: summaryChunk }],
        rawText: summaryChunk
      };
    }

    let rawText = '';
    if (isPdf) {
      const buf = await file.arrayBuffer();
      rawText = await extractTextFromPdfBuffer(buf);
    } else {
      rawText = cleanExtractedText(await file.text());
      if (!rawText) {
        throw new Error(fileName + ' está vazio.');
      }
    }

    const chunks = chunkDocumentText(rawText, 900, 120, { docId, fileName });
    if (chunks.length === 0) {
      throw new Error('Nenhum trecho legível encontrado em ' + fileName + '.');
    }

    return {
      id: docId,
      fileName,
      ext: isPdf ? 'pdf' : (ext || 'txt'),
      size: file.size,
      textLength: rawText.length,
      storedInIdb,
      isMedia: false,
      chunks,
      rawText
    };
  }

  function buildAttachedDocsPrompt(query, docs, maxChunks) {
    const selected = retrieveRelevantChunks(query, docs, maxChunks || 4);
    if (selected.length === 0) return '';

    const blocks = selected.map(
      (ch) => '[Documento: ' + ch.fileName + ' • Trecho ' + (ch.index + 1) + ']\n' + ch.content
    );
    return (
      '[DOCUMENTOS ANEXADOS NO CHAT]\n' +
      'Responda com base nos trechos abaixo sempre que forem relevantes e cite explicitamente o nome do arquivo ao utilizar a informação.\n\n' +
      blocks.join('\n\n')
    );
  }

  global.DihDocsLocal = {
    isSupportedDocFile,
    isSupportedMediaFile,
    formatFileSize,
    extractTextFromPdfBuffer,
    chunkDocumentText,
    retrieveRelevantChunks,
    processAttachedFile,
    buildAttachedDocsPrompt
  };
})(typeof window !== 'undefined' ? window : globalThis);
