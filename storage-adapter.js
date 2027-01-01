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
      email: '',
      userId: ''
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

  const VALID_OAUTH_PROVIDERS = ['google', 'azure', 'apple'];
  const statusListeners = new Set();
  const authListeners = new Set();
  let autoSyncTimer = null;
  let pendingAutoSyncData = null;
  let supabaseClient = null;
  let supabaseClientSig = '';
  let supabaseAuthSub = null;

  function extractSupabaseProjectRef(urlStr) {
    try {
      const host = new URL(urlStr).hostname || '';
      const first = host.split('.')[0] || '';
      return first.replace(/[^a-zA-Z0-9_-]/g, '');
    } catch (_) {
      return '';
    }
  }

  function getSupabaseStorageKey(urlStr) {
    const ref = extractSupabaseProjectRef(urlStr || runtimeConfig.cloud.endpointUrl);
    return ref ? 'sb-' + ref + '-auth-token' : '';
  }

  function persistSupabaseTokenToLocalStorage(sessionObj) {
    const sbKey = getSupabaseStorageKey(runtimeConfig.cloud.endpointUrl);
    if (!sbKey || !sessionObj || !sessionObj.access_token) return;
    writeLocalJson(sbKey, sessionObj);
  }

  function loadSupabaseTokenFromLocalStorage() {
    const sbKey = getSupabaseStorageKey(runtimeConfig.cloud.endpointUrl);
    if (!sbKey) return null;
    const raw = readLocalJson(sbKey, null);
    if (raw && typeof raw === 'object' && typeof raw.access_token === 'string' && raw.access_token) {
      return raw;
    }
    return null;
  }

  function removeSupabaseTokenFromLocalStorage() {
    const sbKey = getSupabaseStorageKey(runtimeConfig.cloud.endpointUrl);
    try {
      if (sbKey) localStorage.removeItem(sbKey);
      if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number') {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && /^sb-[a-zA-Z0-9_-]+-auth-token$/.test(k)) {
            toRemove.push(k);
          }
        }
        for (const k of toRemove) {
          localStorage.removeItem(k);
        }
      }
    } catch (_) {}
  }

  function notifyStatusChange() {
    const snap = DihStorage.syncStatus();
    statusListeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (_) {}
    });
  }

  function notifyAuthChange(eventName, session) {
    const current = DihStorage.getSession();
    authListeners.forEach((fn) => {
      try {
        fn(eventName, current, session || null);
      } catch (_) {}
    });
  }

  function extractUserIdFromJwt(jwt) {
    try {
      const parts = String(jwt || '').split('.');
      if (parts.length < 2) return '';
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const json = JSON.parse(atob(padded));
      return json && typeof json.sub === 'string' ? json.sub.slice(0, 128) : '';
    } catch (_) {
      return '';
    }
  }

  function applySupabaseSession(session, eventName) {
    if (session && session.access_token) {
      runtimeConfig.cloud.provider = 'supabase';
      runtimeConfig.cloud.accessToken = String(session.access_token).slice(0, 2048);
      if (session.user && session.user.email) {
        runtimeConfig.cloud.email = String(session.user.email).slice(0, 160);
      }
      const uid = (session.user && session.user.id) || extractUserIdFromJwt(session.access_token);
      if (uid) {
        runtimeConfig.cloud.userId = String(uid).slice(0, 128);
      }
      persistCloudSession();
      persistSupabaseTokenToLocalStorage(session);
      if (currentMode !== 'cloud') {
        currentMode = 'cloud';
        try {
          localStorage.setItem(MODE_KEY, 'cloud');
        } catch (_) {}
      }
      statusState.state = statusState.pendingQueue > 0 ? 'pending' : 'synced';
      statusState.lastError = '';
      notifyStatusChange();
      notifyAuthChange(eventName || 'SIGNED_IN', session);
      return true;
    }
    if (eventName === 'SIGNED_OUT') {
      runtimeConfig.cloud.accessToken = '';
      runtimeConfig.cloud.email = '';
      runtimeConfig.cloud.userId = '';
      try {
        localStorage.removeItem(CLOUD_SESSION_KEY);
      } catch (_) {}
      removeSupabaseTokenFromLocalStorage();
      if (currentMode === 'cloud') {
        statusState.state = 'unconfigured';
      }
      notifyStatusChange();
      notifyAuthChange('SIGNED_OUT', null);
    }
    return false;
  }

  function getSupabaseClient() {
    const base = normalizeUrl(runtimeConfig.cloud.endpointUrl);
    const anonKey = String(runtimeConfig.cloud.anonKey || '').trim();
    if (!base || !anonKey) return null;
    const sdk = typeof global !== 'undefined' && global.supabase && typeof global.supabase.createClient === 'function'
      ? global.supabase
      : null;
    if (!sdk) return null;

    const sig = base + '::' + anonKey;
    if (supabaseClient && supabaseClientSig === sig) {
      return supabaseClient;
    }

    if (supabaseAuthSub && typeof supabaseAuthSub.unsubscribe === 'function') {
      try {
        supabaseAuthSub.unsubscribe();
      } catch (_) {}
      supabaseAuthSub = null;
    }

    const storageObj = typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined;
    supabaseClient = sdk.createClient(base, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: storageObj
      }
    });
    supabaseClientSig = sig;

    if (supabaseClient && supabaseClient.auth && typeof supabaseClient.auth.onAuthStateChange === 'function') {
      const subRes = supabaseClient.auth.onAuthStateChange((event, session) => {
        if (session && session.access_token) {
          applySupabaseSession(session, event);
          if (statusState.pendingQueue > 0) {
            DihStorage.flushCloudQueue().catch(() => {});
          }
        } else if (event === 'SIGNED_OUT') {
          applySupabaseSession(null, 'SIGNED_OUT');
        }
      });
      supabaseAuthSub = subRes && subRes.data ? subRes.data.subscription : null;
    }

    return supabaseClient;
  }

  function hasOAuthParamsInUrl() {
    if (typeof window === 'undefined' || !window.location) return false;
    const hash = String(window.location.hash || '');
    const search = String(window.location.search || '');
    return hash.includes('access_token=') || hash.includes('refresh_token=') || search.includes('code=');
  }

  function cleanOAuthUrlParams() {
    if (typeof window === 'undefined' || !window.location || !window.history || typeof window.history.replaceState !== 'function') {
      return;
    }
    if (!hasOAuthParamsInUrl()) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    const cleanSearch = url.searchParams.toString();
    const nextUrl = url.pathname + (cleanSearch ? '?' + cleanSearch : '');
    window.history.replaceState({}, document.title, nextUrl);
  }

  async function captureOAuthCallbackFallback() {
    if (typeof window === 'undefined' || !window.location) return false;
    const hash = String(window.location.hash || '');
    if (!hash.includes('access_token=')) return false;

    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    if (!accessToken) return false;

    const refreshToken = params.get('refresh_token') || '';
    const expiresIn = Number(params.get('expires_in') || 3600);
    const tokenType = params.get('token_type') || 'bearer';

    runtimeConfig.cloud.provider = 'supabase';
    runtimeConfig.cloud.accessToken = String(accessToken).slice(0, 2048);

    let userObj = null;
    const base = normalizeUrl(runtimeConfig.cloud.endpointUrl);
    if (base && runtimeConfig.cloud.anonKey) {
      try {
        const res = await fetch(base + '/auth/v1/user', {
          method: 'GET',
          headers: {
            apikey: runtimeConfig.cloud.anonKey,
            Authorization: 'Bearer ' + runtimeConfig.cloud.accessToken
          }
        });
        if (res.ok) {
          userObj = await res.json().catch(() => null);
          if (userObj && userObj.email) {
            runtimeConfig.cloud.email = String(userObj.email).slice(0, 160);
          }
        }
      } catch (_) {}
    }

    const sessionPayload = {
      access_token: runtimeConfig.cloud.accessToken,
      refresh_token: refreshToken,
      token_type: tokenType,
      expires_in: expiresIn,
      expires_at: Math.floor(Date.now() / 1000) + (Number.isFinite(expiresIn) ? expiresIn : 3600),
      user: userObj || (runtimeConfig.cloud.email ? { email: runtimeConfig.cloud.email } : null)
    };

    applySupabaseSession(sessionPayload, 'SIGNED_IN');
    cleanOAuthUrlParams();
    return true;
  }

  const DihStorage = {
    async init(config) {
      currentMode = loadPersistedMode();
      loadCloudSession();
      if (config) this.configure(config);
      await openDb();
      await refreshQueueCount();

      // 1) Inicializa cliente Supabase (persistSession + autoRefreshToken + detectSessionInUrl)
      //    e executa getSession() + onAuthStateChange() ANTES de qualquer limpeza de hash/search.
      let capturedOAuth = false;
      const client = getSupabaseClient();
      if (client && client.auth && typeof client.auth.getSession === 'function') {
        try {
          const res = await client.auth.getSession();
          const session = res && res.data ? res.data.session : null;
          if (session && session.access_token) {
            applySupabaseSession(session, 'INITIAL_SESSION');
            capturedOAuth = true;
            cleanOAuthUrlParams();
          }
        } catch (_) {}
      }

      // 2) Fallback: se ainda houver #access_token na URL (ex.: CDN offline), captura manualmente e persiste sb-<ref>-auth-token
      if (!capturedOAuth && hasOAuthParamsInUrl()) {
        capturedOAuth = await captureOAuthCallbackFallback();
      }

      // 3) Restaura chave padrão sb-<ref>-auth-token do localStorage se existir
      if (!runtimeConfig.cloud.accessToken) {
        const storedSb = loadSupabaseTokenFromLocalStorage();
        if (storedSb && storedSb.access_token) {
          applySupabaseSession(storedSb, 'INITIAL_SESSION');
        }
      }

      if (currentMode === 'local') {
        statusState.state = 'local';
      } else if (statusState.pendingQueue > 0) {
        statusState.state = 'pending';
      } else if (currentMode === 'cloud' && runtimeConfig.cloud.accessToken) {
        statusState.state = 'synced';
      }
      if (capturedOAuth && statusState.pendingQueue > 0) {
        this.flushCloudQueue().catch(() => {});
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', () => {
          if (currentMode === 'cloud' && statusState.pendingQueue > 0) {
            this.flushCloudQueue().catch(() => {});
          }
          notifyStatusChange();
        });
        window.addEventListener('offline', () => {
          if (currentMode === 'cloud') {
            statusState.state = 'offline';
            notifyStatusChange();
          }
        });
      }
      notifyStatusChange();
      return this.syncStatus();
    },

    onStatusChange(listener) {
      if (typeof listener !== 'function') return () => {};
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },

    onAuthStateChange(listener) {
      if (typeof listener !== 'function') return () => {};
      authListeners.add(listener);
      return () => authListeners.delete(listener);
    },

    getSupabaseClient() {
      return getSupabaseClient();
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
      notifyStatusChange();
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
        const rawUrl = opts.cloud.supabaseUrl !== undefined ? opts.cloud.supabaseUrl : opts.cloud.endpointUrl;
        const rawKey = opts.cloud.supabaseAnonKey !== undefined ? opts.cloud.supabaseAnonKey : opts.cloud.anonKey;
        if (rawUrl !== undefined) runtimeConfig.cloud.endpointUrl = normalizeUrl(rawUrl);
        if (rawKey !== undefined) runtimeConfig.cloud.anonKey = String(rawKey || '').trim();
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
      notifyStatusChange();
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
      notifyStatusChange();
      return true;
    },

    autoSyncConversation(data, options) {
      const opts = options || {};
      const delayMs = Number.isFinite(Number(opts.debounceMs)) ? Math.max(0, Number(opts.debounceMs)) : 2000;
      const syncKey = sanitizeKey(opts.key || 'dih_autosync_snapshot');
      pendingAutoSyncData = stripSecretsDeep(data);

      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
      }

      return new Promise((resolve) => {
        autoSyncTimer = setTimeout(async () => {
          autoSyncTimer = null;
          const payload = pendingAutoSyncData;
          pendingAutoSyncData = null;
          if (!payload) {
            resolve({ ok: false, state: statusState.state });
            return;
          }

          // Sempre mantém cópia local no IndexedDB
          await idbPut(STORE_KV, { key: syncKey, value: payload, updatedAt: Date.now() });

          if (currentMode === 'cloud' && runtimeConfig.cloud.accessToken) {
            const pushed = await cloudPushSingle(syncKey, 'save', payload);
            if (!pushed) {
              await enqueueCloudOp(syncKey, 'save', payload);
            }
          } else if (currentMode === 'lan' && runtimeConfig.lan.bridgeUrl && runtimeConfig.lan.bridgeToken) {
            await lanSave(syncKey, payload);
          }

          notifyStatusChange();
          resolve({ ok: statusState.state === 'synced' || statusState.state === 'local', state: statusState.state });
        }, delayMs);
      });
    },

    async flushCloudQueue() {
      const items = await refreshQueueCount();
      if (items.length === 0) {
        if (currentMode === 'cloud' && runtimeConfig.cloud.accessToken) {
          statusState.state = 'synced';
        }
        notifyStatusChange();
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
      notifyStatusChange();
      return { flushed, remaining: left.length };
    },

    async signInWithProvider(provider, options) {
      const cleanProvider = String(provider || '').toLowerCase().trim();
      if (!VALID_OAUTH_PROVIDERS.includes(cleanProvider)) {
        throw new Error('Provedor OAuth não suportado. Use: google, azure (Microsoft) ou apple.');
      }
      const opts = options || {};
      const base = normalizeUrl(opts.supabaseUrl || opts.endpointUrl || runtimeConfig.cloud.endpointUrl);
      const anonKey = String(opts.supabaseAnonKey || opts.anonKey || runtimeConfig.cloud.anonKey || '').trim();
      if (!base || !anonKey) {
        throw new Error('Informe a URL do projeto Supabase e a Anon Key antes de entrar com ' + cleanProvider + '.');
      }

      runtimeConfig.cloud.provider = 'supabase';
      runtimeConfig.cloud.endpointUrl = base;
      runtimeConfig.cloud.anonKey = anonKey;

      const redirectTo =
        opts.redirectTo ||
        (typeof window !== 'undefined' && window.location
          ? window.location.origin + window.location.pathname
          : '');

      const authUrl =
        base +
        '/auth/v1/authorize?provider=' +
        encodeURIComponent(cleanProvider) +
        (redirectTo ? '&redirect_to=' + encodeURIComponent(redirectTo) : '') +
        (cleanProvider === 'azure' ? '&scopes=email' : '');

      if (opts.dryRun) {
        return { provider: cleanProvider, authUrl };
      }

      // Usa cliente oficial Supabase se carregado (garante PKCE/implicit + persistSession)
      const client = getSupabaseClient();
      if (client && client.auth && typeof client.auth.signInWithOAuth === 'function') {
        const { data, error } = await client.auth.signInWithOAuth({
          provider: cleanProvider,
          options: {
            redirectTo: redirectTo || undefined,
            scopes: cleanProvider === 'azure' ? 'email' : undefined
          }
        });
        if (error) {
          throw new Error(error.message || 'Falha ao iniciar OAuth no Supabase.');
        }
        return { provider: cleanProvider, authUrl: (data && data.url) || authUrl };
      }

      if (typeof window !== 'undefined' && window.location) {
        window.location.assign(authUrl);
      }
      return { provider: cleanProvider, authUrl };
    },

    async signInWithEmail(email, password, options) {
      const opts = options || {};
      return this.signInCloud({
        provider: 'supabase',
        endpointUrl: opts.supabaseUrl || opts.endpointUrl || runtimeConfig.cloud.endpointUrl,
        anonKey: opts.supabaseAnonKey || opts.anonKey || runtimeConfig.cloud.anonKey,
        email,
        password
      });
    },

    async signInCloud(credentials) {
      const cred = credentials || {};
      const provider = cred.provider === 'gdrive' ? 'gdrive' : 'supabase';
      runtimeConfig.cloud.provider = provider;

      if (provider === 'supabase') {
        const base = normalizeUrl(cred.supabaseUrl || cred.endpointUrl || runtimeConfig.cloud.endpointUrl);
        const anonKey = String(cred.supabaseAnonKey || cred.anonKey || runtimeConfig.cloud.anonKey || '').trim();
        const email = String(cred.email || '').trim();
        const password = String(cred.password || '');
        if (!base || !anonKey || !email || !password) {
          throw new Error('Informe URL do projeto Supabase, Anon Key, e-mail e senha.');
        }

        runtimeConfig.cloud.endpointUrl = base;
        runtimeConfig.cloud.anonKey = anonKey;

        const client = getSupabaseClient();
        if (client && client.auth && typeof client.auth.signInWithPassword === 'function') {
          const { data, error } = await client.auth.signInWithPassword({ email, password });
          if (error || !data || !data.session) {
            throw new Error((error && error.message) || 'Falha ao autenticar no Supabase.');
          }
          applySupabaseSession(data.session, 'SIGNED_IN');
          return this.getSession();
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
        applySupabaseSession(body, 'SIGNED_IN');
        return this.getSession();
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
      notifyStatusChange();
      return this.getSession();
    },

    async signOut() {
      const client = getSupabaseClient();
      if (client && client.auth && typeof client.auth.signOut === 'function') {
        try {
          await client.auth.signOut();
        } catch (_) {}
      } else {
        const cfg = runtimeConfig.cloud;
        if (cfg.provider === 'supabase' && cfg.endpointUrl && cfg.anonKey && cfg.accessToken) {
          try {
            await fetch(cfg.endpointUrl + '/auth/v1/logout', {
              method: 'POST',
              headers: {
                apikey: cfg.anonKey,
                Authorization: 'Bearer ' + cfg.accessToken
              }
            });
          } catch (_) {}
        }
      }
      return this.signOutCloud();
    },

    signOutCloud() {
      runtimeConfig.cloud.accessToken = '';
      runtimeConfig.cloud.email = '';
      runtimeConfig.cloud.userId = '';
      try {
        localStorage.removeItem(CLOUD_SESSION_KEY);
      } catch (_) {}
      removeSupabaseTokenFromLocalStorage();
      if (currentMode === 'cloud') {
        statusState.state = 'unconfigured';
      }
      notifyStatusChange();
      notifyAuthChange('SIGNED_OUT', null);
      return this.getSession();
    },

    getSession() {
      const uid = runtimeConfig.cloud.userId || extractUserIdFromJwt(runtimeConfig.cloud.accessToken);
      if (uid && !runtimeConfig.cloud.userId) runtimeConfig.cloud.userId = uid;
      return {
        authenticated: Boolean(runtimeConfig.cloud.accessToken),
        provider: runtimeConfig.cloud.provider,
        email: runtimeConfig.cloud.email || '',
        userId: runtimeConfig.cloud.userId || '',
        mode: currentMode
      };
    },

    getCloudSession() {
      return this.getSession();
    },

    async uploadMediaBlob(blob, filename, options) {
      const cfg = runtimeConfig.cloud;
      if (!blob || cfg.provider !== 'supabase' || !cfg.accessToken) return null;
      const base = normalizeUrl(cfg.endpointUrl);
      if (!base || !cfg.anonKey) return null;

      const userId = cfg.userId || extractUserIdFromJwt(cfg.accessToken);
      if (!userId) return null;
      cfg.userId = userId;

      const bucket = (options && options.bucket) || 'dih-media';
      const safeName = String(filename || ('media-' + Date.now() + '.bin'))
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);
      const storagePath = userId + '/' + Date.now() + '_' + safeName;
      const contentType = blob.type || (options && options.contentType) || 'application/octet-stream';

      const client = getSupabaseClient();
      if (client && client.storage && typeof client.storage.from === 'function') {
        const { error } = await client.storage
          .from(bucket)
          .upload(storagePath, blob, { contentType, upsert: true });
        if (error) {
          throw new Error(error.message || 'Falha no upload para Supabase Storage.');
        }
        return { bucket, storagePath };
      }

      const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(base + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodedPath, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: 'Bearer ' + cfg.accessToken,
          'Content-Type': contentType,
          'x-upsert': 'true'
        },
        body: blob
      });
      if (!res.ok) {
        throw new Error('Supabase Storage HTTP ' + res.status);
      }
      return { bucket, storagePath };
    },

    async getSignedMediaUrl(storagePath, expiresInSec, options) {
      const cfg = runtimeConfig.cloud;
      const cleanPath = String(storagePath || '').trim().replace(/^\/+/, '');
      if (!cleanPath || cfg.provider !== 'supabase' || !cfg.accessToken) return null;
      const base = normalizeUrl(cfg.endpointUrl);
      if (!base || !cfg.anonKey) return null;

      const bucket = (options && options.bucket) || 'dih-media';
      const ttl = Math.min(86400, Math.max(60, Number(expiresInSec) || 3600));

      const client = getSupabaseClient();
      if (client && client.storage && typeof client.storage.from === 'function') {
        const { data, error } = await client.storage
          .from(bucket)
          .createSignedUrl(cleanPath, ttl);
        if (!error && data && data.signedUrl) {
          return data.signedUrl;
        }
      }

      const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(base + '/storage/v1/object/sign/' + encodeURIComponent(bucket) + '/' + encodedPath, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          Authorization: 'Bearer ' + cfg.accessToken,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ expiresIn: ttl })
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      const signedPath = body && (body.signedURL || body.signedUrl);
      if (!signedPath) return null;
      if (/^https?:\/\//i.test(signedPath)) return signedPath;
      return base + '/storage/v1' + (signedPath.startsWith('/') ? signedPath : '/' + signedPath);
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
