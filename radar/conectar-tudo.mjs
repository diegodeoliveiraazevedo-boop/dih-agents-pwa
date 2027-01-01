#!/usr/bin/env node
/**
 * Conectar Tudo — Launcher 1-clique para serviços locais do dih-agents-pwa (Windows)
 * Node.js puro (sem dependências externas).
 */

import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isPortOpen(port, host = '127.0.0.1', timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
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
    socket.connect(port, host);
  });
}

async function fetchJson(url, timeoutMs = 3500) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchStatus(url, timeoutMs = 3000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  return res.status;
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const child = spawn(command, args, {
      windowsHide: true,
      ...options,
    });
    if (child.stdout) child.stdout.on('data', (d) => { stdout += d.toString(); });
    if (child.stderr) child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => resolve({ code: -1, stdout, stderr: err.message }));
    child.on('close', (code) => resolve({ code: code ?? 0, stdout, stderr }));
  });
}

async function waitForPort(port, maxWaitMs = 10000, intervalMs = 500) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port, '127.0.0.1', 1000)) return true;
    await sleep(intervalMs);
  }
  return false;
}

async function checkLmStudio() {
  console.log(`${C.cyan}[1/4] Verificando LM Studio (porta 1234)...${C.reset}`);
  let open = await isPortOpen(1234);

  if (!open) {
    console.log(`${C.yellow}      Porta 1234 fechada. Executando: lms server start --port 1234 --cors${C.reset}`);
    const defaultLmsPath = path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe');
    const lmsCmd = fs.existsSync(defaultLmsPath) ? defaultLmsPath : 'lms';
    const useShell = lmsCmd === 'lms';

    const result = await runCommand(
      lmsCmd,
      ['server', 'start', '--port', '1234', '--cors'],
      { shell: useShell }
    );

    if (result.code !== 0) {
      const errMsg = (result.stderr || result.stdout || '').trim();
      console.log(`${C.red}      Falha ao iniciar LM Studio CLI: ${errMsg || `código ${result.code}`}${C.reset}`);
    }

    open = await waitForPort(1234, 12000, 600);
  }

  if (!open) {
    return {
      name: 'LM Studio',
      ok: false,
      url: 'http://127.0.0.1:1234/v1',
      detail: 'Porta 1234 fechada (verifique se o LM Studio / CLI lms está instalado)',
    };
  }

  let detail = 'Ativo na porta 1234 (CORS habilitado)';
  try {
    const data = await fetchJson('http://127.0.0.1:1234/v1/models');
    const models = Array.isArray(data?.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
    if (models.length > 0) {
      detail = `Ativo — modelos: ${models.slice(0, 3).join(', ')}${models.length > 3 ? ` (+${models.length - 3})` : ''}`;
    } else {
      detail = 'Ativo — nenhum modelo carregado no momento';
    }
  } catch {
    // Porta aberta, mas /v1/models não retornou JSON
  }

  console.log(`${C.green}      LM Studio pronto: ${detail}${C.reset}`);
  return {
    name: 'LM Studio',
    ok: true,
    url: 'http://127.0.0.1:1234/v1',
    detail,
  };
}

function extractCheckpoints(objectInfo) {
  const ckptField = objectInfo?.CheckpointLoaderSimple?.input?.required?.ckpt_name;
  if (!Array.isArray(ckptField) || ckptField.length === 0) return [];

  // Formato clássico: [ ["model1.safetensors", ...], { ... } ]
  if (Array.isArray(ckptField[0])) {
    return ckptField[0].filter((item) => typeof item === 'string');
  }
  // Formato COMBO recente: [ "COMBO", { options: ["model1.safetensors", ...] } ]
  if (ckptField[1] && Array.isArray(ckptField[1].options)) {
    return ckptField[1].options.filter((item) => typeof item === 'string');
  }
  return [];
}

async function checkComfyUI() {
  console.log(`${C.cyan}[2/4] Verificando ComfyUI (porta 8188)...${C.reset}`);
  try {
    await fetchJson('http://127.0.0.1:8188/system_stats', 3000);
  } catch {
    console.log(`${C.red}      ComfyUI não respondeu em http://127.0.0.1:8188/system_stats${C.reset}`);
    return {
      name: 'ComfyUI',
      ok: false,
      url: 'http://127.0.0.1:8188',
      detail: 'Fora do ar (inicie o ComfyUI com --enable-cors-header)',
    };
  }

  try {
    const info = await fetchJson('http://127.0.0.1:8188/object_info/CheckpointLoaderSimple', 4000);
    const allCkpts = extractCheckpoints(info);
    const safetensors = allCkpts.filter((name) => name.toLowerCase().endsWith('.safetensors'));

    if (safetensors.length > 0) {
      console.log(`${C.green}      Checkpoint encontrado: ${safetensors[0]}${safetensors.length > 1 ? ` (+${safetensors.length - 1} outro(s))` : ''}${C.reset}`);
      return {
        name: 'ComfyUI',
        ok: true,
        url: 'http://127.0.0.1:8188',
        detail: `Ativo — checkpoint: ${safetensors[0]}${safetensors.length > 1 ? ` (+${safetensors.length - 1})` : ''}`,
      };
    }

    console.log(`${C.red}${C.bold}      AVISO: Nenhum checkpoint .safetensors encontrado! A pasta models/checkpoints está vazia.${C.reset}`);
    console.log(`${C.red}      Coloque um modelo .safetensors em models/checkpoints e recarregue o ComfyUI.${C.reset}`);
    return {
      name: 'ComfyUI',
      ok: false,
      url: 'http://127.0.0.1:8188',
      detail: 'Online, mas pasta models/checkpoints sem nenhum .safetensors',
    };
  } catch (err) {
    console.log(`${C.red}      ComfyUI online, mas falhou ao consultar CheckpointLoaderSimple (${err.message})${C.reset}`);
    return {
      name: 'ComfyUI',
      ok: false,
      url: 'http://127.0.0.1:8188',
      detail: `Erro ao consultar checkpoints (${err.message})`,
    };
  }
}

async function checkKokoro() {
  console.log(`${C.cyan}[3/4] Verificando Kokoro-FastAPI (porta 8880)...${C.reset}`);
  const open = await isPortOpen(8880);
  if (!open) {
    console.log(`${C.red}      Kokoro-FastAPI não está ativo na porta 8880.${C.reset}`);
    return {
      name: 'Kokoro-FastAPI',
      ok: false,
      url: 'http://127.0.0.1:8880/v1',
      detail: 'Fora do ar na porta 8880',
    };
  }

  let detail = 'Ativo na porta 8880';
  try {
    const status = await fetchStatus('http://127.0.0.1:8880/v1/audio/voices', 2500);
    if (status >= 200 && status < 400) {
      detail = 'Ativo e respondendo em /v1/audio/voices';
    }
  } catch {
    // Porta aberta
  }

  console.log(`${C.green}      Kokoro-FastAPI pronto: ${detail}${C.reset}`);
  return {
    name: 'Kokoro-FastAPI',
    ok: true,
    url: 'http://127.0.0.1:8880/v1',
    detail,
  };
}

async function checkDihBridge() {
  console.log(`${C.cyan}[4/4] Verificando dih-bridge (porta 47821)...${C.reset}`);
  let open = await isPortOpen(47821);
  let startedNow = false;

  if (!open) {
    const bridgeScript = path.join(ROOT_DIR, 'bridge', 'dih-bridge.mjs');
    if (!fs.existsSync(bridgeScript)) {
      console.log(`${C.red}      Arquivo não encontrado: ${bridgeScript}${C.reset}`);
      return {
        name: 'dih-bridge',
        ok: false,
        url: 'http://127.0.0.1:47821',
        detail: 'bridge/dih-bridge.mjs não encontrado',
      };
    }

    console.log(`${C.yellow}      dih-bridge parado. Iniciando bridge/dih-bridge.mjs em segundo plano...${C.reset}`);
    try {
      const child = spawn(process.execPath, [bridgeScript], {
        cwd: ROOT_DIR,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      startedNow = true;
    } catch (err) {
      console.log(`${C.red}      Erro ao iniciar dih-bridge: ${err.message}${C.reset}`);
      return {
        name: 'dih-bridge',
        ok: false,
        url: 'http://127.0.0.1:47821',
        detail: `Falha ao iniciar (${err.message})`,
      };
    }

    open = await waitForPort(47821, 8000, 400);
  }

  if (!open) {
    console.log(`${C.red}      dih-bridge não respondeu na porta 47821 após tentativa de inicialização.${C.reset}`);
    return {
      name: 'dih-bridge',
      ok: false,
      url: 'http://127.0.0.1:47821',
      detail: 'Não respondeu na porta 47821',
    };
  }

  const detail = startedNow
    ? 'Iniciado em segundo plano agora (porta 47821)'
    : 'Já estava ativo na porta 47821';
  console.log(`${C.green}      dih-bridge pronto: ${detail}${C.reset}`);
  return {
    name: 'dih-bridge',
    ok: true,
    url: 'http://127.0.0.1:47821',
    detail,
  };
}

async function main() {
  console.log('');
  console.log(`${C.bold}${C.cyan}============================================================${C.reset}`);
  console.log(`${C.bold}${C.cyan}   DIH Agents PWA — Conectar Tudo (Serviços Locais)        ${C.reset}`);
  console.log(`${C.bold}${C.cyan}============================================================${C.reset}`);
  console.log('');

  const results = [];
  results.push(await checkLmStudio());
  results.push(await checkComfyUI());
  results.push(await checkKokoro());
  results.push(await checkDihBridge());

  console.log('');
  console.log(`${C.bold}==================== RESUMO PARA O PWA =====================${C.reset}`);
  for (const r of results) {
    const icon = r.ok ? '✅' : '❌';
    const color = r.ok ? C.green : C.red;
    console.log(`${icon} ${C.bold}${r.name.padEnd(16)}${C.reset} | ${C.cyan}${r.url.padEnd(28)}${C.reset} | ${color}${r.detail}${C.reset}`);
  }
  console.log(`${C.bold}============================================================${C.reset}`);

  const okCount = results.filter((r) => r.ok).length;
  if (okCount === results.length) {
    console.log(`${C.green}${C.bold}Tudo pronto! (${okCount}/${results.length} serviços ativos)${C.reset}`);
  } else {
    console.log(`${C.yellow}${C.bold}Atenção: ${okCount}/${results.length} serviços prontos. Veja os itens com ❌ acima.${C.reset}`);
  }
  console.log('');
}

main().catch((err) => {
  console.error(`${C.red}Erro inesperado: ${err?.message || err}${C.reset}`);
  process.exitCode = 1;
});
