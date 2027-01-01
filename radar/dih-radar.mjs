#!/usr/bin/env node
/**
 * dih-radar — Utilitário pessoal 100% local para Windows (dih-agents-pwa v1.9.0)
 * Descobre IAs locais ativas ou instaladas e paradas no PC, gerando URL exata,
 * aba do modal de Configurações v1.9.0, flags CORS e comando de inicialização.
 *
 * Uso:
 *   node radar/dih-radar.mjs             -> Inicia servidor local em http://127.0.0.1:47830
 *   node radar/dih-radar.mjs --scan-only -> Executa varredura única no terminal e encerra
 */

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const HOST = '127.0.0.1';
const PORT = 47830;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEX_HTML_PATH = path.join(__dirname, 'index.html');

const STATUS = Object.freeze({
  ACTIVE: 'Ativo',
  STOPPED: 'Instalado e parado',
  NOT_FOUND: 'Não encontrado',
});

const TABS = Object.freeze({
  AI_GENERAL: 'IA & Geral',
  VOICE: 'Voz (STT/TTS)',
  LOCAL_MEDIA: 'Mídia Local',
  BRIDGE_SYNC: 'Ponte & Sync',
});

/**
 * Catálogo de serviços locais de IA suportados pelo dih-agents-pwa v1.9.0.
 */
const SERVICE_CATALOG = [
  {
    id: 'lm-studio',
    name: 'LM Studio',
    category: 'LLM Local',
    port: 1234,
    url: 'http://127.0.0.1:1234/v1',
    tab: TABS.AI_GENERAL,
    probePaths: ['/v1/models'],
    corsNote: 'Ative "Enable CORS" em Developer > Server Settings ou inicie via CLI com --cors.',
    startCommand: 'lms server start --port 1234 --cors',
    whereBins: ['lms'],
    exactPaths: [
      ['LOCALAPPDATA', 'Programs', 'LM Studio', 'LM Studio.exe'],
      ['LOCALAPPDATA', 'LM-Studio', 'LM Studio.exe'],
      ['USERPROFILE', '.lmstudio', 'bin', 'lms.exe'],
      ['PROGRAMFILES', 'LM Studio', 'LM Studio.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^lm[-_ ]?studio/i },
      { root: 'LOCALAPPDATA_PROGRAMS', match: /^lm[-_ ]?studio/i },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    category: 'LLM Local',
    port: 11434,
    url: 'http://127.0.0.1:11434',
    tab: TABS.AI_GENERAL,
    probePaths: ['/api/tags', '/api/version'],
    corsNote: 'Defina OLLAMA_ORIGINS=* nas variáveis de ambiente do Windows ou antes de rodar.',
    startCommand: 'cmd /c "set OLLAMA_ORIGINS=* && ollama serve"',
    whereBins: ['ollama'],
    exactPaths: [
      ['LOCALAPPDATA', 'Programs', 'Ollama', 'ollama.exe'],
      ['LOCALAPPDATA', 'Programs', 'Ollama', 'ollama app.exe'],
      ['PROGRAMFILES', 'Ollama', 'ollama.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^ollama/i },
    ],
  },
  {
    id: 'jan',
    name: 'Jan',
    category: 'LLM Local',
    port: 1337,
    url: 'http://127.0.0.1:1337/v1',
    tab: TABS.AI_GENERAL,
    probePaths: ['/v1/models'],
    corsNote: 'No Jan, acesse Local API Server > ative "Cross-Origin-Resource-Sharing (CORS)".',
    startCommand: 'start "" "%LOCALAPPDATA%\\Programs\\jan\\Jan.exe"',
    whereBins: ['jan'],
    exactPaths: [
      ['LOCALAPPDATA', 'Programs', 'jan', 'Jan.exe'],
      ['LOCALAPPDATA', 'Jan', 'Jan.exe'],
      ['PROGRAMFILES', 'Jan', 'Jan.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^jan[-_. ]/i },
      { root: 'LOCALAPPDATA_PROGRAMS', match: /^jan$/i },
    ],
  },
  {
    id: 'koboldcpp',
    name: 'KoboldCpp',
    category: 'LLM Local',
    port: 5001,
    url: 'http://127.0.0.1:5001/v1',
    tab: TABS.AI_GENERAL,
    probePaths: ['/api/v1/model', '/v1/models'],
    corsNote: 'KoboldCpp já envia cabeçalhos CORS liberados por padrão na API local.',
    startCommand: 'koboldcpp.exe --host 127.0.0.1 --port 5001',
    whereBins: ['koboldcpp', 'koboldcpp.exe'],
    exactPaths: [
      ['LOCALAPPDATA', 'KoboldCpp', 'koboldcpp.exe'],
      ['PROGRAMFILES', 'KoboldCpp', 'koboldcpp.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^koboldcpp/i },
      { root: 'LOCALAPPDATA_PROGRAMS', match: /^koboldcpp/i },
    ],
  },
  {
    id: 'llama-cpp',
    name: 'llama.cpp (llama-server)',
    category: 'LLM Local',
    port: 8080,
    url: 'http://127.0.0.1:8080/v1',
    tab: TABS.AI_GENERAL,
    probePaths: ['/health', '/v1/models'],
    corsNote: 'Inicie o llama-server com --cors-allow-origin "*" (ou seu domínio PWA).',
    startCommand: 'llama-server.exe -m modelo.gguf --host 127.0.0.1 --port 8080 --cors-allow-origin "*"',
    whereBins: ['llama-server', 'llama-server.exe'],
    exactPaths: [
      ['LOCALAPPDATA', 'llama.cpp', 'llama-server.exe'],
      ['PROGRAMFILES', 'llama.cpp', 'llama-server.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^llama[-_. ]?(cpp|b\d|server)/i },
    ],
  },
  {
    id: 'a1111-forge',
    name: 'Stable Diffusion WebUI (A1111 / Forge)',
    category: 'Imagem Local',
    port: 7860,
    url: 'http://127.0.0.1:7860',
    tab: TABS.LOCAL_MEDIA,
    probePaths: ['/sdapi/v1/sd-models', '/internal/ping'],
    corsNote: 'Adicione --api --cors-allow-origins=* em COMMANDLINE_ARGS no webui-user.bat.',
    startCommand: 'webui-user.bat --api --cors-allow-origins=*',
    whereBins: [],
    exactPaths: [
      ['USERPROFILE', 'stable-diffusion-webui', 'webui-user.bat'],
      ['USERPROFILE', 'stable-diffusion-webui-forge', 'webui-user.bat'],
      ['LOCALAPPDATA', 'Programs', 'StabilityMatrix', 'StabilityMatrix.exe'],
      ['PROGRAMFILES', 'StabilityMatrix', 'StabilityMatrix.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^(webui_forge|stable-diffusion-webui|sd\.webui)/i },
      { root: 'LOCALAPPDATA_PROGRAMS', match: /stabilitymatrix/i },
    ],
  },
  {
    id: 'comfyui',
    name: 'ComfyUI',
    category: 'Imagem / Vídeo Local',
    port: 8188,
    url: 'http://127.0.0.1:8188',
    tab: TABS.LOCAL_MEDIA,
    probePaths: ['/system_stats', '/object_info'],
    corsNote: 'Use a flag --enable-cors-header "*" ao iniciar o ComfyUI.',
    startCommand: 'python main.py --listen 127.0.0.1 --port 8188 --enable-cors-header "*"',
    whereBins: ['comfy'],
    exactPaths: [
      ['LOCALAPPDATA', 'Programs', '@comfyorgcomfyui-electron', 'ComfyUI.exe'],
      ['LOCALAPPDATA', 'Programs', 'ComfyUI', 'ComfyUI.exe'],
      ['USERPROFILE', 'ComfyUI', 'main.py'],
      ['PROGRAMFILES', 'ComfyUI', 'ComfyUI.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^comfyui/i },
      { root: 'LOCALAPPDATA_PROGRAMS', match: /comfyui/i },
    ],
  },
  {
    id: 'fooocus',
    name: 'Fooocus',
    category: 'Imagem Local',
    port: 7865,
    url: 'http://127.0.0.1:7865',
    tab: TABS.LOCAL_MEDIA,
    probePaths: ['/info', '/'],
    corsNote: 'Inicie com --listen 127.0.0.1 --port 7865 (para CORS amplo, use Fooocus-API ou dih-bridge).',
    startCommand: 'run.bat --listen 127.0.0.1 --port 7865',
    whereBins: [],
    exactPaths: [
      ['USERPROFILE', 'Fooocus', 'run.bat'],
      ['LOCALAPPDATA', 'Fooocus', 'run.bat'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^fooocus/i },
    ],
  },
  {
    id: 'tts-piper-5002',
    name: 'Piper / Coqui TTS (5002)',
    category: 'TTS Neural',
    port: 5002,
    url: 'http://127.0.0.1:5002',
    tab: TABS.VOICE,
    probePaths: ['/api/tts', '/'],
    corsNote: 'Garanta cabeçalho Access-Control-Allow-Origin: * ou passe pelo dih-bridge.',
    startCommand: 'python -m piper.http_server --host 127.0.0.1 --port 5002 -m pt_BR-faber-medium.onnx',
    whereBins: ['piper', 'tts-server'],
    exactPaths: [
      ['LOCALAPPDATA', 'piper', 'piper.exe'],
      ['PROGRAMFILES', 'piper', 'piper.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^(piper|coqui[-_ ]?tts)/i },
    ],
  },
  {
    id: 'tts-neural-5050',
    name: 'TTS Neural / OpenedAI-Speech (5050)',
    category: 'TTS Neural',
    port: 5050,
    url: 'http://127.0.0.1:5050/v1/audio/speech',
    tab: TABS.VOICE,
    probePaths: ['/v1/models', '/'],
    corsNote: 'Habilite CORS no servidor TTS (Access-Control-Allow-Origin: *).',
    startCommand: 'python speech.py --host 127.0.0.1 --port 5050',
    whereBins: [],
    exactPaths: [
      ['USERPROFILE', 'openedai-speech', 'speech.py'],
      ['LOCALAPPDATA', 'openedai-speech', 'speech.py'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^(openedai[-_ ]?speech|alltalk|xtts)/i },
    ],
  },
  {
    id: 'tts-kokoro-8880',
    name: 'Kokoro-FastAPI (TTS 8880)',
    category: 'TTS Neural',
    port: 8880,
    url: 'http://127.0.0.1:8880/v1/audio/speech',
    tab: TABS.VOICE,
    probePaths: ['/v1/audio/voices', '/health'],
    corsNote: 'Defina CORS_ORIGINS=* ao iniciar o Kokoro-FastAPI.',
    startCommand: 'cmd /c "set CORS_ORIGINS=* && uvicorn api.src.main:app --host 127.0.0.1 --port 8880"',
    whereBins: [],
    exactPaths: [
      ['USERPROFILE', 'Kokoro-FastAPI', 'start-cpu.ps1'],
      ['USERPROFILE', 'Kokoro-FastAPI', 'start-gpu.ps1'],
      ['LOCALAPPDATA', 'Kokoro-FastAPI', 'start-cpu.ps1'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^kokoro/i },
    ],
  },
  {
    id: 'stt-whisper-8000',
    name: 'Whisper / Faster-Whisper (8000)',
    category: 'STT Local',
    port: 8000,
    url: 'http://127.0.0.1:8000/v1/audio/transcriptions',
    tab: TABS.VOICE,
    probePaths: ['/health', '/v1/models'],
    corsNote: 'Defina ALLOW_ORIGINS=["*"] (Speaches/Faster-Whisper-Server) para permitir o PWA.',
    startCommand: 'cmd /c "set ALLOW_ORIGINS=[\"*\"] && uvicorn speaches.main:create_app --factory --host 127.0.0.1 --port 8000"',
    whereBins: ['whisper', 'faster-whisper', 'speaches'],
    exactPaths: [
      ['LOCALAPPDATA', 'whisper', 'whisper.exe'],
      ['PROGRAMFILES', 'whisper', 'whisper.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^(faster[-_ ]?whisper|speaches|whisper[-_ ]?webui)/i },
    ],
  },
  {
    id: 'stt-whisper-8001',
    name: 'whisper.cpp Server (8001)',
    category: 'STT Local',
    port: 8001,
    url: 'http://127.0.0.1:8001/inference',
    tab: TABS.VOICE,
    probePaths: ['/health', '/'],
    corsNote: 'Inicie o whisper-server com acesso local em 127.0.0.1:8001 (use dih-bridge se precisar de CORS).',
    startCommand: 'whisper-server.exe -m ggml-base.bin --host 127.0.0.1 --port 8001',
    whereBins: ['whisper-server', 'whisper-server.exe'],
    exactPaths: [
      ['LOCALAPPDATA', 'whisper.cpp', 'whisper-server.exe'],
      ['PROGRAMFILES', 'whisper.cpp', 'whisper-server.exe'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^whisper(\.cpp|[-_ ]?bin)/i },
    ],
  },
  {
    id: 'stt-whisper-9000',
    name: 'Whisper ASR Webservice (9000)',
    category: 'STT Local',
    port: 9000,
    url: 'http://127.0.0.1:9000/asr',
    tab: TABS.VOICE,
    probePaths: ['/docs', '/'],
    corsNote: 'Habilite CORS no proxy ou use dih-bridge para conectar do navegador.',
    startCommand: 'whisper-asr-webservice --host 127.0.0.1 --port 9000',
    whereBins: ['whisper-asr-webservice'],
    exactPaths: [],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^whisper[-_ ]?asr/i },
    ],
  },
  {
    id: 'dih-bridge',
    name: 'dih-bridge.mjs (Ponte Local)',
    category: 'Ponte & Sync',
    port: 47821,
    url: 'http://127.0.0.1:47821',
    tab: TABS.BRIDGE_SYNC,
    probePaths: ['/health', '/status', '/'],
    corsNote: 'CORS já vem configurado nativamente no dih-bridge.mjs para o dih-agents-pwa.',
    startCommand: 'node dih-bridge.mjs',
    whereBins: ['dih-bridge'],
    exactPaths: [
      ['REPO_ROOT', 'dih-bridge.mjs'],
      ['REPO_ROOT', 'bridge', 'dih-bridge.mjs'],
      ['DOWNLOADS', 'dih-bridge.mjs'],
      ['LOCALAPPDATA', 'dih-agents', 'dih-bridge.mjs'],
    ],
    dirPatterns: [
      { root: 'DOWNLOADS', match: /^dih[-_ ]?bridge/i },
    ],
  },
];

function getEnvRoots() {
  const userProfile = process.env.USERPROFILE || os.homedir() || '';
  const localAppData = process.env.LOCALAPPDATA || (userProfile ? path.join(userProfile, 'AppData', 'Local') : '');
  const programFiles = process.env.PROGRAMFILES || process.env.ProgramFiles || '';
  const downloads = userProfile ? path.join(userProfile, 'Downloads') : '';
  const localAppDataPrograms = localAppData ? path.join(localAppData, 'Programs') : '';
  const repoRoot = path.resolve(__dirname, '..');

  return {
    USERPROFILE: userProfile,
    LOCALAPPDATA: localAppData,
    LOCALAPPDATA_PROGRAMS: localAppDataPrograms,
    PROGRAMFILES: programFiles,
    DOWNLOADS: downloads,
    REPO_ROOT: repoRoot,
  };
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function safeReaddir(dirPath) {
  if (!dirPath) return [];
  try {
    return await fs.readdir(dirPath);
  } catch {
    return [];
  }
}

async function checkWhere(binName) {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execFileAsync('where.exe', [binName], {
      timeout: 1500,
      windowsHide: true,
    });
    const firstLine = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    return firstLine || null;
  } catch {
    return null;
  }
}

function checkTcpPort(port, timeoutMs = 450) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: HOST, port });
    let settled = false;

    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function probeHttpEndpoint(port, probePath, timeoutMs = 700) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: HOST,
        port,
        path: probePath,
        method: 'GET',
        headers: {
          Origin: 'http://127.0.0.1:47830',
          Accept: 'application/json, text/plain, */*',
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve({
          ok: true,
          statusCode: res.statusCode || 0,
          corsHeader: res.headers['access-control-allow-origin'] || null,
        });
      }
    );

    req.once('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, corsHeader: null });
    });
    req.once('error', () => {
      resolve({ ok: false, statusCode: 0, corsHeader: null });
    });
    req.end();
  });
}

async function detectInstallation(service, roots, dirCache) {
  for (const bin of service.whereBins || []) {
    const found = await checkWhere(bin);
    if (found) {
      return { installed: true, detectedAt: `PATH (${found})` };
    }
  }

  for (const segments of service.exactPaths || []) {
    const [rootKey, ...rest] = segments;
    const base = roots[rootKey];
    if (!base) continue;
    const fullPath = path.join(base, ...rest);
    if (await pathExists(fullPath)) {
      return { installed: true, detectedAt: fullPath };
    }
  }

  for (const pattern of service.dirPatterns || []) {
    const base = roots[pattern.root];
    if (!base) continue;
    const entries = dirCache.get(pattern.root) || [];
    const hit = entries.find((entry) => pattern.match.test(entry));
    if (hit) {
      return { installed: true, detectedAt: path.join(base, hit) };
    }
  }

  return { installed: false, detectedAt: null };
}

async function scanService(service, roots, dirCache) {
  const [portOpen, installInfo] = await Promise.all([
    checkTcpPort(service.port),
    detectInstallation(service, roots, dirCache),
  ]);

  let httpStatus = null;
  let corsHeader = null;

  if (portOpen) {
    for (const probePath of service.probePaths || ['/']) {
      const probe = await probeHttpEndpoint(service.port, probePath);
      if (probe.ok) {
        httpStatus = probe.statusCode;
        corsHeader = probe.corsHeader;
        break;
      }
    }
  }

  let status = STATUS.NOT_FOUND;
  if (portOpen) {
    status = STATUS.ACTIVE;
  } else if (installInfo.installed) {
    status = STATUS.STOPPED;
  }

  return {
    id: service.id,
    name: service.name,
    category: service.category,
    port: service.port,
    status,
    url: service.url,
    tab: service.tab,
    corsNote: service.corsNote,
    corsDetected: corsHeader,
    startCommand: service.startCommand,
    detectedAt: installInfo.detectedAt,
    httpStatus,
  };
}

export async function runScan() {
  const roots = getEnvRoots();
  const dirCache = new Map();

  const [downloadsEntries, localProgramsEntries] = await Promise.all([
    safeReaddir(roots.DOWNLOADS),
    safeReaddir(roots.LOCALAPPDATA_PROGRAMS),
  ]);
  dirCache.set('DOWNLOADS', downloadsEntries);
  dirCache.set('LOCALAPPDATA_PROGRAMS', localProgramsEntries);

  const services = await Promise.all(
    SERVICE_CATALOG.map((service) => scanService(service, roots, dirCache))
  );

  const summary = {
    active: services.filter((s) => s.status === STATUS.ACTIVE).length,
    stopped: services.filter((s) => s.status === STATUS.STOPPED).length,
    notFound: services.filter((s) => s.status === STATUS.NOT_FOUND).length,
    total: services.length,
  };

  return {
    scannedAt: new Date().toISOString(),
    platform: process.platform,
    hostname: os.hostname(),
    summary,
    services,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function createServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      try {
        const html = await fs.readFile(INDEX_HTML_PATH, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy':
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
        });
        res.end(html);
      } catch (err) {
        sendJson(res, 500, { error: 'Falha ao carregar radar/index.html', detail: err.message });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/scan') {
      try {
        const report = await runScan();
        sendJson(res, 200, report);
      } catch (err) {
        sendJson(res, 500, { error: 'Falha ao executar varredura', detail: err.message });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'dih-radar', host: HOST, port: PORT });
      return;
    }

    sendJson(res, 404, { error: 'Rota não encontrada' });
  });
}

function printCliReport(report) {
  console.log('============================================================');
  console.log(' dih-radar — Scanner Local Windows (dih-agents-pwa v1.9.0)');
  console.log('============================================================');
  console.log(`Host: ${report.hostname} | Plataforma: ${report.platform} | Data: ${report.scannedAt}`);
  console.log(
    `Resumo: ${report.summary.active} Ativo(s) | ${report.summary.stopped} Instalado(s) e parado(s) | ${report.summary.notFound} Não encontrado(s) (Total: ${report.summary.total})`
  );
  console.log('');

  const groups = [
    { label: 'ATIVOS', items: report.services.filter((s) => s.status === STATUS.ACTIVE) },
    { label: 'INSTALADOS E PARADOS', items: report.services.filter((s) => s.status === STATUS.STOPPED) },
    { label: 'NÃO ENCONTRADOS', items: report.services.filter((s) => s.status === STATUS.NOT_FOUND) },
  ];

  for (const group of groups) {
    console.log(`--- ${group.label} (${group.items.length}) ---`);
    if (group.items.length === 0) {
      console.log('  (nenhum)');
    } else {
      for (const s of group.items) {
        console.log(`  • ${s.name} [:${s.port}] — ${s.status}`);
        console.log(`    URL PWA : ${s.url}`);
        console.log(`    Aba     : ${s.tab}`);
        if (s.detectedAt) {
          console.log(`    Caminho : ${s.detectedAt}`);
        }
        if (s.status === STATUS.ACTIVE) {
          console.log(`    CORS    : ${s.corsDetected ? `Detectado (${s.corsDetected})` : s.corsNote}`);
        } else if (s.status === STATUS.STOPPED) {
          console.log(`    Comando : ${s.startCommand}`);
          console.log(`    CORS    : ${s.corsNote}`);
        }
      }
    }
    console.log('');
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));

  if (args.has('--scan-only')) {
    const report = await runScan();
    printCliReport(report);
    return;
  }

  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`[dih-radar] Escutando exclusivamente em http://${HOST}:${PORT}`);
    console.log('[dih-radar] Pressione Ctrl+C para encerrar.');
  });
}

main().catch((err) => {
  console.error('[dih-radar] Erro fatal:', err);
  process.exitCode = 1;
});
