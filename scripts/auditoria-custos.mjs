// Automated API Cost & Usage Audit runner for Dih Agents PWA.
// Authenticates via firebase-admin using FIREBASE_SERVICE_ACCOUNT (reusing serviceAccount.project_id).

import admin from 'firebase-admin';

const COLLECTION = 'dih_sync';
const DEFAULT_SYNC_ID = (process.env.FIREBASE_SYNC_ID || 'diego-dih-2026').trim();

// Configurable daily safety limits
const MAX_DAILY_API_CALLS = Math.max(1, Number(process.env.MAX_DAILY_API_CALLS) || 100);
const MAX_DAILY_ESTIMATED_TOKENS = Math.max(1000, Number(process.env.MAX_DAILY_ESTIMATED_TOKENS) || 250000);
const MAX_DAILY_AUTO_IDEAS = Math.max(1, Number(process.env.MAX_DAILY_AUTO_IDEAS) || 5);

// Conservative rough cost estimate per 1K tokens (USD) for flash-class models
const ESTIMATED_USD_PER_1K_TOKENS = Number(process.env.ESTIMATED_USD_PER_1K_TOKENS) || 0.0003;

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

function getDateKeySP(dateOrTs = Date.now()) {
  const d = new Date(dateOrTs);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function getMonthKeySP(dateOrTs = Date.now()) {
  return getDateKeySP(dateOrTs).slice(0, 7);
}

function estimateTokensFromText(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 4);
}

async function main() {
  const { db, projectId } = initAdmin();
  const today = getDateKeySP(Date.now());
  const monthKey = getMonthKeySP(Date.now());
  const workspaceRef = db.collection(COLLECTION).doc(DEFAULT_SYNC_ID);

  console.log(`[Auditoria] Data (America/Sao_Paulo): ${today} | Projeto: ${projectId} | Workspace: ${DEFAULT_SYNC_ID}`);

  // 1. Read usage/stats (chat API calls recorded by the PWA)
  const usageSnap = await workspaceRef.collection('usage').doc('stats').get();
  const usageData = usageSnap.exists ? (usageSnap.data() || {}) : {};
  const callsByProviderToday = { gemini: 0, lm_studio: 0, outros: 0 };

  if (usageData.calls && typeof usageData.calls === 'object') {
    for (const [provider, entries] of Object.entries(usageData.calls)) {
      if (!Array.isArray(entries)) continue;
      const countToday = entries.filter((ts) => getDateKeySP(ts) === today).length;
      if (provider in callsByProviderToday) {
        callsByProviderToday[provider] = countToday;
      } else {
        callsByProviderToday.outros += countToday;
      }
    }
  }

  // 2. Read usage/idea_quotas (autonomous brainstorm ideas count)
  const quotaSnap = await workspaceRef.collection('usage').doc('idea_quotas').get();
  const quotaData = quotaSnap.exists ? (quotaSnap.data() || {}) : {};
  const autoIdeasFromQuota = quotaData.date === today ? (Number(quotaData.totalAgentesHoje) || 0) : 0;

  // 3. Read ideas created today (to count brainstorm calls & estimate tokens)
  const ideasSnap = await workspaceRef.collection('ideas').limit(150).get();
  let autoIdeasCountToday = 0;
  let brainstormEstimatedTokens = 0;
  let discussionCommentsToday = 0;

  ideasSnap.forEach((doc) => {
    const d = doc.data() || {};
    const isToday = getDateKeySP(d.createdAt) === today;
    const isAuto = d.origem === 'agente_autonomo' || d.criadoPorAgente === true;
    if (isToday && isAuto) {
      autoIdeasCountToday += 1;
      // Approximate prompt + JSON response tokens for autonomous brainstorm idea
      brainstormEstimatedTokens += 450 + estimateTokensFromText(`${d.title || ''} ${d.text || ''} ${d.decisaoDih || ''}`);
    }
    if (Array.isArray(d.comentarios)) {
      d.comentarios.forEach((c) => {
        if (c && getDateKeySP(c.data) === today && !/voc[eê]/i.test(String(c.autor || ''))) {
          discussionCommentsToday += 1;
          brainstormEstimatedTokens += 220 + estimateTokensFromText(c.texto || '');
        }
      });
    }
  });

  const totalAutoIdeasToday = Math.max(autoIdeasCountToday, autoIdeasFromQuota);

  // 4. Read routines executed today (if any)
  let routineRunsToday = 0;
  try {
    const routinesSnap = await workspaceRef.collection('routines').get();
    routinesSnap.forEach((doc) => {
      const r = doc.data() || {};
      if (getDateKeySP(r.lastRunAt) === today) {
        routineRunsToday += 1;
      }
    });
  } catch (err) {
    console.warn(`[Auditoria] Aviso ao ler rotinas: ${err?.message || err}`);
  }

  // 5. Read current month agent metrics (baseline totals)
  let monthlyAgentMessages = 0;
  let monthlyAgentTokens = 0;
  try {
    const metricsSnap = await workspaceRef.collection('metrics').get();
    metricsSnap.forEach((doc) => {
      if (doc.id.startsWith('cost_audit_')) return;
      const m = doc.data() || {};
      if (m.monthKey === monthKey) {
        monthlyAgentMessages += Number(m.messagesCount) || 0;
        monthlyAgentTokens += Number(m.estimatedTokens) || 0;
      }
    });
  } catch (err) {
    console.warn(`[Auditoria] Aviso ao ler métricas mensais: ${err?.message || err}`);
  }

  const chatCallsToday = callsByProviderToday.gemini + callsByProviderToday.lm_studio + callsByProviderToday.outros;
  const totalEstimatedCallsToday = chatCallsToday + totalAutoIdeasToday + routineRunsToday;

  // Estimate daily tokens conservatively (cloud chat avg ~900 tokens/call + routines ~650 tokens/run + brainstorm/comments)
  const chatEstimatedTokensToday = (callsByProviderToday.gemini + callsByProviderToday.outros) * 900;
  const routineEstimatedTokensToday = routineRunsToday * 650;
  const totalEstimatedTokensToday = chatEstimatedTokensToday + routineEstimatedTokensToday + brainstormEstimatedTokens;
  const estimatedCostUsd = Number(((totalEstimatedTokensToday / 1000) * ESTIMATED_USD_PER_1K_TOKENS).toFixed(6));

  // 6. Evaluate safety alerts
  const alerts = [];
  if (totalEstimatedCallsToday > MAX_DAILY_API_CALLS) {
    alerts.push(`Total de chamadas diárias (${totalEstimatedCallsToday}) ultrapassou o limite (${MAX_DAILY_API_CALLS}).`);
  }
  if (totalEstimatedTokensToday > MAX_DAILY_ESTIMATED_TOKENS) {
    alerts.push(`Consumo estimado de tokens (${totalEstimatedTokensToday}) ultrapassou o limite (${MAX_DAILY_ESTIMATED_TOKENS}).`);
  }
  if (totalAutoIdeasToday > MAX_DAILY_AUTO_IDEAS) {
    alerts.push(`Ideias automáticas hoje (${totalAutoIdeasToday}) ultrapassaram o limite (${MAX_DAILY_AUTO_IDEAS}).`);
  }

  const status = alerts.length > 0 ? 'alerta' : 'ok';
  const now = Date.now();
  const auditDocId = `cost_audit_${today}`;

  const auditRecord = {
    id: auditDocId,
    type: 'cost_audit',
    date: today,
    monthKey,
    status,
    alerts,
    limits: {
      maxDailyApiCalls: MAX_DAILY_API_CALLS,
      maxDailyEstimatedTokens: MAX_DAILY_ESTIMATED_TOKENS,
      maxDailyAutoIdeas: MAX_DAILY_AUTO_IDEAS
    },
    daily: {
      chatCallsByProvider: callsByProviderToday,
      chatCallsTotal: chatCallsToday,
      autoIdeasCreated: totalAutoIdeasToday,
      discussionComments: discussionCommentsToday,
      routineRuns: routineRunsToday,
      totalEstimatedCalls: totalEstimatedCallsToday,
      totalEstimatedTokens: totalEstimatedTokensToday,
      estimatedCostUsd
    },
    monthlySnapshot: {
      agentMessages: monthlyAgentMessages,
      agentEstimatedTokens: monthlyAgentTokens
    },
    updatedAt: now,
    clientId: 'github-actions-cost-audit'
  };

  // Persist daily history record in dih_sync/{syncId}/metrics/cost_audit_YYYY-MM-DD
  await workspaceRef.collection('metrics').doc(auditDocId).set(auditRecord, { merge: true });
  // Also keep a quick latest pointer in dih_sync/{syncId}/usage/cost_audit_latest
  await workspaceRef.collection('usage').doc('cost_audit_latest').set(auditRecord, { merge: true });

  console.log(
    `[Auditoria] Registrada (${auditDocId}) | Status: ${status} | Chamadas hoje: ${totalEstimatedCallsToday}/${MAX_DAILY_API_CALLS} | ` +
    `Tokens estimados: ${totalEstimatedTokensToday}/${MAX_DAILY_ESTIMATED_TOKENS} | Ideias auto: ${totalAutoIdeasToday}/${MAX_DAILY_AUTO_IDEAS} | ` +
    `Custo est.: US$ ${estimatedCostUsd.toFixed(6)}`
  );

  if (alerts.length > 0) {
    console.warn('[Auditoria] ⚠️ ALERTAS DE SEGURANÇA:', alerts.join(' | '));
  }
}

main().catch((err) => {
  console.error('[Auditoria] Erro:', err?.message || err);
  process.exit(1);
});
