import admin from 'firebase-admin';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const COLLECTION = 'dih_sync';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

function redactSecrets(input) {
  return String(input || '')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(refresh_token|client_secret|access_token)=[^&\s]+/gi, '$1=[REDACTED]');
}

function getEnv(name, required = true) {
  const val = (process.env[name] || '').trim();
  if (required && !val) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return val;
}

const DRIVE_ROOT_FOLDER_NAME = 'Dih Agents - Anexos';

async function getGoogleOAuthAccessToken() {
  const clientId = getEnv('GOOGLE_CLIENT_ID', false);
  const clientSecret = getEnv('GOOGLE_CLIENT_SECRET', false);
  const refreshToken = getEnv('GOOGLE_REFRESH_TOKEN', false);
  if (!clientId || !clientSecret || !refreshToken) {
    console.log('Sync Gmail/Drive em segundo plano ignorado: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ou GOOGLE_REFRESH_TOKEN não configurados.');
    return null;
  }
  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Falha ao renovar access_token Google (${res.status}): ${errTxt.slice(0, 180)}`);
  }
  const data = await res.json();
  return data?.access_token ? String(data.access_token) : null;
}

async function googleRestFetch(accessToken, url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Google API HTTP ${res.status}: ${txt.slice(0, 180)}`);
  }
  return await res.json();
}

function decodeBase64UrlToText(b64url) {
  if (!b64url) return '';
  try {
    const normalized = String(b64url).replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(normalized, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function extractGmailBodyTextServer(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64UrlToText(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const txt = extractGmailBodyTextServer(part);
      if (txt) return txt;
    }
  }
  if (payload.body?.data) {
    return decodeBase64UrlToText(payload.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function collectGmailAttachmentsServer(payload, acc = []) {
  if (!payload || typeof payload !== 'object') return acc;
  const filename = String(payload.filename || '').trim();
  const mimeType = String(payload.mimeType || '').toLowerCase();
  const attachmentId = payload.body?.attachmentId || '';
  if (filename && attachmentId && (mimeType === 'application/pdf' || mimeType.startsWith('image/'))) {
    acc.push({ filename, mimeType, attachmentId });
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) collectGmailAttachmentsServer(part, acc);
  }
  return acc;
}

async function fetchGmailBatchPageServer(accessToken, labelIds, { pageToken = '', maxResults = 50, query = '' } = {}) {
  const safeMax = Math.max(1, Math.min(50, Number(maxResults) || 50));
  const cleanLabels = Array.isArray(labelIds) ? labelIds.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const cleanQuery = String(query || '').trim();

  if (cleanLabels.length === 0) {
    if (!cleanQuery) return { messages: [], nextPageToken: '' };
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(cleanQuery)}&maxResults=${safeMax}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await googleRestFetch(accessToken, url);
    return {
      messages: Array.isArray(res?.messages) ? res.messages : [],
      nextPageToken: res?.nextPageToken ? String(res.nextPageToken) : ''
    };
  }

  if (cleanLabels.length === 1) {
    const labelId = cleanLabels[0];
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=${encodeURIComponent(labelId)}&maxResults=${safeMax}${cleanQuery ? `&q=${encodeURIComponent(cleanQuery)}` : ''}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await googleRestFetch(accessToken, url);
    return {
      messages: Array.isArray(res?.messages) ? res.messages : [],
      nextPageToken: res?.nextPageToken ? String(res.nextPageToken) : ''
    };
  }

  // Multi-label cursor format: "l:<idx>:<rawPageToken>"
  let labelIdx = 0;
  let rawToken = '';
  const m = String(pageToken || '').match(/^l:(\d+):(.*)$/);
  if (m) {
    labelIdx = Math.min(cleanLabels.length - 1, Math.max(0, Number(m[1]) || 0));
    rawToken = m[2] || '';
  }
  const labelId = cleanLabels[labelIdx];
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=${encodeURIComponent(labelId)}&maxResults=${safeMax}${cleanQuery ? `&q=${encodeURIComponent(cleanQuery)}` : ''}${rawToken ? `&pageToken=${encodeURIComponent(rawToken)}` : ''}`;
  const res = await googleRestFetch(accessToken, url);
  let nextCursor = '';
  if (res?.nextPageToken) {
    nextCursor = `l:${labelIdx}:${res.nextPageToken}`;
  } else if (labelIdx + 1 < cleanLabels.length) {
    nextCursor = `l:${labelIdx + 1}:`;
  }
  return {
    messages: Array.isArray(res?.messages) ? res.messages : [],
    nextPageToken: nextCursor
  };
}

async function ensureDriveFolderPathServer(accessToken, segments) {
  let parentId = 'root';
  for (const rawSeg of segments) {
    const segName = String(rawSeg || '').trim();
    if (!segName) continue;
    const safeName = segName.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and '${parentId}' in parents and trashed = false`
    );
    const searchRes = await googleRestFetch(
      accessToken,
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`
    );
    if (Array.isArray(searchRes?.files) && searchRes.files.length > 0) {
      parentId = searchRes.files[0].id;
      continue;
    }
    const created = await googleRestFetch(
      accessToken,
      'https://www.googleapis.com/drive/v3/files?fields=id,name',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: segName,
          mimeType: 'application/vnd.google-apps.folder',
          parents: parentId === 'root' ? undefined : [parentId]
        })
      }
    );
    if (!created?.id) throw new Error(`Falha ao criar pasta "${segName}" no Drive.`);
    parentId = created.id;
  }
  return parentId;
}

async function uploadBinaryToDriveServer(accessToken, { folderId, filename, mimeType, buffer }) {
  const metadata = { name: filename, parents: [folderId] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), filename);
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,mimeType',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form
    }
  );
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Upload Drive falhou (${res.status}): ${errTxt.slice(0, 160)}`);
  }
  return await res.json();
}

function parseJsonObjectSafe(rawText) {
  const s = String(rawText || '').trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    return null;
  }
}

async function runBackgroundGmailDriveSync(wsRef, syncId, accessToken, genAI) {
  if (!accessToken) return;
  const gmailSettingsRef = wsRef.collection('settings').doc('gmail');
  const gmailSnap = await gmailSettingsRef.get();
  const cfg = gmailSnap.exists ? (gmailSnap.data() || {}) : {};

  const purchaseLabels = Array.isArray(cfg.purchaseLabelIds) ? cfg.purchaseLabelIds.filter(Boolean) : [];
  const billsLabels = Array.isArray(cfg.billsLabelIds) ? cfg.billsLabelIds.filter(Boolean) : [];
  const receiptsLabels = Array.isArray(cfg.receiptsLabelIds) ? cfg.receiptsLabelIds.filter(Boolean) : [];

  const cursorUpdates = {};
  const summary = { purchases: 0, bills: 0, receipts: 0 };

  // 1. Compras (1 lote de até 50 e-mails via cursor)
  if (purchaseLabels.length > 0) {
    try {
      const page = await fetchGmailBatchPageServer(accessToken, purchaseLabels, {
        pageToken: String(cfg.purchasesLastPageToken || ''),
        maxResults: 50
      });
      const colRef = wsRef.collection('purchases');
      const existingSnap = await colRef.get();
      const processedIds = new Set();
      existingSnap.forEach((doc) => {
        const d = doc.data() || {};
        if (d.sourceEmailId) processedIds.add(String(d.sourceEmailId).trim());
        if (d.gmailMessageId) processedIds.add(String(d.gmailMessageId).trim());
      });
      const newRefs = page.messages.filter((r) => r?.id && !processedIds.has(String(r.id).trim()));
      if (newRefs.length > 0 && genAI) {
        const emails = [];
        for (const ref of newRefs) {
          try {
            const full = await googleRestFetch(accessToken, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`);
            const headers = Array.isArray(full?.payload?.headers) ? full.payload.headers : [];
            const getH = (n) => (headers.find((h) => String(h.name || '').toLowerCase() === n) || {}).value || '';
            emails.push({
              messageId: full.id,
              from: getH('from'),
              date: getH('date'),
              subject: getH('subject'),
              snippet: String(full.snippet || '').slice(0, 260),
              body: extractGmailBodyTextServer(full?.payload).slice(0, 900)
            });
          } catch {}
        }
        if (emails.length > 0) {
          const model = genAI.getGenerativeModel({
            model: DEFAULT_MODEL,
            systemInstruction: 'Você é um extrator preciso de pedidos e compras de e-mail. Retorne exclusivamente JSON válido, sem markdown.'
          });
          const prompt = [
            'Extraia SOMENTE compras, pedidos, faturas pagas ou avisos reais de envio/rastreio.',
            'Retorne JSON: {"purchases":[{"messageId":"","store":"","item":"","price":0,"status":"pendente|postado|em_transito|saiu_para_entrega|entregue","trackingCode":"","eta":"","lastEvent":"","lastPurchaseDate":"YYYY-MM-DD"}]}',
            'E-MAILS:',
            JSON.stringify(emails)
          ].join('\n');
          const resAi = await model.generateContent(prompt);
          const parsed = parseJsonObjectSafe(resAi.response.text());
          const extracted = Array.isArray(parsed?.purchases) ? parsed.purchases : [];
          for (const p of extracted) {
            const itemName = String(p?.item || '').trim();
            const msgId = String(p?.messageId || '').trim();
            if (!itemName || (msgId && processedIds.has(msgId))) continue;
            const now = Date.now();
            const docId = `pur_${now}_${Math.random().toString(36).slice(2, 7)}`;
            await colRef.doc(docId).set({
              item: itemName,
              store: String(p.store || '').trim(),
              price: Number(p.price) > 0 ? Number(p.price) : 0,
              status: String(p.status || 'pendente').trim(),
              trackingCode: String(p.trackingCode || '').trim(),
              eta: String(p.eta || '').trim(),
              lastEvent: String(p.lastEvent || '').trim(),
              ...( /^\d{4}-\d{2}-\d{2}$/.test(String(p.lastPurchaseDate || '')) ? { lastPurchaseDate: String(p.lastPurchaseDate) } : {} ),
              ...(msgId ? { sourceEmailId: msgId, gmailMessageId: msgId } : {}),
              source: 'gmail_bg_actions',
              createdAt: now,
              updatedAt: now
            }, { merge: true });
            if (msgId) processedIds.add(msgId);
            summary.purchases++;
          }
        }
      }
      cursorUpdates.purchasesLastPageToken = page.nextPageToken || '';
      cursorUpdates.purchasesSyncStatus = page.nextPageToken ? 'em_andamento' : 'concluido';
    } catch (err) {
      console.warn(`[${syncId}] Aviso sync Gmail compras:`, redactSecrets(err?.message || err));
    }
  }

  // 2. Contas / Boletos (1 lote de até 50 e-mails via cursor)
  if (billsLabels.length > 0) {
    try {
      const page = await fetchGmailBatchPageServer(accessToken, billsLabels, {
        pageToken: String(cfg.billsLastPageToken || ''),
        maxResults: 50
      });
      const colRef = wsRef.collection('bills');
      const existingSnap = await colRef.get();
      const processedIds = new Set();
      existingSnap.forEach((doc) => {
        const d = doc.data() || {};
        if (d.sourceEmailId) processedIds.add(String(d.sourceEmailId).trim());
      });
      const newRefs = page.messages.filter((r) => r?.id && !processedIds.has(String(r.id).trim()));
      if (newRefs.length > 0 && genAI) {
        const emails = [];
        for (const ref of newRefs) {
          try {
            const full = await googleRestFetch(accessToken, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`);
            const headers = Array.isArray(full?.payload?.headers) ? full.payload.headers : [];
            const getH = (n) => (headers.find((h) => String(h.name || '').toLowerCase() === n) || {}).value || '';
            emails.push({
              messageId: full.id,
              from: getH('from'),
              date: getH('date'),
              subject: getH('subject'),
              snippet: String(full.snippet || '').slice(0, 260),
              body: extractGmailBodyTextServer(full?.payload).slice(0, 1000)
            });
          } catch {}
        }
        if (emails.length > 0) {
          const model = genAI.getGenerativeModel({
            model: DEFAULT_MODEL,
            systemInstruction: 'Você é um extrator preciso de contas e boletos de e-mail. Retorne exclusivamente JSON válido, sem markdown.'
          });
          const prompt = [
            'Extraia SOMENTE contas a pagar, faturas, boletos ou cobranças reais.',
            'Retorne JSON: {"bills":[{"messageId":"","beneficiary":"","description":"","amount":0,"dueDate":"YYYY-MM-DD","status":"pendente|pago|atrasado","barcode":""}]}',
            'E-MAILS:',
            JSON.stringify(emails)
          ].join('\n');
          const resAi = await model.generateContent(prompt);
          const parsed = parseJsonObjectSafe(resAi.response.text());
          const extracted = Array.isArray(parsed?.bills) ? parsed.bills : [];
          for (const b of extracted) {
            const beneficiary = String(b?.beneficiary || '').trim();
            const description = String(b?.description || '').trim();
            const msgId = String(b?.messageId || '').trim();
            if ((!beneficiary && !description) || (msgId && processedIds.has(msgId))) continue;
            const now = Date.now();
            const docId = `bill_${now}_${Math.random().toString(36).slice(2, 7)}`;
            await colRef.doc(docId).set({
              beneficiary: beneficiary || 'Conta',
              description,
              amount: Number(b.amount) >= 0 ? Number(b.amount) : 0,
              dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || '')) ? String(b.dueDate) : '',
              status: String(b.status || 'pendente').trim(),
              barcode: String(b.barcode || '').trim(),
              sourceEmailId: msgId,
              source: 'gmail_bg_actions',
              createdAt: now,
              updatedAt: now
            }, { merge: true });
            if (msgId) processedIds.add(msgId);
            summary.bills++;
          }
        }
      }
      cursorUpdates.billsLastPageToken = page.nextPageToken || '';
      cursorUpdates.billsSyncStatus = page.nextPageToken ? 'em_andamento' : 'concluido';
    } catch (err) {
      console.warn(`[${syncId}] Aviso sync Gmail contas:`, redactSecrets(err?.message || err));
    }
  }

  // 3. Comprovantes com anexos para o Google Drive (1 lote de até 50 e-mails via cursor + has:attachment)
  if (receiptsLabels.length > 0) {
    try {
      const page = await fetchGmailBatchPageServer(accessToken, receiptsLabels, {
        pageToken: String(cfg.receiptsLastPageToken || ''),
        maxResults: 50,
        query: 'has:attachment'
      });
      const colRef = wsRef.collection('receipt_backups');
      const existingSnap = await colRef.get();
      const backedUpKeys = new Set();
      existingSnap.forEach((doc) => {
        const d = doc.data() || {};
        if (d.sourceEmailId && d.filename) {
          backedUpKeys.add(`${String(d.sourceEmailId).trim()}::${String(d.filename).trim().toLowerCase()}`);
        }
      });
      const folderCache = new Map();
      for (const ref of page.messages) {
        if (!ref?.id) continue;
        try {
          const full = await googleRestFetch(accessToken, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`);
          const attachments = collectGmailAttachmentsServer(full?.payload);
          if (attachments.length === 0) continue;
          const dt = new Date(Number(full.internalDate) || Date.now());
          const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          const folderPath = `${DRIVE_ROOT_FOLDER_NAME}/Comprovantes/${ym}`;
          for (const att of attachments) {
            const dedupKey = `${String(ref.id).trim()}::${att.filename.toLowerCase()}`;
            if (backedUpKeys.has(dedupKey)) continue;
            const attRes = await googleRestFetch(
              accessToken,
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}/attachments/${encodeURIComponent(att.attachmentId)}`
            );
            if (!attRes?.data) continue;
            const buffer = Buffer.from(String(attRes.data).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
            let folderId = folderCache.get(ym);
            if (!folderId) {
              folderId = await ensureDriveFolderPathServer(accessToken, [DRIVE_ROOT_FOLDER_NAME, 'Comprovantes', ym]);
              folderCache.set(ym, folderId);
            }
            const driveFile = await uploadBinaryToDriveServer(accessToken, {
              folderId,
              filename: att.filename,
              mimeType: att.mimeType,
              buffer
            });
            const now = Date.now();
            const docId = `rcp_${now}_${Math.random().toString(36).slice(2, 7)}`;
            await colRef.doc(docId).set({
              sourceEmailId: String(ref.id).trim(),
              filename: att.filename,
              driveFileId: driveFile.id || '',
              driveUrl: driveFile.webViewLink || (driveFile.id ? `https://drive.google.com/file/d/${driveFile.id}/view` : ''),
              folderPath,
              mimeType: att.mimeType,
              source: 'gmail_bg_actions',
              createdAt: now
            }, { merge: true });
            backedUpKeys.add(dedupKey);
            summary.receipts++;
          }
        } catch {}
      }
      cursorUpdates.receiptsLastPageToken = page.nextPageToken || '';
      cursorUpdates.receiptsSyncStatus = page.nextPageToken ? 'em_andamento' : 'concluido';
    } catch (err) {
      console.warn(`[${syncId}] Aviso sync Gmail comprovantes:`, redactSecrets(err?.message || err));
    }
  }

  if (Object.keys(cursorUpdates).length > 0) {
    cursorUpdates.updatedAt = Date.now();
    await gmailSettingsRef.set(cursorUpdates, { merge: true });
    console.log(`[${syncId}] Sync Gmail/Drive (1 lote): compras=${summary.purchases}, contas=${summary.bills}, comprovantes=${summary.receipts}.`);
  }
}

function initAdmin() {
  const rawSa = getEnv('FIREBASE_SERVICE_ACCOUNT', true);
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawSa);
  } catch (err) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido.');
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  return admin.firestore();
}

function initWebPush() {
  const publicKey = getEnv('VAPID_PUBLIC_KEY', false);
  const privateKey = getEnv('VAPID_PRIVATE_KEY', false);
  if (!publicKey || !privateKey) {
    console.log('VAPID keys ausentes: notificações push serão ignoradas.');
    return false;
  }
  webpush.setVapidDetails(
    'mailto:diegodeoliveiraazevedo-boop@users.noreply.github.com',
    publicKey,
    privateKey
  );
  return true;
}

function isRoutineDue(routine, nowMs) {
  if (!routine || routine.enabled === false || routine.status === 'paused') {
    return false;
  }
  if (typeof routine.nextRunAt === 'number' && routine.nextRunAt > nowMs) {
    return false;
  }
  const intervalMin = Number(routine.intervalMinutes || 0);
  if (intervalMin > 0 && typeof routine.lastRunAt === 'number') {
    return nowMs - routine.lastRunAt >= intervalMin * 60 * 1000;
  }
  return true;
}

async function sendPushToWorkspace(workspaceRef, pushEnabled, title, body, url = './') {
  if (!pushEnabled) return;
  const subsSnap = await workspaceRef.collection('push_subscriptions').get();
  if (subsSnap.empty) return;

  const payload = JSON.stringify({
    title,
    body: String(body || '').slice(0, 220),
    url
  });

  await Promise.all(
    subsSnap.docs.map(async (doc) => {
      const sub = doc.data();
      if (!sub || !sub.endpoint) return;
      try {
        await webpush.sendNotification(sub, payload);
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await doc.ref.delete().catch(() => {});
        } else {
          console.warn('Falha ao enviar push:', redactSecrets(err?.message || err));
        }
      }
    })
  );
}

async function main() {
  const geminiKey = getEnv('GEMINI_API_KEY', true);
  const db = initAdmin();
  const pushEnabled = initWebPush();
  const genAI = new GoogleGenerativeAI(geminiKey);
  const nowMs = Date.now();

  let googleAccessToken = null;
  try {
    googleAccessToken = await getGoogleOAuthAccessToken();
  } catch (oauthErr) {
    console.warn('Aviso OAuth Google (sync em segundo plano ignorado):', redactSecrets(oauthErr?.message || oauthErr));
  }

  const workspacesSnap = await db.collection(COLLECTION).get();
  if (workspacesSnap.empty) {
    console.log('Nenhum workspace encontrado em dih_sync.');
    return;
  }

  let executed = 0;

  for (const wsDoc of workspacesSnap.docs) {
    const syncId = wsDoc.id;
    const wsRef = wsDoc.ref;
    const wsData = wsDoc.data() || {};
    const agents = Array.isArray(wsData.agents) ? wsData.agents : [];

    // Optional: Background paginated Gmail/Drive sync (1 batch per run when OAuth secrets are configured)
    if (googleAccessToken) {
      await runBackgroundGmailDriveSync(wsRef, syncId, googleAccessToken, genAI);
    }

    // Optional: Web Push alert for pending bills due today or within 3 days
    try {
      const billsSnap = await wsRef.collection('bills').get();
      if (!billsSnap.empty) {
        const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
        for (const bDoc of billsSnap.docs) {
          const bill = bDoc.data() || {};
          const st = String(bill.status || 'pendente').toLowerCase();
          if (st === 'pago') continue;
          const dueDate = String(bill.dueDate || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) continue;
          const dueMs = new Date(`${dueDate}T00:00:00`).getTime();
          const daysLeft = Math.ceil((dueMs - todayMs) / 86400000);
          if (daysLeft <= 3 && daysLeft >= 0 && bill.lastNotifiedDueDate !== todayIso) {
            const amountNum = Number(bill.amount) || 0;
            const amountTxt = amountNum > 0
              ? amountNum.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
              : '';
            const whenTxt = daysLeft === 0 ? 'HOJE' : `em ${daysLeft} dia(s)`;
            await sendPushToWorkspace(
              wsRef,
              pushEnabled,
              `Conta vencendo ${whenTxt}`,
              `${bill.beneficiary || bill.description || 'Conta'}${amountTxt ? ` — ${amountTxt}` : ''} (venc. ${dueDate}).`
            );
            await bDoc.ref.set({ lastNotifiedDueDate: todayIso, updatedAt: Date.now() }, { merge: true });
          }
        }
      }
    } catch (billErr) {
      console.warn(`[${syncId}] Aviso ao verificar contas a vencer:`, redactSecrets(billErr?.message || billErr));
    }

    const routinesSnap = await wsRef.collection('routines').get();
    if (routinesSnap.empty) continue;

    // Load global memory once per workspace
    const gMemSnap = await wsRef.collection('global_memory').get();
    const globalMemoryText = gMemSnap.docs
      .map((d) => {
        const m = d.data() || {};
        return `- ${m.key || d.id}: ${m.content || ''}`;
      })
      .join('\n');

    for (const rDoc of routinesSnap.docs) {
      const routine = rDoc.data() || {};
      if (!isRoutineDue(routine, nowMs)) continue;

      const routineName = routine.name || rDoc.id;
      const prompt = String(routine.prompt || '').trim();
      if (!prompt) continue;

      const agentId = String(routine.agentId || 'dih').trim();
      let targetAgent = agents.find((a) => a.id === agentId) || null;
      if (!targetAgent && agentId) {
        const agentDocSnap = await wsRef.collection('agents').doc(agentId).get();
        if (agentDocSnap.exists) {
          targetAgent = { id: agentDocSnap.id, ...(agentDocSnap.data() || {}) };
        }
      }
      if (String(targetAgent?.status || '').trim().toLowerCase() === 'arquivado') {
        console.log(`[${syncId}] Rotina "${routineName}" ignorada: agente "${agentId}" está arquivado.`);
        continue;
      }
      const rawModel = String(routine.model || DEFAULT_MODEL).trim();
      const modelName = /^[a-zA-Z0-9._-]+$/.test(rawModel) ? rawModel : DEFAULT_MODEL;

      // Load exclusive agent memory / learned insights
      let agentMemoryText = '';
      if (agentId) {
        const aMemSnap = await wsRef.collection('agents').doc(agentId).collection('memory').get();
        agentMemoryText = aMemSnap.docs
          .map((d) => {
            const m = d.data() || {};
            return `- ${m.key || m.tipo || d.id}: ${m.content || m.fato || m.aprendizado || ''}`;
          })
          .join('\n');
      }

      const identityLines = [];
      if (targetAgent?.fullName) identityLines.push(`Nome próprio: ${targetAgent.fullName}`);
      if (targetAgent?.age) identityLines.push(`Idade: ${targetAgent.age} anos`);
      if (targetAgent?.role) identityLines.push(`Cargo: ${targetAgent.role}`);
      if (targetAgent?.department) identityLines.push(`Departamento: ${targetAgent.department}`);
      if (targetAgent?.personality) identityLines.push(`Personalidade e jeito de falar: ${targetAgent.personality}`);

      const toListText = (val) => {
        if (Array.isArray(val)) return val.map((x) => String(x || '').trim()).filter(Boolean).join('; ');
        return String(val || '').trim();
      };
      const contractLines = [];
      if (targetAgent?.mission) contractLines.push(`Missão: ${String(targetAgent.mission).trim()}`);
      const respText = toListText(targetAgent?.responsibilities);
      if (respText) contractLines.push(`Responsabilidades: ${respText}`);
      const oosText = toListText(targetAgent?.outOfScope);
      if (oosText) contractLines.push(`Fora de escopo (NÃO fazer): ${oosText}`);
      const trigText = toListText(targetAgent?.triggers);
      if (trigText) contractLines.push(`Gatilhos de acionamento: ${trigText}`);
      const handoffText = toListText(targetAgent?.handoffTo);
      if (handoffText) contractLines.push(`Entregar resultado para (handoffTo): ${handoffText}`);

      const systemParts = [
        targetAgent?.systemPrompt || 'Você é o Dih, Diretor Geral do Dih Agents. Responda de forma objetiva em português do Brasil.'
      ];
      if (identityLines.length > 0) systemParts.push(`\n[Sua Identidade]:\n${identityLines.join('\n')}`);
      if (contractLines.length > 0) systemParts.push(`\n[Contrato de Cargo]:\n${contractLines.join('\n')}`);
      if (globalMemoryText) systemParts.push(`\n[Memória Global]:\n${globalMemoryText}`);
      if (agentMemoryText) systemParts.push(`\n[Memória Exclusiva & Aprendizados]:\n${agentMemoryText}`);
      systemParts.push(
        '\n[REGRA GLOBAL OBRIGATÓRIA — INTEGRIDADE DE DADOS]:\n' +
        'Nunca simule, invente ou fabrique e-mails, compras, códigos de rastreio ou dados pessoais do usuário. ' +
        'Se não houver ferramenta real conectada ou não houver dados registrados, informe claramente em vez de inventar informações.'
      );

      console.log(`[${syncId}] Executando rotina: ${routineName} (${agentId} / ${modelName})`);

      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction: systemParts.join('\n')
        });
        const result = await model.generateContent(prompt);
        const reply = result.response.text().trim();

        const intervalMin = Number(routine.intervalMinutes || 0);
        const nextRunAt = intervalMin > 0 ? nowMs + intervalMin * 60 * 1000 : null;

        await rDoc.ref.set(
          {
            lastRunAt: nowMs,
            lastStatus: 'ok',
            lastError: '',
            lastResult: reply.slice(0, 4000),
            ...(nextRunAt ? { nextRunAt } : { enabled: routine.repeat ? true : false })
          },
          { merge: true }
        );

        // Append execution result to the target agent's history
        const histRef = wsRef.collection('histories').doc(agentId);
        const histSnap = await histRef.get();
        const existingMsgs = histSnap.exists && Array.isArray(histSnap.data()?.messages)
          ? histSnap.data().messages
          : [];
        existingMsgs.push(
          { role: 'user', text: `[Rotina: ${routineName}] ${prompt}`, ts: nowMs },
          { role: 'assistant', text: reply, ts: Date.now(), agentName: targetAgent?.name || 'Dih (Rotina)' }
        );
        await histRef.set({
          messages: existingMsgs.slice(-100),
          updatedAt: Date.now(),
          clientId: 'github-actions-runner'
        });

        await sendPushToWorkspace(wsRef, pushEnabled, `Dih Agents • ${routineName}`, reply);
        executed++;
      } catch (err) {
        const safeErr = redactSecrets(err?.message || err);
        console.error(`[${syncId}] Erro na rotina ${routineName}:`, safeErr);
        await rDoc.ref.set(
          {
            lastRunAt: nowMs,
            lastStatus: 'error',
            lastError: safeErr.slice(0, 500)
          },
          { merge: true }
        );
      }
    }
  }

  console.log(`Execução concluída. Rotinas executadas: ${executed}`);
}

main().catch((err) => {
  console.error('Erro fatal no runner:', redactSecrets(err?.message || err));
  process.exit(1);
});
