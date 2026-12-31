#!/usr/bin/env node
/**
 * dih-bridge.mjs · v1.7.0
 * Ponte local opcional e segura (Node.js puro, zero dependências) para o dih-agents-pwa.
 *
 * Segurança:
 * - Escuta em 127.0.0.1 por padrão (ou --host explícito com aviso de rede local)
 * - Token aleatório de 24 bytes (hex) exigido via Authorization: Bearer <token>
 * - CORS restrito ao GitHub Pages oficial e localhost/127.0.0.1
 * - Validação rigorosa de caminho (realpath + prefixo) contra path traversal e symlinks
 * - Bloqueio de escrita em .git/, node_modules/, dih-bridge.mjs, .dih-sync.json e extensões executáveis
 * - Escrita atômica (arquivo temporário + renameSync) com limite de 200 KB UTF-8 (5 MB para /sync)
 * - Execução de comandos exclusivamente via allowlist com execFile (sem shell)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '1.7.0';
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 47821;
const MAX_BODY_BYTES = 300 * 1024;
const MAX_SYNC_BYTES = 5 * 1024 * 1024;
const MAX_READ_BYTES = 200 * 1024;
const MAX_WRITE_BYTES = 200 * 1024;
const MAX_LIST_ITEMS = 300;
const CMD_TIMEOUT_MS = 10_000;
const CMD_MAX_BUFFER = 256 * 1024;
const CMD_OUTPUT_TRUNCATE = 16_000;
const SYNC_FILENAME = '.dih-sync.json';

const IGNORED_DIRS = new Set(['node_modules', '.git']);
const BLOCKED_WRITE_SEGMENTS = new Set(['.git', 'node_modules']);
const BLOCKED_WRITE_EXTS = new Set(['.exe', '.bat', '.cmd', '.ps1', '.dll', '.so', '.dylib']);

const SELF_SCRIPT_PATH = fs.realpathSync(fileURLToPath(import.meta.url));

const ALLOWED_COMMANDS_DESC = [
  'git status',
  'git log -n 5 --oneline',
  'node --check <arquivo.js>',
  'node -v'
];

/* ==========================================================================
   CLI Args & Configuração
   ========================================================================== */

function parseArgs(argv) {
  let host = DEFAULT_HOST;
  let port = DEFAULT_PORT;
  let root = process.cwd();
  let token = '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--host' && argv[i + 1]) {
      const candidateHost = String(argv[++i]).trim();
      if (!candidateHost || /\s/.test(candidateHost)) {
        console.error('[dih-bridge] --host inválido.');
        process.exit(1);
      }
      host = candidateHost;
    } else if (arg === '--port' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (Number.isInteger(parsed) && parsed >= 1024 && parsed <= 65535) {
        port = parsed;
      } else {
        console.error('[dih-bridge] Porta inválida (use 1024-65535).');
        process.exit(1);
      }
    } else if (arg === '--root' && argv[i + 1]) {
      root = argv[++i];
    } else if (arg === '--token' && argv[i + 1]) {
      token = String(argv[++i]).trim();
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node bridge/dih-bridge.mjs [--host 127.0.0.1] [--port 47821] [--root ./pasta] [--token <hex>]\n' +
        'Escuta em 127.0.0.1 por padrao com autenticacao Bearer obrigatoria.\n' +
        'Use --host 0.0.0.0 (ou IP da LAN) apenas em rede confiavel para sincronizar com o celular.'
      );
      process.exit(0);
    }
  }

  const resolvedRoot = path.resolve(root);
  if (!fs.existsSync(resolvedRoot) || !fs.statSync(resolvedRoot).isDirectory()) {
    console.error('[dih-bridge] Diretório --root inválido ou inexistente:', resolvedRoot);
    process.exit(1);
  }

  const realRoot = fs.realpathSync(resolvedRoot);
  const authToken = token || crypto.randomBytes(24).toString('hex');

  return { host, port, rootDir: realRoot, token: authToken };
}

const config = parseArgs(process.argv.slice(2));
const TOKEN_BUFFER = Buffer.from(config.token, 'utf8');
const SYNC_FILE_PATH = path.join(config.rootDir, SYNC_FILENAME);

/* ==========================================================================
   Segurança: CORS, Auth, Validação de Caminhos e Bloqueios de Escrita
   ========================================================================== */

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'https://diegodeoliveiraazevedo-boop.github.io') return true;
  if (/^http:\/\/localhost(?::\d{1,5})?$/i.test(origin)) return true;
  if (/^http:\/\/127\.0\.0\.1(?::\d{1,5})?$/i.test(origin)) return true;
  return false;
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '600');
}

function isAuthorized(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return false;
  const provided = header.slice(7).trim();
  const providedBuf = Buffer.from(provided, 'utf8');
  if (providedBuf.length !== TOKEN_BUFFER.length) return false;
  return crypto.timingSafeEqual(providedBuf, TOKEN_BUFFER);
}

function isInsideRoot(targetPath) {
  return targetPath === config.rootDir || targetPath.startsWith(config.rootDir + path.sep);
}

function resolveSafePath(subPath) {
  const rel = String(subPath || '').trim();
  if (rel.includes('\0')) {
    throw Object.assign(new Error('Caminho inválido.'), { statusCode: 400 });
  }
  const candidate = path.resolve(config.rootDir, rel || '.');
  if (!isInsideRoot(candidate)) {
    throw Object.assign(new Error('Acesso negado: caminho fora do diretório raiz permitido.'), { statusCode: 403 });
  }
  if (!fs.existsSync(candidate)) {
    throw Object.assign(new Error('Caminho não encontrado.'), { statusCode: 404 });
  }
  const realCandidate = fs.realpathSync(candidate);
  if (!isInsideRoot(realCandidate)) {
    throw Object.assign(new Error('Acesso negado: symlink aponta para fora do diretório raiz.'), { statusCode: 403 });
  }
  return realCandidate;
}

function resolveSafeWritePath(subPath) {
  const rel = String(subPath || '').trim();
  if (!rel || rel.includes('\0')) {
    throw Object.assign(new Error('Informe um caminho relativo válido.'), { statusCode: 400 });
  }
  const candidate = path.resolve(config.rootDir, rel);
  if (!isInsideRoot(candidate) || candidate === config.rootDir) {
    throw Object.assign(new Error('Acesso negado: caminho fora do diretório raiz permitido.'), { statusCode: 403 });
  }

  // Valida o ancestral existente mais próximo para bloquear fuga por symlink em diretórios pais
  let ancestor = candidate;
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }
  const realAncestor = fs.realpathSync(ancestor);
  if (!isInsideRoot(realAncestor)) {
    throw Object.assign(new Error('Acesso negado: symlink aponta para fora do diretório raiz.'), { statusCode: 403 });
  }

  if (fs.existsSync(candidate)) {
    const realCandidate = fs.realpathSync(candidate);
    if (!isInsideRoot(realCandidate)) {
      throw Object.assign(new Error('Acesso negado: symlink aponta para fora do diretório raiz.'), { statusCode: 403 });
    }
    return realCandidate;
  }

  const tail = path.relative(ancestor, candidate);
  return path.join(realAncestor, tail);
}

function isWriteAllowed(resolvedPath, isDir) {
  const rel = path.relative(config.rootDir, resolvedPath).replace(/\\/g, '/');
  if (!rel || rel === '.' || rel.startsWith('..')) {
    return { allowed: false, reason: 'Caminho fora do diretório raiz permitido.' };
  }

  const segments = rel.split('/');
  for (const seg of segments) {
    if (BLOCKED_WRITE_SEGMENTS.has(seg)) {
      return { allowed: false, reason: 'Escrita bloqueada em "' + seg + '/".' };
    }
  }

  if (
    rel.toLowerCase() === 'bridge/dih-bridge.mjs' ||
    path.resolve(resolvedPath) === SELF_SCRIPT_PATH
  ) {
    return { allowed: false, reason: 'Escrita bloqueada: não é permitido sobrescrever bridge/dih-bridge.mjs.' };
  }

  if (
    rel.toLowerCase() === SYNC_FILENAME ||
    path.resolve(resolvedPath) === SYNC_FILE_PATH
  ) {
    return { allowed: false, reason: 'Escrita direta bloqueada: .dih-sync.json só pode ser atualizado via /sync.' };
  }

  if (!isDir) {
    const ext = path.extname(resolvedPath).toLowerCase();
    if (BLOCKED_WRITE_EXTS.has(ext)) {
      return { allowed: false, reason: 'Extensão "' + ext + '" bloqueada por segurança.' };
    }
  }

  return { allowed: true, relPath: rel };
}

function assertWriteAllowed(resolvedPath, isDir) {
  const check = isWriteAllowed(resolvedPath, isDir);
  if (!check.allowed) {
    throw Object.assign(new Error(check.reason), { statusCode: 403 });
  }
  return check.relPath;
}

/* ==========================================================================
   Helpers HTTP & JSON
   ========================================================================== */

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Corpo da requisição excede o limite permitido.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(Object.assign(new Error('JSON deve ser um objeto.'), { statusCode: 400 }));
          return;
        }
        resolve(parsed);
      } catch (_) {
        reject(Object.assign(new Error('JSON inválido.'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

/* ==========================================================================
   Allowlist Estrita de Comandos (execFile sem shell)
   ========================================================================== */

function parseAllowedCommand(rawCommand) {
  const cmd = String(rawCommand || '').trim();
  if (!cmd) {
    throw Object.assign(new Error('Informe o campo "command".'), { statusCode: 400 });
  }

  if (cmd === 'git status') {
    return { bin: 'git', args: ['status'], display: 'git status' };
  }

  if (cmd === 'git log -n 5 --oneline') {
    return { bin: 'git', args: ['log', '-n', '5', '--oneline'], display: 'git log -n 5 --oneline' };
  }

  if (cmd === 'node -v') {
    return { bin: process.execPath, args: ['-v'], display: 'node -v' };
  }

  const nodeCheckMatch = cmd.match(/^node\s+--check\s+([^\s;&|`$<>]+)$/);
  if (nodeCheckMatch) {
    const fileArg = nodeCheckMatch[1];
    if (!/\.(?:js|mjs|cjs)$/i.test(fileArg)) {
      throw Object.assign(new Error('node --check aceita apenas arquivos .js, .mjs ou .cjs.'), { statusCode: 400 });
    }
    const safeFile = resolveSafePath(fileArg);
    if (!fs.statSync(safeFile).isFile()) {
      throw Object.assign(new Error('O alvo de node --check não é um arquivo.'), { statusCode: 400 });
    }
    const relPath = path.relative(config.rootDir, safeFile);
    return { bin: process.execPath, args: ['--check', safeFile], display: 'node --check ' + relPath };
  }

  throw Object.assign(
    new Error('Comando não permitido. Allowlist: ' + ALLOWED_COMMANDS_DESC.join(' | ')),
    { statusCode: 403 }
  );
}

function runExecFile(bin, args) {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      {
        cwd: config.rootDir,
        shell: false,
        timeout: CMD_TIMEOUT_MS,
        maxBuffer: CMD_MAX_BUFFER,
        windowsHide: true
      },
      (error, stdout, stderr) => {
        const outStr = String(stdout || '').slice(0, CMD_OUTPUT_TRUNCATE);
        const errStr = String(stderr || '').slice(0, CMD_OUTPUT_TRUNCATE);
        if (error) {
          resolve({
            ok: false,
            exitCode: typeof error.code === 'number' ? error.code : 1,
            timedOut: Boolean(error.killed),
            stdout: outStr,
            stderr: errStr || error.message
          });
          return;
        }
        resolve({
          ok: true,
          exitCode: 0,
          timedOut: false,
          stdout: outStr,
          stderr: errStr
        });
      }
    );
  });
}

/* ==========================================================================
   Handlers de Endpoints (Leitura, Escrita Segura Atômica, Mkdir e Comandos)
   ========================================================================== */

async function handleListFiles(body) {
  const dirPath = resolveSafePath(body.path || '.');
  const stat = fs.statSync(dirPath);
  if (!stat.isDirectory()) {
    throw Object.assign(new Error('O caminho informado não é um diretório.'), { statusCode: 400 });
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const items = [];

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    const rel = path.relative(config.rootDir, full).replace(/\\/g, '/');
    let size = 0;
    if (entry.isFile()) {
      try {
        size = fs.statSync(full).size;
      } catch (_) {
        size = 0;
      }
    }
    items.push({
      name: entry.name,
      path: rel,
      type: entry.isDirectory() ? 'dir' : 'file',
      size
    });
    if (items.length >= MAX_LIST_ITEMS) break;
  }

  items.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    ok: true,
    path: path.relative(config.rootDir, dirPath).replace(/\\/g, '/') || '.',
    count: items.length,
    truncated: entries.length > MAX_LIST_ITEMS,
    items
  };
}

async function handleReadFile(body) {
  if (!body.path || typeof body.path !== 'string') {
    throw Object.assign(new Error('Informe o campo "path".'), { statusCode: 400 });
  }
  const filePath = resolveSafePath(body.path);
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw Object.assign(new Error('O caminho informado não é um arquivo.'), { statusCode: 400 });
  }
  if (stat.size > MAX_READ_BYTES) {
    throw Object.assign(
      new Error('Arquivo excede o limite de 200 KB (' + Math.round(stat.size / 1024) + ' KB).'),
      { statusCode: 413 }
    );
  }

  const buf = fs.readFileSync(filePath);
  if (buf.includes(0)) {
    throw Object.assign(new Error('Arquivo binário não suportado (apenas texto UTF-8).'), { statusCode: 415 });
  }

  return {
    ok: true,
    path: path.relative(config.rootDir, filePath).replace(/\\/g, '/'),
    size: stat.size,
    content: buf.toString('utf8')
  };
}

function validateWritePayload(body) {
  if (!body.path || typeof body.path !== 'string') {
    throw Object.assign(new Error('Informe o campo "path".'), { statusCode: 400 });
  }
  if (typeof body.content !== 'string') {
    throw Object.assign(new Error('Informe o campo "content" (texto UTF-8).'), { statusCode: 400 });
  }
  const byteSize = Buffer.byteLength(body.content, 'utf8');
  if (byteSize > MAX_WRITE_BYTES) {
    throw Object.assign(
      new Error('Conteúdo excede o limite de 200 KB (' + Math.round(byteSize / 1024) + ' KB).'),
      { statusCode: 413 }
    );
  }
  const targetPath = resolveSafeWritePath(body.path);
  const relPath = assertWriteAllowed(targetPath, false);
  return { targetPath, relPath, content: body.content, byteSize };
}

async function handlePreviewWrite(body) {
  const { targetPath, relPath, byteSize } = validateWritePayload(body);

  let exists = false;
  let previousContent = '';

  if (fs.existsSync(targetPath)) {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) {
      throw Object.assign(new Error('O caminho de destino já existe e é um diretório.'), { statusCode: 400 });
    }
    if (stat.size > MAX_READ_BYTES) {
      throw Object.assign(new Error('Arquivo existente excede 200 KB para pré-visualização.'), { statusCode: 413 });
    }
    const prevBuf = fs.readFileSync(targetPath);
    if (prevBuf.includes(0)) {
      throw Object.assign(new Error('Arquivo existente é binário e não pode ser sobrescrito como texto.'), { statusCode: 415 });
    }
    exists = true;
    previousContent = prevBuf.toString('utf8');
  }

  return {
    ok: true,
    path: relPath,
    exists,
    previousContent,
    size: byteSize
  };
}

async function handleWriteFile(body) {
  const { targetPath, relPath, content, byteSize } = validateWritePayload(body);
  const existed = fs.existsSync(targetPath);

  if (existed && !fs.statSync(targetPath).isFile()) {
    throw Object.assign(new Error('O caminho de destino já existe e é um diretório.'), { statusCode: 400 });
  }

  const parentDir = path.dirname(targetPath);
  fs.mkdirSync(parentDir, { recursive: true });

  // Escrita atômica: arquivo temporário no mesmo diretório + renameSync
  const tmpPath = path.join(parentDir, '.dih-tmp-' + crypto.randomBytes(8).toString('hex'));
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {
      // Ignora erro na limpeza do arquivo temporário
    }
    throw err;
  }

  return {
    ok: true,
    path: relPath,
    size: byteSize,
    created: !existed
  };
}

async function handleMkdir(body) {
  if (!body.path || typeof body.path !== 'string') {
    throw Object.assign(new Error('Informe o campo "path".'), { statusCode: 400 });
  }
  const targetPath = resolveSafeWritePath(body.path);
  const relPath = assertWriteAllowed(targetPath, true);

  if (fs.existsSync(targetPath) && !fs.statSync(targetPath).isDirectory()) {
    throw Object.assign(new Error('Já existe um arquivo com este caminho.'), { statusCode: 409 });
  }

  fs.mkdirSync(targetPath, { recursive: true });
  return {
    ok: true,
    path: relPath
  };
}

async function handleRunCommand(body) {
  const parsed = parseAllowedCommand(body.command);
  const result = await runExecFile(parsed.bin, parsed.args);
  return {
    ok: result.ok,
    command: parsed.display,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    stdout: result.stdout,
    stderr: result.stderr
  };
}

function stripSecretsDeep(value) {
  if (Array.isArray(value)) {
    return value.map(stripSecretsDeep);
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const clean = Object.create(null);
  for (const key of Object.keys(value)) {
    if (
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype' ||
      key === 'apiKey' ||
      key === 'bridgeToken'
    ) {
      continue;
    }
    clean[key] = stripSecretsDeep(value[key]);
  }
  return Object.assign({}, clean);
}

async function handleGetSync() {
  if (!fs.existsSync(SYNC_FILE_PATH)) {
    return { ok: true, exists: false, updatedAt: null, data: null };
  }
  const stat = fs.statSync(SYNC_FILE_PATH);
  if (!stat.isFile()) {
    throw Object.assign(new Error('.dih-sync.json não é um arquivo válido.'), { statusCode: 500 });
  }
  if (stat.size > MAX_SYNC_BYTES) {
    throw Object.assign(new Error('.dih-sync.json excede o limite de 5 MB.'), { statusCode: 413 });
  }
  try {
    const raw = fs.readFileSync(SYNC_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: true, exists: false, updatedAt: null, data: null };
    }
    return {
      ok: true,
      exists: true,
      updatedAt: Number.isFinite(Number(parsed.updatedAt)) ? Number(parsed.updatedAt) : null,
      data: parsed.data && typeof parsed.data === 'object' ? stripSecretsDeep(parsed.data) : null
    };
  } catch (_) {
    throw Object.assign(new Error('Arquivo .dih-sync.json corrompido ou ilegível.'), { statusCode: 500 });
  }
}

async function handlePostSync(body) {
  if (!body || typeof body !== 'object' || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    throw Object.assign(new Error('Payload de sync inválido: informe o objeto "data".'), { statusCode: 400 });
  }

  const updatedAt = Number.isFinite(Number(body.updatedAt)) ? Number(body.updatedAt) : Date.now();
  const cleanData = stripSecretsDeep(body.data);
  const serialized = JSON.stringify({ updatedAt, data: cleanData });
  const byteSize = Buffer.byteLength(serialized, 'utf8');

  if (byteSize > MAX_SYNC_BYTES) {
    throw Object.assign(
      new Error('Estado de sincronização excede o limite de 5 MB (' + (byteSize / (1024 * 1024)).toFixed(2) + ' MB).'),
      { statusCode: 413 }
    );
  }

  const tmpPath = path.join(config.rootDir, '.dih-tmp-' + crypto.randomBytes(8).toString('hex'));
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, SYNC_FILE_PATH);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch (_) {
      // Ignora erro na limpeza do arquivo temporário
    }
    throw err;
  }

  return {
    ok: true,
    updatedAt,
    size: byteSize
  };
}

function isLoopbackHost(host) {
  const normalized = String(host || '').trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

/* ==========================================================================
   Servidor HTTP (127.0.0.1 por padrão ou --host explícito)
   ========================================================================== */

const server = http.createServer(async (req, res) => {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
    sendJson(res, 403, { ok: false, error: 'Origem CORS não autorizada.' });
    return;
  }

  if (!isAuthorized(req)) {
    sendJson(res, 401, { ok: false, error: 'Não autorizado. Envie Authorization: Bearer <token>.' });
    return;
  }

  const url = new URL(req.url || '/', 'http://' + DEFAULT_HOST + ':' + config.port);
  const pathname = url.pathname;

  try {
    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        version: VERSION,
        rootName: path.basename(config.rootDir),
        allowedCommands: ALLOWED_COMMANDS_DESC
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/sync') {
      sendJson(res, 200, await handleGetSync());
      return;
    }

    if (req.method === 'POST' && pathname === '/sync') {
      const body = await readJsonBody(req, MAX_SYNC_BYTES + 64 * 1024);
      sendJson(res, 200, await handlePostSync(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/files/list') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handleListFiles(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/files/read') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handleReadFile(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/files/preview-write') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handlePreviewWrite(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/files/write') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handleWriteFile(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/files/mkdir') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handleMkdir(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/cmd/run') {
      const body = await readJsonBody(req);
      sendJson(res, 200, await handleRunCommand(body));
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint não encontrado.' });
  } catch (err) {
    const status = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
    sendJson(res, status, { ok: false, error: err && err.message ? err.message : 'Erro interno na ponte.' });
  }
});

server.listen(config.port, config.host, () => {
  console.log('');
  console.log('==============================================================');
  console.log('  dih-bridge v' + VERSION + ' (Ponte Local Segura · Node.js puro)');
  console.log('==============================================================');
  console.log('  URL:    http://' + config.host + ':' + config.port);
  console.log('  Root:   ' + config.rootDir);
  console.log('  Sync:   ' + SYNC_FILENAME + ' (limite 5 MB)');
  console.log('  Token:  ' + config.token);
  console.log('  Allow:  ' + ALLOWED_COMMANDS_DESC.join(' | '));
  console.log('==============================================================');
  if (!isLoopbackHost(config.host)) {
    console.warn('  [AVISO DE SEGURANCA] Ponte exposta na rede (--host ' + config.host + ').');
    console.warn('  Use apenas em rede local (Wi-Fi/LAN) confiavel e nunca compartilhe o Token.');
    console.warn('  Para voltar ao modo estritamente local, inicie sem --host (padrao 127.0.0.1).');
    console.log('==============================================================');
  }
  console.log('  Cole a URL e o Token em Configuracoes > Ponte Local no PWA.');
  console.log('  Pressione Ctrl+C para encerrar.');
  console.log('');
});
