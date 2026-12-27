// Web research runner for Dih Agents PWA using yt-dlp (videos/Shorts) + h4ckf0r0day/obscura (headless pages) + Gemini (gemini-3.5-flash-lite).
// Authenticates with Firestore via firebase-admin using FIREBASE_SERVICE_ACCOUNT (reusing serviceAccount.project_id).

import admin from 'firebase-admin';
import { execFile } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const COLLECTION = 'dih_sync';
const SUBCOLLECTION = 'web_research';
const DEFAULT_SYNC_ID = (process.env.FIREBASE_SYNC_ID || 'diego-dih-2026').trim();
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_PENDING_TASKS = Math.max(1, Number(process.env.MAX_WEB_RESEARCH_TASKS) || 5);
const MAX_EXTRACTED_CHARS = 18000;
const OBSCURA_TIMEOUT_MS = 45000;
const YT_DLP_TIMEOUT_MS = 45000;

function getEnv(name, required = true) {
  const val = (process.env[name] || '').trim();
  if (required && !val) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return val;
}

function initAdmin() {
  const rawSa = getEnv('FIREBASE_SERVICE_ACCOUNT', true);
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawSa);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido.');
  }

  const resolvedProjectId = (serviceAccount.project_id || '').trim() || getEnv('FIREBASE_PROJECT_ID', false);

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      ...(resolvedProjectId ? { projectId: resolvedProjectId } : {})
    });
  }
  return { db: admin.firestore(), projectId: resolvedProjectId || 'firebase' };
}

function isValidHttpUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article|header|footer)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function resolveObscuraBin() {
  const candidates = [
    process.env.OBSCURA_BIN,
    `${process.env.HOME || ''}/.local/bin/obscura`,
    '/usr/local/bin/obscura',
    'obscura'
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === 'obscura') return bin;
    try {
      accessSync(bin, constants.X_OK);
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function extractWithObscura(url) {
  const bin = resolveObscuraBin();
  if (!bin) {
    throw new Error('Binário do Obscura não encontrado no ambiente.');
  }

  // Prefer plain text dump via Obscura CLI
  const argSets = [
    ['fetch', url, '--dump', 'text'],
    ['fetch', url, '--timeout', '30', '--dump', 'text'],
    ['fetch', url]
  ];

  let lastErr = null;
  for (const args of argSets) {
    try {
      const { stdout } = await execFileAsync(bin, args, {
        timeout: OBSCURA_TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024
      });
      const raw = String(stdout || '').trim();
      const clean = /<html|<body|<div/i.test(raw) ? stripHtmlToText(raw) : raw;
      if (clean.length > 0) {
        return { text: clean.slice(0, MAX_EXTRACTED_CHARS), engine: 'obscura' };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Obscura retornou conteúdo vazio.');
}

async function extractWithFetchFallback(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8'
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ao buscar ${url}`);
    }
    const contentType = res.headers.get('content-type') || '';
    const body = await res.text();
    const clean = contentType.includes('text/plain') ? body.trim() : stripHtmlToText(body);
    return { text: clean.slice(0, MAX_EXTRACTED_CHARS), engine: 'fetch-fallback' };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPageText(url) {
  try {
    const out = await extractWithObscura(url);
    console.log(`[Pesquisa Web] Texto extraído via Obscura (${out.text.length} chars)`);
    return out;
  } catch (err) {
    console.warn(`[Pesquisa Web] Obscura falhou (${err?.message || err}); tentando fallback HTTP...`);
    const out = await extractWithFetchFallback(url);
    console.log(`[Pesquisa Web] Texto extraído via fallback HTTP (${out.text.length} chars)`);
    return out;
  }
}

function isVideoUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    const path = u.pathname.toLowerCase();
    if (host === 'youtu.be') return true;
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      return path.startsWith('/watch') || path.startsWith('/shorts/') || path.startsWith('/live/');
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return true;
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return true;
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) return true;
    if (host === 'dailymotion.com' || host === 'dai.ly') return true;
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      return path.startsWith('/reel/') || path.startsWith('/reels/') || path.startsWith('/p/');
    }
    return false;
  } catch {
    return false;
  }
}

function resolveYtDlpBin() {
  const candidates = [
    process.env.YT_DLP_BIN,
    '/usr/local/bin/yt-dlp',
    `${process.env.HOME || ''}/.local/bin/yt-dlp`,
    'yt-dlp'
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === 'yt-dlp') return bin;
    try {
      accessSync(bin, constants.X_OK);
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function cleanVttToText(vtt) {
  const lines = String(vtt || '').replace(/\r/g, '').split('\n');
  const out = [];
  let prev = '';

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;
    if (/^(WEBVTT|Kind:|Language:|NOTE\b|STYLE\b)/i.test(line)) continue;
    if (/^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->/.test(line)) continue;
    if (/^\d+$/.test(line)) continue;

    // Remove inline VTT tags and HTML entities
    line = line
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#39;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line || line === prev) continue;
    out.push(line);
    prev = line;
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

async function extractWithYtDlp(url) {
  const bin = resolveYtDlpBin();
  if (!bin) {
    throw new Error('Binário do yt-dlp não encontrado no ambiente.');
  }

  let videoMeta = {};
  const parts = [];

  // 1. Metadata JSON (without downloading video)
  try {
    const { stdout } = await execFileAsync(
      bin,
      ['--dump-json', '--no-playlist', '--skip-download', url],
      { timeout: YT_DLP_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }
    );
    const metaLine = String(stdout || '').trim().split('\n').find(Boolean);
    if (metaLine) {
      const json = JSON.parse(metaLine);
      const title = String(json.title || '').trim();
      const channel = String(json.channel || json.uploader || '').trim();
      const duration = String(json.duration_string || (json.duration ? `${json.duration}s` : '')).trim();
      const description = String(json.description || '').trim().slice(0, 1600);
      videoMeta = { title, channel, duration };
      if (title) parts.push(`Título do vídeo: ${title}`);
      if (channel) parts.push(`Canal: ${channel}`);
      if (duration) parts.push(`Duração: ${duration}`);
      if (description) parts.push(`Descrição:\n${description}`);
    }
  } catch (err) {
    console.warn(`[Pesquisa Web] yt-dlp metadados falhou (${err?.message || err})`);
  }

  // 2. Subtitles / auto-captions (VTT, pt then en, without downloading video)
  const tmpDir = mkdtempSync(join(tmpdir(), 'dih-ytdlp-'));
  try {
    try {
      await execFileAsync(
        bin,
        [
          '--write-auto-sub',
          '--write-sub',
          '--sub-lang', 'pt,en',
          '--sub-format', 'vtt',
          '--skip-download',
          '--no-playlist',
          '-o', join(tmpDir, 'sub'),
          url
        ],
        { timeout: YT_DLP_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }
      );
    } catch (err) {
      console.warn(`[Pesquisa Web] yt-dlp legendas indisponíveis (${err?.message || err})`);
    }

    const vttFiles = readdirSync(tmpDir).filter((f) => f.toLowerCase().endsWith('.vtt'));
    if (vttFiles.length > 0) {
      // Prefer Portuguese subtitles over English
      vttFiles.sort((a, b) => {
        const aPt = /\.pt/i.test(a) ? 0 : 1;
        const bPt = /\.pt/i.test(b) ? 0 : 1;
        return aPt - bPt;
      });
      const chosen = vttFiles[0];
      const rawVtt = readFileSync(join(tmpDir, chosen), 'utf8');
      const transcript = cleanVttToText(rawVtt);
      if (transcript) {
        videoMeta.subtitleFile = chosen;
        parts.push(`Legenda / Transcrição:\n${transcript}`);
      }
    }
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  const combined = parts.join('\n\n').trim().slice(0, MAX_EXTRACTED_CHARS);
  if (!combined) {
    throw new Error('yt-dlp não retornou metadados nem legendas.');
  }
  return { text: combined, engine: 'yt-dlp', videoMeta };
}

const MAX_SUMMARY_CHARS = 1800;

async function summarizeWithGemini(geminiApiKey, url, promptObjective, extractedText) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const objective = String(promptObjective || '').trim() || 'Resuma os pontos principais, fatos relevantes e conclusões desta página.';

  const userPrompt = [
    'Você é o pesquisador web dos agentes do Dih Agents PWA.',
    'Analise exclusivamente o texto extraído abaixo e devolva uma saída ENXUTA e estruturada em português do Brasil (Markdown compacto, máx. ~1500 caracteres).',
    'NÃO copie trechos longos nem texto bruto da página. NÃO invente informações.',
    '',
    `URL: ${url}`,
    `Objetivo / Pergunta: ${objective}`,
    '',
    'Formato obrigatório:',
    '**Título:** <título curto da página>',
    '**Resumo:** <2 a 3 frases objetivas>',
    '**Principais pontos:**',
    '- <até 5 bullets curtos e diretos>',
    '**Resposta ao objetivo:** <1 a 2 frases, apenas se aplicável>',
    '',
    '--- TEXTO EXTRAÍDO ---',
    extractedText.slice(0, MAX_EXTRACTED_CHARS)
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 700
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro na API Gemini (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const rawSummary = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('\n')
    .trim();

  if (!rawSummary) {
    throw new Error('Gemini retornou um resumo vazio.');
  }
  return rawSummary.length > MAX_SUMMARY_CHARS
    ? `${rawSummary.slice(0, MAX_SUMMARY_CHARS).trim()}...`
    : rawSummary;
}

async function processTask(workspaceRef, geminiApiKey, task) {
  const now = Date.now();
  const docId = task.id || `research_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const docRef = workspaceRef.collection(SUBCOLLECTION).doc(docId);

  if (!isValidHttpUrl(task.url)) {
    throw new Error(`URL inválida para pesquisa: ${task.url}`);
  }

  console.log(`[Pesquisa Web] Processando ${docId}: ${task.url}`);
  let extracted;
  if (isVideoUrl(task.url)) {
    try {
      extracted = await extractWithYtDlp(task.url);
      console.log(`[Pesquisa Web] Vídeo extraído via yt-dlp (${extracted.text.length} chars)`);
    } catch (err) {
      console.warn(`[Pesquisa Web] yt-dlp falhou (${err?.message || err}); usando Obscura/HTTP como fallback...`);
      extracted = await fetchPageText(task.url);
    }
  } else {
    extracted = await fetchPageText(task.url);
  }

  const { text, engine, videoMeta } = extracted;

  if (!text || text.length < 20) {
    throw new Error(`Conteúdo extraído muito curto ou vazio (${text.length} chars) para ${task.url}`);
  }

  const resumo = await summarizeWithGemini(geminiApiKey, task.url, task.prompt, text);
  const completedAt = Date.now();

  const record = {
    id: docId,
    url: task.url,
    prompt: String(task.prompt || '').trim(),
    status: 'concluido',
    engine,
    model: GEMINI_MODEL,
    rawChars: text.length,
    summaryChars: resumo.length,
    resumo,
    ...(videoMeta && Object.keys(videoMeta).length > 0 ? { videoMeta } : {}),
    completedAt,
    updatedAt: completedAt,
    createdAt: task.createdAt || now,
    clientId: engine === 'yt-dlp' ? 'github-actions-yt-dlp' : 'github-actions-obscura'
  };

  await docRef.set(record, { merge: true });
  console.log(`[Pesquisa Web] Concluído: ${docId} | Engine: ${engine} | Raw: ${text.length} -> Resumo: ${resumo.length} chars`);
  return record;
}

async function fetchHnTrends(topic) {
  const thirtyDaysAgoSec = Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000);
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(topic)}&tags=story&numericFilters=created_at_i>${thirtyDaysAgoSec}&hitsPerPage=10`;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      console.warn(`[Trends 30d] Hacker News retornou HTTP ${res.status}`);
      return [];
    }
    const json = await res.json();
    const hits = Array.isArray(json?.hits) ? json.hits : [];
    return hits.map((h) => ({
      fonte: 'Hacker News',
      titulo: String(h.title || '').trim(),
      url: String(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`),
      pontos: Number(h.points) || 0,
      comentarios: Number(h.num_comments) || 0,
      data: h.created_at ? String(h.created_at).slice(0, 10) : ''
    })).filter((i) => i.titulo);
  } catch (err) {
    console.warn(`[Trends 30d] Falha ao consultar Hacker News: ${err?.message || err}`);
    return [];
  }
}

async function fetchRedditTrends(topic) {
  const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(topic)}&sort=top&t=month&limit=10`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'dih-agents-trends/1.0 (GitHub Actions)',
        Accept: 'application/json'
      }
    });
    if (!res.ok) {
      console.warn(`[Trends 30d] Reddit retornou HTTP ${res.status} (pode haver rate-limit)`);
      return [];
    }
    const json = await res.json();
    const children = Array.isArray(json?.data?.children) ? json.data.children : [];
    return children.map((c) => {
      const d = c?.data || {};
      return {
        fonte: d.subreddit_name_prefixed || 'Reddit',
        titulo: String(d.title || '').trim(),
        url: d.permalink ? `https://www.reddit.com${d.permalink}` : String(d.url || ''),
        pontos: Number(d.score) || 0,
        comentarios: Number(d.num_comments) || 0,
        data: d.created_utc ? new Date(d.created_utc * 1000).toISOString().slice(0, 10) : ''
      };
    }).filter((i) => i.titulo);
  } catch (err) {
    console.warn(`[Trends 30d] Falha ao consultar Reddit: ${err?.message || err}`);
    return [];
  }
}

async function runTrendsResearch(workspaceRef, geminiApiKey, topic) {
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) throw new Error('Informe um tema para --trends <tema>.');

  console.log(`[Trends 30d] Buscando tendências dos últimos 30 dias para: "${cleanTopic}"`);
  const [hnItems, redditItems] = await Promise.all([
    fetchHnTrends(cleanTopic),
    fetchRedditTrends(cleanTopic)
  ]);

  const combined = [...hnItems, ...redditItems]
    .sort((a, b) => (b.pontos + b.comentarios * 2) - (a.pontos + a.comentarios * 2))
    .slice(0, 14);

  if (combined.length === 0) {
    throw new Error(`Nenhuma discussão encontrada nos últimos 30 dias (HN/Reddit) para "${cleanTopic}".`);
  }

  const contextLines = combined.map((i, idx) =>
    `${idx + 1}. [${i.fonte}] ${i.titulo} (${i.pontos} pts, ${i.comentarios} com., ${i.data}) — ${i.url}`
  ).join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
  const prompt = [
    'Você é o analista de tendências (últimos 30 dias) do Dih Agents PWA.',
    `Tema analisado: "${cleanTopic}"`,
    'Com base EXCLUSIVAMENTE nas discussões reais abaixo (Hacker News / Reddit), gere um resumo ENXUTO em português do Brasil (máx. ~1500 caracteres).',
    'Não invente notícias nem links fora da lista.',
    '',
    'Formato obrigatório:',
    `**Tendências (30 dias) — ${cleanTopic}**`,
    '**Panorama:** <2 frases objetivas>',
    '**Principais discussões:**',
    '- <até 5 bullets curtos e diretos>',
    '**Links mais relevantes:**',
    '- <até 5 links exatamente como listados>',
    '',
    '--- FONTES ---',
    contextLines
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 700
      }
    })
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Erro na API Gemini (${res.status}): ${errTxt.slice(0, 300)}`);
  }
  const data = await res.json();
  const rawSummary = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
  const resumo = rawSummary.length > MAX_SUMMARY_CHARS
    ? `${rawSummary.slice(0, MAX_SUMMARY_CHARS).trim()}...`
    : rawSummary;

  const now = Date.now();
  const docId = `trends_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id: docId,
    tipo: 'trends_30d',
    tema: cleanTopic,
    url: `trends://${encodeURIComponent(cleanTopic)}`,
    prompt: `Tendências dos últimos 30 dias sobre: ${cleanTopic}`,
    status: 'concluido',
    engine: 'trends-30d',
    model: GEMINI_MODEL,
    fontesCount: combined.length,
    fontes: combined.slice(0, 8),
    summaryChars: resumo.length,
    resumo,
    completedAt: now,
    updatedAt: now,
    createdAt: now,
    clientId: 'github-actions-trends'
  };

  await workspaceRef.collection(SUBCOLLECTION).doc(docId).set(record, { merge: true });
  console.log(`[Trends 30d] Concluído: ${docId} | Fontes: ${combined.length} | Resumo: ${resumo.length} chars`);
  return record;
}

function parseTrendsTopicArg(argv) {
  const idx = argv.indexOf('--trends');
  if (idx >= 0 && argv[idx + 1]) {
    return argv.slice(idx + 1).join(' ').trim();
  }
  return (process.env.TRENDS_TOPIC || '').trim();
}

async function main() {
  const geminiApiKey = getEnv('GEMINI_API_KEY', true);
  const { db, projectId } = initAdmin();
  const workspaceRef = db.collection(COLLECTION).doc(DEFAULT_SYNC_ID);

  const trendsTopic = parseTrendsTopicArg(process.argv.slice(2));
  const directUrl = (process.env.RESEARCH_URL || '').trim();
  const directPrompt = (process.env.RESEARCH_PROMPT || '').trim();

  console.log(`[Pesquisa Web] Projeto: ${projectId} | Workspace: ${DEFAULT_SYNC_ID} | Modelo: ${GEMINI_MODEL}`);

  if (trendsTopic) {
    await runTrendsResearch(workspaceRef, geminiApiKey, trendsTopic);
    return;
  }

  if (directUrl) {
    const taskId = `research_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await processTask(workspaceRef, geminiApiKey, {
      id: taskId,
      url: directUrl,
      prompt: directPrompt,
      createdAt: Date.now()
    });
    return;
  }

  // Otherwise process pending tasks from Firestore dih_sync/{syncId}/web_research
  const pendingSnap = await workspaceRef
    .collection(SUBCOLLECTION)
    .where('status', '==', 'pendente')
    .limit(MAX_PENDING_TASKS)
    .get();

  if (pendingSnap.empty) {
    console.log(`[Pesquisa Web] Nenhuma tarefa pendente em ${COLLECTION}/${DEFAULT_SYNC_ID}/${SUBCOLLECTION}.`);
    return;
  }

  console.log(`[Pesquisa Web] Encontradas ${pendingSnap.size} tarefa(s) pendente(s).`);

  let done = 0;
  for (const doc of pendingSnap.docs) {
    const data = doc.data() || {};
    try {
      await processTask(workspaceRef, geminiApiKey, {
        id: doc.id,
        url: data.url,
        prompt: data.prompt || directPrompt,
        createdAt: data.createdAt
      });
      done += 1;
    } catch (err) {
      console.error(`[Pesquisa Web] Erro na tarefa ${doc.id}:`, err?.message || err);
      await doc.ref.set(
        {
          status: 'erro',
          errorMessage: String(err?.message || err).slice(0, 400),
          updatedAt: Date.now()
        },
        { merge: true }
      ).catch(() => {});
    }
  }

  console.log(`[Pesquisa Web] Finalizado: ${done}/${pendingSnap.size} tarefa(s) concluída(s).`);
}

main().catch((err) => {
  console.error('[Pesquisa Web] Erro fatal:', err?.message || err);
  process.exit(1);
});
