(function (global) {
  'use strict';

  /* ========================================================================
     dih-agents-pwa · storage-adapter.js (v2.0.0)
     Camada híbrida de persistência:
       - local (padrão): IndexedDB + fallback seguro em localStorage (sem login)
       - lan (Minha Rede): sincronização via dih-bridge.mjs (bridgeUrl + bridgeToken)
       - cloud (Nuvem): Supabase Auth/DB ou Google Drive API (BYOK) com fila offline em IndexedDB
     Nenhuma chave de API ou credencial hardcoded no repositório.
     ======================================================================== */

  const DB_NAME = 'dih_agents_storage_v2';
  const DB_VERSION = 1;
  const STORE_KV = 'kv';
  const STORE_QUEUE = 'sync_queue';

  const MODE_KEY = 'dih_agents_v2_storage_mode';
  const CLOUD_SESSION_KEY = 'dih_agents_v2_cloud_session';
  const FALLBACK_KV_PREFIX = 'dih_agents_v2_kv_';
  const FALLBACK_QUEUE_KEY = 'dih_agents_v2_queue';

  const VALID_MODES = ['local', 'lan', 'cloud'];

  let dbInstance = null;
  let useFallback = false;
  let currentMode = 'local';

  const runtimeConfig = {
    lan: {
      bridgeUrl: '',
      bridgeToken: ''
    },
    cloud: {
      provider: 'supabase', // 'supabase' | 'gdrive'
      endpointUrl: '',
      anonKey: '',
      accessToken: '',
      email: ''
    }
  };

  const statusState = {
    state: 'local', // 'local' | 'synced' | 'pending' | 'offline' | 'unconfigured' | 'error'
    pendingQueue: 0,
    lastSyncAt: null,
    lastError: ''
  };

  /* ========================================================================
     Utilitários de Sanitização & Persistência Segura
     ======================================================================== */

  function sanitizeKey(key) {
    return String(key || '').trim().replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 120);
  }

  function normalizeUrl(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    try {
      const parsed = new URL(str);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    } catch (_) {
      return '';
    }
  }

  function stripSecretsDeep(value) {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(stripSecretsDeep);
    const out = {};
    for (const k of Object.keys(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (k === 'apiKey' || k === 'bridgeToken' || k === 'cloudAnonKey' || k === 'accessToken' || k === 'password') {
        out[k] = '';
        continue;
      }
      out[k] = stripSecretsDeep(value[k]);
    }
    return out;
  }

  function readLocalJson(lsKey, fallback) {
    try {
      const raw = localStorage.getItem(lsKey);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function writeLocalJson(lsKey, value) {
    try {
      localStorage.setItem(lsKey, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadPersistedMode() {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (VALID_MODES.includes(saved)) return saved;
    } catch (_) {
      // Ignora erro de acesso ao localStorage
    }
    return 'local';
  }

  function loadCloudSession() {
    const saved = readLocalJson(CLOUD_SESSION_KEY, null);
    if (saved && typeof saved === 'object') {
      runtimeConfig.cloud.provider = saved.provider === 'gdrive' ? 'gdrive' : 'supabase';
      runtimeConfig.cloud.email = typeof saved.email === 'string' ? saved.email.slice(0, 160) : '';
      runtimeConfig.cloud.accessToken = typeof saved.accessToken === 'string' ? saved.accessToken.slice(0, 2048) : '';
    }
  }

  function persistCloudSession() {
    writeLocalJson(CLOUD_SESSION_KEY, {
      provider: runtimeConfig.cloud.provider,
      email: runtimeConfig.cloud.email,
      accessToken: runtimeConfig.cloud.accessToken
    });
  }

  /* ========================================================================
     IndexedDB (com fallback automático para localStorage)
     ======================================================================== */

  function openDb() {
    if (dbInstance) return Promise.resolve(dbInstance);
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
          if (!db.objectStoreNames.contains(STORE_KV)) {
            db.createObjectStore(STORE_KV, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORE_QUEUE)) {
            db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          dbInstance = req.result;
          dbInstance.onversionchange = () => {
            if (dbInstance) dbInstance.close();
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

  async function idbPut(storeName, record) {
    await openDb();
    if (useFallback || !dbInstance) {
      if (storeName === STORE_KV) {
        writeLocalJson(FALLBACK_KV_PREFIX + record.key, record);
      } else {
        const q = readLocalJson(FALLBACK_QUEUE_KEY, []);
        const filtered = Array.isArray(q) ? q.filter((item) => item && item.id !== record.id) : [];
        filtered.push(record);
        writeLocalJson(FALLBACK_QUEUE_KEY, filtered.slice(-200));
      }
      return true;
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          useFallback = true;
          resolve(false);
        };
      } catch (_) {
        useFallback = true;
        resolve(false);
      }
    });
  }

  async function idbGet(storeName, key) {
    await openDb();
    if (useFallback || !dbInstance) {
      if (storeName === STORE_KV) {
        return readLocalJson(FALLBACK_KV_PREFIX + key, null);
      }
      const q = readLocalJson(FALLBACK_QUEUE_KEY, []);
      return Array.isArray(q) ? q.find((item) => item && item.id === key) || null : null;
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function idbDelete(storeName, key) {
    await openDb();
    if (useFallback || !dbInstance) {
      if (storeName === STORE_KV) {
        try {
          localStorage.removeItem(FALLBACK_KV_PREFIX + key);
        } catch (_) {}
      } else {
        const q = readLocalJson(FALLBACK_QUEUE_KEY, []);
        if (Array.isArray(q)) {
          writeLocalJson(FALLBACK_QUEUE_KEY, q.filter((item) => item && item.id !== key));
        }
      }
      return true;
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function idbGetAll(storeName) {
    await openDb();
    if (useFallback || !dbInstance) {
      if (storeName === STORE_QUEUE) {
        const q = readLocalJson(FALLBACK_QUEUE_KEY, []);
        return Array.isArray(q) ? q : [];
      }
      return [];
    }
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      } catch (_) {
        resolve([]);
      }
    });
  }

  async function refreshQueueCount() {
    const items = await idbGetAll(STORE_QUEUE);
    statusState.pendingQueue = items.length;
    return items;
  }

  async function enqueueCloudOp(key, action, data) {
    const rec = {
      id: key + ':' + action,
      key,
      action,
      value: action === 'save' ? stripSecretsDeep(data) : null,
      updatedAt: Date.now()
    };
    await idbPut(STORE_QUEUE, rec);
    await refreshQueueCount();
    statusState.state = 'pending';
  }

  /* ========================================================================
     Adaptadores Remotos (LAN / Cloud)
     ======================================================================== */

  async function lanSave(key, data) {
    const base = normalizeUrl(runtimeConfig.lan.bridgeUrl);
    const token = String(runtimeConfig.lan.bridgeToken || '').trim();
    if (!base || !token) {
      statusState.state = 'unconfigured';
      statusState.lastError = 'Configure URL e Token da Ponte Local em Configurações → Ponte & Sync.';
      return false;
    }
    try {
      const res = await fetch(base + '/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({
          updatedAt: Date.now(),
          data: { [key]: stripSecretsDeep(data) }
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      statusState.state = 'synced';
      statusState.lastSyncAt = Date.now();
      statusState.lastError = '';
      return true;
    } catch (err) {
      statusState.state = 'offline';
      statusState.lastError = err && err.message ? err.message : 'Ponte offline';
      return false;
    }
  }

  async function lanLoad(key) {
    const base = normalizeUrl(runtimeConfig.lan.bridgeUrl);
    const token = String(runtimeConfig.lan.bridgeToken || '').trim();
    if (!base || !token) return undefined;
    try {
      const res = await fetch(base + '/sync', {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token }
      });
      if (!res.ok) return undefined;
      const json = await res.json();
      if (json && json.exists && json.data && Object.prototype.hasOwnProperty.call(json.data, key)) {
        statusState.state = 'synced';
        statusState.lastSyncAt = Date.now();
        statusState.lastError = '';
        return json.data[key];
      }
      return undefined;
    } catch (_) {
      statusState.state = 'offline';
      return undefined;
    }
  }

  async function cloudPushSingle(key, action, data) {
    const cfg = runtimeConfig.cloud;
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (!isOnline) {
      statusState.state = 'offline';
      return false;
    }

    if (cfg.provider === 'supabase') {
      const base = normalizeUrl(cfg.endpointUrl);
      if (!base || !cfg.anonKey || !cfg.accessToken) {
        statusState.state = 'unconfigured';
        return false;
      }
      try {
        const headers = {
          'Content-Type': 'application/json',
          apikey: cfg.anonKey,
          Authorization: 'Bearer ' + cfg.accessToken,
          Prefer: 'resolution=merge-duplicates'
        };
        if (action === 'remove') {
          const res = await fetch(base + '/rest/v1/dih_storage?key=eq.' + encodeURIComponent(key), {
            method: 'DELETE',
            headers
          });
          if (!res.ok) throw new Error('Supabase HTTP ' + res.status);
        } else {
          const res = await fetch(base + '/rest/v1/dih_storage', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              key,
              payload: stripSecretsDeep(data),
              updated_at: new Date().toISOString()
            })
          });
          if (!res.ok) throw new Error('Supabase HTTP ' + res.status);
        }
        statusState.state = 'synced';
        statusState.lastSyncAt = Date.now();
        statusState.lastError = '';
        return true;
      } catch (err) {
        statusState.state = 'error';
        statusState.lastError = err && err.message ? err.message : 'Falha na nuvem';
        return false;
      }
    }

    // Google Drive API (appDataFolder) — exige OAuth accessToken do usuário
    if (cfg.provider === 'gdrive') {
      if (!cfg.accessToken) {
        statusState.state = 'unconfigured';
        return false;
      }
      try {
        const fileName = 'dih_' + key + '.json';
        const headers = { Authorization: 'Bearer ' + cfg.accessToken };
        const searchRes = await fetch(
          'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=' +
            encodeURIComponent("name='" + fileName + "' and trashed=false") +
            '&fields=files(id,name)',
          { headers }
        );
        if (!searchRes.ok) throw new Error('Google Drive HTTP ' + searchRes.status);
        const searchData = await searchRes.json();
        const existingId = searchData && Array.isArray(searchData.files) && searchData.files[0] ? searchData.files[0].id : null;

        if (action === 'remove') {
          if (existingId) {
            await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(existingId), {
              method: 'DELETE',
              headers
            });
          }
        } else {
          const payloadStr = JSON.stringify({ key, data: stripSecretsDeep(data), updatedAt: Date.now() });
          if (existingId) {
            const upRes = await fetch(
              'https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(existingId) + '?uploadType=media',
              {
                method: 'PATCH',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: payloadStr
              }
            );
            if (!upRes.ok) throw new Error('Google Drive HTTP ' + upRes.status);
          } else {
            const boundary = 'dih_boundary_' + Date.now();
            const multipart =
              '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
              JSON.stringify({ name: fileName, parents: ['appDataFolder'] }) +
              '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
              payloadStr +
              '\r\n--' + boundary + '--';
            const createRes = await fetch(
              'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
              {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'multipart/related; boundary=' + boundary },
                body: multipart
              }
            );
            if (!createRes.ok) throw new Error('Google Drive HTTP ' + createRes.status);
          }
        }
        statusState.state = 'synced';
        statusState.lastSyncAt = Date.now();
        statusState.lastError = '';
        return true;
      } catch (err) {
        statusState.state = 'error';
        statusState.lastError = err && err.message ? err.message : 'Falha no Google Drive';
        return false;
      }
    }

    return false;
  }

  async function cloudLoadSingle(key) {
    const cfg = runtimeConfig.cloud;
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    if (!isOnline) return undefined;

    if (cfg.provider === 'supabase') {
      const base = normalizeUrl(cfg.endpointUrl);
      if (!base || !cfg.anonKey || !cfg.accessToken) return undefined;
      try {
        const res = await fetch(base + '/rest/v1/dih_storage?key=eq.' + encodeURIComponent(key) + '&select=payload', {
          method: 'GET',
          headers: {
            apikey: cfg.anonKey,
            Authorization: 'Bearer ' + cfg.accessToken
          }
        });
        if (!res.ok) return undefined;
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0] && rows[0].payload !== undefined) {
          statusState.state = 'synced';
          statusState.lastSyncAt = Date.now();
          return rows[0].payload;
        }
      } catch (_) {
        return undefined;
      }
    }
    return undefined;
  }

  /* ========================================================================
     API Pública (window.DihStorage)
     ======================================================================== */

  const DihStorage = {
    async init(config) {
      currentMode = loadPersistedMode();
      loadCloudSession();
      if (config) this.configure(config);
      await openDb();
      await refreshQueueCount();
      if (currentMode === 'local') {
        statusState.state = 'local';
      } else if (statusState.pendingQueue > 0) {
        statusState.state = 'pending';
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', () => {
          if (currentMode === 'cloud' && statusState.pendingQueue > 0) {
            this.flushCloudQueue().catch(() => {});
          }
        });
      }
      return this.syncStatus();
    },

    getMode() {
      return currentMode;
    },

    setMode(mode) {
      const next = VALID_MODES.includes(mode) ? mode : 'local';
      currentMode = next;
      try {
        localStorage.setItem(MODE_KEY, next);
      } catch (_) {}
      statusState.lastError = '';
      if (next === 'local') {
        statusState.state = 'local';
      } else if (next === 'lan') {
        statusState.state = runtimeConfig.lan.bridgeUrl && runtimeConfig.lan.bridgeToken ? 'synced' : 'unconfigured';
      } else {
        statusState.state = runtimeConfig.cloud.accessToken ? (statusState.pendingQueue > 0 ? 'pending' : 'synced') : 'unconfigured';
      }
      return currentMode;
    },

    configure(opts) {
      if (!opts || typeof opts !== 'object') return;
      if (opts.lan && typeof opts.lan === 'object') {
        if (opts.lan.bridgeUrl !== undefined) runtimeConfig.lan.bridgeUrl = normalizeUrl(opts.lan.bridgeUrl);
        if (opts.lan.bridgeToken !== undefined) runtimeConfig.lan.bridgeToken = String(opts.lan.bridgeToken || '').trim();
      }
      if (opts.cloud && typeof opts.cloud === 'object') {
        if (opts.cloud.provider === 'supabase' || opts.cloud.provider === 'gdrive') {
          runtimeConfig.cloud.provider = opts.cloud.provider;
        }
        if (opts.cloud.endpointUrl !== undefined) runtimeConfig.cloud.endpointUrl = normalizeUrl(opts.cloud.endpointUrl);
        if (opts.cloud.anonKey !== undefined) runtimeConfig.cloud.anonKey = String(opts.cloud.anonKey || '').trim();
        if (opts.cloud.email !== undefined) runtimeConfig.cloud.email = String(opts.cloud.email || '').trim().slice(0, 160);
        if (opts.cloud.accessToken !== undefined) {
          runtimeConfig.cloud.accessToken = String(opts.cloud.accessToken || '').trim();
          persistCloudSession();
        }
      }
    },

    async save(key, data) {
      const safeKey = sanitizeKey(key);
      if (!safeKey) throw new Error('Chave de armazenamento inválida.');
      const record = { key: safeKey, value: data, updatedAt: Date.now() };
      await idbPut(STORE_KV, record);

      if (currentMode === 'lan') {
        await lanSave(safeKey, data);
      } else if (currentMode === 'cloud') {
        const pushed = await cloudPushSingle(safeKey, 'save', data);
        if (!pushed) {
          await enqueueCloudOp(safeKey, 'save', data);
        }
      } else {
        statusState.state = 'local';
      }
      return true;
    },

    async load(key) {
      const safeKey = sanitizeKey(key);
      if (!safeKey) return null;

      if (currentMode === 'lan') {
        const remoteVal = await lanLoad(safeKey);
        if (remoteVal !== undefined) {
          await idbPut(STORE_KV, { key: safeKey, value: remoteVal, updatedAt: Date.now() });
          return remoteVal;
        }
      } else if (currentMode === 'cloud') {
        const cloudVal = await cloudLoadSingle(safeKey);
        if (cloudVal !== undefined) {
          await idbPut(STORE_KV, { key: safeKey, value: cloudVal, updatedAt: Date.now() });
          return cloudVal;
        }
      }

      const localRec = await idbGet(STORE_KV, safeKey);
      return localRec ? localRec.value : null;
    },

    async remove(key) {
      const safeKey = sanitizeKey(key);
      if (!safeKey) return false;
      await idbDelete(STORE_KV, safeKey);
      if (currentMode === 'cloud') {
        const pushed = await cloudPushSingle(safeKey, 'remove', null);
        if (!pushed) {
          await enqueueCloudOp(safeKey, 'remove', null);
        }
      }
      return true;
    },

    async flushCloudQueue() {
      const items = await refreshQueueCount();
      if (items.length === 0) {
        if (currentMode === 'cloud' && runtimeConfig.cloud.accessToken) {
          statusState.state = 'synced';
        }
        return { flushed: 0, remaining: 0 };
      }
      let flushed = 0;
      for (const item of items) {
        const ok = await cloudPushSingle(item.key, item.action, item.value);
        if (ok) {
          await idbDelete(STORE_QUEUE, item.id);
          flushed += 1;
        }
      }
      const left = await refreshQueueCount();
      statusState.state = left.length === 0 ? 'synced' : 'pending';
      return { flushed, remaining: left.length };
    },

    async signInCloud(credentials) {
      const cred = credentials || {};
      const provider = cred.provider === 'gdrive' ? 'gdrive' : 'supabase';
      runtimeConfig.cloud.provider = provider;

      if (provider === 'supabase') {
        const base = normalizeUrl(cred.endpointUrl || runtimeConfig.cloud.endpointUrl);
        const anonKey = String(cred.anonKey || runtimeConfig.cloud.anonKey || '').trim();
        const email = String(cred.email || '').trim();
        const password = String(cred.password || '');
        if (!base || !anonKey || !email || !password) {
          throw new Error('Informe URL do projeto Supabase, Anon Key, e-mail e senha.');
        }
        const res = await fetch(base + '/auth/v1/token?grant_type=password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey
          },
          body: JSON.stringify({ email, password })
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.access_token) {
          throw new Error(body.error_description || body.msg || 'Falha ao autenticar no Supabase (HTTP ' + res.status + ').');
        }
        runtimeConfig.cloud.endpointUrl = base;
        runtimeConfig.cloud.anonKey = anonKey;
        runtimeConfig.cloud.email = (body.user && body.user.email) || email;
        runtimeConfig.cloud.accessToken = body.access_token;
        persistCloudSession();
        statusState.state = statusState.pendingQueue > 0 ? 'pending' : 'synced';
        statusState.lastError = '';
        return this.getCloudSession();
      }

      // Google Drive API (OAuth access token informado pelo usuário)
      const accessToken = String(cred.password || cred.accessToken || '').trim();
      if (!accessToken) {
        throw new Error('Informe o OAuth Access Token do Google Drive (escopo drive.appdata).');
      }
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: 'Bearer ' + accessToken }
      });
      if (!infoRes.ok) {
        throw new Error('Token do Google Drive inválido ou expirado (HTTP ' + infoRes.status + ').');
      }
      const info = await infoRes.json().catch(() => ({}));
      runtimeConfig.cloud.email = String(info.email || cred.email || 'Google Drive').slice(0, 160);
      runtimeConfig.cloud.accessToken = accessToken;
      persistCloudSession();
      statusState.state = statusState.pendingQueue > 0 ? 'pending' : 'synced';
      statusState.lastError = '';
      return this.getCloudSession();
    },

    signOutCloud() {
      runtimeConfig.cloud.accessToken = '';
      runtimeConfig.cloud.email = '';
      try {
        localStorage.removeItem(CLOUD_SESSION_KEY);
      } catch (_) {}
      if (currentMode === 'cloud') {
        statusState.state = 'unconfigured';
      }
      return this.getCloudSession();
    },

    getCloudSession() {
      return {
        authenticated: Boolean(runtimeConfig.cloud.accessToken),
        provider: runtimeConfig.cloud.provider,
        email: runtimeConfig.cloud.email || ''
      };
    },

    syncStatus() {
      return {
        mode: currentMode,
        backend: useFallback ? 'localStorage' : 'IndexedDB',
        state: statusState.state,
        pendingQueue: statusState.pendingQueue,
        lastSyncAt: statusState.lastSyncAt,
        lastError: statusState.lastError,
        cloudAuthenticated: Boolean(runtimeConfig.cloud.accessToken),
        cloudProvider: runtimeConfig.cloud.provider,
        cloudEmail: runtimeConfig.cloud.email || ''
      };
    }
  };

  global.DihStorage = DihStorage;
})(typeof window !== 'undefined' ? window : globalThis);
