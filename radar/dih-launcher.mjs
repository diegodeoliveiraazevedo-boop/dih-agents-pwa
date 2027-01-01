#!/usr/bin/env node
/**
 * dih-launcher.mjs · Launcher Unificado & Radar Local (Node.js puro, zero dependências)
 *
 * Responsabilidades:
 * 1. Detecta e inicia automaticamente serviços locais parados (com CORS liberado):
 *    - LM Studio (1234): lms server start --port 1234 --cors
 *    - Ollama (11434): ollama serve com OLLAMA_ORIGINS=*
 *    - ComfyUI (8188): detecta instalação Desktop e orienta abertura com --enable-cors-header
 *    - Kokoro-FastAPI (8880): verifica prontidão para TTS neural (pf_dora)
 *    - dih-bridge (47821): inicia node bridge/dih-bridge.mjs em segundo plano
 * 2. Descobre automaticamente todos os modelos disponíveis:
 *    - LM Studio: GET /v1/models
 *    - Ollama: GET /api/tags
 *    - ComfyUI: GET /object_info/CheckpointLoaderSimple (.safetensors)
 * 3. Sobe o painel Radar + API de descoberta em http://127.0.0.1:47830 (/api/status)
 *    com CORS estrito para o dih-agents-pwa (GitHub Pages e localhost/127.0.0.1).
 */

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '1.0.0';
const HOST = '127.0.0.1';
const DEFAULT_PORT = 47830;
const PWA_BASE_URL = 'https://diegodeoliveiraazevedo-boop.github.io/dih-agents-pwa/';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const RADAR_HTML_PATH = path.join(SCRIPT_DIR, 'index.html');
const BRIDGE_SCRIPT_PATH = path.join(REPO_ROOT, 'bridge', 'dih-bridge.mjs');

const IS_WIN = process.platform === 'win32';

/* ==========================================================================
   CLI Args
   ========================================================================== */

function parseArgs(argv) {
  let port = DEFAULT_PORT;
  let openBrowser = false;
  let skipStart = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const p = Number(argv[++i]);
      if (Number.isInteger(p) && p >= 1024 && p <= 65535) port = p;
    } else if (arg === '--open') {
      openBrowser = true;
    } else if (arg === '--no-open') {
      openBrowser = false;
    } else if (arg === '--no-start') {
      skipStart = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node radar/dih-launcher.mjs [--port 47830] [--open] [--no-start]\n' +
        'Inicia servicos locais de IA parados, detecta modelos e serve o Radar em 127.0.0.1:47830.'
      );
      process.exit(0);
    }
  }
  return { port, openBrowser, skipStart };
}

const cli = parseArgs(process.argv.slice(2));
let spawnedBridgeToken = '';

/* ==========================================================================
   Helpers de Rede, Processo e Segurança
   ========================================================================== */

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'https://diegodeoliveiraazevedo-boop.github.io') return true;
  if (/^http:\/\/localhost(?::\d{1,5})?$/i.test(origin)) return true;
  if (/^http:\/\/127\.0\.0\.1(?::\d{1,5})?$/i.test(origin)) return true;
  return false;
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '600');
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(payload));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkPortOpen(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, HOST);
  });
}

async function fetchJsonSafe(url, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const text = await res.text();
    try {
      return { ok: true, status: res.status, data: JSON.parse(text) };
    } catch (_) {
      return { ok: true, status: res.status, data: text };
    }
  } catch (_) {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function findCommand(cmd) {
  return new Promise((resolve) => {
    const finder = IS_WIN ? 'where' : 'which';
    execFile(finder, [cmd], { timeout: 3000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) {
        resolve('');
        return;
      }
      const first = String(stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
      resolve(first);
    });
  });
}

function spawnDetached(bin, args, extraEnv) {
  try {
    const child = spawn(bin, args, {
      cwd: REPO_ROOT,
      env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
    return true;
  } catch (_) {
    return false;
  }
}

function findLmStudioCli() {
  if (IS_WIN) {
    const candidates = [
      path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe'),
      path.join(os.homedir(), '.cache', 'lm-studio', 'bin', 'lms.exe')
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  return '';
}

function findComfyDesktopExe() {
  if (!IS_WIN) return '';
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    path.join(localApp, 'Programs', '@comfyorgcomfyui-electron', 'ComfyUI.exe'),
    path.join(localApp, 'Programs', 'ComfyUI', 'ComfyUI.exe'),
    path.join(os.homedir(), 'Desktop', 'ComfyUI.lnk')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

/* ==========================================================================
   1. Auto-Start de Serviços Locais Parados
   ========================================================================== */

async function ensureServicesStarted() {
  const actions = [];

  // 1) LM Studio (1234) — não força abertura na 1234 se a 1235 (Bionic / LM Studio REST) já estiver respondendo
  const [port1234Open, port1235Open] = await Promise.all([
    checkPortOpen(1234),
    checkPortOpen(1235)
  ]);

  if (!port1234Open && !port1235Open) {
    const lmsBin = (await findCommand('lms')) || findLmStudioCli();
    if (lmsBin) {
      const ok = spawnDetached(lmsBin, ['server', 'start', '--port', '1234', '--cors']);
      actions.push({ service: 'lmstudio', attempted: true, started: ok, note: ok ? 'Iniciado com --cors' : 'Falha ao iniciar lms' });
    } else {
      actions.push({ service: 'lmstudio', attempted: false, started: false, note: 'CLI lms não encontrada' });
    }
  } else if (port1235Open && !port1234Open) {
    actions.push({ service: 'bionic', attempted: false, started: false, note: 'Porta 1235 (Bionic) já ativa — LM Studio 1234 não forçado' });
  }

  // 2) Ollama (11434)
  if (!(await checkPortOpen(11434))) {
    const ollamaBin = await findCommand('ollama');
    if (ollamaBin) {
      const ok = spawnDetached(ollamaBin, ['serve'], { OLLAMA_ORIGINS: '*' });
      actions.push({ service: 'ollama', attempted: true, started: ok, note: ok ? 'Iniciado com OLLAMA_ORIGINS=*' : 'Falha ao iniciar ollama' });
    } else {
      actions.push({ service: 'ollama', attempted: false, started: false, note: 'Ollama não encontrado no PATH' });
    }
  }

  // 3) ComfyUI (8188) — apenas detecta e orienta abrir Comfy Desktop com --enable-cors-header
  if (!(await checkPortOpen(8188))) {
    const comfyPath = findComfyDesktopExe();
    actions.push({
      service: 'comfyui',
      attempted: false,
      started: false,
      note: comfyPath
        ? 'ComfyUI Desktop detectado em "' + path.basename(comfyPath) + '". Abra o Comfy Desktop (com --enable-cors-header).'
        : 'ComfyUI offline (porta 8188). Abra o Comfy Desktop com --enable-cors-header se quiser gerar imagens/vídeos.'
    });
  }

  // 4) dih-bridge (47821)
  if (!(await checkPortOpen(47821)) && fs.existsSync(BRIDGE_SCRIPT_PATH)) {
    spawnedBridgeToken = crypto.randomBytes(24).toString('hex');
    const ok = spawnDetached(process.execPath, [
      BRIDGE_SCRIPT_PATH,
      '--port', '47821',
      '--root', REPO_ROOT,
      '--token', spawnedBridgeToken
    ]);
    actions.push({
      service: 'bridge',
      attempted: true,
      started: ok,
      note: ok ? 'dih-bridge iniciado em segundo plano (127.0.0.1:47821)' : 'Falha ao iniciar dih-bridge'
    });
  }

  if (actions.some((a) => a.started)) {
    await sleep(1800);
  }
  return actions;
}

/* ==========================================================================
   2. Detecção de Serviços & Todos os Modelos Locais
   ========================================================================== */

function extractOpenAiModelIds(res) {
  if (!res || !res.ok || !res.data) return [];
  const list = Array.isArray(res.data.data)
    ? res.data.data
    : (Array.isArray(res.data.models) ? res.data.models : []);
  return list
    .map((m) => String((m && (m.id || m.name)) || '').trim())
    .filter(Boolean);
}

async function probeEcosystem() {
  const [lmRes, bionicRes, ollamaRes, comfyStats, comfyCkpts, kokoroVoices, kokoroHealth, bridgeOpen] = await Promise.all([
    fetchJsonSafe('http://127.0.0.1:1234/v1/models', 2200),
    fetchJsonSafe('http://127.0.0.1:1235/v1/models', 2200),
    fetchJsonSafe('http://127.0.0.1:11434/api/tags', 2200),
    fetchJsonSafe('http://127.0.0.1:8188/system_stats', 2200),
    fetchJsonSafe('http://127.0.0.1:8188/object_info/CheckpointLoaderSimple', 2500),
    fetchJsonSafe('http://127.0.0.1:8880/v1/audio/voices', 2200),
    fetchJsonSafe('http://127.0.0.1:8880/health', 2200),
    checkPortOpen(47821, 1000)
  ]);

  const lmModels = extractOpenAiModelIds(lmRes);
  const bionicModels = extractOpenAiModelIds(bionicRes);

  const ollamaModels = ollamaRes.ok && ollamaRes.data && Array.isArray(ollamaRes.data.models)
    ? ollamaRes.data.models.map((m) => String(m && m.name || '').trim()).filter(Boolean)
    : [];

  let comfyCheckpoints = [];
  try {
    const rawList =
      comfyCkpts.ok &&
      comfyCkpts.data &&
      comfyCkpts.data.CheckpointLoaderSimple &&
      comfyCkpts.data.CheckpointLoaderSimple.input &&
      comfyCkpts.data.CheckpointLoaderSimple.input.required &&
      comfyCkpts.data.CheckpointLoaderSimple.input.required.ckpt_name;
    if (Array.isArray(rawList) && Array.isArray(rawList[0])) {
      comfyCheckpoints = rawList[0].map((s) => String(s || '').trim()).filter(Boolean);
    }
  } catch (_) {
    comfyCheckpoints = [];
  }

  const kokoroOnline = Boolean(kokoroVoices.ok || kokoroHealth.ok);
  const comfyOnline = Boolean(comfyStats.ok || comfyCheckpoints.length > 0);
  const comfyDesktopExe = !comfyOnline ? findComfyDesktopExe() : '';

  const services = {
    bionic: {
      name: 'Bionic / LM Studio REST',
      online: Boolean(bionicRes.ok),
      port: 1235,
      url: 'http://127.0.0.1:1235/v1',
      modelCount: bionicModels.length
    },
    lmstudio: {
      name: 'LM Studio',
      online: Boolean(lmRes.ok),
      port: 1234,
      url: 'http://127.0.0.1:1234/v1',
      modelCount: lmModels.length
    },
    ollama: {
      name: 'Ollama',
      online: Boolean(ollamaRes.ok),
      port: 11434,
      url: 'http://127.0.0.1:11434',
      modelCount: ollamaModels.length
    },
    comfyui: {
      name: 'ComfyUI',
      online: comfyOnline,
      port: 8188,
      url: 'http://127.0.0.1:8188',
      checkpointCount: comfyCheckpoints.length,
      hint: comfyOnline
        ? 'Pronto para imagem/vídeo local'
        : (comfyDesktopExe
            ? 'Instalado — abra o ComfyUI Desktop (com --enable-cors-header)'
            : 'Offline — abra o ComfyUI Desktop com --enable-cors-header')
    },
    kokoro: {
      name: 'Kokoro-FastAPI (TTS)',
      online: kokoroOnline,
      port: 8880,
      url: 'http://127.0.0.1:8880/v1/audio/speech',
      defaultVoice: 'pf_dora'
    },
    bridge: {
      name: 'dih-bridge',
      online: Boolean(bridgeOpen),
      port: 47821,
      url: 'http://127.0.0.1:47821',
      managedByLauncher: Boolean(spawnedBridgeToken)
    }
  };

  // Seleciona a primeira porta LLM online (priorizando quem tem modelos carregados: 1235 -> 1234 -> 11434)
  const llmCandidates = [
    { online: services.bionic.online, provider: 'openai', url: services.bionic.url, models: bionicModels },
    { online: services.lmstudio.online, provider: 'openai', url: services.lmstudio.url, models: lmModels },
    { online: services.ollama.online, provider: 'ollama', url: services.ollama.url, models: ollamaModels }
  ];

  const chosenLlm =
    llmCandidates.find((c) => c.online && c.models.length > 0) ||
    llmCandidates.find((c) => c.online) ||
    null;

  const llmUrl = chosenLlm ? chosenLlm.url : '';
  const provider = chosenLlm ? chosenLlm.provider : 'ollama';
  const baseUrl = llmUrl || 'http://localhost:11434';
  const model = chosenLlm && chosenLlm.models.length > 0 ? chosenLlm.models[0] : '';

  return {
    ok: true,
    version: VERSION,
    checkedAt: new Date().toISOString(),
    radarUrl: 'http://' + HOST + ':' + cli.port,
    pwaUrl: PWA_BASE_URL + '?radar=' + encodeURIComponent('http://' + HOST + ':' + cli.port),
    llmUrl,
    services,
    models: {
      bionic: bionicModels,
      lmstudio: lmModels,
      ollama: ollamaModels,
      comfyuiCheckpoints: comfyCheckpoints
    },
    recommended: {
      provider,
      llmUrl,
      baseUrl,
      model,
      localTtsEnabled: services.kokoro.online,
      localTtsUrl: services.kokoro.url,
      localTtsVoice: 'pf_dora',
      localImageEnabled: services.comfyui.online,
      localImageEngine: 'comfyui',
      localImageUrl: services.comfyui.url,
      localVideoEnabled: services.comfyui.online,
      localVideoUrl: services.comfyui.url,
      bridgeEnabled: services.bridge.online,
      bridgeUrl: services.bridge.url
    }
  };
}

function printTerminalSummary(status, bootActions) {
  console.log('');
  console.log('==================================================================');
  console.log('  dih-launcher v' + VERSION + ' · Ecossistema de IA Local');
  console.log('==================================================================');
  console.log('  Radar UI:  ' + status.radarUrl);
  console.log('  PWA URL:   ' + status.pwaUrl);
  if (status.llmUrl) {
    console.log('  LLM Ativo: ' + status.llmUrl + (status.recommended.model ? ' (' + status.recommended.model + ')' : ''));
  }
  console.log('------------------------------------------------------------------');
  const rows = [
    ['Bionic / REST (1235)', status.services.bionic.online ? 'ONLINE (' + status.models.bionic.length + ' modelo(s))' : 'OFFLINE'],
    ['LM Studio (1234)', status.services.lmstudio.online ? 'ONLINE (' + status.models.lmstudio.length + ' modelo(s))' : 'OFFLINE'],
    ['Ollama (11434)', status.services.ollama.online ? 'ONLINE (' + status.models.ollama.length + ' modelo(s))' : 'OFFLINE'],
    ['ComfyUI (8188)', status.services.comfyui.online ? 'ONLINE (' + status.models.comfyuiCheckpoints.length + ' checkpoint(s))' : 'OFFLINE · ' + status.services.comfyui.hint],
    ['Kokoro TTS (8880)', status.services.kokoro.online ? 'ONLINE (voz padrão: pf_dora)' : 'OFFLINE'],
    ['dih-bridge (47821)', status.services.bridge.online ? 'ONLINE' : 'OFFLINE']
  ];
  for (const [label, stateStr] of rows) {
    console.log('  ' + label.padEnd(20) + ' ' + stateStr);
  }

  if (spawnedBridgeToken) {
    console.log('------------------------------------------------------------------');
    console.log('  Bridge Token (copie para Config > Ponte & Sync se quiser usar):');
    console.log('  ' + spawnedBridgeToken);
  }

  if (status.models.bionic.length > 0) {
    console.log('------------------------------------------------------------------');
    console.log('  Modelos Bionic:    ' + status.models.bionic.join(', '));
  }
  if (status.models.lmstudio.length > 0) {
    console.log('------------------------------------------------------------------');
    console.log('  Modelos LM Studio: ' + status.models.lmstudio.join(', '));
  }
  if (status.models.ollama.length > 0) {
    console.log('------------------------------------------------------------------');
    console.log('  Modelos Ollama:    ' + status.models.ollama.join(', '));
  }
  if (status.models.comfyuiCheckpoints.length > 0) {
    console.log('------------------------------------------------------------------');
    console.log('  Checkpoints Comfy: ' + status.models.comfyuiCheckpoints.join(', '));
  }
  if (Array.isArray(bootActions) && bootActions.length > 0) {
    const notes = bootActions.filter((a) => a.started).map((a) => a.service + ': ' + a.note);
    if (notes.length > 0) {
      console.log('------------------------------------------------------------------');
      console.log('  Auto-start: ' + notes.join(' | '));
    }
  }
  console.log('==================================================================');
  console.log('  Pressione Ctrl+C para encerrar o painel Radar.');
  console.log('');
}

function openUrlInBrowser(url) {
  try {
    if (IS_WIN) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (_) {
    // Ignora se ambiente headless não possuir navegador
  }
}

/* ==========================================================================
   3. Servidor HTTP Local (127.0.0.1:47830)
   ========================================================================== */

let cachedStatus = null;

function buildScanReport(status) {
  const s = status.services;
  const entries = [
    {
      name: 'Bionic / LM Studio REST',
      category: 'LLM Local',
      status: s.bionic.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.bionic.url,
      models: status.models.bionic || [],
      command: 'http://127.0.0.1:1235/v1',
      hint: s.bionic.online ? status.models.bionic.length + ' modelo(s) disponível(is)' : 'Porta 1235 parada'
    },
    {
      name: 'LM Studio',
      category: 'LLM Local',
      status: s.lmstudio.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.lmstudio.url,
      models: status.models.lmstudio || [],
      command: 'lms server start --port 1234 --cors',
      hint: s.lmstudio.online ? status.models.lmstudio.length + ' modelo(s) disponível(is)' : 'Porta 1234 parada'
    },
    {
      name: 'Ollama',
      category: 'LLM Local',
      status: s.ollama.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.ollama.url,
      models: status.models.ollama || [],
      command: 'OLLAMA_ORIGINS=* ollama serve',
      hint: s.ollama.online ? status.models.ollama.length + ' modelo(s) instalado(s)' : 'Porta 11434 parada'
    },
    {
      name: 'ComfyUI',
      category: 'Imagem & Vídeo',
      status: s.comfyui.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.comfyui.url,
      models: status.models.comfyuiCheckpoints || [],
      command: 'ComfyUI --enable-cors-header',
      hint: s.comfyui.hint
    },
    {
      name: 'Kokoro-FastAPI (TTS)',
      category: 'Voz Neural (TTS)',
      status: s.kokoro.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.kokoro.url,
      models: s.kokoro.online ? ['pf_dora'] : [],
      command: 'Voz padrão: pf_dora',
      hint: s.kokoro.online ? 'Pronto para TTS neural (pf_dora)' : 'Porta 8880 parada'
    },
    {
      name: 'dih-bridge',
      category: 'Ponte Local & Sync',
      status: s.bridge.online ? 'Ativo' : 'Instalado e parado',
      pwaUrl: s.bridge.url,
      models: [],
      command: 'node bridge/dih-bridge.mjs',
      hint: s.bridge.online ? 'Ativa em 127.0.0.1:47821' : 'Porta 47821 parada'
    }
  ];

  return {
    ok: true,
    scannedAt: status.checkedAt,
    hostname: os.hostname(),
    summary: {
      active: entries.filter((e) => e.status === 'Ativo').length,
      stopped: entries.filter((e) => e.status === 'Instalado e parado').length,
      missing: entries.filter((e) => e.status === 'Não encontrado').length
    },
    services: entries
  };
}

const server = http.createServer(async (req, res) => {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
    sendJson(res, 403, { ok: false, error: 'Origem CORS não autorizada.' });
    return;
  }

  const url = new URL(req.url || '/', 'http://' + HOST + ':' + cli.port);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const html = fs.readFileSync(RADAR_HTML_PATH, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/status') {
      cachedStatus = await probeEcosystem();
      sendJson(res, 200, cachedStatus);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/scan') {
      cachedStatus = await probeEcosystem();
      sendJson(res, 200, buildScanReport(cachedStatus));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/refresh') {
      cachedStatus = await probeEcosystem();
      sendJson(res, 200, cachedStatus);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/start') {
      const actions = await ensureServicesStarted();
      cachedStatus = await probeEcosystem();
      sendJson(res, 200, { ...cachedStatus, actions });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint não encontrado.' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err && err.message ? err.message : 'Erro interno no Radar.' });
  }
});

async function bootstrap() {
  const bootActions = cli.skipStart ? [] : await ensureServicesStarted();
  cachedStatus = await probeEcosystem();

  server.listen(cli.port, HOST, () => {
    printTerminalSummary(cachedStatus, bootActions);
    if (cli.openBrowser) {
      openUrlInBrowser(cachedStatus.radarUrl);
      setTimeout(() => openUrlInBrowser(cachedStatus.pwaUrl), 900);
    }
  });
}

bootstrap();
